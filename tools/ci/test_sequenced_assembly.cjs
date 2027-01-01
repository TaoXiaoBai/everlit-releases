const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const source = fs.readFileSync(path.join(__dirname, 'everlit_ci_dump.js'), 'utf8')
const scope = {}
vm.runInNewContext(source.slice(source.indexOf('var EVERLIT_CI_OUT_KEYS'), source.indexOf('function everlitCiRecipeList')), scope)
const edges = recipe => JSON.parse(JSON.stringify(scope.everlitCiEdges(recipe)))
const intermediate = {item: 'create:incomplete_precision_mechanism'}
const raw = {type: 'create:sequenced_assembly', ingredient: {tag: 'forge:plates/gold'}, loops: 5,
  results: [{item: 'create:precision_mechanism'}, {item: 'minecraft:gold_nugget'}],
  sequence: [{item: 'create:cogwheel'}, {item: 'create:large_cogwheel'}, {tag: 'forge:nuggets/iron'}]
    .map(ingredient => ({type: 'create:deploying', ingredients: [intermediate, ingredient], results: [intermediate]})),
  transitionalItem: intermediate}
const before = JSON.stringify(raw)
const parsed = edges(raw)
assert.deepEqual(parsed.ins, [['#i:forge:plates/gold'], ['i:create:cogwheel'],
  ['i:create:large_cogwheel'], ['#i:forge:nuggets/iron']])
assert.equal(JSON.stringify(raw), before)
assert.deepEqual(parsed.outs, ['i:create:precision_mechanism', 'i:minecraft:gold_nugget',
  ...Array(3).fill('i:' + intermediate.item)])

// 显影的起料和在制品可能同名。真正的起料和额外耗材都要保留。
const same = {...raw, ingredient: intermediate}
assert.deepEqual(edges(same).ins[0], ['i:' + intermediate.item])
const consume = {...raw, sequence: [{ingredients: [intermediate, intermediate], results: [intermediate]}]}
assert.deepEqual(edges(consume).ins, [['#i:forge:plates/gold'], ['i:' + intermediate.item]])

// 非装配配方和无法贯通的装配链继续走原来的逐项分析，不能静默丢原料。
for (const different of [{...raw, type: 'other:sequenced_assembly'}, {...raw, ingredient: undefined},
  {...raw, sequence: [raw.sequence[0], {ingredients: [intermediate], results: [{item: 'test:other'}]}]},
  {...raw, sequence: [raw.sequence[0], {ingredients: [{item: 'test:other'}], results: [intermediate]}]}]) {
  assert.ok(edges(different).ins.filter(([item]) => item === 'i:' + intermediate.item).length >= 2)
}
