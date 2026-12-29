// 回家的路。只有主手拿纸蹲下点门框才开始。脚程归本人，FTB 任务书仍按原团队规则记账。
var EVERLIT_WAY_OVER = 'minecraft:overworld'
var EVERLIT_WAY_NETHER = 'minecraft:the_nether'
var everlitWayTrips = {}  // 只连接同一刻的出发和抵达，绝不存进世界
var everlitWayReset = {}
var everlitWayWalking = {}

function everlitWayKey(p) {
  return 'everlit_wayhome_1_' + global.everlitAccountId(p)
}

function everlitWayRead(p) {
  var raw = String(p.server.persistentData.getString(everlitWayKey(p)))
  return raw ? JSON.parse(raw) : null
}

function everlitWaySave(p, s, step) {
  if (step == 'gate' || step == 'posts' || step == 'trace' || step == 'home') {
    var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
    var proof = p.server.getAdvancements().getAdvancement(new Loc('everlit', 'wayhome/' + step))
    if (!proof) throw Error('Missing wayhome/' + step)
    var book = p.getAdvancements()
    if (!book.getOrStartProgress(proof).isDone() && !book.award(proof, 'record')) {
      throw Error('Cannot record wayhome/' + step)
    }
  }
  s.step = step
  p.server.persistentData.putString(everlitWayKey(p), JSON.stringify(s))
  everlitWayWalking[String(p.uuid)] = step == 'posts'
  return step
}

function everlitWayEligible(p) {
  return p.isAlive() && !p.isSpectator() && !p.isCreative() && p.stages.has('everlit_lit_ch1')
}

function everlitWayTell(p, step) {
  p.tell(Text.translate('everlit.wayhome.' + step))
}

function everlitWayBlock(level, x, y, z) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  return level.isLoaded(new Pos(x, y, z)) ? level.getBlock(x, y, z) : null
}

// 从门内任一块沿门面定位底边。只读已加载区块，原版门洞最多 21 × 21。
function everlitWayGate(level, b) {
  if (!b || String(b.id) != 'minecraft:nether_portal') return null
  var axis = String(b.getProperties().get('axis'))
  if (axis != 'x' && axis != 'z') return null
  var dx = axis == 'x' ? 1 : 0, dz = 1 - dx
  function span(sx, sy, sz) {
    for (var i = 1; i <= 21; i++) {
      var at = everlitWayBlock(level, b.x + i * sx, b.y + i * sy, b.z + i * sz)
      if (!at) return -1
      if (String(at.id) != 'minecraft:nether_portal' || String(at.getProperties().get('axis')) != axis) return i - 1
    }
    return -1
  }
  var left = span(-dx, 0, -dz), right = span(dx, 0, dz), down = span(0, -1, 0), up = span(0, 1, 0)
  if (left < 0 || right < 0 || down < 0 || up < 0 || left + right < 1 || left + right > 20 ||
      up + down < 2 || up + down > 20) return null
  return {x:b.x - left * dx, y:b.y - down, z:b.z - left * dz, axis:axis, w:left + right + 1, h:down + up + 1}
}

function everlitWaySame(a, b) {
  return a && b && a.x == b.x && a.y == b.y && a.z == b.z && a.axis == b.axis && a.w == b.w && a.h == b.h
}

function everlitWayFrame(p, b) {
  var offsets = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]
  var found = null
  for (var i = 0; i < offsets.length; i++) {
    var d = offsets[i]
    var at = everlitWayBlock(p.level, b.x + d[0], b.y + d[1], b.z + d[2])
    var gate = everlitWayGate(p.level, at)
    if (!gate) continue
    if (found && !everlitWaySame(found, gate)) return 'ambiguous'
    found = gate
  }
  if (!found) return 'frame'
  var s = everlitWayRead(p)
  if (s && s.step == 'home') return 'home'
  var id = String(p.uuid), tick = p.server.getTickCount()
  if (s && s.step != 'ready') {
    var last = everlitWayReset[id]
    if (!last || !everlitWaySame(last.gate, found) || tick - last.tick > 200) {
      everlitWayReset[id] = {gate:found, tick:tick, x:b.x, y:b.y, z:b.z}
      return 'confirm'
    }
    if (tick - last.tick < 20 || (last.x == b.x && last.y == b.y && last.z == b.z)) return 'confirm'
  }
  delete everlitWayReset[id]
  return everlitWaySave(p, {start:found}, 'ready')
}

