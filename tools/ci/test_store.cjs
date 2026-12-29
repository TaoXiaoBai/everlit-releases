// 长记录分片存放：跨过单条上限、改短、缺片、旧档，都要经过一次按真规矩写盘再重读。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const {bank, bytes} = require('./save_double.cjs')
const read = name => fs.readFileSync('pack/kubejs/server_scripts/' + name, 'utf8')
const log = []
const env = vm.createContext({global: {}, console: {error: s => log.push(s)}})
vm.runInContext(read('everlit_store.js'), env)
const KEY = 'k'
const store = Object.fromEntries(['read', 'write', 'remove', 'aside', 'shards'].map(name => [name, (...args) => env.global.everlitStore[name](...args)]))
const world = start => ({persistentData: bank(start)})
// 关服再开服：存档按真规矩重读一遍，脚本也从头载入，前一次记在内存里的都没了
const reboot = w => { const lost = w.persistentData.restart(); vm.runInContext(read('everlit_store.js'), env); return lost }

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
    assert.deepEqual(reboot(w), [], bytes(text) + ' 字节')
    assert.equal(store.read(w, KEY), text)
  }
  // 重启后改短、删掉，不留下多余的片，也不会把自己删掉的片当成残片
  store.write(w, KEY, 'short')
  assert.deepEqual(w.persistentData.keys(), [KEY])
  assert.equal(store.read(w, KEY), 'short')
  store.write(w, KEY, text)
  reboot(w)
  store.remove(w, KEY)
  assert.deepEqual(w.persistentData.keys(), [])
  assert.equal(store.read(w, KEY), '')
  assert.deepEqual(log, [])
}
// 缺哪一样都要报错：第一片、中间一片、最后一片、片数、字数、多一截。坏了以后再写，残片整份挪开，一片不少
{
  const long = '灯塔'.repeat(40000), fresh = () => { const w = world(); store.write(w, KEY, long); return w }
  const names = fresh().persistentData.keys()
  assert.deepEqual(names, ['k', 'k.1', 'k.2', 'k.3', 'k.parts', 'k.size'])
  const spoils = [...names.map(name => d => d.remove(name)), d => { d.remove('k'); d.remove('k.parts') }, d => { d.remove('k'); d.remove('k.parts'); d.remove('k.size') },
    d => { ['k', 'k.1', 'k.parts', 'k.size'].forEach(d.remove) }, d => { ['k', 'k.1', 'k.2', 'k.parts', 'k.size'].forEach(d.remove) },
    d => { ['k.1', 'k.parts', 'k.size'].forEach(d.remove) },
    d => d.putString('k.2', d.getString('k.2') + 'x'), d => d.putString('k', ''), d => d.putString('k.1', ''), d => d.putString('k.3', '')]
  for (const spoil of spoils) {
    const w = fresh(), d = w.persistentData
    spoil(d)
    reboot(w)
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
  // 缺片、空片、截短的片都是断口，两边不接。知道总字数就连最后一片也核对
  const cuts = [[d => d.remove('k.1'), [20000, 40000]], [d => d.putString('k.1', ''), [20000, 40000]], [d => d.putString('k.1', d.getString('k.1').slice(0, 15000)), [20000, 15000, 40000]],
    [d => d.putString('k.1', d.getString('k.1').slice(9)), [20000, 19991, 40000]], [d => d.putString('k.3', d.getString('k.3').slice(5)), [60000, 19995]],
    [d => { d.remove('k.3'); d.putString('k.2', d.getString('k.2').slice(7)) }, [40000, 19993]], [d => d.remove('k.parts'), [80000]], [d => d.remove('k.size'), [80000]], [d => { d.remove('k.parts'); d.remove('k.size'); d.remove('k'); d.remove('k.1') }, [40000]],
    [d => { d.remove('k.parts'); d.putString('k.3', 'x') }, [60000, 1]], [d => { d.putInt('k.parts', 2); d.putInt('k.size', 40000) }, [40000, 40000]]]
  for (const [cut, want] of cuts) {
    const w = fresh()
    cut(w.persistentData)
    assert.deepEqual(JSON.parse(JSON.stringify(store.shards(w, KEY))).map(s => s.length), want, cut.toString())
  }
}
// 记录是好的，后面却多出几片：照常读，动笔前只把多出来的挪开。之后改短、删掉都不再报
{
  const w = world({k: 'a'.repeat(20000), 'k.1': 'b', 'k.parts': 2, 'k.size': 20001, 'k.4': 'old4', 'k.5': 'old5'})
  reboot(w)
  assert.equal(store.read(w, KEY).length, 20001)
  assert.equal(log.length, 0)
  store.write(w, KEY, 'c'.repeat(130000))
  assert.equal(log.length, 1)
  assert.deepEqual(['k_broken.4', 'k_broken.5'].map(w.persistentData.getString), ['old4', 'old5'])
  assert.equal(store.read(w, KEY), 'c'.repeat(130000))
  store.remove(w, KEY)
  assert.equal(store.read(w, KEY), '')
  assert.deepEqual(w.persistentData.keys(), ['k_broken.4', 'k_broken.5'])
  assert.equal(log.splice(0).length, 1)
}
// 平时不翻别人的记录：几百支队伍，读写几千次，所有键只列过一遍
{
  const w = world(Object.fromEntries(Array.from({length: 600}, (_, i) => ['team_' + i, '{}'])))
  for (let i = 0; i < 3000; i++) {
    const key = 'team_' + i % 700
    store.read(w, key)
    store.write(w, key, i % 50 ? '{"n":' + i + '}' : 'x'.repeat(45000))
    if (i % 7 === 0) store.remove(w, key)
  }
  assert.equal(w.persistentData.listed, 1)
  assert.deepEqual(log, [])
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
  const towers = Array.from({length: 2000}, (_, i) => ({dim: 'minecraft:overworld', x: i * 16 - 9000, y: 64, z: 12345, level: 1 + i % 9, lit: true, harvestUntil: 60000 + i, builderUntil: 120000 + i}))
  assert(bytes(JSON.stringify(towers)) > 65535 * 3)
  const exact = new Map(towers.map(t => [t.x, JSON.stringify(t)]))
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
  // 游戏里的 Rhino 把整数写成 5480.0，断口落在哪和 Node 不一样，两种写法都要过
  for (const line of [JSON.stringify, row => JSON.stringify(row).replace(/:(-?\d+)(?=[,}])/g, ':$1.0')]) {
    const whole = '[' + towers.map(row => line(row)).join() + ']'
    const P = 20000, piece = i => i ? 'everlit_beacons.' + i : 'everlit_beacons', total = Math.ceil(whole.length / P)
    const spoiled = spoil => { const w = {persistentData: bank()}; store.write(w, 'everlit_beacons', whole); spoil(w.persistentData); return w.persistentData }
    // 每座塔在原文里占哪一段。该救回来的，正好是整段都落在完好片段里的那些，一座不多一座不少
    let from = 1
    const place = towers.map(t => { const at = from; from += line(t).length + 1; return [at, from - 1] })
    const inside = spans => place.filter(([a, b]) => spans.some(([c, d]) => a >= c && b <= d)).length
    const all = [[0, whole.length]]
    const cases = [
      [bank({everlit_beacons: whole.slice(0, 5000)}), [[0, 5000]]],
      ...['parts', 'size'].map(name => [spoiled(d => d.remove('everlit_beacons.' + name)), all]),
      // 每一片轮流丢掉、变空、从后截短、从前截短、只少一个字
      ...Array.from({length: total}, (_, i) => {
        const start = i * P, end = Math.min(start + P, whole.length), half = (end - start) >> 1, rest = [[0, start], [end, whole.length]]
        const cut = (a, b) => [spoiled(d => d.putString(piece(i), whole.slice(a, b))), [...rest, [a, b]]]
        return [[spoiled(d => d.remove(piece(i))), rest], cut(start, start), cut(start, start + half), cut(start + half, end), cut(start, end - 1)]
      }).flat(),
      // 只剩后面几片，第一片、片数、字数都没了
      ...[1, 2, 5, total - 1].map(n => [spoiled(d => { ['parts', 'size'].forEach(k => d.remove('everlit_beacons.' + k)); for (let i = 0; i < n; i++) d.remove(piece(i)) }), [[n * P, whole.length]]])]
    for (const [save, spans] of cases) {
      const value = name => save.getTagType(name) === 8 ? save.getString(name) : save.getInt(name)
      const pieces = save.keys().map(value)
      save.restart()
      const hurt = beacons(save), rows = hurt.api.load(hurt.server)
      assert.equal(rows.length, inside(spans), JSON.stringify(spans))
      assert(rows.every(row => exact.get(row.x) === JSON.stringify(row)), '救回来的每一座都和原来一样')
      assert.equal(hurt.log.length, 1)
      const kept = save.keys().filter(name => name.startsWith('everlit_beacons_broken'))
      assert.deepEqual(kept.map(value), pieces, '残片连空片一起，一个字不少')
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
}
console.log('长记录跨过 65,535 字节后两次重启都读得全，缺片、空片、截短都会报错并整份留底，两千座灯塔不丢，坏了救回来的每一座都和原来一样')
