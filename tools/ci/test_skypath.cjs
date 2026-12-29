// 直接装入正式脚本，事件、地图和玩家用替身。真实方块碰撞和进度注册另在隔离服验。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const script = fs.readFileSync('pack/kubejs/server_scripts/everlit_skypath.js', 'utf8')
const languages = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json', 'utf8'))
const seen = new Set(), data = new Map()
const twilight = 'twilightforest:twilight_forest', sky = 'aether:the_aether'
let hooks
class Pos { constructor(x,y,z) { Object.assign(this,{x,y,z}) } }
const server = {
  persistentData: {
    getString: k => data.get(k) || '',
    putString(k,v) { assert.ok(Buffer.byteLength(v) < 256); data.set(k,v) }
  },
  getAdvancements: () => ({getAdvancement: loc => loc.key})
}
function reload() {
  hooks = {}
  const context = {
    global: {everlitAccountId:p => p.uuid},
    Java: {loadClass(name) {
      if (name === 'net.minecraft.core.BlockPos') return Pos
      assert.equal(name,'net.minecraft.resources.ResourceLocation')
      return class { constructor(ns,key) {
        assert.equal(ns,'everlit')
        assert.match(key,/^skypath\/(bank|ridge|pave|return)$/)
        this.key = key.slice(8)
      } }
    }},
    Text: {translate(key,...args) {
      for (const lang of ['zh_cn','en_us']) {
        const text = languages[lang][key]
        assert.ok(text,key)
        assert.equal((text.match(/%s/g)||[]).length,args.length,key)
      }
      seen.add(key)
      return [key.split('.').pop(),...args]
    }},
    BlockEvents: {rightClicked:f => {hooks.click=f}},
    PlayerEvents: {tick:f => {hooks.tick=f}, loggedOut:f => {hooks.out=f}},
    EntityEvents: {death:(id,f) => {assert.equal(id,'minecraft:player'); hooks.dead=f}}
  }
  vm.runInNewContext(script,context)
}
function world(dimension,dx,dz) {
  const blocks = new Map(), origin=[-25,74,-32], missing = new Set()
  const at = (i,j=0,side=0) => new Pos(origin[0]+i*dx+side*dz,origin[1]+j,origin[2]+i*dz-side*dx)
  const key = p => [p.x,p.y,p.z].join()
  function set(i,j,id,side=0) { blocks.set(key(at(i,j,side)),id) }
  for (let i=-1;i<5;i++) set(i,0,'stone')
  function block(p) {
    assert.ok(!missing.has(p.x+','+p.z),'read unloaded column')
    const name = blocks.get(key(p)) || 'air'
    level.reads++
    return {
      ...p,id:'minecraft:'+name,hasTag:k => k==='minecraft:fire' && name==='fire',
      isAir:()=>name==='air',getFluidState:()=>({isEmpty:()=>!['water','lava','wet'].includes(name)}),
      isCollisionShapeFullBlock:()=>!['air','fence','bottom_slab','open_trapdoor'].includes(name)
    }
  }
  const level = {dimension,at,set,missing,reads:0,client:false,isClientSide:()=>level.client,
    getMinBuildHeight:()=>-64,getMaxBuildHeight:()=>320,
    isLoaded:p=>!missing.has(p.x+','+p.z),
    getBlockState:block,getBlock:(x,y,z)=>block({x,y,z}),
    loaded(i,on) {const p=at(i);missing[on?'delete':'add'](p.x+','+p.z)}
  }
  return level
}
function player(uuid,dx=1,dz=0) {
  const forest=world(twilight,dx,dz), island=world(sky,dx,dz)
  const p = {
    uuid,server,forest,island,level:forest,done:[],shift:true,stage:true,messages:[],
    tell:v=>p.messages.push(v),isShiftKeyDown:()=>p.shift,isCreative:()=>!!p.creative,
    isSpectator:()=>!!p.spectating,isAlive:()=>!p.dead,stages:{has:k=>p.stage && k==='everlit_lit_ch2'},
    onGround:()=>!p.airborne,isPassenger:()=>!!p.riding,isFallFlying:()=>!!p.gliding,
    getAbilities:()=>({flying:!!p.flying}),getOffhandItem:()=>({id:'minecraft:'+(p.off||'air')}),
    getAdvancements:()=>({getOrStartProgress:key=>({isDone:()=>p.done.includes(key)}),
      award(key,criterion) {assert.equal(criterion,'record');assert.ok(!p.done.includes(key));p.done.push(key);return true}}),
    move(i,j=0,side=0) {
      const a=p.level.at(i,j,side);p.x=a.x+.5;p.y=a.y+1;p.z=a.z+.5
    },
    tick(...steps) {for(const i of steps){if(typeof i==='number')p.move(i);hooks.tick({player:p})}},
    msg:()=>p.messages.at(-1)?.[0],
    click(item='compass',index=0,opts={}) {
      const pos=p.level.at(index)
      const e={hand:'MAIN_HAND',facing:'up',block:p.level.getBlock(pos.x,pos.y,pos.z),player:p,
        item:{id:'minecraft:'+item},cancel:()=>{e.cancelled=true},...opts}
      const len=p.messages.length
      hooks.click(e)
      assert.equal(p.messages.length-len,e.cancelled?1:0)
      return e.cancelled?p.msg():null
    }
  }
  p.move(-1)
  return p
}
function mark(p) {
  p.level=p.forest;p.move(-1);assert.equal(p.click(),'bank')
  p.level=p.island;assert.equal(p.click(),'where');assert.deepEqual(p.done,['bank','ridge'])
}
function arm(p) {
  p.move(-1);assert.equal(p.click('paper'),'walk');assert.deepEqual(p.done,['bank','ridge','pave'])
}
const trip=[0,1,2,3,4,3,2,1,0]
reload()
const a=player('first'),b=player('other')
for(const flag of ['stage','shift','creative','spectating','dead']) {
  const old=a[flag];a[flag]=!old;assert.equal(a.click(),null);a[flag]=old
}
a.level.client=true;assert.equal(a.click(),null);a.level.client=false
assert.equal(a.click('paper'),null)
for(const facing of ['east','down'])assert.equal(a.click('compass',0,{facing}),null)
assert.equal(a.click('compass',0,{hand:'OFF_HAND'}),null)
for(const name of ['bell','barrel','lodestone'])assert.equal(a.click('compass',0,{block:{id:'minecraft:'+name}}),null)
a.level.dimension='minecraft:overworld';assert.equal(a.click(),null);a.level.dimension=twilight
a.level=a.island;assert.equal(a.click(),'first')
a.level=a.forest;a.move(0);assert.equal(a.click(),'stand')
a.move(-1,0,1);assert.equal(a.click(),'stand')
a.move(-1);a.level.set(0,-1,'stone',1);a.level.set(0,1,'leaves',-1)
assert.equal(a.click(),'edge')
a.level.set(0,1,'air',-1)
a.level.set(0,1,'water',-1);assert.equal(a.click(),'edge')
a.level.set(0,1,'air',-1)
assert.equal(data.size,0)
mark(a)
assert.equal(a.click('compass',2),'where')
assert.deepEqual(a.messages.at(-1),['where','-25','74','-32','-21','74','-32'])
a.move(2);assert.equal(a.click('paper'),'start')
a.move(-1)
for(const id of ['air','fence','bottom_slab','open_trapdoor','magma_block','fire','wet','powder_snow']) {
  a.level.set(2,0,id);assert.equal(a.click('paper'),'floor')
  assert.deepEqual(a.messages.at(-1),['floor','-23','74','-32'])
}
a.level.set(2,0,'stone')
for(const j of [1,2]){
  a.level.set(4,j,'water');assert.equal(a.click('paper'),'head');a.level.set(4,j,'air')
}
a.level.loaded(3,false);assert.equal(a.click('paper'),'unknown');a.level.loaded(3,true)
arm(a);a.tick(0,1,2,4);assert.equal(a.msg(),'retry')
a.tick(...trip);assert.equal(a.done.length,3)
arm(a);a.tick(0,1,2,3);a.level.set(0,2,'glass');a.tick(4);assert.equal(a.msg(),'head')
a.level.set(0,2,'air');arm(a);a.tick(0,1,2,3,4);assert.equal(a.msg(),'turn')
a.level.set(4,0,'air');a.tick(3,2,1,0);assert.equal(a.msg(),'floor');assert.equal(a.done.length,3)
a.level.set(4,0,'stone')
for(const flag of ['airborne','riding','gliding','flying','creative','spectating','dead','stage']) {
  arm(a);a.tick(0,1);const old=a[flag];a[flag]=!old;a.tick(2);a[flag]=old
  assert.equal(a.msg(),'retry');a.tick(3,4,3,2,1,0);assert.equal(a.done.length,3)
}
for(const stop of [()=>hooks.out({player:a}),()=>hooks.dead({entity:a}),reload,
  ()=>{a.level=a.forest;a.tick(3);a.level=a.island},
  ()=>{a.move(3,0,1);a.tick(null)},()=>{a.move(3,1);a.tick(null)}]){
  arm(a);a.tick(0,1,2,3,4);stop();a.tick(3,2,1,0)
  assert.equal(a.done.length,3)
}
arm(a);a.tick(0,1,2,3,4);a.team='changed'
b.level=b.island;b.tick(...trip);assert.equal(b.click('paper'),null);assert.deepEqual(b.done,[])
a.tick(3,2,1,0)
assert.equal(a.msg(),'home');assert.deepEqual(a.done,['bank','ridge','pave','return'])
reload();assert.equal(a.click(),null);assert.equal(a.click('paper'),null)
const before=a.level.reads
for(let i=0;i<100;i++)a.tick(...trip)
assert.equal(a.level.reads,before)
for(const [dx,dz] of [[1,0],[0,-1],[-1,0],[0,1]]) {
  const p=player(dx+','+dz,dx,dz)
  mark(p);arm(p);p.tick(0,1)
  p.off='paper';assert.equal(p.click('compass',2),'where')
  p.tick(2,3,4,3,2,1,0);assert.equal(p.done.length,3)
  p.off='air';p.level.set(5,0,'stone');p.level.set(6,0,'stone')
  assert.equal(p.click('paper',0),'where')
  p.move(1);assert.equal(p.click('paper',2),'walk')
  p.tick(...trip.map(x=>x+2));assert.equal(p.msg(),'home')
  assert.deepEqual(p.done,['bank','ridge','pave','return'])
}
assert.deepEqual([...seen].sort(),Object.keys(languages.zh_cn).filter(k=>k.startsWith('everlit.skypath.')).sort())
console.log('skypath: four headings, both cliff sides, repair, invalid traversal, rebind, logout and per-player proof OK')
