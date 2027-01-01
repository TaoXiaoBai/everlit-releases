// 序章选做。只为登记过岸灯的玩家采样，不加区块票，不代放火把或移动船。
var everlitOarTrips = {}

function everlitOarEligible(p) {
  return String(p.level.dimension) == 'minecraft:overworld' && p.isAlive() && !p.isCreative() && !p.isSpectator()
}

function everlitOarReady(p) {
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(p)
  if (!team) return false
  var pages = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE.getAllChapters()
  for (var i = 0; i < pages.size(); i++) {
    var page = pages.get(i)
    if (String(page.getCodeString()) != '16FA3D5B097B1459') continue
    var qs = page.getQuests()
    for (var j = 0; j < qs.size(); j++) {
      var q = qs.get(j)
      if (String(q.getCodeString()) == '2FECA8103FF7F107') return team.isCompleted(q)
    }
    break
  }
  return false
}

function everlitOarTell(p, key) {
  p.tell(Text.translate('everlit.firstoar.' + key))
}

function everlitOarMark(p, key, check) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var adv = p.server.getAdvancements().getAdvancement(new Loc('everlit', 'firstoar/' + key))
  if (!adv) throw Error('Missing firstoar/' + key)
  var book = p.getAdvancements()
  if (check) return book.getOrStartProgress(adv).isDone()
  if (!book.getOrStartProgress(adv).isDone() && !book.award(adv, 'record')) throw Error('Cannot record firstoar/' + key)
  everlitOarTell(p, key)
}

function everlitOarDist(x, z, pos) {
  var dx = x - pos.getX() - 0.5, dz = z - pos.getZ() - 0.5
  return dx*dx + dz*dz
}

function everlitOarTorch(level, pos) {
  return level.isLoaded(pos) && String(level.getBlock(pos).id) == 'minecraft:torch'
}

function everlitOarEdge(level, pos) {
  var bank = pos.below()
  for (var h = 0; h < 2; h++) {
    var around = [bank.north(), bank.south(), bank.east(), bank.west()]
    for (var j = 0; j < around.length; j++) {
      if (level.isLoaded(around[j]) && level.isWaterAt(around[j])) return true
    }
    bank = bank.below()
  }
  return false
}

BlockEvents.rightClicked('minecraft:torch', function (event) {
  var p = event.player
  if (p.level.isClientSide() || String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:stick' ||
      !p.isShiftKeyDown() || p.getVehicle() || !everlitOarEligible(p) || !everlitOarReady(p) ||
      everlitOarMark(p, 'home', true)) return
  var pos = event.block.getPos()
  if (!everlitOarTorch(p.level, pos) || !everlitOarEdge(p.level, pos)) return everlitOarTell(p, 'edge')
  everlitOarTrips[String(p.uuid)] = {home:pos, age:0, strokes:0}
  everlitOarMark(p, 'lamp')
  event.cancel()
})

// 放置事件仍可能被领地等规则拒绝。下个玩家刻再读实物及下船位置。
BlockEvents.placed('minecraft:torch', function (event) {
  var p = event.player
  if (!p || p.level.isClientSide()) return
  var s = everlitOarTrips[String(p.uuid)]
  if (s && s.away && !s.far && !p.getVehicle() && everlitOarEligible(p)) s.pending = event.block.getPos()
})

function everlitOarTick(p, s) {
  var level = p.level
  if (!everlitOarEligible(p) || ++s.age > 6000 || Math.abs(p.y - s.home.getY()) > 12 ||
      everlitOarDist(p.x, p.z, s.home) > 48*48 || !everlitOarTorch(level, s.home) ||
      (s.far && !everlitOarTorch(level, s.far))) return 'retry'
  var v = p.getVehicle()
  if (s.pending) {
    var pos = s.pending
    s.pending = null
    var parked = level.getEntity(Java.loadClass('java.util.UUID').fromString(s.hull))
    if (!parked || !parked.isAlive() || String(parked.uuid) != s.hull) return 'retry'
    if (v || !p.onGround() || p.isInWater() || !everlitOarTorch(level, pos) || !everlitOarEdge(level, pos) ||
        everlitOarDist(pos.getX()+0.5, pos.getZ()+0.5, s.home) < 256 ||
        everlitOarDist(p.x, p.z, pos) > 25 || everlitOarDist(parked.x, parked.z, pos) > 36 ||
        Math.abs(parked.y - pos.getY()) > 4) {
      everlitOarTell(p, 'closer')
      return ''
    }
    s.far = pos
    s.strokes = 0
    s.lastX = parked.x
    s.lastZ = parked.z
    everlitOarMark(p, 'bank')
  }
  if (!v) return ''
  if (s.hull && String(v.uuid) != s.hull) return 'retry'
  if (String(v.type) != 'minecraft:boat' || !v.isAlive()) return ''
  var pilot = v.getControllingPassenger()
  if (!pilot || String(pilot.uuid) != String(p.uuid)) return ''
  var distance = everlitOarDist(v.x, v.z, s.home)
  var wet = v.blockPosition()
  if (!level.isLoaded(wet) || !level.isWaterAt(wet)) return ''
  if (!s.hull) {
    if (distance > 36 || Math.abs(v.y - s.home.getY()) > 4) return ''
    // 锁定版 KubeJS 通过 uuid 属性提供船的标识，靠岸后转回 UUID 查找原船。
    s.hull = String(v.uuid)
    s.lastX = v.x
    s.lastZ = v.z
    everlitOarTell(p, 'aboard')
  }
  var dx = v.x - s.lastX, dz = v.z - s.lastZ
  s.lastX = v.x
  s.lastZ = v.z
  if (dx*dx + dz*dz > 16) return 'retry'
  if ((v.getPaddleState(0) || v.getPaddleState(1)) && dx*dx + dz*dz > 0.0001) s.strokes++
  if (s.strokes < 4) return ''
  if (!s.away && distance >= 256) {
    s.away = true
    everlitOarMark(p, 'away')
  } else if (s.far && distance <= 25 && Math.abs(v.y - s.home.getY()) <= 4) {
    everlitOarMark(p, 'home')
    return 'done'
  }
  return ''
}

PlayerEvents.tick(function (event) {
  var p = event.player, id = String(p.uuid), s = everlitOarTrips[id]
  if (!s) return
  var result = everlitOarTick(p, s)
  if (!result) return
  delete everlitOarTrips[id]
  if (result == 'retry') everlitOarTell(p, 'retry')
})

PlayerEvents.loggedOut(function (event) {
  delete everlitOarTrips[String(event.player.uuid)]
})