// 出发必须碰到门。原版出门时会把玩家略微挪开，因此到站允许相邻一格。
function everlitWayAtPlayer(p, arriving) {
  var x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z)
  var middle = everlitWayGate(p.level, everlitWayBlock(p.level, x, y, z))
  if (middle) return middle
  var r = arriving ? 1 : p.getBbWidth() / 2 - 0.001
  var found = null
  for (var i = Math.floor(p.x - r); i <= Math.floor(p.x + r); i++) {
    for (var k = Math.floor(p.z - r); k <= Math.floor(p.z + r); k++) {
      for (var j = arriving ? y - 1 : y; j <= Math.floor(p.y + p.getBbHeight() - 0.001); j++) {
        var gate = everlitWayGate(p.level, everlitWayBlock(p.level, i, j, k))
        if (!gate) continue
        if (found && !everlitWaySame(found, gate)) return null
        found = gate
      }
    }
  }
  return found
}

global.everlitWayLeave = function (event) {
  var p = event.getEntity()
  if (!p.isPlayer() || p.level.isClientSide()) return
  var id = String(p.uuid)
  delete everlitWayTrips[id]
  if (event.isCanceled()) return
  var from = String(p.level.dimension), to = String(event.getDimension().location())
  var outbound = from == EVERLIT_WAY_OVER && to == EVERLIT_WAY_NETHER
  if (!outbound && !(from == EVERLIT_WAY_NETHER && to == EVERLIT_WAY_OVER)) return
  var s = everlitWayRead(p)
  if (!s || s.step != (outbound ? 'ready' : 'trace') || !everlitWayEligible(p)) return
  // 原版 handleNetherPortal 在调用 changeDimension 前刚设置冷却。普通跨维指令没有这一步。
  if (p.getPortalCooldown() <= 0 || p.getPortalCooldown() != p.getDimensionChangingDelay()) return
  var gate = everlitWayAtPlayer(p, false)
  if (!everlitWaySame(gate, outbound ? s.start : s.gate)) {
    everlitWayTell(p, 'wrong')
    return
  }
  everlitWayTrips[id] = {tick:p.server.getTickCount(), from:from, to:to, gate:gate}
}

global.everlitWayArrive = function (event) {
  var p = event.getEntity()
  if (p.level.isClientSide()) return
  var id = String(p.uuid), trip = everlitWayTrips[id]
  delete everlitWayTrips[id]
  delete everlitWayReset[id]
  if (!trip || trip.tick != p.server.getTickCount() || !everlitWayEligible(p) ||
      trip.from != String(event.getFrom().location()) || trip.to != String(event.getTo().location()) ||
      trip.to != String(p.level.dimension)) return
  var s = everlitWayRead(p), outbound = trip.to == EVERLIT_WAY_NETHER
  if (!s || s.step != (outbound ? 'ready' : 'trace') ||
      !everlitWaySame(trip.gate, outbound ? s.start : s.gate)) return
  var gate = everlitWayAtPlayer(p, true)
  if (!gate) return everlitWayTell(p, 'miss')
  if (outbound) {
    everlitWaySave(p, {gate:gate}, 'gate')
    p.tell(Text.translate('everlit.wayhome.gate', String(gate.x), String(gate.y), String(gate.z)))
  } else everlitWayTell(p, everlitWaySave(p, {}, 'home'))
}

// 火把指向来路。以相邻的门内格为准，宽门两头都能用，斜向相等时两面都对。
function everlitWayFacing(mark, previous, outward) {
  var dx = previous.x - mark.x, dz = previous.z - mark.z
  if (previous.axis == 'x') dx = Math.min(0, dx + previous.w - 1) + Math.max(0, dx)
  if (previous.axis == 'z') dz = Math.min(0, dz + previous.w - 1) + Math.max(0, dz)
  if (dx * dx + dz * dz < 36) return 'near'
  if (dx * outward[0] + dz * outward[1] < Math.max(Math.abs(dx), Math.abs(dz))) return 'face'
  return ''
}

