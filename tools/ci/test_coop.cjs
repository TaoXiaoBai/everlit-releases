// From the repository root: node tools/ci/test_coop.cjs
// Synthetic sessions cover boundary cases in the shipped event handlers. FTB membership is tested in game.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict')
const callbacks=[], world = new Map(), balances=new Map, seen=new Set, effects=[], stages=new Set
const slot = (id,count=1,nbt=null) => ({id,count,nbt,getCount(){return this.count},getHoverName(){return this.id},
 shrink(n){assert(n<=this.count);this.count-=n},isEmpty(){return this.count===0}})
const ctx={global:{}, BlockEvents:{rightClicked(a,b){callbacks.push([b?a:null,b||a])}}, ServerEvents:{tick(){}},
 Java:{loadClass(){return class{constructor(...args){this.key=args.join(':')}}}},Text:{translate:(...a)=>a},Item:{of:slot}}
vm.createContext(ctx)
for(const file of ['generated_station','station','generated_harbor','harbor','generated_quay','quay','generated_dispatch','generated_freight','freight'])
 vm.runInContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_'+file+'.js','utf8'),ctx)
let stamps=[]
ctx.global.everlitCrewStamp=(s,p,k)=>stamps.push(k)
ctx.global.everlitParty=()=>null;let covered=true, coins=0, off
let now=0;ctx.global.everlitBeacon={now:()=>now,covers(){return covered}}
const beacons=fs.readFileSync('pack/kubejs/server_scripts/everlit_beacon.js','utf8')
vm.runInContext(beacons.slice(beacons.indexOf('global.everlitAccountId ='),beacons.indexOf('function everlitGridUse')),ctx)
assert.throws(()=>ctx.global.everlitAccountId({uuid:undefined}))

const server={persistentData:{
  getString:k=>balances.get(k)||'',putString:(k,v)=>balances.set(k,v),
  getBoolean:k=>!!balances.get(k),putBoolean:(k,v)=>balances.set(k,v),
  getLong:k=>balances.get(k)||0,putLong:(k,v)=>balances.set(k,v),
  getInt:k=>balances.get(k)||0,putInt:(k,v)=>balances.set(k,v)},getAdvancements:()=>({getAdvancement:loc=>loc.key})}
const level={dimension:'minecraft:overworld',isLoaded:()=>true,getBlock:(...args)=>({id:world.get(args.join(','))||'minecraft:air'})}
const player={level,stages:{has:k=>stages.has(k)},uuid:'00000000-0000-4000-8000-000000000001',getOffhandItem:()=>off,
 isShiftKeyDown:()=>true,isSpectator:()=>false,getAdvancements:()=>({award(adv){if(seen.has(adv))return false;seen.add(adv);return true},getOrStartProgress:adv=>({isDone:()=>seen.has(adv)})}),
 give(pay){assert.equal(pay.id,'everlit:guild_coin');coins+=pay.count}, potionEffects:{add:(...args)=>effects.push(args)}, tell(){}}
