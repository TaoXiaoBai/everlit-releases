// 限时目标只在出货和到站时判断。按实际玩家记录，队友不能拼接往返或凑产量。
var EVERLIT_TRIAL_ROUTES = {
  nether: [60, 'minecraft:the_nether', 'minecraft:overworld'],
  sky: [180, 'twilightforest:twilight_forest', 'aether:the_aether', 'minecraft:overworld'],
  end: [300, 'undergarden:undergarden', 'deeperdarker:otherside', 'minecraft:the_end', 'minecraft:overworld']
}

function everlitTrialMessage(p, id, arg) {
  var key = 'everlit.trial.' + id
  p.tell(arg == null ? Text.translate(key) : Text.translate(key, String(arg)))
}

function everlitTrialProgress(p, key) {
  var Id = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var stamp = p.server.getAdvancements().getAdvancement(new Id('everlit', 'trial/' + key))
  if (!stamp) throw Error('missing trial ' + key)
  var book = p.getAdvancements()
  if (book.getOrStartProgress(stamp).isDone()) return null
  return function () {
    if (book.award(stamp, 'record')) everlitTrialMessage(p, 'done')
  }
}

function everlitTrialEligible(p) {
  return !p.isCreative() && !p.isSpectator() && p.stages.has('everlit_lit_ch5')
}

global.everlitTrialProduction = function (p, plan, batches, now) {
  if (!everlitTrialEligible(p) || batches < 1 || batches > 4 || batches % 1 !== 0) return
  var match = /^everlit_master_(artisan|nexus|arcane|expedition|harvest|builder)_/.exec(plan.stage)
  if (!match) return
  var finish = everlitTrialProgress(p, 'rate_' + match[1])
  if (!finish) return
  var prefix = 'everlit_rate_' + global.everlitAccountId(p) + '_' + match[1] + '_'
  var data = p.server.persistentData
  var start = data.getLong(prefix + 'start')
  var count = data.getInt(prefix + 'count')
  if (String(data.getString(prefix + 'recipe')) !== plan.stage || now < start || now - start > 60000) {
    data.putString(prefix + 'recipe', plan.stage)
    data.putLong(prefix + 'start', now)
    count = 0
  }
  count += batches
  data.putInt(prefix + 'count', count)
  if (count >= 16) finish()
  else everlitTrialMessage(p, 'rate', count)
}

function everlitTrialStart(p, key, now) {
  var route = EVERLIT_TRIAL_ROUTES[key]
  if (!route || !everlitTrialEligible(p) || String(p.level.dimension) !== 'minecraft:overworld') {
    everlitTrialMessage(p, 'locked')
    return 0
  }
  var data = p.server.persistentData
  var prefix = 'everlit_race_' + global.everlitAccountId(p) + '_'
  data.putString(prefix + 'route', key)
  data.putLong(prefix + 'start', now)
  data.putInt(prefix + 'next', 1)
  everlitTrialMessage(p, 'start', route[0])
  return 1
}

global.everlitTrialTravel = function (event) {
  var p = event.getEntity()
  if (p.level.isClientSide()) return
  var data = p.server.persistentData
  var prefix = 'everlit_race_' + global.everlitAccountId(p) + '_'
  var key = String(data.getString(prefix + 'route'))
  var route = EVERLIT_TRIAL_ROUTES[key]
  if (!route) return
  var elapsed = Date.now() - data.getLong(prefix + 'start')
  if (elapsed < 0 || elapsed > route[0] * 1000 || !everlitTrialEligible(p)) {
    data.remove(prefix + 'route')
    everlitTrialMessage(p, 'late')
    return
  }
  var next = data.getInt(prefix + 'next')
  if (String(event.getTo().location()) !== route[next]) return
  if (next < route.length - 1) {
    data.putInt(prefix + 'next', next + 1)
    everlitTrialMessage(p, 'progress', next)
    return
  }
  var finish = everlitTrialProgress(p, 'race_' + key)
  data.remove(prefix + 'route')
  everlitRaceRecord(p, key, elapsed)
  // 完成过的可以再跑，奖励只有第一次。
  if (finish) finish()
}

