// 长记录分片存放：跨过单条上限、改短、缺片、旧档，都要经过一次按真规矩写盘再重读。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const {bank, bytes} = require('./save_double.cjs')
const read = name => fs.readFileSync('pack/kubejs/server_scripts/' + name, 'utf8')
const env = vm.createContext({global: {}})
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
// 缺一片、多一截都要报错
{
  const w = world(), long = '灯塔'.repeat(40000)
  store.write(w, KEY, long)
  const part = w.persistentData.getString(KEY + '.2')
  w.persistentData.remove(KEY + '.2')
  assert.throws(() => store.read(w, KEY), /少了一截/)
  w.persistentData.putString(KEY + '.2', part + 'x')
  assert.throws(() => store.read(w, KEY), /少了一截/)
  w.persistentData.putString(KEY + '.2', part)
  assert.equal(store.read(w, KEY), long)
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
  const torn = beacons(bank({everlit_beacons: '[{"dim":'}))
  assert.equal(torn.api.load(torn.server).length, 0)
  assert.equal(torn.log.length, 1)
  assert.equal(torn.server.persistentData.getString('everlit_beacons_broken'), '[{"dim":')
}
console.log('长记录跨过 65,535 字节后两次重启都读得全，缺片会报错，两千座灯塔不丢')
