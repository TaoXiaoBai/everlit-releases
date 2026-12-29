// Server clock, advancement and storage adapters. Actual weapon predicates are checked by Forge.
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const db = new Map()
const earned = []
let now = 1000, commands, tick, login, said = []
class Fake {}
const data = {getAllKeys: () => ({iterator: () => ({hasNext: () => false})}), remove: k => db.delete(k), contains: k => db.has(k), getBoolean: k => !!db.get(k), putBoolean: (k, v) => db.set(k, v)}
for (const t of ['Int','Long','String']) {
  data['put'+t] = (k,v) => db.set(k, v)
  data['get'+t] = k => db.get(k) ?? (t === 'String' ? '' : 0)
}
const script = fs.readFileSync('pack/kubejs/server_scripts/everlit_trials.js','utf8')
function load() {
  const ctx = vm.createContext({
    global:{everlitAccountId:p=>p.uuid}, Date:{now:() => now}, Text:{translate: (k, ...rest) => rest.length ? k + ' ' + rest.join('|') : k},
    ServerEvents:{commandRegistry(f){commands=f}, tick(f){tick=f}}, PlayerEvents:{loggedIn(f){login=f}}, console,
    Java:{loadClass: name => name.endsWith('.FakePlayer') ? Fake : class { constructor(ns,path) { this.path = path } }}
  })
  vm.runInContext(script,ctx)
  return ctx
}
let ctx = load()
function player(id) {
  const name = key => id + '/' + key
  return {
    uuid: id, username: 'Name_' + id, isSpectator: () => false, isCreative: () => false, tell: t => said.push(id + ' ' + t),
    level: {dimension:'minecraft:overworld', isClientSide:() => false},
    stages:{has: key => key === 'everlit_lit_ch5'},
    server: {persistentData:data, getAdvancements: () => ({getAdvancement: key => key.path})},
    getAdvancements: () => ({
      getOrStartProgress: key => ({isDone: () => earned.includes(name(key))}),
      award(key, criterion) { assert.equal(criterion,'record'); earned.push(name(key)); return true }
    })
  }
}
let p = player('first')
const other = player('other')
const send = (p, id) => ctx.global.everlitTrialTravel({getEntity:()=>p,getTo:()=>({location:()=>id})})
const travel = (...names) => names.forEach(name=>send(p,name))
const home = 'minecraft:overworld', hell = 'minecraft:the_nether'
const start = key => ctx.everlitTrialStart(p, key, now)
p.isCreative = () => true
assert.equal(start('nether'),0)
p = player('first')
p.level.dimension = hell
assert.equal(start('nether'),0)
p.level.dimension = home
assert.equal(start('nether'),1)
travel(home)
send(other,hell)
travel(home)
assert.equal(earned.length,0)
travel(hell)
now += 60001
travel(home)
assert.equal(earned.length,0)
assert.equal(start('nether'),1)
travel(hell)
p = player('first')
ctx = load()
now += 60000
travel(home,home)
assert.deepEqual(earned,['first/trial/race_nether'])
assert.equal(start('nether'),1, '完成以后还能重跑')
start('end')
travel('undergarden:undergarden')
start('sky')
travel('deeperdarker:otherside','minecraft:the_end',home)
assert.equal(earned.length,1)
travel('aether:the_aether','twilightforest:twilight_forest',home)
assert.equal(earned.length,1)
travel('aether:the_aether',home)
assert.ok(earned.includes('first/trial/race_sky'))
start('end')
now -= 1
travel('undergarden:undergarden','deeperdarker:otherside','minecraft:the_end',home)
assert.equal(earned.length,2)
start('end')
travel('undergarden:undergarden','deeperdarker:otherside','minecraft:the_end',home)
assert.ok(earned.includes('first/trial/race_end'))
const work = (who,kind,n) => ctx.global.everlitTrialProduction(who,{stage:'everlit_master_'+kind+'_'},n,now)
for (const n of [0,-1,1.5,5,16]) work(p,'artisan_gold',n)
for (let i=0;i<3;i++) work(p,'artisan_gold',4)
work(other,'artisan_gold',4)
assert.equal(earned.length,3)
work(p,'artisan_stone',4)
now += 60001
for (let i=0;i<3;i++) work(p,'artisan_stone',4)
assert.equal(earned.length,3)
now += 60000
work(p,'nexus_iron',1)
work(p,'artisan_stone',4)
work(p,'artisan_stone',4)
assert.equal(earned.length,4)
assert.equal(earned[3],'first/trial/rate_artisan')
const locked = player('locked')
locked.stages.has = () => false
for (let i=0;i<5;i++) work(locked,'artisan_stone',4)
assert.equal(earned.length,4)

