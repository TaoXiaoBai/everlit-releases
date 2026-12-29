const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname,'../../pack/kubejs/server_scripts')
const uuid='abcdef12-1234-1234-1234-123456789abc'
const file='local/kubejs/export/everlit-cycle-'+uuid+'.json'
const files=new Map()
let failed=false, random=0.2, owner=false, op=false
const world=()=>{
  const state=new Map()
  return {state, persistentData:{getInt:k=>state.get(k)||0, putInt:(k,v)=>state.set(k,v),
    getString:k=>state.get(k)||'', putString:(k,v)=>state.set(k,v),getLong:k=>state.get(k)||0,
    getAllKeys:()=>({iterator:()=>({hasNext:()=>false})}), contains:k=>state.has(k), remove:k=>state.delete(k)},
    isSingleplayerOwner:()=>owner}
}
const make=(server,id=uuid)=>{
  const known=new Set()
  return {server,uuid:id,known,getGameProfile:()=>id,isSpectator:()=>false,tell(){},
    stages:{has:s=>known.has(s),add(s){if (!failed || known.size<2)known.add(s)},remove:s=>known.delete(s)}}
}
const actions={}
function boot(){
  const ctx={global:{},ServerEvents:{commandRegistry:f=>f({commands:{literal(name){return {
    executes(cb){actions[name]=cb;return this},then(){}}}},register(){}}),tick(){}},
    JsonIO:{read:()=>null,write:(f,d)=>files.set(f,JSON.stringify(d)),readString:f=>files.get(f)},
    Text:{translate:(...args)=>args},BlockEvents:{placed(){},broken(){},rightClicked(){}},
    BlockPos:class{},Math:Object.create(Math),console:{warn(){}}}
  ctx.Math.random=()=>random
  vm.createContext(ctx)
  for(const name of ['generated_mastery','store','beacon','cycle'])vm.runInContext(fs.readFileSync(path.join(root,'everlit_'+name+'.js'),'utf8'),ctx)
  return ctx
}
function command(p,name){return actions[name]({getSource:()=>({getPlayerOrException:()=>p,hasPermission:n=>op&&n===2})})}
const old=world(),a=make(old)
let ctx=boot()
const allowed=ctx.global.everlitMasteryStages
assert.equal(allowed.length,180)
assert.equal(new Set(allowed).size,180)
assert.throws(()=>ctx.everlitCyclePath('../escape'))
a.known.add('everlit_master_fake')
a.known.add('everlit_lit_ch1')
assert.equal(command(a,'export'),0)
a.known.add('everlit_lit_final')
assert.equal(command(a,'export'),0)
for(const node of allowed)a.known.add(node)
assert.equal(command(a,'export'),1)
const stored=JSON.parse(files.get(file))
assert.equal(stored.owner,uuid)
assert.deepEqual(stored.nodes,[...allowed])
assert.equal(files.size,1)
assert.equal(command(a,'inherit'),0)
const fresh=world(),b=make(fresh)
ctx=boot()
assert.equal(command(b,'start'),0)
owner=true
fresh.state.set('everlit_clock',24000)
ctx=boot()
assert.equal(command(b,'start'),0)
fresh.state.clear()
ctx=boot()
ctx.global.everlitBeacon.load(fresh).push({})
assert.equal(command(b,'start'),0)
ctx=boot()
assert.equal(command(b,'start'),1)
random=0.7
ctx=boot()
assert.equal(command(b,'start'),0)
assert.equal(fresh.state.get('everlit_cycle_rule'),1)
for (const record of [null,{}, {...stored,version:2},{...stored,owner:'other'}, {...stored,nodes:[]},
  {...stored,nodes:[allowed[0],allowed[0]]}, {...stored,nodes:[allowed[0],'everlit_lit_final']},
  {...stored,nodes:[allowed[0],'everlit_master_fake']},{...stored,nodes:['__proto__']}, {...stored,nodes:[123]}]) {
  files.set(file,JSON.stringify(record))
  assert.equal(command(b,'inherit'),0)
  assert.equal(b.known.size,0)
}
files.set(file,'{')
assert.equal(command(b,'inherit'),0)
assert.equal(b.known.size,0)
files.set(file,JSON.stringify(stored))
failed=true
assert.equal(command(b,'inherit'),0)
assert.equal(b.known.size,0)
failed=false
for(const marker of ['everlit_lit_ch1','everlit_lit_final',allowed[0]]){
  b.known.add(marker)
  assert.equal(command(b,'inherit'),0)
  assert.equal(b.known.size,1)
  b.known.clear()
}
assert.equal(command(b,'inherit'),1)
assert.deepEqual([...b.known],[...allowed])
ctx=boot()
assert.equal(command(make(fresh),'inherit'),0)
assert.equal(command(b,'everlit_cycle'),1)
assert.equal(command(make(fresh,'ffffffff-0000-0000-0000-000000000000'),'inherit'),0)
const other=world()
owner=false;op=true
ctx=boot()
assert.equal(command(make(other),'start'),1)
assert.equal(other.state.get('everlit_cycle_rule'),2)
for(const [srv,rule] of [[old,0],[fresh,1],[other,2]]){
  ctx=boot()
  const api=ctx.global.everlitBeacon
  for(const rank of [1,9,10,11,17,18]){
    for(const [lane,idx] of [['harvest',1],['builder',2]]){
      const cost=2**Math.max(0,rank-9)*(idx===rule?2:1)
      const key='everlit_oil_'+uuid+'_'+lane
      const base={x:5,y:40,z:30,lit:true,dim:'test',level:rank,grid:uuid,harvestUntil:0,builderUntil:0}
      const b={...base}
      srv.state.set(key,16)
      assert.equal(api.gridDraw(srv,b,100),true)
      const draws=Math.ceil(cost/240)
      assert.equal(srv.state.get(key),16-draws)
      assert.equal(b[lane+'Until'],100+Math.floor(draws*240/cost)*100)
      assert.equal(b[lane+'Credit']||0,draws*240%cost)
      srv.state.delete(key)
      const stack={getCount:()=>16,isEmpty:()=>false,hasTag:t=>t==='everlit:fuel_'+lane}
      const box={getSlots:()=>1,getStackInSlot:()=>stack,extractItem(i,n){return {...stack,getCount:()=>n}}}
      srv.getLevel=()=>({isLoaded:()=>true,getBlock:()=>({inventory:box})})
      const local={...base,grid:''}
      assert.equal(api.fuelOnce(srv,local,100),true)
      assert.equal(local[lane+'Until'],b[lane+'Until'])
      assert.equal(local[lane+'Credit'],b[lane+'Credit'])
    }
  }
}
console.log('180 项白名单、身份、坏文件、回滚、资格、重复继承、三种世界和双路本地及储备耗油通过')
