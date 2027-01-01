// Deterministic inputs for the production server script. Not real Forge or multiplayer sessions.
const fs = require('node:fs')
const vm = require('node:vm')
const source = fs.readFileSync('pack/kubejs/server_scripts/everlit_salvage.js','utf8')
const expected = 'port bottle hull light away deep dive sample cargo inlet home land mend ready close'.split(' ')
let checks = 0, reads = 0
function assert(ok,note) {
  checks++
  if (!ok) throw Error('salvage: ' + note)
}
function stack(id,n=1,tags) {
  if (!id.includes(':')) id = 'minecraft:'+id
  return {id, n:id=='minecraft:air'?0:n, nbt:tags?{getString:k=>tags[k]}:null,
    isEmpty(){return !this.n},getCount(){return this.n},setHoverName(name){this.label=name}}
}
function entity(id,x,y,z) {
  return {uuid:id,x,y,z,getX(){return this.x},getY(){return this.y},getZ(){return this.z},isAlive(){return !this.dead}}
}
function scenario(crew,repair,compare) {
  const store = {}, receipts = [], messages = []
  const data = {getInt:k=>Number(store[k]||0),putInt:(k,v)=>store[k]=v,
    getString:k=>String(store[k]||''),putString:(k,v)=>store[k]=String(v),remove:k=>delete store[k]}
  const server = {persistentData:data,getAdvancements:()=>({getAdvancement:loc=>loc.path.split('/')[1]}),
    getTickCount:()=>time}
  let time = 0, click, tick, logout, ctx
  let loaded = true, wet = true, stage = false, team = crew, playerWet = true, hole = false
  let hull = Object.assign(entity('boat',1.5,60,0.5),{type:'alexscaves:submarine',water:2,damage:repair?4:0,lights:false,
    getPassengers(){return {size:()=>this.riders.length,get:i=>this.riders[i]}},
    getWaterHeight(){return this.water},getDamageLevel(){return this.damage},areLightsOn(){return this.lights},riders:[]})
  const world = {dimension:'minecraft:overworld',isLoaded:()=>loaded,getEntity:id=>id===hull.uuid&&loaded?hull:null,
    getBlock(x,y,z) {if(!loaded) throw Error('read unloaded block')
      reads++
      return {x,y,z,id:wet && y<=62 && !(hole && y==55)?'minecraft:water':'minecraft:air'}}}
  const p = Object.assign(entity('pilot',0.5,63,0.5),{level:world,stages:{has:s=>s=='everlit_lit_ch4'&&stage},
    isSpectator(){return !!this.spectator},isCreative(){return !!this.creative},isInWater:()=>playerWet,
    isShiftKeyDown(){return !this.upright},getMainHandItem(){return this.main},
    getOffhandItem(){return this.off},setItemInHand(hand,item){this[hand]=item},
    tell:text=>messages.push(text),getVehicle(){return this.v||null},
    getAdvancements(){return {getOrStartProgress:key=>({isDone:()=>receipts.includes(key)}),
      award:(key,criterion)=>{
        assert(criterion=='record' && key==expected[receipts.length],'receipt sequence '+key+' after '+receipts)
        receipts.push(key)
        return true
      }}}})
  const Loc = function (ns,path) {this.path=path}
  const types = {'net.minecraft.resources.ResourceLocation':Loc,'net.minecraft.core.BlockPos':function () {},
    'java.util.UUID':{fromString:id=>id},'net.minecraft.world.InteractionHand':{MAIN_HAND:'main',OFF_HAND:'off'}}
  function reboot() {
    ctx = {BlockEvents:{rightClicked:f=>click=f},PlayerEvents:{tick:f=>tick=f,loggedOut:f=>logout=f},
      Item:{of:stack},Text:{translate:(k,...args)=>[k.split('.').pop(),...args]},
      Java:{loadClass:n=>types[n]},global:{everlitAccountId:x=>x.uuid,everlitParty:x=>team?{id:team}:null}}
    vm.runInNewContext(source,ctx)
  }
  const port = {id:'minecraft:barrel',x:0,y:63,z:0}
  const bed = {id:'minecraft:sand',x:44,y:47,z:0}
  function state(){return ctx.global.everlitSalvageRead(server,p)}
  function at(phase){assert((state()||{}).phase==phase,'expected '+phase+' got '+JSON.stringify(state()))}
  function use(code,block=port,hand='MAIN_HAND') {
    let consumed = false
    const n = messages.length
    click({server,player:p,block,hand,item:p.main,cancel(){consumed=true}})
    assert(code?consumed && messages.length==n+1 && messages[n][0]==code:!consumed && messages.length==n,
      'use '+code+' got '+JSON.stringify(messages.slice(n)))
  }
  function poll(n=1) {for(let i=0;i<n;i++){time+=5;tick({server,player:p})}}
  function ride(on=true) {p.v=on?hull:null;hull.riders=on?[p]:[]}
  function move(x,y=48) {hull.x=p.x=x+0.5;hull.y=p.y=y;poll()}
  function open() {
    p.main=stack('tripwire_hook')
    p.off=stack('air')
    use('port')
    use('kit')
    p.off=stack('glass_bottle',2)
    use('kit')
    p.off=stack('glass_bottle')
    use('bottle')
  }
  reboot()
  p.main=stack('tripwire_hook')
  p.off=stack('air')
  use(null,bed)
  use(null,port,'OFF_HAND')
  p.upright=true;use(null);p.upright=false
  p.spectator=true;use(null);p.spectator=false
  use('locked')
  stage=true
  p.creative=true;use('locked');p.creative=false
  world.dimension='minecraft:the_nether';use('locked');world.dimension='minecraft:overworld'
  p.main=stack('tripwire_hook',1,{named:1});use('start')
  loaded=false;use('shore');loaded=true
  wet=false;use('shore');wet=true
  open()
  const first=state().serial
  p.off=stack('paper')
  use('cancel')
  assert(!state(),'void a lost boat')
  open()
  assert(state().serial>first,'new serial after cancellation')
  use('origin',{...port,x:1})
  team='another';use('party');team=crew
  ride()
  hull.riders=[entity('driver'),p];poll();at('bottle')
  hull.riders=[p]
  hull.water=1;poll();at('bottle');hull.water=2
  if(repair){poll();at('bottle');hull.damage=3}
  poll();at('hull')
  poll();at('hull')
  hull.lights=true
  move(12,60);at('hull')
  move(1,60);at('light')
  move(42);at('light')
  assert(messages[messages.length-1][0]=='gap','jump rejected')
  move(8,59)
  move(16,57);at('light')
  move(20);at('away')
  hull.uuid='wrong';move(26);at('away');hull.uuid='boat'
  stage=false;move(27);at('away');stage=true
  team='another';move(28);at('away');team=crew
  assert(state().lx==20.5,'foreign hull, locked stage and changed party pause the route')
  move(28)
  logout({player:p})
  reboot()
  move(36);at('away')
  move(42,59);poll(4);at('away')
  move(44);poll(2);at('away')
  ride(false);poll(2);ride();poll();at('away')
  hull.water=0;poll();hull.water=2;poll(3);at('away')
  team='other';poll();team=crew;poll(3);at('away')
  logout({player:p})
  reboot()
  poll(3);at('away')
  stage=false;poll();stage=true;poll(3);at('away')
  hole=true;poll();at('away');hole=false
  poll(4);at('deep')
  ride(false)
  playerWet=false;poll();at('deep');playerWet=true
  loaded=false;poll();at('deep');loaded=true
  poll();at('dive')
  use(null,{...bed,id:'minecraft:dirt'})
  use('bed',{...bed,x:38})
  hull.dead=true;use('bed',bed);hull.dead=false
  hull.uuid='other';use('bed',bed);hull.uuid='boat'
  hole=true;use('bed',bed);hole=false
  p.off=stack('glass_bottle',1,{named:1});use('kit',bed)
  p.off=stack('glass_bottle');use('sample',bed)
  assert(p.main.label[0]=='item_worn'&&p.off.label[0]=='item_sample','both stamped')
  const worn=p.main, sealed=p.off
  if (compare) {
    use('different',bed)
    use('different',{...bed,x:45,id:'minecraft:clay'})
    use('extra',{...bed,x:48,id:'minecraft:gravel'})
    use('enough',bed)
    assert(state().extra=='minecraft:gravel' && p.main===worn && p.off===sealed,'non-paying second point')
  }
  reboot()
  ride()
  p.off=stack('glass_bottle',1,{everlit_voyage:String(first),everlit_part:'sample'})
  poll();at('sample')
  p.off=sealed
  hull.uuid='rental';poll();at('sample');hull.uuid='boat'
  if(repair){hull.damage=4;poll();at('sample');hull.damage=2}
  poll();at('cargo')
  assert(state().damage===hull.damage,'current hull condition')
  move(4,60);at('cargo')
  move(36)
  p.off=stack('glass_bottle');move(29);at('cargo')
  assert(state().lx==36.5,'unsealed cargo cannot continue')
  p.off=sealed;move(29)
  move(21);at('inlet')
  move(13,55);at('inlet')
  move(5,60);at('home')
  ride(false)
  p.x=0.5;p.y=63
  reboot()
  team='other';use('party');team=crew
  p.uuid='substitute';use('start');p.uuid='pilot'
  hull.uuid='other';use('mooring');hull.uuid='boat'
  hull.water=0;use('mooring');hull.water=2
  p.off=stack('glass_bottle');use('cargo_missing')
  p.off=sealed;use('land')
  assert(p.off.id=='minecraft:glass_bottle' && !p.off.nbt && p.main===worn,'vial cleared')
  use('copper')
  p.off=stack('copper_ingot',2);use('copper')
  p.off=stack('copper_ingot');use('mend')
  assert(p.off.isEmpty() && p.main.label[0]=='item_refit','one copper spent')
  p.off=stack('glass_bottle')
  ride()
  if(repair){poll();at('mend');hull.damage=0}
  poll();at('ready')
  ride(false)
  hull.damage=1;use('refit');hull.damage=0
  use('close')
  assert(!p.main.nbt && p.main.id=='minecraft:tripwire_hook' && !p.off.nbt && p.off.id=='minecraft:glass_bottle','both tools returned')
  reboot()
  use('done')
  p.off=stack('paper');use('done')
  p.main=worn;p.off=sealed;use('done')
  assert(receipts.join(' ')==expected.join(' '),'complete once')
  assert(messages.every(row=>row[0]),'messages')
}
scenario(null,false,false)
scenario('team-1',true,true)

