// 执行真实脚本回调。物理与 Forge 拾取另在集成服验证。
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict')
const script = fs.readFileSync('pack/kubejs/server_scripts/everlit_seedrun.js','utf8')
const lang = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json','utf8'))
const notices = new Set()
const seed = 'minecraft:wheat_seeds'
const phases = ['channel','launch','catch','sow']
class Pos {
  constructor(x,y,z) {Object.assign(this,{x,y,z})}
  getX(){return this.x} getY(){return this.y} getZ(){return this.z}
  offset(a,b,c){return new Pos(this.x+a,this.y+b,this.z+c)}
  below(){return this.offset(0,-1,0)}
  equals(p){return this.key()===p.key()}
  key(){return [this.x,this.y,this.z].join('/')}
}
const list = arr => ({size:()=>arr.length,get:i=>arr[i]})
const start = {getCodeString:()=> '5004798E69F99D7A'}
const pages = list([{getCodeString:()=> '390FC9D58989DBE2', getQuests:()=>list([start])}])
const classes = {
  'dev.ftb.mods.ftbquests.quest.TeamData':{get:p=>p.noTeam?null:{isCompleted:q=>q===start && !p.locked}},
  'dev.ftb.mods.ftbquests.quest.ServerQuestFile':{INSTANCE:{getAllChapters:()=>pages}},
  'java.util.UUID':{fromString:id=>{assert.equal(typeof id,'string');return {uuid:id}}},
  'net.minecraft.resources.ResourceLocation':class {
    constructor(ns,name){
      assert.equal(ns,'everlit');assert.match(name,/^seedrun\/(channel|launch|catch|sow)$/)
      this.part=name.split('/')[1]
    }
  }
}
function setup(dx=0,dz=1) {
  const head=new Pos(-17,67,15), at=n=>head.offset(n*dx,0,n*dz)
  const soil=at(6).offset(dz,0,dx), plant=soil.offset(0,1,0)
  const hooks={}, blocks=new Map(), drops=new Map()
  const block=(pos,id,n)=>blocks.set(pos.key(),{id:'minecraft:'+id,properties:{get:k=>k==='level'?String(n):null}})
  block(head,'cobblestone')
  for(let i=1;i<=6;i++)block(at(i),'water',i-1)
  const level={
    dimension:'minecraft:overworld',isClientSide:()=>!!level.client,isLoaded:p=>p.key()!==level.unloaded,
    getBlock:p=>{assert(level.isLoaded(p));return blocks.get(p.key()) || {id:'minecraft:dirt'}},
    getBlockState:p=>({blocksMotion:()=>!['minecraft:water','minecraft:air'].includes(level.getBlock(p).id)}),
    isWaterAt:p=>level.getBlock(p).id==='minecraft:water',
    getEntity:id=>drops.get(id.uuid)
  }
  function register(name,id){return (kind,f)=>{assert.equal(kind,id);hooks[name]=f}}
  const ctx={
    BlockEvents:{rightClicked:register('use','minecraft:cobblestone'),placed:register('place','minecraft:wheat')},
    ItemEvents:{dropped:register('drop',seed),pickedUp:register('pickup',seed)},
    PlayerEvents:{tick:f=>hooks.tick=f,loggedOut:f=>hooks.exit=f},
    Java:{loadClass:id=>{assert(classes[id],id);return classes[id]}},
    Text:{translate:k=>{assert(lang.zh_cn[k] && lang.en_us[k],k);notices.add(k);return k.split('.').pop()}}
  }
  vm.runInNewContext(script,ctx)
  const move=(o,v)=>Object.assign(o,{x:v.x+0.5,y:v.y,z:v.z+0.5})
  function player(uuid) {
    const p=move({level,uuid,earned:[],messages:[],tell:m=>p.messages.push(m),isAlive:()=>!p.dead,
      isSpectator:()=>!!p.spectator,isCreative:()=>!!p.creative,isShiftKeyDown:()=>!p.stand,
      server:{getAdvancements:()=>({getAdvancement:a=>a})},
      getAdvancements:()=>({getOrStartProgress:a=>({isDone:()=>p.earned.includes(a.part)}),
        award:(a,c)=>{assert.equal(c,'record');assert.equal(a.part,phases[p.earned.length]);p.earned.push(a.part);return true}})},head)
    p.start=(item='stick',hand='MAIN_HAND')=>{
      let cancelled=false
      hooks.use({player:p,hand,item:{id:'minecraft:'+item},block:{getPos:()=>head},cancel:()=>{cancelled=true}})
      return cancelled
    }
    p.go=n=>move(p,at(n))
    p.tick=(n=1)=>{for(let i=0;i<n;i++)hooks.tick({player:p})}
    p.launch=(id=uuid+'-seed',n=1)=>{
      const grain={uuid:id,item:{id:seed,getCount:()=>grain.count},count:n,isAlive:()=>!grain.dead,
        isInWater:()=>!!grain.wet,blockPosition:()=>grain.pos,pos:at(1).offset(0,2,0)}
      grain.flow=(...positions)=>{grain.wet=true;for(const index of positions){grain.pos=at(index);p.tick()}}
      drops.set(id,grain)
      hooks.drop({player:p,item:grain.item,itemEntity:grain})
      return grain
    }
    p.pick=(grain,n=1)=>{
      grain.dead=true;grain.count=0
      hooks.pickup({player:p,itemEntity:grain,item:{id:seed,getCount:()=>n}})
      drops.delete(grain.uuid)
    }
    p.sow=(pos=plant)=>hooks.place({player:p,block:{getPos:()=>pos}})
    p.leave=()=>hooks.exit({player:p})
    return p
  }
  return {p:player('farmer'),q:player('friend'),at,soil,plant,level,block,drops,hooks}
}
for(const [dx,dz] of [[0,1],[1,0],[-1,0],[0,-1]]){
  const {p,q,block,plant,soil,at,hooks}=setup(dx,dz)
  assert(p.start());assert(q.start())
  const g=p.launch()
  p.tick(5)
  assert.deepEqual(p.earned,['channel'])
  g.flow(1,1,2,2,3,4,5,6)
  assert.deepEqual(p.earned,phases.slice(0,2))
  q.tick()
  assert.deepEqual(q.earned,['channel'])
  p.go(6);p.pick(g)
  assert.deepEqual(p.earned,phases.slice(0,3))
  p.sow(at(5).offset(dz,1,dx));p.tick()
  assert.equal(p.messages.at(-1),'beside')
  block(soil,'farmland');p.sow();p.tick()
  assert.equal(p.earned.length,3) // 模拟放置被保护领地取消
  block(plant,'wheat');q.sow();hooks.place({player:null});p.tick()
  assert.equal(p.earned.length,3)
  p.sow();p.tick()
  assert.deepEqual(p.earned,phases)
  assert(!p.start());assert.equal(q.earned.length,1)
}
for(const f of ['locked','noTeam','dead','creative','spectator','stand']){
  const {p}=setup()
  p[f]=true;assert(!p.start(),f)
}
{
  const {p,level}=setup()
  assert(!p.start('bone'));assert(!p.start('stick','OFF_HAND'))
  level.client=true;assert(!p.start())
  level.client=false;level.dimension='minecraft:the_nether';assert(!p.start())
}
for(const bad of ['missing','spring','frozen','hole','long','chunk','bed','slope']){
  const {p,level,at,block}=setup()
  if(bad==='spring')block(at(3),'water',0)
  if(bad==='slope')block(at(5),'water',8)
  if(bad==='frozen')block(at(1),'ice')
  if(bad==='missing')block(at(6),'air')
  if(bad==='hole')block(at(2).offset(-1,0,0),'air')
  if(bad==='long')block(at(7),'water',6)
  if(bad==='bed')block(at(4).below(),'air')
  if(bad==='chunk')level.unloaded=at(6).key()
  assert(!p.start(),bad)
  assert.deepEqual(p.earned,[])
}
for(const bad of ['gone','early','shortcut','replace','merge','late','dry','friend','far','multi','stuck','lost','high']){
  const {p,q,drops}=setup()
  assert(p.start())
  const g=p.launch('one',bad==='multi'?2:1)
  if(bad==='gone')drops.delete(g.uuid)
  if(bad==='dry')p.tick(41)
  if(bad==='late')g.flow(4)
  if(bad==='merge')g.count=2
  if(bad==='shortcut'){g.flow(1,6);p.go(6);p.pick(g)}
  if(bad==='early'){g.flow(2,3);p.pick(g)}
  if(bad==='stuck'){g.flow(1);p.tick(402)}
  if(bad==='lost'){g.flow(1,2);g.dead=true}
  if(bad==='high'){g.flow(1,2);g.pos=g.pos.offset(0,1,0);p.tick()}
  g.flow(2,3,4,5,6)
  if(bad!=='far')p.go(6)
  if(bad==='friend'){q.go(6);q.pick(g)}
  else if(bad==='replace')p.pick({...g,uuid:'two'})
  else p.pick(g)
  p.tick()
  assert(!p.earned.includes('catch'),bad)
  p.go(0)
  if(bad==='replace')p.start()
  const b=p.launch('second')
  b.flow(2,3,4,5);p.go(6);p.pick(b)
  assert.deepEqual(p.earned,phases.slice(0,3),bad)
}
{
  // 本刻物品从第四格移入第五格，先拾取、后玩家刻，不能漏掉末两格的第一刻。
  const {p,at}=setup()
  p.start()
  const g=p.launch()
  g.flow(1,2,3,4);g.pos=at(5)
  p.go(6);p.pick(g)
  assert.deepEqual(p.earned,phases.slice(0,3))
}
{
  const {p,at}=setup()
  p.start()
  const g=p.launch()
  g.flow(1,2,3,4);g.pos=at(6)
  p.go(6);p.pick(g)
  assert.deepEqual(p.earned,phases.slice(0,2))
}
for(const bad of ['logout','dead','far','time','dimension','unloaded','break','redirect','creative']){
  const {p,level,at,block}=setup()
  p.start()
  if(bad==='logout')p.leave()
  if(bad==='far')p.go(16)
  if(bad==='dead')p.dead=true
  if(bad==='time')p.tick(4801)
  if(bad==='dimension')level.dimension='minecraft:the_nether'
  if(bad==='unloaded')level.unloaded=at(2).key()
  if(bad==='break')block(at(0),'stone')
  if(bad==='redirect')block(at(3),'water',0)
  if(bad==='creative')p.creative=true
  p.tick(20);p.go(0);p.dead=false;p.creative=false;level.dimension='minecraft:overworld'
  level.unloaded=null;block(at(0),'cobblestone');block(at(3),'water',2)
  p.launch().flow(1,2,3,4,5,6)
  assert.deepEqual(p.earned,['channel'],bad)
  assert(p.start())
}
const tips=Object.keys(lang.zh_cn).filter(s=>s.startsWith('everlit.seedrun.'))
assert.deepEqual([...notices].sort(),tips.sort())
console.log('Seed channel: 4 directions, real callbacks, simulated flow, owner and entity continuity, retries and guarded sowing OK')

// 验证一次性测试的前进开关。船、普通木棍与持有同名其他物品都不得影响输入。
{
  const handlers=[]
  vm.runInNewContext(fs.readFileSync('tools/ci/everlit_ci_screens.js','utf8'),{
    Java:{loadClass:()=>({})},global:{},ForgeEvents:{onEvent:(name,f)=>{
      if (name.endsWith('.MovementInputUpdateEvent')) handlers.push(f)
    }}
  })
  const key='everlit_ci_walk_into_water'
  for (const [id,name,riding,on] of [['stick',key,false,true],['stick',key,true,false],
    ['stick','木棍',false,false],['air',key,false,false],['stick',key+'_stop',false,false]]) {
    const actor={getVehicle:()=>riding?{type:'minecraft:minecart'}:null,
      getMainHandItem:()=>({id:'minecraft:'+id,getHoverName:()=>({getString:()=>name})})}
    const input={up:false,forwardImpulse:0}
    for(const fn of handlers) fn({getEntity:()=>actor,getInput:()=>input})
    assert.deepEqual(input,{up:on,forwardImpulse:on?1:0})
  }
}
