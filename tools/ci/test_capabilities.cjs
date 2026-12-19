// 用事件替身核对维度门槛与配方变换，运行时注册另由启动测试检查。
const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const hooks = {}
const env = {global:{}, Text:{translate:k=>k}, ForgeEvents:{onEvent:(k,f)=>{ hooks[k] = f }}}
const load = name => vm.runInNewContext(fs.readFileSync('pack/kubejs/' + name + '.js','utf8'),env)
load('startup_scripts/everlit_forge_hooks')
const way = hooks['net.blay09.mods.waystones.api.WaystoneTeleportEvent$Pre']
const rock = hooks['net.minecraftforge.event.entity.player.PlayerInteractEvent$RightClickItem']
const ordinary = hooks['net.minecraftforge.event.entity.EntityTravelToDimensionEvent']
function check(hook, target, stages, blocked, id = 'l2complements:reinforced_warp_stone') {
  const seen = []
  const player = {isPlayer:()=>true, level:{dimension:'minecraft:overworld',isClientSide:()=>false},
    getRespawnPosition:()=>({}), getRespawnDimension:()=>({location:()=>target}),
    stages:{has:s=>stages.includes(s)}, tell:s=>seen.push(s)}
  const getDimension = () => ({location:()=>target})
  let cancelled = false
  hook({getEntity:()=>player, getDimension, setCanceled:v=>{cancelled=v},
    getContext:()=>({getEntity:()=>player,getTargetWaystone:()=>({getDimension})}),
    getItemStack:()=>({id,nbt:{contains:x=>x==='pos',getCompound:()=>({getString:key=>key==='dim'?target:''})}})})
  assert.equal(cancelled,blocked)
  assert.equal(seen.length,Number(blocked))
}
const nether = 'minecraft:the_nether'
for (const hook of [way, rock]) {
  check(hook,'minecraft:overworld',[],false)
  check(hook,nether,['everlit_lit_ch1'],true)
  check(hook,nether,['everlit_lit_ch5'],true)
  check(hook,nether,['everlit_lit_ch1','everlit_lit_ch5'],false)
  check(hook,'the_bumblezone:the_bumblezone',[],true)
  check(hook,'the_bumblezone:the_bumblezone',['everlit_lit_ch5'],false)
}
check(rock,nether,[],false,'minecraft:stick')
check(rock,nether,[],true,'relics:magic_mirror')
check(rock,'minecraft:overworld',[],false,'relics:magic_mirror')
check(rock,nether,['everlit_lit_ch1','everlit_lit_ch5'],false,'relics:magic_mirror')
check(rock,nether,[],true,'l2complements:fragile_warp_stone')
check(ordinary,nether,[],true)
check(ordinary,nether,['everlit_lit_ch1'],false)
check(ordinary,'the_bumblezone:the_bumblezone',[],false)
assert.equal(Object.keys(env.global.everlitHookErrors).length,0)
load('server_scripts/everlit_generated_capabilities')
const rows = env.global.everlitCapabilities
assert.equal(Object.keys(rows).length,14)
let edit
env.JsonIO={parseRaw:JSON.parse}
env.ServerEvents={recipes:fn=>fn({forEachRecipe:(_,f)=>{edit=f}})}
load('server_scripts/everlit_capabilities')
const apply = (id, value) => edit({getId:()=>id,json:{toString:()=>JSON.stringify(value),
  add:(key,data)=>{value[key]=data}},save:()=>{value.saved=true}})
for (const [rid,[out,core,field,slot,grid]] of Object.entries(rows)) {
  const value={result:{item:out,count:2},extra:{keep:true}}
  if (field==='pattern') {
    value.pattern=grid.split('/')
    value.key=Object.fromEntries([...new Set(grid.replace(/[ /]/g,''))].map(s=>[s,{item:'test:'+s}]))
  } else value[field]=Array(8).fill({item:'test:base'})
  apply(rid,value)
  assert.ok(value.saved)
  assert.deepEqual(value.result,{item:out,count:2})
  assert.equal(value.extra.keep,true)
  if (field==='pattern') {
    assert.equal(value.pattern.join('')[slot],'!')
    assert.equal(value.key['!'].item,core)
    for (const symbol of Object.keys(value.key)) assert.ok(value.pattern.join('').includes(symbol))
  } else assert.equal(value[field].filter(s=>s.item===core).length,1)
}
assert.throws(()=>apply('bloodmagic:teleposer',{result:{item:'bloodmagic:teleposer'},pattern:['A'],key:{}}))
assert.throws(()=>apply('mysticalagriculture:augment/flight',{result:{item:'mysticalagriculture:flight_augment'},
  ingredients:[{item:'test:x'},{item:'test:y'}]}))
console.log('20 次旅行、14 条能力门槛与两条异常配方检查通过')
