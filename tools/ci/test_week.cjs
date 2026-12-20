const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const assert = require('node:assert/strict')
const file = path.resolve(__dirname, '../../pack/kubejs/server_scripts/everlit_week.js')
const events = {}
const monday = Date.UTC(2026, 11, 14)
const week = 604800000
let now = monday, cmd, handler
const env = {global:{everlitAccountId:p=>p.uuid}, Date:{now:()=>now}, Text:{translate:(...args)=>args},
  Item:{of:id=>({getHoverName:()=>id})}, EntityEvents:{death:(id,f)=>{events[id]=f}},
  ServerEvents:{commandRegistry:f=>{handler=f}}}
function reload() {
  vm.runInNewContext(fs.readFileSync(file, 'utf8'),env)
  handler({commands:{literal(id){assert.equal(id,'everlit_week');return {executes:f=>{cmd=f}}}},register(){}})
}
reload()
const t = env.global.everlitWeekTest
const index = t.number(monday)
assert.equal(index,t.number(monday-1)+1)
assert.equal(index,t.number(monday+week-1))
assert.equal(t.number(monday+week),index+1)
assert.equal(t.number(Date.parse('2026-12-14T08:00:00+08:00')),index)
assert.equal(t.number(Date.parse('2026-12-13T15:59:59-08:00')),index-1)
const book = new Map(), online = new Map()
const get=k=>book.get(k)||0, put=(k,v)=>book.set(k,v)
const server = {persistentData:{getInt:get, putInt:put,getString:get,putString:put,getLong:get,putLong:put,remove:k=>book.delete(k)},
  players:{contains:p=>online.get(p.uuid)===p}}
function player(id) {
  const p={id,server,level:{dimension:'test',isClientSide:()=>false},isPlayer:()=>true,isCreative:()=>p.creative,
    isSpectator:()=>p.watching,stages:{has:key=>key==='everlit_lit_ch5' && !p.locked},uuid:id,
    hits:[], tell:m=>p.hits.push(m),getMainHandItem:()=>({id:p.weapon})}
  online.set(id,p)
  return p
}
const status=p=>{cmd({getSource:()=>({getPlayerOrException:()=>p})});return p.hits.at(-1)[0]}
const report=(p,x=1,stage='a',n=4)=>env.global.everlitWeekProduction(p,{stage},n,{x,y:0,z:5},now)
const a=player('a'), b=player('b')
const start = monday+(6-index%6)%6*week
now=start
a.locked=true
assert.equal(status(a),'everlit.week.locked')
report(a)
a.locked=false
a.creative=true
report(a)
a.creative=false
a.watching=true
report(a)
a.watching=false
report(a,1,'a',5)
assert.equal(book.size,0)
for (const x of [1,2,1]) report(a,x)
report(a,1,'b')
report(b)
a.level.dimension='alt'
report(a,1,'b')
report(a)
assert.equal(status(a),'everlit.week.open')
now+=60001
report(a)
assert.equal(status(a),'everlit.week.open')
now--
report(a)
assert.equal(status(a),'everlit.week.open')
reload()
now+=60000
const again=player('a')
again.level.dimension=a.level.dimension
report(a)
assert.equal(a.hits.at(-1)[0],'everlit.week.open')
report(again)
assert.equal(status(again),'everlit.week.done')
assert.equal(status(b),'everlit.week.open')
for(let j=0;j<6;j++) {
  now=start+j*week
  const row=t.topic(t.number(now))
  assert.deepEqual(row,t.topic(t.number(now)+6))
  const p=player('test'+j)
  assert.equal(status(p),'everlit.week.open')
  if(row.goal) {
    assert.equal(row.goal,8+2*j)
    for(let c=0;c<row.goal;c+=4)report(p)
  } else {
    const strike=(type='player',target=p,boss=row.boss)=>events[boss]({getSource:()=>({getType:()=>type,getActual:()=>p,getImmediate:()=>target})})
    strike()
    p.weapon=row.weapon
    strike('arrow',{})
    strike('explosion')
    strike('player',{})
    strike('player',p,Object.keys(events).find(k=>k!==row.boss))
    p.locked=true
    strike()
    p.locked=false
    p.watching=true
    strike()
    p.watching=false
    assert.equal(status(p),'everlit.week.open')
    strike()
    const count=p.hits.length
    strike()
    assert.equal(p.hits.length,count)
  }
  assert.equal(status(p),'everlit.week.done')
  now+=week
  assert.equal(status(p),'everlit.week.open')
}
now=start+week*6
report(b)
assert.equal(status(b),'everlit.week.open')
console.log('UTC 周界、六题轮转、同塔批次、时限、重连、重复结算、武器和直接伤害判定通过')
