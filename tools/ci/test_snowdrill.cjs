const {scene,Pos,assert}=require('./trail_fixture.cjs')
const steps=['bay','sink','climb','cross']
function run(dx,dz,bad=''){
  const {p,emit,set,item,get,missing}=scene('snowdrill','7F526B158B0B5C12','56E8A87199AC149A',steps,{'net.minecraft.world.entity.EquipmentSlot':{FEET:'feet'}})
  const a=new Pos(0,0,0)
  set(a,'polished_andesite')
  for(let i=1;i<=6;i++){
    const b=a.offset(i*dx,0,i*dz)
    set(b,bad==='deep'&&i===3?'powder_snow':'stone')
    set(b.above(),i===6?'polished_andesite':'powder_snow')
    if(i===4&&bad==='unloaded')missing.add(b.key())
  }
  let feet=item(bad==='early'?'leather_boots':'air')
  p.getItemBySlot=slot=>{assert.equal(slot,'feet');return feet}
  p.isFallFlying=()=>bad==='gliding'
  p.getAbilities=()=>({flying:bad==='flying'})
  p.shift=true
  let cancelled=false
  emit('rightClicked',{player:p,block:get(a),item:item('leather_boots'),hand:'MAIN_HAND',cancel:()=>{cancelled=true}})
  assert.equal(cancelled,!!p.earned.length)
  p.shift=false
  if(bad==='mounted')p.ride={}
  function stand(k,h){p.x=0.5+dx*k;p.z=0.5+dz*k;p.y=h}
  stand(1,bad==='walk'?2:1)
  p.isInPowderSnow=bad!=='noSnow'
  p.tick(3)
  if(bad==='leave')p.leave()
  if(bad==='swapHigh')p.y=2
  feet=item(bad==='iron'?'iron_boots':'leather_boots')
  p.tick(3)
  p.air=true;p.y=1.86;p.tick()
  p.air=false;p.y=2;p.isInPowderSnow=false;p.tick()
  for(let i=2;i<=6;i++){
    if(bad==='skip'&&i===3)continue
    stand(i,2)
    if(i===3){
      if(bad==='jump')p.air=true
      if(bad==='side')p.x+=dz,p.z+=dx
      if(bad==='sink')p.y=1
      if(bad==='bare')feet=item('air')
      if(bad==='gone')set(a.offset(4*dx,1,4*dz),'air')
    }
    p.tick(3)
  }
  return p.earned
}
for(const d of [[0,1],[0,-1],[1,0],[-1,0]]){
  assert.deepEqual(run(...d),steps)
  const fail=[['deep','unloaded','early'],['noSnow','walk','mounted','flying','gliding'],['iron','leave','swapHigh'],['skip','side','sink','bare','gone','jump']]
  fail.forEach((keys,i)=>{for(const k of keys)assert.deepEqual(run(...d,k),steps.slice(0,i),k)})
}
// 只允许测试世界中两支命名木棍产生输入。骑乘、普通物品和其他名称不动。
{
  const hooks=[]
  require('node:vm').runInNewContext(require('node:fs').readFileSync('tools/ci/everlit_ci_screens.js','utf8'),{
    Java:{loadClass:()=>({})},global:{},ForgeEvents:{onEvent:(id,f)=>{if(id.endsWith('MovementInputUpdateEvent'))hooks.push(f)}}
  })
  for(const name of ['climb','walk','quiet'])for(const ride of [true,false])for(const id of ['stick','apple']){
    const p={getVehicle:()=>ride?{}:null,getMainHandItem:()=>({id:'minecraft:'+id,getHoverName:()=>({getString:()=>'everlit_ci_snow_'+name})})}
    const input={up:false,forwardImpulse:0,jumping:false}
    hooks.forEach(fn=>fn({getEntity:()=>p,getInput:()=>input}))
    const live=id==='stick'&&!ride,walk=live&&name==='walk'
    assert.deepEqual(input,{up:walk,forwardImpulse:walk?1:0,jumping:live&&name==='climb'})
  }
}
console.log('Snowdrill: solid floor, height, boots put on inside, continuous walk, no flight or alternate tracks OK')
