// 直接执行发车脚本。轨道、矿车和玩家在这里用替身，游戏里的加速、刹车和信号另在隔离服测。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const source = fs.readFileSync('pack/kubejs/server_scripts/everlit_pitshift.js','utf8')
const lang = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json','utf8'))
const messages = new Set()
const ns = name => 'minecraft:' + name
const cart1 = '10000000-0000-4123-8123-111111111111', cart2 = '20000000-0000-4123-8123-111111111111'
class Pos { constructor(x,y,z) { Object.assign(this,{x,y,z}) } }
function boot() {
  const h = {}
  vm.runInNewContext(source,{
    global:{everlitAccountId:p=>p.uuid},
    Java:{loadClass(k) {
      if (k === 'net.minecraft.core.BlockPos') return Pos
      if (k === 'java.util.UUID') return {fromString(s){assert.ok([cart1,cart2].includes(s));return s}}
      assert.equal(k,'net.minecraft.resources.ResourceLocation')
      return class { constructor(mod,key) {
        assert.equal(mod,'everlit')
        assert.match(key,/^pitshift\/(stops|tare|load|return)$/)
        this.key = key.split('/')[1]
      } }
    }},
    BlockEvents:{rightClicked:(id,f)=>{assert.equal(id,ns('detector_rail'));h.click=f}},
    ItemEvents:{entityInteracted:f=>{h.use=f}},
    PlayerEvents:{tick:f=>{h.tick=f},loggedOut:f=>{h.quit=f}},
    EntityEvents:{death:(k,f)=>{assert.equal(k,ns('player'));h.death=f}},
    Text:{translate(key,...args) {
      for (const locale of ['en_us','zh_cn']) {
        const text = lang[locale][key]
        assert.ok(text,key)
        assert.equal((text.match(/%s/g)||[]).length,args.length,key)
      }
      messages.add(key)
      return key.split('.').pop()
    }}
  })
  return h
}

function yard(dx=1,dz=0,end=6) {
  const data = new Map(), rails = new Map(), unloaded = new Set(), carts = new Map()
  const state = w => JSON.parse(data.get('everlit_pitshift_1_'+w.uuid)||'{}')
  const pos = (i,y=0,z=0) => new Pos(-31+i*dx+z*dz,73+y,-20+i*dz-z*dx)
  const key = p => [p.x,p.y,p.z].join()
  const server = {
    persistentData:{getString:k=>data.get(k)||'',putString(k,v){assert.ok(Buffer.byteLength(v)<192);data.set(k,v)}},
    getAdvancements:()=>({getAdvancement:loc=>loc.key})
  }
  const level = {
    dimension:ns('overworld'),isClientSide:()=>false,reads:0,lookups:0,
    isLoaded:b=>!unloaded.has(key(b)),
    getBlock(x,y,z){
      this.reads++
      const k = key({x,y,z})
      assert.ok(!unloaded.has(k),'read unloaded chunk')
      return rails.get(k)||{id:'minecraft:air'}
    },
    getEntity(id){this.lookups++;return carts.get(id)}
  }
  function set(i,name,shape=dx?'east_west':'north_south') {
    const at=pos(i), properties=new Map([['shape',shape],['powered','false']])
    rails.set(key(at),{...at,properties,id:ns(name)})
  }
  for(let i=-2;i<=end+2;i++)set(i,i===0||i===end?'detector_rail':i%2?'rail':'powered_rail')
  function actor(uuid) {
    const grants = []
    return {uuid,level,server,...pos(1),grants,notices:[],paper:false,
      getOffhandItem(){return {id:ns(this.paper?'paper':'air')}},
      stages:{has:v=>v==='everlit_lit_ch3'},isAlive:()=>true,isCreative:()=>false,isSpectator:()=>false,
      isShiftKeyDown:()=>true,tell(m){this.notices.push(m)},
      getAdvancements(){return {
        getOrStartProgress:k=>({isDone:()=>grants.includes(k)}),
        award(k,c){assert.equal(c,'record');assert.ok(!grants.includes(k));grants.push(k);return true}
      }}
    }
  }
  function car(uuid) {
    const c = {uuid,type:ns('chest_minecart'),items:{},level,onTrack:true,alive:true,
      isOnRails:()=>c.onTrack,isAlive:()=>c.alive,getLootTable:()=>null,getContainerSize:()=>27,
      getItemStacks:()=>({get:i=>{
        assert.ok(i>=0 && i<27)
        const slot=c.items[i]
        return slot?{isEmpty:()=>false,id:ns(slot[0]),getCount:()=>slot[1]}:{isEmpty:()=>true}
      }})}
    carts.set(uuid,c)
    return c
  }
  const p=actor('a'),q=actor('b'),c=car(cart1),other=car(cart2)
  let h=boot()
  const move=(i,signal=true,vehicle=c)=>{
    Object.assign(vehicle,pos(i))
    for(const j of [0,end])rails.get(key(pos(j)))?.properties.set('powered',String(signal&&i===j))
  }
  function fire(kind,w,over) {
    let cancelled=false
    h[kind]({player:w,level,hand:'MAIN_HAND',item:{id:ns('clock')},cancel(){cancelled=true},...over})
    return cancelled
  }
  const click=(i,w=p,over={})=>fire('click',w,{block:pos(i),...over})
  const use=(w=p,vehicle=c,over={})=>fire('use',w,{target:vehicle,...over})
  const stops=(w=p)=>{assert.ok(click(0,w)&&click(end,w));assert.equal(state(w).step,'stops')}
  const tick=(w=p)=>h.tick({player:w})
  const leg=(a,b,w=p)=>{
    for(let i=a;;i+=Math.sign(b-a)){move(i);tick(w);tick(w);if(i===b)break}
  }
  move(end)
  return {p,q,c,other,level,click,use,stops,move,tick,leg,set,state,carts,pos,unloaded,
    unhook:k=>h[k]({entity:p,player:p}),reload(){h=boot()},hide:i=>unloaded.add(key(pos(i)))}
}

