// 用真实联机测试的状态机重放跨维过程。这里只替换客户端和服务端回复，不连接服务器。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const script = fs.readFileSync('tools/ci/join/startup.js', 'utf8')
const city = 'lostcities:lostcity', over = 'minecraft:overworld'
const home = {x: -387, y: 94, z: 78}, station = {x: -408, y: 78, z: 312}
const loading = {getClass: () => ({getName: () => 'ReceivingLevelScreen'})}
function replay(step) {
  const messages = [], commands = [], shots = []
  const bell = step === 'oldtown' ? station : home
  const mc = {
    level: {dimension: step === 'oldtown' ? city : over,
      getBlock: (x, y, z) => ({id: x === bell.x && y === bell.y && z === bell.z ? 'minecraft:bell' : 'minecraft:air'})},
    player: {blockX: bell.x, blockY: bell.y, blockZ: bell.z + 1, x: bell.x + 0.5,
      isAlive: () => true, connection: {sendCommand: s => commands.push(s)}},
    screen: null, getOverlay: () => null, getMainRenderTarget: () => ({}), stop() {}
  }
  const hooks = {}
  const env = vm.createContext({
    global: {everlitOpeningPhase: () => 'none'}, console: {info: s => messages.push(s)},
    Date: {now: () => 0}, ForgeEvents: {onEvent: (name, fn) => { hooks[name.split('$').pop()] = fn }},
    Java: {loadClass: name => {
      if (name === 'net.minecraft.client.Minecraft') return {getInstance: () => mc}
      if (name === 'net.minecraft.client.Screenshot') return {grab: (_, file) => shots.push(file)}
      assert.fail(name)
    }}
  })
  vm.runInContext(script, env)
  const state = env.EVERLIT_JOIN
  Object.assign(state, {step, home, since: -12121, boxed: true})
  return {mc, env, state, messages, commands, shots, tick: () => env.everlitJoinTick(mc),
    frame: () => hooks.RenderTickEvent({phase: 'END'})}
}

// 同一横坐标但跨错维度、纵向离得太远、钟没同步、死亡，都不能通过。
for (const change of [
  t => { t.mc.level.dimension = 'minecraft:the_nether' },
  t => { t.mc.player.blockX += 10 },
  t => { t.mc.player.blockZ += 500 },
  t => { t.mc.player.blockY -= 20 },
  t => { t.mc.level.getBlock = () => ({id: 'minecraft:air'}) },
  t => { t.mc.player.isAlive = () => false },
  t => { t.mc.getOverlay = () => ({}) },
  t => { t.mc.level = null },
  t => { t.mc.player = null }
]) {
  const t = replay('back')
  change(t)
  t.tick()
  assert.equal(t.state.step, 'back', '错误落点不能当作回到原钟')
  t.state.since = -150001
  t.tick()
  assert(t.messages.some(s => s.includes('bad 从月台回到原来的钟')))
  assert(!t.env.global.everlitJoinLeave)
}

// 复现实际联机坐标。维度已经切换，画面仍可能显示“加载地形中”。
const t = replay('oldtown')
t.mc.screen = loading
t.tick()
t.frame()
assert.deepEqual(t.shots, [])
assert.equal(t.state.step, 'oldtown')
t.mc.screen = null
t.tick()
assert.deepEqual(t.commands, ['everlit_ci platform'])
t.env.global.everlitJoinReply = {...station, z: station.z + 400}
t.tick()
assert.equal(t.state.step, 'oldtown')
t.env.global.everlitJoinReply = station
t.tick()
assert(t.messages.some(s => s.includes('ok 坐末班车到旧城')))
t.state.since = -4000
t.tick()
assert.equal(t.state.step, 'return', '截图未完成时不能点回程钟')
t.frame()
t.frame()
assert.deepEqual(t.shots, [])
t.mc.screen = loading
t.frame()
assert.deepEqual(t.shots, [])
t.mc.screen = null
t.frame()
assert.deepEqual(t.shots, [], '再次加载后必须重新等连续画面')
for (let i = 0; i < 5; i++) t.frame()
assert.deepEqual(t.shots, ['join-oldtown.png'])
let clicked
t.env.everlitJoinBell = (mc, at) => { clicked = at }
t.tick()
assert.equal(clicked, station)
assert.equal(t.state.step, 'back')

const silent = replay('oldtown')
silent.tick()
silent.state.since = -150001
silent.tick()
assert(silent.messages.some(s => s.includes('bad 坐末班车到旧城')))
assert.equal(silent.state.step, 'done')
assert.deepEqual(silent.shots, [])

const back = replay('back')
back.tick()
assert(back.messages.some(s => s.includes('ok 从月台回到原来的钟')))
assert.deepEqual([back.state.step, back.commands.at(-1)], ['crew', 'everlit_ci crew'])
back.tick()
assert(!back.env.global.everlitJoinLeave, '没等到回话不能走')
back.env.global.everlitJoinReply = {folk: 3, runs: 1, notes: 0, power: true, last: true, ticket: false}
back.tick()
assert(back.messages.some(s => s.includes('ok 月台通了电，三个人跟末班车到家')))
assert(back.env.global.everlitJoinLeave)
assert.equal(back.state.round, 2)
for (const wrong of [{folk: 2}, {folk: 6}, {runs: 0}, {notes: 3}, {power: false}, {last: false}, {ticket: true}]) {
  const t = replay('crew')
  t.env.global.everlitJoinReply = {folk: 3, runs: 1, notes: 0, power: true, last: true, ticket: false, ...wrong}
  t.tick()
  assert(t.messages.some(s => s.includes('bad 月台通了电')), JSON.stringify(wrong))
}

