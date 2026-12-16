// 普通指南针查驿站。主副手、维度、台面、原料全部在服务端验证，木桶仅作标记。
function everlitStationVisit(event) {
  var p = event.player
  var b = event.block
  var off = p.getOffhandItem()
  var level = p.level
  var dim = String(level.dimension)
  var routes = global.everlitStations
  for (var i = 0; i < routes.length; i++) {
    var r = routes[i]
    if (String(off.id) != r.item) continue
    if (r.stage && !p.stages.has(r.stage)) return 'locked'
    if (dim != r.dim) return 'dimension'
    if (off.nbt != null || off.getCount() < r.count) return 'cargo'
    if (r.tower && !global.everlitBeacon.covers(event.server, dim, b.x + 0.5, b.z + 0.5)) return 'light'
    if (global.everlitInspectFixtures(level, b, r.fixtures)) return 'build'
    var loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
    var stamp = event.server.getAdvancements().getAdvancement(new loc('everlit', 'station/' + r.key))
    if (!stamp) return 'unknown'
    var log = p.getAdvancements()
    var repeat = log.getOrStartProgress(stamp).isDone()
    if (!repeat && !log.award(stamp, 'record')) return 'unknown'
    off.shrink(r.count)
    p.potionEffects.add(r.effect, r.tower ? 6000 : 2400, 0, true, false)
    return repeat ? 'again' : 'stamp'
  }
  return 'unknown'
}

BlockEvents.rightClicked('minecraft:barrel', function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:compass') return
  var p = event.player
  if (!p.isShiftKeyDown() || p.isSpectator()) return
  p.tell(Text.translate('everlit.station.' + everlitStationVisit(event)))
  event.cancel()
})

// 自愿在工作台记时。分段计数只在使用时读取灯塔时钟，既不跟踪移动也不上传记录。
BlockEvents.rightClicked('minecraft:crafting_table', function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:clock') return
  var p = event.player
  if (!p.isShiftKeyDown() || p.isSpectator()) return
  everlitReadTimer(event, p)
  event.cancel()
})

function everlitReadTimer(event, p) {
  var data = event.server.persistentData
  var key = 'everlit_stopwatch_' + global.everlitAccountId(p)
  var old = Number(data.getLong(key))
  var now = global.everlitBeacon.now(event.server)
  var off = p.getOffhandItem()
  if (String(off.id) == 'minecraft:paper') {
    data.remove(key)
    p.tell(Text.translate('everlit.timer.reset'))
    return
  }
  if (!old) {
    data.putLong(key, now + 1)
    p.tell(Text.translate('everlit.timer.begin'))
    return
  }
  var seconds = Math.max(0, Math.floor((now + 1 - old) / 20))
  p.tell(Text.translate('everlit.timer.elapsed', String(Math.floor(seconds / 60)), String(seconds % 60)))
  if (!off.isEmpty()) p.tell(Text.translate('everlit.timer.sample', off.getHoverName(), String(off.getCount())))
}
