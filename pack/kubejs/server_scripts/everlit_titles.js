// 称号按玩家保存。只认主背包和快捷栏，先核足整笔再扣，不经队伍账户。
var EVERLIT_TITLE_GUILDS = ['artisan', 'nexus', 'arcane', 'expedition', 'harvest', 'builder']
var EVERLIT_TITLE_COSTS = [100, 300, 500]

function everlitTitleKey(player) {
  return 'everlit_title_' + global.everlitAccountId(player) + '_'
}

function everlitTitleCurrent(player) {
  var data = player.server.persistentData
  var key = everlitTitleKey(player)
  var id = String(data.getString(key + 'worn'))
  return id && data.getBoolean(key + id) ? id : 'none'
}

function everlitTitlePay(player, guild, price) {
  var currency = 'everlit:guild_coin_' + guild
  var stacks = []
  var count = 0
  var inv = player.getInventory()
  for (var i = 0; i < 36 && count < price; i++) {
    var stack = inv.getItem(i)
    if (!stack.isEmpty() && String(stack.id) == currency) {
      stacks.push(stack)
      count += stack.getCount()
    }
  }
  if (count < price) {
    player.tell(Text.translate('everlit.title.need', String(price), Item.of(currency).getHoverName()))
    return false
  }
  for (var j = 0; j < stacks.length && price > 0; j++) {
    var spend = Math.min(stacks[j].getCount(), price)
    stacks[j].shrink(spend)
    price -= spend
  }
  inv.setChanged()
  return true
}

function everlitTitleChoose(player, choice, price) {
  var data = player.server.persistentData
  var key = everlitTitleKey(player)
  var id = ''
  if (choice == 'archive') {
    id = 'archive'
    if (!data.getBoolean(key + id) && !player.stages.has('everlit_title_archive')) {
      player.tell(Text.translate('everlit.title.locked'))
      return false
    }
  } else if (choice == 'expert') {
    // 专家档里点亮长明的人才有。看的是本人点没点亮、这个世界是不是专家档，不看队伍。
    id = 'expert'
    if (!data.getBoolean(key + id) && !(player.stages.has('everlit_lit_final') &&
        global.everlitExpert && global.everlitExpert.on(player.server))) {
      player.tell(Text.translate('everlit.title.expert_locked'))
      return false
    }
  } else if (choice != 'off') {
    if (EVERLIT_TITLE_GUILDS.indexOf(choice) < 0 || EVERLIT_TITLE_COSTS.indexOf(price) < 0) return false
    id = choice + '_' + price
    if (!data.getBoolean(key + id) && !everlitTitlePay(player, choice, price)) return false
  }
  if (id) data.putBoolean(key + id, true)
  data.putString(key + 'worn', id)
  player.refreshTabListName()
  return true
}

global.everlitTitleFormat = function (event) {
  var player = event.getEntity()
  var id = everlitTitleCurrent(player)
  if (id == 'none') return
  var name = event.getDisplayName() || player.getName()
  event.setDisplayName(Text.translate('everlit.title.prefix', Text.translate('everlit.title.' + id), name))
}

function everlitTitleAction(choice, price) {
  return function (ctx) {
    var player = ctx.getSource().getPlayerOrException()
    if (choice && !everlitTitleChoose(player, choice, price)) return 0
    player.tell(Text.translate('everlit.title.current', Text.translate('everlit.title.' + everlitTitleCurrent(player))))
    return 1
  }
}

ServerEvents.commandRegistry(function (event) {
  var c = event.commands
  var shop = c.literal('buy')
  EVERLIT_TITLE_GUILDS.forEach(function (guild) {
    var stand = c.literal(guild)
    EVERLIT_TITLE_COSTS.forEach(function (price) {
      stand.then(c.literal(String(price)).executes(everlitTitleAction(guild, price)))
    })
    shop.then(stand)
  })
  event.register(c.literal('everlit_title')
    .executes(everlitTitleAction())
    .then(c.literal('off').executes(everlitTitleAction('off')))
    .then(c.literal('archive').executes(everlitTitleAction('archive')))
    .then(c.literal('expert').executes(everlitTitleAction('expert')))
    .then(shop))
})