function everlitWayPost(p, b) {
  var s = everlitWayRead(p)
  if (!s || s.step == 'ready') return 'start'
  if (s.step == 'home' || s.step == 'trace') return s.step
  // 再从服务器视角确认指到这支火把。不能隔着墙、从远处或靠连点签收。
  var hit = p.pick(5, 1, false)
  var pos = hit.getBlockPos()
  if (String(hit.getType()) != 'BLOCK' || pos.getX() != b.x || pos.getY() != b.y || pos.getZ() != b.z) return 'aim'
  var faces = {north:[0,-1], south:[0,1], west:[-1,0], east:[1,0]}
  var outward = faces[String(b.getProperties().get('facing'))]
  if (!outward) return 'face'
  var m = {x:b.x - outward[0], y:b.y, z:b.z - outward[1]}
  for (var j = 0; j < 2; j++) {
    var stone = everlitWayBlock(p.level, m.x, m.y - j, m.z)
    if (!stone || String(stone.id) != 'minecraft:basalt') return 'basalt'
  }
  if (s.step == 'posts') return 'posts'
  var first = s.step == 'gate' || s.step == 'back'
  var expected = s.step == 'back' ? s.a : (s.step == 'turn' ? s.b : null)
  if (expected && (m.x != expected.x || m.y != expected.y || m.z != expected.z)) {
    return first ? 'find_first' : 'find_second'
  }
  var problem = everlitWayFacing(m, first ? s.gate : s.a, outward)
  if (problem) return problem
  if (s.step == 'gate') {
    s.a = m
    return everlitWaySave(p, s, 'first')
  }
  if (s.step == 'first') {
    if (everlitWayFacing(m, s.gate, outward) == 'near') return 'near'
    s.b = m
    // 防止从侧后方够到第二根，站着不动也完成折返。
    s.turnAt = Math.max(4, everlitWayForward(p, s) + 1)
    return everlitWaySave(p, s, 'posts')
  }
  if (s.step == 'turn') return everlitWaySave(p, s, 'back')
  if (s.step == 'back') return everlitWaySave(p, s, 'trace')
  return 'start'
}

function everlitWayForward(p, s) {
  var dx = s.b.x - s.a.x, dz = s.b.z - s.a.z
  return ((p.x - s.b.x - 0.5) * dx + (p.z - s.b.z - 0.5) * dz) / Math.sqrt(dx * dx + dz * dz)
}

BlockEvents.rightClicked(function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:paper') return
  var p = event.player, b = event.block
  if (p.level.isClientSide() || !p.isShiftKeyDown() || !everlitWayEligible(p)) return
  var dim = String(p.level.dimension), id = String(b.id)
  if (dim == EVERLIT_WAY_OVER && id == 'minecraft:obsidian') everlitWayTell(p, everlitWayFrame(p, b))
  else if (dim == EVERLIT_WAY_NETHER && id == 'minecraft:obsidian') {
    var s = everlitWayRead(p)
    if (!s || !s.gate) return
    var next = s.step == 'turn' ? s.b : (s.step == 'back' ? s.a : s.gate)
    p.tell(Text.translate('everlit.wayhome.' + (next == s.gate ? 'where' : 'next'), String(next.x), String(next.y), String(next.z)))
  } else if (dim == EVERLIT_WAY_NETHER && id == 'minecraft:wall_torch') everlitWayTell(p, everlitWayPost(p, b))
  else return
  event.cancel()
})

// 仅在刚登记完第二处时看本人脚下坐标，不扫周围方块、不要求另一端区块常驻。
PlayerEvents.tick(function (event) {
  if (event.server.getTickCount() % 5 != 0) return
  var p = event.player
  if (String(p.level.dimension) != EVERLIT_WAY_NETHER) return
  var id = String(p.uuid)
  if (everlitWayWalking[id] === false) return
  var s = everlitWayRead(p)
  everlitWayWalking[id] = !!s && s.step == 'posts'
  if (!everlitWayWalking[id] || !everlitWayEligible(p)) return
  if (everlitWayForward(p, s) >= s.turnAt) {
    everlitWayTell(p, everlitWaySave(p, s, 'turn'))
  }
})

function everlitWayForget(p) {
  var id = String(p.uuid)
  delete everlitWayTrips[id]
  delete everlitWayWalking[id]
  delete everlitWayReset[id]
}

PlayerEvents.loggedOut(function (event) { everlitWayForget(event.player) })
EntityEvents.death('minecraft:player', function (event) { everlitWayForget(event.entity) })
