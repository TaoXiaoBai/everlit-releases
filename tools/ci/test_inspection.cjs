// Exercise the shipped handler for every rule. The server checks registry values separately.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
let inspect
class Pos { constructor(x, y, z) { Object.assign(this, {x, y, z}) } }
class Resource { constructor(ns, path) { this.id = ns + ':' + path } }
const ctx = vm.createContext({
  global: {}, Text: {translate: key => key},
  BlockEvents: {rightClicked: action => { inspect = action }},
  Java: {loadClass: name => name.endsWith('BlockPos') ? Pos : Resource}
})
for (const name of ['generated_inspection', 'inspection']) {
  vm.runInContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_' + name + '.js', 'utf8'), ctx)
}
const panels = ctx.global.everlitInspections
const air = 'minecraft:air'
let checks = 0
function run(block, change, expect) {
  const rule = panels[block]
  const state = new Map(Object.entries(rule.state || {}))
  const fixtures = rule.fixtures || []
  const world = new Map()
  const unloaded = new Set()
  const positions = []
  let reads = 0, notes = [], earned = [], cancelled = 0
  const offhand = Object.freeze({id: rule.sample || air})
  const defaults = {up: [0,1,0], down: [0,-1,0], over: [0,2,0], under: [0,-2,0]}
  const options = {actor: true, shift: true, sample: offhand, available: true, client: false}
  for (const [i, f] of fixtures.entries()) {
    const pos = defaults[f.at] || (f.at === 'side' ? [i ? -1 : 1,0,0] : [i ? -2 : 2,1,2])
    const index = pos.join()
    assert(!world.has(index))
    world.set(index, f.block)
    positions.push(index)
  }
  const level = {
    isClientSide: () => options.client,
    isLoaded: p => !unloaded.has([p.x,p.y,p.z].join()),
    getBlock(x,y,z) {
      const index = [x,y,z].join()
      assert(!unloaded.has(index))
      assert.notEqual(index,'0,0,0')
      assert(Math.max(Math.abs(x),Math.abs(y),Math.abs(z)) <= 2)
      reads++
      return {id: world.get(index) || air}
    }
  }
  const event = {
    hand: 'MAIN_HAND', item: Object.freeze({id:'minecraft:flint'}), cancel: () => cancelled++,
    block: {id:block, x:0, y:0, z:0, getProperties: () => state},
    server: {getAdvancements: () => ({getAdvancement: resource => options.available ? resource.id : null})},
    player: {
      level, tell: text => notes.push(text), isSpectator: () => !options.actor, isShiftKeyDown: () => options.shift,
      getOffhandItem: () => options.sample,
      getAdvancements: () => ({
        getOrStartProgress: id => ({isDone: () => earned.includes(id)}),
        award: (id, criterion) => { assert.equal(criterion, 'record'); earned.push(id); return true }
      })
    }
  }
  change({event, state, world, positions, unloaded, options})
  inspect(event)
  assert.equal(cancelled, expect ? 1 : 0, block)
  assert.deepEqual(notes, expect ? ['everlit.inspection.' + expect] : [], block)
  assert(reads <= 74 * fixtures.length)
  if (expect === 'recorded') {
    inspect(event)
    assert.equal(notes[1], 'everlit.inspection.again')
    assert.deepEqual(earned, ['everlit:inspection/' + rule.key])
  } else {
    assert.deepEqual(earned, [])
    if (!expect) assert.equal(reads, 0)
  }
  checks++
}
for (const [block,rule] of Object.entries(panels)) {
  run(block, () => {}, 'recorded')
  run(block, ({options}) => { options.actor = false }, null)
  run(block, ({options}) => { options.shift = false }, null)
  run(block, ({options}) => { options.client = true }, null)
  run(block, ({event}) => { event.hand = 'OFF_HAND' }, null)
  run(block, ({event}) => { event.item = {id:'minecraft:paper'} }, null)
  run(block, ({event}) => { event.block.id = 'minecraft:air' }, null)
  run(block, ({options}) => { options.available = false }, 'unavailable')
  if (rule.sample) run(block, ({options}) => { options.sample = {id:air} }, 'sample')
  for (const prop of Object.keys(rule.state || {})) {
    run(block, ({state}) => { state.delete(prop) }, 'state')
    run(block, ({state}) => { state.set(prop, 'wrong') }, 'state')
  }
  for (const [i, f] of (rule.fixtures || []).entries()) {
    run(block, ({world, positions}) => { world.delete(positions[i]) }, 'fixture')
    run(block, ({world, positions}) => {
      world.delete(positions[i])
      world.set(f.at === 'near' ? '3,0,0' : '1,0,1', f.block)
    }, 'fixture')
    run(block, ({unloaded, positions}) => { unloaded.add(positions[i]) }, 'unloaded')
  }
}
assert.equal(Object.keys(panels).length, 192)
console.log('现场巡检', Object.keys(panels).length, '项，', checks, '个场景通过')
