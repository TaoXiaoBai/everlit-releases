// 玩家、目标羊和跟随路线可控。执行实际回调，不代替游戏里的诱食和剪毛测试。
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict')
const script = fs.readFileSync('pack/kubejs/server_scripts/everlit_woolpost.js','utf8')
const lang = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json','utf8'))
const notices = new Set()
const phases=['guide','walk','clip','flag']
class Pos {
  constructor(x,y,z){Object.assign(this,{x,y,z})}
  getX(){return this.x} getY(){return this.y} getZ(){return this.z}
  below(){return new Pos(this.x,this.y-1,this.z)}
  key(){return [this.x,this.y,this.z].join('/')}
}
const list = arr => ({size:()=>arr.length,get:i=>arr[i]})
const start={getCodeString:()=> '5004798E69F99D7A'}
const pages=list([{getCodeString:()=> '390FC9D58989DBE2',getQuests:()=>list([start])}])
const classes={
  'dev.ftb.mods.ftbquests.quest.TeamData':{get:p=>p.noTeam?null:{isCompleted:q=>q===start && !p.locked}},
  'dev.ftb.mods.ftbquests.quest.ServerQuestFile':{INSTANCE:{getAllChapters:()=>pages}},
  'java.util.UUID':{fromString:id=>{assert.equal(typeof id,'string');return {uuid:id}}},
  'net.minecraft.resources.ResourceLocation':class {
    constructor(ns,name){
      assert.equal(ns,'everlit');assert.match(name,/^woolpost\/(guide|walk|clip|flag)$/)
      this.part=name.split('/')[1]
    }
  }
}
function setup() {
  const hooks={}, mobs=new Map(), blocks=new Map()
  const item=n=>({id:'minecraft:'+n,hasTag:t=>t==='minecraft:wooden_fences'&&n==='oak_fence'||t==='minecraft:wool'&&n.endsWith('_wool')})
  const level={dimension:'minecraft:overworld',isClientSide:()=>!!level.client,isLoaded:p=>p.key()!==level.unloaded,
    getBlock:p=>{assert(level.isLoaded(p));return blocks.get(p.key())||item('air')},
    getEntity:id=>mobs.get(id.uuid)}
  vm.runInNewContext(script,{
    ItemEvents:{entityInteracted:f=>hooks.use=f},BlockEvents:{placed:f=>hooks.place=f},
    PlayerEvents:{tick:f=>hooks.tick=f,loggedOut:f=>hooks.exit=f},
    Java:{loadClass:id=>{assert(classes[id],id);return classes[id]}},
    Text:{translate:k=>{assert(lang.zh_cn[k] && lang.en_us[k],k);notices.add(k);return k.split('.').pop()}}
  })
  function sheep(uuid) {
    const a={level,uuid,type:'minecraft:sheep',x:-12,y:67,z:0,color:'yellow',
      isAlive:()=>!a.dead,isBaby:()=>!!a.baby,isLeashed:()=>!!a.leashed,isSheared:()=>!!a.clipped,getVehicle:()=>a.seat,
      blockPosition:()=>new Pos(Math.floor(a.x),Math.floor(a.y),Math.floor(a.z)),getColor:()=>({getSerializedName:()=>a.color})}
    mobs.set(uuid,a)
    return a
  }
  const a=sheep('guide'), b=sheep('neighbor')
  function player(uuid) {
    const p={level,uuid,x:-12,y:67,z:1,earned:[],messages:[],tell:m=>p.messages.push(m),isAlive:()=>!p.dead,
      isSpectator:()=>!!p.spectator,isCreative:()=>!!p.creative,isShiftKeyDown:()=>!p.stand,
      getMainHandItem:()=>item(p.held||'wheat'),getVehicle:()=>p.seat,
      server:{getAdvancements:()=>({getAdvancement:a=>a})},
      getAdvancements:()=>({getOrStartProgress:a=>({isDone:()=>p.earned.includes(a.part)}),
        award:(a,c)=>{assert.equal(c,'record');assert.equal(a.part,phases[p.earned.length]);p.earned.push(a.part);return true}})}
    p.use=(target=a,tool='oak_fence',hand='MAIN_HAND')=>{
      let cancelled=false
      hooks.use({player:p,target,hand,item:item(tool),cancel:()=>{cancelled=true}})
      return cancelled
    }
    p.tick=(n=1)=>{for(let i=0;i<n;i++)hooks.tick({player:p})}
    p.walk=(length=8,who=a,gap=3)=>{
      for(let i=0;i<Math.abs(length)*4;i++){
        who.z+=Math.sign(length)*0.25
        p.z=who.z+gap
        p.tick()
      }
    }
    p.clip=(who=a,success=true)=>{assert(!p.use(who,'shears'));who.clipped=success;p.tick()}
    p.place=(color=a.color,base='oak_fence',pos=new Pos(-12,68,9),cancelled=false)=>{
      const wool=item(color+'_wool')
      hooks.place({player:p,block:{...wool,getPos:()=>pos}})
      blocks.set(pos.below().key(),item(base))
      blocks.set(pos.key(),cancelled?item('air'):wool)
      p.tick()
    }
    p.leave=()=>hooks.exit({player:p})
    return p
  }
  return {p:player('shepherd'),q:player('neighbor'),a,b,level,mobs}
}
for(const color of ['white','orange','magenta','light_blue','yellow','lime','pink','gray','light_gray','cyan','purple','blue','brown','green','red','black']){
  const {p,q,a,b}=setup()
  assert(p.use());assert(q.use(b))
  p.walk(7);assert.deepEqual(p.earned,['guide'])
  p.walk(1);assert.deepEqual(p.earned,['guide','walk'])
  a.color=color
  p.clip(b);assert.equal(p.earned.length,2)
  p.clip(a,false);assert.equal(p.earned.length,2)
  p.clip();assert.deepEqual(p.earned,phases.slice(0,3))
  q.tick()
  assert.deepEqual(q.earned,['guide'])
  a.z=100
  p.place(color==='white'?'blue':'white')
  assert.equal(p.messages.at(-1),'match')
  assert.equal(p.earned.length,3)
  p.place(color,'stone')
  assert.equal(p.earned.length,3)
  p.place(color,'oak_fence',new Pos(-12,68,14))
  p.place(color,'oak_fence',new Pos(-12,68,9),true)
  assert.equal(p.earned.length,3)
  p.place(color,'oak_fence',new Pos(-12,67,14))
  assert.deepEqual(p.earned,phases)
  assert(!p.use(b))
}
for(const f of ['locked','noTeam','dead','creative','spectator','stand']){
  const {p}=setup()
  p[f]=true;assert(!p.use(),f)
}
for(const f of ['dead','leashed','baby','seat','clipped']){
  const {p,a}=setup()
  a[f]=true;assert(!p.use(),f)
}
{
  const {p,a,level}=setup()
  assert(!p.use(a,'wheat'));assert(!p.use(a,'oak_fence','OFF_HAND'))
  level.client=true;assert(!p.use())
  level.client=false;a.type='minecraft:cow';assert(!p.use())
}
for(const bad of ['swap','unloaded','far','death','leash','vehicle','time','logout','early','dimension','jump','missingWheat','riding','backwards','loop','little']){
  const {p,a,b,level,mobs}=setup()
  assert(p.use())
  if(bad==='swap'){p.walk(8,b);p.clip(b)}
  if(bad==='unloaded'){mobs.delete(a.uuid);p.tick();mobs.set(a.uuid,a)}
  if(bad==='far'){p.z=17;p.tick()}
  if(bad==='death'){a.dead=true;p.tick();a.dead=false}
  if(bad==='leash'){a.leashed=true;p.tick();a.leashed=false}
  if(bad==='vehicle'){a.seat={};p.tick();a.seat=null}
  if(bad==='time')p.tick(4801)
  if(bad==='logout')p.leave()
  if(bad==='early')p.clip()
  if(bad==='dimension'){level.dimension='minecraft:the_nether';p.tick();level.dimension='minecraft:overworld'}
  if(bad==='jump'){a.z=9;p.tick()}
  if(bad==='missingWheat')p.held='wheat_seeds'
  if(bad==='riding')p.seat={}
  if(bad==='backwards')p.walk(8,a,-2)
  if(bad==='loop'){p.walk(4);p.walk(-4,a,-3);p.walk(4)}
  if(bad==='little'){p.held='air';p.walk(7);p.held='wheat';p.walk(1)}
  if(!['backwards','loop','little','swap'].includes(bad))p.walk()
  assert.deepEqual(p.earned,['guide'],bad)
}
{
  const {p,q,a,level}=setup()
  p.use();q.use()
  for(let i=0;i<8;i++){p.walk(1);q.z=p.z;q.tick()}
  assert.equal(q.earned.length,2)
  p.use(a,'shears') // 同一刻，甲受保护规则阻止，乙实际剪成
  q.clip(a,true)
  p.tick()
  assert.equal(p.earned.length,2)
  assert.equal(q.earned.length,3)
  level.unloaded=new Pos(-12,68,9).key()
  q.place()
  assert.equal(q.earned.length,3)
  level.unloaded=null
  q.place()
  assert.deepEqual(q.earned,phases)
}
{
  // 亲手剪了另一只，目标羊同刻被发射器剪过，也不能混记。
  const {p,a,b}=setup()
  p.use();p.walk()
  p.use(b,'shears');b.clipped=true;a.clipped=true
  p.tick()
  assert.deepEqual(p.earned,['guide','walk'])
}
const tips=Object.keys(lang.zh_cn).filter(s=>s.startsWith('everlit.woolpost.'))
assert.deepEqual([...notices].sort(),tips.sort())
console.log('Wool post: all 16 colors, same sheep, on-foot lure, missed/cancelled actions, two owners and place recheck OK')

// 只验证本批拾毛时的前进开关。船、普通木棍与持有同名其他物品都不得影响输入。
{
  const handlers=[]
  vm.runInNewContext(fs.readFileSync('tools/ci/everlit_ci_screens.js','utf8'),{
    Java:{loadClass:()=>({})},global:{},ForgeEvents:{onEvent:(name,f)=>{
      if (name.endsWith('.MovementInputUpdateEvent')) handlers.push(f)
    }}
  })
  const key='everlit_ci_walk_to_wool'
  for (const [id,name,riding,on] of [['stick',key,false,true],['stick',key,true,false],
    ['stick','木棍',false,false],['air',key,false,false],['stick',key+'_stop',false,false]]) {
    const actor={getVehicle:()=>riding?{type:'minecraft:minecart'}:null,
      getMainHandItem:()=>({id:'minecraft:'+id,getHoverName:()=>({getString:()=>name})})}
    const input={up:false,forwardImpulse:0}
    for(const fn of handlers) fn({getEntity:()=>actor,getInput:()=>input})
    assert.deepEqual(input,{up:on,forwardImpulse:on?1:0})
  }
}
