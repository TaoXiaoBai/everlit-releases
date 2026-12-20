// 1970-01-05 是首个周一。只用服务端 UTC 毫秒，题目与种子、时区和队伍无关。
var EVERLIT_WEEK = [
  { goal: 8 },
  { boss: 'minecraft:wither', weapon: 'minecraft:diamond_sword' },
  { goal: 12 },
  { boss: 'minecraft:elder_guardian', weapon: 'minecraft:iron_axe' },
  { goal: 16 },
  { boss: 'twilightforest:naga', weapon: 'minecraft:iron_sword' }
]

function everlitWeekNumber(ms) {
  return Math.floor((ms - 345600000) / 604800000)
}

function everlitWeekTopic(week) {
  var length = EVERLIT_WEEK.length
  return EVERLIT_WEEK[(week % length + length) % length]
}

function everlitWeekEligible(p) {
  return p && p.isPlayer() && !p.level.isClientSide() && !p.isCreative() && !p.isSpectator() &&
    p.server.players.contains(p) && p.stages.has('everlit_lit_ch5')
}

function everlitWeekKey(p) {
  return 'everlit_contest_' + global.everlitAccountId(p)
}

function everlitWeekFinish(p, week) {
  var key = everlitWeekKey(p)
  var data = p.server.persistentData
  if (data.getInt(key) >= week + 1) return
  data.putInt(key, week + 1)
  data.remove(key + '_line')
  p.tell(Text.translate('everlit.week.done'))
}

// 仅在塔内加工确实交付后记账。同一座塔、同一工序，换塔或换工序从当前批次开始。
global.everlitWeekProduction = function (p, plan, count, block, now) {
  var week = everlitWeekNumber(now)
  var goal = everlitWeekTopic(week).goal
  if (!goal || count < 1 || count > 4 || count % 1 !== 0 || !everlitWeekEligible(p)) return
  var key = everlitWeekKey(p)
  var data = p.server.persistentData
  if (data.getInt(key) >= week + 1) return
  var line = [week, p.level.dimension, block.x, block.y, block.z, plan.stage].join('/')
  var start = Number(data.getLong(key + '_start'))
  if (String(data.getString(key + '_line')) !== line || now < start || now - start > 60000) {
    data.putString(key + '_line', line)
    data.putLong(key + '_start', now)
  } else {
    count += data.getInt(key + '_batches')
  }
  data.putInt(key + '_batches', count)
  if (count >= goal) everlitWeekFinish(p, week)
  else p.tell(Text.translate('everlit.week.count', String(count), String(goal)))
}

function everlitWeekStrike(topic, boss, hit) {
  if (!topic.boss || boss !== topic.boss || String(hit.getType()) !== 'player') return null
  var p = hit.getActual()
  if (!p || p != hit.getImmediate() || !p.isPlayer() || String(p.getMainHandItem().id) !== topic.weapon) return null
  return p
}

EVERLIT_WEEK.forEach(function (row) {
  if (!row.boss) return
  EntityEvents.death(row.boss, function (event) {
    var week = everlitWeekNumber(Date.now())
    var p = everlitWeekStrike(everlitWeekTopic(week), row.boss, event.getSource())
    if (everlitWeekEligible(p)) everlitWeekFinish(p, week)
  })
})

ServerEvents.commandRegistry(function (event) {
  event.register(event.commands.literal('everlit_week').executes(function (ctx) {
    var p = ctx.getSource().getPlayerOrException()
    var week = everlitWeekNumber(Date.now())
    var row = everlitWeekTopic(week)
    if (row.goal) p.tell(Text.translate('everlit.week.produce', String(row.goal)))
    else p.tell(Text.translate('everlit.week.strike', Item.of(row.weapon).getHoverName(),
      Text.translate('entity.' + row.boss.replace(':', '.'))))
    var state = p.server.persistentData.getInt(everlitWeekKey(p)) == week + 1 ? 'done' :
      everlitWeekEligible(p) ? 'open' : 'locked'
    p.tell(Text.translate('everlit.week.' + state))
    return 1
  }))
})

global.everlitWeekTest = {number: everlitWeekNumber, topic: everlitWeekTopic, strike: everlitWeekStrike}
