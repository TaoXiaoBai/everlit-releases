// 直接加载现场脚本。玩家、方块实体和时钟在这里用替身，真实的能量口和涡轮另在专服核对。
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict')
const read = f => fs.readFileSync(f,'utf8')
const src = read('pack/kubejs/server_scripts/everlit_turbineshift.js')
const lang = JSON.parse(read('design/sheets/lang_extra.json'))
const proofs = ['space','valve','rise','watch','load','return']
const faces = ['WEST','EAST','NORTH','SOUTH','DOWN','UP']
const counter = new Set()
class Pos { constructor(x,y,z) { Object.assign(this,{x,y,z}) } }
class Key {
  constructor(mod,name) {
    assert.equal(mod,'everlit')
    const [folder,k] = name.split('/')
    assert.equal(folder,'turbineshift')
    assert.ok(proofs.includes(k),k)
    this.key = k
  }
}
function setup() {
  const h = {}, dirs = Object.fromEntries(faces.map(k=>[k,k]))
  const classes = {'net.minecraft.core.BlockPos':Pos,'net.minecraft.resources.ResourceLocation':Key,
    'net.minecraft.core.Direction':dirs,'net.minecraftforge.common.capabilities.ForgeCapabilities':{ENERGY:'energy'}}
  vm.runInNewContext(src,{
    Java:{loadClass(k){assert.ok(k in classes,k);return classes[k]}},
    Text:{translate(key,...args) {
      for (const locale of ['zh_cn','en_us']) {
        const t = lang[locale][key]
        assert.ok(t,key)
        assert.equal((t.match(/%s/g)||[]).length,args.length,key)
      }
      counter.add(key)
      return key
    }},
    BlockEvents:{rightClicked:f=>{h.click=f}}, PlayerEvents:{tick:f=>{h.tick=f},loggedOut:f=>{h.quit=f}},
    EntityEvents:{death:(k,f)=>{assert.equal(k,'minecraft:player');h.death=f}}
  })
  const t = {owner:'A',enabled:true,formed:true,rate:1,stored:10,max:90000,face:0,need:'WEST',
    port:true,ready:true,reads:0,cubeId:'mekanism:ultimate_energy_cube',stage:true,loaded:true,awards:[],notes:[]}
  const equal = {equals(o){return o===this}}
  t.multi = {...equal,isFormed:()=>t.formed,getProductionRate:()=>({isZero:()=>!t.rate})}
  t.valve = {...equal,getMultiblock:()=>t.multi}
  t.cube = {...equal,getSecurity:()=>({getOwnerUUID:()=>t.owner}),
    getCapability(cap,dir) {
      assert.equal(cap,'energy')
      return {orElse:no=>t.port&&dir===t.need?{
        getEnergyStored:()=>t.stored,getMaxEnergyStored:()=>t.max,canReceive:()=>t.enabled,
        receiveEnergy(n,simulate){assert.equal(simulate,true);return t.enabled&&t.stored<t.max?1:0}
      }:no}
    }}
  function near(x,y,z){return [[-1,0,0],[1,0,0],[0,0,-1],[0,0,1],[0,-1,0],[0,1,0]][t.face].join() === [x,y,z].join()}
  const level={isClientSide:()=>false,dimension:'minecraft:overworld',isLoaded:pos=>t.loaded,
    getBlock(x,y,z){
      assert.ok(t.loaded);t.reads++
      return {id:!x&&!y&&!z?t.cubeId:near(x,y,z)&&t.ready?'mekanismgenerators:turbine_valve':'minecraft:air'}
    },
    getBlockEntity(pos){
      assert.ok(t.loaded);t.reads++
      return !pos.x&&!pos.y&&!pos.z?t.cube:t.ready&&near(pos.x,pos.y,pos.z)?t.valve:null
    }}
  const p=t.p={level,x:0.5,y:0,z:0.5,uuid:'A',isAlive:()=>true,isSpectator:()=>false,isCreative:()=>false,
    isShiftKeyDown:()=>true,stages:{has:q=>{assert.equal(q,'everlit_lit_ch4');return t.stage}},
    tell:text=>t.notes.push(text),getAdvancements:()=>({
      getOrStartProgress:key=>({isDone:()=>t.awards.includes(key.key)}),
      award(key,criterion) {
        assert.equal(criterion,'record')
        assert.equal(key.key,proofs[t.awards.length])
        assert.ok(!t.awards.includes(key.key))
        t.awards.push(key.key)
        return true
      }
    }),server:{getAdvancements:()=>({getAdvancement:k=>k})}}
  t.click=(opts={})=>{
    let cancelled=false
    h.click({player:p,server:p.server,hand:'MAIN_HAND',item:{id:'minecraft:clock'},
      block:{x:0,y:0,z:0,id:t.cubeId},cancel:()=>{cancelled=true},...opts})
    return cancelled
  }
  t.tick=(ticks,step=1)=>{for(let i=0;i<ticks;i++){t.stored+=step;h.tick({player:p})}}
  t.quit=()=>h.quit({player:p})
  t.death=()=>h.death({entity:p})
  return t
}
{
  const t=setup()
  assert.equal(t.click({hand:'OFF_HAND'}),false)
  assert.equal(t.click({item:{id:'minecraft:stick'}}),false)
  for (const k of ['isCreative','isSpectator','isShiftKeyDown','isAlive']) {
    const saved=t.p[k]; t.p[k]=()=>!saved();assert.equal(t.click(),false);t.p[k]=saved
  }
  t.cubeId='mekanism:creative_energy_cube';assert.equal(t.click(),false)
  t.cubeId='mekanism:basic_energy_cube';t.stage=false;assert.equal(t.click(),false)
  t.stage=true;t.p.level.dimension='minecraft:the_end';assert.equal(t.click(),false)
  assert.equal(t.reads,0)
  assert.deepEqual(t.awards,[])
}
for(const [field,bad] of [['owner','B'],['owner',null],['stored',90000],['port',false],['enabled',false],['formed',false],['ready',false]]){
  const t=setup();t[field]=bad
  t.click();t.tick(1200);assert.ok(t.awards.length<2,field)
}
for(let side=0;side<6;side++){
  const t=setup()
  t.face=side;t.need=faces[side]
  assert.ok(t.click())
  assert.deepEqual(t.awards,proofs.slice(0,2))
  t.tick(19);assert.equal(t.awards.length,2)
  t.tick(1);assert.equal(t.awards.length,3)
  t.tick(1179);assert.equal(t.awards.length,3)
  t.click()
  t.tick(1);assert.deepEqual(t.awards,proofs.slice(0,4))
  t.tick(20,0);assert.equal(t.awards.length,4)
  t.tick(20,-1);assert.equal(t.awards.length,5)
  t.tick(199);assert.equal(t.awards.length,5)
  t.tick(1);assert.deepEqual(t.awards,proofs)
  const reads=t.reads
  t.tick(150);assert.equal(t.reads,reads)
  t.click();t.tick(1200);assert.deepEqual(t.awards,proofs)
}
for(const field of ['rate','enabled','port','formed','ready','owner','stage','loaded','x','dimension','valve','cube','multi','quit','death']){
  const t=setup();t.click();t.tick(615)
  if(['valve','cube','multi'].includes(field))t[field]={...t[field]}
  else if(field==='quit'||field==='death')t[field]()
  else if(field==='x')t.p.x=20
  else if(field==='dimension')t.p.level.dimension='ad_astra:moon'
  else t[field]=false
  t.tick(1)
  if (field==='rate') t.rate=1
  t.tick(1199)
  assert.ok(!t.awards.includes('watch'),field)
}
{
  const t=setup(); t.click(); t.tick(600); t.tick(20,0); t.tick(1180)
  assert.ok(!t.awards.includes('watch'))
  t.tick(20);assert.ok(t.awards.includes('watch'))
  t.tick(20,-1);t.tick(160);t.rate=0;t.tick(20);t.rate=1;t.tick(180)
  assert.equal(t.awards.length,5)
  t.tick(20);assert.deepEqual(t.awards,proofs)
}
{
  const t=setup();t.click(); t.tick(1200); t.tick(6200,0)
  t.tick(20,-1); t.tick(200);assert.equal(t.awards.length,4)
  const reads=t.reads;t.tick(80);assert.equal(t.reads,reads)
}
console.log('turbine shift: six faces, timing, interruption, ownership, entity identity, timeout, death, logout, repeat and '+counter.size+' translated prompts')
