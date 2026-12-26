// 隔离测试台时序和数量检查。实际方块、掉落和配方匹配由专服验证。
const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const source = fs.readFileSync('tools/ci/everlit_ci_selftest.js', 'utf8')
const functions = [
  'everlitSelftestLootFinish', 'everlitRigRunicAltar', 'everlitRigCountIn', 'everlitRigFound', 'everlitRigShow',
  'everlitRigFinish', 'everlitSelftestMachineRunsStart', 'everlitSelftestMachineRunsTick'
].map(name => {
  const start = source.indexOf('function ' + name + '(')
  const end = source.indexOf('\n}', start)
  assert.ok(start >= 0 && end > start, name)
  return source.slice(start, end + 2)
}).join('\n')

// 第 160 刻首领掉落检查与祭坛第二批相遇。清理范围须覆盖最远首领并避开首排机器。
{
  const cleanup = []
  const spawn = {getX:()=>-17,getZ:()=>71}
  const server = {getLevel:()=>({getSharedSpawnPos:()=>spawn}),runCommandSilent:cmd=>cleanup.push(cmd)}
  const context = {everlitSelftestBossList:()=>Array(28).fill({count:2}),everlitSelftestCountItems:()=>2,
    everlitSelftestRecord:(_,ok)=>assert.equal(ok,true)}
  vm.runInNewContext(functions,context)
  context.everlitSelftestLootFinish(server)
  assert.deepEqual(cleanup,['kill @e[type=minecraft:item,x=-33,y=-64,z=55,dx=144,dy=383,dz=32]'])
}

function start(id, kind, amount, runes) {
  const first = {id:'everlit:kindling_blank_arcane_t2', count:amount}
  const rune = {id:'botania:rune_fire', count:runes}
  const calls = []
  const results = []
  const level = {
    getSharedSpawnPos:() => ({getX:()=>0,getZ:()=>0}),
    getBlock:() => ({set:()=>{}}), getBlockEntity:()=>({})
  }
  const server = {getLevel:()=>level, runCommandSilent:()=>{}}
  const row = {id,kind,mana:8000}
  const run = {get:k=>row[k]}
  const fixture = {
    EVERLIT_SELFTEST_OUT:'', EVERLIT_RIGS:[], EVERLIT_RIG_LIMIT:1200,
    EVERLIT_RIG_BUILDERS:{[kind]:()=>{}},
    JsonIO:{read:()=>({get:()=>({size:()=>1,get:()=>run})})},
    everlitSelftestStr:String, everlitSelftestNum:Number, everlitRigFloor:()=>{},
    everlitRigPlace:()=>{}, everlitRigPos:()=>0, everlitRigLatex:(_,rig)=>{rig.done=true},
    everlitRigLook:(_,rig)=>rig.goods, everlitRigOutputs:()=>[{...first},{...rune}],
    everlitRigInputs:()=>[{...rune},{id:'everlit:rune_socket_t2',count:1}],
    everlitRigStack:(item,count)=>({item,count}), everlitRigMethods:()=>'', everlitRigDrop:()=>{},
    Item:{of:id=>({id})}, Java:{loadClass:()=>({getMinecraft:()=>({}),UP:1})},
    everlitRigCall:(_,names,args)=>{
      if (names[0] === 'addItem') calls.push(args[1].item)
      return {ok:true,value:true}
    },
    everlitSelftestRecord:(name,ok,detail)=>results.push({name,ok,detail})
  }
  vm.runInNewContext(functions,fixture)
  if (kind === 'botania:runic_altar') fixture.EVERLIT_RIG_BUILDERS[kind] = fixture.everlitRigRunicAltar
  fixture.everlitSelftestMachineRunsStart(server)
  const rig = fixture.EVERLIT_RIGS[0]
  assert.equal(rig.setupError,undefined)
  const set = (n,r) => { rig.goods=[{...first,count:n},{...rune,count:r}] }
  const tick = age=>fixture.everlitSelftestMachineRunsTick(server,age)
  return {rig,calls,results,set,tick}
}
for (const [suffix,n,runes] of [['',4,1],['_rune',2,2]]) {
  const id = 'kindling_blank_arcane_t2'+suffix
  const {rig,calls,results,set,tick} = start(id,'botania:runic_altar',n,runes)
  assert.equal(rig.batches,2)
  set(n,0)
  assert.equal(tick(40),false)
  assert.equal(rig.batch,1,'只出胚未退符文，不能交账')
  set(n,runes)
  assert.equal(tick(80),false)
  assert.equal(tick(140),false)
  assert.equal(calls.length,runes+1,'冷却期间不得提前续料')
  assert.equal(tick(150),false)
  assert.equal(calls.length,2*(runes+1))
  assert.equal(tick(190),false,'第一批产物不能重复记作第二批')
  set(n*2,runes*2)
  assert.equal(tick(230),true)
  assert.equal(results.at(-1).ok,true)
  const excess = start(id,'botania:runic_altar',n,runes)
  excess.set(n,runes+1)
  assert.equal(excess.tick(80),true)
  assert.equal(excess.results.at(-1).ok,false,'超量返还也必须失败')
  const missing = start(id,'botania:runic_altar',n,runes)
  missing.set(n-1,runes)
  assert.equal(missing.tick(3200),true)
  assert.equal(missing.results.at(-1).ok,false,'缺料应在有界窗口内失败')
}
console.log('二阶祭坛两种批量、60 刻冷却、续料、退符文不足和超量、超时检查通过')

