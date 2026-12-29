// Server clock, advancement and storage adapters. Actual weapon predicates are checked by Forge.
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const db = new Map()
const earned = []
let now = 1000, commands, tick, said = []
const data = {remove: k => db.delete(k)}
for (const t of ['Int','Long','String']) {
  data['put'+t] = (k,v) => db.set(k, v)
  data['get'+t] = k => db.get(k) ?? (t === 'String' ? '' : 0)
}
const script = fs.readFileSync('pack/kubejs/server_scripts/everlit_trials.js','utf8')
function load() {
  const ctx = vm.createContext({
    global:{everlitAccountId:p=>p.uuid}, Date:{now:() => now}, Text:{translate: (k, ...rest) => rest.length ? k + ' ' + rest.join('|') : k},
    ServerEvents:{commandRegistry(f){commands=f}, tick(f){tick=f}}, console,
    Java:{loadClass: () => class { constructor(ns,path) { this.path = path } }}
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

  // 主线用时：见到人之前就亮的塔不算，之后点亮的记当时玩了多久，只记一次。
  const list = who => { const own = new Map(); who.lamps = who.lamps || new Set(['everlit_lit_ch5']); who.stages = {has: k => who.lamps.has(k)}
    who.persistentData = {getBoolean: k => !!own.get(k), putBoolean: (k, v) => own.set(k, v)}
    who.stats = {getPlayTime: () => who.played}; return who }
  const old = list(player('old')), fresh = list(player('fresh'))
  old.lamps.add('everlit_lit_ch1'); old.played = 72000; fresh.played = 100
  const server = {tickCount: 50, players: {size: () => 2, get: i => [old, fresh][i]}}
  tick({server}); 
  assert.deepEqual(board('ch1'), [])
  fresh.played = 48000
  fresh.lamps.add('everlit_lit_ch1'); old.lamps.add('everlit_lit_ch2')
  tick({server: {...server, tickCount: 100}})
  assert.deepEqual(board('ch1'), [])
  tick({server})
  fresh.played = 90000
  tick({server})
  assert.deepEqual([board('ch1'), board('ch2'), board('ch5')], [[['Name_fresh', 2400000]], [['Name_old', 3600000]], []])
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
  root.kids.clear.kids.sky.run({getSource: () => ({getServer: () => last.server, getPlayerOrException: () => last})})
  assert.deepEqual(board('sky'), [])
  assert.deepEqual(Object.keys(root.kids.top.kids), ['nether', 'sky', 'end', 'ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'final'])
  // 坏数据不影响继续记。
  db.set('everlit_race_top_end', '{坏'); ctx.console = {warn() {}}
  assert.equal(ctx.everlitRaceRecord(last, 'end', 5), 1)
}
console.log('Leaderboard keeps one best time per account, ignores old beacons and never pays twice')
console.log('Timed routes and production passed including exact boundaries, restart, detours, late return and different owners')
