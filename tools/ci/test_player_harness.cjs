// From the repository root: node tools/ci/test_player_harness.cjs
// Isolated parser input, completion and clock checks. No Minecraft session or player is created.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
let saved, broken = false, warnings = 0
const ctx = vm.createContext({
  global: {}, PlayerEvents: { loggedIn() {} }, ForgeEvents: { onEvent() {} },
  Java: { loadClass: () => class {} }, console: { warn() { warnings++ } },
  JsonIO: { write(path, record) {
    if (broken) throw Error('write failed')
    saved = JSON.parse(JSON.stringify(record))
  } }
})
for (const name of ['playertest', 'screens']) {
  const src = fs.readFileSync('tools/ci/everlit_ci_' + name + '.js', 'utf8')
  vm.runInContext(src, ctx)
  // Outside the login diagnostic, player names must never enter selector arguments.
  if (name === 'playertest') {
    for (const line of src.split('\n')) {
      if (!line.includes('记录：登录的是真玩家')) assert.doesNotMatch(line, /player\.username/)
    }
  }
}
const id = '00000000-0000-4000-8000-000000000001'
const target = '@a[limit=1,nbt={UUID:[I;0,16384,-2147483648,1]}]'
assert.equal(ctx.everlitPlayertestTarget({uuid: {toString: () => id}, username: '{username}'}), target)
assert.equal(ctx.everlitPlayertestTarget({uuid: 'FFFFFFFF-7fff-ffff-8000-0001FFFFFFFE'}),
  '@a[limit=1,nbt={UUID:[I;-1,2147483647,-2147483647,-2]}]')
for (const uuid of [null, undefined, '', '{username}', id + ' more']) {
  assert.throws(() => ctx.everlitPlayertestTarget({uuid}), /UUID/)
}

// Stop just before any FTB state would be needed. Check the actual reset command strings.
const commands = []
const stop = Error('end of reset')
ctx.everlitPlayertestFindQuest = key => key
ctx.everlitPlayertestTasks = () => { throw stop }
assert.throws(() => ctx.everlitPlayertestWakeInventory(
  {runCommandSilent: cmd => commands.push(cmd)}, {uuid: id, username: '{username}'}, {}, {get: k => k}
), e => e === stop)
const reset = ['minecraft:bread', 'minecraft:torch', '#minecraft:logs'].map(item => 'clear ' + target + ' ' + item)
  .concat(['ch0_food', 'ch0_wood', 'ch0_wake'].map(key => 'ftbquests change_progress ' + target + ' reset ' + key))
assert.deepEqual(commands, reset.concat(reset)) // before and in finally

ctx.everlitPlayertestRecord('failure survives final write', false, 'fixture')
ctx.EVERLIT_PLAYERTEST_QUESTBOOK_DONE = true
ctx.everlitPlayertestWrite()
assert.equal(saved.finished, false)
assert.equal(ctx.global.everlitCiPlayerCount, 1)
ctx.EVERLIT_PLAYERTEST_SUBMIT_DONE = true
broken = true
ctx.everlitPlayertestWrite()
assert.equal(warnings, 1)
assert.equal(ctx.global.everlitCiPlayertestDone, false)
broken = false
ctx.everlitPlayertestWrite()
assert.equal(saved.finished, true)
assert.equal(saved.results[0].ok, false)
assert.equal(ctx.global.everlitCiPlayertestDone, true)

