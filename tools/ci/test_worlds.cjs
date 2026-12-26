// 测试临时切档装置的时序和失败条件，实际配方与渲染由 Forge 客户端核对。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
let registry = new Map()
let indexed = new Map()
let handlers = {}
const api = {getRecipeManager: () => ({getRecipe: id => indexed.get(String(id))})}
const classes = {
  'dev.emi.emi.api.EmiApi': api,
  'net.minecraft.resources.ResourceLocation': String,
  'java.util.ArrayList': class { constructor(values) { this.size = () => values.length; this.get = k => values[k] } },
}
let now = 1
const ctx = vm.createContext({
  global: {}, console: { info() {} }, Date: { now: () => now }, Java: {loadClass: name => classes[name]},
  ForgeEvents: {onEvent: (name, func) => {handlers[name] = func}}
})
vm.runInContext(fs.readFileSync('tools/ci/everlit_ci_worlds.js', 'utf8'), ctx)
const mc = { level: { getRecipeManager: () => ({byKey: key => ({
  orElse: fallback => registry.get(String(key)) ?? fallback, isPresent: () => registry.has(String(key))
})}), registryAccess: () => 1 }}
let color = 'lime'
const item = () => ({getCount: () => 1, id: 'minecraft:' + color + '_dye'})
function recipe(mode) {
  return {getId: () => 'everlit_test:world_probe_' + mode, getOutputs: () => [{getItemStack: item}], getResultItem: item}
}
const normal = recipe('normal')
const expert = recipe('expert')
const test = which => ctx.everlitWorldInspect(mc, {which})
assert.throws(() => test('D'))
assert.throws(() => ctx.global.everlitCiWorldBegin())
ctx.global.everlitCiPlayertestDone = true
ctx.global.everlitCiWorldBegin()
assert.throws(() => ctx.global.everlitCiWorldBegin())
for (const [key, expected, other, dye] of [['A', normal, expert, 'lime'], ['B', expert, normal, 'orange'], ['C', normal, expert, 'lime']]) {
  color = dye
  indexed = new Map([[expected.getId(), expected]])
  registry = new Map(indexed)
  assert.equal(test(key), expected)
  for (const entries of [indexed, registry]) {
    entries.set(other.getId(), other)
    assert.throws(() => test(key))
    entries.delete(other.getId())
    entries.delete(expected.getId())
    assert.throws(() => test(key))
    entries.set(expected.getId(), expected)
  }
  color = 'red'
  assert.throws(() => test(key))
  color = dye
  indexed.set('everlit_test:expert_marker', expected)
  assert.throws(() => test(key))
}
now += 260001
assert.throws(() => ctx.everlitWorldPulse(mc), /timeout/)
console.log('切档装置的时序、错误颜色、客户端与 EMI 缺项、串档、残留标记和超时反例通过')

function packList(...ids) {
  const list = new Set(ids)
  return {list, add: k => list.add(k), contains: k => list.has(k), remove: k => list.delete(k)}
}
const marker = 'everlit_test:optional_expert'
assert.throws(() => ctx.everlitWorldSelect('B', packList(marker), packList()))
assert.throws(() => ctx.everlitWorldSelect('A', packList(), packList()))
for (const which of ['B', 'C']) {
  const enabled = packList('vanilla'), disabled = packList('experiment', marker)
  ctx.everlitWorldSelect(which, enabled, disabled)
  assert.deepEqual([...enabled.list], which === 'B' ? ['vanilla', marker] : ['vanilla'])
  assert.deepEqual([...disabled.list], which === 'B' ? ['experiment'] : ['experiment', marker])
}
console.log('标记只在 B 启用，A 意外启用时拒绝，其他数据包保持不变')
