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

const seat = {tall: 1.95, clear: true, beside: true}
const passengers = ['meal','stairs','call'].map(kind => ({kind, distinct:true, landedNear:true, home:true, alive:true, found:true, offset:[1,0,0]}))
const crew = {folk: 3, passengers, runs: 1, notes: 0, power: true, last: true, ticket: false, low: true, landed: [seat, seat, seat],
  placed: [[false, 0.0625], [false, 0], [false, 0.0625], [true, 0.1875], [true, 0.0625], [true, 0]].map(([seat, up]) => ({seat, up, clear: true, stands: true}))}
const back = replay('back')
back.tick()
assert(back.messages.some(s => s.includes('ok 从月台回到原来的钟')))
assert.deepEqual([back.state.step, back.commands.at(-1)], ['crew', 'everlit_ci crew'])
back.tick()
assert(!back.env.global.everlitJoinLeave, '没等到回话不能走')
back.env.global.everlitJoinReply = crew
back.tick()
assert(back.messages.some(s => s.includes('ok 月台通了电，三个人跟末班车到家')))
assert(back.env.global.everlitJoinLeave)
assert.equal(back.state.round, 2)
for (const wrong of [{passengers: []}, {passengers: passengers.slice(0,2)},
    ...[{distinct:false}, {alive:false}, {found:false}, {home:false}, {landedNear:false}, {offset:[]},
        {offset:[null,0,1]}, {offset:null}, {kind:'stairs'}, {kind:'other'}].map(change => ({passengers: [{...passengers[0], ...change}, ...passengers.slice(1)]})),
    {folk: 2}, {folk: 6}, {runs: 0}, {notes: 3}, {power: false}, {last: false}, {ticket: true}]) {
  const t = replay('crew')
  t.env.global.everlitJoinReply = {...crew, ...wrong}
  t.tick()
  assert(t.messages.some(s => s.includes('bad 月台通了电')), JSON.stringify(wrong))
}
for (const spoil of [rows => rows.pop(), rows => rows.shift() && rows.shift(), rows => { rows[1].clear = false }, rows => { rows[4].stands = false }, rows => { rows[3].up = 0 }, rows => { rows[0].up = rows[2].up = 0 }, rows => rows.push(rows[5])]) {
  const t = replay('crew'), placed = crew.placed.map(row => ({...row}))
  spoil(placed)
  t.env.global.everlitJoinReply = {...crew, placed}
  t.tick()
  assert(t.messages.some(s => s.includes('ok 月台通了电')) && t.messages.some(s => s.includes('bad 楼里和月台')), spoil.toString())
}
for (const wrong of [{low: false}, {landed: []}, {landed: [seat, seat]}, {landed: [seat, seat, seat, seat]}, {landed: [seat, {...seat, clear: false}, seat]}, {landed: [seat, seat, {...seat, beside: false}]}, {landed: [{...seat, tall: 1.8}, seat, seat]}]) {
  const t = replay('crew')
  t.env.global.everlitJoinReply = {...crew, ...wrong}
  t.tick()
  assert(t.messages.some(s => s.includes('ok 月台通了电')) && t.messages.some(s => s.includes('bad 钟边顶太矮')), JSON.stringify(wrong))
}

