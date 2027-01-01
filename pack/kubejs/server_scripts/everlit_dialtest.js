// 展示框贴墙，中心距墙面 1/32 格。只取四个竖直墙面，比较器在石头的另一边。
function everlitDialLayout(frame) {
  var x=Math.floor(frame.x), y=Math.floor(frame.y), z=Math.floor(frame.z)
  var fx=frame.x-x, fz=frame.z-z
  var dx=fx>0.9 ? 1 : fx<0.1 ? -1 : 0
  var dz=fz>0.9 ? 1 : fz<0.1 ? -1 : 0
  if (Math.abs(dx)+Math.abs(dz)!=1) return null
  var Pos=Java.loadClass('net.minecraft.core.BlockPos')
  return {at:new Pos(x+dx,y,z+dz),dx:dx,dz:dz,uuid:String(frame.uuid),reading:0,
    facing:dx==1?'west':dx==-1?'east':dz==1?'north':'south'}
}
function everlitDialLine(level,s,value) {
  if (String(level.getBlock(s.at).id)!='minecraft:stone') return false
  var a=s.at.offset(s.dx,0,s.dz)
  if (!level.isLoaded(a)) return false
  var comp=level.getBlock(a)
  if (String(comp.id)!='minecraft:comparator' || String(comp.properties.get('facing'))!=s.facing ||
      String(comp.properties.get('mode'))!='compare') return false
  var be=level.getBlockEntity(a)
  if (!be || be.getOutputSignal()!=value) return false
  // 连续核对八格。只看末端会把外接电源也算进来。
  for (var i=0;i<8;i++) {
    var pos=a.offset((i+1)*s.dx,0,(i+1)*s.dz)
    if (!level.isLoaded(pos)) return false
    var wire=level.getBlock(pos)
    if (String(wire.id)!='minecraft:redstone_wire' ||
        Number(wire.properties.get('power'))!=Math.max(0,value-i)) return false
  }
  return true
}
var everlitDial=global.everlitTrail('dialtest','0AF0C4E3F3EE82DD','781DB55A0F7D388F',['blank','one','half','full'],function(p,s) {
  var frame=p.level.getEntity(Java.loadClass('java.util.UUID').fromString(s.uuid))
  if (!frame || !frame.isAlive()) return everlitDial.stop(p)
  var value=frame.getAnalogOutput(), expected=s.pending
  s.pending=null
  if (value!=s.reading) {
    if (!value || value!=expected || String(frame.getItem().id)!='minecraft:stick' ||
        frame.getRotation()+1!=value) return everlitDial.stop(p)
    s.reading=value
    s.settle=0
  }
  var target=[0,1,4,8][s.step]
  if (value!=target || s.settle>=20) return
  s.settle++
  if (everlitDialLine(p.level,s,target)) everlitDial.pass(p,s,['blank','one','half','full'][s.step])
  else if (s.settle==20) everlitDial.tell(p,'wire')
})

ItemEvents.entityInteracted(function(e) {
  var p=e.player, frame=e.target
  if (p.level.isClientSide() || String(e.hand)!='MAIN_HAND' || String(frame.type)!='minecraft:item_frame') return
  var stick=String(e.item.id)=='minecraft:stick', value=frame.getAnalogOutput()
  if (p.isShiftKeyDown() && stick && !value) {
    var s=everlitDialLayout(frame)
    if (!s || !p.level.isLoaded(s.at) || !everlitDial.canStart(p)) return
    if (!everlitDialLine(p.level,s,0)) return everlitDial.tell(p,'wire')
    if (everlitDial.begin(p,s)) {
      everlitDial.pass(p,s,'blank')
      e.cancel()
    }
  } else {
    var mine=everlitDial.get(p)
    if (mine && mine.uuid==String(frame.uuid) && (value || stick)) mine.pending=value%8+1
  }
})
