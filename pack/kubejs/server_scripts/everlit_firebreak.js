// 正中石头的顶面是水瓶靶。两侧各一堆营火，只有一边垫干草块。
function everlitFireState(level,s) {
  if (String(level.getBlock(s.at).id)!='minecraft:stone') return -1
  var result=0
  for (var i=0;i<2;i++) {
    var a=i==0?s.smoke:s.plain
    if (!level.isLoaded(a)) return -1
    var b=level.getBlock(a), base=String(level.getBlock(a.below()).id)
    if (String(b.id)!='minecraft:campfire' || String(b.properties.get('waterlogged'))!='false' ||
        String(b.properties.get('signal_fire'))!=(i==0?'true':'false') ||
        base!=(i==0?'minecraft:hay_block':'minecraft:stone')) return -1
    if (String(b.properties.get('lit'))=='true') result+=i==0?1:2
  }
  return result
}
var everlitFire = global.everlitTrail('firebreak','3E4B68A7465F99EC','0F568A09C16B5C46',['pair','cast','douse','signal'],function(p,s) {
  var lit=everlitFireState(p.level,s)
  if (s.step==1) {
    if (lit!=3) return everlitFire.stop(p)
    if (!s.bottle) return
    if (!s.bottle.isAlive()) { s.bottle=null; return }
    everlitFire.pass(p,s,'cast')
  } else if (s.step==2) {
    var v=s.bottle
    if (++s.clock>40 || lit<0) return everlitFire.stop(p)
    if (!v.isRemoved()) {
      if (lit!=3) everlitFire.stop(p)
      return
    }
    var dx=v.x-s.at.getX()-0.5, dz=v.z-s.at.getZ()-0.5, h=v.y-s.at.getY()
    s.bottle=null
    // 飞行最后一刻的坐标略过命中面。还须同一刻目击两边由亮变灭。
    if (lit!=0 || Math.abs(dx)>0.75 || Math.abs(dz)>0.75 || h<0.25 || h>1.4) return everlitFire.stop(p)
    everlitFire.pass(p,s,'douse')
  } else {
    var relight=s.spark
    s.spark=false
    if (lit==1 && relight) everlitFire.pass(p,s,'signal')
    else if (lit!=0) everlitFire.stop(p)
  }
})
BlockEvents.rightClicked('minecraft:stone',function(e) {
  var p=e.player, a=e.block.getPos()
  if (p.level.isClientSide() || String(e.hand)!='MAIN_HAND' || String(e.item.id)!='minecraft:charcoal' ||
      !p.isShiftKeyDown() || p.getVehicle() || !p.level.isLoaded(a.above()) ||
      String(p.level.getBlock(a.above()).id)!='minecraft:air') return
  for (var dir=0;dir<4;dir++) {
    var x=[1,-1,0,0][dir], z=[0,0,1,-1][dir]
    var s={at:a,smoke:a.offset(x,1,z),plain:a.offset(-x,1,-z),clock:0}
    if (everlitFireState(p.level,s)==3 && everlitFire.begin(p,s)) {
      everlitFire.pass(p,s,'pair')
      e.cancel()
      return
    }
  }
})
EntityEvents.spawned('minecraft:potion',function(e) {
  var v=e.entity, p=v.getOwner()
  if (!p || String(p.type)!='minecraft:player') return
  var s=everlitFire.get(p)
  if (!s || s.step!=1 || s.bottle || p.getVehicle()) return
  var stack=v.getItem(), tag=stack.nbt
  var x=p.x-s.at.getX()-0.5, z=p.z-s.at.getZ()-0.5, r=x*x+z*z
  if (r<9 || r>36 || Math.abs(p.y-s.at.getY()-1)>0.25 || String(stack.id)!='minecraft:splash_potion' ||
      !tag || String(tag.getString('Potion'))!='minecraft:water' || tag.contains('CustomPotionEffects')) return everlitFire.tell(p,'aim')
  s.bottle=v
})
BlockEvents.rightClicked('minecraft:campfire',function(e) {
  var s=everlitFire.get(e.player)
  if (s && s.step==3 && s.smoke.equals(e.block.getPos()) && String(e.hand)=='MAIN_HAND' &&
      String(e.item.id)=='minecraft:flint_and_steel') s.spark=true
})
