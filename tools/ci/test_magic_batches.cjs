// 只测试计量和收尾条件。机器是否实际工作由启动测试验证。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const source = fs.readFileSync(path.join(__dirname, 'everlit_ci_selftest.js'), 'utf8')
const start = source.indexOf('var EVERLIT_MAGIC_BATCH = null')
const stop = source.indexOf('// Blood Magic 血之祭坛：', start)
assert.ok(start >= 0 && stop > start)
assert.match(source, /var EVERLIT_SELFTEST_PARTS_LEFT = 3\b/)
assert.match(source, /EVERLIT_MAGIC_BATCH = \{\}\s*everlitSelftestGroup\('机器实跑'/)
const checks = []
const stack = (id, count = 1) => ({id, getCount: () => count, isEmpty: () => count === 0})
const empty = stack('minecraft:air', 0)
let tick, frames = 0, completions = 0
const server = {getTickCount: () => frames}
const env = {
  Item: {of: stack},
  everlitRigPlace() {},
  everlitRigPos() {},
  everlitRigCaps: () => ({ENERGY: 'energy'}),
  everlitSelftestRecord: (name, ok, detail) => checks.push({name, ok, detail}),
  everlitSelftestPartDone: s => { assert.equal(s, server); completions++ },
  Java: {loadClass(name) {
    assert.equal(name, 'net.minecraft.core.Direction')
    return {values: () => [0,1,2,3,4,5]}
  }},
  ServerEvents: {tick(fn) { tick = fn }}
}
vm.runInNewContext(source.slice(start, stop), env)
function machine(port, extra, debit, count) {
  const slots = [empty, empty, empty]
  const seen = []
  let mana = 0
  const be = {
    getInventory: () => ({
      getSlots: () => slots.length,
      getStackInSlot: i => slots[i],
      insertItem(i, item, simulation) {
        assert.equal(simulation, false)
        assert.equal(i, 1)
        slots[i] = item
        return empty
      }
    }),
    getCapability: (cap, side) => { seen.push(side); return {isPresent: () => side === port} },
    receiveMana(n) { mana += n },
    getCurrentMana: () => mana
  }
  const run = env.everlitMagicMachine({getBlockEntity: () => be}, 0, 0, 0,
    'pool', 1, ['minecraft:diamond'], 'botania:mana_diamond', 1, 20000, 10000)
  assert.deepEqual(seen, [0,1,2,3,4,5,null])
  assert.equal(run(1), false)
  slots[2] = stack('botania:mana_diamond', count)
  if (!extra) slots[1] = empty
  mana -= debit
  assert.equal(run(count === 0 ? 400 : 10), true)
  return checks.pop().ok
}
assert.equal(machine(-1, false, 10000, 1), true)
for (const side of [0,1,2,3,4,5,null]) assert.throws(() => machine(side), /FE/)
assert.equal(machine(-1, true, 10000, 1), false)
assert.equal(machine(-1, false, 9999, 1), false)
assert.equal(machine(-1, false, 10000, 2), false)
assert.equal(machine(-1, false, 10000, 0), false)
function altar(left, out, count) {
  let main = 0, input = 0, output = 0, item = empty
  env.everlitRigBuildAltar = () => ({
    checkTier() {},
    getTier: () => 4,
    getItem: () => item,
    setItem(i, v) { item = v },
    getCurrentBlood: () => main,
    saveWithFullMetadata: () => ({getCompound: k => {
      assert.equal(k, 'bloodAltar')
      return {getInt: t => ({inputAmount: input, outputAmount: output})[t]}
    }}),
    fillMainTank(n) { main += n; return n }
  })
  const run = env.everlitMagicAltar({}, 0, 0, 0)
  assert.equal(item.getCount(), 16)
  for (let i=1;i<=12;i++) assert.equal(run(i), false)
  // 共补入 70,000，剩余必须恰为 6,000。
  main = 4000; input = left; output = out
  item = stack('everlit:kindling_arcane_t5', count)
  assert.equal(run(13), true)
  return checks.pop().ok
}
assert.equal(altar(500, 1500, 16), true)
assert.equal(altar(0, 1500, 16), false)
assert.equal(altar(500, 1501, 16), false)
assert.equal(altar(500, 1500, 15), false)
let called = 0, a = 0, b = 0
env.everlitMagicSetup = () => {
  called++
  return [age => { a++; return age >= 1 }, age => { b++; return age >= 3 }]
}
function step(n) { frames = n; tick({server}) }
step(42)
assert.equal(called, 0)
env.EVERLIT_MAGIC_BATCH = {}
step(39)
assert.equal(called, 0)
step(40)
step(41)
step(42)
assert.equal(completions, 0)
step(43)
step(44)
assert.deepEqual([called, a, b, completions], [1, 1, 3, 1])
assert.equal(checks.length, 0)
env.EVERLIT_MAGIC_BATCH = {}
env.everlitMagicSetup = () => { throw new Error('fixture') }
step(50)
step(51)
assert.equal(checks.length, 1)
assert.equal(checks[0].ok, false)
assert.match(checks[0].detail.message, /fixture/)
assert.equal(completions, 2)
console.log('机械花房接口、余料、魔力、祭坛三槽收支、超时与统一收尾检查通过')
