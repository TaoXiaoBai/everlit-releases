// 井底第一班。只保存已完成的班次。点车发车后才跟车，收车或中途离场就停止。
var everlitPitRuns = {}

function everlitPitKey(p) {
  return 'everlit_pitshift_1_' + global.everlitAccountId(p)
}

function everlitPitRead(p) {
  var raw = String(p.server.persistentData.getString(everlitPitKey(p)))
  return raw ? JSON.parse(raw) : null
}

function everlitPitSave(p, line, part) {
  if (part != 'depot') {
    var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
    var proof = p.server.getAdvancements().getAdvancement(new Loc('everlit', 'pitshift/' + part))
    if (!proof) throw Error('Missing pitshift/' + part)
    var book = p.getAdvancements()
    if (!book.getOrStartProgress(proof).isDone() && !book.award(proof, 'record')) {
      throw Error('Cannot record pitshift/' + part)
    }
  }
  line.step = part
  p.server.persistentData.putString(everlitPitKey(p), JSON.stringify(line))
}

function everlitPitTell(p, key) {
  p.tell(Text.translate('everlit.pitshift.' + key))
}

function everlitPitWhere(p, s) {
  p.tell(Text.translate('everlit.pitshift.where', String(s.x), String(s.y), String(s.z),
    String(s.x + s.dx * s.span), String(s.y), String(s.z + s.dz * s.span)))
  everlitPitTell(p, s.step)
}

function everlitPitReady(p) {
  return String(p.level.dimension) == 'minecraft:overworld' && p.isAlive() && !p.isSpectator() &&
    !p.isCreative() && p.stages.has('everlit_lit_ch3')
}

// 编号从车库 0 到井底 span。两端可再各接两格发车道。
function everlitPitRail(level, s, i) {
  var x = s.x + i * s.dx, z = s.z + i * s.dz
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  if (!level.isLoaded(new Pos(x, s.y, z))) return null
  var rail = level.getBlock(x, s.y, z), id = String(rail.id)
  if (i == 0 || i == s.span) {
    if (id != 'minecraft:detector_rail') return null
  } else if (id != 'minecraft:rail' && id != 'minecraft:powered_rail') return null
  return String(rail.properties.get('shape')) == (s.dx ? 'east_west' : 'north_south') ? rail : null
}

function everlitPitLine(level, s) {
  for (var i = 0; i <= s.span; i++) if (!everlitPitRail(level, s, i)) return false
  return true
}

function everlitPitRegister(p, b, s) {
  if (!s || String(p.getOffhandItem().id) == 'minecraft:paper') {
    delete everlitPitRuns[String(p.uuid)]
    everlitPitSave(p, {x:b.x, y:b.y, z:b.z}, 'depot')
    return everlitPitTell(p, 'depot')
  }
  if (s.step != 'depot') return everlitPitWhere(p, s)
  var x = b.x - s.x, z = b.z - s.z
  s.span = Math.abs(x) + Math.abs(z)
  if (b.y != s.y || (x && z) || s.span < 6 || s.span > 16) return everlitPitTell(p, 'length')
  s.dx = x / s.span
  s.dz = z / s.span
  if (!everlitPitLine(p.level, s)) return everlitPitTell(p, 'track')
  everlitPitSave(p, s, 'stops')
  everlitPitWhere(p, s)
}

BlockEvents.rightClicked('minecraft:detector_rail', function (event) {
  var p = event.player
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:clock' ||
      !p.isShiftKeyDown() || p.level.isClientSide() || !everlitPitReady(p)) return
  var s = everlitPitRead(p)
  if (s && s.step == 'return') return
  everlitPitRegister(p, event.block, s)
  event.cancel()
})

// 未开过的战利品箱不查内容。按两种灯具各自的数量比对，不扣货、不触发开箱。
function everlitPitCargo(cart) {
  if (cart.getLootTable() != null) return null
  var torches = 0, lamps = 0, items = cart.getItemStacks(), slots = cart.getContainerSize()
  for (var i = 0; i < slots; i++) {
    var stack = items.get(i)
    if (stack.isEmpty()) continue
    if (String(stack.id) == 'minecraft:torch') torches += stack.getCount()
    else if (String(stack.id) == 'minecraft:lantern') lamps += stack.getCount()
    else return null
  }
  return torches || lamps ? torches + '/' + lamps : ''
}

