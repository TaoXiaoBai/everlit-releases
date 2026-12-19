// Exercise the actual dimension list, generated tier index and LootJS handler.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
let handler
const ctx = vm.createContext({
  global: {},
  LootType: {CHEST: 'chest'},
  LootJS: {modifiers(register) {
    register({addLootTypeModifier(type) {
      assert.equal(type, 'chest')
      return {apply(fn) { assert.ok(!handler); handler = fn }}
    }})
  }}
})
const script = name => fs.readFileSync('pack/kubejs/' + name + '.js', 'utf8')
vm.runInContext(script('startup_scripts/everlit_forge_hooks').match(/global\.everlitDimensionGates = \{[^}]+\}/)[0], ctx)
vm.runInContext(script('server_scripts/everlit_generated_loot_limits'), ctx)
vm.runInContext(script('server_scripts/everlit_chest_loot'), ctx)

function open(dimension, ...items) {
  handler({
    getLevel: () => ({dimension}),
    forEachLoot(fn) { items.forEach(id => fn({id})) },
    removeLoot(id) { items = items.filter(x => x !== id) },
    addLoot(id) { items.push(id) },
    lootSize: () => items.length
  })
  return items
}

const pipe = 'pneumaticcraft:pressure_tube'
const apple = 'minecraft:apple'
const leaf = 'everlit:leaf_80'
const iron = 'minecraft:iron_ingot'
const base = 'minecraft:overworld'
const samples = [apple, 'minecraft:quartz', pipe, 'mekanism:digital_miner', 'minecraft:elytra', 'ad_astra:launch_pad']
const dims = [[base, 1], ['the_bumblezone:the_bumblezone', 1]]
for (const [dim, gate] of Object.entries(ctx.global.everlitDimensionGates)) {
  dims.push([dim, Number(gate.slice(-1)) + 1])
}
assert.equal(dims.length, 19)
for (const [dim, tier] of dims) {
  assert.deepEqual(open(dim, ...samples, leaf, leaf), [...samples.slice(0, tier), leaf, leaf], dim)
}
assert.deepEqual(open(base), [])
assert.deepEqual(open(base, pipe, pipe, 'enderio:capacitor_basic'), [iron])
assert.deepEqual(open(base, pipe, iron, iron, leaf), [iron, iron, leaf])
assert.deepEqual(open('other:private', pipe), [pipe])
assert.deepEqual(open('minecraft:the_end', 'mekanism:teleporter', apple), [apple])
assert.deepEqual(open('ad_astra:moon', 'mekanism:teleporter'), ['mekanism:teleporter'])
console.log('19 chest tiers and 6 retention and replacement cases passed')
