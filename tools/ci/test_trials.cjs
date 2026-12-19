// Server clock, advancement and storage adapters. Actual weapon predicates are checked by Forge.
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const db = new Map()
const earned = []
let now = 1000
const data = {remove: k => db.delete(k)}
for (const t of ['Int','Long','String']) {
  data['put'+t] = (k,v) => db.set(k, v)
  data['get'+t] = k => db.get(k) ?? (t === 'String' ? '' : 0)
}
const script = fs.readFileSync('pack/kubejs/server_scripts/everlit_trials.js','utf8')
function load() {
  const ctx = vm.createContext({
    global:{everlitAccountId:p=>p.uuid}, Date:{now:() => now}, Text:{translate: k => k},
    ServerEvents:{commandRegistry(){}},
    Java:{loadClass: () => class { constructor(ns,path) { this.path = path } }}
  })
  vm.runInContext(script,ctx)
  return ctx
}
let ctx = load()
function player(id) {
  const name = key => id + '/' + key
  return {
    uuid: id, isSpectator: () => false, isCreative: () => false, tell() {},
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
assert.equal(start('nether'),0)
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
console.log('Timed routes and production passed including exact boundaries, restart, detours, late return and different owners')
