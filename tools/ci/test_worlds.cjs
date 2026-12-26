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
  global: new Proxy({}, {set(obj, key, val) {
    assert.notEqual(val, null, 'Rhino 不能回读空值 ' + key)
    obj[key] = val
    return true
  }}), console: { info() {} }, Date: { now: () => now }, Java: {loadClass: name => classes[name]},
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
  for (const entries of [indexed, registry]) {
    entries.set('everlit_test:expert_marker', expected)
    assert.throws(() => test(key))
    entries.delete('everlit_test:expert_marker')
  }
}
now += 260001
assert.throws(() => ctx.everlitWorldPulse(mc), /timeout/)
console.log('切档装置的时序、错误颜色、客户端与 EMI 缺项、串档、残留标记和超时反例通过')

// 模拟两个独立的脚本上下文，启动脚本只发请求，不持锁等待同步关服。
const shared = ctx.global
let tick
const cli = vm.createContext({
  global: shared, console: {info() {}}, ClientEvents: {tick: f => {tick = f}},
  Java: {loadClass(name) {
    if (name.endsWith('Minecraft')) return {getInstance: () => fake}
    if (name.endsWith('Component')) return {literal: x => x}
    if (name.endsWith('DirtMessageScreen')) return class {}
    throw Error('unexpected ' + name)
  }}
})
vm.runInContext(fs.readFileSync('tools/ci/everlit_ci_world_switch.js', 'utf8'), cli)
function packList(...ids) {
  const list = new Set(ids)
  return {list, add: k => list.add(k), contains: k => list.has(k), remove: k => list.delete(k)}
}
const marker = 'everlit_test:optional_expert'
const flat = 'everlit_test:optional_flat'
assert.throws(() => cli.everlitWorldSelect('B', packList(flat), packList()))
assert.throws(() => cli.everlitWorldSelect('B', packList(marker), packList()))
assert.throws(() => cli.everlitWorldSelect('A', packList(), packList()))
for (const which of ['B', 'C']) {
  const enabled = packList('vanilla'), disabled = packList('experiment', marker, flat)
  cli.everlitWorldSelect(which, enabled, disabled)
  assert.deepEqual([...enabled.list], which === 'B' ? ['vanilla', flat, marker] : ['vanilla', flat])
  assert.deepEqual([...disabled.list], which === 'B' ? ['experiment'] : ['experiment', marker])
}
console.log('标记只在 B 启用，A 意外启用时拒绝，其他数据包保持不变')

const events = []
const original = {}
const fake = {}
function load(which) {
  const data = {getLevelName: () => which, getDataConfiguration: () => original}
  fake.player = {}
  fake.level = {disconnect: () => events.push('leave ' + which)}
  fake.getSingleplayerServer = () => ({getWorldData: () => data})
  fake.clearLevel = () => {
    events.push('closed ' + which)
    fake.level = fake.player = null
    fake.getSingleplayerServer = () => null
  }
}
cli.everlitWorldCreate = (client, which, config) => {
  assert.equal(client, fake)
  assert.equal(config, original)
  events.push('create ' + which)
  load('EverlitProbe' + which)
}
load('A')
const stage = ctx.EVERLIT_WORLDS
stage.start = stage.since = now
stage.step = 'rendered'
ctx.everlitWorldPulse(fake)
assert.equal(stage.step, 'closing')
assert.throws(() => ctx.everlitWorldLeave(stage))
assert.deepEqual(events, [])
tick()
tick()
ctx.everlitWorldPulse(fake)
assert.deepEqual(events, ['leave A', 'closed A', 'create B'])
assert.equal(stage.which, 'B')
assert.equal(stage.step, 'ready')
stage.step = 'rendered'
ctx.everlitWorldPulse(fake)
tick()
ctx.everlitWorldPulse(fake)
assert.deepEqual(events.slice(-3), ['leave EverlitProbeB', 'closed EverlitProbeB', 'create C'])
assert.equal(stage.which, 'C')
assert.throws(() => ctx.everlitWorldLeave(stage))
assert.throws(() => cli.everlitWorldSwitch(fake, 'B'))
load('EverlitProbeB')
fake.clearLevel = () => {}
assert.throws(() => cli.everlitWorldSwitch(fake, 'C'), /still active/)
assert.equal(events.filter(x => x.startsWith('create')).length, 2)
console.log('主线程交接只执行一次，前一世界仍在时禁止创建下一档')

// 在正式矿物脚本前后分别取证。测试夹具不得替生产脚本删掉追加格。
function oreEvidence(warm, damage) {
  const hooks = []
  const world = vm.createContext({global: {}, console: {info() {}},
    ServerEvents: {recipes: fn => hooks.push(fn), loaded() {}},
    JsonIO: {parseRaw: JSON.parse}})
  for (const file of ['pack/kubejs/server_scripts/everlit_generated_ore.js', 'tools/ci/everlit_ci_world_inputs.js',
    'pack/kubejs/server_scripts/everlit_ore.js', 'tools/ci/everlit_ci_world_recipes.js']) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), world)
  }
  const rows = {}
  const ctx = {forEachRecipe(filter, visit) {
    for (const [key, row] of Object.entries(rows)) {
      if (filter.id && key !== filter.id) continue
      visit({getId: () => key, save() {}, json: {
        toString: () => JSON.stringify(row), add: (field, value) => { row[field] = value }
      }})
    }
  }, smelting() { return {cookingTime() { return {id() {}} }} }}
  for (const [id, [type, edits]] of Object.entries(world.global.everlitOreAdjustments)) {
    if (type !== 'gtceu:macerator') continue
    const ore = id.split('macerate_')[1].split('_ore_to_crushed_ore')[0]
    const input = ore === 'raw_sulfur' ? {tag: 'forge:raw_materials/sulfur'} : {item: 'gtceu:' + ore + '_ore'}
    const bonus = edits['outputs.item.1'][1]
    const item = warm && bonus === 'gtceu:sulfur_dust' ? 'thermal:sulfur' : bonus
    rows[id] = {type, inputs: {item: [{content: {ingredient: input}}]}, outputs: {item: [
      {content: {count: 4, ingredient: {item: 'gtceu:crushed_' + ore.split('_').at(-1) + '_ore'}}},
      {content: {item}, chance: 1400}, {content: {item: 'gtceu:stone_dust'}, chance: 6700}
    ]}}
  }
  const id = 'gtceu:macerator/macerate_sulfur_ore_to_crushed_ore'
  hooks[0](ctx)
  assert.equal(rows[id].outputs.item.length, 3)
  hooks[1](ctx)
  if (damage) damage(rows, id)
  hooks[2](ctx)
  assert.equal(world.EVERLIT_CI_WORLD_ORES.length, 176)
  assert.equal(world.global.everlitCiWorldOres, '')
}
oreEvidence(false)
oreEvidence(true)
assert.throws(() => oreEvidence(true, (rows, id) => { delete rows[id] }), /missing ore outputs/)
assert.throws(() => oreEvidence(true, (rows, id) => { rows[id].outputs.item.pop() }), /ore output changed/)
assert.throws(() => oreEvidence(true, (rows, id) => { rows[id].outputs.item[0].content.count++ }), /ore output changed/)
console.log('切档的前后 176 条 GT 粉碎记录独立比对，缺行、误删围岩粉和改主产量均拒绝')
