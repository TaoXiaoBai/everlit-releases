// 不取书页字符串、标题或作者。现场只保留物品类型、页数、位置和交互阶段。
function everlitPageCount(stack) {
  if (!stack || stack.isEmpty()) return 0
  var id=String(stack.id)
  if (id!='minecraft:writable_book' && id!='minecraft:written_book') return 0
  var tag=stack.nbt
  return tag ? tag.getList('pages',8).size() : 0
}
function everlitPageMatches(book,s) {
  return String(book.id)==s.kind && everlitPageCount(book)==s.pages
}
function everlitPageCopies(p,s) {
  var inv=p.getInventory(), count=0
  for (var i=0;i<inv.getContainerSize();i++) {
    var item=inv.getItem(i)
    if (everlitPageMatches(item,s)) count+=item.getCount()
  }
  return count
}
function everlitPageLamp(level,a) {
  for (var i=0;i<4;i++) {
    var b=a.offset([1,-1,0,0][i],0,[0,0,1,-1][i])
    if (level.isLoaded(b) && String(level.getBlock(b).id)=='minecraft:lantern') return true
  }
  return false
}
function everlitPageSolo(p,menu,Menu) {
  var people=p.server.players, desk=menu.slots.get(0).container
  for (var i=0;i<people.size();i++) {
    var peer=people.get(i)
    if (String(peer.uuid)==String(p.uuid)) continue
    var other=peer.containerMenu
    if (other instanceof Menu && desk.equals(other.slots.get(0).container)) return false
  }
  return true
}
function everlitPageSlots(be) {
  var mask=0
  for (var i=0;i<6;i++) if (!be.getItem(i).isEmpty()) mask+=1<<i
  return mask
}

var everlitPages=global.everlitTrail('lastpage','3E74BA9EF6F543A9','0DDD2178F20523B1',['desk','open','turn','shelve'],function(p,s) {
  var level=p.level,a=s.at
  if (String(level.getBlock(a).id)!='minecraft:lectern' || !everlitPageLamp(level,a)) return everlitPages.stop(p)
  var desk=level.getBlockEntity(a)
  if (!desk) return everlitPages.stop(p)
  if (s.step==3 && s.taken) {
    var b=s.shelf
    s.shelf=null
    if (!b || !level.isLoaded(b) || String(level.getBlock(b).id)!='minecraft:chiseled_bookshelf') return
    var shelf=level.getBlockEntity(b)
    if (!shelf) return
    var index=shelf.getLastInteractedSlot()
    if (index>=0 && index<6 && everlitPageSlots(shelf)-s.mask==(1<<index) &&
        everlitPageMatches(shelf.getItem(index),s) && everlitPageCopies(p,s)==s.copies-1) everlitPages.pass(p,s,'shelve')
    return
  }
  if (s.step==3 && !desk.hasBook()) {
    if (!s.reading || everlitPageCopies(p,s)!=s.copies+1) return everlitPages.stop(p)
    s.taken=true
    return
  }
  if (!desk.hasBook() || !everlitPageMatches(desk.getBook(),s)) return everlitPages.stop(p)
  if (!s.step) {
    everlitPages.pass(p,s,'desk')
    return
  }
  var Menu=Java.loadClass('net.minecraft.world.inventory.LecternMenu'), menu=p.containerMenu
  var opened=s.clicked
  s.clicked=false
  if (!(menu instanceof Menu) || !menu.stillValid(p) || !desk.getBook().equals(menu.getBook())) {
    s.reading=false
    s.waiting=false
    return
  }
  if (!everlitPageSolo(p,menu,Menu)) {
    if (s.reading || opened) everlitPages.tell(p,'alone')
    s.reading=false
    s.shared=true
    return
  }
  var page=desk.getPage()
  if (opened) s.waiting=true
  if (page==0 && (s.waiting || s.shared)) {
    s.reading=true
    s.shared=false
    if (s.step==1) everlitPages.pass(p,s,'open')
  }
  if (s.step==2 && s.reading && page==s.pages-1 && menu.getPage()==page) {
    s.copies=everlitPageCopies(p,s)
    everlitPages.pass(p,s,'turn')
  }
  if (s.step==3 && opened) s.reading=true
})

BlockEvents.rightClicked('minecraft:lectern',function(e) {
  var p=e.player
  if (p.level.isClientSide() || String(e.hand)!='MAIN_HAND') return
  var a=e.block.getPos(), s=everlitPages.get(p)
  if (s && s.at.equals(a) && e.item.isEmpty()) {
    s.clicked=true
    return
  }
  var n=everlitPageCount(e.item)
  if (n<2 || !everlitPageLamp(p.level,a)) return
  var desk=p.level.getBlockEntity(a)
  if (desk && !desk.hasBook()) everlitPages.begin(p,{at:a,kind:String(e.item.id),pages:n})
})
BlockEvents.rightClicked('minecraft:chiseled_bookshelf',function(e) {
  var p=e.player, s=everlitPages.get(p)
  if (!s || !s.taken || String(e.hand)!='MAIN_HAND' || !everlitPageMatches(e.item,s)) return
  var b=e.block.getPos(),x=b.getX()-s.at.getX(),y=b.getY()-s.at.getY(),z=b.getZ()-s.at.getZ()
  if (x*x+y*y+z*z>16) return everlitPages.tell(p,'nearby')
  var shelf=p.level.getBlockEntity(b)
  if (shelf) {
    s.shelf=b
    s.mask=everlitPageSlots(shelf)
    s.copies=everlitPageCopies(p,s)
  }
})