// 到站以后把整章走一遍。服务器的回话由这里给，每一步都要等到回话才往下走。
const screen = name => ({getClass: () => ({getName: () => 'net.minecraft.client.gui.screens.' + name})})
function chapter({missing = false, usedBox = false, earlyNote = false, meals = 3, wrongKind = false, power = 400000,
  shut = true, looted = true, early = 0, opens = 6, opened = 6, notes = 3, eager = false, stubborn = false, empty = false} = {}) {
  const t = replay('return')
  t.state.boxed = false
  let used = 0, closed = 0, talked = 0, spoke = 0, seen = 0, stopped = 0
  t.env.everlitJoinStand = () => {}
  t.env.everlitJoinBell = () => {}
  t.env.everlitJoinUse = () => { used++; if (t.state.step === 'box' && !shut || t.state.step === 'open' && seen++ < opens) t.mc.screen = screen('inventory.ContainerScreen') }
  t.env.everlitJoinPerson = () => empty ? null : {}
  t.env.everlitJoinTalk = () => { talked++; spoke++ }
  const load = t.env.Java.loadClass
  t.env.Java.loadClass = name => name.endsWith('.ServerboundContainerClosePacket') ? class { constructor(id) { assert.equal(id, 7) } } : load(name)
  t.mc.stop = () => { stopped++ }
  t.mc.setScreen = to => { t.mc.screen = to }
  t.mc.level.dimension = city
  t.mc.level.getBlock = () => ({id: 'minecraft:bell'})
  Object.assign(t.mc.player, {blockX: station.x, blockY: station.y, blockZ: station.z + 1, containerMenu: {containerId: 7}})
  t.mc.player.connection.send = () => { closed++ }
  const needs = {meal: meals, stairs: 1, call: 1}, kinds = Object.keys(needs)
  let at = 0, met = 0
  const answer = what => {
    if (what === 'box' || what === 'fresh') return {x: 1, y: 2, z: 3, box: true, looted: usedBox && closed === 1,
      opened: closed, notes: earlyNote && closed === 2 ? 2 : [0, 1, 1, 2, 2, 2][closed]}
    if (what === 'notes') return t.state.step === 'drain' ? {box: !missing, looted, opened: early, notes: early} : {box: true, looted: true, opened, notes}
    if (what === 'power') return {charge: power}
    if (what === 'visit') return {k: kinds[at]}
    if (what === 'platform') return station
    if (what !== 'prep') return {[what]: true}
    const k = kinds[at]
    if (!stubborn && (eager || met >= needs[k])) { at++; met = 0; return {done: true, k: wrongKind && k === 'stairs' ? 'call' : k, fed: k === 'meal' ? meals : 0, more: at < 3} }
    met++
    return {done: false, k}
  }
  t.env.global.everlitJoinReply = station
  let asked = t.commands.length
  for (let i = 0; i < 400 && !t.state.boxed && !stopped; i++) {
    t.state.since = -50000
    const step = t.state.step
    try { t.tick() } catch (error) { t.messages.push('bad 走到底 | ' + error); break }
    if (t.commands.length > asked) {
      asked = t.commands.length
      const stay = t.state.step
      for (let n = 0; n < 3; n++) { t.state.since = -50000; t.tick() }
      assert.equal(t.state.step, stay, step + ' 没等到回话就往下走')
      assert.equal(t.commands.length, asked)
      t.env.global.everlitJoinReply = answer(t.commands.at(-1).split(' ')[1])
    }
  }
  const good = name => t.messages.some(s => s.includes('ok ' + name))
  return {boxes: good('堵住和抽空的箱子不算，亲手打开六只出三张字条'), people: good('三个人各按要求办妥才肯走'), used, closed, talked, boxed: t.state.boxed, bad: t.messages.filter(s => s.includes('bad '))}
}
{
  const run = chapter()
  assert.deepEqual([run.boxes, run.people, run.boxed, run.bad], [true, true, true, []])
  assert.deepEqual([run.used, run.closed, run.talked], [9, 6, 8], '堵着点三下，打开六只，空口三次加照办五次')
  for (const wrong of [{shut: false}, {looted: false}, {early: 1}, {opens: 5}, {opened: 5}, {opened: 7}, {notes: 2}]) assert(!chapter(wrong).boxes, JSON.stringify(wrong))
  for (const wrong of [{missing: true}, {usedBox: true}, {earlyNote: true}]) assert(!chapter(wrong).boxes, JSON.stringify(wrong))
  for (const wrong of [{meals: 2}, {wrongKind: true}, {power: 0}]) assert(!chapter(wrong).people, JSON.stringify(wrong))
  assert(!chapter({eager: true}).people, '没办就肯走的不对')
  for (const wrong of [{stubborn: true}, {empty: true}]) { const run = chapter(wrong); assert(!run.people && run.bad.length, JSON.stringify(wrong)) }
}

