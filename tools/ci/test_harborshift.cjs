// 两条真实源表，事件、灯塔、玩家和木桶在此用替身。专服另测普通木桶的读数。
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict')
const read = name => fs.readFileSync(name,'utf8')
const dir = 'pack/kubejs/server_scripts/'
const code = read(dir+'everlit_harborshift.js'), gen = read(dir+'everlit_generated_freight.js')
const lang = JSON.parse(read('design/sheets/lang_extra.json'))
const catalog = JSON.parse(read('design/sheets/quests.json'))
const routes = catalog.freight.filter(r=>r.key.startsWith('ch6_'))
assert.equal(routes.length,2)
const signs = new Set()
class Pos {constructor(x,y,z){Object.assign(this,{x,y,z})}}
class Key {constructor(ns,key){assert.equal(ns,'everlit');assert.match(key,/^harborshift\/(book|first|next|finish)$/);this.key=key.split('/')[1]}}
function item(id='minecraft:air',count=0,nbt=null){return {id,nbt,getCount:()=>count,isEmpty:()=>!count}}
function setup(route) {
  const a = {route,now:5000,light:true,loaded:true,locked:false,loot:false,reads:0,
    events:{},log:[],dim:route.dim,slots:[],stage:true,x:2,paid:{A:[],B:[]},store:{}}
  const data={getString:key=>a.store[key]||'',putString:(key,s)=>{a.store[key]=s},remove:k=>delete a.store[k]}
  const server={persistentData:data,getAdvancements:()=>({getAdvancement:k=>k})}
  function barrel(){
    return {equals(o){return this===o},getLootTable:()=>a.loot?'pending':null,canOpen:()=>!a.locked,
      getContainerSize:()=>27,getItem(i){a.reads++;assert.ok(!a.loot&&!a.locked&&a.loaded);return a.slots[i]||item()}}
  }
  a.barrel=barrel()
  a.swap=()=>{a.barrel=barrel()}
  const level={get dimension(){return a.dim},isClientSide:()=>false,isLoaded:()=>a.loaded,
    getBlockEntity(pos){assert.ok(a.loaded);assert.equal(pos.x,a.x);return a.barrel}}
  function operator(uuid){
    return {uuid,server,level,isAlive:()=>true,isCreative:()=>false,isSpectator:()=>false,isShiftKeyDown:()=>true,
      getOffhandItem:()=>a.off,stages:{has:s=>{assert.equal(s,'everlit_lit_ch5');return a.stage}},
      tell:key=>a.log.push(key),getAdvancements:()=>({
        getOrStartProgress:k=>({isDone:()=>a.paid[uuid].includes(k.key)}),
        award(k,c){assert.equal(c,'record');assert.equal(k.key,['book','first','next','finish'][a.paid[uuid].length]);a.paid[uuid].push(k.key);return true}
      })}
  }
  a.p=operator('A');a.friend=operator('B')
  a.boot=()=>{
    const global={everlitAccountId:p=>p.uuid,everlitBeacon:{now:()=>a.now,covers:(s,d,x,z)=>{assert.equal(d,'minecraft:overworld');return a.light}}}
    vm.runInNewContext(gen+'\n'+code,{
      global,Java:{loadClass:n=>{assert.ok(['net.minecraft.core.BlockPos','net.minecraft.resources.ResourceLocation'].includes(n));return n.endsWith('Pos')?Pos:Key}},
      Text:{translate(k,...args){for(const locale of ['en_us','zh_cn']){
        const text=lang[locale][k];assert.ok(text,k);assert.equal((text.match(/%s/g)||[]).length,args.length,k)
      }signs.add(k);return k.split('.').pop()}},
      BlockEvents:{rightClicked:(name,f)=>{assert.equal(name,'minecraft:barrel');a.events.click=f}},
      ServerEvents:{tick:f=>{a.events.tick=f}},
      PlayerEvents:{loggedOut:f=>{a.events.quit=f}},EntityEvents:{death:(name,f)=>{assert.equal(name,'minecraft:player');a.events.death=f}}
    })
  }
  a.boot()
  a.stock=(n)=>{a.slots=[item(route.item,n)]}
  a.cargo=()=>item(route.item,route.count)
  a.hit=(off=a.cargo(),who=a.p,opts={})=>{
    a.off=off;let cancel=false
    a.events.click({player:who,server,hand:'MAIN_HAND',item:{id:'minecraft:paper'},block:{x:a.x,y:1,z:2},
      cancel:()=>{cancel=true},...opts})
    return cancel?a.log.at(-1):null
  }
  a.origin=()=>{a.dim=route.dim}
  a.home=()=>{a.dim='minecraft:overworld'}
  a.arrive=(who=a.p)=>{a.home();assert.equal(a.hit(a.cargo(),who),'unload')}
  a.book=(who=a.p)=>{a.origin();assert.equal(a.hit(a.cargo(),who),'book')}
  a.seal=(expected,who=a.p)=>assert.equal(a.hit(item(),who),expected)
  return a
}
for(const route of routes){
  assert.equal(route.count,16)
  const a=setup(route)
  for(const tool of ['feather','compass','clock','stick'])assert.equal(a.hit(a.cargo(),a.p,{item:{id:'minecraft:'+tool}}),null)
  assert.equal(a.hit(a.cargo(),a.p,{hand:'OFF_HAND'}),null)
  for(const name of ['isCreative','isSpectator','isAlive','isShiftKeyDown']){
    const prev=a.p[name];a.p[name]=()=>!prev();assert.equal(a.hit(),null);a.p[name]=prev
  }
  a.stage=false;assert.equal(a.hit(),null);a.stage=true
  a.hit(item(route.item,15));a.hit(item(route.item,16,{}));a.hit(item(route.item,17))
  assert.equal(Object.keys(a.store).length,0)
  a.book();a.now+=400;assert.equal(a.hit(),'aboard')
  a.home();a.hit(a.cargo(),a.friend);assert.deepEqual(a.paid.B,[])
  for(const k of ['light','loaded','locked','loot']){
    const saved=a[k];a[k]=!saved;a.hit();a[k]=saved
  }
  assert.equal(a.reads,0)
  a.stock(5);a.arrive();a.seal('short')
  a.stock(20);a.seal('short')
  a.slots.push(item(route.item,1,{name:'renamed'}));a.seal('short')
  a.slots.push(item(route.item,1));a.seal('first')
  a.seal('depart');assert.deepEqual(a.paid.A,['book','first'])
  a.now+=100;a.book();a.boot()
  a.home();a.x++;assert.equal(a.hit(),'desk');a.x--
  a.stock(5);assert.equal(a.hit(),'stock')
  a.stock(21);a.arrive();a.stock(37);a.seal('next')
  a.book();a.arrive();a.stock(53);a.seal('finish')
  assert.deepEqual(a.paid.A,['book','first','next','finish'])
  assert.equal(a.slots[0].getCount(),53)
  a.hit();a.origin();a.hit()
  assert.deepEqual(a.paid.A,['book','first','next','finish'])
}
{
  const a=setup(routes[0])
  a.book();a.dim=routes[1].dim
  assert.equal(a.hit(item(routes[1].item,16)),'line')
  a.arrive()
  a.events.quit({player:a.p});a.stock(16);a.seal('cargo')
  a.stock(0);a.arrive();a.swap();a.stock(16);a.seal('again')
  a.stock(0);a.arrive();a.now+=2400;a.stock(16);a.seal('again')
  a.stock(0);a.arrive();a.events.death({entity:a.p});a.stock(16);a.seal('cargo')
  a.stock(0);a.arrive();a.boot();a.stock(16);a.seal('cargo')
  assert.deepEqual(a.paid.A,['book'])
}
{
  const a=setup(routes[0])
  a.book();a.book(a.friend);a.arrive()
  assert.equal(a.hit(a.cargo(),a.friend),'busy')
  a.stock(16);a.seal('first');a.arrive(a.friend);a.seal('short',a.friend)
  assert.deepEqual(a.paid.B,['book'])
  a.stock(32);a.seal('first',a.friend)
  assert.deepEqual(a.paid.A,a.paid.B)
}
{
  const a=setup(routes[1])
  a.book();a.now+=23900;assert.equal(a.hit(),'aboard')
  a.arrive();a.stock(16);a.now+=100;a.seal('expired')
  a.book();a.arrive();a.stock(32);a.seal('first')
  a.book();a.arrive();a.now+=24000;a.seal('expired')
  a.book();a.arrive();a.stock(48);a.seal('first')
  a.book();a.arrive();a.stock(64);a.seal('next')
  a.book();a.arrive();a.slots.push(item(a.route.item,16));a.seal('finish')
  assert.deepEqual(a.paid.A,['book','first','next','finish'])
}
{
  const a=setup(routes[0])
  a.book();a.arrive();a.stock(16);a.seal('first')
  a.origin();a.x++;assert.equal(a.hit(),'source')
  a.x--;a.book();a.arrive();a.stock(32)
  a.now+=2400
  a.events.tick({server:{getTickCount:()=>100}})
  a.seal('cargo')
  assert.deepEqual(a.paid.A,['book','first'])
  a.stock(16);a.arrive();a.stock(32);a.seal('next')
  a.book();a.arrive();a.stock(48);a.light=false;a.seal('light')
  a.light=true;a.seal('finish')
}
assert.equal(signs.size,18)
console.log('harbor shift: both routes, receipts, missed deliveries, restored stock, ownership, teams, clock edges and '+signs.size+' prompts')
