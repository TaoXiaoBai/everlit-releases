// 长记录分片存放：跨过单条上限、改短、缺片、旧档，都要经过一次按真规矩写盘再重读。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const {bank, bytes} = require('./save_double.cjs')
const read = name => fs.readFileSync('pack/kubejs/server_scripts/' + name, 'utf8')
const log = []
const env = vm.createContext({global: {}, console: {error: s => log.push(s)}})
vm.runInContext(read('everlit_store.js'), env)
const store = env.global.everlitStore, KEY = 'k'
const world = start => ({persistentData: bank(start)})

// 先证明替身真的会丢：直接写一条长字符串，重启以后是空的，而且看不出曾经有过
{
  const w = world()
  w.persistentData.putString(KEY, 'x'.repeat(65535))
  assert.deepEqual(w.persistentData.restart(), [])
  w.persistentData.putString(KEY, 'x'.repeat(65536))
  assert.deepEqual(w.persistentData.restart(), [KEY])
  assert.equal(w.persistentData.getString(KEY), '')
  assert.throws(() => store.read(w, KEY), /内容是空的/, '被清空的记录不能当成没存过')
}
for (const text of ['{}', 'a'.repeat(19999), 'a'.repeat(20000), 'a'.repeat(20001), 'a'.repeat(65536), '灯'.repeat(21846), '灯塔'.repeat(150000), '🔥'.repeat(30001)]) {
  const w = world()
  assert.equal(store.read(w, KEY), '')
  store.write(w, KEY, text)
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(w.persistentData.restart(), [], bytes(text) + ' 字节')
    assert.equal(store.read(w, KEY), text)
  }
  // 改短以后不留下多余的片
  store.write(w, KEY, 'short')
  assert.deepEqual(w.persistentData.keys(), [KEY])
  store.write(w, KEY, text)
  store.remove(w, KEY)
  assert.deepEqual(w.persistentData.keys(), [])
}
// 缺哪一样都要报错：第一片、中间一片、最后一片、片数、字数、多一截。坏了以后再写，残片整份挪开，一片不少
{
  const long = '灯塔'.repeat(40000), fresh = () => { const w = world(); store.write(w, KEY, long); return w }
  const names = fresh().persistentData.keys()
  assert.deepEqual(names, ['k', 'k.1', 'k.2', 'k.3', 'k.parts', 'k.size'])
  const spoils = [...names.map(name => d => d.remove(name)), d => { d.remove('k'); d.remove('k.parts') }, d => { d.remove('k'); d.remove('k.parts'); d.remove('k.size') },
    d => d.putString('k.2', d.getString('k.2') + 'x'), d => d.putString('k', ''), d => d.putString('k.3', '')]
  for (const spoil of spoils) {
    const w = fresh(), d = w.persistentData
    spoil(d)
    d.restart()
    assert.throws(() => store.read(w, KEY), /^Error: k /, spoil.toString())
    const left = d.keys().map(name => [name.replace(/^k/, 'k_broken'), d.getString(name) || d.getInt(name)])
    store.write(w, KEY, 'new')
    d.restart()
    assert.equal(store.read(w, KEY), 'new')
    assert.deepEqual(d.keys().filter(name => name !== 'k').map(name => [name, d.getString(name) || d.getInt(name)]), left)
    assert.equal(log.length, 1)
    log.length = 0
    // 再坏一次，第二份不盖第一份
    d.putString('k', '')
    store.write(w, KEY, 'again')
    assert(d.contains('k_broken2') && left.every(([name, v]) => (d.getString(name) || d.getInt(name)) === v))
    log.length = 0
  }
  const w = fresh()
  w.persistentData.remove('k.1')
  assert.deepEqual(JSON.parse(JSON.stringify(store.shards(w, KEY))).map(s => s.length), [20000, 40000])
}

