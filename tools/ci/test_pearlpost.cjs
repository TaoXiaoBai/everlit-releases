const {scene,Pos,assert}=require('./trail_fixture.cjs')
const steps=['pad','throw','land','stamp']
function run(dir=1,bad=''){
  const {p,q,emit,level,item,get,set,missing}=scene('pearlpost','0984CE765C31F35E','6B08441E2D9AB83D',steps)
  const a=new Pos(0,0,0)
  level.getBlockState=u=>({isAir:()=>get(u).id==='minecraft:air'})
  for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++)set(a.offset(x,0,z),Math.max(Math.abs(x),Math.abs(z))===2?'end_stone':'purpur_block')
  if(bad==='closed')set(a.above(),'glass')
  if(bad==='rim')set(a.offset(2,0,0),'dirt')
  if(bad==='missing')missing.add(a.offset(-2,0,0).key())
  p.shift=true
  let cancelled=false
  emit('rightClicked',{player:p,block:get(a),item:item('feather'),hand:'MAIN_HAND',cancel:()=>{cancelled=true}})
  assert.equal(cancelled,!!p.earned.length)
  p.shift=false
  const distance=bad==='short'?11:12
  const dx=dir===1?distance:0,dz=dir===1?0:-distance
  set(a.offset(dx,0,dz),bad==='base'?'stone':'end_stone')
  p.x+=dx;p.z+=dz
  if(bad==='carried')p.ride={}
  p.air=bad==='air'
  const pearl={id:'minecraft:ender_pearl',getOwner:()=>bad==='other'?q:p,isAlive:()=>bad!=='cancel',isRemoved:()=>!!pearl.removed,
    x:0.5,y:0.9,z:bad==='miss'?3.1:0.65}
  if(bad!=='walk')emit('spawned',{entity:pearl})
  p.tick(3)
  if(bad==='move'){p.x-=5;p.tick()}
  if(bad==='late')p.tick(70)
  if(bad==='damaged')set(a.offset(2,0,0),'air')
  pearl.removed=true
  if(bad!=='redirect'){p.x=0.5;p.z=bad==='outside'?3.5:0.55}
  p.tick(3)
  const spot=bad==='off'?a.offset(1,1,0):a.above()
  set(spot,'red_carpet',{},bad==='moss'?[]:['minecraft:wool_carpets'])
  const who=bad==='stampOther'?q:p
  who.at(spot,'placed')
  if(bad==='removed')set(spot,'air')
  p.tick()
  assert.deepEqual(q.earned,[])
  return p.earned
}
for(const dir of [1,-1]){
  assert.deepEqual(run(dir),steps)
  const fail=[['closed','rim','missing'],['air','other','base','short','carried','cancel','walk'],
    ['move','late','miss','outside','redirect','damaged'],['stampOther','moss','off','removed']]
  fail.forEach((keys,n)=>{for(const key of keys)assert.deepEqual(run(dir,key),steps.slice(0,n),key)})
}
console.log('Pearlpost: runway, owner, flight, redirected and missed pearls, actual landing, personal stamp OK')

// 站在靶心的测试玩家只在落地后收到前进输入。其他物品与载具不受影响。
{
  const handlers=[]
  require('node:vm').runInNewContext(require('node:fs').readFileSync('tools/ci/everlit_ci_screens.js','utf8'),{
    Java:{loadClass:()=>({})},global:{},ForgeEvents:{onEvent:(key,fn)=>{if(key.endsWith('MovementInputUpdateEvent'))handlers.push(fn)}}
  })
  for(const tagged of [true,false])for(const riding of [true,false])for(const id of ['stick','iron_ingot']){
    const key=tagged?'everlit_ci_clear_stamp':'everlit_ci_clear_stamp_stop'
    const p={getVehicle:()=>riding?{}:null,getMainHandItem:()=>({id:'minecraft:'+id,getHoverName:()=>({getString:()=>key})})}
    const input={up:false,forwardImpulse:0}
    handlers.forEach(fn=>fn({getEntity:()=>p,getInput:()=>input}))
    const go=tagged&&!riding&&id==='stick'
    assert.deepEqual(input,{up:go,forwardImpulse:go?1:0})
  }
}