// ---------- 本服排行 ----------
// 三条路线记最快一次往返，主线记本人第一次亲手点亮各级灯塔时玩了多久。只存在这个世界里，不联网。
var EVERLIT_RACE_LAMPS = ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'final']
var EVERLIT_RACE_KEEP = 200

function everlitRaceBoards() { return Object.keys(EVERLIT_TRIAL_ROUTES).concat(EVERLIT_RACE_LAMPS) }

function everlitRaceRows(server, board) {
  var raw = String(server.persistentData.getString('everlit_race_top_' + board))
  if (!raw) return []
  try {
    return JSON.parse(raw)
  } catch (error) {
    console.warn('[everlit] 排行数据读不出来 ' + board + ' ' + error)
    return []
  }
}

// 每人一行，只留最快的。一样快的，先跑出来的在前。返回名次，没有更快就返回 0。
function everlitRaceRecord(p, board, time) {
  var server = p.server
  var id = String(global.everlitAccountId(p))
  var rows = everlitRaceRows(server, board)
  var old = rows.filter(function (row) { return row.id == id })[0]
  if (old && old.t <= time) return 0
  rows = rows.filter(function (row) { return row.id != id })
  var at = 0
  while (at < rows.length && rows[at].t <= time) at++
  if (at >= EVERLIT_RACE_KEEP) return 0
  rows.splice(at, 0, {id: id, n: String(p.username), t: Math.round(time)})
  server.persistentData.putString('everlit_race_top_' + board, JSON.stringify(rows.slice(0, EVERLIT_RACE_KEEP)))
  p.tell(Text.translate('everlit.race.best', Text.translate('everlit.race.board.' + board), everlitRaceTime(time), String(at + 1)))
  return at + 1
}

function everlitRaceTime(ms) {
  var tenth = Math.floor(ms / 100)
  var second = Math.floor(tenth / 10)
  var minute = Math.floor(second / 60)
  var two = function (v) { return v < 10 ? '0' + v : '' + v }
  if (minute >= 60) return Math.floor(minute / 60) + ':' + two(minute % 60) + ':' + two(second % 60)
  return minute + ':' + two(second % 60) + '.' + tenth % 10
}

function everlitRaceShow(p, board) {
  var rows = everlitRaceRows(p.server, board)
  p.tell(Text.translate('everlit.race.title', Text.translate('everlit.race.board.' + board)))
  if (!rows.length) p.tell(Text.translate('everlit.race.empty'))
  rows.slice(0, 10).forEach(function (row, i) {
    p.tell(Text.translate('everlit.race.row', String(i + 1), row.n, everlitRaceTime(row.t)))
  })
  var id = String(global.everlitAccountId(p))
  for (var i = 10; i < rows.length; i++) {
    if (rows[i].id == id) p.tell(Text.translate('everlit.race.mine', String(i + 1), everlitRaceTime(rows[i].t)))
  }
  return 1
}

// 本人的游玩时间，原版统计，离线不算。
function everlitRacePlayed(p) {
  var stats = p.stats
  if (stats.getPlayTime) return Number(stats.getPlayTime()) * 50
  var Stats = Java.loadClass('net.minecraft.stats.Stats')
  return Number(stats.getValue(Stats.CUSTOM.get(Stats.PLAY_TIME))) * 50
}

// 时间在本人亲手点亮的那一刻记下，存在世界里，一个账号一级只记一次。
// 阶段是任务奖励，队友完成任务也会发到，不能拿来当点灯。它只管什么时候上榜：阶段还没到手，时间先留着。
// 存的数：没有这一项是没点过，-1 是不再计，其余是当时玩了多少毫秒。
function everlitRaceLampKey(p, lamp) {
  return 'everlit_race_lit_' + global.everlitAccountId(p) + '_' + lamp
}

