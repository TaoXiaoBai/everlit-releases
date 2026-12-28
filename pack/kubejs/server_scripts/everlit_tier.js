// 三档难度的总入口：标准、旅人、专家。
// 专家档的配方切换和数据包归 everlit_expert.js 管。这里管什么时候能选、谁能选，以及旅人档的三条规则。
// 所有玩家共用世界选择。旅人档不动配方，选定当场生效。
var EVERLIT_TIER_KEY = 'everlit_tier_rule' // 0 还没选，1 选了标准，2 锁定旅人
var EVERLIT_TIER_CLOCK = 'everlit_tier_clock' // 有玩家在线的刻数
var EVERLIT_TIER_WINDOW = 24000
var EVERLIT_TIER_REMIND = 18000
var EVERLIT_TIER_HURT = 0.75

function everlitTierTraveler(server) {
  return server != null && server.persistentData.getInt(EVERLIT_TIER_KEY) == 2 &&
    !(global.everlitExpert && global.everlitExpert.on(server))
}

// open 还没选，standard、traveler 已选，expert 已生效，waiting 锁定了专家档但还没重进世界。
function everlitTierNow(server) {
  var expert = global.everlitExpert
  if (expert && expert.on(server)) return 'expert'
  if (expert && expert.pending(server)) return 'waiting'
  var rule = server.persistentData.getInt(EVERLIT_TIER_KEY)
  return rule == 2 ? 'traveler' : rule == 1 ? 'standard' : 'open'
}

// 首日按有人在线的时间算。服主开服后挂着没人进，不会把选择的时间耗掉。
// 旧世界没有这个计数，从灯塔的时钟接着算，早就过了首日的照样算过期。
function everlitTierClock(server) {
  var data = server.persistentData
  return data.contains(EVERLIT_TIER_CLOCK) ? data.getInt(EVERLIT_TIER_CLOCK) : Number(global.everlitBeacon.now(server))
}

function everlitTierEarly(p) {
  var server = p.server
  return everlitTierClock(server) < EVERLIT_TIER_WINDOW && !global.everlitBeacon.load(server).length &&
    !p.stages.has('everlit_lit_ch1') && !p.stages.has('everlit_lit_final')
}

function everlitTierOwner(source) {
  return source.hasPermission(2) || source.getServer().isSingleplayerOwner(source.getPlayerOrException().getGameProfile())
}

function everlitTierMinutes(server) {
  return Math.max(1, Math.ceil((EVERLIT_TIER_WINDOW - everlitTierClock(server)) / 1200))
}

// ready 可以选，owner 没有权限，late 过了时间，locked 已经锁定。
function everlitTierGate(source) {
  var p = source.getPlayerOrException()
  var now = everlitTierNow(p.server)
  if (now != 'open' && now != 'standard') return 'locked'
  if (!everlitTierOwner(source)) return 'owner'
  return everlitTierEarly(p) ? 'ready' : 'late'
}

function everlitTierPick(source, name) {
  if (['standard', 'traveler', 'expert'].indexOf(name) < 0) return 'late'
  var gate = everlitTierGate(source)
  if (gate != 'ready') return gate
  var p = source.getPlayerOrException()
  var server = p.server
  if (name == 'expert') return global.everlitExpert.start(source)
  server.persistentData.putInt(EVERLIT_TIER_KEY, name == 'traveler' ? 2 : 1)
  if (name == 'traveler') server.players.forEach(function (other) { everlitTierCredit(other) })
  return name
}

function everlitTierTell(p, key, value) {
  var name = 'everlit.tier.' + key
  p.tell(value == null ? Text.translate(name) : Text.translate(name, String(value)))
}

// 结果先告诉选的人。锁定的档位全服都要知道，其他人另发一行。
function everlitTierReport(p, name, result) {
  if (result == 'started' || result == 'unavailable' || result == 'pending' || result == 'on') {
    p.tell(Text.translate('everlit.expert.' + result))
  } else {
    everlitTierTell(p, 'pick.' + result, result == 'standard' ? everlitTierMinutes(p.server) : null)
  }
  if (result != 'traveler' && result != 'started') return
  var players = p.server.players
  for (var i = 0; i < players.size(); i++) {
    var other = players.get(i)
    if (String(other.uuid) != String(p.uuid)) everlitTierTell(other, 'all.' + (result == 'started' ? 'expert' : 'traveler'))
  }
}

function everlitTierChoose(p, name) {
  if (name == 'later') {
    if (everlitTierNow(p.server) == 'open') everlitTierTell(p, 'later', everlitTierMinutes(p.server))
    return
  }
  var result = everlitTierPick(p.createCommandSourceStack(), name)
  everlitTierReport(p, name, result)
  p.sendData('everlit_tier', {done: result})
}

function everlitTierOpen(p) {
  var server = p.server
  p.sendData('everlit_tier', {open: 1, left: everlitTierMinutes(server), single: server.isSingleplayer() ? 1 : 0})
}

function everlitTierShow(source) {
  var p = source.getPlayerOrException()
  var now = everlitTierNow(p.server)
  everlitTierTell(p, 'now.' + now)
  var gate = everlitTierGate(source)
  if (gate == 'ready') everlitTierOpen(p)
  else if (gate != 'locked') everlitTierTell(p, 'pick.' + gate)
  return 1
}

// ---------- 旅人档：交差减半 ----------
// 任务书里的交差任务每队一份进度。轮到这一项时替玩家记上一半，任务条直接显示剩下多少，东西照常上交。
// 只抬到一半，不做加法。组队、退队、重登都会再核一遍，重复几次也不会多给。
var EVERLIT_TIER_BOOK = null
var EVERLIT_TIER_TASKS = null

