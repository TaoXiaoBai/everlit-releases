// 测试临时切档装置的时序和失败条件，实际配方与渲染由 Forge 客户端核对。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
// 用锁定版 Patchouli 的 PageText 序列化形状，验证不能靠原始 JSON 或同长度译文蒙混过关。
{
  const source = fs.readFileSync('tools/ci/everlit_ci_screens.js', 'utf8')
  const check = source.match(/function everlitCiReactorBook\(\) \{[\s\S]*?\n\}/)[0]
  const file = 'kubejs/assets/bigreactors/patchouli_books/erguide/zh_cn/entries/reactor/passive.json'
  const expected = JSON.parse(fs.readFileSync('pack/' + file, 'utf8')).pages[0].text
  function run({name = '被动冷却', text = expected, type = 'patchouli:text', count = 1,
                locale = 'zh_cn', missing = '', sourceObject = null} = {}) {
    const page = {sourceObject, type, text: {value: text}}
    const entry = {
      getName: () => ({getString: () => name}),
      getPages: () => ({size: () => count, get: i => i === 0 && page}),
    }
    const index = new Map([['bigreactors:reactor/passive', entry], ['bigreactors:intro/first', {}],
      ['bigreactors:reactor/innerworking', {}]])
    index.delete(missing)
    const entries = {get: key => index.get(String(key)), size: () => index.size}
    const classes = {
      'net.minecraft.resources.ResourceLocation': String,
      'vazkii.patchouli.common.book.BookRegistry': {INSTANCE: {books: {get: id =>
        String(id) === 'bigreactors:erguide' && {getContents: () => ({entries})}}}},
      'vazkii.patchouli.client.book.ClientBookRegistry': {INSTANCE: {currentLang: locale,
        // 锁定版 Rhino 注册 JsonIO.of 后，旧的单参 toJson 对 PageText 返回 'null'。
        gson: {toJson: () => 'null', toJsonTree: actual => {
          assert.equal(actual, page)
          return JSON.stringify({type: actual.type, text: actual.text})
        }}}},
    }
    const rows = []
    vm.runInNewContext(check + '\neverlitCiReactorBook()', {
      console: {info: row => rows.push(row)}, Java: {loadClass: key => classes[key]},
      JsonIO: {read: path => {
        assert.equal(path, file)
        return new Map([['pages', new Map([[0, new Map([['text', expected]])]])]])
      }},
    })
    return rows.at(-1)
  }
  assert.equal(run(), '[everlit-ci] reactor-book: OK 被动冷却')
  for (const count of [0, 2]) assert.throws(() => run({count}), /页数不符/)
  for (const missing of ['bigreactors:intro/first', 'bigreactors:reactor/innerworking']) {
    assert.throws(() => run({missing}), /跳转目标缺失/)
  }
  for (const bad of [{locale: 'en_us'}, {type: 'patchouli:empty'}, {text: null}, {text: ''}]) {
    assert.throws(() => run(bad), /语言、页面类型或正文不符/)
  }
  assert.throws(() => run({name: 'Passive Cooling'}), /手册文字不符/)
  assert.throws(() => run({text: expected.slice(0, -1) + 'X', sourceObject: {text: expected}}), /手册文字不符/)
}

let registry = new Map()
let indexed = new Map()
let handlers = {}
const shown = new Set()
let indexReads = 0
const api = {
  getIndexStacks() { indexReads++; return Object.freeze([...shown]) },
  getRecipeManager: () => ({getRecipe: id => indexed.get(String(id))})
}
const classes = {
  'dev.emi.emi.api.EmiApi': api,
  'dev.emi.emi.api.stack.EmiStack': {of: item => item},
  'net.minecraft.resources.ResourceLocation': String,
  'java.util.ArrayList': class {
    constructor(values) {
      this.size = () => values.length
      // 物品索引里的条目是编号字符串，实际的 EmiStack 用 getId() 取编号。
      this.get = k => typeof values[k] == 'string' ? {getId: () => values[k]} : values[k]
      this.contains = item => values.includes(item)
    }
  },
}
// 与客户端相同的 JSON 结构。Node 从基础方推导原用量，Python 另按独立核对表验证。
const higher = JSON.parse(fs.readFileSync('design/sheets/recipes.json', 'utf8'))
  .filter(r => r.expert_cost && !r.id.endsWith('_t1'))
  .map(r => {
    const station = r.machine || r.json?.type || r.type
    const prefix = r.machine ? r.machine + '/' : ''
    const item = r.expert_cost.item || 'cookingtime'
    const normal = item === 'cookingtime' ? r.json.cookingtime : station === 'shapeless' ?
      Number(r.ingredients.find(x => x.endsWith(item)).match(/^(\d+)x /)?.[1] || 1) : 0
    return {ordinary:prefix + r.id, expert:prefix + 'expert_' + r.id, station, item,
      normal, target:r.expert_cost.count || r.expert_cost.cookingtime}
  })