// 三位落地那一刻的记录：只记主世界里有名字的村民，碰撞盒要用村民自己的。真游戏里直接传实体会因为重载分不清而报错。
{
  let land
  const env = vm.createContext({Java: {loadClass: () => class {}}, ServerEvents: {commandRegistry() {}}, EntityEvents: {spawned: (type, f) => { assert.equal(type, 'minecraft:villager'); land = f }}})
  vm.runInContext(fs.readFileSync('tools/ci/join/server.js', 'utf8'), env)
  const name = key => ({getString: () => key})
  env.Text = {translate: name}
  const box = {}, mob = {uuid: 'a', getCustomName: () => name('everlit.oldtown.name.meal'), x: 3.5, y: 64, z: -2.5, hasCustomName: () => true, getBbHeight: () => 1.9500000476837158, getBoundingBox: () => box}
  const level = {dimension: over, noCollision: arg => { assert.equal(arg, box); return true }}
  land({entity: mob, level})
  assert.equal(env.EVERLIT_JOIN_LANDED.length, 0)
  env.EVERLIT_JOIN_RETURNING = true
  land({entity: mob, level})
  land({entity: {...mob, getCustomName: () => name('visitor')}, level})
  land({entity: {...mob, hasCustomName: () => false}, level})
  land({entity: mob, level: {...level, dimension: 'minecraft:the_nether'}})
  // 旧城里的记到另一份：离月台七格以内算座位，脚下实不实按正式的量法比
  env.global = {everlitOldtown: {folk: 1.95, foot: (where, x, y, z, tall) => { assert.equal(tall, 1.95); return y === 64.0625 ? y : null }}}
  env.EVERLIT_JOIN_YARD = {x: 0, z: 0}
  for (const at of [{y: 64.0625}, {x: 90, y: 64.0625}, {y: 64}]) land({entity: {...mob, ...at}, level: {...level, dimension: 'lostcities:lostcity'}})
  assert.deepEqual(JSON.parse(JSON.stringify(env.EVERLIT_JOIN_PLACED)), [{seat: true, up: 0.0625, clear: true, stands: true}, {seat: false, up: 0.0625, clear: true, stands: true}, {seat: true, up: 0, clear: true, stands: false}])
  assert.deepEqual(JSON.parse(JSON.stringify(env.EVERLIT_JOIN_LANDED)), [{uuid: 'a', kind: 'meal', x: 3, y: 64, z: -3, tall: 1.95, clear: true}])
}

// 返程后从同一个关卡按 UUID 取人。一人走远不能误报；少掉一人不能靠邻居补位。
{
  const snapshot = (change = () => {}) => {
    let land, answer
    const commands = {}
    const names = ['meal','stairs','call']
    const text = key => ({getString: () => key})
    class Villager {
      constructor(i) {
        this.uuid = 'v' + i
        this.kind = names[i] || 'visitor'
        this.x = i + 1.5; this.y = 64; this.z = 0.5; this.level = level; this.live = true
      }
      hasCustomName() { return true }
      getCustomName() { return text('everlit.oldtown.name.' + this.kind) }
      isAlive() { return this.live }
      getBbHeight() { return 1.95 }
      getBoundingBox() { return {} }
    }
    const level = {dimension: over, noCollision: () => true, getBlock: () => ({id:'minecraft:stone'}),
      getEntity: id => living.find(x => x.uuid === id) || null,
      getEntitiesOfClass: (type, box) => {
        const near = living.filter(v => v.live && Math.abs(v.x - 0.5) < box.radius + 0.6)
        return {size: () => near.length, get: i => near[i]}
      }}
    const living = [0,1,2].map(i => new Villager(i))
    const literal = label => ({requires() {return this}, then() {return this}, executes(fn) {commands[label] = fn; return this}})
    const env = vm.createContext({Text: {translate: text}, console: {info() {}},
      EntityEvents: {spawned: (_,fn) => {land = fn}},
      ServerEvents: {commandRegistry: f => f({register() {}, commands: {literal}})},
      Java: {loadClass: n => n === 'java.util.UUID' ? {fromString: s => s} : n.endsWith('.Villager') ? Villager : class {}},
      global: {everlitOldtown: {scope: () => 'test', site: () => ({runs:1, leads:[]})}, everlitAccountId: () => 1}})
    vm.runInContext(fs.readFileSync('tools/ci/join/server.js','utf8'), env)
    const p = {level, username: 'EverlitJoin', blockX: 0, blockZ: 0, getBoundingBox: () => ({inflate: radius => ({radius})}),
      server: {persistentData: {contains: () => false}, getAdvancements: () => ({getAdvancement: () => ({})})},
      getAdvancements: () => ({getOrStartProgress: () => ({isDone: () => true})}),
      sendData: (_,row) => {answer = JSON.parse(row.row)}}
    env.EVERLIT_JOIN_HOME = {x:0,y:64,z:0}
    env.EVERLIT_JOIN_RETURNING = true
    env.EVERLIT_JOIN_PLACED = crew.placed
    living.forEach(entity => land({entity,level}))
    change(living,env.EVERLIT_JOIN_LANDED,Villager)
    assert.equal(commands.crew({getSource: () => ({getPlayerOrException: () => p})}),1)
    assert.equal(env.EVERLIT_JOIN_RETURNING, false)
    assert(!/uuid|"v[0-9]"/.test(JSON.stringify(answer)))
    const t = replay('crew')
    t.env.global.everlitJoinReply = answer
    t.tick()
    return {ok: t.messages.some(s => s.includes('ok 月台通了电')), nearby: answer.nearbyNamed}
  }
  assert.deepEqual(snapshot(), {ok:true, nearby:3})
  assert.deepEqual(snapshot(l => {l[2].x = 11.5}), {ok:true, nearby:2})
  assert.deepEqual(snapshot((l,a,V) => l.push(new V(3))), {ok:true, nearby:4})
  assert.deepEqual(snapshot((l,a,V) => { l.pop(); l.push(new V(3)) }), {ok:false, nearby:3})
  // 即便身边的路人恰好和走失的村民同名，也不能算作同一人。
  assert.deepEqual(snapshot((l,a,V) => { l.pop(); l.push(Object.assign(new V(3), {kind:'call'})) }), {ok:false, nearby:3})
  for (const change of [
    l => l.pop(), l => {l[2].live = false}, l => {l[2].kind = 'visitor'},
    l => {l[2].level = {dimension:city}}, (l,a) => {a[0].x = 9}, (l,a) => {a[1].z = -9}, (l,a) => {a[2].y = 73},
    (l,a) => {a[2].uuid = a[1].uuid}, (l,a) => {a[2].kind = a[1].kind},
    (l,a) => {a.push(a[1])}, (l,a) => {a.pop()}
  ]) assert.equal(snapshot(change).ok, false, change.toString())
}

