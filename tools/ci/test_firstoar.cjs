// 执行产品回调。这里用可控的水面和船重放航程，真船及任务书另在集成服核对。
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict')
const script = fs.readFileSync('pack/kubejs/server_scripts/everlit_firstoar.js', 'utf8')
const lang = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json', 'utf8'))
const notices = new Set()
class Pos {
  constructor(x,y,z) { Object.assign(this,{x,y,z}) }
  getX(){return this.x} getY(){return this.y} getZ(){return this.z}
  below(){return new Pos(this.x,this.y-1,this.z)}
  north(){return new Pos(this.x,this.y,this.z-1)}
  south(){return new Pos(this.x,this.y,this.z+1)}
  east(){return new Pos(this.x+1,this.y,this.z)}
  west(){return new Pos(this.x-1,this.y,this.z)}
  key(){return [this.x,this.y,this.z].join('/')}
}
const list = items => ({get:i=>items[i],size:()=>items.length})
const logs = {getCodeString:()=> '2FECA8103FF7F107'}
const pages = list([{getCodeString:()=> '16FA3D5B097B1459',getQuests:()=>list([logs])}])
const classes = {
  'java.util.UUID':{fromString:id=>{assert.equal(typeof id,'string');return {uuid:id}}},
  'dev.ftb.mods.ftbquests.quest.TeamData':{get:p=>p.noTeam ? null : {isCompleted:q=>q===logs && !p.locked}},
  'dev.ftb.mods.ftbquests.quest.ServerQuestFile':{INSTANCE:{getAllChapters:()=>pages}},
  'net.minecraft.resources.ResourceLocation':class {
    constructor(ns,key) {
      assert.equal(ns,'everlit')
      assert.match(key,/^firstoar\/(lamp|away|bank|home)$/)
      this.part=key.split('/')[1]
    }
  }
}
function setup() {
  const hooks={}, home=new Pos(-17,66,-2), shore=new Pos(-17,66,16)
  const world={home,shore,hulls:new Map(),torches:new Set([home.key()]),dimension:'minecraft:overworld',
    isClientSide:()=>!!world.client,isLoaded:pos=>pos.key()!==world.unloaded,
    getBlock:pos=>{
      assert(world.isLoaded(pos))
      return {id:world.torches.has(pos.key()) ? 'minecraft:torch':'minecraft:air'}
    },
    isWaterAt:pos=>{
      assert(world.isLoaded(pos))
      return !world.dry && pos.y===65 && pos.x>=-16 && pos.x<=-14
    },
    getEntity:id=>{assert.equal(typeof id.uuid,'string');return world.hulls.get(id.uuid)}}
  const ctx={
    BlockEvents:{rightClicked:(id,f)=>{assert.equal(id,'minecraft:torch');hooks.use=f},
      placed:(id,f)=>{assert.equal(id,'minecraft:torch');hooks.place=f}},
    PlayerEvents:{tick:f=>hooks.tick=f,loggedOut:f=>hooks.exit=f},
    Java:{loadClass:id=>{assert.ok(classes[id],id);return classes[id]}},
    Text:{translate:k=>{assert(lang.zh_cn[k] && lang.en_us[k], k); notices.add(k);return k.split('.').pop()}}
  }
  vm.runInNewContext(script,ctx)
  world.player=uuid=>{
    const p={level:world,uuid,x:-16.5,y:66,z:-1.5,vehicle:null,earned:[],messages:[],
      isAlive:()=>!p.dead,isCreative:()=>!!p.creative,isSpectator:()=>!!p.spectator,isShiftKeyDown:()=>!p.standing,
      onGround:()=>!p.air,isInWater:()=>!!p.wet,getVehicle:()=>p.vehicle,tell:s=>p.messages.push(s),
      server:{getAdvancements:()=>({getAdvancement:id=>id})},
      getAdvancements:()=>({getOrStartProgress:a=>({isDone:()=>p.earned.includes(a.part)}),award:(a,c)=>{
        assert.equal(c,'record');assert(!p.earned.includes(a.part));p.earned.push(a.part);return true
      }})}
    p.start=(item='stick',hand='MAIN_HAND')=>{
      let cancelled=false
      hooks.use({player:p,hand,item:{id:'minecraft:'+item},block:{getPos:()=>home},cancel:()=>{cancelled=true}})
      return cancelled
    }
    p.tick=(n=1)=>{for(let i=0;i<n;i++)hooks.tick({player:p})}
    p.launch=(id='boat-'+uuid,driver=p)=>{
      const v={x:-15.5,y:65.55,z:-1.5,uuid:id,type:'minecraft:boat',pilot:driver,
        getControllingPassenger:()=>v.pilot,getPaddleState:i=>!v.idle && i===0,
        isAlive:()=>!v.dead,blockPosition:()=>new Pos(Math.floor(v.x),Math.floor(v.y),Math.floor(v.z))}
      world.hulls.set(id,v)
      p.vehicle=v
      p.tick()
      return v
    }
    p.row=(v,to)=>{
      p.vehicle=v
      while(v.z!==to) {
        v.z+=Math.sign(to-v.z)*Math.min(1,Math.abs(to-v.z))
        p.x=v.x;p.z=v.z;p.tick()
      }
    }
    p.out=()=>{assert(p.start());const v=p.launch();p.row(v,16.5);assert.deepEqual(p.earned,['lamp','away']);return v}
    p.light=(at=shore,place=true)=>{
      if(place)world.torches.add(at.key())
      hooks.place({player:p,block:{getPos:()=>at}})
    }
    p.land=()=>{p.vehicle=null;p.light();p.tick()}
    p.exit=()=>hooks.exit({player:p})
    return p
  }
  return world
}
const finished=['lamp','away','bank','home']
for (const key of ['noTeam','locked','creative','spectator','dead','standing','client','dry']) {
  const w=setup(), p=w.player('pilot')
  if (['client','dry'].includes(key)) w[key]=true
  else p[key]=true
  assert(!p.start(),key)
  assert.deepEqual(p.earned,[])
}
// 岸与水面可相差一格，不能隔两格或为判定去加载邻区块。
for (const drop of [0,1,2]) {
  const w=setup(), p=w.player('bank')
  w.isWaterAt=pos=>{assert(w.isLoaded(pos));return pos.x===-16 && pos.y===65-drop}
  w.unloaded=w.home.below().east().key()
  assert.equal(p.start(),drop===1)
  w.unloaded=null
  assert.equal(p.start(),drop<=1)
}
{
  const w=setup(), p=w.player('time')
  assert(p.start())
  p.x=w.home.x+0.5+48
  p.tick(6000)
  assert.deepEqual(p.messages,['lamp'])
  p.tick(2)
  assert.deepEqual(p.messages,['lamp','retry'])
  p.x=w.home.x+0.5
  assert(p.start())
  p.x+=48.1
  p.tick()
  assert.deepEqual(p.messages,['lamp','retry','lamp','retry'])
}
{
  const w=setup(), p=w.player('pilot'), other=w.player('passenger')
  assert(!p.start('paper'));assert(!p.start('stick','OFF_HAND'))
  assert(p.start());assert(other.start())
  const v=p.launch()
  p.row(v,14)
  assert.deepEqual(p.earned,['lamp'])
  p.row(v,16.5);other.row(v,17.5)
  p.light();p.tick()
  assert.deepEqual(p.earned,['lamp','away'])
  other.land()
  assert.deepEqual(other.earned,['lamp'])
  p.land()
  assert.deepEqual(p.earned,finished.slice(0,3))
  p.row(v,3.5)
  assert.deepEqual(p.earned,finished.slice(0,3))
  p.row(v,2.5);p.tick(10)
  assert.deepEqual(p.earned,finished)
  p.vehicle=null
  assert(!p.start())
}
for(const cause of ['rider','cart','chest','dry','idle','jump','farStart']) {
  const w=setup(), p=w.player('a')
  assert(p.start())
  if(cause==='farStart') w.dry=true
  const v=p.launch()
  if(cause==='rider')v.pilot=w.player('b')
  if(cause==='cart')v.type='minecraft:minecart'
  if(cause==='chest')v.type='minecraft:chest_boat'
  if(cause==='idle')v.idle=true
  if(cause==='dry')w.dry=true
  if(cause==='jump'||cause==='farStart')v.z=15.5
  if(cause==='farStart')w.dry=false
  p.row(v,17.5);p.land()
  assert.deepEqual(p.earned,['lamp'],cause)
}
// 远岸超出船边六格不入账。往船边走重新插火把即可，无需重开。
{
  const w=setup(), p=w.player('bank'), v=p.out()
  p.row(v,22.5)
  p.vehicle=null
  p.x=w.shore.x+0.5
  p.z=18.5
  p.light();p.tick()
  assert.deepEqual(p.earned,['lamp','away'])
  assert.equal(p.messages.at(-1),'closer')
  p.light(new Pos(-17,66,19));p.tick()
  assert.deepEqual(p.earned,finished.slice(0,3))
  p.row(v,-1.5)
  assert.deepEqual(p.earned,finished)
}
for(const cause of ['wet','air','held','short','missing','walk','dead','unloaded','foreign']) {
  const w=setup(),p=w.player('pilot'),v=p.out()
  p.vehicle=null
  if(cause==='wet'||cause==='air')p[cause]=true
  if(cause==='held')p.vehicle=v
  if(cause==='dead')v.dead=true
  if(cause==='walk')p.z+=10
  if(cause==='unloaded')w.unloaded=w.shore.key()
  if(cause==='foreign')w.player('guest').light()
  else p.light(cause==='short'?new Pos(-17,66,13):w.shore,cause!=='missing')
  p.tick()
  assert.deepEqual(p.earned,['lamp','away'],cause)
}
for(const cause of ['death','change','passenger','exit','expired','dimension','extinguish','homeGone','unloaded','drift','jump']) {
  const w=setup(),p=w.player('a'),v=p.out()
  p.land()
  assert.deepEqual(p.earned,finished.slice(0,3))
  if(cause==='death')p.dead=true
  if(cause==='change')v.uuid='wrong'
  if(cause==='passenger')v.pilot=w.player('b')
  if(cause==='exit')p.exit()
  if(cause==='expired')p.tick(6001)
  if(cause==='dimension')w.dimension='minecraft:the_nether'
  if(cause==='extinguish')w.torches.delete(w.shore.key())
  if(cause==='homeGone')w.torches.delete(w.home.key())
  if(cause==='unloaded')w.unloaded=w.home.key()
  if(cause==='drift')v.idle=true
  if(cause==='jump')v.z=3.5
  p.row(v,-1.5)
  assert.deepEqual(p.earned,finished.slice(0,3),cause)
}
{
  const w=setup(),p=w.player('a')
  p.out();p.exit();p.vehicle=null
  const v=p.out();p.land();p.row(v,-1.5)
  assert.deepEqual(p.earned,finished)
}
assert.deepEqual([...notices].sort(),Object.keys(lang.zh_cn).filter(k=>k.startsWith('everlit.firstoar.')).sort())
console.log('雾里的第一桨：两岸火光、同船往返、划桨、下船、取消放置、乘客与重连均通过')

