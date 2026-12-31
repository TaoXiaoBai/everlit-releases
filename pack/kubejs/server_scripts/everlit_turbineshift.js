// 交班前的一分钟。只观察主动开表的玩家，不接管机组、冷却或供电。中途记录不跨离线或重启。
var everlitTurbineRuns = {}

function everlitTurbineReady(p) {
  return !p.isSpectator() && !p.isCreative() && p.isAlive() &&
    String(p.level.dimension) == 'minecraft:overworld' && p.stages.has('everlit_lit_ch4')
}

function everlitTurbineStamp(p, key, query) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var entry = p.server.getAdvancements().getAdvancement(new Loc('everlit', 'turbineshift/' + key))
  if (!entry) throw Error('Missing turbineshift/' + key)
  var book = p.getAdvancements()
  if (book.getOrStartProgress(entry).isDone()) return true
  if (query) return false
  if (!book.award(entry, 'record')) throw Error('Cannot record turbineshift/' + key)
  return true
}

function everlitTurbineTell(p, key) {
  p.tell(Text.translate('everlit.turbineshift.' + key))
}

function everlitTurbineCube(id) {
  return /^mekanism:(basic|advanced|elite|ultimate)_energy_cube$/.test(id)
}

function everlitTurbineOwner(tile, id) {
  return tile && tile.getSecurity() && String(tile.getSecurity().getOwnerUUID()) == id
}

function everlitTurbineBegin(p, b) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Dir = Java.loadClass('net.minecraft.core.Direction')
  var FC = Java.loadClass('net.minecraftforge.common.capabilities.ForgeCapabilities')
  var level = p.level, center = new Pos(b.x, b.y, b.z)
  if (!level.isLoaded(center)) return 'retry'
  var cube = level.getBlockEntity(center)
  if (!everlitTurbineOwner(cube, String(p.uuid))) return 'owner'
  var sides = [Dir.WEST, Dir.EAST, Dir.NORTH, Dir.SOUTH, Dir.DOWN, Dir.UP]
  var offsets = [[-1,0,0],[1,0,0],[0,0,-1],[0,0,1],[0,-1,0],[0,1,0]]
  var room = false
  for (var i = 0; i < sides.length; i++) {
    var h = cube.getCapability(FC.ENERGY, sides[i]).orElse(null)
    if (!h || h.getEnergyStored() >= h.getMaxEnergyStored()) continue
    if (!room) everlitTurbineStamp(p, 'space')
    room = true
    if (!h.canReceive()) continue
    var d = offsets[i], pos = new Pos(b.x + d[0], b.y + d[1], b.z + d[2])
    if (!level.isLoaded(pos) ||
        String(level.getBlock(b.x+d[0],b.y+d[1],b.z+d[2]).id) != 'mekanismgenerators:turbine_valve') continue
    var valve = level.getBlockEntity(pos)
    if (!valve) continue
    var machine = valve.getMultiblock()
    if (!machine || !machine.isFormed()) continue
    everlitTurbineStamp(p, 'valve')
    everlitTurbineRuns[String(p.uuid)] = {
      x:b.x, y:b.y, z:b.z, center:center, pos:pos, cube:cube, valve:valve, machine:machine,
      cap:FC.ENERGY, sides:sides, input:sides[i], age:0, ticks:0, phase:'watch', last:h.getEnergyStored()
    }
    return 'start'
  }
  return room ? 'valve' : 'space'
}