function everlitTierTasks() {
  var file = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE
  if (file == null) return []
  if (EVERLIT_TIER_TASKS != null && EVERLIT_TIER_BOOK == file) return EVERLIT_TIER_TASKS
  var List = Java.loadClass('java.util.ArrayList')
  var found = []
  var chapters = file.getAllChapters()
  for (var i = 0; i < chapters.size(); i++) {
    var quests = chapters.get(i).getQuests()
    for (var j = 0; j < quests.size(); j++) {
      var quest = quests.get(j)
      if (!global.everlitTributes[String(quest.getCodeString()).toUpperCase()]) continue
      var tasks = new List(quest.getTasks())
      for (var k = 0; k < tasks.size(); k++) found.push({quest: quest, task: tasks.get(k)})
    }
  }
  EVERLIT_TIER_BOOK = file
  EVERLIT_TIER_TASKS = found
  return found
}

function everlitTierCreditData(data) {
  if (data == null || data.isLocked()) return 0
  var rows = everlitTierTasks()
  var raised = 0
  for (var i = 0; i < rows.length; i++) {
    var half = Math.floor(Number(rows[i].task.getMaxProgress()) / 2)
    if (Number(data.getProgress(rows[i].task)) >= half || !data.areDependenciesComplete(rows[i].quest)) continue
    data.setProgress(rows[i].task, half)
    raised++
  }
  return raised
}

function everlitTierCredit(p) {
  if (!everlitTierTraveler(p.server)) return 0
  var raised = everlitTierCreditData(Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(p))
  if (raised) everlitTierTell(p, 'credit')
  return raised
}

// 前置做完的下一刻就记上，玩家来不及先交。
FTBQuestsEvents.completed(function (event) {
  var p = event.getPlayer()
  if (!p || !everlitTierTraveler(p.server)) return
  p.server.scheduleInTicks(1, function () {
    if (p.server.players.contains(p)) everlitTierCredit(p)
  })
})

// ---------- 旅人档：怪物打得轻一些 ----------
// 只减怪物打玩家的那一下，首领不减。摔落、饥饿、玩家互殴和怪物之间都不变。
global.everlitTierHurt = function (event) {
  var victim = event.getEntity()
  if (!victim.isPlayer() || !everlitTierTraveler(victim.getServer())) return
  var attacker = event.getSource().getActual()
  if (!attacker || !attacker.isMonster() || global.everlitDanger.exempt(attacker)) return
  event.setAmount(event.getAmount() * EVERLIT_TIER_HURT)
}

ServerEvents.tick(function (event) {
  var server = event.server
  if (server.tickCount % 100 != 0) return
  var data = server.persistentData
  if (!data.contains(EVERLIT_TIER_CLOCK)) data.putInt(EVERLIT_TIER_CLOCK, Math.min(EVERLIT_TIER_WINDOW, everlitTierClock(server)))
  var players = server.players
  if (!players.size()) return
  var clock = data.getInt(EVERLIT_TIER_CLOCK)
  if (clock < EVERLIT_TIER_WINDOW) {
    data.putInt(EVERLIT_TIER_CLOCK, clock + 100)
    if (clock + 100 == EVERLIT_TIER_REMIND && everlitTierNow(server) == 'open') {
      for (var i = 0; i < players.size(); i++) {
        if (everlitTierGate(players.get(i).createCommandSourceStack()) == 'ready') {
          everlitTierTell(players.get(i), 'soon', everlitTierMinutes(server))
        }
      }
    }
  }
  if (everlitTierTraveler(server)) {
    for (var j = 0; j < players.size(); j++) everlitTierCredit(players.get(j))
  }
})

// 第一次进专家世界说一声已经生效。没选过的世界，能选的人看到选择界面，其他人看到一行说明。
PlayerEvents.loggedIn(function (event) {
  var p = event.player
  var now = everlitTierNow(event.server)
  if (now == 'traveler') {
    everlitTierCredit(p)
    return
  }
  if (now == 'expert') {
    if (p.stages.has('everlit_expert_seen')) return
    p.stages.add('everlit_expert_seen')
    p.tell(Text.translate('everlit.expert.live'))
    return
  }
  if (now != 'open' || !everlitTierEarly(p)) return
  if (everlitTierGate(p.createCommandSourceStack()) == 'ready') everlitTierOpen(p)
  else everlitTierTell(p, 'wait')
})

NetworkEvents.dataReceived('everlit_tier', function (event) {
  var name = event.data ? String(event.data.getString('pick')) : ''
  if (['later', 'standard', 'traveler', 'expert'].indexOf(name) >= 0) everlitTierChoose(event.player, name)
})

ServerEvents.commandRegistry(function (event) {
  var c = event.commands
  var root = c.literal('everlit_tier').executes(function (ctx) { return everlitTierShow(ctx.getSource()) })
  ;['standard', 'traveler', 'expert'].forEach(function (name) {
    root.then(c.literal(name).executes(function (ctx) {
      var source = ctx.getSource()
      var result = everlitTierPick(source, name)
      everlitTierReport(source.getPlayerOrException(), name, result)
      return ['standard', 'traveler', 'started'].indexOf(result) >= 0 ? 1 : 0
    }))
  })
  event.register(root)
})

global.everlitTier = {
  key: EVERLIT_TIER_KEY, clockKey: EVERLIT_TIER_CLOCK, hurt: EVERLIT_TIER_HURT,
  now: everlitTierNow, traveler: everlitTierTraveler, clock: everlitTierClock, early: everlitTierEarly,
  gate: everlitTierGate, pick: everlitTierPick, credit: everlitTierCredit, creditData: everlitTierCreditData,
  tasks: everlitTierTasks
}
