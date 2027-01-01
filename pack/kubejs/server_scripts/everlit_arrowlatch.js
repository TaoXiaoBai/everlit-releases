// 河口驿的箭闩。只读按钮、红石和门的状态。放箭、走门和取箭全部交给玩家和游戏。
var everlitLatchJobs = {}

function everlitLatchFit(p) {
  return p.isAlive() && !p.isSpectator() && !p.isCreative() && String(p.level.dimension) == 'minecraft:overworld'
}

function everlitLatchReady(p) {
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(p)
  if (!team) return false
  var pages = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE.getAllChapters()
  for (var i = 0; i < pages.size(); i++) {
    var page = pages.get(i)
    if (String(page.getCodeString()) != '390FC9D58989DBE2') continue
    var quests = page.getQuests()
    for (var j = 0; j < quests.size(); j++) {
      var q = quests.get(j)
      if (String(q.getCodeString()) == '65062148DBE02205') return team.isCompleted(q)
    }
    break
  }
  return false
}

function everlitLatchTell(p, key) {
  p.tell(Text.translate('everlit.arrowlatch.' + key))
}

function everlitLatchMark(p, key, check) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var a = p.server.getAdvancements().getAdvancement(new Loc('everlit', 'arrowlatch/' + key))
  if (!a) throw Error('Missing arrowlatch/' + key)
  var tracker = p.getAdvancements()
  if (check) return tracker.getOrStartProgress(a).isDone()
  if (!tracker.getOrStartProgress(a).isDone() && !tracker.award(a, 'record')) throw Error('Cannot record arrowlatch/' + key)
  everlitLatchTell(p, key)
}

// 信号须贯通同一条直线。0 为全关，1 为全开，-1 为手动开门或有旁路，-2 为原机关已拆。
function everlitLatchSignal(level, s) {
  if (!level.isLoaded(s.button) || !level.isLoaded(s.wire) || !level.isLoaded(s.gate)) return -2
  var b = level.getBlock(s.button), w = level.getBlock(s.wire), g = level.getBlock(s.gate)
  if (String(b.id) != s.kind || String(b.properties.get('face')) != 'wall' ||
      String(b.properties.get('facing')) != s.front || String(w.id) != 'minecraft:redstone_wire' ||
      !g.hasTag('minecraft:fence_gates') || (s.door && String(g.id) != s.door)) return -2
  var axis = String(g.properties.get('facing'))
  if (axis != s.front && axis != s.back) return -2
  var press = String(b.properties.get('powered')) == 'true', power = String(w.properties.get('power'))
  var on = String(g.properties.get('powered')) == 'true', open = String(g.properties.get('open')) == 'true'
  if (press && power == '15' && on && open) return 1
  if (!press && power == '0' && !on && !open) return 0
  return -1
}

BlockEvents.rightClicked(function (event) {
  var p = event.player
  if (p.level.isClientSide() || String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:arrow' ||
      !event.block.hasTag('minecraft:wooden_buttons') || !everlitLatchFit(p) ||
      !everlitLatchReady(p) || everlitLatchMark(p, 'reset', true)) return
  var b = event.block, pos = b.getPos(), front = String(b.properties.get('facing'))
  var dir = {north:[0,-1,'south'],south:[0,1,'north'],east:[1,0,'west'],west:[-1,0,'east']}[front]
  if (!dir || String(b.properties.get('powered')) == 'true') return
  for (var side = 1; side >= -1; side -= 2) {
    var x = side * dir[1], z = side * dir[0]
    var s = {button:pos, kind:String(b.id), front:front, back:dir[2], dx:dir[0], dz:dir[1],
      wire:pos.offset(x,0,z), gate:pos.offset(2*x,0,2*z), phase:'press', age:0, ticks:0}
    if (everlitLatchSignal(p.level, s) != 0) continue
    s.door = String(p.level.getBlock(s.gate).id)
    everlitLatchJobs[String(p.uuid)] = s
    return
  }
  everlitLatchTell(p, 'shape')
})

