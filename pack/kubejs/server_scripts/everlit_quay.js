// 只在玩家主动验收或交单时检查。进度和加单计数归玩家，不轮询已加载的区块。
function everlitQuayRecord(server, section, name) {
  var Location = Java.loadClass('net.minecraft.resources.ResourceLocation')
  return server.getAdvancements().getAdvancement(new Location('everlit', section + '/' + name))
}

// 码头要真的搭出来。只在验收那一下数一遍木桶四周的方块，按标签计数，返回还不够的几样。
// 架在水上的台阶看正下方一格是不是水方块，源头和流水同一个编号。灯笼看正下方两格是不是都是栅栏。
function everlitQuayShort(level, block, site) {
  var build = site.build
  var wet = site.over_water
  var lamps = site.lamps
  var overWater = 0
  var standing = 0
  var BlockPos = Java.loadClass('net.minecraft.core.BlockPos')
  var counts = []
  for (var i = 0; i < build.length; i++) counts.push(0)
  for (var dx = -5; dx <= 5; dx++) {
    for (var dz = -5; dz <= 5; dz++) {
      var x = block.x + dx
      var z = block.z + dz
      if (!level.isLoaded(new BlockPos(x, block.y, z))) continue
      for (var dy = -3; dy <= 4; dy++) {
        var y = block.y + dy
        var part = level.getBlock(x, y, z)
        if (lamps && String(part.id) == lamps[0] && level.getBlock(x, y - 1, z).hasTag(lamps[2]) &&
            level.getBlock(x, y - 2, z).hasTag(lamps[2])) standing++
        if (wet && part.hasTag(wet[0]) && String(level.getBlock(x, y - 1, z).id) == 'minecraft:water') overWater++
        for (var t = 0; t < build.length; t++) {
          if (part.hasTag(build[t][0])) {
            counts[t]++
            break
          }
        }
      }
    }
  }
  var gaps = []
  for (var n = 0; n < build.length; n++) {
    if (counts[n] < build[n][1]) gaps.push([build[n][0].split(':')[1], counts[n], build[n][1]])
  }
  if (wet && overWater < wet[1]) gaps.push(['over_water', overWater, wet[1]])
  if (lamps && standing < lamps[1]) gaps.push(['lamps', standing, lamps[1]])
  return gaps
}

function everlitQuayInspect(event) {
  var block = event.block
  var player = event.player
  var level = player.level
  var inventory = block.inventory
  var seen = {}
  var ok = false
  var told = false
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
      // 已经验收过的不重查码头。规则后来加严，也不会让旧码头变成不合格。
      var signed = adv && player.getAdvancements().getOrStartProgress(adv).isDone()
      var gaps = site.build && !signed ? everlitQuayShort(level, block, site) : []
      if (gaps.length > 0) {
        for (var g = 0; g < gaps.length; g++) {
          var name = Text.translate('everlit.quay.part.' + gaps[g][0])
          player.tell(Text.translate('everlit.quay.short', name, String(gaps[g][1]), String(gaps[g][2])))
        }
        told = true
        continue
      }
      if (adv) {
        player.getAdvancements().award(adv, 'record')
        ok = true
      }
    }
  }
  if (ok || !told) player.tell(Text.translate('everlit.quay.' + (ok ? 'pass' : 'invalid')))
}

// 序号和难度分开保存。换单只轮转序号，不能抬高报酬。
function everlitDispatchOffer(player, desk, progress, slot) {
  var k = 'everlit_master_' + desk.guild + '_'
  var rank = Math.min(4, 1 + Math.floor(progress / 3))
  var order = desk.orders[slot % desk.orders.length]
  var pay = 1 + (player.stages.has(k + 'pay') ? 1 : 0)
  if (rank == 4 && player.stages.has(k + 'lead')) pay += 1
  var count = order[1] * rank
  if (player.stages.has(k + 'pack')) count = Math.ceil(count * 3 / 4)
  return { id: order[0], count: count, pay: pay }
}

// 六家共用个人额度。记录恢复到满额的时刻，空闲再久也只能攒三单。
// 灯塔时钟按服务端运行刻数推进，不受睡觉或调整昼夜影响。
global.everlitDispatchBudget = function (now, fullAt) {
  var interval = 8000
  var debt = Math.max(0, fullAt - now)
  var used = Math.ceil(debt / interval)
  return {
    left: Math.max(0, 3 - used),
    seconds: Math.ceil(Math.max(0, debt - 2 * interval) / 20),
    after: Math.max(now, fullAt) + interval
  }
}

