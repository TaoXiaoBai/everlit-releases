// 从仓库根目录运行：node tools/ci/test_tier.cjs
// 用随包发布的脚本核对三档难度：谁能选、什么时候能选、旅人档三条规则、选择界面和重进世界。
// 游戏类都是替身。真实界面、FTB Quests 进度和重进世界由客户端测试另跑。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const read = name => fs.readFileSync('pack/kubejs/' + name, 'utf8')
const plain = value => JSON.parse(JSON.stringify(value))
const quests = JSON.parse(fs.readFileSync('design/sheets/quests.json', 'utf8'))
const tributes = quests.chapters.flatMap(c => c.quests).filter(q => q.key.includes('_tribute_'))

// ---------- 服务端 ----------
class List extends Array {
  static from(rows) { const list = new List(); for (const row of rows) list.push(row); return list }
  size() { return this.length }
  get(i) { return this[i] }
  contains(x) { return this.includes(x) }
}
function tags() {
  const data = new Map()
  const get = k => data.get(k) || 0
  const put = (k, v) => { data.set(k, v) }
  return {data, getInt: get, getLong: get, putInt: put, putLong: put, contains: k => data.has(k)}
}
const bosses = ['minecraft:wither']
function world({clock = null, now = 0, towers = [], single = true, order} = {}) {
  const hooks = {}, commands = {}, later = []
  const server = {persistentData: tags(), players: new List(), tickCount: 100, isSingleplayer: () => single,
    isSingleplayerOwner: p => single && p.owner, scheduleInTicks: (n, fn) => { assert.equal(n, 1); later.push(fn) },
    getPackRepository: () => ({isAvailable: () => true, getSelectedIds: () => List.from([])}),
    getTickCount: () => 50, getAllLevels: () => []}
  if (clock != null) server.persistentData.putInt('everlit_tier_clock', clock)
  const book = tributes.map(q => ({getCodeString: () => ids[q.key].toLowerCase(), key: q.key, getTasks: () => {
    const tasks = List.from([q.task || (q.task = {key: q.key, max: q.tasks[0].count, getMaxProgress() { return this.max }})])
    return tasks
  }}))
  const other = {getCodeString: () => '0000000000000001', getTasks: () => List.from([{getMaxProgress: () => 9999}])}
  const file = {getAllChapters: () => List.from([{getQuests: () => List.from([other, ...book.slice(0, 20)])},
    {getQuests: () => List.from(book.slice(20))}])}
  const teams = new Map()
  const team = id => {
    if (!teams.has(id)) {
      const progress = new Map(), writes = []
      teams.set(id, {progress, writes, open: new Set(), locked: false, isLocked() { return this.locked },
        getProgress: t => progress.get(t.key) || 0, areDependenciesComplete(q) { return this.open.has(q.key) },
        setProgress(t, n) { progress.set(t.key, n); writes.push([t.key, n]) }})
    }
    return teams.get(id)
  }
  const classes = {
    'dev.ftb.mods.ftbquests.quest.ServerQuestFile': {INSTANCE: file},
    'dev.ftb.mods.ftbquests.quest.TeamData': {get: p => team(p.team)},
    'java.util.ArrayList': class { constructor(rows) { return List.from(rows) } },
    'net.minecraft.resources.ResourceLocation': class { constructor(v) { this.value = v } },
    'net.minecraftforge.registries.ForgeRegistries': {ENTITY_TYPES: {getValue: k => k.value,
      tags: () => ({createTagKey: k => k.value, getTag: () => ({contains: v => bosses.includes(v)})})}},
    'java.util.UUID': {fromString: s => s},
    'net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation': {MULTIPLY_TOTAL: 1}
  }
  const bag = (group, names) => Object.fromEntries(names.map(name => [name, (...args) => {
    const fn = args.at(-1)
    ;(hooks[group + '.' + name] ||= []).push(args.length > 1 ? (e, key) => key === args[0] && fn(e) : fn)
  }]))
  const literal = name => {
    const node = {name, kids: [], executes(fn) { node.run = fn; return node }, then(kid) { node.kids.push(kid); return node },
      requires() { return node }}
    return node
  }
  const env = vm.createContext({global: {everlitDimensionGates: {'minecraft:the_nether': 'everlit_lit_ch1'}},
    console, JsonIO: {read: () => null}, BlockPos: class {},
    Text: {translate: (key, ...args) => ({key, args})},
    Java: {loadClass: name => classes[name] || class {}},
    BlockEvents: bag('block', ['placed', 'broken', 'rightClicked']),
    ServerEvents: bag('server', ['tick', 'loaded', 'tags', 'commandRegistry']),
    PlayerEvents: bag('player', ['loggedIn']), NetworkEvents: bag('net', ['dataReceived']),
    FTBQuestsEvents: bag('quest', ['completed'])})
  for (const name of order || ['everlit_beacon.js', 'everlit_danger.js', 'everlit_expert.js', 'everlit_generated_tribute.js', 'everlit_tier.js']) {
    vm.runInContext(read('server_scripts/' + name), env)
  }
  const g = env.global
  g.everlitBeacon.now = () => now
  g.everlitBeacon.load = () => towers
  for (const fn of hooks['server.commandRegistry']) {
    fn({commands: {literal}, register(node) {
      commands[node.name] = node.run
      for (const kid of node.kids) commands[node.name + ' ' + kid.name] = kid.run
    }})
  }
  function join({owner = false, op = false, stages = [], team: at = 'solo', uuid = 'u' + server.players.length} = {}) {
    const owned = new Set(stages)
    const p = {uuid, owner, op, team: at, server, said: [], sent: [], bar: [], isPlayer: () => true, getServer: () => server,
      getGameProfile: () => p, tell: t => p.said.push([t.key.replace('everlit.', ''), ...t.args]),
      sendData: (channel, data) => { assert.equal(channel, 'everlit_tier'); p.sent.push(plain(data)) },
      displayClientMessage: (t, bar) => { assert.equal(bar, true); p.bar.push([t.key, ...t.args]) },
      stages: {has: s => owned.has(s), add: s => owned.add(s)}}
    p.source = {getPlayerOrException: () => p, getServer: () => server, hasPermission: n => { assert.equal(n, 2); return op }}
    p.createCommandSourceStack = () => p.source
    server.players.push(p)
    for (const fn of hooks['player.loggedIn']) fn({player: p, server})
    return p
  }
  return {g, server, join, team, book, hooks, commands,
    say: (p, command) => commands[command]({getSource: () => p.source}),
    pick: (p, name) => { for (const fn of hooks['net.dataReceived']) fn({player: p, data: {getString: k => k === 'pick' ? name : ''}}, 'everlit_tier') },
    pulse(times = 1) { for (let i = 0; i < times; i++) for (const fn of hooks['server.tick'].slice(-1)) fn({server}) },
    done(p) { for (const fn of hooks['quest.completed']) fn({getPlayer: () => p}); while (later.length) later.shift()() },
    state: () => g.everlitTier.now(server), clock: () => server.persistentData.getInt('everlit_tier_clock')}
}
const listed = vm.createContext({global: {}})
vm.runInContext(read('server_scripts/everlit_generated_tribute.js'), listed)
const ids = Object.fromEntries(Object.entries(listed.global.everlitTributes).map(([id, key]) => [key, id]))
assert.equal(tributes.length, 42)
assert.deepEqual(Object.keys(ids).sort(), tributes.map(q => q.key).sort())
assert(tributes.every(q => q.tasks.length === 1 && q.tasks[0].submit && q.tasks[0].count % 2 === 0))

