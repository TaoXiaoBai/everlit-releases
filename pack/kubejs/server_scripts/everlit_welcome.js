// 第一次进入世界：发一本任务书，说一句开场白。
// 用阶段标记记“已经发过”：阶段标记在死亡重生后还在，所以不会重复发。
// 写法约定：只用 var 和具名函数。

var EVERLIT_WELCOME_STAGE = 'everlit_welcomed'

function everlitWelcome(player) {
  if (player.stages.has(EVERLIT_WELCOME_STAGE)) {
    return false
  }
  player.stages.add(EVERLIT_WELCOME_STAGE)
  player.give(Item.of('ftbquests:book'))
  player.tell(Text.translate('everlit.welcome'))
  return true
}

global.everlitWelcome = everlitWelcome

PlayerEvents.loggedIn(function (event) {
  if (everlitWelcome(event.player)) event.player.sendData('everlit_opening', {})
})

// 旧档和跳过片头的玩家也能重播。只给发起命令的人发包，不调用发书或任务逻辑。
ServerEvents.commandRegistry(function (event) {
  event.register(event.commands.literal('everlit_intro').executes(function (ctx) {
    var player = ctx.getSource().getPlayerOrException()
    player.sendData('everlit_opening', {})
    return 1
  }))
})