// 本服排行：更慢不覆盖，一样快的先到先得，改名还是同一个人，奖励只有第一次。
{
  db.clear(); earned.length = 0
  const run = (who, ms) => { ctx.everlitTrialStart(who, 'nether', now); send(who, hell); now += ms; send(who, home) }
  const board = key => JSON.parse(db.get('everlit_race_top_' + key) || '[]').map(row => [row.n, row.t])
  const [a, b, c] = ['a', 'b', 'c'].map(player)
  run(a, 30000); run(b, 20000); run(c, 30000)
  assert.deepEqual(board('nether'), [['Name_b', 20000], ['Name_a', 30000], ['Name_c', 30000]])
  assert.equal(earned.length, 3)
  run(b, 25000)
  assert.deepEqual(board('nether')[0], ['Name_b', 20000])
  c.username = 'Renamed'
  run(c, 19950)
  assert.deepEqual(board('nether'), [['Renamed', 19950], ['Name_b', 20000], ['Name_a', 30000]])
  assert.equal(earned.length, 3, '重跑不再发奖')
  run(a, 60001)
  assert.equal(board('nether').length, 3)
  assert.equal(ctx.everlitRaceTime(19950), '0:19.9')
  assert.equal(ctx.everlitRaceTime(3 * 3600000 + 65000), '3:01:05')
  assert.equal(ctx.everlitRaceTime(125300), '2:05.3')

  // 主线用时：只认本人亲手点亮的那一刻。点灯走灯塔脚本自己的函数，发阶段模拟任务奖励（队友在线就会各发一份）。
  const tower = vm.createContext({global: ctx.global, console, JsonIO: {read: () => null}, Text: {translate: k => k}, Java: ctx.Java,
    BlockEvents: {placed() {}, broken() {}, rightClicked() {}}, ServerEvents: {tick() {}}})
  const code = name => fs.readFileSync('pack/kubejs/server_scripts/everlit_' + name + '.js', 'utf8')
  vm.runInContext(code('store') + code('beacon'), tower)
  tower.everlitBeaconCheck = () => ({ok: true, problems: []})
  ctx.global.everlitAccountId = p => p.uuid
  const online = []
  online.size = () => online.length
  online.get = i => online[i]
  const join = (id, x = 0) => {
    const who = player(id), old = online.findIndex(o => o.uuid === id)
    who.played = old < 0 ? 20 : online[old].played
    who.lamps = old < 0 ? new Set() : online[old].lamps
    who.stages = {has: k => who.lamps.has(k)}
    who.stats = {getPlayTime: () => who.played}
    who.server.players = online
    Object.assign(who, {x, z: 0})
    // 点灯发的凭据叫 lit，和路线凭据分开记
    const own = who.lit = old < 0 ? new Set() : online[old].lit
    who.getAdvancements = () => ({getOrStartProgress: key => ({isDone: () => own.has(key)}), award: key => own.add(key)})
    if (old < 0) online.push(who); else online[old] = who
    login({player: who})
    return who
  }
  const light = (who, level, x = 0) => tower.global.everlitBeacon.light(who.server, who.level, x, 70, 0, level, who)
  const pulse = () => tick({server: {tickCount: 50, players: online}})
  const stage = (lamp, ...who) => who.forEach(q => q.lamps.add('everlit_lit_' + lamp))
  const team = new Set(['A', 'B', 'N'])
  ctx.global.everlitParty = p => team.has(p.uuid) ? {id: 'red', has: id => team.has(id)} : null

  // A 点一级塔。B 在五百格外，N 站在塔边，两人都只收到阶段和凭据，不能上榜。
  let A = join('A'), B = join('B', 500), N = join('N', 5)
  A.played = 72100; B.played = 600; N.played = 900
  light(A, 1)
  assert.deepEqual([A.lit.size, B.lit.size, N.lit.size], [1, 0, 1])
  stage('ch1', A, B, N)
  pulse(); pulse()
  assert.deepEqual(board('ch1'), [['Name_A', 72100 * 50]])
  // 之后入队的人补领阶段，也不算
  const late = join('late')
  team.add('late')
  stage('ch1', late)
  pulse()
  assert.equal(board('ch1').length, 1)
  // B 后来自己点了一座，按他自己的时间记。已经亮着的塔再点一次、拆了重点，都不改。
  B.played = 80000
  light(B, 1, 500)
  pulse()
  assert.deepEqual(board('ch1'), [['Name_A', 72100 * 50], ['Name_B', 80000 * 50]])
  A.played = 90000
  light(A, 1); light(A, 1, 1000)
  pulse()
  assert.equal(board('ch1')[0][1], 72100 * 50)
  // 登录后第一个采样窗之前点亮，照样算数
  const quick = join('quick')
  quick.played = 40
  light(quick, 1, 2000)
  stage('ch1', quick)
  pulse()
  assert.deepEqual(board('ch1')[0], ['Name_quick', 2000])
  // 先点灯，前置任务后补完：时间按点灯那一刻，中间重进、重启都不丢
  A.played = 100000
  light(A, 2)
  pulse()
  assert.deepEqual(board('ch2'), [])
  A.played = 150000
  A = join('A')
  ctx = load(); ctx.global.everlitAccountId = p => p.uuid
  Object.assign(tower.global, {everlitRace: ctx.global.everlitRace})
  stage('ch2', A)
  pulse(); pulse()
  assert.deepEqual(board('ch2'), [['Name_A', 100000 * 50]])
  // 更新以前就有的进度划掉：有阶段的、只有凭据的，都不拿现在的时间充数
  const vet = player('vet')
  online.push(Object.assign(vet, {played: 5, lamps: new Set(['everlit_lit_ch1']), lit: new Set(['beacon/lit_l2'])}))
  const V = join('vet')
  light(V, 1, 3000); light(V, 2, 3000); light(V, 3, 3000)
  stage('ch2', V); stage('ch3', V)
  pulse()
  assert(!board('ch1').some(row => row[0] === 'Name_vet') && !board('ch2').some(row => row[0] === 'Name_vet'))
  assert.deepEqual(board('ch3'), [['Name_vet', 250]])
  // 创造点的不算，之后换回生存再点也不算第一次。机械手不算。
  const maker = join('maker')
  maker.isCreative = () => true
  light(maker, 1, 4000)
  maker.isCreative = () => false
  light(maker, 1, 4100)
  stage('ch1', maker)
  const hand = join('hand')
  Object.setPrototypeOf(hand, Fake.prototype)
  light(hand, 1, 4200)
  stage('ch1', hand)
  pulse()
  assert(!board('ch1').some(row => ['Name_maker', 'Name_hand'].includes(row[0])))
  // 管理员清榜以后再点同一级，不会重新记
  db.delete('everlit_race_top_ch1')
  A.played = 200000
  light(A, 1, 5000)
  pulse()
  assert.deepEqual(board('ch1'), [])
  assert.equal(earned.filter(k => k.startsWith('A/')).length, 0, '点灯不发路线奖励')
  const fresh = A
  // 原版统计对象没有便捷读法时，用原版的键去读。
  fresh.stats = {getValue: key => key === 'play' ? 40 : 0}
  ctx.Java = {loadClass: () => ({CUSTOM: {get: k => k}, PLAY_TIME: 'play'})}
  assert.equal(ctx.everlitRacePlayed(fresh), 2000)

  // 查榜只列前十和自己，不露账号；只有管理员能清空。
  const node = name => ({name, kids: {}, then(k) { this.kids[k.name] = k; return this }, executes(f) { this.run = f; return this }, requires(f) { this.need = f; return this }})
  let root
  commands({commands: {literal: node}, register: r => { root = r }})
  for (let i = 0; i < 12; i++) ctx.everlitRaceRecord(player('p' + i), 'sky', 100000 + i)
  said = []
  const last = player('p11')
  root.kids.top.kids.sky.run({getSource: () => ({getPlayerOrException: () => last})})
  assert.equal(said.length, 12)
  assert.ok(said[1].includes('1|Name_p0|1:40.0') && said[11].includes('mine 12|1:40.0'))
  assert.ok(said.every(line => !line.slice(4).includes('p11 ')))
  assert.deepEqual([root.kids.clear.need({hasPermission: n => n < 2}), root.kids.clear.need({hasPermission: n => n <= 2})], [false, true])
  // 专服控制台没有玩家实体。清榜成功后要向指令来源回执，不能先删榜再报错。
  const replies = [], before = board('nether'), awards = earned.slice()
  const sender = {getServer: () => last.server, sendSystemMessage: message => replies.push(message)}
  const consoleSource = {...sender, getPlayerOrException() { throw Error('requires a player') }}
  assert.equal(root.kids.clear.kids.sky.run({getSource: () => consoleSource}), 1)
  assert.deepEqual(board('sky'), [])
  assert.deepEqual(board('nether'), before)
  const admin = {...sender, getPlayerOrException: () => last}
  assert.equal(root.kids.clear.kids.nether.run({getSource: () => admin}), 1)
  assert.deepEqual(board('nether'), [])
  assert.deepEqual(replies, ['everlit.race.clear everlit.race.board.sky', 'everlit.race.clear everlit.race.board.nether'])
  assert.deepEqual(earned, awards)
  assert.deepEqual(Object.keys(root.kids.top.kids), ['nether', 'sky', 'end', 'ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'final'])
  // 坏数据不影响继续记。
  db.set('everlit_race_top_end', '{坏'); ctx.console = {warn() {}}
  assert.equal(ctx.everlitRaceRecord(last, 'end', 5), 1)
}
console.log('Leaderboard keeps one best time per account, ignores old beacons and never pays twice')
console.log('Timed routes and production passed including exact boundaries, restart, detours, late return and different owners')
