// 按首领实体保存开战名单。服务端每个参战账号只需一个累计受伤序号。
// 死亡、治愈、离线和卸载区块都不能重置同一只首领的起始序号。
var EVERLIT_DUELS = {
  'minecraft:wither': 'wither',
  'minecraft:elder_guardian': 'guardian',
  'minecraft:warden': 'warden'
}

function everlitDuelInRange(boss, player) {
  if (!global.everlitTrialEligible(player) || !player.isAlive() ||
      String(player.level.dimension) != String(boss.level.dimension)) return false
  var dx = player.x - boss.x, dy = player.y - boss.y, dz = player.z - boss.z
  return dx * dx + dy * dy + dz * dz <= 64 * 64
}

function everlitDuelStart(boss) {
  var data = boss.persistentData
  if (data.getBoolean('everlit_duel_started')) return
  data.putBoolean('everlit_duel_started', true)
  var players = boss.server.players
  for (var i = 0; i < players.size(); i++) {
    var p = players.get(i)
    if (!everlitDuelInRange(boss, p)) continue
    var id = global.everlitAccountId(p)
    // 零次受伤也要与缺席区分开。
    data.putLong('everlit_start_' + id, 1 + Number(boss.server.persistentData.getLong('everlit_hurt_' + id)))
  }
}

global.everlitDuelDamage = function (event) {
  var target = event.getEntity()
  if (target.level.isClientSide() || !(event.getAmount() > 0)) return
  var boss = EVERLIT_DUELS[String(target.type)]
  if (!boss && !target.isPlayer()) return
  var attacker = event.getSource().getActual()
  if (boss) {
    if (!attacker || !attacker.isPlayer()) return
    everlitDuelStart(target)
    if (everlitDuelInRange(target, attacker)) {
      var id = global.everlitAccountId(attacker)
      if (target.persistentData.getLong('everlit_start_' + id) > 0) {
        target.persistentData.putBoolean('everlit_hit_' + id, true)
      }
    }
    return
  }
  if (!target.server.players.contains(target)) return
  // 首领先打中玩家时，必须先记开场序号，再记这一下。
  if (attacker && EVERLIT_DUELS[String(attacker.type)]) everlitDuelStart(attacker)
  var data = target.server.persistentData
  var key = 'everlit_hurt_' + global.everlitAccountId(target)
  data.putLong(key, Number(data.getLong(key)) + 1)
}

function everlitDuelEnd(boss) {
  var data = boss.persistentData
  if (!data.getBoolean('everlit_duel_started') || data.getBoolean('everlit_duel_done')) return
  data.putBoolean('everlit_duel_done', true)
  var players = boss.server.players
  for (var i = 0; i < players.size(); i++) {
    var p = players.get(i)
    if (!everlitDuelInRange(boss, p)) continue
    var id = global.everlitAccountId(p)
    if (!data.getBoolean('everlit_hit_' + id)) continue
    var start = Number(data.getLong('everlit_start_' + id))
    if (start != 1 + Number(boss.server.persistentData.getLong('everlit_hurt_' + id))) continue
    var finish = global.everlitTrialProgress(p, 'flawless_' + EVERLIT_DUELS[String(boss.type)])
    if (finish) finish()
  }
}

Object.keys(EVERLIT_DUELS).forEach(function (boss) {
  EntityEvents.death(boss, function (event) { everlitDuelEnd(event.entity) })
})
