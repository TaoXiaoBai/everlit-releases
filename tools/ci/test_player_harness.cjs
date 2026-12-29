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
    // Rhino scopes declarations in the try block separately from its finally block.
    const party = src.slice(src.indexOf('function everlitPlayertestParty('), src.indexOf('function everlitPlayertestBooth('))
    const [setupAndWork, cleanup] = party.split('} finally {')
    const setup = setupAndWork.slice(0, setupAndWork.indexOf('try {'))
    for (const key of ['hadNode', 'withPerk']) {
      assert.match(setup, new RegExp('\\bvar ' + key + '\\b'), key + ' must be in scope before try')
      assert.match(cleanup, new RegExp('\\b' + key + '\\b'))
    }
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
ctx.everlitPlayertestWrite()
assert.equal(saved.finished, false)
ctx.EVERLIT_PLAYERTEST_LEAF_DONE = true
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

// A chest table is filled exactly once even when the expected page is missing.
// Include the second half of the container and count individual pages in stacks.
const library = {table: 'minecraft:chests/stronghold_library', item: 'everlit:leaf_5'}
const city = {table: 'minecraft:chests/end_city_treasure', item: 'everlit:leaf_6'}
function chestCase(leaf, size, pageSlots, capacity = 54, dirty = false, copies = 1) {
  let calls = 0
  const types = {
    Blocks: {CHEST: {defaultBlockState: () => ({})}},
    CompoundContainer: class {
      getContainerSize() { return capacity }
      isEmpty() { return !dirty }
      getItem(slot) {
        assert.equal(calls, 1)
        const match = pageSlots.includes(slot)
        return {isEmpty: () => slot >= size, id: match ? leaf.item : 'minecraft:book',
          getCount: () => match ? copies : 1}
      }
    },
    'LootParams$Builder': class {
      withParameter() { return this }
      create() { return {} }
    },
    ResourceLocation: class { constructor(id) { assert.equal(id, leaf.table) } }
  }
  ctx.Java.loadClass = name => types[name.split('.').pop()] || class {}
  const server = { getLootData: () => ({getLootTable: () => ({fill() { calls++ }})}) }
  const sample = ctx.everlitPlayertestLeaf(server, {}, 8, 71, -2, leaf)
  assert.equal(calls, 1)
  assert.equal(sample.used, size)
  assert.equal(sample.capacity, capacity)
  return sample
}
assert.equal(chestCase(library, 30, [29]).count, 1)
assert.equal(chestCase(city, 31, [30]).count, 1)
const full = chestCase(city, 54, [])
assert.equal(full.count, 0)
assert.equal(full.items.length, 54)
assert.equal(chestCase(library, 30, [0, 29]).count, 2)
assert.equal(chestCase(city, 31, [0], 54, false, 2).count, 2)
assert.equal(chestCase(library, 0, []).inserted, 0)
assert.throws(() => chestCase(library, 20, [12], 27), /54/)
assert.throws(() => chestCase(city, 20, [12], 54, true), /54/)
console.log('Chest tables: one roll, capacity, overflow, stale items and page counts passed.')

// A coastal spawn from an integrated run. The enclosure must exist before draining.
{
  const blocks = new Map()
  const player = {x: 312.5, y: 65, z: -823.5, level: {
    getBlock(x, y, z) {
      const key = [x, y, z].join(',')
      return {
        get id() { return blocks.get(key) || 'minecraft:water' },
        set(id) {
          if (id === 'minecraft:air') assert.ok(blocks.size >= 98)
          blocks.set(key, id)
        }
      }
    }
  }}
  assert.equal(ctx.everlitPlayertestBooth(player, true), '312,65,-824')
  assert.equal(blocks.size, 125)
  assert.equal([...blocks.values()].filter(b => b === 'minecraft:air').length, 27)
  assert.equal(blocks.get('312,64,-824'), 'minecraft:sea_lantern')
  assert.equal(blocks.get('312,66,-824'), 'minecraft:air')
  assert.equal(blocks.get('312,68,-824'), 'minecraft:glass')
  assert.equal(ctx.everlitPlayertestBooth(player, false), '312,65,-824')
  blocks.delete('313,66,-824')
  assert.throws(() => ctx.everlitPlayertestBooth(player, false), /1 格不符/)
  assert.equal(blocks.size, 124)
}

