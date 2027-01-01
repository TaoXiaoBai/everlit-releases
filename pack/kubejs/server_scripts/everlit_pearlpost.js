// 只读落地结果，不取消珍珠事件、不改伤害也不替玩家传送。
function everlitPostTarget(level,a,open) {
  for (var x=-2;x<=2;x++) for (var z=-2;z<=2;z++) {
    var cell=a.offset(x,0,z)
    if (!level.isLoaded(cell)) return false
    var id=Math.max(Math.abs(x),Math.abs(z))==2?'minecraft:end_stone':'minecraft:purpur_block'
    if (String(level.getBlock(cell).id)!=id) return false
    if (open && (!level.getBlockState(cell.above()).isAir() || !level.getBlockState(cell.above(2)).isAir())) return false
  }
  return true
}

var everlitPost=global.everlitTrail('pearlpost','0984CE765C31F35E','6B08441E2D9AB83D',['pad','throw','land','stamp'],function(p,s) {
  var a=s.at, pearl=s.pearl
  if (p.getVehicle()) return everlitPost.stop(p)
  if (s.step==1 && pearl) {
    if (!pearl.isAlive()) { s.pearl=null;return }
    everlitPost.pass(p,s,'throw')
  } else if (s.step==2) {
    if (++s.air>65) return everlitPost.stop(p)
    if (!pearl.isRemoved()) {
      // 飞行期间走到靶边不算投递。
      var lx=p.x-s.fromX, lz=p.z-s.fromZ
      if (lx*lx+lz*lz>9) everlitPost.stop(p)
      return
    }
    var x=Math.floor(p.x)-a.getX(), z=Math.floor(p.z)-a.getZ()
    var dx=pearl.x-p.x, dz=pearl.z-p.z
    if (Math.abs(x)>2 || Math.abs(z)>2 || dx*dx+dz*dz>4 ||
        Math.abs(pearl.y-a.getY()-1)>1 || Math.abs(p.y-a.getY()-1)>1 ||
        !everlitPostTarget(p.level,a,true)) return everlitPost.stop(p)
    s.pearl=null
    everlitPost.pass(p,s,'land')
  } else if (s.step==3 && s.mark) {
    s.mark=false
    if (p.level.getBlock(a.above()).hasTag('minecraft:wool_carpets') && everlitPostTarget(p.level,a,false))
      everlitPost.pass(p,s,'stamp')
  }
})
BlockEvents.rightClicked('minecraft:purpur_block',function(e) {
  var p=e.player, a=e.block.getPos()
  if (p.level.isClientSide() || String(e.hand)!='MAIN_HAND' || String(e.item.id)!='minecraft:feather' ||
      !p.isShiftKeyDown() || p.getVehicle() || !everlitPost.canStart(p)) return
  if (!everlitPostTarget(p.level,a,true)) return everlitPost.tell(p,'shape')
  var s={at:a,range:18,air:0}
  if (everlitPost.begin(p,s)) {
    everlitPost.pass(p,s,'pad')
    e.cancel()
  }
})
EntityEvents.spawned('minecraft:ender_pearl',function(e) {
  var v=e.entity,p=v.getOwner()
  if (!p || String(p.type)!='minecraft:player') return
  var s=everlitPost.get(p)
  if (!s || s.step!=1 || s.pearl || p.getVehicle()) return
  var x=Math.floor(p.x)-s.at.getX(),z=Math.floor(p.z)-s.at.getZ(),spot=s.at.offset(x,0,z)
  if (!p.onGround() || Math.abs(p.y-s.at.getY()-1)>0.05 || x*z!=0 || Math.abs(x+z)!=12 ||
      !p.level.isLoaded(spot) || String(p.level.getBlock(spot).id)!='minecraft:end_stone') return everlitPost.tell(p,'from')
  s.pearl=v
  s.fromX=p.x
  s.fromZ=p.z
})
BlockEvents.placed(function(e) {
  var s=everlitPost.get(e.player)
  if (s && s.step==3 && e.block.getPos().equals(s.at.above()) && e.block.hasTag('minecraft:wool_carpets')) s.mark=true
})
