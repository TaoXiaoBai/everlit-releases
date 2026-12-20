// Run the actual handler against each site. Forge checks the live dimension sources separately.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
class Resource { constructor(namespace, name) { this.id = namespace + ':' + name } }
const registries = {BIOME: 'worldgen/biome'}
const context = vm.createContext({
  global: {},
  Text: {translate: (key, ...args) => ({key, args})},
  Item: {of: id => ({getHoverName: () => id})},
  Java: {loadClass: name => {
    if (name === 'net.minecraft.core.registries.Registries') return registries
    assert.equal(name, 'net.minecraft.resources.ResourceLocation')
    return Resource
  }}
})
for (const source of ['generated_survey', 'survey']) {
  vm.runInContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_' + source + '.js', 'utf8'), context)
}
const {everlitSurveys: sites, everlitSurvey: look} = context.global
const ids = Object.keys(sites)
assert.equal(ids.length, 144)
assert.equal(new Set(ids.map(id => sites[id].sample)).size, ids.length)
let scenarios = 0
function attempt(id, options, expected) {
  const rule = sites[id]
  const coordinates = Object.freeze({x: -210, y: -27, z: 305})
  const biome = options.biome || id
  const sample = Object.freeze({id: options.sample || rule.sample, count: 1})
  const main = Object.freeze({id: options.main || 'minecraft:spyglass', count: 1})
  const notes = [], awards = []
  let reads = 0, checks = 0, attempts = 0
  const target = 'everlit:survey/' + rule.key
  const player = {
    blockPosition: () => coordinates,
    level: {
      dimension: options.dimension || rule.dimension,
      isClientSide: () => !!options.client,
      registryAccess: () => ({registryOrThrow: key => {
        assert.equal(key, registries.BIOME)
        return {getKey: data => data.name}
      }}),
      getBiome(pos) {
        assert.equal(pos, coordinates)
        reads++
        return {value: () => ({name: biome})}
      }
    },
    server: {getAdvancements: () => ({getAdvancement: key => {
      assert.equal(key.id, target)
      checks++
      return options.unavailable ? null : key.id
    }})},
    getAdvancements: () => ({
      getOrStartProgress: key => ({isDone: () => awards.includes(key)}),
      award: (key, criterion) => {
        assert.equal(key, target)
        assert.equal(criterion, 'record')
        attempts++
        if (options.denied) return false
        awards.push(key)
        return true
      }
    }),
    isSpectator: () => !!options.spectator,
    isAlive: () => !options.dead,
    isShiftKeyDown: () => !options.standing,
    getOffhandItem: () => sample,
    displayClientMessage: (text, overlay) => { assert.equal(overlay, true); notes.push(text) }
  }
  const event = Object.freeze({
    getHand: () => options.hand || 'MAIN_HAND', getEntity: () => player,
    getItemStack: () => main, isCanceled: () => !!options.cancel
  })
  look(event)
  assert.equal(reads, Number(!!expected))
  assert.equal(notes.length, Number(!!expected))
  assert.equal(checks, Number(expected === 'recorded' || expected === 'unavailable'))
  if (expected) {
    const note = notes[0]
    assert.equal(note.key, 'everlit.survey.' + expected)
    if (expected === 'elsewhere') assert.equal(note.args[0], biome)
    else assert.equal(note.args[0].key, 'everlit.quest.survey_' + sites[biome].key + '.title')
    if (expected === 'sample') assert.equal(note.args[1], sites[biome].sample)
  }
  if (expected === 'recorded') {
    look(event)
    assert.equal(notes[1].key, 'everlit.survey.again')
    assert.equal(reads, 2)
    assert.deepEqual(awards, [target])
    assert.equal(attempts, 1)
  } else {
    assert.deepEqual(awards, [])
    assert.equal(attempts, Number(!!options.denied))
  }
  scenarios++
}
for (const [n, id] of ids.entries()) {
  const next = ids[(n + 1) % ids.length]
  attempt(id, {}, 'recorded')
  for (const key of ['standing', 'cancel', 'client', 'dead', 'spectator']) attempt(id, {[key]: true}, null)
  attempt(id, {hand: 'OFF_HAND'}, null)
  attempt(id, {main: 'minecraft:stick'}, null)
  attempt(id, {sample: 'minecraft:air'}, 'sample')
  attempt(id, {sample: sites[next].sample}, 'sample')
  attempt(id, {biome: next, dimension: sites[next].dimension}, 'sample')
  attempt(id, {biome: 'minecraft:the_void'}, 'elsewhere')
  attempt(id, {dimension: 'ad_astra:mars_orbit'}, 'elsewhere')
  attempt(id, {unavailable: true}, 'unavailable')
  attempt(id, {denied: true}, 'unavailable')
}
assert.equal(sites['ad_astra:orbit'].dimension, 'ad_astra:earth_orbit')
console.log('实地勘察', ids.length, '项，', scenarios, '个场景通过')

