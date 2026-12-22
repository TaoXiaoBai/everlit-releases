// 专家档。世界级规则：只能在开局首日、登记任何灯塔之前开启一次，开启后不能关闭。
// 第一版只改生存规则，不改配方、任务和交差数量：
//   1. 塔外威胁常开，强度是普通开关的两倍，不能关；
//   2. 每座塔第一次点亮消耗一根灯芯；
//   3. 灶台、窑炉两路火种都按两倍速度消耗（和新周目的翻倍相乘）。
// 各处通过 global.everlitExpert.on(server) 读取，本文件不在的时候按普通档处理。
var EVERLIT_EXPERT_KEY = 'everlit_expert_rule'

function everlitExpertOn(server) {
  return server.persistentData.getInt(EVERLIT_EXPERT_KEY) == 1
}

// 和新周目用同一组开局条件：过了第一天、已有灯塔、或本人点过灯，都不再接受。
function everlitExpertStart(source) {
  var p = source.getPlayerOrException()
  var server = p.server
  if (!source.hasPermission(2) && !server.isSingleplayerOwner(p.getGameProfile())) return 'owner'
  if (everlitExpertOn(server)) return 'on'
  if (global.everlitBeacon.now(server) >= 24000 || global.everlitBeacon.load(server).length ||
      p.stages.has('everlit_lit_ch1') || p.stages.has('everlit_lit_final')) return 'late'
  server.persistentData.putInt(EVERLIT_EXPERT_KEY, 1)
  global.everlitDanger.set(server, true)
  return 'started'
}

function everlitExpertRun(source, action) {
  var p = source.getPlayerOrException()
  var key = action == 'start' ? everlitExpertStart(source) : (everlitExpertOn(p.server) ? 'on' : 'off')
  p.tell(Text.translate('everlit.expert.' + key))
  return key == 'started' || key == 'on' ? 1 : 0
}

ServerEvents.commandRegistry(function (event) {
  var c = event.commands
  event.register(c.literal('everlit_expert')
    .executes(function (ctx) { return everlitExpertRun(ctx.getSource(), 'show') })
    .then(c.literal('start').executes(function (ctx) { return everlitExpertRun(ctx.getSource(), 'start') })))
})

global.everlitExpert = {on: everlitExpertOn, start: everlitExpertStart, key: EVERLIT_EXPERT_KEY}
