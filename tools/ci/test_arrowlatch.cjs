// 执行生产脚本的完整回调，给定按钮形状、红石读数、箭支与玩家路径。实物由隔离集成服另测。
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const script=fs.readFileSync('pack/kubejs/server_scripts/everlit_arrowlatch.js','utf8')
const lang=JSON.parse(fs.readFileSync('design/sheets/lang_extra.json','utf8'))
const tips=new Set(), stages=['pulse','hold','pass','reset']
class Pos {
  constructor(x,y,z){Object.assign(this,{x,y,z})}
  getX(){return this.x} getY(){return this.y} getZ(){return this.z}
  offset(a,b,c){return new Pos(this.x+a,this.y+b,this.z+c)}
  key(){return [this.x,this.y,this.z].join('/')}
}
const list=arr=>({size:()=>arr.length,get:i=>arr[i]})
const inn={getCodeString:()=> '65062148DBE02205'}
const pages=list([{getCodeString:()=> '390FC9D58989DBE2',getQuests:()=>list([inn])}])
const classes={
  'dev.ftb.mods.ftbquests.quest.TeamData':{get:p=>p.missing?null:{isCompleted:q=>q===inn && !p.locked}},
  'dev.ftb.mods.ftbquests.quest.ServerQuestFile':{INSTANCE:{getAllChapters:()=>pages}},
  'java.util.UUID':{fromString:id=>{assert.equal(typeof id,'string');return {uuid:id}}},
  'net.minecraft.resources.ResourceLocation':class {
    constructor(ns,name){
      assert.equal(ns,'everlit');assert.match(name,/^arrowlatch\/(pulse|hold|pass|reset)$/)
      this.part=name.split('/')[1]
    }
  }
}
const directions={north:[0,-1,'south'],south:[0,1,'north'],east:[1,0,'west'],west:[-1,0,'east']}
function setup(front='north',flip=1,reverse=false) {
  const hooks={}, blocks=new Map(), arrows=new Map()
  const [dx,dz,back]=directions[front]
  const start=new Pos(-17,70,15)
  function place(i,name,values,tag){
    const pos=start.offset(i*flip*dz,0,i*flip*dx)
    const b={pos,id:'minecraft:'+name,values,hasTag:t=>t===tag,
      properties:{get:k=>values[k]},getPos:()=>pos}
    blocks.set(pos.key(),b)
    return b
  }
  const button=place(0,'oak_button',{face:'wall',facing:front,powered:false},'minecraft:wooden_buttons')
  const wire=place(1,'redstone_wire',{power:0})
  const gate=place(2,'oak_fence_gate',{facing:reverse?back:front,open:false,powered:false},'minecraft:fence_gates')
  function set(on){
    button.values.powered=gate.values.open=gate.values.powered=on
    wire.values.power=on?15:0
  }
  const level={dimension:'minecraft:overworld',isClientSide:()=>!!level.client,
    isLoaded:v=>v.key()!==level.unloaded,
    getBlock:v=>{assert(level.isLoaded(v));return blocks.get(v.key())||{id:'minecraft:air',hasTag:()=>false}},
    getBlockState:v=>{
      assert(level.isLoaded(v));assert.equal(v.key(),start.key())
      return {getShape:(l,b)=>{
        assert.equal(l,level);assert.equal(b.key(),start.key())
        return {isEmpty:()=>false,bounds:()=>({move:(...xyz)=>{assert.deepEqual(xyz,[start.x,start.y,start.z])
          return {intersects:a=>a.touch}}})}
      }}
    },getEntity:id=>arrows.get(id.uuid)}
  vm.runInNewContext(script,{
    EntityEvents:{spawned:(id,f)=>{assert.equal(id,'minecraft:arrow');hooks.bow=f}},
    BlockEvents:{rightClicked:f=>hooks.press=f},
    PlayerEvents:{tick:f=>hooks.tick=f,loggedOut:f=>hooks.leave=f},
    Java:{loadClass:id=>{assert(classes[id],id);return classes[id]}},
    Text:{translate:k=>{assert(lang.zh_cn[k]&&lang.en_us[k],k);tips.add(k);return k.split('.').pop()}}
  })
  function player(uuid) {
    const p={level,uuid,type:'minecraft:player',earned:[],messages:[],count:4,
      tell:m=>p.messages.push(m),isAlive:()=>!p.dead,isSpectator:()=>!!p.spectator,isCreative:()=>!!p.creative,
      onGround:()=>!p.air,getVehicle:()=>p.ride,getMainHandItem:()=>({id:p.tool||'minecraft:bow'}),
      getInventory:()=>({getContainerSize:()=>2,getItem:n=>({id:n?'minecraft:arrow':'minecraft:spectral_arrow',getCount:()=>n?p.count:10})}),
      server:{getAdvancements:()=>({getAdvancement:a=>a})},
      getAdvancements:()=>({getOrStartProgress:a=>({isDone:()=>p.earned.includes(a.part)}),
        award:(a,c)=>{assert.equal(c,'record');assert.equal(a.part,stages[p.earned.length]);p.earned.push(a.part);return true}})}
    p.go=(depth,side=0,h=0)=>Object.assign(p,{x:start.x+0.5+dx*depth+side*dz*flip,y:start.y+h,z:start.z+0.5+dz*depth+side*dx*flip})
    p.tick=(n=1)=>{for(let i=0;i<n;i++)hooks.tick({player:p})}
    p.press=(kind='arrow',hand='MAIN_HAND')=>hooks.press({player:p,hand,item:{id:'minecraft:'+kind},block:button})
    p.pulse=(n=30)=>{p.press();set(true);p.tick(n);set(false);p.tick()}
    p.leave=()=>hooks.leave({player:p})
    p.fire=(depth=4,touch=true)=>{
      p.go(depth);p.count--
      const a={uuid:uuid+'-'+p.count,isAlive:()=>!a.dead,getOwner:()=>p,getBoundingBox:()=>({touch:a.touch}),touch}
      arrows.set(a.uuid,a);hooks.bow({entity:a});return a
    }
    p.walk=(side=2,path=[2,1.5,1,0.5,0,-0.5,-1])=>{for(const depth of path){p.go(depth,side);p.tick()}}
    return p.go(2)
  }
  return {button,wire,gate,level,p:player('driver'),q:player('neighbor'),set,arrows,hooks}
}
for(const dir in directions)for(const flip of [-1,1])for(const reverse of [false,true]){
  const {p,q,set}=setup(dir,flip,reverse)
  p.pulse()
  assert.deepEqual(p.earned,['pulse'])
  q.fire();set(true);p.tick(40)
  assert.equal(p.earned.length,1)
  set(false);p.tick()
  const a=p.fire()
  p.tick(3);set(true);p.tick(35);assert.equal(p.earned.length,1)
  p.tick();assert.deepEqual(p.earned,stages.slice(0,2))
  p.walk(4);p.walk(2,[-1,-0.5,0,0.5,1])
  assert.equal(p.earned.length,2)
  p.walk()
  assert.deepEqual(p.earned,stages.slice(0,3))
  p.go(0);a.dead=true;p.count++;p.tick(20)
  assert.equal(p.earned.length,3)
  set(false);p.tick()
  assert.deepEqual(p.earned,stages)
  p.pulse();assert.equal(p.earned.length,4)
}
for(const bad of ['locked','missing','creative','spectator','dead','hand','wrong','wall','orientation','unloaded','manual','gap','short']){
  const {p,button,gate,level,set}=setup()
  p[bad]=true
  if(bad==='wall')button.values.face='floor'
  if(bad==='orientation')gate.values.facing='east'
  if(bad==='unloaded')level.unloaded=gate.pos.key()
  p.press(bad==='wrong'?'stick':'arrow',bad==='hand'?'OFF_HAND':'MAIN_HAND')
  set(true)
  if(bad==='manual')gate.values.powered=false
  if(bad==='gap')gate.values.open=false
  p.tick(bad==='short'?6:30)
  set(false);p.tick()
  assert.deepEqual(p.earned,[],bad)
}
for(const bad of ['below','offTarget','weapon','other','remove','missing','timeout','logout','dimension','far','wire','noPower','short']){
  const {p,q,set,wire,level,arrows}=setup()
  p.pulse()
  if(bad==='weapon')p.tool='minecraft:crossbow'
  if(bad==='logout')p.leave()
  if(bad==='timeout')p.tick(2401)
  const a=(bad==='other'?q:p).fire(bad==='below'?2.99:5,bad!=='offTarget')
  if(bad==='missing')arrows.clear()
  if(bad==='remove')a.dead=true
  if(bad==='dimension')level.dimension='minecraft:the_nether'
  if(bad==='far')p.go(17)
  set(true)
  if(bad==='wire')wire.values.power=0
  if(bad==='noPower')set(false)
  if(bad==='short'){p.tick(22);set(false);p.tick();set(true);p.tick(20)}
  else p.tick(45)
  assert.deepEqual(p.earned,['pulse'],bad)
}
for(const bad of ['jump','ride','skip','warpIn','warpOut','around','remove','changed','air','reverse']){
  const {p,set,button}=setup()
  p.pulse()
  const a=p.fire();set(true);p.tick(40)
  if(bad==='jump')p.air=true
  if(bad==='ride')p.ride={}
  if(bad==='remove')a.dead=true
  if(bad==='changed')button.id='minecraft:birch_button'
  if(bad==='air')p.go(0,2,3)
  if(bad==='around')p.walk(3)
  else if(bad==='air'){for(const t of [1,0,-1]){p.go(t,2,3);p.tick()}}
  else if(bad==='skip')p.walk(2,[1,0.6,-1])
  else if(bad==='warpIn')p.walk(2,[2,0,-0.75])
  else if(bad==='warpOut')p.walk(2,[1,0.25,-1])
  else if(bad==='reverse')p.walk(2,[-1,0,1])
  else p.walk()
  assert.deepEqual(p.earned,stages.slice(0,2),bad)
}
for(const bad of ['steal','other','break','far','force']){
  const {p,set,wire,gate}=setup()
  p.pulse();const a=p.fire();set(true);p.tick(40);p.walk()
  p.go(bad==='far'?6:0)
  if(bad!=='steal')p.count++
  if(bad!=='other')a.dead=true
  if(bad==='break')wire.id='minecraft:air'
  set(false)
  if(bad==='force')gate.values.open=true
  p.tick()
  assert.deepEqual(p.earned,stages.slice(0,3),bad)
}
assert.deepEqual([...tips].sort(),Object.keys(lang.en_us).filter(s=>s.startsWith('everlit.arrowlatch.')).sort())
console.log('Arrow latch: 16 orientations, pulse and hold, shooter identity, walk through, arrow return and auto-close OK')

// 只验证本批穿门时的前进开关。船、普通木棍与持有同名其他物品都不得影响输入。
{
  const handlers=[]
  vm.runInNewContext(fs.readFileSync('tools/ci/everlit_ci_screens.js','utf8'),{
    Java:{loadClass:()=>({})},global:{},ForgeEvents:{onEvent:(name,f)=>{
      if (name.endsWith('.MovementInputUpdateEvent')) handlers.push(f)
    }}
  })
  const key='everlit_ci_latch_go'
  for (const [id,name,riding,on] of [['stick',key,false,true],['stick',key,true,false],
    ['stick','木棍',false,false],['air',key,false,false],['stick',key+'_stop',false,false]]) {
    const actor={getVehicle:()=>riding?{type:'minecraft:minecart'}:null,
      getMainHandItem:()=>({id:'minecraft:'+id,getHoverName:()=>({getString:()=>name})})}
    const input={up:false,forwardImpulse:0}
    for(const fn of handlers) fn({getEntity:()=>actor,getInput:()=>input})
    assert.deepEqual(input,{up:on,forwardImpulse:on?1:0})
  }
}
