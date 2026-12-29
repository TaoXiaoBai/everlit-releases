// Real startup and server scripts with deterministic block, player and event doubles.
// Run from repository root with node tools/ci/test_wayhome.cjs. No game account or server.
const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const source = path => fs.readFileSync('pack/kubejs/' + path + '.js', 'utf8')
const lang = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json','utf8'))
const over = 'minecraft:overworld', nether = 'minecraft:the_nether'
const resource = location => ({location: () => location})
const say = new Set()
let tick = 50, reads = 0, events, box
const memory = new Map()
const server = {
  getTickCount: () => tick,
  getAdvancements: () => ({getAdvancement: ({ns,key}) => {
    assert.equal(ns, 'everlit')
    assert.match(key, /^wayhome\/(gate|posts|trace|home)$/)
    return key.split('/')[1]
  }}),
  persistentData: {getString: k => memory.get(k) || '', putString: (k,s) => {
    assert.ok(Buffer.byteLength(s) < 512)
    memory.set(k,s)
  }}
}
class Pos {
  constructor(x,y,z) { Object.assign(this,{x,y,z}) }
  getX() {return this.x} getY() {return this.y} getZ() {return this.z}
}
function reload() {
  events = {}
  const on = key => fn => {events[key] = fn}
  box = vm.createContext({
    global: {everlitAccountId:p => p.uuid}, console:{error:e=>assert.fail(e)},
    ForgeEvents: {onEvent: (name,f) => on(name.split('.').pop())(f)},
    EntityEvents: {death: (id,f) => {assert.equal(id,'minecraft:player'); events.death=f}},
    PlayerEvents: {tick:on('tick'),loggedOut:on('logout')},
    BlockEvents: {rightClicked:on('click')},
    Java:{loadClass(name) {
      if (name.endsWith('.BlockPos')) return Pos
      assert.equal(name,'net.minecraft.resources.ResourceLocation')
      return class {constructor(ns,key) {Object.assign(this,{ns,key})}}
    }},
    Text:{translate(k,...args) {
      say.add(k)
      for (const locale of ['zh_cn','en_us']) {
        assert.ok(lang[locale][k], locale+' '+k)
        assert.equal((lang[locale][k].match(/%s/g)||[]).length,args.length,k)
      }
      return [k.split('.').pop(),...args]
    }}
  })
  for (const file of ['startup_scripts/everlit_forge_hooks','server_scripts/everlit_wayhome']) {
    vm.runInContext(source(file),box)
  }
}
function world(dimension) {
  const blocks = new Map()
  return {
    dimension, blocks, isClientSide:()=>false,
    isLoaded(b) {return this.unloaded !== b.x},
    set(x,y,z,id,props={}) {
      const b = {x,y,z,id:'minecraft:'+id,getProperties:()=>new Map(Object.entries(props))}
      blocks.set([x,y,z].join(),b)
      return b
    },
    getBlock(x,y,z) {
      assert.ok(this.isLoaded({x}), 'must not read unloaded chunks')
      reads++
      return blocks.get([x,y,z].join()) || {x,y,z,id:'minecraft:air'}
    },
    portal(x,y,z,axis='x',width=2,height=3) {
      const dx=+(axis==='x'),dz=1-dx
      for (let i=-1;i<=width;i++) for (let j=-1;j<=height;j++)
        this.set(x+i*dx,y+j,z+i*dz, i<0||i>=width||j<0||j>=height?'obsidian':'nether_portal',{axis})
      return this.getBlock(x-dx,y,z-dz)
    }
  }
}
const O=world(over), N=world(nether)
const frame=O.portal(-4,60,8,'z',4), other=O.portal(10,60,11)
N.portal(0,70,0)
N.portal(30,70,0)
const stone=N.getBlock(-1,70,0)
function marker(x,z,face='west') {
  const [dx,dz] = {north:[0,-1],south:[0,1],east:[1,0],west:[-1,0]}[face]
  N.set(x,70,z,'basalt')
  N.set(x,71,z,'basalt')
  return N.set(x+dx,71,z+dz,'wall_torch',{facing:face})
}
const a=marker(7,0), b=marker(7,6,'north')
function player(uuid) {
  const p={uuid, server, level:O, book:[], notices:[], cooldown:10, lit:true, party:'same',
    isPlayer:()=>true, isAlive:()=>!p.dead, isSpectator:()=>!!p.spectator, isCreative:()=>!!p.creative,
    isShiftKeyDown:()=>!p.standing, stages:{has:k=>p.lit&&k==='everlit_lit_ch1'},
    getPortalCooldown:()=>p.cooldown,getDimensionChangingDelay:()=>10,
    getBbHeight:()=>1.8,getBbWidth:()=>.6,
    pick:()=>({getType:()=>p.miss?'MISS':'BLOCK',getBlockPos:()=>p.look}),
    getAdvancements:()=>({getOrStartProgress:k=>({isDone:()=>p.book.includes(k)}),
      award(k,c) {assert.equal(c,'record');assert.ok(!p.book.includes(k));p.book.push(k);return true}}),
    tell:t=>p.notices.push(t)}
  return p
}
function move(p,level,x,y,z){Object.assign(p,{level,x,y,z})}
function click(p,block,expected,hand='MAIN_HAND',item='paper') {
  const old=p.notices.length
  p.look=new Pos(block.x,block.y,block.z+(p.wall?1:0))
  let cancelled=false
  events.click({server,player:p,block,hand,item:{id:'minecraft:'+item},cancel(){cancelled=true}})
  assert.equal(cancelled,!!expected)
  assert.equal(p.notices.length,old+Number(!!expected))
  if (expected) assert.equal(p.notices.at(-1)[0],expected)
}
function leave(p,to,cancelled=false) {
  events.EntityTravelToDimensionEvent({getEntity:()=>p,getDimension:()=>resource(to),isCanceled:()=>cancelled,
    setCanceled: v=>cancelled=v})
  return cancelled
}
function arrive(p,from,to) {
  events['PlayerEvent$PlayerChangedDimensionEvent']({getEntity:()=>p,getFrom:()=>resource(from),getTo:()=>resource(to)})
}
const step = p => box.everlitWayRead(p)?.step
function walk(p,x,z) {
  tick+=5
  move(p,N,x,70,z)
  const before=reads
  events.tick({server,player:p})
  assert.equal(reads,before,'walking must not read blocks')
}
function enter(p,arm=true) {
  move(p,O,-4.15,60,11.5)
  if(arm) click(p,frame,'ready')
  assert.equal(leave(p,nether),false)
  move(p,N,1.5,70,.5)
  arrive(p,over,nether)
  assert.equal(step(p),'gate')
}
function back(p,x=1.5,cool=10) {
  move(p,N,x,70,.5);p.cooldown=cool
  leave(p,over)
  move(p,O,-3.5,60,9.5)
  arrive(p,nether,over)
}
reload()
const p=player('walker'), q=player('friend')
p.lit=false
click(p,frame,null)
assert.ok(leave(p,nether),'original gate stays closed')
assert.equal(memory.size,0)
p.lit=true
for(const field of ['dead','spectator','creative','standing']) {p[field]=true;click(p,frame,null);p[field]=false}
click(p,frame,null,'OFF_HAND')
click(p,frame,null,'MAIN_HAND','stick')
click(p,O.set(42,55,0,'obsidian'),'frame')
O.unloaded=-4;click(p,frame,'frame');O.unloaded=null
click(p,frame,'ready')
move(p,O,-3.5,60,8.5)
leave(p,nether,true)
move(p,N,1.5,70,.5);arrive(p,over,nether)
assert.equal(step(p),'ready','cancelled before the hook')
move(p,O,-3.5,60,8.5);leave(p,nether)
tick+=5;move(p,N,1.5,70,.5);arrive(p,over,nether)
assert.equal(step(p),'ready','a cancelled trip cannot become a later receipt')
move(p,O,-3.5,60,8.5);leave(p,nether);move(p,N,80,70,50);arrive(p,over,nether)
assert.equal(step(p),'ready','destination has no portal')
assert.equal(p.notices.at(-1)[0],'miss')
move(p,O,10.5,60,11.5);leave(p,nether);move(p,N,1.5,70,.5);arrive(p,over,nether)
assert.equal(step(p),'ready','wrong departure')
assert.equal(p.notices.at(-1)[0],'wrong')
enter(p,false)
assert.deepEqual(p.book,['gate'])
assert.deepEqual(p.notices.at(-1),['gate','0','70','0'])
click(p,stone,'where')
move(q,N,3,70,.5);click(q,a,'start')
assert.equal(step(q),undefined,'team membership cannot borrow a gate')
click(p,marker(6,0),'near')
click(p,marker(7,0,'east'),'face')
N.set(7,70,0,'polished_basalt');click(p,a,'basalt')
N.set(7,70,0,'basalt')
p.wall=true;click(p,a,'aim');p.wall=false
p.miss=true;click(p,a,'aim');p.miss=false
click(p,a,'first');click(p,a,'near')
click(p,marker(7,5,'north'),'near')
click(p,marker(7,6,'south'),'face')
move(p,N,7.5,70,4.5);click(p,b,'posts')
assert.deepEqual(p.book,['gate','posts'])
click(p,b,'posts')
events.logout({player:p});reload()
p.party='different'
walk(p,30.5,6.5);walk(p,7.5,10.49)
assert.equal(step(p),'posts','sideways or too short')
p.spectator=true;walk(p,7.5,11);p.spectator=false
assert.equal(step(p),'posts')
walk(p,7.5,10.5);assert.equal(step(p),'turn')
click(p,stone,'next')
assert.deepEqual(p.notices.at(-1),['next','7','71','6'])
click(p,a,'find_second')
N.set(7,70,6,'air');click(p,b,'basalt')
N.set(7,70,6,'basalt');click(p,b,'back')
click(p,b,'find_first')
click(p,marker(7,0,'east'),'face')
click(p,a,'trace')
assert.deepEqual(p.book,['gate','posts','trace'])
assert.deepEqual(q.book,[])
back(p,30.5);back(p,1.5,0);back(p,1.5,9)
assert.equal(step(p),'trace','wrong portal, non-portal and stale cooldown')
move(p,N,1.5,70,.5);p.cooldown=10;leave(p,over);events.death({entity:p})
move(p,O,-3.5,60,9.5);arrive(p,nether,over)
assert.equal(step(p),'trace','death')
move(p,N,1.5,70,.5);leave(p,over);events.logout({player:p});arrive(p,nether,over)
assert.equal(step(p),'trace','disconnect in flight')
back(p,.5);back(p)
assert.deepEqual(p.book,['gate','posts','trace','home'])
click(p,frame,'home')
assert.equal(step(p),'home')
enter(q);click(q,a,'first')
move(q,O,-3.5,60,9.5);click(q,other,'confirm')
tick+=25;click(q,other,'confirm')
assert.equal(step(q),'first','holding right-click must not discard a route')
tick+=205;click(q,O.getBlock(12,60,11),'confirm')
assert.equal(step(q),'first','expired confirmation')
tick+=20;click(q,other,'ready')
assert.equal(step(q),'ready')
assert.deepEqual(q.book,['gate'])
assert.equal(step(p),'home')
const d=player('diagonal');enter(d)
click(d,marker(-6,-6,'south'),'first')
move(d,N,-12.5,70,-16.5)
click(d,marker(-12,-12,'south'),'posts')
walk(d,-12.5,-16.5)
assert.equal(step(d),'posts','must move after registration')
walk(d,-16,-16);assert.equal(step(d),'turn')
const f=O.portal(55,60,8),g=O.portal(58,60,8)
assert.equal(f.x,54)
click(player('twin'),g,'ambiguous')
for (const n of ['gate','posts','trace','home','where','next','wrong','confirm','miss']) assert.ok(say.has('everlit.wayhome.'+n))
assert.deepEqual(Object.keys(box.global.everlitHookErrors),[])
console.log('Way home: paired hooks, active frames, two posts, turn, rebind, reconnect, death, party and bilingual prompts passed. Loaded reads:',reads)
