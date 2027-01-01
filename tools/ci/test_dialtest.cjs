const {scene,Pos,assert}=require('./trail_fixture.cjs')
const steps=['blank','one','half','full']
function run(dx,dz,bad=''){
  const {p,q,set,emit,level,item,entities,missing}=scene('dialtest','0AF0C4E3F3EE82DD','781DB55A0F7D388F',steps)
  const a=new Pos(0,1,0), c=a.offset(dx,0,dz)
  const face=dx===1?'west':dx===-1?'east':dz===1?'north':'south'
  set(a,bad==='support'?'oak_log':'stone')
  set(c,'comparator',{facing:bad==='reverse'?'up':face,mode:bad==='mode'?'subtract':'compare'})
  if(bad==='unloaded')missing.add(a.offset(9*dx,0,9*dz).key())
  let v=0,power=0,blank=false
  function line(n){
    power=n
    for(let i=0;i<8;i++){
      const w=a.offset((i+2)*dx,0,(i+2)*dz)
      set(w,'redstone_wire',{power:i===5&&(bad==='leak'||bad==='boost'&&n===8)?15:Math.max(0,n-i)})
    }
  }
  line(0)
  level.getBlockEntity=u=>{assert.ok(u.equals(c));return{getOutputSignal:()=>bad==='noComp'&&power?0:power}}
  const frame={x:0.5-dx*0.53125,y:1.5,z:0.5-dz*0.53125,type:'minecraft:item_frame',uuid:'dial',isAlive:()=>true,
    getAnalogOutput:()=>v,getRotation:()=>v-1,getItem:()=>item(bad==='wrong'?'iron_ingot':'stick')}
  entities.set('dial',frame)
  function click(actor){emit('entityInteracted',{player:actor,hand:'MAIN_HAND',item:item('stick'),target:frame,cancel:()=>{blank=true}})}
  p.shift=true;click(p);p.shift=false
  assert.equal(blank,!!p.earned.length)
  for(let i=1;i<=8;i++){
    click(i===4&&bad==='other'?q:p)
    if(bad==='stale'&&i===2)p.tick()
    if(bad==='replace'&&i===6)entities.delete('dial')
    v=i;p.tick(2);line(i)
    if(i===1||i===4||i===8)assert.ok(!p.earned.includes(i===1?'one':i===4?'half':'full'))
    p.tick(5)
  }
  assert.deepEqual(q.earned,[])
  return p.earned
}
for(const pair of [[1,0],[-1,0],[0,1],[0,-1]]){
  assert.deepEqual(run(...pair),steps)
  const failures=[['support','leak','unloaded','reverse','mode'],['wrong','noComp'],['other','stale'],['replace','boost']]
  failures.forEach((keys,n)=>{for(const k of keys)assert.deepEqual(run(...pair,k),steps.slice(0,n),k)})
}
console.log('Dial: four faces, real delay, owner, rotation, full attenuation, no bypass, replacement OK')