// Run the real login callback and hold each asynchronous fixture open.
// Bee soup can levitate the player for 800 ticks. The tasting test must run last.
function fixtureOrder() {
  const check = require('node:assert/strict')
  const queue = [], seen = [], saved = []
  let login, endShift, endVoyage, endReply, endOar, endSeed, endWool, endLatch, endFields
  const ctx = {global:{}, console:{info(){}}, PlayerEvents:{loggedIn(fn){login=fn}},
    JsonIO:{write(_,out){saved.push([out.submit_done,seen.length])}}}
  vm.runInNewContext(fs.readFileSync('tools/ci/everlit_ci_playertest.js','utf8'),ctx)
  for (const name of ['Welcome','Run','QuestbookAttempt','Party','Surveys','Pasture','Traveler','Clock']) {
    ctx['everlitPlayertest'+name] = () => {}
  }
  ctx.everlitPlayertestBooth = () => 'booth'
  ctx.everlitPlayertestSubmitAll = (server,p,done) => done()
  ctx.everlitPlayertestRecovery = (server,p,done) => { seen.push('recovery'); endShift=done }
  ctx.everlitPlayertestSalvage = (server,p,done) => { seen.push('salvage'); endVoyage=done }
  ctx.everlitPlayertestReply = (server,p,done) => { seen.push('reply'); endReply=done }
  ctx.everlitPlayertestOar = (server,p,done) => { seen.push('oar'); endOar=done }
  ctx.everlitPlayertestSeed = (server,p,done) => { seen.push('seed'); endSeed=done }
  ctx.everlitPlayertestWool = (server,p,done) => { seen.push('wool'); endWool=done }
  ctx.everlitPlayertestLatch = (server,p,done) => { seen.push('latch'); endLatch=done }
  const normals = {DOWN:[0,-1,0], UP:[0,1,0], NORTH:[0,0,-1], SOUTH:[0,0,1], WEST:[-1,0,0], EAST:[1,0,0]}
  const directions = Object.fromEntries(Object.keys(normals).map(name => [name, Object.freeze({name})]))
  for (const [name, normal] of Object.entries(normals)) {
    check.deepEqual([...ctx.everlitFieldNormal(directions,directions[name])], normal)
  }
  const trials = ctx.EVERLIT_FIELD_TRIALS
  check.ok(trials.length)
  check.equal(new Set(trials.map(t => t.slug)).size, trials.length)
  for (const t of trials) {
    check.equal(t.steps.length, 4)
    check.equal(typeof t.play, 'function')
    check.ok(t.limit > 30 && t.limit <= 600)
  }
  ctx.everlitPlayertestFieldwork = (server,p,done) => { seen.push('fields'); endFields=done }
  ctx.everlitPlayertestTasting = () => { seen.push('tasting') }
  login({server:{scheduleInTicks(t,fn){queue.push([t,fn])}}, player:{level:{dimension:'minecraft:overworld'},x:0,y:64,z:0,isAlive:()=>true}})
  for (const [,run] of queue.sort((a,b)=>a[0]-b[0])) run()
  check.deepEqual(seen,['recovery'])
  check.equal(saved.some(([done])=>done),false)
  endShift()
  check.deepEqual(seen,['recovery','salvage'])
  check.equal(saved.some(([done])=>done),false)
  endVoyage()
  check.deepEqual(seen,['recovery','salvage','reply'])
  check.equal(saved.some(([done])=>done),false)
  endReply()
  check.deepEqual(seen,['recovery','salvage','reply','oar'])
  check.equal(saved.some(([done])=>done),false)
  endOar()
  check.deepEqual(seen,['recovery','salvage','reply','oar','seed'])
  check.equal(saved.some(([done])=>done),false)
  endSeed()
  check.deepEqual(seen,['recovery','salvage','reply','oar','seed','wool'])
  check.equal(saved.some(([done])=>done),false)
  endWool()
  check.deepEqual(seen,['recovery','salvage','reply','oar','seed','wool','latch'])
  check.equal(saved.some(([done])=>done),false)
  endLatch()
  check.deepEqual(seen,['recovery','salvage','reply','oar','seed','wool','latch','fields'])
  check.equal(saved.some(([done])=>done),false)
  endFields()
  check.deepEqual(seen,['recovery','salvage','reply','oar','seed','wool','latch','fields','tasting'])
  check.deepEqual(saved.filter(([done])=>done),[[true,9]])
  check.ok(ctx.EVERLIT_PLAYERTEST_RESULTS.every(row=>row.ok))
}
fixtureOrder()
// The same login supplies a stationary player for turn-ins and both DLC fixtures.
function testStaging() {
  const check = require('node:assert/strict')
  const ctx = {PlayerEvents:{loggedIn(){}}, console:{info(){}}}
  vm.runInNewContext(fs.readFileSync('tools/ci/everlit_ci_playertest.js','utf8'),ctx)
  const blocks = new Map()
  const level = {dimension:'minecraft:overworld', getBlock(x,y,z){
    const key = [x,y,z].join(',')
    return {get id(){return blocks.get(key)},set(id){blocks.set(key,id)}}
  }}
  const p = {level,x:300.5,y:82,z:-870.5,isAlive:()=>true}
  const start = ctx.everlitPlayertestBoothSite(p)
  check.equal(ctx.everlitPlayertestBooth(start,true),'300,82,-871')
  const before = [...blocks]
  function failures(player) {
    ctx.EVERLIT_PLAYERTEST_RESULTS = []
    ctx.everlitPlayertestBoothEnd(player,start)
    const rows = Array.from(ctx.EVERLIT_PLAYERTEST_RESULTS)
    check.equal(rows.length,3)
    return rows.filter(r=>!r.ok).map(r=>r.name)
  }
  const movement = '交差结束 · 玩家仍在原维度原位', room = '交差结束 · 原测试间完整'
  check.deepEqual(failures(p),[])
  check.deepEqual(failures({...p,x:p.x-1,z:p.z-1}),[movement])
  check.deepEqual(failures({...p,level:{dimension:'minecraft:the_nether'}}),[movement])
  check.deepEqual(failures({...p,isAlive:()=>false}),['交差结束 · 玩家存活'])
  check.deepEqual([...blocks],before)
  blocks.delete('301,83,-871')
  check.deepEqual(failures(p),[room])
  check.deepEqual(failures({...p,x:p.x-1,z:p.z-1}).sort(),[room,movement].sort())
  check.equal(blocks.size,124)

  // Drive the real scheduler with a clock. Deadline cases must still run the finish assertions.
  function wait(adv,quest,stage,field=false,key='ch1_light') {
    let tick=0, checks=0
    const queue=[], finishes=[]
    const server={scheduleInTicks(n,fn){queue.push([tick+n,fn])}}
    const player={stages:{has(k){return k==='everlit_lit_'+key.split('_')[0] && tick>=stage}}}
    const data={isCompleted(k){return k==='quest'?tick>=quest:adv(tick)}}
    const entry={data,quest:'quest',advTasks:['adv'],key,field}
    ctx.everlitPlayertestWaitForSubmit(server,player,entry,()=>finishes.push(tick))
    while (queue.length) {
      const [t,fn]=queue.shift()
      check.ok(t>tick && t<=60 && ++checks<=12)
      tick=t
      fn()
    }
    check.equal(finishes.length,1)
    return finishes[0]
  }
  check.equal(wait(t=>true,0,0),10)
  check.equal(wait(t=>true,0,17,false,'final_light'),25)
  check.equal(wait(t=>t===5 || t>=20,0,0),25)
  check.equal(wait(t=>true,32,0),40)
  check.equal(wait(t=>false,0,0),60)
  check.equal(wait(t=>true,0,61),60)
  check.equal(wait(t=>true,61,0),60)
  check.equal(wait(t=>true,0,0,true),60)
  ctx.EVERLIT_PLAYERTEST_RESULTS = []
  check.equal(wait(()=>{throw Error('broken readiness')},0,0),60)
  check.equal(ctx.EVERLIT_PLAYERTEST_RESULTS.length,1)
  check.equal(ctx.EVERLIT_PLAYERTEST_RESULTS[0].ok,false)
  check.match(ctx.EVERLIT_PLAYERTEST_RESULTS[0].detail,/broken readiness/)
}
testStaging()
console.log('salvage: '+checks+' route checks for clean and damaged voyages, voids and reconnects, '+reads+' loaded reads')
console.log('salvage: recovery, salvage, reply light, first boat trip, seed run, wool post and arrow latch finished before tasting and the final submission record')
console.log('salvage: original booth, displacement, dimension, life and bounded turn-in timing checked')
