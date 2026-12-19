// The event code runs unchanged. Create vehicles and Minecraft players here are doubles.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ctx = {
  global: {everlitAccountId: p => p.uuid},
  Java: {loadClass: () => class {constructor(ns, path) {this.path = path}}},
  BlockEvents: {rightClicked(id, cb) {assert.equal(id, 'create:track_station'); ctx.check = cb}},
  Text: {translate: k => k}
}
vm.createContext(ctx)
for (const file of ['generated_rail', 'rail'])
  vm.runInContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_' + file + '.js', 'utf8'), ctx)
const bank = new Map(), proofs = new Set(), stages = new Set()
const stack = (id, count) => ({id, isEmpty: () => count === 0, getCount: () => count})
const carriage = stacks => ({storage: {getMountedItems: () => ({
  getStackInSlot: i => stacks[i], getSlots: () => stacks.length
})}})
const cars = [carriage([stack('create:railway_casing', 1), stack('minecraft:stone_bricks', 8)])]
const train = {id:'train-a', owner:'alex', carriages:{get: i => cars[i], size: () => cars.length}}
const station = {id:'west', getId(){return this.id}, getPresentTrain: () => train}
let message, off=stack('minecraft:air', 0)
const event = {
  hand:'MAIN_HAND', item:stack('minecraft:paper', 1), cancel(){this.cancelled = true},
  block:{getEntity: () => ({getStation: () => station})},
  server:{getAdvancements: () => ({getAdvancement: id => id.path}), persistentData:{
    getString: k => bank.get(k) || '', putString: (k,v) => bank.set(k,v), remove: k => bank.delete(k)}},
  player:{uuid:'alex', isShiftKeyDown: () => true, isSpectator: () => false, stages,
    getOffhandItem: () => off, tell: text => {message = text},
    getAdvancements: () => ({
      getOrStartProgress: id => ({isDone: () => proofs.has(id)}),
      award(id,key){assert.equal(key,'record');assert(!proofs.has(id));proofs.add(id);return true}
    })}
}
function visit(expected) {
  message = null
  event.cancelled = false
  ctx.check(event)
  assert.equal(event.cancelled, !!expected)
  assert.equal(message, expected ? 'everlit.rail.'+expected : null)
}
event.hand='OFF_HAND'; visit(null); event.hand='MAIN_HAND'
visit('locked'); stages.add('everlit_lit_ch1')
station.getPresentTrain = () => null; visit('train')
station.getPresentTrain = () => train
event.player.uuid='visitor'; visit('train'); event.player.uuid='alex'
visit('cargo'); assert.equal(bank.size,0)
cars.push(carriage([stack('minecraft:stone_bricks',8)]))
visit('sent'); visit('same')
station.id='east'; train.id='train-b'; visit('other')
off=stack('create:wrench',1); visit('cancel'); assert.equal(bank.size,0)
off=stack('minecraft:air',0);visit('sent')
station.id='west'
const tail=cars.pop();visit('cargo');assert.equal(bank.size,1)
cars.push(tail);visit('arrived');assert.equal(bank.size,0)
assert(proofs.has('rail/supply'))
visit('cargo')
cars.push(carriage([stack('createbigcannons:cannon_mount',1),stack('createdieselgenerators:diesel_engine',1)]))
visit('cargo');stages.add('everlit_lit_ch3');visit('sent');station.id='east';visit('arrived')
visit('done')
off=stack('create:wrench',1);visit('cancel');off=stack('minecraft:air',0);visit('done')
assert.deepEqual([...proofs],['rail/supply','rail/heavy'])
console.log('Rail freight: owner, station, cargo split, unload, wrong train, cancellation and replay passed')