// 房主第一次进新世界收到选择通知，普通队员只看到一行说明。
{
  const w = world()
  const owner = w.join({owner: true})
  assert.deepEqual(owner.sent, [{open: 1, left: 20, single: 1}])
  assert.deepEqual(owner.said, [])
  const guest = w.join()
  assert.deepEqual([guest.sent, guest.said], [[], [['tier.wait']]])
  w.pick(guest, 'traveler')
  assert.deepEqual([w.state(), guest.said.at(-1)], ['open', ['tier.pick.owner']])
  w.pick(owner, 'later')
  assert.deepEqual([w.state(), owner.said.at(-1)], ['open', ['tier.later', '20']])
  w.pick(owner, 'nonsense')
  assert.equal(w.state(), 'open')
  // 标准档可以反悔，旅人档不行。
  w.pick(owner, 'standard')
  assert.deepEqual([w.state(), owner.said.at(-1), owner.sent.at(-1)], ['standard', ['tier.pick.standard', '20'], {done: 'standard'}])
  assert.equal(w.say(owner, 'everlit_tier'), 1)
  assert.deepEqual(owner.sent.at(-1), {open: 1, left: 20, single: 1})
  const said = owner.said.length
  w.pick(owner, 'later')
  assert.equal(owner.said.length, said, '已经选了标准，关掉界面不再说没选')
  assert.equal(w.say(owner, 'everlit_tier traveler'), 1)
  assert.deepEqual([w.state(), guest.said.at(-1)], ['traveler', ['tier.all.traveler']])
  for (const name of ['standard', 'traveler', 'expert']) {
    w.pick(owner, name)
    assert.deepEqual([w.state(), owner.said.at(-1)], ['traveler', ['tier.pick.locked']])
  }
  assert.equal(w.g.everlitExpert.start(owner.source), 'traveler')
  const sent = owner.sent.length
  w.say(owner, 'everlit_tier')
  assert.equal(owner.sent.length, sent, '锁定以后不再打开界面')
  assert.deepEqual(owner.said.at(-1), ['tier.now.traveler'])
}
// 专家档走原来的锁定流程，和旅人档互斥。
{
  const w = world({single: false})
  const admin = w.join({op: true}), guest = w.join()
  assert.equal(admin.sent[0].single, 0)
  w.g.everlitExpert.start = source => { w.server.persistentData.putInt('everlit_expert_rule', 2); return 'started' }
  w.pick(admin, 'expert')
  assert.deepEqual([w.state(), admin.sent.at(-1), admin.said.at(-1), guest.said.at(-1)],
    ['waiting', {done: 'started'}, ['expert.started'], ['tier.all.expert']])
  w.pick(admin, 'traveler')
  assert.equal(w.state(), 'waiting')
  w.server.persistentData.putInt('everlit_expert_rule', 1)
  const back = w.join({op: true}), again = w.join({stages: ['everlit_expert_seen']})
  assert.deepEqual([w.state(), back.sent, back.said, again.said], ['expert', [], [['expert.live']], []])
}
// 时间窗口：过期、已有灯塔、已经点过灯都不能选，也不再弹界面。
for (const setup of [{clock: 24000}, {now: 24000}, {towers: [{lit: false}]}]) {
  const w = world(setup), p = w.join({owner: true})
  assert.deepEqual([p.sent, p.said], [[], []])
  assert.equal(w.say(p, 'everlit_tier standard'), 0)
  assert.deepEqual([w.state(), p.said.at(-1)], ['open', ['tier.pick.late']])
}
for (const stage of ['everlit_lit_ch1', 'everlit_lit_final']) {
  const w = world(), p = w.join({owner: true, stages: [stage]})
  assert.deepEqual(p.sent, [])
}
// 首日只算有人在线的时间。空转一夜不耗，有人时照走，剩五分钟提醒一次。
{
  const w = world({single: false, now: 100})
  w.pulse(5000)
  assert.equal(w.clock(), 100)
  const admin = w.join({op: true}), guest = w.join()
  assert.equal(admin.sent.length, 1)
  w.pulse(178)
  assert.deepEqual([w.clock(), admin.said], [17900, []])
  w.pulse(40)
  assert.deepEqual(admin.said, [['tier.soon', '5']])
  assert.deepEqual(guest.said, [['tier.wait']])
  w.pulse(1000)
  assert.equal(w.clock(), 24000)
  assert.equal(w.say(admin, 'everlit_tier traveler'), 0)
  w.server.tickCount = 101
  const old = world({now: 900000})
  old.pulse()
  assert.equal(old.clock(), 24000)
}
console.log('难度选择的权限、时间窗口、反悔、互斥、提醒和旧世界通过')