const wait = ctx.everlitCiWait
function start() {
  const state = {start: null, count: 0}
  assert.equal(wait(state, 0, 355, false, false), 'wait')
  return state
}
let state = start()
assert.equal(wait(state, 1000, 685, true, true), 'wait')
assert.equal(wait(state, 5000, 685, true, false), 'wait')
assert.equal(wait(state, 6000, 685, true, true), 'ready')
// Previous cloud trace was still progressing when the old fixed wait ended.
state = start()
assert.equal(wait(state, 180000, 429, false, false), 'wait')
assert.equal(wait(state, 335000, 589, false, true), 'wait')
assert.equal(wait(state, 397000, 683, true, true), 'ready')
state = start()
assert.equal(wait(state, 180000, 355, false, true), 'wait')
assert.equal(wait(state, 240000, 355, false, true), 'timeout')
state = start()
for (let t = 1; t <= 4; t++) assert.equal(wait(state, t * 100000, 355 + t, false, true), 'wait')
assert.equal(wait(state, 480000, 360, false, true), 'timeout')
console.log('Player target, reset, write failure, retained assertions, readiness, idle and hard deadlines passed.')
// Exercise the two observed file orders. KubeJS loads higher priorities first.
const welcome = fs.readFileSync('pack/kubejs/server_scripts/everlit_welcome.js', 'utf8')
const harness = fs.readFileSync('tools/ci/everlit_ci_playertest.js', 'utf8')
function priority(src) { return Number(/^\/\/ priority: (-?\d+)\r?\n/.exec(src)?.[1] || 0) }
for (const files of [[harness, welcome], [welcome, harness]]) {
  const callbacks = [], stages = new Set(), inventory = [], packets = []
  const login = vm.createContext({
    global: {}, PlayerEvents: {loggedIn: fn => callbacks.push(fn)}, ServerEvents: {commandRegistry() {}},
    Item: {of: id => ({id, isEmpty: () => false, getCount: () => 1})}, Text: {translate: key => key},
    console: {info() {}}
  })
  for (const src of files.sort((a, b) => priority(b) - priority(a))) vm.runInContext(src, login)
  // Run the complete first-login and replay checks, stop before the unrelated progression tests.
  for (const fn of ['Run', 'Write', 'QuestbookAttempt']) login['everlitPlayertest' + fn] = () => {}
  const player = {
    stages, give: item => inventory.push(item), tell() {}, sendData: key => packets.push(key),
    getInventory: () => ({getContainerSize: () => inventory.length, getItem: i => inventory[i]})
  }
  for (const fn of callbacks) fn({player, server: {scheduleInTicks() {}}})
  assert.deepEqual(Array.from(login.EVERLIT_PLAYERTEST_RESULTS, r => r.ok), [true, true])
  assert.deepEqual(packets, ['everlit_opening'])
}

// A failed library roll is never retried. Keep enough information to tell a
// failed clear, a full barrel and a table that yielded no page apart.
const library = {table: 'minecraft:chests/stronghold_library', item: 'everlit:leaf_5'}
function rollPage(dirty, contents, inserted) {
  const commands = []
  let stacks
  const source = { runCommandSilent(cmd) {
    commands.push(cmd)
    stacks = commands.length == 1 ? dirty : contents
    return commands.length == 1 ? 0 : inserted
  }}
  const barrel = { getBlock() { return {inventory: {
    getSlots: () => 27, getStackInSlot(i) {
      const entry = stacks[i]
      return {isEmpty: () => !entry, id: entry?.[0], getCount: () => entry[1]}
    }
  }}}}
  const result = ctx.everlitPlayertestLeaf(source, barrel, 8, 71, -2, library)
  assert.deepEqual(commands, [
    'data remove block 8 71 -2 Items',
    'loot insert 8 71 -2 loot minecraft:chests/stronghold_library'
  ])
  return result
}
const book = ['minecraft:book', 1]
const page = [library.item, 1]
const full = rollPage([], Array(27).fill(book), 27)
assert.equal(full.used, full.capacity)
assert.equal(full.count, 0)
assert.equal(full.items.length, 27)
assert.equal(rollPage([book], [page], 1).dirty, 1)
assert.equal(rollPage([], [], 0).inserted, 0)
assert.equal(rollPage([], [page, page], 2).count, 2)
assert.equal(rollPage([], [[library.item, 2]], 1).count, 2)
assert.equal(rollPage([], [book, page], 2).count, 1)