for (const [dx,dz] of [[0,1],[0,-1],[-1,0],[1,0]]) for(const n of [6,16]) {
  const y=yard(dx,dz,n),{p,c,other}=y
  for(let j=0;j<20;j++)y.tick()
  assert.equal(y.level.reads+y.level.lookups,0)
  assert.equal(y.use(),false)
  y.stops()
  y.move(n+2);y.use();y.use();assert.equal(p.notices.at(-1),'running')
  y.leg(n+2,0)
  assert.deepEqual(p.grants,['stops','tare'])
  assert.equal(y.state(p).cart,cart1)
  y.reload()
  y.move(-2,true,other);y.use(p,other);assert.equal(p.notices.at(-1),'same')
  y.move(-2);y.use();assert.equal(p.notices.at(-1),'lights')
  c.items={0:['torch',5],26:['lantern',2]};y.use()
  y.leg(-2,n)
  assert.equal(y.state(p).step,'load')
  assert.deepEqual(c.items,{0:['torch',5],26:['lantern',2]})
  y.use();assert.equal(p.notices.at(-1),'empty')
  c.items={};y.move(n+1);y.use();y.leg(n+1,0)
  assert.deepEqual(y.state(p),{step:'return'})
  assert.ok(!y.click(n)&&!y.use(), 'completed runs leave station and cart interactions alone')
  p.paper=true;assert.ok(!y.click(0)&&!y.use())
  assert.deepEqual(p.grants,['stops','tare','load','return'])
  const reads=y.level.reads+y.level.lookups
  y.tick();assert.equal(y.level.reads+y.level.lookups,reads)
}
for(const n of [5,17]){
  const y=yard(0,1,n)
  y.click(0);y.click(n)
  assert.equal(y.p.notices.at(-1),'length');assert.equal(y.state(y.p).step,'depot')
}
for(const override of [{isAlive:()=>false},{isCreative:()=>true},{isSpectator:()=>true},
                        {isShiftKeyDown:()=>false},{stages:{has:()=>false}}]) {
  const y=yard()
  Object.assign(y.p,override)
  assert.ok(!y.click(0))
  assert.deepEqual(y.state(y.p),{})
}
{
  const y=yard(),{p,q,c}=y
  assert.ok(!y.click(0,p,{hand:'OFF_HAND'})&&!y.click(0,p,{item:{id:ns('paper')}}))
  y.level.dimension='minecraft:the_nether';assert.ok(!y.click(0))
  y.level.dimension='minecraft:overworld';y.click(0)
  y.click(6,p,{block:y.pos(6,1)});y.click(6,p,{block:y.pos(6,0,1)})
  assert.equal(y.state(p).step,'depot')
  for(const [id,shape] of [['rail','ascending_west'],['powered_rail','north_south'],['rail','south_east'],
                          ['air'],['detector_rail'],['activator_rail']]){
    y.set(3,id,shape);y.click(6);assert.equal(p.notices.at(-1),'track')
  }
  y.set(3,'rail');y.hide(2);y.click(6);assert.equal(y.state(p).step,'depot')
  y.unloaded.clear();y.click(6);y.click(0)
  assert.deepEqual(p.notices.slice(-2),['where','stops'])
  assert.ok(!y.use(p,c,{hand:'OFF_HAND'})&&!y.use(p,c,{item:{id:ns('stick')}}))
  assert.ok(!y.use(p,{type:ns('minecart')}))
  y.move(0);y.use();assert.equal(p.notices.at(-1),'stops')
  y.move(6);c.getLootTable=()=>({});y.use();assert.equal(p.notices.at(-1),'empty')
  c.getLootTable=()=>null;c.items={26:['iron_ingot',1]};y.use();assert.equal(p.notices.at(-1),'empty')
  c.items={};y.stops(q);y.use();y.use(q);assert.equal(q.notices.at(-1),'busy')
  y.leg(6,0);assert.equal(y.state(q).step,'stops')
  p.paper=true;y.click(0);p.paper=false;y.click(6)
  assert.equal(y.state(p).step,'stops');assert.deepEqual(p.grants,['stops','tare'])
  y.carts.delete(cart1);y.move(6,true,y.other);y.use(p,y.other)
  for(let i=6;i>=0;i--){y.move(i,true,y.other);y.tick()}
  assert.equal(y.state(p).cart,cart2);assert.equal(y.state(q).cart,undefined)
  assert.deepEqual(p.grants,['stops','tare'])
}
for(const interrupt of [
  y=>y.move(3),y=>y.move(6),y=>{y.c.onTrack=false},y=>{y.c.alive=false},y=>{y.c.z++},y=>{y.c.y++},
  y=>{y.c.items[26]=['torch',1]},y=>y.unhook('death'),y=>y.unhook('quit'),y=>y.reload(),
  y=>{y.level.dimension=ns('the_end')},y=>{y.p.x+=64},y=>{y.p.stages.has=()=>false},
  y=>{y.carts.delete(cart1);y.move(5,true,y.other)},y=>y.hide(5),y=>y.set(6,'rail'),
  y=>{for(let i=0;i<=2400;i++)y.tick()}
]){
  const y=yard()
  y.stops();y.use();y.leg(6,5);interrupt(y);y.tick();y.leg(4,0)
  assert.deepEqual(y.p.grants,['stops'],String(interrupt))
}
{
  const y=yard()
  y.stops();y.move(6,false);y.use();y.tick();y.leg(5,0)
  assert.equal(y.p.notices.at(-1),'retry')
  y.move(6);y.use();y.leg(6,1);y.move(0,false);y.tick()
  assert.deepEqual(y.p.grants,['stops'])
  y.move(0,true);y.tick();assert.equal(y.state(y.p).step,'tare')
  for (const wrong of [{0:['iron_ingot',1]}, {0:['soul_torch',1]}, {0:['lantern',1],26:['stick',1]}]){
    y.c.items=wrong;y.use();assert.equal(y.p.notices.at(-1),'lights')
  }
  for (const swapped of [{}, {0:['torch',4]}, {26:['lantern',5]}]){
    y.move(0);y.c.items={0:['torch',5]};y.use();y.leg(0,2)
    y.c.items=swapped;y.tick();y.c.items={0:['torch',5]};y.leg(3,6)
    assert.equal(y.state(y.p).step,'tare')
  }
  y.move(0);y.c.items={26:['lantern',1]};y.use();y.leg(0,6)
  assert.equal(y.state(y.p).step,'load')
  y.c.items={};y.use();y.leg(6,4);y.unhook('quit');y.leg(3,0)
  assert.equal(y.state(y.p).step,'load')
  y.move(6);y.use();y.leg(6,0);assert.equal(y.state(y.p).step,'return')
}
for(const l of ['en_us','zh_cn']){
  const keys=Object.keys(lang[l]).filter(k=>k.startsWith('everlit.pitshift.')).sort()
  assert.deepEqual([...messages].sort(),keys)
}
console.log('井底第一班四向往返、车号、灯具、探测、断线恢复、互斥、换车和双语反馈通过')