// 客户端自测不能依赖出生点。模拟原版选中的群系格和命令，只把右击交给上面已载入的正式事件。
// 既验证实际群系命中，也验证未收录的出生点和临时群系中途抛错时的清理。
function checkHarness(initial, failDuringTest) {
  const target = initial === 'minecraft:plains' ? 'minecraft:forest' : 'minecraft:plains'
  const saved = {main: {id: 'map'}, off: {id: 'book'}}
  const held = {...saved}
  const pos = {}
  const awards = new Set(), snapshots = [], notes = [], commands = []
  let current = initial, shift = false
  const holder = () => ({value: () => current})
  const registry = {getKey: v => v}
  const server = {
    registryAccess: () => ({registryOrThrow: () => registry}),
    getAdvancements: () => ({getAdvancement: id => id.id}),
    runCommandSilent(cmd) {
      const to = current === initial ? target : initial
      assert.equal(cmd, 'fillbiome -28 68 4 -28 68 4 ' + to + ' replace ' + current)
      commands.push(cmd)
      current = to
      return 1
    }
  }
  const player = {
    server, blockPosition: () => pos, isAlive: () => true, isSpectator: () => false,
    level: {
      dimension: 'minecraft:overworld', isClientSide: () => false, registryAccess: server.registryAccess,
      getBiome(p) { assert.equal(p, pos); return holder() },
      getBiomeManager: () => ({withDifferentSource: reader => ({getBiome: p => {
        assert.equal(p, pos)
        return reader(-7, 17, 1)
      }})}),
      getNoiseBiome(x, y, z) { assert.deepEqual([x, y, z], [-7, 17, 1]); return holder() }
    },
    getMainHandItem: () => held.main, getOffhandItem: () => held.off,
    setItemInHand: (hand, item) => { held[hand] = item },
    isShiftKeyDown: () => shift, setShiftKeyDown: b => { shift = b },
    displayClientMessage: note => {
      notes.push(note.key)
      if (failDuringTest && current === target && note.key === 'everlit.survey.recorded') throw Error('interrupted')
    },
    getAdvancements: () => ({
      getOrStartProgress: key => ({isDone: () => awards.has(key)}),
      award(key) { awards.add(key); return true },
      revoke(key) { assert.ok(awards.delete(key)) }
    })
  }
  for (const obj of Object.values(saved)) obj.copy = () => obj
  const hand = {MAIN_HAND: 'main', OFF_HAND: 'off'}
  const hooks = {onItemRightClick: who => {
    assert.equal(who, player)
    look({isCanceled: () => false, getHand: () => 'MAIN_HAND', getEntity: () => who, getItemStack: () => held.main})
    return null
  }}
  const sandbox = vm.createContext({
    global: {everlitSurveys: sites, everlitHookErrors: {}},
    Item: {of: id => ({id, getCount: () => 1})},
    Java: {loadClass: k => ({
      'net.minecraft.core.registries.Registries': registries,
      'net.minecraft.world.InteractionHand': hand,
      'net.minecraftforge.common.ForgeHooks': hooks,
      'net.minecraft.resources.ResourceLocation': Resource
    })[k]},
    everlitPlayertestRecord(name, ok, detail) { assert.equal(ok, true, name + ' ' + detail); snapshots.push(name) }
  })
  const js = fs.readFileSync('tools/ci/everlit_ci_playertest.js', 'utf8')
  vm.runInContext(js.slice(js.indexOf('function everlitPlayertestSurveySite('),
    js.indexOf('function everlitPlayertestPasture(')), sandbox)
  const run = () => sandbox.everlitPlayertestSurveys(server, player)
  if (failDuringTest) assert.throws(run, /interrupted/)
  else run()
  assert.equal(current, initial)
  assert.equal(commands.length, 2)
  assert.equal(shift, false)
  assert.deepEqual(held, saved)
  assert.equal(awards.size, 0)
  const pair = ['everlit.survey.recorded', 'everlit.survey.again']
  const expected = sites[initial] ? ['everlit.survey.sample', ...pair] : ['everlit.survey.elsewhere']
  assert.deepEqual(notes, expected.concat(failDuringTest ? pair.slice(0, 1) : pair))
  assert.ok(snapshots.includes('实地勘察 · 复原交差间群系'))
}
for (const id of ['minecraft:plains', 'minecraft:forest', 'terralith:brushland']) {
  checkHarness(id, false)
  checkHarness(id, true)
}
console.log('勘察自测覆盖 3 种出生点，正常与异常退出均复原群系、手持物和登记')
