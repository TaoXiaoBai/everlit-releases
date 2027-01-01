const {scene,Pos,assert}=require('./trail_fixture.cjs')
const steps=['basin','fill','rinse','fly']
function run(bad='',wall=false){
  const {p,q,emit,item,set,get,level,missing}=scene('washflag','390FC9D58989DBE2','5004798E69F99D7A',steps)
  const a=new Pos(0,1,0),b=a.offset(bad==='far'?7:6,0,0)
  const bottom=['bs',14],top=['ts',11],other=['bo',3]
  const tag=rows=>({getList:(name,n)=>{
    assert.equal(name,'Patterns');assert.equal(n,10)
    return {size:()=>rows.length,getCompound:i=>({getString:k=>k==='Pattern'?rows[i][0]:'',getInt:k=>k==='Color'?rows[i][1]:-1})}
  }})
  const flag=(rows,name='white',count=1)=>({...item(name+'_banner',count),getTagElement:k=>k==='BlockEntityTag'?tag(rows):null})
  set(a,'cauldron')
  p.locked=bad==='locked';p.shift=bad!=='standing'
  const current=flag(bad==='blank'?[]:bad==='one'?[bottom]:bad==='three'?[bottom,top,other]:[bottom,top],'white',bad==='stack'?2:1)
  let cancelled=false
  emit('rightClicked',{player:p,block:get(a),item:current,hand:'MAIN_HAND',cancel:()=>{cancelled=true}})
  assert.equal(cancelled,p.earned.length===1)
  p.shift=false
  const pour=bad==='otherFill'?q:p
  pour.at(a,'rightClicked',item(bad==='rain'?'potion':'water_bucket'))
  if(bad==='cancelFill')p.tick()
  pour.main=item('bucket')
  set(a,'water_cauldron',{level:bad==='part'?1:3});p.tick()
  const actor=bad==='otherWash'?q:p
  actor.at(a,'rightClicked',bad==='swap'?flag([bottom,other]):bad==='swapDye'?flag([['bs',0],top]):current)
  if(bad==='cancelWash')p.tick()
  actor.main=flag([bad==='under'?other:bottom])
  set(a,'water_cauldron',{level:bad==='drain'?1:2});p.tick()
  if(bad==='leave')p.leave()
  set(b,(bad==='base'?'red':'white')+(wall?'_wall':'')+'_banner')
  level.getBlockEntity=pos=>{assert.ok(pos.equals(b));return {saveWithoutMetadata:()=>tag(bad==='empty'?[]:bad==='dye'?[['bs',11]]:bad==='mark'?[['ts',14]]:[bottom])}}
  const raise=bad==='otherPlace'?q:p
  raise.at(b,'placed')
  if(bad==='unload')missing.add(b.key())
  if(bad==='remove')set(b,'air')
  p.tick(2)
  assert.deepEqual(q.earned,[])
  return p.earned
}
for(const wall of [true,false]){
  assert.deepEqual(run('',wall),steps)
  const reject=[['blank','one','three','stack','locked','standing'],['rain','part','otherFill','cancelFill'],
    ['otherWash','cancelWash','swap','swapDye','under','drain'],['base','empty','dye','mark','otherPlace','remove','leave','far','unload']]
  reject.forEach((keys,n)=>{for(const key of keys)assert.deepEqual(run(key,wall),steps.slice(0,n),key)})
}
console.log('Washflag: both mounts, 2 layers, water changes, real base/dyes, ownership, interruption OK')