// 只看当前最高点灯档。FTB 记录可以共用，交货与最高已付档跟随个人账号。
function everlitDispatchStock(player, guild, paid) {
  var rows = global.everlitDispatchStock
  var tier = rows.length
  while (tier > paid && !player.stages.has('everlit_lit_ch' + tier)) tier--
  if (tier <= paid) return null
  var data = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(player)
  if (!data || data.areRewardsBlocked()) return null
  var party = global.everlitParty(player)
  if (String(data.getTeamId()) != (party ? party.id : global.everlitAccountId(player))) return null
  var row = rows[tier - 1]
  // Quest IDs are signed longs. Compare their exact hex strings, never JS numbers.
  var chapters = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE.getAllChapters()
  for (var i = 0; i < chapters.size(); i++) {
    var chapter = chapters.get(i)
    if (String(chapter.getCodeString()) != row.chapter) continue
    var quests = chapter.getQuests()
    for (var j = 0; j < quests.size(); j++) {
      var quest = quests.get(j)
      if (String(quest.getCodeString()) == row.goals[guild] && data.isCompleted(quest)) {
        return { tier: tier, bonus: row.bonus }
      }
    }
    break
  }
  return null
}

function everlitDispatch(event, desk) {
  var p = event.player
  var b = event.block
  if (!p.stages.has('everlit_lit_ch1') ||
      !global.everlitBeacon.covers(event.server, String(p.level.dimension), b.x + 0.5, b.z + 0.5)) {
    p.tell(Text.translate('everlit.dispatch.blocked'))
    return
  }
  var account = global.everlitAccountId(p)
  var key = 'everlit_orders_' + desk.guild + '_' + account
  var quotaKey = 'everlit_dispatch_full_' + account
  var data = event.server.persistentData
  var now = global.everlitBeacon.now(event.server)
  var budget = global.everlitDispatchBudget(now, Number(data.getLong(quotaKey)))
  var stage = 'everlit_master_' + desk.guild + '_'
  var slot = data.getInt(key + '_slot')
  var progress = data.getInt(key)
  var off = p.getOffhandItem()
  var currency = 'everlit:guild_coin_' + desk.guild
  // 只收旧物品，既不轮转订单，也不改个人额度与备料收据。
  if (!off.isEmpty() && String(off.id) == 'everlit:guild_coin') {
    var amount = off.getCount()
    var exchange = Item.of(currency, amount)
    if (exchange.isEmpty() || exchange.getCount() != amount) return
    off.shrink(amount)
    p.give(exchange)
    p.tell(Text.translate('everlit.dispatch.exchanged', String(amount), Item.of(currency).getHoverName()))
    return
  }
  var stockKey = key + '_stock_paid'
  var stock = everlitDispatchStock(p, desk.guild, data.getInt(stockKey))
  var offer = everlitDispatchOffer(p, desk, progress, slot)
  if (budget.left > 0 && !off.isEmpty()) {
    if (String(off.id) == 'minecraft:paper' && off.nbt == null && p.stages.has(stage + 'choice')) {
      slot = (slot + 1) % desk.orders.length
      data.putInt(key + '_slot', slot)
    } else if (String(off.id) == offer.id && off.nbt == null && off.getCount() >= offer.count) {
      var adv = everlitQuayRecord(event.server, 'dispatch', desk.guild)
      var pay = Item.of(currency, offer.pay + (stock ? stock.bonus : 0))
      if (!adv || pay.isEmpty()) return
      data.putLong(quotaKey, budget.after)
      budget = global.everlitDispatchBudget(now, budget.after)
      off.shrink(offer.count)
      progress = Math.min(9, progress + 1)
      slot = (slot + 1) % desk.orders.length
      data.putInt(key, progress)
      data.putInt(key + '_slot', slot)
      if (stock) data.putInt(stockKey, stock.tier)
      p.give(pay)
      p.getAdvancements().award(adv, 'record')
      if (p.stages.has(stage + 'aid')) {
        var duration = p.stages.has(stage + 'rest') ? 6000 : (p.stages.has(stage + 'lead') ? 3600 : 1200)
        p.potionEffects.add(desk.effect, duration, 0, true, false)
      }
      if (stock) {
        p.tell(Text.translate('everlit.dispatch.paid_stock', String(stock.tier), String(stock.bonus)))
        stock = null
      }
      p.tell(Text.translate('everlit.dispatch.ok'))
    } else {
      p.tell(Text.translate('everlit.dispatch.reject'))
    }
  }
  if (budget.left == 0) p.tell(Text.translate('everlit.dispatch.rest', String(budget.seconds)))
  else p.tell(Text.translate('everlit.dispatch.left', String(budget.left)))
  offer = everlitDispatchOffer(p, desk, progress, slot)
  var total = offer.pay + (stock ? stock.bonus : 0)
  p.tell(Text.translate('everlit.dispatch.ask', String(offer.count), Item.of(offer.id).getHoverName(), String(total), Item.of(currency).getHoverName()))
  if (stock) p.tell(Text.translate('everlit.dispatch.stock', String(stock.tier), String(stock.bonus)))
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
