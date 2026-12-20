const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const file = path.resolve(__dirname, '../../pack/kubejs/server_scripts/everlit_beacon.js')
const src = fs.readFileSync(file, 'utf8')
let click, oil = {}, saved = '', now = 0
const uid = '01234567-89ab-4def-8321-0123456789ab'
const team = {id: '3aa994f2-a721-4a37-b539-058f71c41b8a', owner: false}
const env = {global: {everlitParty: () => team}, JsonIO: {read: () => null}, BlockPos: class {},
  BlockEvents: {placed(){}, broken(){}, rightClicked(id, f){click = f}}, ServerEvents: {tick(){}},
  Text: {translate: (id, ...args) => [id, ...args]}}
vm.createContext(env)
const level = {dimension:'test', isLoaded:() => true, getBlock:() => ({inventory:box})}
const server = {getLevel:() => level, persistentData: {
  getString:() => saved, putString:(k,v) => {saved = v}, getLong:() => now,
  getInt:k => oil[k] || 0, putInt:(k,v) => {oil[k] = v}
}}
let enabled = true, emptyHand = true, intact = true
const player = {stages:{has:() => enabled},isSpectator:() => false,isShiftKeyDown:() => true,
  isCreative:() => false, uuid: uid, getOffhandItem:() => ({isEmpty:() => emptyHand}),tell(){}}
function boot() {
  vm.runInContext(src, env)
  env.everlitBeaconCheck = (l,x,y,z,n) => ({ok:intact && n === 9,problems:['broken']})
  env.everlitBeaconWrongText = () => 'broken'
  return env.global.everlitBeacon
}
const plain = (n, x=0) => ({x,y:70,z:0,dim:'test',lit:true,level:n,harvestUntil:0,builderUntil:0,grid:''})
let box, visits=0
function stack(tier,count,lane='harvest') {
  return {tier,count,lane,isEmpty(){return this.count===0}, getCount(){return this.count},
    hasTag(tag){return tag === 'everlit:fuel_' + lane || tag === 'everlit:fuel_' + lane + '_t' + tier}}
}
function stock(items, limit=64) {
  visits=0
  box={getSlots:()=>items.length,getStackInSlot(i){visits++;return items[i]},
    extractItem(i,n,simulate){assert.equal(simulate,false);const s=items[i],take=Math.min(limit,s.count,n)
      s.count-=take;return stack(s.tier,take,s.lane)}}
}
let api=boot(), b=plain(9)
api.save(server,[b])
const relay={id:'everlit:relay_nine',count:3,nbt:null,shrink(n){this.count-=n},isEmpty(){return !this.count}}
function upgrade() {click({level,block:b,server,player,hand:'MAIN_HAND',item:relay,cancel(){}})}
upgrade()
b.grid=uid
enabled=false;upgrade();enabled=true
emptyHand=false;upgrade();emptyHand=true
intact=false;upgrade();intact=true
relay.nbt={};upgrade();relay.nbt=null
b.level=8;upgrade();b.level=9
b.grid='party_'+team.id;upgrade()
assert.equal(relay.count,3)
b.harvestUntil=24000;b.builderUntil=300
team.owner=true;upgrade()
assert.equal(b.level,10)
assert.equal(b.harvestUntil,12000)
assert.equal(b.builderUntil,100)
assert.equal(b.builderCredit,1)
assert.equal(relay.count,2)
b.grid=uid;upgrade()
assert.equal(b.level,11)
assert.equal(b.harvestUntil,6000)
assert.equal(b.builderUntil,0)
assert.equal(b.builderCredit,3)
assert.equal(relay.count,1)
api=boot();b=api.load(server)[0]
assert.equal(b.level,11);assert.equal(b.builderCredit,3)
assert.ok(Math.abs(env.everlitBeaconRadius(b,0)-122.66666666)<1e-6)
assert.equal(env.everlitBeaconRadius(b,6000),112)
for (let n=9;n<=40;n++) {
  const beacon=plain(n)
  const rate=2**(n-9)
  const pack=stack(4,64)
  stock([pack])
  assert.equal(api.fuelOnce(server,beacon,0),true)
  const spent=Math.min(64,Math.ceil(rate/1920))
  assert.equal(pack.count,64-spent)
  assert.equal(beacon.harvestUntil,Math.floor(1920*spent/rate)*100)
  assert.equal(beacon.harvestCredit||0,1920*spent%rate)
  if (n>9) {
    const base=env.everlitBeaconRadius({...beacon,harvestUntil:100},0)
    assert.ok(base>112 && base<128)
    const prev=n===10?112:112+16*(n-10)/(n-9)
    assert.ok(Math.abs(base-prev-16/((n-9)*(n-8)))<1e-10)
  }
}
const tab = plain(18)
tab.grid=uid
const key='everlit_oil_'+uid+'_harvest'
oil[key]=2
let sample=stack(1,4)
stock([sample],1)
assert.equal(api.fuelOnce(server,tab,100),true)
assert.equal(sample.count,3)
assert.equal(oil[key],0)
assert.equal(tab.harvestUntil,200)
assert.equal(tab.harvestCredit,208)
assert.equal(api.fuelOnce(server,tab,100),false)
assert.equal(sample.count,3)
stock([sample],0)
assert.equal(api.fuelOnce(server,tab,200),false)
assert.equal(sample.count,3)
assert.equal(tab.harvestCredit,208)
stock([sample],1)
assert.equal(api.fuelOnce(server,tab,200),true)
assert.equal(tab.harvestCredit,448)
assert.equal(tab.harvestUntil,200)
assert.equal(api.fuelOnce(server,tab,300),true)
assert.equal(tab.harvestUntil,400)
assert.equal(tab.harvestCredit,176)

const all=Array.from({length:128},(_,i)=>plain(1,(i-64)*512-1))
api.save(server,all)
let compared=0
const inside=env.everlitBeaconWithin
env.everlitBeaconWithin=(...a)=>{compared++;return inside(...a)}
for(const tower of all){
  const x=tower.x+0.5
  assert.equal(api.covers(server,'test',x+24,0.5),true)
  assert.equal(api.covers(server,'test',x+24.01,0.5),false)
}
assert.equal(compared,256)
for(const b of all){b.level=100;b.builderUntil=100}
api.save(server,all)
compared=0
for(const tower of all){
  const x=tower.x+0.5
  assert.equal(api.covers(server,'test',x+191,0.5),true)
  assert.equal(api.covers(server,'test',x+192,0.5),false)
}
assert.equal(compared,256)
for (const n of [1,9,10,30,100,1100]) {
  stock(Array.from({length:54},()=>stack(1,0)))
  assert.equal(api.fuelOnce(server,plain(n),100),false)
  assert.equal(visits,54)
}
console.log('逐级升级、油路权限、余量折算、重启、双路、局部提取和范围索引通过')
let draws=0
env.Math=Object.create(Math)
env.Math.random=()=>{draws++;return 0.5}
env.everlitBeaconGrowAt=()=>1
for(const builderUntil of [0,100]) {
  const cost=n=>{
    draws=0
    const hits=api.growCrops(server,{...plain(n),harvestUntil:100,builderUntil},0)
    assert.equal(draws,hits*2)
    return hits
  }
  const baseline=cost(9)
  assert.equal(baseline,Math.ceil(Math.PI*(builderUntil?168:112)**2/144))
  for(const n of [10,16,101,2000])assert.equal(cost(n),baseline)
}