// 更新之前就有的进度不知道当时玩了多久，第一次见到这个账号时划掉。要赶在这次点灯发凭据之前看。
function everlitRaceSeen(p) {
  var data = p.server.persistentData
  var key = 'everlit_race_seen_' + global.everlitAccountId(p)
  if (data.getBoolean(key)) return
  var Id = Java.loadClass('net.minecraft.resources.ResourceLocation')
  EVERLIT_RACE_LAMPS.forEach(function (lamp, i) {
    var token = p.server.getAdvancements().getAdvancement(new Id('everlit', 'beacon/lit_l' + (i + 1)))
    var had = p.stages.has('everlit_lit_' + lamp) || (token != null && p.getAdvancements().getOrStartProgress(token).isDone())
    if (had) data.putLong(everlitRaceLampKey(p, lamp), -1)
  })
  data.putBoolean(key, true)
}

// 灯塔那边确认点亮以后来报，只报实际点灯的人。机械手替人点的不算。
function everlitRaceLit(p, beaconLevel) {
  var lamp = EVERLIT_RACE_LAMPS[beaconLevel - 1]
  if (!lamp || p instanceof Java.loadClass('net.minecraftforge.common.util.FakePlayer')) return
  everlitRaceSeen(p)
  var data = p.server.persistentData
  var key = everlitRaceLampKey(p, lamp)
  if (!data.contains(key)) data.putLong(key, p.isCreative() || p.isSpectator() ? -1 : everlitRacePlayed(p))
}

function everlitRaceLamps(p) {
  var data = p.server.persistentData
  EVERLIT_RACE_LAMPS.forEach(function (lamp) {
    var key = everlitRaceLampKey(p, lamp)
    if (!data.contains(key) || !p.stages.has('everlit_lit_' + lamp)) return
    var time = Number(data.getLong(key))
    if (time < 0) return
    data.putLong(key, -1)
    everlitRaceRecord(p, lamp, time)
  })
}

PlayerEvents.loggedIn(function (event) {
  everlitRaceSeen(event.player)
})

ServerEvents.tick(function (event) {
  if (event.server.tickCount % 100 != 50) return
  var players = event.server.players
  for (var i = 0; i < players.size(); i++) everlitRaceLamps(players.get(i))
})

ServerEvents.commandRegistry(function (event) {
  var c = event.commands
  var root = c.literal('everlit_race').executes(function (ctx) {
    everlitTrialMessage(ctx.getSource().getPlayerOrException(), 'help')
    return 1
  })
  Object.keys(EVERLIT_TRIAL_ROUTES).forEach(function (key) {
    root.then(c.literal(key).executes(function (ctx) {
      return everlitTrialStart(ctx.getSource().getPlayerOrException(), key, Date.now())
    }))
  })
  var top = c.literal('top').executes(function (ctx) {
    ctx.getSource().getPlayerOrException().tell(Text.translate('everlit.race.help'))
    return 1
  })
  var clear = c.literal('clear').requires(function (source) { return source.hasPermission(2) })
  everlitRaceBoards().forEach(function (board) {
    top.then(c.literal(board).executes(function (ctx) { return everlitRaceShow(ctx.getSource().getPlayerOrException(), board) }))
    clear.then(c.literal(board).executes(function (ctx) {
      var source = ctx.getSource()
      source.getServer().persistentData.remove('everlit_race_top_' + board)
      source.sendSystemMessage(Text.translate('everlit.race.clear', Text.translate('everlit.race.board.' + board)))
      return 1
    }))
  })
  root.then(top)
  root.then(clear)
  event.register(root)
})

global.everlitTrialEligible = everlitTrialEligible
global.everlitRace = {record: everlitRaceRecord, rows: everlitRaceRows, lamps: everlitRaceLamps, seen: everlitRaceSeen, lit: everlitRaceLit, played: everlitRacePlayed, time: everlitRaceTime, boards: everlitRaceBoards}
global.everlitTrialProgress = everlitTrialProgress
