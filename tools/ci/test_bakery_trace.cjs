const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const source = fs.readFileSync(path.join(__dirname, 'everlit_ci_dump.js'), 'utf8')
const scope = {}
vm.runInNewContext(source.slice(source.indexOf('var EVERLIT_CI_TRACE_KEYS'), source.indexOf('function everlitCiTraceType')), scope)
const stove = {type: 'bakery:stove', ingredients: [
  {item: 'bakery:sweet_dough'}, {tag: 'bakery:dough'}, {item: 'bakery:yeast'}
], item: 'bakery:baguette', count: 3, experience: 0.15}
const has = (recipe, item) => scope.everlitCiTraceProduces(recipe, JSON.stringify(item), 0)
assert.equal(has(stove, 'bakery:baguette'), true)
for (const ing of ['bakery:sweet_dough', 'bakery:yeast', 'bakery:dough']) {
  assert.equal(has(stove, ing), false)
}
assert.equal(has({...stove, item: undefined}, 'bakery:baguette'), false)
assert.equal(has({...stove, type: 'other:stove'}, 'bakery:baguette'), false)
assert.equal(has({ingredient: stove}, 'bakery:baguette'), false)
assert.equal(has({base: {result: {item: 'minecraft:bread'}}}, 'minecraft:bread'), true)

// Drive the registered collector, including KubeJS additions, with a crowded output.
const bone = 'minecraft:bone_meal'
const ref = 'test:reference'
const craft = 'minecraft:crafting_shapeless'
function recipe(id, output, input, type = craft) {
  const json = JSON.stringify({type, ingredients: [{item: input}], result: {item: output, count: 3}})
  return {getId: () => id, json}
}
function collect(native, factOutputs) {
  const fields = {items: [bone, ref], fact_outputs: factOutputs}
  const added = {getOrCreateId: () => 'test:added', serialize() {
    this.json = recipe('', ref, 'test:input').json
  }}
  const files = {}
  vm.runInNewContext(source.slice(source.indexOf('var EVERLIT_CI_TRACE_KEYS')), {
    global: {everlitMachineTiers: {}, everlitCapabilities: {}}, EVERLIT_CI_IN: '', EVERLIT_CI_OUT: '',
    everlitCiMachines: {}, everlitCiOres: {}, everlitCiEdges: () => ({ins: [], outs: []}),
    JsonIO: {read: () => ({get: k => fields[k] && {size: () => fields[k].length, get: i => fields[k][i]}}),
      write: (k, v) => { files[k] = v }},
    ServerEvents: {recipes: run => run({forEachRecipe: (_, visit) => native.forEach(visit),
      addedRecipes: {toArray: () => [added]}})}
  })
  const trace = files['recipes_trace.json']
  assert.equal(trace.unreadable, 0)
  assert.equal(trace.added, 1)
  return trace.items
}
const crowded = Array.from({length: 7}, (_, i) => recipe('test:ref' + i, ref, 'test:item'))
for (let i = 0; i < 6; i++) crowded.push(recipe('test:alt' + i, bone, 'minecraft:bone_block'))
crowded.push(recipe('test:grind', bone, 'minecraft:bone', 'test:grinding'))
assert.equal(collect(crowded, [bone])[bone].some(row => row.id === bone), false)
crowded.push(recipe(bone, bone, 'minecraft:bone'))
for (const rows of [crowded, [...crowded].reverse()]) {
  const trace = collect(rows, [bone])
  assert.equal(trace[bone].length, 8)
  assert.equal(trace[bone].filter(row => row.id === bone && row.type === craft).length, 1)
  assert.equal(trace[ref].length, 7)
  assert.equal(trace[ref].at(-1).id, 'test:added')
}
assert.equal(collect(crowded, undefined)[bone].length, 8)