const tiers = {size: () => higher.length, get: i => new Map(Object.entries(higher[i]))}
let now = 1
const ctx = vm.createContext({
  JsonIO: {read(p) {
    assert.equal(p, 'kubejs/exported/everlit/expert_expected.json')
    return new Map([['higher', tiers]])
  }},
  Item: {of: id => id},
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
  const ids = key == 'B' ? ['expert_ring_t1','expert_cut_t1','expert_gear_t1','expert_blank_t1','expert_paste_t1',
    'expert_cured_t1','expert_kindling_t1'] : ['kindling_artisan_t1','kindling_blank_artisan_t1']
  const ordinary = ['kindling_blank_arcane_t1', 'kindling_blank_expedition_t1', 'kindling_blank_harvest_t1',
    'kindling_blank_builder_t1', 'alloy_smelter/kindling_nexus_t1']
  const adjusted = ordinary.map(id => id.replace('kindling_', 'expert_kindling_'))
  ids.push(...(key == 'B' ? adjusted : ordinary))
  const samples = new Map()
  for (const [i, [item, amount]] of [
    ['botania:livingrock', key == 'B' ? 4 : 2], ['minecraft:bone', key == 'B' ? 3 : 2],
    ['farmersdelight:canvas', key == 'B' ? 2 : 1], ['everlit:builder_panel_t1', key == 'B' ? 6 : 4]
  ].entries()) {
    const id = (key == 'B' ? adjusted : ordinary)[i]
    samples.set(id, {getIngredients: () => ({size: () => amount + 1, get: n => ({test: v => v == item && n < amount})})})
  }
  for (const pair of higher) {
    ordinary.push(pair.ordinary)
    adjusted.push(pair.expert)
    const id = key === 'B' ? pair.expert : pair.ordinary
    ids.push(id)
    const amount = key === 'B' ? pair.target : pair.normal
    if (pair.station === 'shapeless') {
      samples.set(id, {getIngredients: () => ({size: () => amount, get: () => ({test: x => x === pair.item})})})
    } else if (pair.item === 'cookingtime') {
      samples.set(id, {getCookTime: () => amount})
    }
    indexed.set('everlit:' + id, {})
  }
  ids.forEach(id => registry.set('everlit:' + id, samples.get(id) || {}))
  const parts = ['ring','cut','gear','paste','cured'].map(n => 'everlit:expert_' + n + '_t1')
  const common = 'everlit:kindling_artisan_t1'
  shown.clear()
  shown.add(common)
  if (key === 'B') parts.forEach(id => shown.add(id))
  const cured = 'everlit:expert_cured_t1'
  const live = {getId: () => cured, getOutputs: () => [{getItemStack: () => ({id:cured,getCount: () => 1})}]}
  if (key === 'B') {
    assert.throws(() => test(key), /missing expert smelting/)
    indexed.set(cured, live)
    assert.equal(ctx.everlitWorldInspect(mc, {which:key, product:true}), live)
    const page = {which:key, step:'cured', frames:2, start:now, since:now}
    const savedState = ctx.EVERLIT_WORLDS
    ctx.EVERLIT_WORLDS = page
    mc.screen = {equals(x) {return this === x}}
    api.displayRecipe = chosen => assert.equal(chosen, live)
    assert.throws(() => ctx.everlitWorldPulse(mc), /unchanged smelting page/)
    api.displayRecipe = chosen => {assert.equal(chosen, live); mc.screen = {}}
    ctx.everlitWorldPulse(mc)
    assert.equal(page.step, 'page')
    assert.equal(page.frames, 0)
    ctx.EVERLIT_WORLDS = savedState
    delete api.displayRecipe
    delete mc.screen
  } else {
    indexed.set(cured, live)
    assert.throws(() => test(key), /artisan sync/)
    indexed.delete(cured)
  }
  const state = {which: key}
  const before = indexReads
  assert.equal(ctx.everlitWorldInspect(mc, state), expected)
  assert.equal(ctx.everlitWorldInspect(mc, state), expected)
  assert.equal(indexReads, before + 1)
  shown.delete(common)
  assert.throws(() => test(key), /EMI missing common kindling/)
  shown.add(common)
  for (const part of parts) {
    if (key === 'B') shown.delete(part)
    else shown.add(part)
    assert.throws(() => test(key), /EMI artisan index/)
    if (key === 'B') shown.add(part)
    else shown.delete(part)
  }
  for (const pair of higher.filter(x => ['shapeless','farmersdelight:cooking'].includes(x.station))) {
    const id = 'everlit:' + (key === 'B' ? pair.expert : pair.ordinary)
    indexed.delete(id)
    assert.throws(() => test(key), /EMI missing tier recipe/)
    indexed.set(id, {})
  }
  for (const id of (key == 'B' ? ordinary : adjusted)) {
    for (const entries of [indexed, registry]) {
      entries.set('everlit:' + id, {})
      assert.throws(() => test(key), /artisan sync/)
      entries.delete('everlit:' + id)
    }
  }
  for (const id of ids) {
    registry.delete('everlit:' + id)
    assert.throws(() => test(key), /artisan sync/)
    if (samples.has(id) && samples.get(id).getCookTime) {
      registry.set('everlit:' + id, {getCookTime: () => 450})
      assert.throws(() => test(key), /client cook time/)
    } else if (samples.has(id)) {
      registry.set('everlit:' + id, {getIngredients: () => ({size: () => 0})})
      assert.throws(() => test(key), /client batch inputs/)
    }
    registry.set('everlit:' + id, samples.get(id) || {})
  }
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
const artisan = 'everlit:artisan_expert'
assert.throws(() => cli.everlitWorldSelect('B', packList(artisan), packList()))
const flat = 'everlit_test:optional_flat'
assert.throws(() => cli.everlitWorldSelect('B', packList(flat), packList()))
assert.throws(() => cli.everlitWorldSelect('B', packList(marker), packList()))
assert.throws(() => cli.everlitWorldSelect('A', packList(), packList()))
for (const which of ['B', 'C']) {
  const enabled = packList('vanilla'), disabled = packList('experiment', marker, flat, artisan)
  cli.everlitWorldSelect(which, enabled, disabled)
  assert.deepEqual([...enabled.list], which === 'B' ? ['vanilla', flat, marker, artisan] : ['vanilla', flat])
  assert.deepEqual([...disabled.list], which === 'B' ? ['experiment'] : ['experiment', marker, artisan])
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
  // 新建世界会在配方注册后再次加载脚本，只让两次加载共享 global。
  const registry = new Set(Object.keys(rows))
  const checked = []
  class RL { constructor(id) { this.id = id } }
  const ctx2 = vm.createContext({global: world.global, console: {info() {}},
    ServerEvents: {recipes() {}, loaded(fn) { ctx2.onLoaded = fn }},
    Java: {loadClass: name => name.endsWith('ResourceLocation') ? RL : class Generator {}}})
  for (const file of ['pack/kubejs/server_scripts/everlit_generated_ore.js','tools/ci/everlit_ci_world_recipes.js']) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx2)
  }
  const dye = {getResultItem: () => ({id: 'minecraft:lime_dye', getCount: () => 1}),
    getId: () => 'everlit_test:world_probe_normal'}
  const manager = {byKey(k) {
    if (registry.has(k.id)) checked.push(k.id)
    return {isPresent: () => registry.has(k.id), orElse: other => k.id === dye.getId() ? dye : other}
  }}
  const selected = {contains: () => false}
  const config = {dataPacks: () => ({getEnabled: () => selected})}
  const terrain = {getClass: () => ({getName: () => 'normal'})}
  const server = {getWorldData: () => ({getLevelName: () => 'A', getDataConfiguration: () => config}),
    getRecipeManager: () => manager, getPackRepository: () => ({isAvailable: () => true, getSelectedIds: () => selected}),
    overworld: () => ({getChunkSource: () => ({getGenerator: () => terrain})}),
    getTickCount: () => 0, registryAccess() {}}
  ctx2.global.everlitExpert = {pack:artisan, on:() => false, pending:() => false}
  ctx2.global.everlitDanger = {scale:() => 1}
  const saved = ctx2.global.everlitCiOreReceipt
  ctx2.onLoaded({server})
  const keys = Array.from(registry).sort()
  assert.equal(keys.length, 176)
  assert.deepEqual(checked.sort(), keys)
  assert.throws(() => ctx2.onLoaded({server}), /missing ore records/)
  ctx2.global.everlitCiOreReceipt = saved
  assert.throws(() => hooks[2](ctx), /stale ore inputs/)
  registry.delete(id)
  assert.throws(() => ctx2.onLoaded({server}), /missing recipe/)
  registry.add(id)
  for (const bad of [keys.slice(1), keys.concat(keys[0]), keys.slice(1).concat(keys[1]),
    keys.slice(1).concat('gtceu:macerator/unknown')]) {
    ctx2.global.everlitCiOreReceipt = JSON.stringify(bad)
    assert.throws(() => ctx2.onLoaded({server}), /missing ore records|unexpected ore record/)
  }
  assert.equal(ctx2.global.everlitCiWorldOres, '')
}
oreEvidence(false)
oreEvidence(true)
assert.throws(() => oreEvidence(true, (rows, id) => { delete rows[id] }), /missing ore outputs/)
assert.throws(() => oreEvidence(true, (rows, id) => { rows[id].outputs.item.pop() }), /ore output changed/)
assert.throws(() => oreEvidence(true, (rows, id) => { rows[id].outputs.item[0].content.count++ }), /ore output changed/)
console.log('切档的 176 条粉碎记录跨脚本重载逐项核对，拒绝缺行、重复、残留、未注册、误删围岩粉和改主产量')