// 到站以后先试箱子：压着石头点三下不算，搬走石头打开了才算。每一步都要服务器答过话才往下走。
function box({blockedOpened = 0, blockedNotes = 0, opens = true, opened = 1, notes = 1} = {}) {
  const t = replay('return')
  t.state.boxed = false
  let stood = 0, used = 0, closed = 0
  t.env.everlitJoinStand = () => { stood++ }
  t.env.everlitJoinUse = () => { used++; if (t.state.step === 'open' && opens) t.mc.screen = {getClass: () => ({getName: () => 'net.minecraft.client.gui.screens.inventory.ContainerScreen'})} }
  t.env.everlitJoinBell = () => {}
  const load = t.env.Java.loadClass
  t.env.Java.loadClass = name => name.endsWith('.ServerboundContainerClosePacket') ? class { constructor(id) { assert.equal(id, 7) } } : load(name)
  t.mc.setScreen = screen => { t.mc.screen = screen }
  t.mc.player.containerMenu = {containerId: 7}
  t.mc.player.connection.send = () => { closed++ }
  t.mc.level.dimension = city
  Object.assign(t.mc.player, {blockX: station.x, blockY: station.y, blockZ: station.z + 1})
  t.mc.level.getBlock = () => ({id: 'minecraft:bell'})
  const reply = row => { t.env.global.everlitJoinReply = row }
  const pass = () => { t.state.since = -8000; t.tick() }
  reply(station); pass()
  assert.deepEqual([t.state.step, stood, t.commands.at(-1)], ['box', 1, 'everlit_ci box'])
  pass()
  assert.equal(used, 0, '服务器还没放好箱子')
  reply({x: 1, y: 2, z: 3, opened: 0, notes: 0})
  for (let i = 0; i < 4; i++) pass()
  assert.deepEqual([used, t.commands.at(-1)], [3, 'everlit_ci notes'])
  reply({x: 1, y: 2, z: 3, opened: blockedOpened, notes: blockedNotes}); pass()
  assert.deepEqual([t.state.step, t.commands.at(-1)], ['open', 'everlit_ci unblock'])
  reply({x: 1, y: 2, z: 3}); pass(); pass()
  assert.deepEqual([used, t.commands.at(-1), closed], [4, 'everlit_ci notes', opens ? 1 : 0])
  reply({x: 1, y: 2, z: 3, opened, notes}); pass()
  assert.deepEqual([t.state.step, t.commands.at(-1)], ['rescue', 'everlit_ci rescue'])
  pass()
  assert.equal(t.state.step, 'rescue')
  reply({notes: 3, charge: 100000}); pass()
  assert.deepEqual([t.state.step, t.state.boxed, t.commands.at(-1)], ['return', true, 'everlit_ci platform'])
  return t.messages.some(s => s.includes('ok 堵住的箱子不算，打开了才出字条'))
}
assert(box())
for (const wrong of [{blockedOpened: 1}, {blockedNotes: 1}, {opens: false}, {opened: 0}, {opened: 2}, {notes: 0}]) assert(!box(wrong), JSON.stringify(wrong))

// 查完以后等着被冻住。醒来、掉线、一直没人来冻，都要收工，不能把前面的结果搭进去
for (const wake of ['gap', 'dropped', 'never']) {
  let now = 0, stopped = 0
  const t = replay('freeze')
  t.env.Date.now = () => now
  t.mc.stop = () => { stopped++ }
  Object.assign(t.state, {since: 0, beat: 0})
  for (let i = 0; i < 20; i++) { now += 50; t.tick() }
  assert.equal(stopped, 0)
  if (wake === 'gap') now += 60000
  if (wake === 'dropped') { t.mc.player = t.mc.level = null; t.mc.screen = {getClass: () => ({getName: () => 'net.minecraft.client.gui.screens.DisconnectedScreen'})} }
  for (let i = 0; i < 3000 && !stopped; i++) { now += 50; t.tick() }
  assert.deepEqual([stopped, t.state.step], [1, 'done'], wake)
  assert(!t.messages.some(s => s.includes('bad')))
}

// 服务端夹具：没有提权指令，每一条都要管理权限，只认那一个名字
{
  const lines = [], nodes = {}
  let need
  const literal = name => ({name, then(k) { nodes[k.name] = k; return this }, executes(f) { this.run = f; return this }, requires(f) { need = f; return this }})
  const env = vm.createContext({console: {info: s => lines.push(s)}, global: {}, JSON, ServerEvents: {commandRegistry: f => f({commands: {literal}, register() {}})}})
  vm.runInContext(fs.readFileSync('tools/ci/join/server.js', 'utf8'), env)
  assert(!('op' in nodes))
  assert.equal(need({hasPermission: n => n < 2}), false)
  assert.equal(need({hasPermission: n => n <= 2}), true)
  assert.equal(nodes.state.run({getSource: () => ({getPlayerOrException: () => ({username: 'Visitor', sendData: () => assert.fail('不该回话')})})}), 0)
  assert(lines.some(s => s.includes('stranger Visitor')))
}
console.log('联机旧城到站和回程核对维度、生命、钟、三轴落点和加载画面，错误结果会超时报错')
