// From the repository root: node tools/ci/test_quest_inventory.cjs
// Verify that the completion callback discards only temporary inventory views.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
function view() {
  const rows = []
  return {
    rows, isEmpty: () => rows.length === 0, clear() { rows.length = 0 },
    iterator() {
      let i = 0
      return {hasNext: () => i < rows.length, next: () => rows[i++]}
    }
  }
}
const all = view(), byItem = new Map()
const listener = {
  getStacksForPlayerOfType: item => byItem.get(item),
  getAllNonEmptyStacksForPlayer: () => all
}
let callback
const classes = {
  FTBQuestsInventoryListener: listener, ObjectCompletedEvent: {TASK: {register(fn) { callback = fn }}},
  EventActor: class {}, EventResult: {pass: () => 'pass'}
}
const context = {
  Java: {loadClass(name) {return classes[name.split('.').pop()]}},
  JavaAdapter: function (cls, handler) {return handler}
}
vm.runInNewContext(fs.readFileSync('pack/kubejs/startup_scripts/everlit_quest_inventory.js', 'utf8'), context)
function scan(items) {
  for (const row of items) {
    if (!byItem.has(row.getItem())) byItem.set(row.getItem(), view())
    byItem.get(row.getItem()).rows.push(row)
    all.rows.push(row)
  }
}
const pack = [['oak', 12], ['birch', 4], ['bread', 3], ['bread', 1]]
  .map(([id, count]) => Object.freeze({getItem: () => id, count}))
const bread = () => byItem.get('bread').rows.reduce((n, x) => n + x.count, 0)
assert.equal(callback.act({}), 'pass')
scan(pack)
assert.equal(callback.act({}), 'pass')
assert.equal(bread(), 0)
assert.equal(all.rows.length, 0)
scan(pack)
assert.equal(bread(), 4)
assert.equal(all.rows.length, 4)
callback.act({})
scan([{getItem: () => 'bread', count: 2}])
assert.equal(bread(), 2)
assert.deepEqual(pack.map(row => row.count), [12, 4, 3, 1])
console.log('Task completion clears both temporary indexes, preserving stacks and isolating the next inventory')