// 自动驾驶只在一次性集成服的两段测试航程启用。无名船、停靠、普通玩家均保留原输入。
{
  const hooks = {}
  const ctx = {ForgeEvents:{onEvent:(name,fn)=>{hooks[name]=fn}}, Java:{loadClass:()=>({})}, global:{}}
  vm.runInNewContext(fs.readFileSync('tools/ci/everlit_ci_screens.js','utf8'),ctx)
  const step = hooks['net.minecraftforge.client.event.MovementInputUpdateEvent']
  assert.equal(typeof step, 'function')
  for (const [kind, name, expected] of [
    [null,null,null],['minecraft:minecart','everlit_ci_oar_out',null],
    ['minecraft:boat',null,null],['minecraft:boat','my boat',null],
    ['minecraft:boat','everlit_ci_oar_stop',null],['minecraft:boat','everlit_ci_oar_out',0],
    ['minecraft:boat','everlit_ci_oar_back',180]
  ]) {
    const input = {up:false,forwardImpulse:0}, yaw=[]
    const vehicle = kind && {type:kind,hasCustomName:()=>!!name,getCustomName:()=>({getString:()=>name}),setYRot:a=>yaw.push(a)}
    step({getEntity:()=>({getVehicle:()=>vehicle}),getInput:()=>input})
    assert.deepEqual(yaw,expected==null ? [] : [expected])
    assert.deepEqual(input,{up:expected!=null,forwardImpulse:expected==null?0:1})
  }
}
