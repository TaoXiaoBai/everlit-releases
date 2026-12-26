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
  const stones = [], waves = []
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
    everlitRigStack:(item,count)=>({item,count}), everlitRigMethods:()=>'', everlitRigDrop:(_,x,y,z,item)=>{
      assert.equal(item.id,'botania:livingrock')
      const stack = {amount:1, getCount:()=>stack.amount, isEmpty:()=>stack.amount===0}
      stones.push(stack)
      return {getItem:()=>stack}
    },
    Item:{of:id=>({id})}, Java:{loadClass:()=>({getMinecraft:()=>({}),UP:1})},
    everlitRigCall:(_,names,args)=>{
      if (names[0] === 'addItem') calls.push(args[1].item)
      if (names[0] === 'onUsedByWand') {
        waves.push(rig.age)
        if (!rig.skipStone) stones.at(-1).amount--
      }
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
  return {rig,calls,results,set,tick,stones,waves}
}
for (const [suffix,n,runes] of [['',4,1],['_rune',2,2]]) {
  const id = 'kindling_blank_arcane_t2'+suffix
  const {rig,calls,results,set,tick,stones,waves} = start(id,'botania:runic_altar',n,runes)
  assert.equal(rig.batches,2)
  set(n,0)
  assert.equal(tick(30),false)
  assert.equal(stones.length,1)
  assert.deepEqual(waves,[])
  assert.equal(tick(40),false)
  assert.equal(rig.batch,1,'只出胚未退符文，不能交账')
  set(n,runes)
  assert.equal(tick(80),false)
  assert.equal(tick(140),false)
  assert.equal(calls.length,runes+1,'冷却期间不得提前续料')
  assert.equal(tick(150),false)
  assert.equal(calls.length,2*(runes+1))
  assert.equal(stones.length,1)
  assert.equal(tick(180),false)
  assert.equal(stones.length,2)
  assert.equal(tick(190),false,'第一批产物不能重复记作第二批')
  set(n*2,runes*2)
  assert.equal(tick(230),true)
  assert.equal(results.at(-1).ok,true)
  assert.deepEqual(waves,[40,190])
  assert.equal(stones.length,2)
  assert.ok(stones.every(s=>s.isEmpty()))
  const retry = start(id,'botania:runic_altar',n,runes)
  retry.set(0,0)
  retry.rig.skipStone = true
  retry.tick(30)
  retry.tick(40)
  assert.equal(retry.rig.altarUses,0,'法杖返回 true 不代表消耗活石')
  retry.rig.skipStone = false
  retry.set(n,runes)
  assert.equal(retry.tick(80),false)
  assert.equal(retry.stones.length,1,'同一批重试不能再投活石')
  assert.deepEqual(retry.waves,[40,80])
  assert.equal(retry.rig.altarUses,1)
  retry.set(n*2,runes*2)
  assert.equal(retry.tick(150),true)
  assert.equal(retry.results.at(-1).ok,false,'第二批少投不能通过')
  for (const mode of ['left','skipped','early','missing']) {
    const bad = start(id,'botania:runic_altar',n,runes)
    bad.set(0,0)
    if (mode !== 'early') bad.tick(30)
    if (mode === 'skipped') bad.rig.skipStone = true
    if (mode === 'missing') bad.stones[0].amount = 0
    bad.set(n,runes)
    if (mode === 'left') bad.rig.goods.push({id:'botania:livingrock',count:1})
    assert.equal(bad.tick(mode === 'early' ? 20 : 40),true)
    assert.equal(bad.results.at(-1).ok,false,mode)
  }
  const excess = start(id,'botania:runic_altar',n,runes)
  excess.set(0,0)
  excess.tick(30)
  excess.set(n,runes+1)
  assert.equal(excess.tick(80),true)
  assert.equal(excess.results.at(-1).ok,false,'超量返还也必须失败')
  const missing = start(id,'botania:runic_altar',n,runes)
  missing.set(0,0)
  missing.tick(30)
  missing.set(n-1,runes)
  assert.equal(missing.tick(3200),true)
  assert.equal(missing.results.at(-1).ok,false,'缺料应在有界窗口内失败')
}
console.log('二阶祭坛两种批量、每批只投一块活石、挥杖时机、60 刻冷却、续料、退符文不足和超量、超时检查通过')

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

