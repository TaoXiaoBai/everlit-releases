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
