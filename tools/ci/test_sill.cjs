const {scene,Pos,assert}=require('./trail_fixture.cjs')
const steps=['beam','trim','pot','bloom']
function run(axis='x',bad='',flower='poppy'){
  const {p,q,set,missing,item,level}=scene('sill','16FA3D5B097B1459','716413F224D79D3A',steps)
  const a=new Pos(0,1,0),d=axis==='x'?[1,0,0]:[0,0,1],ax={axis}
  const post=a.offset(...d)
  for(const i of [-1,1])for(const h of [0,1])set(a.offset(i*d[0],h,i*d[2]),'oak_log',{axis:'y'})
  if(bad==='post')set(post.above(),'oak_log',{axis:'x'})
  if(bad==='unloaded')missing.add(post.key())
  if(bad==='world')level.dimension='minecraft:the_nether'
  p[bad]=true
  set(a,'oak_log',bad==='vertical'?{axis:'y'}:ax)
  p.at(a,'placed')
  if(bad==='cancel')set(a,'air')
  p.tick()
  if(bad==='disconnect')p.leave()
  if(bad==='timeout')p.tick(4801)
  if(bad==='far'){p.x=20;p.tick()}
  if(bad==='changed')set(post,'air')
  const axe=item('stone_axe',1,['minecraft:axes'])
  const actor=bad==='other'?q:p
  actor.at(a,'rightClicked',bad==='wrong'?item('apple'):axe,bad==='off'?'OFF_HAND':'MAIN_HAND')
  if(bad==='stale')p.tick()
  set(a,'stripped_oak_log',ax);p.tick()
  set(a.above(),'flower_pot')
  if(bad!=='auto')p.at(a.above(),'placed')
  p.tick()
  p.at(a.above(),'rightClicked',item(flower))
  if(bad==='cancelFlower')p.tick()
  set(a.above(),bad==='switch'?'potted_fern':'potted_'+flower)
  p.tick(2)
  assert.deepEqual(q.earned,[])
  return p.earned
}
for(const axis of ['x','z'])for(const f of ['poppy','dandelion'])assert.deepEqual(run(axis,'',f),steps)
for(const k of ['noTeam','locked','world','creative','spectator','dead','post','unloaded','vertical','cancel'])
  assert.deepEqual(run('x',k),[],k)
for(const k of ['disconnect','timeout','far','changed','other','wrong','off','stale'])assert.deepEqual(run('z',k),steps.slice(0,1),k)
assert.deepEqual(run('x','auto'),steps.slice(0,2))
for(const k of ['cancelFlower','switch'])assert.deepEqual(run('z',k),steps.slice(0,3))
assert.deepEqual(run('x','','fern'),steps.slice(0,3))
console.log('Sill: both axes, posts, both flowers, ownership, interruptions and cancelled actions OK')