// C 世界的难度选择和自动重进：片头接手、截图、先不选、指令再开、确认、等旧世界关掉、核对专家档。
{
  const source = fs.readFileSync('tools/ci/everlit_ci_worlds.js', 'utf8')
  function run({asks = false, expertOn = true, name = 'EverlitProbeC', keeps = true, frees = true} = {}) {
    const log = [], hooks = {}, shots = [], sent = [], pressed = []
    let clock = 1000, time = -1, view = null, live = true
    class Chat {}
    const screen = page => ({page, equals(o) { return this === o }})
    const toasts = {held: 0, shown: 3}
    const mc = {level: {}, screen: null, getToasts: () => 'toasts', getMainRenderTarget: () => 'target', setScreen(s) { mc.screen = s; if (!s) view = null },
      player: {age: 500, connection: {sendCommand: c => { sent.push(c); time = -2 }}},
      getSingleplayerServer: () => ({getWorldData: () => ({getLevelName: () => name})})}
    function open(page) {
      const s = screen(page)
      mc.screen = s
      const button = (n, next) => ({onPress() { pressed.push(page + '.' + n); next() }})
      view = {page, screen: s, frames: 0, buttons: page === 'pick' ?
        {traveler: button('traveler', () => {}), standard: button('standard', () => {}), expert: button('expert', () => open('expert')),
          later: button('later', () => mc.setScreen(null))} :
        {go: button('go', () => mc.setScreen(null)), back: button('back', () => {})}}
    }
    const global = {everlitToasts: () => ({...toasts}), everlitTierView: () => view, everlitOpeningTime: () => time, everlitCiPlayertestDone: true,
      everlitExpert: {on: () => expertOn}, everlitTier: {now: () => expertOn ? 'expert' : 'open'}}
    const ctx = vm.createContext({global, Text: {of: s => s}, console: {info: s => log.push(s), error: s => log.push(s)}, Date: {now: () => clock},
      ForgeEvents: {onEvent: (n, fn) => { (hooks[n.split('.').pop()] ||= []).push(fn) }},
      Java: {loadClass: n => n.endsWith('.Minecraft') ? {getInstance: () => mc} : n.endsWith('.ChatScreen') ? Chat :
        n.endsWith('.Screenshot') ? {grab: (dir, file, target) => { assert.deepEqual([dir, target], ['.', 'target']); shots.push(file) }} :
        n.endsWith('.SystemToast') ? {add: (to, kind) => { assert.deepEqual([to, kind], ['toasts', 'note']); toasts[keeps ? 'held' : 'shown']++ }} :
        n.endsWith('$SystemToastIds') ? {PERIODIC_NOTIFICATION: 'note'} : n.endsWith('.EmiReloadManager') ? {isLoaded: () => true} : n.endsWith('.EmiApi') ? {getRecipeManager: () => 1, displayRecipe() {}} : class {}}})
    vm.runInContext(source, ctx)
    const checks = []
    ctx.everlitWorldArtisan = (m, state) => checks.push([state.which, state.label])
    ctx.everlitWorldInspect = () => ({}) // 配方页本身上面已经逐条测过
    const state = ctx.EVERLIT_WORLDS
    Object.assign(state, {which: 'C', step: 'ready', start: clock, since: clock, ready: 0})
    const beat = (n = 1) => {
      for (let i = 0; i < n; i++) {
        clock += 50
        hooks['TickEvent$ClientTickEvent'].forEach(fn => fn({phase: 'END'}))
        if (view) view.frames++
        hooks['TickEvent$RenderTickEvent'].forEach(fn => fn({phase: 'END'}))
      }
    }
    beat(3)
    assert.equal(mc.player.age, 0, '界面空着时不能让测试程序收工')
    for (time = 0; time < 7900; time += 100) beat()
    assert.equal(mc.screen, null)
    open('pick')
    beat(12)
    assert.deepEqual(shots, ['opening-1.png', 'opening-2.png', 'opening-3.png', 'opening-4.png', 'opening-5.png', 'tier-pick.png'])
    assert.deepEqual([pressed, state.tier], [['pick.later'], 'later'])
    ctx.everlitWorldStep(state, 'rendered')
    beat()
    assert.equal(state.step, 'choose')
    beat()
    assert.deepEqual(sent, ['everlit_tier'])
    beat(5)
    open('pick')
    beat(40)
    assert.deepEqual([pressed.slice(1), shots.at(-1), state.step, global.everlitCiReopen],
      [['pick.expert', 'expert.go'], 'tier-expert.png', 'reopen', true])
    beat(3)
    const old = {player: mc.player, level: mc.level}
    mc.player = mc.level = null
    beat(2)
    Object.assign(mc, old)
    mc.player.age = 300
    if (asks) open('pick')
    beat(60)
    if (frees) { toasts.shown += toasts.held; toasts.held = 0 }
    else assert.equal(state.step, 'reopen')
    beat(frees ? 10 : 800)
    return {log, checks, state, mc}
  }
  const good = run()
  assert.equal(good.state.step, 'done')
  assert.equal(good.mc.screen, null)
  assert.deepEqual(good.checks, [['B', 'D']])
  assert.deepEqual(good.log.filter(s => s.startsWith('[everlit-world]')).map(s => s.slice(16).replace(/=\d+$/, '')),
    ['tier=auto traveler,standard,expert,later', 'tier=confirm go,back', 'toast=held,shown', 'reopened=C tier=expert', 'complete ms'])
  for (const [bad, why] of [[{asks: true}, /tier asked twice/], [{expertOn: false}, /expert not active/], [{name: '别的世界'}, /reopened wrong level/],
    [{keeps: false}, /toast not held/], [{frees: false}, /toast not shown/]]) {
    const result = run(bad)
    assert.equal(result.state.step, 'failed')
    assert.match(result.log.at(-1), why)
  }
  console.log('难度选择实机步骤：片头接手、截图、稍后、指令再开、确认、重进、提示先收后放和五种失败都能认出来')
}