// 只认本人从按钮正面三格外用弓新射的箭，旧箭和同伴的箭都不记。
EntityEvents.spawned('minecraft:arrow', function (event) {
  var a = event.entity, p = a.getOwner()
  if (!p || String(p.type) != 'minecraft:player') return
  var s = everlitLatchJobs[String(p.uuid)]
  if (!s || s.phase != 'aim' || !everlitLatchFit(p) || String(p.getMainHandItem().id) != 'minecraft:bow') return
  var d = (p.x-s.button.getX()-0.5)*s.dx + (p.z-s.button.getZ()-0.5)*s.dz
  if (d < 3) return everlitLatchTell(p, 'back')
  s.arrow = String(a.uuid)
  s.ticks = 0
})

function everlitLatchInside(level, s, arrow) {
  // 与木按钮复查箭支时使用同一个实际形状，命中背墙不算。
  if (!arrow || !arrow.isAlive()) return false
  var shape = level.getBlockState(s.button).getShape(level, s.button)
  // Rhino 将 BlockPos 也识别为 Vec3。用三个坐标指明平移量。
  return !shape.isEmpty() && shape.bounds().move(s.button.getX(), s.button.getY(), s.button.getZ()).intersects(arrow.getBoundingBox())
}

function everlitLatchCount(p) {
  var inv = p.getInventory(), count = 0
  for (var i = 0; i < inv.getContainerSize(); i++) {
    var item = inv.getItem(i)
    if (String(item.id) == 'minecraft:arrow') count += item.getCount()
  }
  return count
}

function everlitLatchPass(p, s) {
  var x = p.x - s.gate.getX()-0.5, z = p.z - s.gate.getZ()-0.5
  var depth = x*s.dx + z*s.dz, width = x*s.dz - z*s.dx
  if (p.getVehicle() || !p.onGround() || Math.abs(p.y-s.gate.getY()) > 0.25 || Math.abs(width) > 0.6 ||
      Math.abs(depth) > 3 || (s.enter && Math.abs(s.prev-depth) > 1)) {
    s.enter = s.center = false
    return false
  }
  s.prev = depth
  if (depth >= 0.65) { s.enter = true; s.center = false }
  if (s.enter && Math.abs(depth) <= 0.4) s.center = true
  return s.center && depth <= -0.65
}

function everlitLatchTick(p, s) {
  var level = p.level
  var x = p.x-s.button.getX()-0.5, y = p.y-s.button.getY(), z = p.z-s.button.getZ()-0.5
  if (!everlitLatchFit(p) || ++s.age > 2400 || x*x+y*y+z*z > 16*16) return 'retry'
  var power = everlitLatchSignal(level, s)
  if (power < 0) return 'retry'
  if (s.phase == 'press') {
    if (power) {
      if (++s.ticks > 80) return 'retry'
    } else if (s.ticks >= 10) {
      s.interval = s.ticks
      s.ticks = 0
      s.phase = 'aim'
      everlitLatchMark(p, 'pulse')
    } else if (s.age > 4) return 'retry'
    return ''
  }
  if (!s.arrow) return ''
  var arrow = level.getEntity(Java.loadClass('java.util.UUID').fromString(s.arrow))
  if (s.phase == 'return') {
    if (!s.taken) {
      if (arrow && arrow.isAlive()) return everlitLatchInside(level,s,arrow) ? '' : 'retry'
      if (x*x+y*y+z*z > 9 || everlitLatchCount(p) != s.before + 1) return 'retry'
      s.taken = true
    }
    if (power) return ''
    everlitLatchMark(p, 'reset')
    return 'done'
  }
  if (s.phase == 'aim') {
    if (!power || !everlitLatchInside(level,s,arrow)) {
      s.ticks = 0
      return ''
    }
    if (++s.ticks <= s.interval + 5) return ''
    s.phase = 'walk'
    everlitLatchMark(p, 'hold')
    return ''
  }
  if (!power || !everlitLatchInside(level,s,arrow)) return 'retry'
  if (everlitLatchPass(p,s)) {
    s.phase = 'return'
    s.before = everlitLatchCount(p)
    everlitLatchMark(p, 'pass')
  }
  return ''
}

PlayerEvents.tick(function (event) {
  var p = event.player, id = String(p.uuid), s = everlitLatchJobs[id]
  if (!s) return
  var result = everlitLatchTick(p,s)
  if (!result) return
  delete everlitLatchJobs[id]
  if (result == 'retry') everlitLatchTell(p, 'retry')
})

PlayerEvents.loggedOut(function (event) {
  delete everlitLatchJobs[String(event.player.uuid)]
})