// 旅人档交差：轮到哪一项替哪一项记一半，只抬不加，组队退队都不会多给。
{
  const w = world(), p = w.join({owner: true}), data = w.team('solo')
  w.pulse()
  assert.deepEqual(data.writes, [], '没选旅人档不动进度')
  w.pick(p, 'traveler')
  assert.deepEqual(data.writes, [], '前置没做完先不记')
  data.open.add('ch1_tribute_artisan')
  data.open.add('final_tribute_builder')
  data.open.add('ch2_tribute_nexus')
  data.progress.set('ch2_tribute_nexus', 30)
  w.done(p)
  assert.deepEqual(data.writes, [['ch1_tribute_artisan', 8], ['final_tribute_builder', 512]])
  assert.deepEqual(p.said.at(-1), ['tier.credit'])
  const lines = p.said.length
  w.done(p)
  w.pulse(3)
  assert.equal(data.writes.length, 2)
  assert.equal(p.said.length, lines)
  data.progress.set('ch1_tribute_artisan', 16)
  w.pulse()
  assert.equal(data.writes.length, 2)
  // 换到新队伍：新队自己的进度抬到一半，和带来的进度不相加。
  p.team = 'party'
  const party = w.team('party')
  party.open.add('ch1_tribute_artisan')
  party.open.add('ch1_tribute_nexus')
  party.progress.set('ch1_tribute_artisan', 8)
  w.pulse()
  assert.deepEqual(party.writes, [['ch1_tribute_nexus', 8]])
  party.locked = true
  party.open.add('ch1_tribute_arcane')
  w.pulse()
  assert.equal(party.writes.length, 1, '锁定的队伍不动')
  w.done(null)
}
// 灯塔：不碰燃料箱，两路一起续满。拿旅人档以外的两档对照。
{
  const w = world(), p = w.join({owner: true}), api = w.g.everlitBeacon
  let opened = 0
  w.server.getLevel = () => ({isLoaded: () => true, getServer: () => w.server, getBlock: () => { opened++; return {inventory: {getSlots: () => 0}} }})
  const tower = level => ({dim: 'test', x: 0, y: 70, z: 0, lit: true, level, harvestUntil: 0, builderUntil: 0, grid: ''})
  let b = tower(3)
  assert.equal(api.fuelOnce(w.server, b, 500), false)
  assert.deepEqual([b.harvestUntil, b.builderUntil, opened], [0, 0, 1])
  w.pick(p, 'traveler')
  assert.equal(api.fuelFree(w.server), true)
  opened = 0
  for (const level of [1, 9, 10, 40]) {
    b = tower(level)
    assert.equal(api.fuelOnce(w.server, b, 500), true)
    assert.deepEqual([b.harvestUntil, b.builderUntil, opened], [24500, 24500, 0])
    assert.equal(api.fuelOnce(w.server, b, 600), false)
    assert.equal(api.fuelOnce(w.server, b, 24500), true)
  }
  assert.equal(api.fuelRate(w.server, 'harvest'), 1, '倍率不能变成零')
  const keys = api.statusLines(w.server.getLevel(), b, 24600).map(t => t.key)
  assert(keys.includes('everlit.beacon.hearth.free') && keys.includes('everlit.beacon.kiln.free'))
  // 万一旅人档的世界被人手动加了专家数据包，以专家档为准，不能两头占便宜。
  w.server.persistentData.putInt('everlit_expert_rule', 1)
  assert.deepEqual([api.fuelFree(w.server), w.state()], [false, 'expert'])
}
// 怪物打玩家少四分之一，首领、摔落、玩家互殴和怪物之间都不变。
{
  const w = world(), p = w.join({owner: true})
  const mob = (type, monster = true) => ({type, isMonster: () => monster, isPlayer: () => false, getServer: () => w.server})
  const hit = (victim, attacker) => {
    let amount = 8
    w.g.everlitTierHurt({getEntity: () => victim, getSource: () => ({getActual: () => attacker}), getAmount: () => amount,
      setAmount: n => { amount = n }})
    return amount
  }
  assert.equal(hit(p, mob('minecraft:zombie')), 8)
  w.pick(p, 'traveler')
  assert.equal(hit(p, mob('minecraft:zombie')), 6)
  assert.equal(hit(p, mob('minecraft:wither')), 8)
  assert.equal(hit(p, null), 8)
  assert.equal(hit(p, mob('minecraft:player', false)), 8)
  assert.equal(hit(mob('minecraft:cow'), mob('minecraft:zombie')), 8)
  // 换维度的提示用实际倍率。塔外威胁关着、维度不加强时不出声。
  const travel = dimension => { p.level = {dimension}; w.g.everlitDangerNotice({getEntity: () => p}) }
  travel('minecraft:the_nether')
  assert.deepEqual(p.bar, [])
  w.g.everlitDanger.set(w.server, true)
  travel('minecraft:the_nether')
  travel('unknown:place')
  assert.deepEqual(p.bar, [['everlit.danger.here', '1.20', '1.10']])
  w.server.persistentData.putInt('everlit_expert_rule', 1)
  travel('minecraft:the_nether')
  assert.deepEqual(p.bar.at(-1), ['everlit.danger.here', '1.40', '1.20'])
}
console.log('旅人档交差减半、灯塔免油、减伤和换维度提示通过')

