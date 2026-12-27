// Run the production controls against deterministic ports. This is not a Forge or multiplayer run.
const fs = require('node:fs')
const vm = require('node:vm')
const source = fs.readFileSync('pack/kubejs/server_scripts/everlit_recovery.js', 'utf8')
const expected = 'desk charge baseline dark pass empty buffer jam clear stall resume reserve close'.split(' ')
const receipts = new Set()
let checks = 0
function assert(value, note) {
  checks++
  if (!value) throw Error('recovery: ' + note)
}
function stack(id, n = 1) {
  return { id:'minecraft:' + id, n, nbt:null, getCount(){return this.n}, isEmpty(){return this.n === 0},
    shrink(n){this.n -= n}, grow(n){this.n += n}, setCount(n){this.n=n},
    copy(){const x = stack(id,this.n); x.nbt=this.nbt; return x} }
}
function bank() {
  let store = {}
  return { getString:k=>store[k]||'', putString(k,v){store[k]=String(v)},
    putInt(k,v){store[k]=v},getInt:k=>store[k]||0,remove(k){delete store[k]} }
}
function machine(role) {
  const slots = [0,1,2].map(()=>({ value:stack('air',0), getStack(){return this.value},
    setStack(x){this.value=x.copy()},isItemValid(){return true} }))
  return {
    role, slots, energy:0, ticks:0, data:bank(), owner:'sam', upgraded:false, reject:false,
    getSecurity(){return {getOwnerUUID:()=>this.owner}},getPersistentData(){return this.data},setChanged(){},
    supportsUpgrades(){return true},getComponent(){return {getInstalledTypes:()=>({isEmpty:()=>!this.upgraded})}},
    getInventorySlots(){return {get:i=>slots[i],size:()=>slots.length}},
    getEnergyStored(){return this.energy},getCapability(){return {orElse:()=>this}},
    getOperatingTicks(){return this.ticks},getTicksRequired(){return 200},
    receiveEnergy(n,test){if (this.reject) return 0; if(!test)this.energy+=n;return n},
    extractEnergy(n,test){const got=Math.min(n,this.energy);if(!test)this.energy-=got;return got},
    work() {
      if(role>1||this.energy<20||slots[0].value.isEmpty()||slots[1].value.n>=64)return
      this.energy-=20
      if(++this.ticks===200) {
        this.ticks=0
        slots[0].value.shrink(1)
        slots[1].value=stack(role===0?'sand':'glass',slots[1].value.n+1)
      }
    }
  }
}
function session() {
  let machines=[0,1,2,3].map(machine), callbacks=[], notes=[], stamps=new Set(), online=true
  let server={persistentData:bank(),getPlayerList:()=>({getPlayer:()=>online?player:null}),
    getAdvancements:()=>({getAdvancement:id=>id.path.split('/')[1]}),
    scheduleInTicks(n,fn){if(n!==1)throw Error('unexpected delay'); callbacks.push(fn)}}
  const sites=['-2/0','2/0','0/-2','0/2'], ids=['mekanism:crusher','mekanism:energized_smelter','mekanism:basic_energy_cube','mekanismgenerators:bio_generator']
  const desk={id:'minecraft:barrel',x:0,y:64,z:0}
  const level={dimension:'minecraft:overworld', isLoaded:()=>true,
    getBlock(x,y,z){if(x===0&&y===64&&z===0)return desk
      let i=sites.indexOf(x+'/'+z)
      return {id:i<0?'minecraft:air':y===64?ids[i]:y===63?'minecraft:stone':'minecraft:air'}},
    getBlockEntity(pos){return machines[sites.indexOf(pos.x+'/'+pos.z)]}}
  let player={uuid:'sam',level,team:null,x:0,stage:false,off:stack('air',0),isShiftKeyDown:()=>true,isSpectator:()=>false,
    isAlive:()=>true,isCreative:()=>false,stages:{has:k=>player.stage&&k==='everlit_lit_ch5'},
    tell(t){notes.push(t)},getOffhandItem(){return player.off},getX:()=>player.x,getY:()=>64,getZ:()=>1,
    getAdvancements:()=>({getOrStartProgress:k=>({isDone:()=>stamps.has(k)}),award(k,c){
      if(c!=='record'||stamps.has(k))return false
      if(k!==expected[stamps.size])throw Error('stamp '+k+' out of order')
      stamps.add(k)
      return true
    }})}
  let ctx,listener
  function newScript() {
    const classes={Direction:{UP:0,DOWN:1,NORTH:2,SOUTH:3,WEST:4,EAST:5},ForgeCapabilities:{ENERGY:'FE'},
      BlockPos:class {constructor(x,y,z){Object.assign(this,{x,y,z})}},ResourceLocation:class {constructor(ns,path){this.path=path}}}
    ctx={global:{everlitAccountId:p=>p.uuid,everlitParty:p=>p.team},
      Java:{loadClass:id=>classes[id.split('.').pop()]},Text:{translate:k=>k.split('.').pop()},
      BlockEvents:{rightClicked(id,fn){if(id!=='minecraft:barrel')throw Error(id); listener=fn}}}
    vm.runInNewContext(source,ctx)
  }
  newScript()
  function invoke(off=stack('air',0),main='clock',hand='MAIN_HAND',target=desk) {
    player.off=off
    let cancel=false,n=notes.length
    listener({server,player,block:target,hand,item:stack(main),cancel(){cancel=true}})
    if(!cancel)return null
    if(n===notes.length)throw Error('no feedback')
    return notes.at(-1)
  }
  function run(limit=950) {
    for(let t=0;callbacks.length&&t<limit;t++){
      machines.forEach(m=>m.work())
      const queue=callbacks
      callbacks=[]
      queue.forEach(fn=>fn())
      if(callbacks.length>1)throw Error('duplicate timer')
    }
    return notes.at(-1)
  }
  function state(){return ctx.global.everlitRecoveryRead(server,player)}
  function init() {
    assert(!invoke(undefined,'stick')&&!invoke(undefined,'clock','OFF_HAND'),'wrong input')
    assert(invoke()==='locked','stage')
    player.stage=true
    level.dimension='minecraft:the_nether'
    assert(invoke()==='locked','dimension')
    level.dimension='minecraft:overworld'
    machines[2].owner='other'
    assert(invoke()==='station','owner')
    machines[2].owner='sam'
    machines[0].upgraded=true
    assert(invoke()==='station','upgrade')
    machines[0].upgraded=false
    machines[1].slots[1].value=stack('glass')
    assert(invoke()==='cold','preexisting glass')
    machines[1].slots[1].value=stack('air',0)
    assert(invoke()==='load'&&stamps.size===1,'registered')
  }
  function fuel(){machines[3].energy+=28000}
  function gravel(){machines[0].slots[0].value=stack('gravel')}
  function changeWorld(){callbacks=[];newScript()}
  return {init,invoke,run,player,machines,fuel,gravel,state,stamps,changeWorld,level,
    leave(){online=false;run(1);online=true},pending:()=>callbacks.length}
}
function cycle(first,second) {
  const h=session(),[a,b,c,g]=h.machines
  h.init()
  assert(h.invoke(undefined,'clock','MAIN_HAND',{id:'minecraft:barrel',x:2,y:64,z:0})==='station','other desk')
  h.gravel();h.fuel()
  assert(h.invoke()==='running'&&h.invoke()==='running'&&h.pending()===1,'single ticket')
  h.run(55);h.leave()
  assert(h.pending()===0&&h.state().job==='prime','pause offline')
  h.player.team={id:'new'}
  assert(h.invoke()==='station','changed party')
  h.player.team=null
  h.invoke()
  assert(h.run()==='second'&&b.slots[1].value.n===1,'witness')
  h.gravel()
  assert(h.invoke()==='running'&&h.run()==='choose_empty','cold 220')
  assert(h.invoke()==='choose_empty'&&h.invoke(stack('coal'))==='running','test restart while running')
  // No power has moved yet. A stale ticket must be stoppable. Use an independent run below.
}
function complete(first,second) {
  const h=session(),[a,b,c,g]=h.machines
  const pick=k=>stack(k?'coal':'redstone')
  h.init();h.fuel();h.gravel();h.invoke();h.run()
  assert(h.state().phase==='second'&&c.energy===4000&&g.energy===16000,'fuel account')
  h.gravel();h.invoke();h.run(218)
  assert(h.invoke(pick(first))==='running'&&h.stamps.size===3,'early switch')
  assert(h.run()==='choose_empty'&&h.invoke(pick(first))==='running','empty start')
  assert(h.run()==='stock'&&h.state().emptyTime===(first?660:460),'empty decision')
  assert(c.energy===0&&g.energy===12000&&b.slots[1].value.n===2,'lot two')
  h.gravel()
  b.slots[0].value=stack('sand',64)
  let short=stack('sand',63), tagged=stack('sand',64);tagged.nbt={custom:true}
  assert(h.invoke(short)==='need_stock'&&short.n===63,'short stock')
  assert(h.invoke(tagged)==='need_stock'&&tagged.n===64,'custom sand')
  let buffer=stack('sand',64)
  assert(h.invoke(buffer)==='running'&&buffer.n===0&&a.slots[1].value.n===64,'move exactly one stack')
  let more=stack('sand',64)
  assert(h.invoke(more)==='running'&&more.n===64,'second loading attempt')
  assert(h.run()==='choose_full'&&h.invoke(pick(second))==='running','blocked start')
  assert(h.run()==='unload'&&h.state().fullTime===(second?460:660),'blocked decision')
  assert(a.slots[1].value.n===64&&b.slots[0].value.n===64&&b.slots[1].value.n===3,'128 returned')
  assert(h.invoke()==='clear','occupied buffers')
  a.slots[1].value=stack('air',0); b.slots[0].value=stack('air',0);h.gravel()
  assert(h.invoke()==='running'&&h.run()==='fuel'&&a.ticks===30&&c.energy===3400,'partial')
  h.changeWorld()
  assert(h.invoke()==='fuel'&&h.stamps.size===10,'reload without fuel')
  h.fuel();h.invoke();h.run(100);h.changeWorld()
  assert(h.invoke()==='running','resume mid-batch')
  assert(h.run()==='sign'&&c.energy===12000&&g.energy===12000&&b.slots[1].value.n===4,'restored reserve')
  b.slots[1].value.n++
  assert(h.invoke()==='changed','extra glass')
  b.slots[1].value.n--
  assert(h.invoke()==='closed'&&h.stamps.size===13,'once')
  h.changeWorld()
  assert(h.invoke()==='done'&&h.invoke(stack('paper'))==='done'&&h.pending()===0,'no reclaim')
  h.stamps.forEach(v=>receipts.add(v))
}
cycle()
for (let a of [0,1]) for (let b of [0,1]) complete(a,b)
for (const error of ['reset','stock','replace','reject','tooFar','cancel']) {
  const h=session();h.init();h.fuel();h.gravel();h.invoke();h.run(10)
  if(error==='reset')h.machines[2].energy=0
  if(error==='stock')h.machines[1].slots[1].value=stack('glass')
  if(error==='replace')h.machines[2]=machine(2)
  if(error==='reject')h.machines[2].reject=true
  if(error==='tooFar')h.player.x=100
  if(error==='cancel')assert(h.invoke(stack('paper'))==='cancel','stop')
  h.run()
  assert(h.stamps.size===1&&!h.pending(),'unsafe continuation '+error)
  if(error==='cancel')assert(!h.state(),'no stale timer')
}
assert([...receipts].join(' ')===expected.join(' '),'receipt coverage')
console.log('recovery: '+checks+' checks across four branch orders and failure paths')
