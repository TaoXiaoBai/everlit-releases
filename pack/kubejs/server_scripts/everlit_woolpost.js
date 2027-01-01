// 会走的路标。跟随过程只用玩家与羊的实测位置，不改动物 AI、归属、掉落或方块。
var everlitWoolTrips = {}

function everlitWoolFit(p) {
  return p.isAlive() && !p.isSpectator() && !p.isCreative() && String(p.level.dimension) == 'minecraft:overworld'
}

function everlitWoolReady(p) {
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(p)
  if (!team) return false
  var pages = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE.getAllChapters()
  for (var i = 0; i < pages.size(); i++) {
    var page = pages.get(i)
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

function everlitWoolTell(p, key) {
  p.tell(Text.translate('everlit.woolpost.' + key))
}

function everlitWoolMark(p, key, check) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var entry = p.server.getAdvancements().getAdvancement(new Loc('everlit', 'woolpost/' + key))
  if (!entry) throw Error('Missing woolpost/' + key)
  var tracker = p.getAdvancements()
  if (check) return tracker.getOrStartProgress(entry).isDone()
  if (!tracker.getOrStartProgress(entry).isDone() && !tracker.award(entry, 'record')) throw Error('Cannot record woolpost/' + key)
  everlitWoolTell(p, key)
}

function everlitWoolOffset(s, actor) {
  var dx = actor.x - s.x, dz = actor.z - s.z
  return dx*dx + dz*dz
}

ItemEvents.entityInteracted(function (event) {
  var p = event.player, sheep = event.target
  if (p.level.isClientSide() || String(sheep.type) != 'minecraft:sheep') return
  // 同刻前一把剪刀可能被领地阻止。羊仍有毛时，只有最后一次剪毛请求可等候实物复核。
  if (String(event.item.id) == 'minecraft:shears' && !sheep.isSheared()) {
    for (var owner in everlitWoolTrips) {
      var prev = everlitWoolTrips[owner]
      if (prev.uuid == String(sheep.uuid)) prev.pending = null
    }
  }
  if (String(event.hand) != 'MAIN_HAND' || !everlitWoolFit(p)) return
  var id = String(p.uuid), s = everlitWoolTrips[id]
  if (p.isShiftKeyDown() && event.item.hasTag('minecraft:wooden_fences')) {
    if (!everlitWoolReady(p) || everlitWoolMark(p, 'flag', true)) return
    if (!sheep.isAlive() || sheep.isSheared() || sheep.isBaby() || sheep.isLeashed() || sheep.getVehicle())
      return everlitWoolTell(p, 'adult')
    everlitWoolTrips[id] = {uuid:String(sheep.uuid), x:sheep.x, z:sheep.z, lastX:sheep.x, lastZ:sheep.z,
      age:0, led:0}
    everlitWoolMark(p, 'guide')
    event.cancel()
    return
  }
  if (!s || s.site || !s.walk || s.uuid != String(sheep.uuid) || String(event.item.id) != 'minecraft:shears' ||
      !sheep.isAlive() || sheep.isSheared() || sheep.isLeashed()) return
  // 保留原版交互。下一刻同一只羊确实被剪过，才记录位置和毛色。
  s.pending = {pos:sheep.blockPosition(), wool:'minecraft:' + sheep.getColor().getSerializedName() + '_wool'}
})

function everlitWoolClose(at, site) {
  var dx = at.getX()-site.getX(), dy = at.getY()-site.getY(), dz = at.getZ()-site.getZ()
  return dx*dx + dy*dy + dz*dz <= 36
}

BlockEvents.placed(function (event) {
  var p = event.player
  if (!p || p.level.isClientSide()) return
  var s = everlitWoolTrips[String(p.uuid)]
  if (!s || !s.site || !event.block.hasTag('minecraft:wool')) return
  var at = event.block.getPos()
  if (!everlitWoolClose(at, s.site) || String(event.block.id) != s.wool) return everlitWoolTell(p, 'match')
  s.post = at
})

function everlitWoolTick(p, s) {
  var level = p.level
  if (!everlitWoolFit(p) || ++s.age > 4800) return 'retry'
  if (s.site) {
    var at = s.post
    if (!at) return ''
    s.post = null
    if (!level.isLoaded(at) || !level.isLoaded(at.below()) || String(level.getBlock(at).id) != s.wool ||
        !level.getBlock(at.below()).hasTag('minecraft:wooden_fences')) {
      everlitWoolTell(p, 'match')
      return ''
    }
    everlitWoolMark(p, 'flag')
    return 'done'
  }
  var sheep = level.getEntity(Java.loadClass('java.util.UUID').fromString(s.uuid))
  if (!sheep || !sheep.isAlive() || String(sheep.type) != 'minecraft:sheep' || sheep.isBaby() ||
      sheep.getVehicle() || sheep.isLeashed()) return 'retry'
  var dx = p.x-sheep.x, dy = p.y-sheep.y, dz = p.z-sheep.z
  var gap = dx*dx + dz*dz + dy*dy
  if (gap > 16*16) return 'retry'
  if (sheep.isSheared()) {
    if (!s.pending || !s.walk) return 'retry'
    s.site = s.pending.pos
    s.wool = s.pending.wool
    everlitWoolMark(p, 'clip')
    return ''
  }
  s.pending = null
  if (s.walk) return ''
  var mx = sheep.x-s.lastX, mz = sheep.z-s.lastZ, moved = mx*mx + mz*mz
  s.lastX = sheep.x
  s.lastZ = sheep.z
  if (moved > 4) return 'retry'
  // 只累计玩家步行持麦时羊朝他靠近的水平路程，另核对离起点的直线距离，原地兜圈不算。
  if (mx*dx + mz*dz <= 0 || gap > 100 || p.getVehicle() || String(p.getMainHandItem().id) != 'minecraft:wheat') return ''
  s.led += Math.sqrt(moved)
  if (s.led >= 6 && everlitWoolOffset(s, sheep) >= 64 && everlitWoolOffset(s, p) >= 36) {
    s.walk = true
    everlitWoolMark(p, 'walk')
  }
  return ''
}

PlayerEvents.tick(function (event) {
  var p = event.player, id = String(p.uuid), s = everlitWoolTrips[id]
  if (!s) return
  var result = everlitWoolTick(p, s)
  if (!result) return
  delete everlitWoolTrips[id]
  if (result == 'retry') everlitWoolTell(p, 'retry')
})

PlayerEvents.loggedOut(function (event) {
  delete everlitWoolTrips[String(event.player.uuid)]
})
