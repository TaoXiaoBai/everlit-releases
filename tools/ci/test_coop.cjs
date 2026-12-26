// From the repository root: node tools/ci/test_coop.cjs
// Synthetic sessions cover boundary cases in the shipped event handlers. FTB membership is tested in game.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict')
const callbacks=[], world = new Map(), balances=new Map, seen=new Set, effects=[], stages=new Set
const slot = (id,count=1,nbt=null) => ({id,count,nbt,getCount(){return this.count},getHoverName(){return this.id},
 shrink(n){assert(n<=this.count);this.count-=n},isEmpty(){return this.count===0}})
const ctx={global:{}, BlockEvents:{rightClicked(a,b){callbacks.push([b?a:null,b||a])}}, ServerEvents:{tick(){}},
 Java:{loadClass(name){if(name.endsWith('.TeamData')) return {get:()=>null};return class{constructor(...args){this.key=args.join(':')}}}},Text:{translate:(...a)=>a},Item:{of:slot}}
vm.createContext(ctx)
for(const file of ['generated_station','station','generated_harbor','harbor','generated_quay','quay','generated_dispatch','generated_freight','freight'])
 vm.runInContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_'+file+'.js','utf8'),ctx)
let stamps=[]
ctx.global.everlitCrewStamp=(s,p,k)=>stamps.push(k)
ctx.global.everlitParty=()=>null;let covered=true, coins=0, off, deskGuild
let now=0;ctx.global.everlitBeacon={now:()=>now,covers(){return covered}}
const beacons=fs.readFileSync('pack/kubejs/server_scripts/everlit_beacon.js','utf8')
vm.runInContext(beacons.slice(beacons.indexOf('global.everlitAccountId ='),beacons.indexOf('function everlitGridUse')),ctx)
assert.throws(()=>ctx.global.everlitAccountId({uuid:undefined}))

const server={persistentData:{
  getString:k=>balances.get(k)||'',putString:(k,v)=>balances.set(k,v),
  getBoolean:k=>!!balances.get(k),putBoolean:(k,v)=>balances.set(k,v),
  getLong:k=>balances.get(k)||0,putLong:(k,v)=>balances.set(k,v),
  getInt:k=>balances.get(k)||0,putInt:(k,v)=>balances.set(k,v)},getAdvancements:()=>({getAdvancement:loc=>loc.key})}
const tags=new Map
const level={dimension:'minecraft:overworld',isLoaded:()=>true,getBlock:(...args)=>({id:world.get(args.join(','))||'minecraft:air',hasTag:t=>tags.get(args.join(','))===t})}
const player={level,stages:{has:k=>stages.has(k)},uuid:'00000000-0000-4000-8000-000000000001',getOffhandItem:()=>off,
 isShiftKeyDown:()=>true,isSpectator:()=>false,getAdvancements:()=>({award(adv){if(seen.has(adv))return false;seen.add(adv);return true},getOrStartProgress:adv=>({isDone:()=>seen.has(adv)})}),
 give(pay){assert.equal(pay.id,'everlit:guild_coin_'+deskGuild);coins+=pay.count}, potionEffects:{add:(...args)=>effects.push(args)}, tell:m=>told.push(m)}