BlockEvents.rightClicked(function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:clock' ||
      !everlitTurbineCube(String(event.block.id))) return
  var p = event.player
  if (p.level.isClientSide() || !p.isShiftKeyDown() || !everlitTurbineReady(p) ||
      everlitTurbineStamp(p, 'return', true)) return
  var b = event.block, r = everlitTurbineRuns[String(p.uuid)]
  if (!r) everlitTurbineTell(p, everlitTurbineBegin(p, b))
  else if (r.x != b.x || r.y != b.y || r.z != b.z) everlitTurbineTell(p, 'busy')
  else {
    var left = String(Math.ceil((7200 - r.age) / 20))
    if (r.phase == 'load') p.tell(Text.translate('everlit.turbineshift.wait', left))
    else p.tell(Text.translate('everlit.turbineshift.read', String(Math.floor(r.ticks / 20)),
      r.phase == 'watch' ? '60' : '10', left))
  }
  event.cancel()
})

// 同一方块坐标可能已放回同型号设备。逐刻认原方块实体及已成形的同一组涡轮。
function everlitTurbineRead(level, r, id) {
  if (!level.isLoaded(r.center) || !level.isLoaded(r.pos)) return null
  var cube = level.getBlockEntity(r.center), valve = level.getBlockEntity(r.pos)
  if (!r.cube.equals(cube) || !r.valve.equals(valve) || !everlitTurbineOwner(cube, id) ||
      !r.machine.equals(valve.getMultiblock()) || !r.machine.isFormed()) return null
  var h = cube.getCapability(r.cap, r.input).orElse(null)
  var feeding = h && h.canReceive() && !r.machine.getProductionRate().isZero()
  // 带载时允许暂时关掉输入，从任一其余能量口读同一立方的总储能。
  for (var i = 0; !h && i < r.sides.length; i++) h = cube.getCapability(r.cap, r.sides[i]).orElse(null)
  if (!h) return null
  return {charge:h.getEnergyStored(), feeding:feeding}
}

function everlitTurbineTick(p, r, id) {
  var dx = p.x - r.x - 0.5, dy = p.y - r.y - 0.5, dz = p.z - r.z - 0.5
  if (++r.age > 7200 || !everlitTurbineReady(p) || dx*dx + dy*dy + dz*dz > 64) return 'retry'
  var read = everlitTurbineRead(p.level, r, id)
  if (!read) return 'retry'
  if (r.phase == 'load') {
    if (++r.ticks < 20) return ''
    r.ticks = 0
    if (read.charge < r.last) {
      everlitTurbineStamp(p, 'load')
      r.phase = 'return'
      everlitTurbineTell(p, 'restore')
    }
    r.last = read.charge
    return ''
  }
  // 一刻无出力或一个整秒没有净增都不能接上前段。中断时也要换掉旧的基准电量。
  if (!read.feeding || ((r.ticks + 1) % 20 == 0 && read.charge <= r.last)) {
    if (r.ticks >= 20 && r.age >= (r.nextNotice || 0)) {
      everlitTurbineTell(p, 'lost')
      r.nextNotice = r.age + 200
    }
    r.ticks = 0
    r.last = read.charge
    return ''
  }
  if (++r.ticks % 20 != 0) return ''
  r.last = read.charge
  if (r.phase == 'watch') {
    if (r.ticks == 20 && !r.rising) {
      everlitTurbineStamp(p, 'rise')
      everlitTurbineTell(p, 'gain')
      r.rising = true
    }
    if (r.ticks == 1200) {
      everlitTurbineStamp(p, 'watch')
      r.phase = 'load'
      r.ticks = 0
      everlitTurbineTell(p, 'load')
    }
  } else if (r.ticks == 200) {
    everlitTurbineStamp(p, 'return')
    return 'done'
  }
  return ''
}

PlayerEvents.tick(function (event) {
  var p = event.player, id = String(p.uuid), r = everlitTurbineRuns[id]
  if (!r) return
  var stop = everlitTurbineTick(p, r, id)
  if (!stop) return
  delete everlitTurbineRuns[id]
  everlitTurbineTell(p, stop)
})

PlayerEvents.loggedOut(function (event) { delete everlitTurbineRuns[String(event.player.uuid)] })
EntityEvents.death('minecraft:player', function (event) { delete everlitTurbineRuns[String(event.entity.uuid)] })