// The real fill routine is checked above. Exercise the scheduling and final report independently.
function leafQueueTest(options) {
  const calls = [], queue = [], reports = []
  let tick = 71
  const world = {}
  const rows = Array.from({length: options.length ?? 80}, (_, i) => ({table:'test:row'+i, item:'test:leaf'+i}))
  const box = {
    PlayerEvents: { loggedIn() {} }, ForgeEvents: { onEvent() {} },
    Java: { loadClass: () => class {} }, console: {warn() {}}, global: {everlitLeaves:rows},
    JsonIO: {write(path,r) {
      if (options.broken && r.finished) throw Error('final record failed')
      reports.push(JSON.parse(JSON.stringify(r)))
    }}
  }
  vm.runInNewContext(fs.readFileSync('tools/ci/everlit_ci_playertest.js', 'utf8'), box)
  const srv = {getTickCount:()=>tick, scheduleInTicks(delay, run) {
    assert.ok(delay >= 1)
    assert.equal(queue.length, 0)
    queue.push(() => { tick += delay; run() })
  }}
  box.everlitPlayertestLeaf = (server, level, x, y, z, leaf) => {
    assert.equal(server, srv)
    assert.equal(level, world)
    assert.deepEqual([x,y,z],[8,250,-70])
    assert.equal(leaf, rows[calls.length])
    calls.push(leaf.table)
    if (options.throws && calls.length === 4) throw Error('bad loot table')
    return {dirty:0, inserted:1, used:1, capacity:54, count:options.extra && calls.length===6 ? 2 : 1}
  }
  box.EVERLIT_PLAYERTEST_QUESTBOOK_DONE = true
  box.EVERLIT_PLAYERTEST_SUBMIT_DONE = !options.late
  box.everlitPlayertestLeaves(srv,world,8,250,-70)
  assert.equal(calls.length,0)
  assert.throws(() => box.everlitPlayertestLeaves(srv,world,8,250,-70),/重复启动/)
  box.everlitPlayertestWrite()
  assert.equal(reports.at(-1).finished,false)
  if (options.stop) {
    for (let i=0;i<79;i++) queue.shift()()
    box.everlitPlayertestWrite()
    assert.equal(calls.length,79)
    assert.equal(reports.at(-1).finished,false)
    assert.equal(box.global.everlitCiPlayertestDone,false)
    return
  }
  while (queue.length) {
    assert.equal(box.global.everlitCiPlayertestDone,false)
    queue.shift()()
  }
  assert.deepEqual(calls,rows.map(x => x.table))
  if (options.late) {
    assert.equal(reports.at(-1).finished,false)
    box.EVERLIT_PLAYERTEST_SUBMIT_DONE = true
    box.everlitPlayertestWrite()
  }
  const complete = !options.broken && rows.length === 80
  const report = reports.at(-1)
  assert.equal(report.finished,complete)
  assert.equal(box.global.everlitCiPlayertestDone,complete)
  if (complete) {
    assert.equal(report.leaf_done,true)
    assert.equal(report.results.length,81)
    assert.equal(report.results.filter(x => !x.ok).length,Number(!!options.throws)+Number(!!options.extra))
    if (options.throws) assert.match(report.results[4].detail,/bad loot table/)
    let previous = 71
    report.results.slice(1).forEach((x,i) => {
      assert.equal(x.name,'散页入箱 '+calls[i])
      if (!x.ok) return
      const d=JSON.parse(x.detail)
      assert.ok(d.tick>previous && d.ms>=0)
      previous=d.tick
    })
  }
}
for (const options of [{}, {late:true}, {length:79}, {stop:true}, {broken:true}, {throws:true,extra:true}]) {
  leafQueueTest(options)
}

// 一级灯塔的码头测试先独立选址。真实地形不可被当作测试材料。
{
  const terrain = occupied => ({
    isLoaded: () => true,
    getBlock(x,y,z) {
      assert.ok(y >= 247 && y <= 315)
      return {id: occupied(x,y,z) ? 'minecraft:stone' : 'minecraft:air'}
    }
  })
  const y = pred => ctx.everlitPlayertestDockY(terrain(pred),-1,250,10)
  assert.equal(y(() => false),250)
  assert.equal(y((x,h) => h <= 255),262)
  assert.equal(y((x,h,z) => x === -7 && h === 252 && z === 10),262)
  assert.equal(y((x,h,z) => x === -5 && h === 255 && z === 10),262)
  assert.equal(y((x,h,z) => x === 4 && h === 247 && z === 15),262)
  assert.equal(y((x,h) => h <= 306),310)
  assert.throws(() => y(() => true),/码头自测缺少空场地/)
  assert.throws(() => ctx.everlitPlayertestDockY({isLoaded: () => false},0,250,0),/区块未加载/)
  const box = {global:{},PlayerEvents:{loggedIn(){}},ForgeEvents:{onEvent(){}},Java:{loadClass:()=>class{}}}
  vm.runInNewContext(harness,box)
  let samples = 0
  const world = {}
  box.everlitPlayertestLight = () => { throw Error('occupied') }
  box.everlitPlayertestLeaves = (srv,level,x,h,z) => {
    assert.equal(level,world)
    assert.deepEqual([x,h,z],[-1,250,10])
    samples++
  }
  for (const n of [1,2]) box.everlitPlayertestLightGroup({}, {level:world,x:-2.5,z:7.5},n)
  assert.equal(samples,1)
  assert.equal(box.EVERLIT_PLAYERTEST_RESULTS.length,2)
  assert.ok(box.EVERLIT_PLAYERTEST_RESULTS.every(r => !r.ok && r.detail.includes('occupied')))
  console.log('Dock clearance, both boundary cells, height limit, failure retention and independent leaf scheduling passed.')
}
