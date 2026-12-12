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
  player.tell('天快黑了。任务书在你的背包里，打开它，从“醒来”开始。')
  return true
}

global.everlitWelcome = everlitWelcome

PlayerEvents.loggedIn(function (event) {
  everlitWelcome(event.player)
})
