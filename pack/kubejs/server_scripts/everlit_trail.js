// priority: 20
// 选做实景任务。进度由游戏保存。只把进行中的现场放在内存，离线后可从头重试。
var everlitTrailSessions = {}

function everlitTrailActor(p) {
  return p && !p.level.isClientSide() && p.isAlive() && !p.isSpectator() && !p.isCreative() &&
    String(p.level.dimension) == 'minecraft:overworld'
}

function everlitTrailReady(p, chapter, start) {
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(p)
  if (!team) return false
  var pages = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE.getAllChapters()
  for (var i = 0; i < pages.size(); i++) {
    var page = pages.get(i)
    if (String(page.getCodeString()) != chapter) continue
    var quests = page.getQuests()
    for (var j = 0; j < quests.size(); j++) {
      var q = quests.get(j)
      if (String(q.getCodeString()) == start) return team.isCompleted(q)
    }
    break
  }
  return false
}

global.everlitTrail = function (name, chapter, start, steps, update) {
  function notify(p, key) { p.tell(Text.translate('everlit.' + name + '.' + key)) }
  function entry(p, step) {
    var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
    var a = p.server.getAdvancements().getAdvancement(new Loc('everlit', name + '/' + step))
    if (!a) throw Error('Missing ' + name + '/' + step)
    return a
  }
  function canStart(p) {
    return everlitTrailActor(p) && !p.getAdvancements().getOrStartProgress(entry(p, steps[steps.length-1])).isDone() &&
      everlitTrailReady(p, chapter, start)
  }
  function get(p) {
    if (!p || p.level.isClientSide()) return null
    var mine = everlitTrailSessions[String(p.uuid)]
    return mine && mine[name]
  }
  function begin(p, s) {
    if (!canStart(p)) return false
    var key = String(p.uuid)
    if (!everlitTrailSessions[key]) everlitTrailSessions[key] = {}
    s.age = 0
    s.step = 0
    s.tick = update
    s.stop = stop
    everlitTrailSessions[key][name] = s
    return true
  }
  function stop(p, finished) {
    var key = String(p.uuid), mine = everlitTrailSessions[key]
    if (!mine || !mine[name]) return
    delete mine[name]
    if (!finished) notify(p, 'retry')
    for (var task in mine) return
    delete everlitTrailSessions[key]
  }
  function pass(p, s, step) {
    if (!everlitTrailActor(p) || get(p) !== s || steps[s.step] != step) return false
    var a = entry(p, step), tracker = p.getAdvancements()
    if (!tracker.getOrStartProgress(a).isDone() && !tracker.award(a, 'record')) throw Error('Cannot record ' + name + '/' + step)
    s.step++
    notify(p, step)
    if (s.step == steps.length) stop(p, true)
    return true
  }
  return { begin:begin, get:get, pass:pass, stop:stop, tell:notify, canStart:canStart }
}

PlayerEvents.tick(function (event) {
  var p = event.player, mine = everlitTrailSessions[String(p.uuid)]
  if (!mine) return
  for (var name in mine) {
    var s = mine[name], at = s.at
    var dx = p.x-at.getX()-0.5, dy = p.y-at.getY(), dz = p.z-at.getZ()-0.5
    var range = s.range || 12
    if (!everlitTrailActor(p) || ++s.age > 4800 || dx*dx+dy*dy+dz*dz > range*range || !p.level.isLoaded(at)) s.stop(p)
    else s.tick(p, s)
  }
})

PlayerEvents.loggedOut(function (event) {
  delete everlitTrailSessions[String(event.player.uuid)]
})