let cargo
function click(held,id) {
 const event={hand:'MAIN_HAND',item:slot('minecraft:'+held),block:{id,x:0,y:0,z:0,inventory:{getSlots:()=>1,getStackInSlot:()=>slot(cargo)}},player,server,cancel(){this.done=true}}
 for (const [block,fn] of callbacks) if (!block||block===id) fn(event)
 assert(event.done)
}
for(const r of ctx.global.everlitQuays) {
 seen.clear();stages.clear();world.clear()
 cargo=r.cargo
 world.set('0,1,0','minecraft:hopper');world.set('-2,0,2',r.fixtures[0]);world.set('2,-1,-2',r.fixtures[1])
 const visit=()=>click('stick','minecraft:barrel')
 visit();assert.equal(seen.size,0)
 stages.add(r.stage);world.delete('-2,0,2');visit();assert.equal(seen.size,0)
 world.set('-2,0,2',r.fixtures[0]);cargo='minecraft:dirt';visit();assert.equal(seen.size,0)
 cargo=r.cargo;visit();assert(seen.has('everlit:quay/'+r.key))
}
console.log('10 sites valid, missing stage, equipment and cargo tested')
for (const d of ctx.global.everlitDispatchDesks) {
 stages.clear();balances.clear();seen.clear();coins=0;effects.length=0
 const desk=()=>click('book',d.block)
 off=slot(...d.orders[0]);desk();assert.equal(coins,0)
 stages.add('everlit_lit_ch1');covered=false;desk();assert.equal(coins,0);covered=true
 off=slot(...d.orders[0],{});desk();assert.equal(coins,0)
 now=0
 for (let i=0;i<12;i++) {
  if(i>=3) {
   let [code,n]=d.orders[i%3]
   off=slot(code,n*Math.min(4,1+Math.floor(i/3)))
   now=8000*(i-2)-1;desk();assert.equal(coins,i);assert(off.count)
   if(i===3){
    let alt=ctx.global.everlitDispatchDesks.find(v=>v.guild!==d.guild)
    off=slot(...alt.orders[0]);click('book',alt.block);assert.equal(coins,i)
    player.uuid='00000000-0000-4000-8000-000000000002'
    click('book',alt.block);assert.equal(coins,i+1);coins--
    player.uuid='00000000-0000-4000-8000-000000000001'
   }
   now++
  }
  let r=Math.min(4,1+Math.floor(i/3)),[id,n]=d.orders[i%3],old=coins
  off=slot(id,n*r-1);desk();assert.equal(coins,old);assert.equal(off.count,n*r-1)
  off=slot(id,n*r);desk();assert.equal(coins,old+1);assert.equal(off.count,0)
 }
 assert.equal(coins,12);now+=8000
 for(const k of ['pay','lead','aid','choice'])stages.add('everlit_master_'+d.guild+'_'+k)
 off=slot('minecraft:paper');desk();assert.equal(off.count,1)
 off=slot(d.orders[1][0],d.orders[1][1]*4);desk();assert.equal(coins,15);assert.equal(effects[0][0],d.effect);assert.equal(effects[0][1],3600)
 for (const k of ['pack','rest'])stages.add('everlit_master_'+d.guild+'_'+k)
 now+=8000;off=slot(d.orders[2][0],d.orders[2][1]*3);desk();assert.equal(coins,18)
 assert.equal(off.count,0);assert.equal(effects[1][1],6000)
}
console.log('6 desks, all 18 SKUs at all 4 ranks, understocks, NBT, reroll and payout checks passed')
for(const r of ctx.global.everlitFreightRoutes) {
 const visit=()=>click('feather','minecraft:barrel')
 stages.clear();seen.clear()
 level.dimension=r.dim;off=slot(r.item,r.count);visit();assert.equal(seen.size,0)
 stages.add(r.stage);level.dimension='minecraft:overworld';visit();assert.equal(seen.size,0)
 level.dimension=r.dim;visit();assert.equal(seen.size,1);assert.equal(off.count,r.count)
 level.dimension='minecraft:overworld';covered=false;visit();assert.equal(off.count,r.count)
 covered=true;visit();assert.equal(off.count,0);off=slot(r.item,r.count);visit();assert.equal(off.count,r.count);assert.equal(seen.size,2)
}
console.log('6 freight contracts, wrong dimension, stage, coverage, one-shot delivery passed')
for(const r of ctx.global.everlitStations) {
 const visit=()=>click('compass','minecraft:barrel')
 world.clear();seen.clear();stages.clear()
 level.dimension=r.dim; off=slot(r.item,r.count+1)
 world.set('-2,1,0',r.fixtures[0]);world.set('1,-1,1',r.fixtures[1])
 if(r.stage){visit();assert.equal(seen.size,0);stages.add(r.stage)}
 if(r.tower){covered=false;visit();assert.equal(seen.size,0);covered=true}
 level.dimension='missing';visit();assert.equal(seen.size,0);level.dimension=r.dim
 off=slot(r.item,r.count,{});visit();assert.equal(off.count,r.count)
 off=slot(r.item,r.count+1);visit();assert.equal(off.count,1);assert(seen.has('everlit:station/'+r.key))
 assert.equal(effects.at(-1)[1],r.tower?6000:2400)
}
console.log('14 stations, dimensions, stage, coverage, NBT, debit and effect duration passed')
const A=player.uuid,B=A.slice(0,-1)+'2',C=A.slice(0,-1)+'3'
for(const r of ctx.global.everlitFreightRoutes) {
 let inCrew = new Set([A,B])
 ctx.global.everlitParty=p=>inCrew.has(p.uuid)?{id:'one',has:x=>inCrew.has(x)}:null
 const records=new Map([[A,new Set()],[B,new Set()],[C,new Set()]])
 player.getAdvancements=()=>({award(adv){const set=records.get(player.uuid);if(set.has(adv))return false;set.add(adv);return true},getOrStartProgress:adv=>({isDone:()=>records.get(player.uuid).has(adv)})})
 function visit(id,dim) {player.uuid=id;level.dimension=dim;off=slot(r.item,r.count);return ctx.global.everlitFreightVisit({player,server,block:{x:0,z:0}})}
 balances.clear();stages.clear();stages.add(r.stage)
 const home='minecraft:overworld'
 assert.equal(visit(A,r.dim),'share'); assert.equal(visit(B,r.dim),'pending')
 assert.equal(visit(C,home),'wrong');assert.equal(off.count,r.count)
 inCrew.delete(A);assert.equal(visit(B,home),'wrong');assert.equal(visit(A,home),'rebook')
 assert.equal(visit(B,r.dim),'share');inCrew.add(A);assert.equal(visit(A,home),'land');assert.equal(off.count,0)
 assert.equal(visit(B,home),'done');assert.equal(off.count,r.count)
 inCrew.delete(B);assert.equal(visit(B,home),'done')
}
assert.deepEqual(stamps,Array(6).fill('handoff'))
console.log('6 routes: team delegation, outsider, sender leaves, re-sign, race and replay after leave passed')

