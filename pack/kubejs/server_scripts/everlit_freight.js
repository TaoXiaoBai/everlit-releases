// 单人沿用进度。队伍登记只允许当前成员接力。原登记人离队后须由留队成员在出发地重新登记。
// 只有服务器的交付路径会改动签收记录，不信任组队共享的任务勾选状态。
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
    var party = global.everlitParty(player)
    var account = global.everlitAccountId(player)
    var data = event.server.persistentData
    var prefix = 'everlit_freight_' + route.key + '_'
    var desk = party ? prefix + 'team_' + party.id : ''
    var sender = party ? String(data.getString(desk)) : ''
    if (data.getBoolean(prefix + 'paid_' + account) || sender == 'closed') return 'done'
    var valid = sender != '' && party.has(sender) && !data.getBoolean(prefix + 'paid_' + sender) &&
      String(data.getString(prefix + 'book_' + sender)) == desk
    if (dim == route.dim) {
      if (valid && sender != account) return 'pending'
      records.award(load, 'record')
      if (party) data.putString(desk, account)
      data.putString(prefix + 'book_' + account, desk)
      return party ? 'share' : 'load'
    }
    var b = event.block
    if (dim != 'minecraft:overworld' ||
        !global.everlitBeacon.covers(event.server, dim, b.x + 0.5, b.z + 0.5)) return 'wrong'
    if (!valid) {
      if (!records.getOrStartProgress(load).isDone()) return 'wrong'
      // 旧存档的个人登记可由本人递交。换到另一队不能带走尚未结算的队单。
      var previous = String(data.getString(prefix + 'book_' + account))
      if (previous && previous != desk) return 'rebook'
    }
    if (!records.award(land, 'record')) return 'done'
    if (party) data.putString(desk, 'closed')
    if (valid) data.putBoolean(prefix + 'paid_' + sender, true)
    data.putBoolean(prefix + 'paid_' + account, true)
    off.shrink(route.count)
    if (valid && sender != account) global.everlitCrewStamp(event.server, player, 'handoff')
    return 'land'
  }
  return 'unknown'
}

global.everlitFreightVisit = everlitFreightVisit

BlockEvents.rightClicked('minecraft:barrel', function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:feather') return
  if (!event.player.isShiftKeyDown() || event.player.isSpectator()) return
  event.player.tell(Text.translate('everlit.freight.' + everlitFreightVisit(event)))
  event.cancel()
})
