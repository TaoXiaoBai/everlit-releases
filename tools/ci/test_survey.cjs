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
