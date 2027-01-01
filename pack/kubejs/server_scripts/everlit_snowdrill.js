// 石头上只铺一格细雪。检查脚下的实际高度，不要求积累冰冻值。
function everlitSnowBoots(p) {
  return p.getItemBySlot(Java.loadClass('net.minecraft.world.entity.EquipmentSlot').FEET)
}
function everlitSnowStrip(level,s) {
  if (String(level.getBlock(s.at).id)!='minecraft:polished_andesite') return false
  for (var i=1;i<=6;i++) {
    var floor=s.at.offset(i*s.dx,0,i*s.dz)
    if (!level.isLoaded(floor)) return false
    if (i==6) return String(level.getBlock(floor.above()).id)=='minecraft:polished_andesite'
    if (String(level.getBlock(floor).id)!='minecraft:stone' ||
        String(level.getBlock(floor.above()).id)!='minecraft:powder_snow') return false
  }
  return false
}
var everlitSnow=global.everlitTrail('snowdrill','7F526B158B0B5C12','56E8A87199AC149A',['bay','sink','climb','cross'],function(p,s) {
  if (p.getVehicle() || p.isFallFlying() || p.getAbilities().flying || !everlitSnowStrip(p.level,s)) return everlitSnow.stop(p)
  var dx=Math.floor(p.x)-s.at.getX(), dz=Math.floor(p.z)-s.at.getZ()
  var h=p.y-s.at.getY(), n=dx*s.dx+dz*s.dz
  var boots=everlitSnowBoots(p), leather=String(boots.id)=='minecraft:leather_boots'
  if (dx*s.dz!=dz*s.dx || n<0 || n>6) return everlitSnow.stop(p)
  if (s.step==1) {
    if (!boots.isEmpty() || n>1) return everlitSnow.stop(p)
    if (n==1 && Math.abs(h-1)<0.06 && p.isInPowderSnow) everlitSnow.pass(p,s,'sink')
  } else if (s.step==2) {
    if (n!=1 || (!boots.isEmpty() && !leather)) return everlitSnow.stop(p)
    if (leather && h<1.85) s.worn=true
    if (s.worn && leather && Math.abs(h-2)<0.04 && p.onGround()) {
      s.last=1
      everlitSnow.pass(p,s,'climb')
    }
  } else {
    if (!leather || n<s.last || n>s.last+1 || !p.onGround() || Math.abs(h-2)>0.05) return everlitSnow.stop(p)
    s.last=n
    if (n==6) everlitSnow.pass(p,s,'cross')
  }
})
BlockEvents.rightClicked('minecraft:polished_andesite',function(e) {
  var p=e.player, a=e.block.getPos()
  if (p.level.isClientSide() || String(e.hand)!='MAIN_HAND' || String(e.item.id)!='minecraft:leather_boots' ||
      !p.isShiftKeyDown() || p.getVehicle() || !everlitSnow.canStart(p)) return
  if (everlitSnowBoots(p).isEmpty() && Math.abs(p.y-a.getY()-1)<0.06 &&
      Math.floor(p.x)==a.getX() && Math.floor(p.z)==a.getZ()) {
    for (var dir=0;dir<4;dir++) {
      var s={at:a,dx:[1,-1,0,0][dir],dz:[0,0,1,-1][dir]}
      if (everlitSnowStrip(p.level,s) && everlitSnow.begin(p,s)) {
        everlitSnow.pass(p,s,'bay')
        e.cancel()
        return
      }
    }
  }
  everlitSnow.tell(p,'line')
})