// 动力合成出口与底板扫描范围重叠。一个掉落只能计一次，原机还要能再次投七格。
const crafter = {}
for (const name of ['everlitRigCrafter','everlitRigLook','everlitRigBasinItem']) {
  const start = source.indexOf('function ' + name + '(')
  assert.ok(start >= 0)
  vm.runInNewContext(source.slice(start,source.indexOf('\n}',start)+2),crafter)
}
for (const [tag, item] of [
  ['#minecraft:terracotta','minecraft:terracotta'], ['#forge:plates/brass','gtceu:brass_plate'],
  ['#minecraft:stone_bricks','minecraft:stone_bricks'], ['#minecraft:planks','minecraft:oak_planks'],
  ['#forge:glass','minecraft:glass'], ['minecraft:smooth_quartz','minecraft:smooth_quartz']
]) assert.equal(crafter.everlitRigBasinItem(tag),item)
const cells = ['plate','','plate','tube','part','tube','plate','','plate']
const grid = { size:()=>cells.length, get:i=>cells[i] }
const be = new Map(), pos = (...a)=>a.join(',')
const level = { getBlockEntity:position=>be.get(position) }
const rig = {x:2,y:3,z:4,notes:[]}
let inserts = 0, scans = 0
Object.assign(crafter,{
  everlitSelftestStr:String, everlitRigState:()=>'',everlitRigPos:pos,
  everlitRigPlace:(_,x,y,z,id)=>be.set(pos(x,y,z),{craftingItemOrCoverPresent:()=>id.endsWith('{Cover:1b}')}),
  everlitRigStack:(id,n)=>({id,n}),everlitRigInsert:(block,stack)=>{
    assert.ok(!block.craftingItemOrCoverPresent() && stack.id && stack.n === 1)
    inserts++
    return true
  },
  everlitRigContents:()=>[],everlitRigDropped:()=>{scans++;return [{id:'blank',count:4}]}
})
crafter.everlitRigCrafter(level,rig,{get:()=>grid})
assert.equal(inserts,7)
assert.equal(crafter.everlitRigLook(level,rig).length,1)
assert.equal(scans,1)
rig.loadGrid()
assert.equal(inserts,14)
be.get(pos(3,5,4)).craftingItemOrCoverPresent=()=>false
assert.throws(()=>rig.loadGrid(),/合成槽盖板/)
// 五乘五的钻机和抽取机能从靠近马达的一侧出货。底板两端都要覆盖，不能扫进隔壁台。
const large = {x:2,y:3,z:4,notes:[]}
const largeGrid = {size:()=>25,get:()=>'part'}
const seen = []
crafter.everlitRigDropped = (_,x,y,z,r)=>{
  seen.push([x-r,x+r,z-r,z+r])
  return [-2,1,6,10].filter(dx=>Math.abs(large.x+dx-x)<=r).map(dx=>({id:'out'+dx,count:1}))
}
crafter.everlitRigCrafter(level,large,{get:()=>largeGrid})
assert.deepEqual(Array.from(crafter.everlitRigLook(level,large),e=>e.id),['out-2','out1','out6'])
assert.equal(seen.length,1)
console.log('三乘三和五乘五合成、缺盖拒收、两端掉落去重和工作盆实物映射通过')

// 石砖有多个装饰出口，专用大胚不能混进别的配方。
{
  const start = source.indexOf('function everlitRigStoneIndex(')
  const context = {}
  vm.runInNewContext(source.slice(start,source.indexOf('\n}',start)+2),context)
  const index = (id, ...keys)=>context.everlitRigStoneIndex({
    size:()=>keys.length, get:i=>({getId:()=>keys[i]})
  },id)
  const brick = 'createdeco_cracked_red_bricks'
  assert.equal(index(brick,'other:bricks','everlit:'+brick,'minecraft:brick_slab'),1)
  assert.throws(()=>index(brick,'minecraft:brick_slab'),/缺配方/)
  assert.throws(()=>index(brick,'everlit:'+brick,'everlit:'+brick),/编号重复/)
  for (const tier of [4,7]) {
    const kiln = 'kindling_builder_t'+tier
    assert.equal(index(kiln,'everlit:'+kiln),0)
    assert.throws(()=>index(kiln,'everlit:'+kiln,'other:out'),/唯一切石配方/)
  }
  console.log('专用窑炉胚唯一出口、普通砖块多选和缺失或重复编号拒收通过')
}
