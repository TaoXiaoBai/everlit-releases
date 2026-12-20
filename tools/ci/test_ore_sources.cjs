const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const source = fs.readFileSync(path.join(__dirname, 'everlit_ci_selftest.js'), 'utf8')
const tags = {'#forge:ores/silver': ['future:argentite', 'gtceu:granite_silver_ore'],
  '#forge:ores/uranium': ['bigreactors:yellorite_ore', 'mekanism:uranium_ore']}
const scope = {Ingredient: {of(tag) {
  const items = tags[tag] || []
  let i = 0
  return {getItemIds: () => ({iterator: () => ({hasNext: () => i < items.length, next: () => items[i++]})})}
}}}
vm.runInNewContext(source.slice(source.indexOf('var EVERLIT_ORE_SOURCES'), source.indexOf('function everlitCheckOreModifiers')), scope)
const metals = scope.everlitOreMetals()
for (const id of ['gtceu:granite_silver_ore', 'iceandfire:silver_ore', 'occultism:silver_ore_deepslate',
  'immersiveengineering:deepslate_ore_nickel', 'mekanism:tin_ore', 'mekanism:lead_ore', 'mekanism:uranium_ore',
  'mekanism:deepslate_osmium_ore', 'create:zinc_ore', 'powah:uraninite_ore', 'thermal:apatite_ore']) {
  assert.equal(scope.everlitUnexpectedOre(id, metals), false, id)
}
for (const id of ['thermal:tin_ore', 'thermal:deepslate_silver_ore', 'thermal:lead_ore', 'thermal:nickel_ore',
  'immersiveengineering:ore_silver', 'immersiveengineering:deepslate_ore_lead', 'immersiveengineering:ore_uranium',
  'iceandfire:deepslate_silver_ore', 'bigreactors:yellorite_ore', 'bigreactors:deepslate_yellorite_ore',
  'future:argentite', 'future:zinc_ore', 'future:osmium_ore_deepslate']) {
  assert.equal(scope.everlitUnexpectedOre(id, metals), true, id)
}