// Test the shipping tower handler with a shared build and separate player stages.
vm.runInContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_generated_work.js','utf8'),ctx)
vm.runInContext(beacons.slice(beacons.indexOf('function everlitTowerWork('),beacons.indexOf("BlockEvents.rightClicked('everlit:beacon_core'")),ctx)
vm.runInContext(fs.readFileSync("pack/kubejs/server_scripts/everlit_observatory.js","utf8"),ctx)
let received=[], tower={level:6,lit:true}, intact=true
ctx.everlitBeaconLoad=()=>[tower]
ctx.everlitBeaconFind=()=>0
ctx.everlitBeaconCheck=()=>({ok:intact})
const artisan={...player,getAdvancements:()=>({getOrStartProgress:adv=>({isDone:()=>seen.has(adv)}),award(adv){seen.add(adv);return true}}),give(it){received.push([it.id,it.count])}}
const other={...artisan,stages:{has:k=>k==='everlit_lit_ch1'}}
for (const row of ctx.global.everlitTowerWork) {
  tower.level=6
  stages.clear()
  stages.add('everlit_lit_ch1')
  const run=(p=artisan,dye=5)=>{
    received=[]
    const event={server,level,player:p,block:{x:0,y:0,z:0},item:slot(row.stamp,dye)}
    assert.equal(ctx.everlitTowerWork(event),true)
    assert.equal(event.item.count,dye)
  }
  off=slot(row.input,64)
  run()
  assert.equal(off.count,64)
  stages.add(row.stage+'open')
  run(other)
  assert.equal(off.count,64)
  run()
  assert.equal(off.count,64-row.cost)
  assert.deepEqual(received,[[row.output,row.amount]])
  for(const key of ['trim','batch','save'])stages.add(row.stage+key)
  off=slot(row.input,64,{custom:true})
  run()
  assert.equal(off.count,64)
  off=slot(row.input,64)
  tower.level=row.level-1
  run()
  assert.equal(off.count,64)
  tower.level=row.level
  tower.lit=false
  run()
  assert.equal(off.count,64)
  tower.lit=true
  intact=false
  run()
  assert.equal(off.count,64)
  intact=true
  run()
  assert.equal(off.count,64-4*(row.cost-1))
  assert.deepEqual(received,[...Array(4).fill([row.output,row.amount]),[row.bonus,4]])
  off=slot(row.input,2*(row.cost-1)+1)
  run()
  assert.equal(off.count,1)
  run()
  assert.equal(off.count,1)
  assert.deepEqual(received,[])
}
console.log('36 tower recipes: personal skills, NBT, tier, damaged tower, batch limits and remainders passed')
for(const desk of ctx.global.everlitDispatchDesks) assert(seen.has('everlit:exhibit/'+desk.guild))
seen.clear()
world.clear()
stages.clear()
level.dimension='minecraft:overworld'
covered=true
off=slot('minecraft:air',0)
const site={server,level,player:artisan,block:{x:0,y:0,z:0}}
for (let dx of [-3,0,3]) for(let dz of [-3,0,3]) {
 if (!dx && !dz) continue
 world.set([dx,0,dz].join(','),!dx||!dz?'minecraft:purpur_pillar':'minecraft:amethyst_block')
 world.set([dx,1,dz].join(','),'minecraft:sea_lantern')
}
const check=()=>ctx.everlitObservatory(site)
assert.equal(check(),false)
stages.add('everlit_lit_final')
covered=false
assert.equal(check(),false)
covered=true
level.dimension='minecraft:the_end'
assert.equal(check(),false)
level.dimension='minecraft:overworld'
off=slot('minecraft:paper')
assert.equal(check(),false)
off=slot('minecraft:air',0)
for (const [spot,block] of world) {
 world.set(spot,'minecraft:air')
 assert.equal(check(),false,spot)
 world.set(spot,block)
}
assert.equal(seen.size,0)
assert(check() && check())
assert.deepEqual([...seen],['everlit:exhibit/observatory'])
console.log('Six workshop proofs and observatory: all 16 missing blocks, world, stage, coverage and duplicate use passed')
// Rhino exposes two views of the same RecipeManager, depending on mod mixins.
const dump=fs.readFileSync('tools/ci/everlit_ci_dump.js','utf8')
vm.runInContext(dump.slice(dump.indexOf('function everlitCiRecipeList('),dump.indexOf('function everlitCiDumpRecipeObjects(')),ctx)
const collection=rows=>({toArray:()=>rows})
const grouped=rows=>({values:()=>collection(rows)})
const examples=[1,2,3].map(id=>({getResultItem(){},id}))
for(const view of [collection(examples),grouped(examples),grouped([grouped(examples.slice(0,1)),grouped(examples.slice(1))])]) {
 assert.deepEqual(Array.from(ctx.everlitCiRecipeList(view)), examples)
}
console.log('Flat and grouped recipe exports preserve every object')
