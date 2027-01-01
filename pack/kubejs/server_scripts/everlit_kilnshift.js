// 明明还有火。只在亲手关上冷炉后观察原方块实体，读数不改物料、火时或容器。
var everlitKilnJobs = {}

function everlitKilnFits(p) {
  return p.isAlive() && !p.isSpectator() && !p.isCreative() &&
    String(p.level.dimension) == 'minecraft:overworld'
}

function everlitKilnReady(p) {
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(p)
  if (!team) return false
  var chapters = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE.getAllChapters()
  // FTB 的编号是长整数。按原字符串核对「拓荒」，避免经 JavaScript 数值转换丢精度。
  for (var i = 0; i < chapters.size(); i++) {
    var page = chapters.get(i)
    if (String(page.getCodeString()) != '390FC9D58989DBE2') continue
    var quests = page.getQuests()
    for (var j = 0; j < quests.size(); j++) {
      var q = quests.get(j)
      if (String(q.getCodeString()) == '5004798E69F99D7A') return team.isCompleted(q)
    }
    break
  }
  return false
}

function everlitKilnStamp(p, key, checkOnly) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var a = p.server.getAdvancements().getAdvancement(new Loc('everlit', 'kilnshift/' + key))
  if (!a) throw Error('Missing kilnshift/' + key)
  var tracker = p.getAdvancements()
  if (tracker.getOrStartProgress(a).isDone()) return true
  if (checkOnly) return false
  if (!tracker.award(a, 'record')) throw Error('Cannot record kilnshift/' + key)
  return true
}

function everlitKilnRead(be) {
  var tag = be.saveWithoutMetadata()
  function item(i) {
    var stack = be.getItem(i)
    if (stack.isEmpty()) return ''
    return stack.getCount() == 1 && stack.nbt == null ? String(stack.id) : 'other'
  }
  return {input:item(0), fuel:item(1), output:item(2),
    burn:Number(tag.getShort('BurnTime')), cook:Number(tag.getShort('CookTime'))}
}

function everlitKilnClose(p, menu) {
  if (!everlitKilnFits(p) || String(p.getOffhandItem().id) != 'minecraft:stick') return
  var FurnaceMenu = Java.loadClass('net.minecraft.world.inventory.FurnaceMenu')
  if (!(menu instanceof FurnaceMenu)) return
  var Furnace = Java.loadClass('net.minecraft.world.level.block.entity.FurnaceBlockEntity')
  var be = menu.slots.get(0).container
  if (!(be instanceof Furnace) || !be.getLevel() || !be.getLevel().equals(p.level)) return
  var pos = be.getBlockPos()
  if (!p.level.isLoaded(pos) || !be.equals(p.level.getBlockEntity(pos))) return
  var read = everlitKilnRead(be)
  if (read.input != 'minecraft:sand' || read.fuel || read.output || read.burn || read.cook) return
  var id = String(p.uuid)
  if (everlitKilnJobs[id] || !everlitKilnReady(p) || everlitKilnStamp(p, 'stone', true)) return
  everlitKilnStamp(p, 'cold')
  everlitKilnJobs[id] = {be:be, pos:pos, age:0, phase:'sand', last:0, progress:0, stuck:0}
  p.tell(Text.translate('everlit.kilnshift.cold'))
}

PlayerEvents.inventoryClosed(function (event) {
  var p = event.player
  if (!p.level.isClientSide()) everlitKilnClose(p, event.inventoryContainer)
})

// 每四刻采样一次。两次烧制均须见到上升中的白箭头和同台新出料，不能拿旧成品代替。
function everlitKilnTick(p, job) {
  var pos = job.pos, level = p.level
  if (!everlitKilnFits(p) || ++job.age > 3600) return 'retry'
  var dx = p.x - pos.getX() - 0.5, dy = p.y - pos.getY() - 0.5, dz = p.z - pos.getZ() - 0.5
  if (dx*dx + dy*dy + dz*dz > 64) return 'retry'
  if (job.age % 4 != 0) return ''
  if (!level.isLoaded(pos) || !job.be.equals(level.getBlockEntity(pos))) return 'retry'
  var r = everlitKilnRead(job.be)
  if (job.last && (r.burn <= 0 || r.burn > job.last)) return 'cooled'
  job.last = r.burn
  if (job.phase == 'sand') {
    if (!r.output) {
      if (r.input != 'minecraft:sand') return 'retry'
      if (r.cook > 0 && r.burn > 0) {
        if (r.cook > job.progress && job.progress > 0) job.hot = true
        job.progress = r.cook
      }
      return ''
    }
    if (!job.hot || r.output != 'minecraft:glass' || r.cook) return 'retry'
    everlitKilnStamp(p, 'glass')
    job.phase = 'blocked'
    job.progress = 0
    p.tell(Text.translate('everlit.kilnshift.glass'))
  }
  if (job.phase == 'blocked') {
    if (r.output != 'minecraft:glass' || r.cook) return 'early'
    if (!r.input) { job.stuck = 0; return '' }
    if (r.input != 'minecraft:cobblestone') return 'retry'
    // 第一次看见堵塞是起点，第六个样本才满一秒。
    if (++job.stuck == 6) {
      everlitKilnStamp(p, 'blocked')
      job.phase = 'clear'
      p.tell(Text.translate('everlit.kilnshift.blocked'))
    }
    return ''
  }
  if (job.phase == 'clear') {
    if (r.input != 'minecraft:cobblestone') return 'retry'
    if (r.output == 'minecraft:glass') return ''
    if (r.output) return 'retry'
    job.phase = 'stone'
  }
  if (!r.output) {
    if (r.input != 'minecraft:cobblestone') return 'retry'
    if (job.progress > 0 && r.cook > job.progress) job.recovered = true
    job.progress = r.cook
    return ''
  }
  if (!job.recovered || r.input || r.cook || r.output != 'minecraft:stone') return 'retry'
  everlitKilnStamp(p, 'stone')
  return 'stone'
}

PlayerEvents.tick(function (event) {
  var p = event.player, id = String(p.uuid), job = everlitKilnJobs[id]
  if (!job) return
  var done = everlitKilnTick(p, job)
  if (!done) return
  delete everlitKilnJobs[id]
  p.tell(Text.translate('everlit.kilnshift.' + done))
})

PlayerEvents.loggedOut(function (event) {
  delete everlitKilnJobs[String(event.player.uuid)]
})
