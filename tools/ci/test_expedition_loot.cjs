// Run from the repository root. Exercise the generated handlers including a duplicate
// callback for each death. Forge tests separately check actual damage and ground items.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const handlers = new Map()
const script = 'pack/kubejs/server_scripts/everlit_generated_loot.js'
vm.runInNewContext(fs.readFileSync(script, 'utf8'), {
  global:{everlitExtraMark: e => e.extra || 0},
  EntityEvents: {death(type, handler) {
    assert.ok(!handlers.has(type), type)
    handlers.set(type, handler)
  }},
  Item: {of: (item, count) => ({item, count})}
}, {filename: script})

const marks = new Set()
for (const [type, handler] of handlers) {
  const dragon = /^iceandfire:(fire|ice|lightning)_dragon$/.test(type)
  for (const tame of dragon ? [false, true] : [false]) {
    const values = new Map()
    const drops = []
    const entity = {
      persistentData: {
        getBoolean: key => values.get(key) || false,
        putBoolean: (key, value) => values.set(key, value)
      },
      block: {popItem: item => drops.push(item)}
    }
    if (dragon) entity.isTame = () => tame
    handler({entity})
    handler({entity,extra:1})
    assert.equal(drops.length, tame ? 0 : 1, type)
    if (tame) {
      assert.equal(values.size, 0)
      continue
    }
    assert.equal(drops[0].count, 2, type)
    assert.match(drops[0].item, /^everlit:mark_/)
    assert.equal(values.get('everlit_drop_done'), true)
    marks.add(drops[0].item)
    values.clear()
    handler({entity,extra:1})
    handler({entity,extra:1})
    assert.equal(drops.length,2)
    assert.equal(drops[1].count,3)
  }
}
assert.equal(handlers.size, 28)
assert.equal(marks.size, 28)
console.log('28 distinct drops, duplicate events and three tamed dragon exclusions passed')
