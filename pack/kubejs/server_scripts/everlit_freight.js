// 货物不写入木桶。登记和签收均按个人进度判断，装船不扣货，签收只取副手。
function everlitFreightVisit(event) {
  var player = event.player
  var off = player.getOffhandItem()
  var routes = global.everlitFreightRoutes
  var dim = String(player.level.dimension)
  var Location = Java.loadClass('net.minecraft.resources.ResourceLocation')
  for (var i = 0; i < routes.length; i++) {
    var route = routes[i]
    if (String(off.id) != route.item) continue
    if (!player.stages.has(route.stage)) return 'locked'
    if (off.nbt != null || off.getCount() < route.count) return 'wrong'
    var manager = event.server.getAdvancements()
    var load = manager.getAdvancement(new Location('everlit', 'freight/' + route.key + '_load'))
    var land = manager.getAdvancement(new Location('everlit', 'freight/' + route.key + '_land'))
    if (!load || !land) return 'wrong'
    var records = player.getAdvancements()
    if (records.getOrStartProgress(land).isDone()) return 'done'
    if (dim == route.dim) {
      records.award(load, 'record')
      return 'load'
    }
    var b = event.block
    if (dim != 'minecraft:overworld' || !records.getOrStartProgress(load).isDone() ||
        !global.everlitBeacon.covers(event.server, dim, b.x + 0.5, b.z + 0.5)) return 'wrong'
    if (!records.award(land, 'record')) return 'done'
    off.shrink(route.count)
    return 'land'
  }
  return 'unknown'
}

BlockEvents.rightClicked('minecraft:barrel', function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:feather') return
  if (!event.player.isShiftKeyDown() || event.player.isSpectator()) return
  event.player.tell(Text.translate('everlit.freight.' + everlitFreightVisit(event)))
  event.cancel()
})
