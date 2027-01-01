// 拓荒选做。只跟踪登记者亲手丢出的单粒种子。不扫描实体，不移动掉落物，不替玩家播种。
var everlitSeedRuns = {}

function everlitSeedFits(p) {
  return p.isAlive() && !p.isSpectator() && !p.isCreative() && String(p.level.dimension) == 'minecraft:overworld'
}

function everlitSeedReady(p) {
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

function everlitSeedTell(p, key) {
  p.tell(Text.translate('everlit.seedrun.' + key))
}

function everlitSeedMark(p, key, check) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var a = p.server.getAdvancements().getAdvancement(new Loc('everlit', 'seedrun/' + key))
  if (!a) throw Error('Missing seedrun/' + key)
  var tracker = p.getAdvancements()
  if (check) return tracker.getOrStartProgress(a).isDone()
  if (!tracker.getOrStartProgress(a).isDone() && !tracker.award(a, 'record')) throw Error('Cannot record seedrun/' + key)
  everlitSeedTell(p, key)
}

// 圆石在上游端壁，水面依次为 0..5。允许在下游任一岸把泥土翻成耕地。
function everlitSeedChannel(level, s) {
  if (!level.isLoaded(s.head) || String(level.getBlock(s.head).id) != 'minecraft:cobblestone') return false
  for (var i = 0; i < 6; i++) {
    var at = s.cells[i]
    if (!level.isLoaded(at)) return false
    var b = level.getBlock(at)
    if (String(b.id) != 'minecraft:water' || String(b.properties.get('level')) != String(i)) return false
  }
  for (var j = 0; j < s.walls.length; j++) {
    var wall = s.walls[j]
    if (!level.isLoaded(wall) || !level.getBlockState(wall).blocksMotion()) return false
  }
  return true
}

function everlitSeedNear(p, at, radius) {
  var dx = p.x - at.getX() - 0.5, dy = p.y - at.getY(), dz = p.z - at.getZ() - 0.5
  return dx*dx + dy*dy + dz*dz <= radius*radius
}

BlockEvents.rightClicked('minecraft:cobblestone', function (event) {
  var p = event.player
  if (p.level.isClientSide() || String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:stick' ||
      !p.isShiftKeyDown() || !everlitSeedFits(p)) return
  var head = event.block.getPos(), dir = [[1,0],[-1,0],[0,1],[0,-1]], wet = false
  for (var n = 0; n < dir.length; n++) {
    var dx = dir[n][0], dz = dir[n][1], start = head.offset(dx,0,dz)
    if (!p.level.isLoaded(start) || !p.level.isWaterAt(start)) continue
    if (!wet && (!everlitSeedReady(p) || everlitSeedMark(p, 'sow', true))) return
    wet = true
    var s = {head:head, cells:[], walls:[head.offset(7*dx,0,7*dz)], age:0}
    for (var j = 1; j <= 6; j++) {
      var at = head.offset(j*dx,0,j*dz)
      s.cells.push(at)
      s.walls.push(at.below(), at.offset(dz,0,dx), at.offset(-dz,0,-dx))
    }
    if (!everlitSeedChannel(p.level, s)) continue
    everlitSeedRuns[String(p.uuid)] = s
    everlitSeedMark(p, 'channel')
    event.cancel()
    return
  }
  if (wet) everlitSeedTell(p, 'shape')
})

ItemEvents.dropped('minecraft:wheat_seeds', function (event) {
  var p = event.player, s = everlitSeedRuns[String(p.uuid)]
  if (!s || s.caught || s.drop || !everlitSeedFits(p) || !everlitSeedNear(p, s.cells[0], 4)) return
  if (event.item.getCount() != 1) return everlitSeedTell(p, 'single')
  s.drop = String(event.itemEntity.uuid)
  s.flight = 0
  s.last = -1
})

function everlitSeedCell(s, entity) {
  var pos = entity.blockPosition()
  for (var i = 0; i < 6; i++) if (s.cells[i].equals(pos)) return i
  return -1
}

function everlitSeedAgain(p, s) {
  s.drop = null
  everlitSeedTell(p, 'miss')
}

// 只认拾取成功事件。原掉落物在入包时可能已清空，因此读入包数量和实体编号。
ItemEvents.pickedUp('minecraft:wheat_seeds', function (event) {
  var p = event.player, s = everlitSeedRuns[String(p.uuid)]
  if (!s || s.drop != String(event.itemEntity.uuid) || !everlitSeedFits(p)) return
  // 玩家拾取可能先于本刻采样。用拾取事件本身补最后一步，仍然不许跳格。
  var cell = everlitSeedCell(s, event.itemEntity)
  if (cell < 4 || cell < s.last || cell > s.last + 1 || event.item.getCount() != 1 ||
      !everlitSeedNear(p, s.cells[5], 3) || !everlitSeedChannel(p.level, s)) return everlitSeedAgain(p, s)
  s.drop = null
  s.caught = true
  everlitSeedMark(p, 'catch')
})

BlockEvents.placed('minecraft:wheat', function (event) {
  var p = event.player
  if (!p || p.level.isClientSide()) return
  var s = everlitSeedRuns[String(p.uuid)]
  if (!s || !s.caught || !everlitSeedFits(p)) return
  var soil = event.block.getPos().below(), end = s.cells[5]
  if (soil.getY() != end.getY() || Math.abs(soil.getX()-end.getX()) + Math.abs(soil.getZ()-end.getZ()) != 1)
    return everlitSeedTell(p, 'beside')
  s.plant = event.block.getPos()
})

function everlitSeedTick(p, s) {
  var level = p.level
  if (!everlitSeedFits(p) || ++s.age > 4800 || !everlitSeedNear(p, s.head, 12)) return 'retry'
  if ((s.plant || s.drop || s.age % 20 == 0) && !everlitSeedChannel(level, s)) return 'retry'
  if (s.plant) {
    var crop = s.plant
    s.plant = null
    if (!level.isLoaded(crop) || String(level.getBlock(crop).id) != 'minecraft:wheat' ||
        String(level.getBlock(crop.below()).id) != 'minecraft:farmland') return ''
    everlitSeedMark(p, 'sow')
    return 'done'
  }
  if (!s.drop) return ''
  var grain = level.getEntity(Java.loadClass('java.util.UUID').fromString(s.drop))
  if (!grain || !grain.isAlive() || String(grain.item.id) != 'minecraft:wheat_seeds' ||
      grain.item.getCount() != 1 || ++s.flight > 400) return everlitSeedAgain(p, s)
  var i = everlitSeedCell(s, grain)
  // 抛物线经过水面不算。必须从头两格入水，之后每格连续经过，不能从上游瞬移到终点。
  if (s.last < 0) {
    if (i < 0 || !grain.isInWater()) {
      if (s.flight > 40) everlitSeedAgain(p, s)
      return ''
    }
    if (i > 1) return everlitSeedAgain(p, s)
    everlitSeedMark(p, 'launch')
  } else if (i < s.last || i > s.last + 1) return everlitSeedAgain(p, s)
  s.last = i
  return ''
}

PlayerEvents.tick(function (event) {
  var p = event.player, id = String(p.uuid), s = everlitSeedRuns[id]
  if (!s) return
  var result = everlitSeedTick(p, s)
  if (!result) return
  delete everlitSeedRuns[id]
  if (result == 'retry') everlitSeedTell(p, 'retry')
})

PlayerEvents.loggedOut(function (event) {
  delete everlitSeedRuns[String(event.player.uuid)]
})