// 压力室要在材料、配方和压力三项齐备后等足 220 刻。不能把升压耗时算进堵料时间。
{
  function chamber() {
    const board = 'pneumaticcraft:failed_pcb'
    const inputs = [{id:'plate',count:2},{id:'#part',count:1}]
    const valve = {itemsInChamber:[{id:'plate',count:2},{id:'part',count:1}],craftedItems:[],
      isValidRecipeInChamber:true,isSufficientPressureInChamber:false,getPressure:()=>4.5}
    const rig = {id:'boiler_batch_t6',be:valve,outputs:[{}, {id:board}],pressure:4.5,feed:()=>{},notes:[]}
    const context = {
      Java:{loadClass:()=>({})},everlitRigItem:id=>id.replace('#',''),
      everlitRigChamberItems:(v,k)=>v[k],
      everlitRigSetChamberBlockage:(v,waste,full)=>{
        assert.equal(waste,board)
        v.craftedItems = full ? Array.from({length:9},()=>({id:waste,count:64})) : []
      }
    }
    vm.runInNewContext(functions,context)
    for (const name of ['everlitRigPressureBatches','everlitRigCheckChamberStock']) {
      const start = source.indexOf('function '+name+'(')
      assert.ok(start >= 0)
      vm.runInNewContext(source.slice(start,source.indexOf('\n}',start)+2),context)
    }
    context.everlitRigPressureBatches({},rig,{},inputs)
    const advance = t=>{rig.age=t; rig.feed()}
    advance(210)
    advance(500)
    assert.equal(rig.readOutput().length,9)
    valve.isSufficientPressureInChamber = true
    advance(510)
    return {rig,valve,advance}
  }
  const ok = chamber()
  for (let t = 520; t < 730; t += 10) {
    ok.advance(t)
    assert.equal(ok.rig.readOutput().length,9)
  }
  ok.advance(730)
  assert.equal(ok.rig.readOutput().length,0)
  assert.match(ok.rig.notes[0],/220 刻/)
  const lost = chamber()
  lost.valve.itemsInChamber[0].count--
  assert.throws(()=>lost.advance(520),/原料不符/)
  const early = chamber()
  early.valve.craftedItems.pop()
  assert.throws(()=>early.advance(520),/堵料数量不符/)
  const dip = chamber()
  dip.valve.getPressure = ()=>4.49
  assert.throws(()=>dip.advance(520),/压力不再满足/)
  console.log('压力室从达压开始计时、九格堵料、原料缺失和掉压拒收通过')
}

// 必须从置物台实取十六个，下一批才能累计。仅读数不能证明第一批已被取走。
{
  const key = 'everlitRigPressDepot', start = source.indexOf('function '+key+'(')
  assert.ok(start >= 0)
  function depot(count) {
    let held = []
    const cap = {getSlots:()=>1,extractItem:()=>{
      held=[]
      return {isEmpty:()=>false,id:'fire',getCount:()=>count}
    }}
    const context = {everlitRigCaps:()=>({}),everlitRigCap:()=>cap,everlitRigContents:()=>held,
      everlitRigStack:(id,count)=>({id,count}),everlitRigInsert:(_,item)=>{held=[item];return true}}
    vm.runInNewContext(functions,context)
    vm.runInNewContext(source.slice(start,source.indexOf('\n}',start)+2),context)
    const rig = {perBatch:[{id:'fire',count:16}],batch:1}
    context[key](rig,[{id:'blank',count:1}])
    return {rig,finish:()=>{held=[{id:'fire',count:16}]},count:()=>context.everlitRigCountIn(rig.readOutput(),'fire')}
  }
  const a=depot(16)
  a.finish()
  assert.equal(a.count(),16)
  a.rig.nextCraft()
  assert.equal(a.count(),16)
  a.finish()
  assert.equal(a.count(),32)
  for (const n of [0,15,17]) {
    const b = depot(n)
    b.finish()
    assert.throws(()=>b.rig.nextCraft(),/数量或物品错误/)
  }
  console.log('置物台单批十六、二次投料和实取数量异常拒收通过')
}
