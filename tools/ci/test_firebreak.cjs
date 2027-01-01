const {scene,Pos,assert}=require('./trail_fixture.cjs')
const steps=['pair','cast','douse','signal']
function run(dx,dz,bad=''){
  const {p,q,emit,item,missing,get,set}=scene('firebreak','3E4B68A7465F99EC','0F568A09C16B5C46',steps)
  const a=new Pos(0,0,0),h=a.offset(dx,1,dz),s=a.offset(-dx,1,-dz)
  set(a,'stone')
  set(h.below(),bad==='hay'?'stone':'hay_block')
  set(s.below(),'stone')
  const fire=(at,lit)=>set(at,'campfire',{signal_fire:at===h,lit,waterlogged:false})
  fire(h,true);fire(s,bad!=='one')
  if(bad==='missing')missing.add(h.key())
  p.shift=true
  let cancelled=false
  emit('rightClicked',{player:p,hand:'MAIN_HAND',item:item(bad==='tool'?'stick':'charcoal'),block:get(a),cancel:()=>{cancelled=true}})
  assert.equal(cancelled,!!p.earned.length)
  missing.clear()
  p.shift=false;p.z=bad==='near'?2:bad==='far'?8:-3.5
  const obj={id:'minecraft:potion',x:0.5,y:0.95,z:bad==='miss'?2:0.43,getOwner:()=>bad==='other'?q:p,
    getItem:()=>({id:bad==='lingering'?'minecraft:lingering_potion':'minecraft:splash_potion',
      nbt:{getString:k=>bad==='wrong'?'minecraft:swiftness':'minecraft:water',contains:k=>bad==='custom'}}),
    isAlive:()=>bad!=='cancel',isRemoved:()=>!!obj.done}
  emit('spawned',{entity:obj})
  p.tick(bad==='timeout'?50:4)
  if(bad==='early'){fire(h,false);fire(s,false);p.tick()}
  obj.done=true
  fire(h,false);fire(s,bad==='partial')
  p.tick(2)
  const user=bad==='ally'?q:p
  user.at(h,'rightClicked',item('flint_and_steel'))
  if(bad==='late')p.tick()
  fire(h,bad!=='swap')
  fire(s,bad==='swap'||bad==='both')
  p.tick()
  assert.deepEqual(q.earned,[])
  return p.earned
}
for(const pair of [[1,0],[-1,0],[0,1],[0,-1]]){
  assert.deepEqual(run(...pair),steps)
  const reject=[['tool','hay','one','missing'],['other','near','far','lingering','wrong','custom','cancel'],['timeout','early','partial','miss'],['swap','both','ally','late']]
  reject.forEach((keys,i)=>{for(const key of keys)assert.deepEqual(run(...pair,key),steps.slice(0,i),key)})
}
console.log('Firebreak: 4 axes, water potion owner, impact timing, both out, only hay relit OK')
