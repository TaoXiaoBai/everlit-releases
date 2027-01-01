// 给对岸回信。开着的一班只认登记人亲手拨动的这一组开关，脚本不改方块或物品。
var everlitReplyJobs = {}

function everlitReplyEligible(p) {
  return String(p.level.dimension) == 'minecraft:overworld' &&
    p.isAlive() && !p.isSpectator() && !p.isCreative()
}

function everlitReplyReady(p) {
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(p)
  if (!team) return false
  var pages = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE.getAllChapters()
  // 终章首页是勾选任务，不用第七次点灯或任务序号猜进度。
  for (var i = 0; i < pages.size(); i++) {
    var page = pages.get(i)
    if (String(page.getCodeString()) != '3E74BA9EF6F543A9') continue
    var qs = page.getQuests()
    for (var j = 0; j < qs.size(); j++) {
      var q = qs.get(j)
      if (String(q.getCodeString()) == '0DDD2178F20523B1') return team.isCompleted(q)
    }
    break
  }
  return false
}

function everlitReplyMark(p, key, check) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var adv = p.server.getAdvancements().getAdvancement(new Loc('everlit', 'replylight/' + key))
  if (!adv) throw Error('Missing replylight/' + key)
  var book = p.getAdvancements()
  if (book.getOrStartProgress(adv).isDone()) return true
  if (check) return false
  if (!book.award(adv, 'record')) throw Error('Cannot record replylight/' + key)
  return true
}

function everlitReplyTell(p, key) {
  p.tell(Text.translate('everlit.replylight.' + key))
}

function everlitReplyBlock(level, pos, id) {
  if (!level.isLoaded(pos)) return null
  var b = level.getBlock(pos)
  return String(b.id) == 'minecraft:' + id ? b.properties : null
}

function everlitReplyRead(level, job) {
  var lamp = everlitReplyBlock(level, job.lamp, 'redstone_lamp')
  var button = everlitReplyBlock(level, job.button, 'stone_button')
  var lever = everlitReplyBlock(level, job.lever, 'lever')
  if (!lamp || !button || !lever || String(button.get('face')) != 'floor' ||
      String(lever.get('face')) != 'wall' || String(lever.get('facing')) != job.side) return null
  return {lit:String(lamp.get('lit')) == 'true', pulse:String(button.get('powered')) == 'true',
    steady:String(lever.get('powered')) == 'true'}
}

BlockEvents.rightClicked('minecraft:redstone_lamp', function (event) {
  var p = event.player
  if (p.level.isClientSide() || String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:paper' ||
      !p.isShiftKeyDown() || !everlitReplyEligible(p) || !everlitReplyReady(p) || everlitReplyMark(p, 'shore', true)) return
  var pos = event.block.getPos(), id = String(p.uuid)
  for (var other in everlitReplyJobs) {
    if (other != id && pos.equals(everlitReplyJobs[other].lamp)) return everlitReplyTell(p, 'busy')
  }
  var sides = {north:pos.north(), south:pos.south(), east:pos.east(), west:pos.west()}
  for (var side in sides) {
    var job = {lamp:pos, button:pos.above(), lever:sides[side], side:side, phase:'wait', age:0, flashes:0}
    var read = everlitReplyRead(p.level, job)
    if (!read || read.lit || read.pulse || read.steady) continue
    everlitReplyJobs[id] = job
    everlitReplyMark(p, 'lamp')
    everlitReplyTell(p, 'lamp')
    event.cancel()
    return
  }
  everlitReplyTell(p, 'build')
})

// 右击事件先于原版开关变化。这里只记意图，随后逐刻读回按钮、拉杆和灯本身。
function everlitReplySwitch(event, button) {
  var p = event.player, job = everlitReplyJobs[String(p.uuid)]
  if (!job || p.level.isClientSide() || String(event.hand) != 'MAIN_HAND' || !everlitReplyEligible(p) ||
      !event.block.getPos().equals(button ? job.button : job.lever)) return
  if (job.phase != 'wait' || button != (job.flashes < 2)) return
  var read = everlitReplyRead(p.level, job)
  if (!read || read.lit || read.pulse || read.steady) return
  job.phase = button ? 'short' : 'long'
  job.ticks = 0
  job.lit = 0
}

BlockEvents.rightClicked('minecraft:stone_button', function (event) { everlitReplySwitch(event, true) })
BlockEvents.rightClicked('minecraft:lever', function (event) { everlitReplySwitch(event, false) })

// 同一刻拆掉又装回的开关也要重记，不能沿用上一套灯的脉冲。
function everlitReplyBroken(event) {
  if (event.level.isClientSide() || String(event.level.dimension) != 'minecraft:overworld') return
  var pos = event.block.getPos()
  for (var id in everlitReplyJobs) {
    var job = everlitReplyJobs[id]
    if (pos.equals(job.lamp) || pos.equals(job.button) || pos.equals(job.lever)) job.broken = true
  }
}

BlockEvents.broken('minecraft:redstone_lamp', everlitReplyBroken)
BlockEvents.broken('minecraft:stone_button', everlitReplyBroken)
BlockEvents.broken('minecraft:lever', everlitReplyBroken)

function everlitReplyTick(p, job) {
  if (job.broken || !everlitReplyEligible(p) || ++job.age > 6000) return 'retry'
  var x = p.x - job.lamp.getX() - 0.5, z = p.z - job.lamp.getZ() - 0.5, distance = x*x + z*z
  if (distance > 40*40 || Math.abs(p.y - job.lamp.getY()) > 32) return 'retry'
  var r = everlitReplyRead(p.level, job)
  if (!r) return 'retry'
  if (job.phase == 'wait') return r.pulse || r.steady || r.lit ? 'retry' : ''
  if (job.phase == 'short') {
    // 石头按钮通电 20 刻。允许首尾采样相差一刻，并等灯的延迟熄灭结束。
    if (r.steady || ++job.ticks > 28) return 'retry'
    if (r.pulse) {
      if (!r.lit || job.released) return 'retry'
      job.lit++
      return ''
    }
    if (job.lit < 19 || job.lit > 21) return 'retry'
    job.released = true
    if (r.lit) return ''
    job.released = false
    job.phase = 'wait'
    if (++job.flashes == 2) everlitReplyMark(p, 'flashes')
    everlitReplyTell(p, job.flashes == 1 ? 'once' : 'flashes')
    return ''
  }
  if (r.pulse || !r.steady || !r.lit) return 'retry'
  if (job.phase == 'long') {
    // 第一次看见常亮算起点，第四十一个连续样本才满两秒。
    if (++job.lit == 41) {
      everlitReplyMark(p, 'steady')
      job.phase = 'look'
      everlitReplyTell(p, 'steady')
    }
    return ''
  }
  if (distance < 16*16 || distance > 32*32 || p.isShiftKeyDown() || !p.isUsingItem() ||
      String(p.getUseItem().id) != 'minecraft:spyglass') return ''
  var hit = p.pick(48, 1, false)
  if (String(hit.getType()) != 'BLOCK' || !hit.getBlockPos().equals(job.lamp)) return ''
  everlitReplyMark(p, 'shore')
  return 'shore'
}

PlayerEvents.tick(function (event) {
  var p = event.player, id = String(p.uuid), job = everlitReplyJobs[id]
  if (!job) return
  var end = everlitReplyTick(p, job)
  if (!end) return
  delete everlitReplyJobs[id]
  everlitReplyTell(p, end)
})

PlayerEvents.loggedOut(function (event) {
  delete everlitReplyJobs[String(event.player.uuid)]
})
