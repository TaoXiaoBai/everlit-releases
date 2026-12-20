const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const read = p => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8')
const expected = new Set(Object.values(JSON.parse(read('design/sheets/collections.json')).bees)
  .map(r => 'everlit:bee_book/' + r.offspring[0].split(':')[1]))
const seen = new Set()
const book = {
  getAdvancement: key => expected.has(key.id) ? key.id : null,
  award: (id, criterion) => {
    assert.equal(criterion, 'record')
    seen.add(id)
  }
}
const ctx = {global: {}, Java: {loadClass: () => class Id {
  constructor(ns, name) { this.id = ns + ':' + name }
}}}
vm.runInNewContext(read('pack/kubejs/server_scripts/everlit_bee_book.js'), ctx)
function observe(kind, changes = {}) {
  const player = {
    level: {isClientSide: () => !!changes.client}, isSpectator: () => !!changes.spectator,
    server: {getAdvancements: () => book}, getAdvancements: () => book
  }
  ctx.global.everlitObserveBee({
    getEntity: () => player, getHand: () => changes.hand || 'MAIN_HAND',
    getItemStack: () => ({id: changes.item || 'minecraft:spyglass'}),
    getTarget: () => ({type: changes.type || 'productivebees:configurable_bee',
      isAlive: () => !changes.dead, getBeeType: () => kind})
  })
}
for (const changes of [{client:true}, {spectator:true}, {dead:true}, {hand:'OFF_HAND'},
  {type:'minecraft:bee'}, {item:'minecraft:stick'}]) observe('productivebees:iron', changes)
for (const key of ['other:iron', 'productivebees:iron/path', 'productivebees:missing']) observe(key)
assert.equal(seen.size, 0)
for (const id of expected) observe('productivebees:' + id.split('/')[1])
assert.equal(seen.size, 24)
assert.deepEqual(seen, expected)
console.log('蜂种图鉴 24 项，9 个不登记条件通过')