// ---------- 客户端 ----------
for (const [width, height] of [[320, 240], [427, 240], [480, 270], [960, 540]]) {
  const env = vm.createContext({Platform: {isClientEnvironment: () => false}, global: {}, Text: {translate: key => key}})
  vm.runInContext(read('startup_scripts/everlit_tier_screen.js'), env)
  for (const page of ['pick', 'traveler', 'expert']) {
    const plan = env.everlitTierLayout(width, height, page, 120)
    for (const [i, box] of plan.boxes.entries()) {
      assert(box.x >= 0 && box.y >= 0 && box.x + box.w <= width && box.y + box.h <= height, page + ' 出界')
      for (const next of plan.boxes.slice(i + 1)) {
        assert(box.x + box.w <= next.x || next.x + next.w <= box.x || box.y + box.h <= next.y || next.y + next.h <= box.y, page + ' 重叠')
      }
    }
  }
}
function client({single = true} = {}) {
  const handlers = {}, sent = [], closed = [], log = []
  let now = 1000, phase = 'none', drawn = 0
  class Alert { constructor(back, title) { this.back = back; this.title = title; this.width = 480; this.height = 270 } equals(o) { return this === o } }
  // 传组件进去，真的引擎分不清重载。
  const plainText = s => { assert.equal(typeof s, 'string', '量字只能传普通字符串'); return s.length * 6 }
  const font = {width: plainText, wordWrapHeight: s => plainText(s) && 18}
  const mc = {player: {isAlive: () => true, sendData: (c, d) => sent.push(plain(d))}, level: {}, screen: null, font,
    setScreen(s) {
      mc.screen = s
      if (!s) return
      s.kids = [{vanilla: true}]
      handlers['ScreenEvent$Init$Post']({getScreen: () => s, getListenersList: () => s.kids,
        removeListener: k => s.kids.splice(s.kids.indexOf(k), 1), addListener: k => s.kids.push(k)})
    }}
  class Rows { constructor(rows) { return List.from(rows) } }
  const Button = {builder: (text, fn) => ({bounds: (x, y, w, h) => ({build: () => ({text, press: fn, onPress: fn, x, y, w, h, isFocused: () => false})})})}
  const env = vm.createContext({Platform: {isClientEnvironment: () => true}, Date: {now: () => now},
    console: {info: s => log.push(s), error: s => assert.fail(s)},
    Text: {translate: (key, ...args) => ({key, args, getString: () => key}), empty: () => ({})},
    Java: {loadClass: name => name.endsWith('.Minecraft') ? {getInstance: () => mc} : name.endsWith('.AlertScreen') ? Alert :
      name.endsWith('.Button') ? Button : name.endsWith('.ArrayList') ? Rows :
      name.endsWith('.RenderSystem') ? {enableBlend() {}, disableBlend() {}, defaultBlendFunc() {}, setShaderColor() {}} : class {}},
    ForgeEvents: {onEvent: (name, fn) => { handlers[name.split('.').pop()] = fn }},
    global: {everlitOpeningPhase: () => phase, everlitOpeningTake: () => { phase = 'none'; return 7900 },
      everlitOpeningClose: c => closed.push(c), everlitOpeningScene: () => { drawn++ }}})
  vm.runInContext(read('startup_scripts/everlit_tier_screen.js'), env)
  const g = {guiWidth: () => 480, guiHeight: () => 270, pose: () => ({pushPose() {}, popPose() {}, translate(x, y, z) { assert(z > 600) }}),
    flush() {}, fill(...n) { n.forEach(v => assert(Number.isInteger(v))) }, blit() {},
    drawString() { assert.fail('这个方法在引擎里有歧义') },
    drawWordWrap(f, t, x, y, w, color) { assert(t.key && w > 100); assert((color >>> 24) >= 8) }}
  return {mc, sent, closed, log, env, global: env.global, handlers, drawn: () => drawn,
    phase: p => { phase = p },
    tick(n = 1) { for (let i = 0; i < n; i++) handlers['TickEvent$ClientTickEvent']({phase: 'END'}) },
    pass: ms => { now += ms },
    paint() { let stop = false; handlers['ScreenEvent$Render$Pre']({getScreen: () => mc.screen, setCanceled: v => { stop = v },
      getGuiGraphics: () => g, getMouseX: () => 200, getMouseY: () => 100}); return stop },
    press: name => mc.screen.kids.find(k => k.text.key === 'everlit.tier.' + name).press(),
    names: () => mc.screen.kids.map(k => k.text.key.replace('everlit.tier.', '')),
    key(code) { let stop = false; handlers['ScreenEvent$KeyPressed$Pre']({getScreen: () => mc.screen, getKeyCode: () => code, setCanceled: v => { stop = v }}); return stop },
    open: () => env.global.everlitTierNotice({left: 18, single})}
}
// 巡检曾在英文页打开前就截图、点下一步。沿用上面的真实界面回调，刻和渲染帧分开推进。
for (const tag of ['en-s3', 'en-small', 'zh-s1', 'zh-s2', 'zh-s3']) {
  const c = client(), shots = []
  let now = 1000
  const tour = vm.createContext({global: c.global, Date: {now: () => now}, ForgeEvents: {onEvent() {}},
    Java: {loadClass: name => {
      if (name.endsWith('.ClientQuestFile')) return {INSTANCE: {getAllChapters: () => []}}
      if (name.endsWith('.ArrayList')) return class {constructor() {return new List()}}
      if (name.endsWith('.Screenshot')) return {grab: (_, file) => shots.push([file, c.global.everlitTierView()?.page])}
      throw Error(name)
    }}})
  vm.runInContext(fs.readFileSync('tools/ci/everlit_ci_tour.js', 'utf8'), tour)
  const state = tour.EVERLIT_TOUR
  state.steps = tour.everlitTourSteps(c.mc).filter(step => step.name.startsWith('tier-') && step.name.endsWith(tag))
  state.step = 0
  c.mc.getMainRenderTarget = () => ({})
  function frame(ms) {
    now += ms
    c.pass(ms)
    if (c.mc.screen) c.paint()
    state.frames++
    tour.everlitTourTick(c.mc)
  }
  frame(0)
  for (let i = 0; i < 18; i++) { c.tick(); frame(50) }
  assert.deepEqual(shots, [], '900 毫秒时还没到打开选择页的第 20 刻')
  if (tag === 'en-small') frame(4000)
  assert.equal(state.step, 0)
  c.tick(2)
  frame(50)
  now += 2000
  tour.everlitTourTick(c.mc)
  assert.equal(state.step, 0, '时间过去了但还没有画满三帧')
  const pick = c.mc.screen
  c.mc.screen = null
  frame(50)
  c.mc.screen = pick
  for (let i = 0; i < 4; i++) frame(50)
  assert.equal(state.step, 0, '被别的界面打断后重新等待渐显')
  for (let i = 0; i < 100 && state.step < state.steps.length; i++) frame(50)
  assert.deepEqual(shots, ['pick', 'traveler', 'expert'].map(page => ['tier-' + page + '-' + tag + '.png', page]))
  assert.deepEqual(c.sent, [])
  assert.equal(c.mc.screen, null)
  state.step = 0
  frame(0)
  assert.throws(() => frame(30001), /tier-pick/)
  assert.equal(shots.length, 3, '超时不能拿别的画面充数')
}
// 等片头放完、没有别的界面、人还活着，才打开。
{
  const c = client()
  c.tick(200)
  assert.equal(c.mc.screen, null)
  c.open()
  assert.equal(c.global.everlitTierWaiting(), true)
  c.phase('play')
  c.tick(200)
  assert.equal(c.mc.screen, null)
  c.phase('hold')
  c.mc.player.isAlive = () => false
  c.tick(5)
  assert.equal(c.mc.screen, null)
  c.mc.player.isAlive = () => true
  c.tick()
  assert.deepEqual(c.names(), ['traveler', 'standard', 'expert', 'button.later'])
  assert.equal(c.global.everlitTierWaiting(), false)
  for (const ms of [0, 100, 400]) { c.pass(ms); assert.equal(c.paint(), true) }
  assert.deepEqual([c.drawn(), c.log], [3, ['[everlit-tier] shown']])
  assert.equal(c.key(256), false, '第一页的 Esc 走原版关闭')
  // 锁定的两档都要再确认一次，第二页 Esc 回到第一页。
  c.press('expert')
  assert.deepEqual([c.names(), c.mc.screen.title.key], [['expert.go', 'back'], 'everlit.tier.expert.ask'])
  c.paint()
  assert.equal(c.key(65), false)
  assert.equal(c.key(256), true)
  assert.equal(c.names().length, 4)
  c.press('traveler')
  c.paint()
  c.press('back')
  c.press('traveler')
  assert.deepEqual(c.sent, [])
  c.press('traveler.go')
  assert.deepEqual([c.mc.screen, c.sent, c.global.everlitTierReenter], [null, [{pick: 'traveler'}], false])
  assert.deepEqual(c.closed, [8400])
  c.tick(100)
  assert.equal(c.mc.screen, null)
  assert.equal(c.sent.length, 1)
}
// 没有片头的登录稳一秒再出现，中途开了别的界面重新等。Esc、关掉都算以后再说，只发一次。
{
  const c = client()
  c.open()
  c.tick(15)
  c.mc.screen = {equals: () => false}
  c.tick()
  c.mc.screen = null
  c.tick(19)
  assert.equal(c.mc.screen, null)
  c.tick()
  assert.equal(c.names().length, 4)
  c.mc.screen = null
  c.tick(3)
  assert.deepEqual(c.sent, [{pick: 'later'}])
  // 被死亡界面这类东西顶掉时让开，不替玩家作答。
  c.open()
  c.tick(20)
  c.mc.screen = {equals: () => false}
  c.tick(3)
  assert.equal(c.sent.length, 1)
  c.open()
  c.handlers['ClientPlayerNetworkEvent$LoggingOut']()
  c.mc.screen = null
  c.tick(100)
  assert.equal(c.mc.screen, null)
}
// 重进世界：只有房主在单人世界里选专家档，并且服务端确认锁定以后才走。
function reopen({done, single = true, rows, fail}) {
  const c = client({single})
  const steps = []
  c.open()
  c.tick(20)
  c.press('expert')
  assert.deepEqual(c.names()[0], single ? 'expert.go' : 'expert.go_server')
  c.press(c.names()[0])
  const ticks = [], net = []
  const classes = {GenericDirtMessageScreen: class {}, TitleScreen: class { constructor() { this.home = true } },
    SelectWorldScreen: class { constructor(back) { assert(back.home); this.list = true } }, ArrayList: class { constructor(r) { return List.from(r) } },
    Minecraft: {getInstance: () => mc}}
  const mc = {level: {disconnect: () => steps.push('disconnect')},
    getSingleplayerServer: () => ({getWorldData: () => ({getLevelName: () => '新的世界'})}),
    clearLevel: () => { steps.push('clear'); mc.level = null }, setScreen: s => steps.push(s.list ? 'list' : 'screen'),
    getLevelSource: () => ({findLevelCandidates: () => 'all', loadLevelSummaries: all => { assert.equal(all, 'all'); if (fail) throw Error('disk'); return {join: () => rows} }}),
    createWorldOpenFlows: () => ({loadLevel: (home, id) => { assert(home.home); steps.push('load ' + id) }})}
  const env = vm.createContext({global: c.global, Date: {now: () => 500000}, console: {info() {}, error() {}},
    Text: {translate: key => key}, Java: {loadClass: name => classes[name.split('.').pop()]},
    NetworkEvents: {dataReceived: (name, fn) => { assert.equal(name, 'everlit_tier'); net.push(fn) }},
    ClientEvents: {tick: fn => ticks.push(fn)}})
  vm.runInContext(read('client_scripts/everlit_tier.js'), env)
  net[0]({data: {getInt: () => 0, getString: () => done}})
  for (let i = 0; i < 10; i++) ticks[0]()
  return steps
}
const row = (id, name, last) => ({getLevelId: () => id, getLevelName: () => name, getLastPlayed: () => last})
const saves = [row('a', '新的世界', 100), row('b', '别的世界', 500900), row('新的世界 (2)', '新的世界', 500300)]
assert.deepEqual(reopen({done: 'started', rows: saves}), ['disconnect', 'clear', 'load 新的世界 (2)'])
assert.deepEqual(reopen({done: 'started', rows: saves.slice(0, 2)}), ['disconnect', 'clear', 'list'])
assert.deepEqual(reopen({done: 'started', rows: saves, fail: true}), ['disconnect', 'clear', 'list'])
assert.deepEqual(reopen({done: 'late', rows: saves}), [])
assert.deepEqual(reopen({done: 'started', single: false, rows: saves}), [])
// 服务端的通知要原样带到界面。
{
  let info
  const net = []
  const env = vm.createContext({global: {everlitTierNotice: v => { info = plain(v) }}, ClientEvents: {tick() {}},
    NetworkEvents: {dataReceived: (n, fn) => net.push(fn)}})
  vm.runInContext(read('client_scripts/everlit_tier.js'), env)
  const data = {open: 1, left: 12, single: 1}
  net[0]({data: {getInt: k => data[k] || 0, getString: () => ''}})
  assert.deepEqual(info, {left: 12, single: true})
}
// 界面和聊天用到的每一条文字，中英文都要有，占位符个数要一致。
const lang = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json', 'utf8'))
const used = new Set()
for (const name of ['traveler', 'standard', 'expert']) for (const part of ['', '.tag', '.text']) used.add('tier.' + name + part)
for (const name of ['traveler', 'expert']) for (const part of ['ask', 'go', 1, 2, 3, 4, 5]) used.add(`tier.${name}.${part}`)
for (const key of ['title', 'sub', 'back', 'button.later', 'expert.go_server', 'later', 'credit', 'soon', 'wait', 'all.traveler', 'all.expert',
  ...['open', 'standard', 'traveler', 'expert', 'waiting'].map(k => 'now.' + k),
  ...['standard', 'traveler', 'owner', 'late', 'locked'].map(k => 'pick.' + k)]) used.add('tier.' + key)
for (const key of ['expert.traveler', 'expert.live', 'danger.on', 'danger.off', 'danger.here', 'grid.free', 'beacon.hearth.free', 'beacon.kiln.free']) used.add(key)
for (const key of used) {
  const zh = lang.zh_cn['everlit.' + key], en = lang.en_us['everlit.' + key]
  assert(zh && en, key)
  assert.equal(zh.split('%s').length, en.split('%s').length, key)
}
const spare = Object.keys(lang.zh_cn).filter(k => k.startsWith('everlit.tier.') && !used.has(k.slice(8)))
assert.deepEqual(spare, [], '没有用到的文字')
console.log('选择界面的时机、确认、Esc、让位、重进世界和双语文字通过')