// 服务端必须看到原版箱子及其方块实体。拆掉箱子或换成别的容器，均不能算漏斗倒出了战利品。
{
  const env = vm.createContext({Java: {loadClass: () => class {}}, ServerEvents: {commandRegistry() {}}, EntityEvents: {spawned() {}}})
  vm.runInContext(fs.readFileSync('tools/ci/join/server.js', 'utf8'), env)
  env.everlitJoinSite = () => ({x: 1, y: 2, z: 3, opened: 0, leads: []})
  function checkBox(id, be, expected) {
    const row = env.everlitJoinBox({level: {getBlock: () => ({id}), getBlockEntity: () => be}})
    assert.deepEqual([row.box, row.looted], expected, id)
  }
  const chest = full => ({saveWithoutMetadata: () => ({contains: key => key === 'LootTable' && full})})
  checkBox('minecraft:chest', chest(true), [true, false])
  checkBox('minecraft:chest', chest(false), [true, true])
  checkBox('minecraft:chest', null, [false, false])
  checkBox('minecraft:barrel', chest(false), [false, false])
}

// 重放同一玩家点灯前后的服务端时间，重连后只接受这个区间内的个人成绩。
function score(race, before = 80750, after = 86850, early = -1, played = 210600) {
  const t = replay('locked')
  t.env.global.everlitTierView = () => null
  t.state.sent = true
  t.env.global.everlitJoinReply = {tier: 'traveler', played: before}
  t.tick()
  assert.equal(t.commands.at(-1), 'everlit_ci tower')
  t.state.step = 'lit'
  t.env.global.everlitJoinReply = {lit: 1, award: true, played: after}
  t.tick()
  assert.equal(t.commands.at(-1), 'everlit_ci tribute')
  Object.assign(t.state, {step: 'race', round: 2, since: -12121, sent: true, early})
  t.env.global.everlitJoinReply = {played, race}
  t.tick()
  assert.equal(t.state.step, 'freeze')
  return t.messages.some(s => s.includes('ok 先点灯后补前置'))
}
for (const when of [80750, 83850, 86850]) assert(score(when))
for (const when of [1, 80749, 86851, 195599, 210600]) assert(!score(when), '误收点灯区间外的成绩 ' + when)
assert(!score(83850, null) && !score(83850, 80750, null))
assert(!score(83850, 80750, 86850, 83850) && !score(83850, 80750, 86850, -1, 98850))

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
  const env = vm.createContext({console: {info: s => lines.push(s)}, global: {}, JSON, EntityEvents: {spawned() {}}, ServerEvents: {commandRegistry: f => f({commands: {literal}, register() {}})}})
  vm.runInContext(fs.readFileSync('tools/ci/join/server.js', 'utf8'), env)
  assert(!('op' in nodes))
  assert.equal(need({hasPermission: n => n < 2}), false)
  assert.equal(need({hasPermission: n => n <= 2}), true)
  assert.equal(nodes.state.run({getSource: () => ({getPlayerOrException: () => ({username: 'Visitor', sendData: () => assert.fail('不该回话')})})}), 0)
  assert(lines.some(s => s.includes('stranger Visitor')))
}
console.log('联机旧城到站和回程核对维度、生命、钟、三轴落点和加载画面，错误结果会超时报错')
