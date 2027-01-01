// 认五层静水，换底后等游戏自己把每一层变成上升气泡。途中不替玩家施力。
function everlitWellColumn(level,at,up) {
  for (var i=1; i<=5; i++) {
    var pos=at.above(i)
    if (!level.isLoaded(pos)) return false
    var cell=level.getBlock(pos)
    if (up) {
      if (String(cell.id)!='minecraft:bubble_column' || String(cell.properties.get('drag'))!='false') return false
    } else if (String(cell.id)!='minecraft:water' || String(cell.properties.get('level'))!='0') return false
  }
  return true
}
var everlitWell = global.everlitTrail('upwell','5B474B6C691EF51B','3C217AAC5A460B18',['foot','lift','ride','step'],function(p,s) {
  var a=s.at, level=p.level, base=String(level.getBlock(a).id)
  if (p.getVehicle()) return everlitWell.stop(p)
  if (s.step==1) {
    if (base!='minecraft:soul_sand') {
      s.set=false
      if (base!='minecraft:stone' && base!='minecraft:air' && base!='minecraft:water') everlitWell.stop(p)
      return
    }
    if (!s.set) return everlitWell.stop(p)
    if (everlitWellColumn(level,a,true)) everlitWell.pass(p,s,'lift')
    return
  }
  if (base!='minecraft:soul_sand' || !everlitWellColumn(level,a,true)) return everlitWell.stop(p)
  var x=Math.floor(p.x)-a.getX(), z=Math.floor(p.z)-a.getZ(), h=p.y-a.getY()
  if (s.step==2) {
    if (x || z || (s.last!=null && (h < s.last-0.25 || h > s.last+1.3))) {
      if (s.last!=null) everlitWell.tell(p,'again')
      s.last=null
      s.middle=false
      return
    }
    if (s.last==null && (h<0.75 || h>1.99)) return
    s.last=h
    if (h>=2.3 && h<=4) s.middle=true
    if (h>=5.35 && s.middle) everlitWell.pass(p,s,'ride')
  } else if (p.onGround() && Math.abs(h-6)<0.04 && x*x+z*z>0 && x*x+z*z<=4) {
    var floor=a.offset(x,5,z)
    if (!level.isLoaded(floor)) return
    var id=String(level.getBlock(floor).id)
    if (id=='minecraft:stone' || id=='minecraft:glass') everlitWell.pass(p,s,'step')
  }
})
BlockEvents.rightClicked('minecraft:stone',function(e) {
  var p=e.player
  if (p.level.isClientSide() || String(e.hand)!='MAIN_HAND' || !e.item.hasTag('minecraft:pickaxes') ||
      !p.isShiftKeyDown() || p.getVehicle()) return
  var a=e.block.getPos()
  if (!p.level.isLoaded(a.above()) || String(p.level.getBlock(a.above()).id)!='minecraft:water') return
  if (!everlitWellColumn(p.level,a,false)) {
    if (everlitWell.canStart(p)) everlitWell.tell(p,'source')
    return
  }
  var run={at:a}
  if (everlitWell.begin(p,run)) {
    everlitWell.pass(p,run,'foot')
    e.cancel()
  }
})
BlockEvents.placed('minecraft:soul_sand',function(e) {
  var run=everlitWell.get(e.player)
  if (run && run.step==1 && run.at.equals(e.block.getPos())) run.set=true
})