const told=[]
let cargo
function click(held,id) {
 deskGuild=ctx.global.everlitDispatchDesks.find(d=>d.block===id)?.guild
 const event={hand:'MAIN_HAND',item:slot('minecraft:'+held),block:{id,x:0,y:0,z:0,inventory:{getSlots:()=>1,getStackInSlot:()=>slot(cargo)}},player,server,cancel(){this.done=true}}
 for (const [block,fn] of callbacks) if (!block||block===id) fn(event)
 assert(event.done)
}
for(const r of ctx.global.everlitQuays) {
 seen.clear();stages.clear();world.clear();tags.clear();told.length=0
 cargo=r.cargo
 world.set('0,1,0','minecraft:hopper');world.set('-2,0,2',r.fixtures[0]);world.set('2,-1,-2',r.fixtures[1])
 const visit=()=>click('stick','minecraft:barrel')
 visit();assert.equal(seen.size,0)
 stages.add(r.stage);world.delete('-2,0,2');visit();assert.equal(seen.size,0)
 world.set('-2,0,2',r.fixtures[0]);cargo='minecraft:dirt';visit();assert.equal(seen.size,0)
 cargo=r.cargo
 if(r.build) {
  // Every part is counted inside 11 x 11 x 8 around the barrel. One missing block or one outside must fail.
  // Lay out a real dock: 24 slabs over water, 24 on land, four posts of two fences with a lantern on top.
  const at=(x,y,z)=>[x,y,z].join(','), slabs='minecraft:slabs', fence='minecraft:fences'
  const gaps=()=>{told.length=0;visit();return [...told].map(m=>[m[1][0].replace('everlit.quay.part.',''),m[2],m[3]].join(' '))}
  assert.deepEqual(gaps(),['stone_bricks 0 48','slabs 0 48','stairs 0 24','fences 0 24','over_water 0 24','lamps 0 4'])
  assert.equal(seen.size,0)
  const row=(n,y,z)=>Array.from({length:n},(_,i)=>at(-5+i%11,y,z+Math.floor(i/11)))
  const wet=row(24,-1,3).map(p=>{const [x,,z]=p.split(',');return at(x,-2,-5+(z-3))})
  for(const p of wet) {tags.set(p,slabs);const [x,,z]=p.split(',');world.set(at(x,-3,z),'minecraft:water')}
  for(const p of row(24,3,-5)) tags.set(p,slabs)
  for(const p of row(48,4,-5)) tags.set(p,'minecraft:stone_bricks')
  for(const p of row(24,3,0)) tags.set(p,'minecraft:stairs')
  for(const p of row(17,4,2)) tags.set(p,fence) // one spare, so losing a post below cannot also fail the fence count
  const posts=[-5,-4,-3,-2].map(x=>at(x,2,5))
  for(const p of posts) {const [x,,z]=p.split(',');world.set(p,'minecraft:lantern');tags.set(at(x,1,z),fence);tags.set(at(x,0,z),fence)}
  assert.equal(tags.size,48+48+24+25)
  // Water rules. Flowing water shares the block id. Piles, ice, waterlogged blocks and air below do not count.
  const [wx,,wz]=wet[0].split(','), under=at(wx,-3,wz)
  for(const below of ['minecraft:ice','minecraft:oak_fence','minecraft:air']) {
   world.set(under,below);assert.deepEqual(gaps(),['over_water 23 24'],below)
  }
  world.set(under,'minecraft:water')
  // Lamp rules. Each of the two blocks below must be a fence, and the lantern has to be the plain one.
  const [px,,pz]=posts[0].split(',')
  for(const level of [1,0]) {
   tags.delete(at(px,level,pz));assert.deepEqual(gaps(),['lamps 3 4']);tags.set(at(px,level,pz),fence)
  }
  world.set(posts[0],'minecraft:soul_lantern');assert.deepEqual(gaps(),['lamps 3 4']);world.set(posts[0],'minecraft:lantern')
  // The lantern beside the barrel stands on no post here, so it never fills in for one.
  assert.equal(seen.size,0);tags.delete(at(-5,4,2))
  for(const [tag,count] of r.build) {
   const spot=[...tags].filter(([p,t])=>t===tag&&!wet.includes(p)).at(tag===fence?0:-1)[0]
   for(const outside of ['6,0,0','0,0,-6','0,5,0','0,-4,0']) {
    tags.delete(spot);tags.set(outside,tag);told.length=0;visit();assert.equal(seen.size,0)
    assert.equal(told.length,1);assert.equal(told[0][1][0],'everlit.quay.part.'+tag.split(':')[1])
    assert.deepEqual([...told[0]].slice(2),[String(count-1),String(count)])
    tags.delete(outside);tags.set(spot,tag)
   }
  }
  cargo='minecraft:dirt';told.length=0;visit();assert.equal(seen.size,0);assert.equal(told[0][0],'everlit.quay.invalid')
  cargo=r.cargo
  // A dock signed off under the earlier rules stays signed off, even after the water and posts are gone.
  visit();assert(seen.has('everlit:quay/'+r.key));const kept=[...world], parts=[...tags]
  for(const [p,id] of kept) if(id==='minecraft:water') world.delete(p)
  tags.clear();told.length=0;visit();assert.deepEqual([...told].map(m=>m[0]),['everlit.quay.pass'])
  for(const [p,id] of kept) world.set(p,id)
  for(const [p,t] of parts) tags.set(p,t)
  seen.clear()
 }
 told.length=0;visit();assert(seen.has('everlit:quay/'+r.key));assert.deepEqual([...told].map(m=>m[0]),['everlit.quay.pass'])
}
console.log(ctx.global.everlitQuays.length+' sites valid, missing stage, equipment, cargo and dock parts tested')
for (const d of ctx.global.everlitDispatchDesks) {
 stages.clear();balances.clear();seen.clear();coins=0;effects.length=0
 const desk=()=>click('book',d.block)
 off=slot(...d.orders[0]);desk();assert.equal(coins,0)
 stages.add('everlit_lit_ch1');covered=false;desk();assert.equal(coins,0);covered=true
 off=slot(...d.orders[0],{});desk();assert.equal(coins,0)
 // Conversion must not pay twice, advance the order, consume a credit or mint from new tokens.
 off=slot('everlit:guild_coin',64);covered=false;desk();assert.equal(off.count,64);covered=true
 desk();desk();assert.equal(off.count,0);assert.equal(coins,64)
 for(const other of ctx.global.everlitDispatchDesks){
   off=slot('everlit:guild_coin_'+other.guild,64);desk();assert.equal(off.count,64)
 }
 assert.equal(coins,64);assert.equal(balances.size,0);assert.equal(seen.size,0);coins=0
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

// Exercise the actual membership, dispatch and freight handlers. FTB team/quest objects here are doubles.
{
  const list = a => ({size:()=>a.length, get:i=>a[i]})
  const stock = ctx.global.everlitDispatchStock
  const desks = ctx.global.everlitDispatchDesks
  const book = JSON.parse(fs.readFileSync('design/sheets/quests.json'))
  const quests = new Map(book.chapters.flatMap(c=>c.quests.map(q=>[q.key,q])))
  const chapters = list(stock.map(row=>({
    getCodeString:()=>row.chapter,
    getQuests:()=>list(Object.values(row.goals).map(id=>({getCodeString:()=>id,getRewards:()=>list([])})))
  })))
  let teamId, members, questOwner, blocked, login, activeChapters=chapters
  const completed = new Set(), notices = []
  const data = {getTeamId:()=>questOwner, areRewardsBlocked:()=>blocked,
    isCompleted:q=>completed.has(q.getCodeString())}
  const team = {isPartyTeam:()=>!!teamId, getTeamId:()=>teamId,
    getOwner:()=>A, getMembers:()=>({contains:id=>members.has(id)})}
  const manager = {getTeamForPlayer:()=>({isPresent:()=>true,get:()=>team})}
  const original = ctx.Java.loadClass
  ctx.Java.loadClass = name => {
    if (name.endsWith('.TeamData')) return {get:()=>data}
    if (name.endsWith('.FTBTeamsAPI')) return {api:()=>({getManager:()=>manager})}
    if (name.endsWith('.ServerQuestFile')) return {INSTANCE:{getAllChapters:()=>activeChapters}}
    if (name==='java.util.UUID') return {fromString:id=>id}
    return original(name)
  }
  ctx.PlayerEvents={loggedIn:f=>{login=f}}
  vm.runInContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_party.js','utf8'),ctx)
  const records = new Map([[A,new Set()],[B,new Set()],[C,new Set()]])
  player.getAdvancements=()=>({
    award(adv){const s=records.get(player.uuid);if(s.has(adv))return false;s.add(adv);return true},
    getOrStartProgress:adv=>({isDone:()=>records.get(player.uuid).has(adv)})
  })
  player.tell=msg=>notices.push(msg)
  function session(id, party=null, group=[]) {
    player.uuid=id
    teamId=party
    members=new Set(group)
    questOwner=party||id
    level.dimension='minecraft:overworld'
  }
  function shift(d, mode='deliver'){
    const prefix='everlit_orders_'+d.guild+'_'+player.uuid
    const offer=ctx.everlitDispatchOffer(player,d,balances.get(prefix)||0,balances.get(prefix+'_slot')||0)
    const before=coins
    notices.length=0
    off=mode==='paper'? slot('minecraft:paper') : slot(offer.id,
      mode==='preview'?0:offer.count-(mode==='short'?1:0),mode==='custom'?{}:null)
    click('book',d.block)
    if(coins>before)assert.equal(off.count,0)
    return coins-before
  }
  stages.clear();balances.clear();coins=0;now=0
  const d=desks[0], paid='everlit_orders_artisan_'+A+'_stock_paid'
  stages.add('everlit_lit_ch1')
  completed.add(stock[0].goals.artisan)
  session(A,'old',[A])
  // Existing receipt, learned skill, order rotation and quota survive login. No automatic payout.
  const key='everlit_orders_artisan_'+A
  balances.set('everlit_receipts_v1_old',true)
  balances.set(key,3);balances.set(key+'_slot',1);balances.set('everlit_dispatch_full_'+A,24000)
  stages.add('everlit_master_artisan_choice')
  const saved=[...balances]
  login({server,player})
  assert.deepEqual([...balances],saved);assert.equal(coins,0)
  assert.equal(shift(d),0);assert.equal(off.count,d.orders[1][1]*2)
  now=24000
  for(const op of ['short','custom','preview','paper']){
    assert.equal(shift(d,op),0)
    assert(!balances.has(paid))
    assert.deepEqual(notices.at(-1),['everlit.dispatch.stock','1','4'])
  }
  assert.equal(balances.get(key+'_slot'),2)
  assert.equal(shift(d),5);assert.equal(balances.get(paid),1)
  assert(notices.some(n=>n[0]==='everlit.dispatch.paid_stock'))
  assert(!notices.some(n=>n[0]==='everlit.dispatch.stock'))
  session(B,'old',[A]) // Not on the member list even if a stale team lookup still returns this team.
  assert.equal(ctx.global.everlitParty(player),null)
  assert.equal(shift(d),1)
  session(B,'old',[A,B])
  assert.equal(shift(d,'preview'),0)
  assert.equal(shift(d),5)
  session(B);assert.equal(shift(d),1)
  now+=24000
  for(const team of ['old','new']){
    session(B,team,[A,B])
    assert.equal(shift(d),1)
  }
  session(A);assert.equal(shift(d),1)
  stages.add('everlit_lit_ch3')
  completed.add(stock[1].goals.artisan)
  assert.equal(shift(d),1) // No lower tier catch-up.
  now+=24000;completed.add(stock[2].goals.artisan)
  blocked=true;assert.equal(shift(d),1);blocked=false
  questOwner='old';assert.equal(shift(d),1)
  session(A);assert.equal(shift(d),9)
  stages.delete('everlit_lit_ch3');stages.add('everlit_lit_ch2')
  now+=24000;assert.equal(shift(d),1);assert.equal(balances.get(paid),3)
  console.log('Stock pay: quota, preview, legacy login, non-member, late join, leave, reconnect, switch, solo and tier replay passed')

  // Migrate an old UUID receipt once. A second login must neither pay nor mark a second copy.
  vm.runInContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_generated_receipts.js','utf8'),ctx)
  const receipt='3CEC670DDAC9A33E' // 2.0.1 first freight payout
  assert(ctx.global.everlitOldSharedRewards.includes(receipt))
  const reward={getCodeString:()=>receipt,isTeamReward:()=>true}
  const oldKey=A.replaceAll('-','')+':'+receipt.toLowerCase()
  const oldClaims={
    getAllKeys:()=>({iterator(){const a=[oldKey];return {hasNext:()=>a.length>0,next:()=>a.shift()}}}),
    getLong:k=>k===oldKey?487:0
  }
  let marked=0
  data.serializeNBT=()=>({getCompound:()=>oldClaims})
  data.isRewardClaimed=()=>marked>0
  data.markRewardAsClaimed=(id,r,at)=>{
    assert.equal(id,A);assert.equal(r,reward);assert.equal(at,487)
    marked++;return true
  }
  activeChapters=list([{getQuests:()=>list([{getRewards:()=>list([reward])}])}])
  session(A,'legacy',[A,B])
  const wallet=coins
  login({server,player});session(B,'legacy',[A,B]);login({server,player})
  assert.equal(marked,1);assert.equal(coins,wallet);assert.equal(balances.get(paid),3)
  assert(stages.has('everlit_master_artisan_choice'))
  activeChapters=chapters

  // One common board receipt and two separate wallets. A late member gets no historical
  // coins and can only collect the current stock premium by delivering their own stack.
  stages.clear();balances.clear();completed.clear();coins=0;now=0
  stages.add('everlit_lit_ch1');stages.add('everlit_lit_ch3')
  completed.add(stock[2].goals.artisan)
  const board=quests.get('board_artisan_t3').rewards[0].count
  const cost=quests.get('master_artisan_pay').tasks[0].count
  session(A,'legacy',[A])
  const a=board+shift(d)-cost
  session(B,'legacy',[A,B])
  assert.equal(shift(d,'preview'),0)
  const b=shift(d)
  assert.deepEqual([board,a,b,coins],[6,7,9,18])
  assert.equal(a+b+cost,board+coins)
  assert.equal(balances.get('everlit_orders_artisan_'+B+'_stock_paid'),3)
  console.log('Legacy mark without reissue, single board payout, personal debit and late delivery passed')

  // A late member can complete a current team shipment. Switching teams cannot carry or reopen one.
  for(const r of ctx.global.everlitFreightRoutes) {
    balances.clear();stages.clear();stages.add(r.stage)
    for(const s of records.values())s.clear()
    function handoff(id,party,group,dim,expected){
      session(id,party,group);level.dimension=dim;off=slot(r.item,r.count)
      assert.equal(ctx.global.everlitFreightVisit({player,server,block:{x:0,z:0}}),expected)
      assert.equal(off.count,expected==='land'?0:r.count)
    }
    const home='minecraft:overworld'
    handoff(A,'one',[A],r.dim,'share')
    handoff(A,'two',[A,C],home,'rebook')
    handoff(B,'one',[B],home,'wrong')
    handoff(A,'one',[A],r.dim,'share')
    handoff(B,'one',[A,B],home,'land')
    handoff(C,'one',[A,B,C],home,'done')
    handoff(C,'one',[A,B,C],r.dim,'done')
    handoff(A,'two',[A,C],r.dim,'done')
    handoff(B,null,[],home,'done')
  }
  console.log('Six routes: late receipt, closed desk, stale signature, switch and personal replay passed')

  // Controlled budget model, not measured player time. Buy three pay raises, then one
  // usable level-one line per guild in order, then trim. Do not count unearned rewards.
  const lines = book.tower_work.filter(r=>r.level===1)
  function route(guilds, withStock, surplus) {
    stages.clear();balances.clear();completed.clear();session(A)
    tower.level=1;intact=true;covered=true;coins=0;now=0
    const plans=guilds.map(g=>lines.find(r=>r.stage.startsWith('everlit_master_'+g+'_')))
    const purse=Object.fromEntries(guilds.map(g=>[g,0]))
    const seals={count:0}
    const queue=guilds.map(g=>'master_'+g+'_pay')
    for(const [i,g] of guilds.entries()){
      queue.push(...['aid','choice','lead'].map(s=>'master_'+g+'_'+s),plans[i].stage.slice(8)+'open')
    }
    queue.push(...plans.map(r=>r.stage.slice(8)+'trim'))
    const result=[]
    let spent=0
    for(let t=1;t<=6;t++){
      now+=24000;stages.add('everlit_lit_ch'+t)
      for(const g of guilds){
        if(withStock)completed.add(stock[t-1].goals[g])
        // A conservative route counts just the tier finish, not every optional guild step.
        const finish=quests.get(g+(t===1?'':t)+'_kindling').rewards
        const bonus=finish.find(r=>r.item==='everlit:guild_coin_'+g).count
        purse[g]+=bonus;coins+=bonus
        seals.count+=finish.find(r=>r.item==='everlit:mastery_seal').count
        // No tier 1 surplus: all 24 go to tribute and the tower.
        if(t>1 && surplus){
          const job=quests.get('board_'+g+'_t'+t)
          assert(job.repeatable);assert.equal(job.tasks[0].count,8)
          assert.equal(job.rewards[0].item,'everlit:guild_coin_'+g)
          purse[g]+=job.rewards[0].count;coins+=job.rewards[0].count
        }
        const pay=shift(desks.find(d=>d.guild===g))
        assert(pay>0);purse[g]+=pay
      }
      while(queue.length) {
        const q=quests.get(queue[0]), cost=q.tasks[0].count
        const g=q.key.split('_')[1], required=q.tasks[1]?.count||0
        assert.equal(q.tasks[0].submit,'everlit:guild_coin_'+g)
        if(purse[g]<cost || seals.count<required)break
        purse[g]-=cost;seals.count-=required
        assert(q.deps.every(k=>k.endsWith('_desk') || stages.has('everlit_'+k)))
        spent+=cost;stages.add(q.rewards[0].stage);queue.shift()
      }
      assert.equal(Object.values(purse).reduce((a,b)=>a+b,0),coins-spent)
      let usable=0
      for(const plan of plans){
        off=slot(plan.input,plan.cost);received=[]
        ctx.everlitTowerWork({server,level,player:artisan,block:{x:0,y:0,z:0},item:slot(plan.stamp)})
        if(stages.has(plan.stage+'open')){
          assert.deepEqual(received,[[plan.output,plan.amount]])
          assert.equal(off.count,Number(stages.has(plan.stage+'trim')))
          usable++
        }else assert.equal(received.length,0)
      }
      result.push([coins,spent,guilds.filter(g=>stages.has('everlit_master_'+g+'_pay')).length,usable,
        plans.filter(r=>stages.has(r.stage+'trim')).length])
    }
    return result
  }
  for(const guilds of [['artisan','nexus','builder'],['arcane','expedition','harvest']]){
    for(const surplus of [false,true]){
      const before=route(guilds,false,surplus),after=route(guilds,true,surplus)
      console.log(guilds.join('/'),surplus?'one board each from II':'no board',
        '[earned,spent,pay,usable,trim]',JSON.stringify(before),'->',JSON.stringify(after))
      assert.deepEqual(after[0],[45,24,3,0,0])
      assert.equal(before[0][0],33)
      assert(after.some((r,i)=>r[3]>before[i][3]))
    }
  }
}