// 灯塔登记：两千座塔重启两次都在。旧写法在这个规模会整份清空。
function beacons(data, log = []) {
  const ctx = vm.createContext({global: {}, console: {error: s => log.push(s), warn: s => log.push(s)}, JsonIO: {read: () => null},
    BlockEvents: {placed() {}, broken() {}, rightClicked() {}}, ServerEvents: {tick() {}}})
  vm.runInContext(read('everlit_store.js'), ctx)
  vm.runInContext(read('everlit_beacon.js'), ctx)
  return {api: ctx.global.everlitBeacon, server: {persistentData: data}, log}
}
{
  const data = bank(), first = beacons(data)
  const towers = Array.from({length: 2000}, (_, i) => ({dim: 'minecraft:overworld', x: i * 16 - 9000, y: 64, z: 12345, level: 1 + i % 9, lit: true, harvestUntil: 0, builderUntil: 0}))
  assert(bytes(JSON.stringify(towers)) > 65535 * 3)
  const list = first.api.load(first.server)
  towers.forEach(row => list.push(row))
  first.api.save(first.server, list)
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(data.restart(), [])
    const again = beacons(data)
    assert.deepEqual(JSON.parse(JSON.stringify(again.api.load(again.server))), towers)
    again.api.save(again.server, again.api.load(again.server))
    assert.deepEqual(again.log, [])
  }
  // 老存档是一条字符串，原样读得到
  const old = beacons(bank({everlit_beacons: JSON.stringify(towers.slice(0, 40))}))
  assert.equal(old.api.load(old.server).length, 40)
  // 已经被清空的老存档：报出来，不悄悄当成新世界
  const gone = beacons(bank({everlit_beacons: ''}))
  assert.equal(gone.api.load(gone.server).length, 0)
  assert.equal(gone.log.length, 1)
  assert(gone.server.persistentData.contains('everlit_beacons_broken'))
  // 单条写坏、分片少第一片、少中间一片、少片数：读得出来的塔先接着用，残片整份留着，再登记、再重启两次都不丢
  const key = t => [t.dim, t.x, t.y, t.z].join()
  const whole = JSON.stringify(towers)
  const cases = [
    [bank({everlit_beacons: whole.slice(0, 5000)}), Math.floor(5000 / whole.length * 2000) - 1],
    ...['everlit_beacons', 'everlit_beacons.3', 'everlit_beacons.parts', 'everlit_beacons.size'].map(name => {
      const w = {persistentData: bank()}
      store.write(w, 'everlit_beacons', whole)
      w.persistentData.remove(name)
      return [w.persistentData, /parts|size/.test(name) ? 2000 : 2000 - Math.ceil(20000 / whole.length * 2000) - 2]
    })]
  for (const [save, least] of cases) {
    const pieces = save.keys().map(name => save.getString(name) || save.getInt(name))
    save.restart()
    const hurt = beacons(save), rows = hurt.api.load(hurt.server)
    assert(rows.length >= least && rows.length <= 2000, rows.length + ' ' + least)
    assert(rows.every(row => towers.some(t => JSON.stringify(t) === JSON.stringify(row))), '救回来的每一座都和原来一样')
    assert.equal(hurt.log.length, 1)
    const kept = save.keys().filter(name => name.startsWith('everlit_beacons_broken'))
    assert.deepEqual(kept.map(name => save.getString(name) || save.getInt(name)), pieces)
    const count = rows.length
    rows.push({...towers[0], x: 777777})
    hurt.api.save(hurt.server, rows)
    for (let i = 0; i < 2; i++) {
      save.restart()
      const next = beacons(save), again = next.api.load(next.server)
      assert.equal(again.length, count + 1)
      assert.equal(new Set(again.map(key)).size, count + 1)
      assert.deepEqual(next.log, [])
      assert.deepEqual(save.keys().filter(name => name.startsWith('everlit_beacons_broken')), kept)
    }
  }
}
console.log('长记录跨过 65,535 字节后两次重启都读得全，缺片会报错并整份留底，两千座灯塔不丢，坏了也救回大半')
