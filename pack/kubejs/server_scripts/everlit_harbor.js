// 灯下人家。设施随地搭，服务每次查现场。个人进度只记到访和交货，不保存坐标或区块引用。
// 蹲下用纸查单，副手交货。普通右键和漏斗、箱子、队友的背包完全不参与。
function everlitHarborTell(player, key) {
  player.tell(Text.translate('everlit.harbor.' + key))
}

function everlitHarborInspect(level, block, fixtures) {
  var BlockPos = Java.loadClass('net.minecraft.core.BlockPos')
  var seen = {}
  var unloaded = false
  for (var dx = -2; dx <= 2; dx++) {
    for (var dz = -2; dz <= 2; dz++) {
      var x = block.x + dx
      var z = block.z + dz
      if (!level.isLoaded(new BlockPos(x, block.y, z))) {
        unloaded = true
        continue
      }
      for (var dy = -1; dy <= 1; dy++) {
        seen[String(level.getBlock(x, block.y + dy, z).id)] = true
      }
    }
  }
  for (var i = 0; i < fixtures.length; i++) {
    if (!seen[fixtures[i]]) return unloaded ? 'missing' : 'build'
  }
  return ''
}

function everlitHarborEntry(server, id, step) {
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  return server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'harbor/' + id + '_' + step))
}

function everlitHarborVisit(server, player, block, site) {
  var key = site.id + '.'
  if (!player.stages.has(site.stage)) return everlitHarborTell(player, key + 'locked')
  var level = player.level
  if (!global.everlitBeacon.covers(server, String(level.dimension), block.x + 0.5, block.z + 0.5)) {
    return everlitHarborTell(player, 'dark')
  }
  var problem = everlitHarborInspect(level, block, site.fixtures)
  if (problem) return everlitHarborTell(player, problem == 'build' ? key + problem : problem)

  var book = player.getAdvancements()
  var open = everlitHarborEntry(server, site.id, 'open')
  var first = everlitHarborEntry(server, site.id, 'first')
  var round = everlitHarborEntry(server, site.id, 'round')
  if (!open || !first || !round) return everlitHarborTell(player, 'unavailable')
  var flag = 'everlit_harbor_next_' + site.id
  var next = player.stages.has(flag) ? 1 : 0
  var goods = player.getOffhandItem()
  // 开张不收货。第一次登记时副手有货也只展示订单。
  if (!book.getOrStartProgress(open).isDone()) {
    book.award(open, 'record')
    return everlitHarborTell(player, key + 'ask' + next)
  }
  if (goods.isEmpty()) {
    if (book.getOrStartProgress(round).isDone()) {
      player.potionEffects.add(site.effect, site.seconds * 20, 0, true, false)
      everlitHarborTell(player, key + 'service')
    }
    return everlitHarborTell(player, key + 'ask' + next)
  }
  var order = site.orders[next]
  if (String(goods.id) != order[0] || goods.getCount() < order[1] || goods.nbt != null) {
    everlitHarborTell(player, 'busy')
    return everlitHarborTell(player, key + 'ask' + next)
  }
  var pay = Item.of(order[2], order[3])
  if (pay.isEmpty()) return everlitHarborTell(player, 'unavailable')
  goods.shrink(order[1])
  if (next == 0) player.stages.add(flag)
  else player.stages.remove(flag)
  player.give(pay)
  var recorded = book.award(next == 0 ? first : round, 'record')
  everlitHarborTell(player, key + 'story' + next)
  everlitHarborTell(player, key + 'ask' + (1 - next))
  if (next == 1 && recorded) {
    for (var n = 1; n <= global.everlitHarborSites.length; n++) {
      var entry = everlitHarborEntry(server, n, 'round')
      if (!entry || !book.getOrStartProgress(entry).isDone()) return
    }
    everlitHarborTell(player, 'home')
  }
}

BlockEvents.rightClicked(function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:paper') return
  var player = event.player
  if (!player.isShiftKeyDown() || player.isSpectator()) return
  var sites = global.everlitHarborSites
  var block = event.block
  for (var i = 0; i < sites.length; i++) {
    if (String(block.id) == sites[i].block) {
      everlitHarborVisit(event.server, player, block, sites[i])
      event.cancel()
      return
    }
  }
})

global.everlitInspectFixtures = everlitHarborInspect
