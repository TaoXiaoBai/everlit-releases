const {scene,Pos,assert}=require('./trail_fixture.cjs')
const steps=['foot','lift','ride','step']
function run(bad='',deck='glass'){
  const {p,q,set,get,emit,item,missing}=scene('upwell','5B474B6C691EF51B','3C217AAC5A460B18',steps)
  const a=new Pos(0,1,0)
  set(a,'stone')
  for(let i=1;i<6;i++)set(a.above(i),'water',{level:i===4&&bad==='flow'?2:0})
  if(bad==='missing')missing.add(a.above(3).key())
  p.shift=true
  let cancelled=false
  emit('rightClicked',{player:p,block:get(a),item:bad==='tool'?item('stick'):item('stone_pickaxe',1,['minecraft:pickaxes']),hand:'MAIN_HAND',cancel:()=>{cancelled=true}})
  assert.equal(cancelled,!!p.earned.length)
  p.shift=false;p.z=-1.5;p.y=2
  set(a,'air');p.tick(2)
  set(a,'soul_sand');(bad==='other'?q:p).at(a,'placed')
  if(bad==='cancel'){set(a,'water');p.tick();set(a,'soul_sand')}
  for(let i=1;i<6;i++){
    set(a.above(i),'bubble_column',{drag:i===3&&bad==='down'})
    p.tick()
    if(i<5)assert.ok(!p.earned.includes('lift'))
  }
  if(bad==='break')set(a.above(3),'water',{level:0})
  if(bad==='riding')p.ride={}
  p.z=0.5
  for(const dy of [1,1.1,1.3,1.8,2.5,3.2,3.9,4.6,5.3,5.7,6.25]){
    if(bad==='jump'&&dy>1.1&&dy<5.7)continue
    if(bad==='top'&&dy<4)continue
    p.y=1+dy
    p.x=bad==='out'&&dy===3.2?1.1:0.5
    p.air=true
    p.tick()
  }
  const far=bad==='far'?3:2
  set(a.offset(far,5,0),deck)
  p.y=bad==='below'?6:7;p.x=far+0.5;p.air=bad==='jumpPast'
  p.tick()
  assert.deepEqual(q.earned,[])
  return p.earned
}
for(const d of ['glass','stone'])assert.deepEqual(run('',d),steps)
for(const [i,keys]of [['tool','flow','missing'],['down','other','cancel'],['break','jump','top','out','riding'],['below','far','jumpPast']].entries()){
  for(const k of keys)assert.deepEqual(run(k),steps.slice(0,i),k)
}
assert.deepEqual(run('','dirt'),steps.slice(0,3))
console.log('Upwell: five sources, sole builder, column direction, continuous ride, landed on deck OK')