function everlitPitIndex(s, cart) {
  if (!cart.isAlive() || !cart.isOnRails() || Math.floor(cart.y) != s.y) return null
  var x = Math.floor(cart.x) - s.x, z = Math.floor(cart.z) - s.z
  return x * s.dz == z * s.dx ? x * s.dx + z * s.dz : null
}

function everlitPitDispatch(p, cart, s) {
  var id = String(p.uuid), car = String(cart.uuid), loaded = s.step == 'tare'
  if (everlitPitRuns[id]) return everlitPitTell(p, 'running')
  for (var other in everlitPitRuns) {
    if (everlitPitRuns[other].car == car) return everlitPitTell(p, 'busy')
  }
  if (s.cart && s.cart != car) return everlitPitTell(p, 'same')
  var i = everlitPitIndex(s, cart)
  if (i === null || (loaded ? i > 0 || i < -2 : i < s.span || i > s.span + 2)) return everlitPitWhere(p, s)
  if (!everlitPitLine(p.level, s)) return everlitPitTell(p, 'track')
  var origin = loaded ? 0 : s.span, dir = loaded ? 1 : -1
  for (var at = i; at != origin; at += dir) {
    if (!everlitPitRail(p.level, s, at)) return everlitPitTell(p, 'track')
  }
  var cargo = everlitPitCargo(cart)
  if (cargo === null || !!cargo != loaded) return everlitPitTell(p, loaded ? 'lights' : 'empty')
  everlitPitRuns[id] = {line:s, car:car, cargo:cargo, last:i, dir:dir, origin:origin, departed:false, ticks:0}
  everlitPitTell(p, 'go')
}

ItemEvents.entityInteracted(function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:clock' ||
      String(event.target.type) != 'minecraft:chest_minecart') return
  var p = event.player
  if (p.level.isClientSide() || !everlitPitReady(p)) return
  var s = everlitPitRead(p)
  if (!s || s.step == 'depot' || s.step == 'return') return
  everlitPitDispatch(p, event.target, s)
  event.cancel()
})

function everlitPitStop(p, key) {
  delete everlitPitRuns[String(p.uuid)]
  everlitPitTell(p, key)
}

PlayerEvents.tick(function (event) {
  var p = event.player, id = String(p.uuid), run = everlitPitRuns[id]
  if (!run) return
  var s = run.line, level = p.level
  if (++run.ticks > 2400 || !everlitPitReady(p)) return everlitPitStop(p, 'retry')
  var cart = level.getEntity(Java.loadClass('java.util.UUID').fromString(run.car))
  if (!cart || String(cart.type) != 'minecraft:chest_minecart' ||
      Math.abs(p.x - cart.x) > 32 || Math.abs(p.y - cart.y) > 32 || Math.abs(p.z - cart.z) > 32) {
    return everlitPitStop(p, 'retry')
  }
  var i = everlitPitIndex(s, cart)
  if (i === null || (i != run.last && i != run.last + run.dir) || i < -2 || i > s.span + 2 ||
      everlitPitCargo(cart) !== run.cargo) return everlitPitStop(p, 'retry')
  var rail = everlitPitRail(level, s, i)
  if (!rail) return everlitPitStop(p, 'track')
  run.last = i
  if (i == run.origin) {
    if (String(rail.properties.get('powered')) == 'true') run.departed = true
    return
  }
  if ((i - run.origin) * run.dir < 0) return
  if (!run.departed || i < 0 || i > s.span) return everlitPitStop(p, 'retry')
  if (i != s.span - run.origin || String(rail.properties.get('powered')) != 'true') return
  if (!everlitPitLine(level, s)) return everlitPitStop(p, 'track')
  delete everlitPitRuns[id]
  var part = s.step == 'stops' ? 'tare' : s.step == 'tare' ? 'load' : 'return'
  s.cart = run.car
  everlitPitSave(p, part == 'return' ? {} : s, part)
  everlitPitTell(p, part)
})

PlayerEvents.loggedOut(function (event) { delete everlitPitRuns[String(event.player.uuid)] })
EntityEvents.death('minecraft:player', function (event) { delete everlitPitRuns[String(event.entity.uuid)] })
