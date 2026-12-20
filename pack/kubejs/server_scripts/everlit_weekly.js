// 每张单按正式 FTB 队伍（未组队时为本人）结算。周一换货不改变冷却或累计次数。
// 预览只记在当前服务端内存。重启、换队、周界及另一名队员交货后须重新查看。
var EVERLIT_ORDER_VIEWS = {}

function everlitOrderAccount(player) {
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(player)
  if (!team || team.areRewardsBlocked()) return null
  var party = global.everlitParty(player)
  var owner = party ? party.id : global.everlitAccountId(player)
  if (String(team.getTeamId()) != owner) return null
  return { owner: owner, team: team }
}

function everlitOrderQualified(account, goals) {
  // Quest IDs are 64-bit. Match exact strings as in the stock receipts.
  var chapters = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE.getAllChapters()
  var pages = goals.map(function (goal) { return global.everlitWeekly.pages[goal] })
  var needed = goals.length
  for (var c = 0; c < chapters.size(); c++) {
    if (pages.indexOf(String(chapters.get(c).getCodeString())) < 0) continue
    var entries = chapters.get(c).getQuests()
    for (var q = 0; q < entries.size(); q++) {
      var entry = entries.get(q)
      if (goals.indexOf(String(entry.getCodeString())) < 0) continue
      if (!account.team.isCompleted(entry)) return false
      if (--needed == 0) return true
    }
  }
  return false
}

function everlitOrderOffer(owner, guild, tier, slot, stamp, data) {
  var book = global.everlitWeekly
  var offset = book.guilds.indexOf(guild)
  var pair = slot == 'pair'
  if (offset < 0 || tier < 1 || tier > 7 || (pair && book.joint_tiers.indexOf(tier) < 0)) return null
  if (!pair && slot != 'a' && slot != 'b') return null
  var key = 'everlit_weekly_' + owner + '_' + guild + '_' + tier + '_' + slot
  var done = data.getInt(key)
  var batch = 1 + Math.min(2, Math.floor(done / 5))
  var week = Math.floor((stamp - 4 * 86400000) / 604800000)
  var pos = (week + offset + tier + (pair ? 2 : slot == 'a' ? 0 : 1)) % 3
  var goals = [book.goals.board]
  var items = {}
  var add = function (g, index) {
    goals.push(book.goals[g][tier - 1])
    var spec = book.pools[g][tier - 1][index]
    items[spec[0]] = (items[spec[0]] || 0) + spec[1] * batch
  }
  add(guild, pos)
  if (pair) {
    var other = book.guilds[(offset + 1 + week % (book.guilds.length - 1)) % book.guilds.length]
    add(other, (pos + 1) % 3)
  }
  return {
    key: key, done: done, goals: goals, items: items, quote: key + '/' + week + '/' + done,
    wait: Math.max(0, Number(data.getLong(key + '_until')) - stamp),
    amount: tier * batch * (pair ? 2 : 1), currency: 'everlit:guild_coin_' + guild
  }
}

function everlitOrderLot(id, count) {
  return Text.translate('everlit.order.lot', String(count), Item.of(id).getHoverName())
}

function everlitOrderTake(player, items) {
  // 先一并核足，缺一件也不动背包。只收没有附加数据的普通物品。
  var inv = player.getInventory()
  var plan = []
  var ids = Object.keys(items)
  for (var j = 0; j < ids.length; j++) {
    var id = ids[j]
    var need = items[id]
    for (var i = 0; i < 36 && need > 0; i++) {
      var stack = inv.getItem(i)
      if (stack.isEmpty() || String(stack.id) != id || stack.nbt != null) continue
      var n = Math.min(stack.getCount(), need)
      plan.push([stack, n])
      need -= n
    }
    if (need > 0) return false
  }
  for (var s = 0; s < plan.length; s++) plan[s][0].shrink(plan[s][1])
  inv.setChanged()
  return true
}

function everlitOrderRun(player, account, guild, tier, slot, deliver, stamp) {
  var data = player.server.persistentData
  var row = account && everlitOrderOffer(account.owner, guild, tier, slot, stamp, data)
  if (!row || !everlitOrderQualified(account, row.goals)) {
    player.tell(Text.translate('everlit.order.locked'))
    return false
  }
  if (row.wait > 0) {
    player.tell(Text.translate('everlit.order.wait', slot, String(Math.ceil(row.wait / 60000))))
    return false
  }
  var viewer = global.everlitAccountId(player) + '/' + slot
  row.amount += global.everlitPerkPayment(player, 'commission', guild, row.amount)
  row.quote += '/' + row.amount
  var pay = everlitOrderLot(row.currency, row.amount)
  if (!deliver) {
    var detail = null
    Object.keys(row.items).forEach(function (id) {
      var next = everlitOrderLot(id, row.items[id])
      detail = detail ? Text.translate('everlit.order.both', detail, next) : next
    })
    var command = '/everlit_order ' + guild + ' ' + tier + ' ' + slot
    player.tell(Text.translate('everlit.order.preview', slot, detail, pay, command))
    EVERLIT_ORDER_VIEWS[viewer] = row.quote
    return true
  }
  if (EVERLIT_ORDER_VIEWS[viewer] != row.quote) {
    player.tell(Text.translate('everlit.order.changed'))
    return false
  }
  var reward = Item.of(row.currency, row.amount)
  if (reward.isEmpty() || reward.getCount() != row.amount || !everlitOrderTake(player, row.items)) {
    player.tell(Text.translate('everlit.order.need'))
    return false
  }
  delete EVERLIT_ORDER_VIEWS[viewer]
  data.putInt(row.key, row.done + 1)
  data.putLong(row.key + '_until', stamp + global.everlitWeekly.cooldown_seconds * 1000)
  player.give(reward)
  player.tell(Text.translate('everlit.order.paid', pay))
  return true
}

function everlitOrderAction(guild, tier, slots, deliver) {
  return function (ctx) {
    var player = ctx.getSource().getPlayerOrException()
    var account = everlitOrderAccount(player)
    var stamp = Date.now()
    var ok = false
    for (var i = 0; i < slots.length; i++) {
      if (everlitOrderRun(player, account, guild, tier, slots[i], deliver, stamp)) ok = true
    }
    return ok ? 1 : 0
  }
}

ServerEvents.commandRegistry(function (event) {
  var c = event.commands
  var orders = c.literal('everlit_order').executes(function (ctx) {
    ctx.getSource().getPlayerOrException().tell(Text.translate('everlit.order.help'))
    return 1
  })
  global.everlitWeekly.guilds.forEach(function (guild) {
    var branch = c.literal(guild)
    for (var tier = 1; tier <= 7; tier++) {
      var slots = ['a', 'b']
      if (global.everlitWeekly.joint_tiers.indexOf(tier) >= 0) slots.push('pair')
      var page = c.literal(String(tier)).executes(everlitOrderAction(guild, tier, slots, false))
      for (var i = 0; i < slots.length; i++) {
        page.then(c.literal(slots[i]).executes(everlitOrderAction(guild, tier, [slots[i]], true)))
      }
      branch.then(page)
    }
    orders.then(branch)
  })
  event.register(orders)
})
