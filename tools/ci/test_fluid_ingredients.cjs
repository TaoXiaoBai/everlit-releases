const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const source = fs.readFileSync(path.join(__dirname, 'everlit_ci_dump.js'), 'utf8')
const scope = {}
vm.runInNewContext(source.slice(source.indexOf('var EVERLIT_CI_OUT_KEYS'), source.indexOf('function everlitCiRecipeList')), scope)
const edges = recipe => JSON.parse(JSON.stringify(scope.everlitCiEdges(recipe)))
const fluidTag = tag => ({type: 'pneumaticcraft:fluid', amount: 1000, tag})

// 冷却架的字段就叫 input。流体和成品塑料片恰好同名，必须分清两种注册表。
for (const [tag, item] of [
  ['pneumaticcraft:plastic', 'pneumaticcraft:plastic'],
  ['minecraft:water', 'minecraft:ice'],
  ['minecraft:lava', 'minecraft:obsidian']
]) {
  const recipe = {type: 'pneumaticcraft:heat_frame_cooling', input: fluidTag(tag),
    max_temp: 273, result: {item}}
  assert.deepEqual(edges(recipe), {ins: [['#f:' + tag]], outs: ['i:' + item]})
}

// 不按资源名或 amount 猜类型。普通物品标签、已有流体键和单槽多选须各自保留。
const tag = 'pneumaticcraft:plastic'
assert.deepEqual(edges({input: {tag, amount: 1000}}).ins, [['#i:' + tag]])
assert.deepEqual(edges({input: {type: 'other:fluid', tag}}).ins, [['#i:' + tag]])
assert.deepEqual(edges({fluid_input: {tag}, item_input: {tag}}).ins, [['#f:' + tag], ['#i:' + tag]])
assert.deepEqual(edges({input: [fluidTag(tag), fluidTag('minecraft:water')]}).ins,
  [['#f:' + tag, '#f:minecraft:water']])
assert.deepEqual(edges({input: {fluidTag: tag}, result: {fluid: tag}}),
  {ins: [['#f:' + tag]], outs: ['f:' + tag]})

// 生物柴油与甘油同炉产出。不要让甘油成为合成自身的前置。
const mixer = {type: 'pneumaticcraft:fluid_mixer',
  input1: fluidTag('forge:plantoil'), input2: fluidTag('forge:ethanol'),
  fluid_output: {amount: 50, fluid: 'pneumaticcraft:biodiesel'},
  item_output: {item: 'pneumaticcraft:glycerol'}}
assert.deepEqual(edges(mixer), {ins: [['#f:forge:plantoil'], ['#f:forge:ethanol']],
  outs: ['f:pneumaticcraft:biodiesel', 'i:pneumaticcraft:glycerol']})
assert.deepEqual(edges({type: 'pneumaticcraft:thermo_plant',
  fluid_input: fluidTag('minecraft:water'), item_input: {item: 'minecraft:lapis_lazuli'},
  item_output: {item: 'pneumaticcraft:upgrade_matrix'}}),
  {ins: [['#f:minecraft:water'], ['i:minecraft:lapis_lazuli']], outs: ['i:pneumaticcraft:upgrade_matrix']})
