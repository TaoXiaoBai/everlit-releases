// 只在玩家主动验收或交单时检查。进度和加单计数归玩家，不轮询已加载的区块。
function everlitQuayRecord(server, section, name) {
  var Location = Java.loadClass('net.minecraft.resources.ResourceLocation')
  return server.getAdvancements().getAdvancement(new Location('everlit', section + '/' + name))
}

function everlitQuayInspect(event) {
  var block = event.block
  var player = event.player
  var level = player.level
  var inventory = block.inventory
  var seen = {}
  var ok = false
  if (inventory && String(level.getBlock(block.x, block.y + 1, block.z).id) == 'minecraft:hopper') {
    for (var i = 0; i < inventory.getSlots(); i++) {
      var stack = inventory.getStackInSlot(i)
      if (!stack.isEmpty()) seen[String(stack.id)] = true
    }
    var stations = global.everlitQuays
    for (var j = 0; j < stations.length; j++) {
      var site = stations[j]
      if (!seen[site.cargo] || !player.stages.has(site.stage)) continue
      if (global.everlitInspectFixtures(level, block, site.fixtures)) continue
      var adv = everlitQuayRecord(event.server, 'quay', site.key)
      if (adv) {
        player.getAdvancements().award(adv, 'record')
        ok = true
      }
    }
  }
  player.tell(Text.translate('everlit.quay.' + (ok ? 'pass' : 'invalid')))
}

// 序号和难度分开保存。换单只轮转序号，不能抬高报酬。
function everlitDispatchOffer(player, desk, progress, slot) {
  var k = 'everlit_master_' + desk.guild + '_'
  var rank = Math.min(4, 1 + Math.floor(progress / 3))
  var order = desk.orders[slot % desk.orders.length]
  var pay = rank + (player.stages.has(k + 'pay') ? 1 : 0)
  if (rank == 4 && player.stages.has(k + 'lead')) pay += 2
  return { id: order[0], count: order[1] * rank, pay: pay }
}

function everlitDispatch(event, desk) {
  var p = event.player
  var b = event.block
  if (!p.stages.has('everlit_lit_ch1') ||
      !global.everlitBeacon.covers(event.server, String(p.level.dimension), b.x + 0.5, b.z + 0.5)) {
    p.tell(Text.translate('everlit.dispatch.blocked'))
    return
  }
  var key = 'everlit_orders_' + desk.guild + '_' + global.everlitAccountId(p)
  var data = event.server.persistentData
  var stage = 'everlit_master_' + desk.guild + '_'
  var slot = data.getInt(key + '_slot')
  var progress = data.getInt(key)
  var off = p.getOffhandItem()
  var offer = everlitDispatchOffer(p, desk, progress, slot)
  if (!off.isEmpty()) {
    if (String(off.id) == 'minecraft:paper' && off.nbt == null && p.stages.has(stage + 'choice')) {
      slot = (slot + 1) % desk.orders.length
      data.putInt(key + '_slot', slot)
    } else if (String(off.id) == offer.id && off.nbt == null && off.getCount() >= offer.count) {
      var adv = everlitQuayRecord(event.server, 'dispatch', desk.guild)
      var pay = Item.of('everlit:guild_coin', offer.pay)
      if (!adv || pay.isEmpty()) return
      off.shrink(offer.count)
      progress = Math.min(9, progress + 1)
      slot = (slot + 1) % desk.orders.length
      data.putInt(key, progress)
      data.putInt(key + '_slot', slot)
      p.give(pay)
      p.getAdvancements().award(adv, 'record')
      if (p.stages.has(stage + 'aid')) p.potionEffects.add(desk.effect, p.stages.has(stage + 'lead') ? 3600 : 1200, 0, true, false)
      p.tell(Text.translate('everlit.dispatch.ok'))
    } else {
      p.tell(Text.translate('everlit.dispatch.reject'))
    }
  }
  offer = everlitDispatchOffer(p, desk, progress, slot)
  p.tell(Text.translate('everlit.dispatch.ask', String(offer.count), Item.of(offer.id).getHoverName(), String(offer.pay)))
}

BlockEvents.rightClicked(function (event) {
  if (String(event.hand) != 'MAIN_HAND') return
  var held = String(event.item.id)
  if (held != 'minecraft:stick' && held != 'minecraft:book') return
  if (!event.player.isShiftKeyDown() || event.player.isSpectator()) return
  var id = String(event.block.id)
  if (held == 'minecraft:stick' && id == 'minecraft:barrel') {
    everlitQuayInspect(event)
    event.cancel()
  }
  if (held != 'minecraft:book') return
  var desks = global.everlitDispatchDesks
  for (var i = 0; i < desks.length; i++) {
    if (desks[i].block == id) {
      everlitDispatch(event, desks[i])
      event.cancel()
      return
    }
  }
})
