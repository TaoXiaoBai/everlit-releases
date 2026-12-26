// 用同样的机器读数覆盖错误数量、误选配方、漏排废液和透镜丢失。实际配方交给专服。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const src = fs.readFileSync('tools/ci/everlit_ci_selftest.js','utf8')
const methods = ['everlitRigGtStock','everlitRigGtExact','everlitRigGtBatches','everlitRigCountIn','everlitRigShow']
const code = methods.map(name=>{
  const i = src.indexOf('function '+name+'(')
  assert.ok(i>=0)
  return src.slice(i,src.indexOf('\n}',i)+2)
}).join('\n')
const item = (id,count=1)=>({id,getCount:()=>count,isEmpty:()=>!count})
const liquid = (id,amount)=>({getFluid:()=>id,getAmount:()=>amount,isEmpty:()=>!amount})
function sample(lens) {
  const context = {
    Java:{loadClass:()=>({FLUIDS:{getKey:id=>id},EXECUTE:1})},
    Fluid:{of:liquid}, Item:{of:item}, everlitSelftestStr:String,everlitRigItem:String,
    everlitRigStack:item,everlitRigFluids:()=>lens?[]:[{id:'acid',amount:100}],
    everlitRigInsert:(be,stack)=>{items.push(stack);return true},
    everlitRigFill:(be,id,n)=>{fluid=liquid(id,n);return n},
    everlitRigCap:()=>({getEnergyStored:()=>500})
  }
  const items = [item('raw')]
  let fluid=liquid('acid',lens?0:100), tank=liquid('spent',0)
  const finished=[]
  const logic={progress:0,id:'everlit:sample',getProgress:()=>logic.progress,getLastRecipe:()=>logic}
  const stock = slots=>({getSlots:()=>slots.length,getStackInSlot:i=>slots[i]})
  const machine={
    getRecipeLogic:()=>logic,
    importItems:stock(items), exportItems:stock(finished),
    importFluids:{getTanks:()=>1,getFluidInTank:()=>fluid},
    exportFluids:{getTanks:()=>1,getTankCapacity:()=>8000,getFluidInTank:()=>tank,
      setFluidInTank:(slot,s)=>{tank=s},
      drain:s=>{assert.equal(s.getAmount(),tank.getAmount());tank=liquid('spent',0);return s}}
  }
  vm.runInNewContext(code,context)
  const rig={be:{getMetaMachine:()=>machine},batch:1,feed:()=>{},outputs:[{id:'out',count:1}],notes:[]}
  if(!lens)rig.outputs.push({id:'fluid/spent',count:100})
  const row={verify_recipe:'everlit:sample',reusable:{size:()=>lens?1:0,get:()=>'lens'}}
  context.everlitRigGtBatches(rig,{get:key=>row[key]},[{id:'raw',count:1}])
  function run(n) {
    logic.progress=10
    rig.feed()
    logic.progress=0
    items.splice(items.findIndex(i=>i.id==='raw'),1)
    fluid=liquid('acid',0)
    if (!lens) tank=liquid('spent',n)
    finished.push(item('out'))
    rig.verifyBatch(rig.readOutput())
  }
  return {rig,run,logic,items,loseAcid:()=>{fluid=liquid('acid',99)}}
}
for(const lens of [false,true]) {
  const {rig,run,items}=sample(lens)
  if (!lens) rig.unblock()
  run(100)
  rig.nextCraft()
  rig.batch++
  rig.outputs.forEach(o=>{o.count*=2})
  run(200)
  assert.equal(items.length,lens?1:0)
  assert.equal(items.filter(i=>i.id==='lens').length,lens?1:0)
}
const lost = sample(true)
lost.items.pop()
assert.throws(()=>lost.run(),/工具不符/)
const missed=sample(false)
missed.loseAcid()
assert.throws(()=>missed.rig.unblock(),/原料被扣/)
for (const amount of [99,101]) {
  const x=sample(false)
  x.rig.unblock()
  assert.throws(()=>x.run(amount),/出货不符/)
}
const wrong=sample(true)
wrong.logic.id='gtceu:other'
assert.throws(()=>wrong.run(),/误选配方/)
console.log('GT 工位实收流体、两批共用透镜、堵料失液、误选配方和数量偏差拒收通过')
