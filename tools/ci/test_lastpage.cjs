const {scene,Pos,assert}=require('./trail_fixture.cjs')
const steps=['desk','open','turn','shelve']
function run(bad='',type='writable_book'){
  class Menu{
    constructor(desk){
      this.slots={get:i=>({container:desk})}
      this.getBook=()=>desk.getBook()
      this.getPage=()=>desk.getPage()
      this.stillValid=()=>true
    }
  }
  const {p,q,level,set,item}=scene('lastpage','3E74BA9EF6F543A9','0DDD2178F20523B1',steps,{'net.minecraft.world.inventory.LecternMenu':Menu})
  const a=new Pos(0,1,0),b=a.offset(bad==='far'?5:3,0,0)
  set(a,'lectern');set(b,'chiseled_bookshelf')
  if(bad!=='dark')set(a.offset(0,0,-1),'lantern')
  const empty=item('air')
  // 仅读页数。尝试取正文或作者字段就会失败。
  function make(n,id=type){
    return {...item(id),equals(other){return other===this},
      nbt:{getList:(name,kind)=>{assert.equal(name,'pages');assert.equal(kind,8);return{size:()=>n}}}}
  }
  const book=make(bad==='one'?1:3)
  let held=empty,stored=empty,onDesk=empty,page=0
  const desk={getBook:()=>onDesk,hasBook:()=>onDesk!==empty,getPage:()=>page,equals:o=>o===desk}
  const shelf={getItem:i=>i===4?stored:empty,getLastInteractedSlot:()=>4}
  level.getBlockEntity=u=>u.equals(a)?desk:shelf
  p.getInventory=()=>({getContainerSize:()=>1,getItem:()=>held})
  p.server.players={size:()=>2,get:i=>[p,q][i]}
  p.at(a,'rightClicked',book)
  if(bad!=='cancel')onDesk=book
  p.tick()
  if(bad==='leave')p.leave()
  if(bad==='light')set(a.offset(0,0,-1),'air')
  if(bad!=='other')p.at(a,'rightClicked',empty)
  const m=bad==='wrong'?new Menu({...desk,getBook:()=>make(3)}):new Menu(desk)
  p.containerMenu=m;p.tick()
  if(bad==='share'||bad==='wait')q.containerMenu=new Menu(desk)
  if(bad==='close')p.containerMenu=null
  page=1;p.tick()
  assert.ok(!p.earned.includes('turn'))
  if(bad==='wait'){q.containerMenu=null;page=0;p.tick()}
  if(bad!=='short')page=2
  p.tick()
  onDesk=empty
  if(bad!=='taken')held=book
  p.containerMenu=null
  p.tick()
  const stack=bad==='replace'?make(2):held
  const who=bad==='shelfOther'?q:p
  who.at(b,'rightClicked',stack)
  if(bad==='notPlaced')p.tick()
  stored=stack
  if(bad!=='ghost')held=empty
  p.tick(2)
  assert.deepEqual(q.earned,[])
  return p.earned
}
for(const kind of ['writable_book','written_book']){
  for(const k of ['','wait'])assert.deepEqual(run(k,kind),steps)
  const fail=[['dark','one','cancel'],['leave','light','other','wrong'],['share','close','short'],['far','replace','taken','shelfOther','ghost','notPlaced']]
  fail.forEach((keys,n)=>{for(const k of keys)assert.deepEqual(run(k,kind),steps.slice(0,n),k)})
}
console.log('Lastpage: unsigned and signed, correct desk, solo turn, return, actual shelf insertion, no page text read OK')
