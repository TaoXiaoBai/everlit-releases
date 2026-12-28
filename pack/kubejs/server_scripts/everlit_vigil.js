// 守夜 · 塔外的一堆火。主手拿时钟，蹲下右击一堆点着的营火，在灯塔照不到的地方守七分钟。
// 一夜只记在内存里。中途关服、睡过去、走开太久都作废，不扣东西，随时可以重来。
// 不强加载区块，不传送玩家，不动地形，只会弄灭那堆营火。来的怪物和借宿的人都由本脚本放出、由本脚本收走。
var EVERLIT_VIGIL_TAG = 'everlit_vigil'
var EVERLIT_VIGIL_LENGTH = 8400
var EVERLIT_VIGIL_STEP = 20
var EVERLIT_VIGIL_RANGE = 24
var EVERLIT_VIGIL_COLD = 30 // 火灭着超过三十秒就算没守住
var EVERLIT_VIGIL_AWAY = 20 // 火边没人超过二十秒就算走开了
var EVERLIT_VIGIL_LIMIT = 3 // 全服同时最多三处

// 副手决定守哪一种夜。t 是第几刻来，n 是一个人守时来几只。
var EVERLIT_VIGIL_KINDS = {
  first: {off: '', stage: 'everlit_lit_ch1', waves: [[200, 3], [1800, 4], [3600, 4], [5600, 5]]},
  guest: {off: 'minecraft:bread', stage: 'everlit_lit_ch2', waves: [[200, 3], [1600, 4], [3200, 5], [4800, 5], [6400, 5]]},
  twin: {off: 'minecraft:lantern', stage: 'everlit_lit_ch2', waves: [[200, 4], [1600, 4], [3200, 5], [4800, 6], [6400, 6]]},
  long: {off: 'minecraft:shield', stage: 'everlit_lit_ch3', waves: [[200, 5], [1300, 5], [2600, 6], [3900, 6], [5200, 7], [6500, 8]], leader: 4}
}
// 按维度换一批来客。没列的维度用主世界的。
var EVERLIT_VIGIL_MOBS = {
  overworld: ['zombie', 'skeleton', 'spider', 'zombie', 'husk'],
  'minecraft:the_nether': ['zombified_piglin', 'wither_skeleton', 'magma_cube', 'blaze'],
  'minecraft:the_end': ['enderman', 'endermite', 'skeleton']
}

// 换世界时清空，/reload 时保留。只放普通数据，不放脚本函数。
if (!global.everlitVigilLive) global.everlitVigilLive = []

function everlitVigilPos(x, y, z) {
  return new (Java.loadClass('net.minecraft.core.BlockPos'))(x, y, z)
}

function everlitVigilLoaded(level, x, y, z) {
  return level != null && level.isLoaded(everlitVigilPos(x, y, z))
}

// 0 没有营火，1 灭着，2 点着
function everlitVigilFire(level, spot) {
  var block = level.getBlock(spot.x, spot.y, spot.z)
  if (!block.hasTag('minecraft:campfires')) return 0
  return String(block.properties.get('lit')) == 'true' ? 2 : 1
}

function everlitVigilStamp(server, p, key) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var token = server.getAdvancements().getAdvancement(new Loc('everlit', 'vigil/' + key))
  if (!token) throw Error('Missing vigil receipt ' + key)
  var record = p.getAdvancements()
  if (record.getOrStartProgress(token).isDone()) return false
  record.award(token, 'record')
  return true
}

function everlitVigilTell(p, key, values) {
  var name = 'everlit.vigil.' + key
  p.tell(values ? Text.translate(name, String(values[0]), String(values[1] == null ? '' : values[1])) : Text.translate(name))
}

function everlitVigilWatches(p) {
  return p.isAlive() && !p.isSpectator() && !p.isCreative()
}

function everlitVigilNear(v, x, y, z, limit) {
  for (var i = 0; i < v.fires.length; i++) {
    var f = v.fires[i]
    var dx = x - f.x - 0.5, dz = z - f.z - 0.5
    if (dx * dx + dz * dz <= limit * limit && Math.abs(y - f.y) <= 12) return true
  }
  return false
}

// 火边能站怪物的位置。脚下实心、身位两格空、不在水里。找得到八处才开得了夜。
function everlitVigilSpots(level, spot, near, far) {
  var found = []
  for (var a = 0; a < 24; a++) {
    var angle = a * 0.2617993877991494
    for (var r = near; r <= far; r += 3) {
      var x = Math.floor(spot.x + 0.5 + Math.cos(angle) * r)
      var z = Math.floor(spot.z + 0.5 + Math.sin(angle) * r)
      if (!everlitVigilLoaded(level, x, spot.y, z)) continue
      for (var y = spot.y + 6; y >= spot.y - 8; y--) {
        var feet = level.getBlockState(everlitVigilPos(x, y, z))
        var head = level.getBlockState(everlitVigilPos(x, y + 1, z))
        if (feet.blocksMotion() || head.blocksMotion() || !feet.getFluidState().isEmpty()) continue
        if (!level.getBlockState(everlitVigilPos(x, y - 1, z)).blocksMotion()) continue
        found.push({x: x, y: y, z: z})
        break
      }
    }
  }
  return found
}

function everlitVigilTwin(level, spot) {
  for (var dx = -20; dx <= 20; dx++) {
    for (var dz = -20; dz <= 20; dz++) {
      var d = dx * dx + dz * dz
      if (d < 100 || d > 400) continue
      for (var dy = -3; dy <= 3; dy++) {
        var other = {x: spot.x + dx, y: spot.y + dy, z: spot.z + dz}
        if (everlitVigilLoaded(level, other.x, other.y, other.z) && everlitVigilFire(level, other) == 2) return other
      }
    }
  }
  return null
}

function everlitVigilKind(p) {
  var off = p.getOffhandItem()
  var id = off.isEmpty() ? '' : String(off.id)
  for (var kind in EVERLIT_VIGIL_KINDS) if (EVERLIT_VIGIL_KINDS[kind].off == id) return kind
  return ''
}

function everlitVigilFind(dim, spot) {
  for (var i = 0; i < global.everlitVigilLive.length; i++) {
    var v = global.everlitVigilLive[i]
    if (v.dim != dim) continue
    for (var n = 0; n < v.fires.length; n++) {
      var f = v.fires[n]
      if (f.x == spot.x && f.y == spot.y && f.z == spot.z) return v
    }
  }
  return null
}

// 开夜之前逐项查。返回 ok 或者一句提示的键。白天来问也会先把地方看好。
function everlitVigilCheck(server, p, level, spot, kind) {
  if (!everlitVigilWatches(p)) return 'mode'
  if (!kind) return 'hands'
  if (!p.stages.has(EVERLIT_VIGIL_KINDS[kind].stage)) return 'locked_' + kind
  if (String(level.getDifficulty()) == 'PEACEFUL') return 'peaceful'
  if (everlitVigilFire(level, spot) != 2) return 'unlit'
  var dim = String(level.dimension)
  if (global.everlitBeacon.covers(server, dim, spot.x, spot.z)) return 'covered'
  if (everlitVigilSpots(level, spot, 15, 21).length < 8) return 'cramped'
  return 'ok'
}

// 主世界要在天黑以后、来得及守到天亮之前开始。别的维度没有天亮，随时能开。
function everlitVigilDark(level) {
  if (String(level.dimension) != 'minecraft:overworld') return true
  var time = Number(level.getDayTime()) % 24000
  return time >= 12500 && time <= 15500
}

function everlitVigilStart(server, p, level, spot) {
  var dim = String(level.dimension)
  var busy = everlitVigilFind(dim, spot)
  if (busy) {
    everlitVigilTell(p, 'status', [Math.ceil((EVERLIT_VIGIL_LENGTH - busy.age) / 1200), busy.kills])
    return 'status'
  }
  var kind = everlitVigilKind(p)
  var why = everlitVigilCheck(server, p, level, spot, kind)
  if (why != 'ok') {
    everlitVigilTell(p, why)
    return why
  }
  global.everlitVigil.stamp(server, p, 'site')
  if (!everlitVigilDark(level)) {
    everlitVigilTell(p, 'site')
    return 'site'
  }
  if (global.everlitVigilLive.length >= EVERLIT_VIGIL_LIMIT) {
    everlitVigilTell(p, 'busy')
    return 'busy'
  }
  var fires = [everlitVigilHearth(spot)]
  if (kind == 'twin') {
    var other = everlitVigilTwin(level, spot)
    if (!other || everlitVigilFind(dim, other)) {
      everlitVigilTell(p, 'twin_missing')
      return 'twin_missing'
    }
    fires.push(everlitVigilHearth(other))
  }
  var v = {id: String(Date.now()) + '-' + Math.floor(Math.random() * 1000000), dim: dim, kind: kind, fires: fires, age: 0, beats: 0,
    wave: 0, away: 0, last: Number(level.getDayTime()), crew: {}, most: 0, mobs: [], kills: 0, byHand: 0, placed: 0,
    out: 0, relit: 0, guest: '', guestHealth: 0, hurt: false}
  if (kind == 'guest' && !everlitVigilInvite(level, v, spot)) {
    everlitVigilTell(p, 'guest_room')
    return 'guest_room'
  }
  global.everlitVigilLive.push(v)
  everlitVigilEach(server, v, function (q) { everlitVigilTell(q, 'start_' + kind) })
  return 'started'
}

function everlitVigilHearth(spot) {
  return {x: spot.x, y: spot.y, z: spot.z, cold: 0, near: 0}
}

// 当前守在火边的人。每次现查，不缓存名单。
function everlitVigilCrew(server, v) {
  var here = []
  var players = server.players
  for (var i = 0; i < players.size(); i++) {
    var p = players.get(i)
    if (String(p.level.dimension) == v.dim && everlitVigilWatches(p) &&
        everlitVigilNear(v, p.getX(), p.getY(), p.getZ(), EVERLIT_VIGIL_RANGE)) here.push(p)
  }
  return here
}

function everlitVigilEach(server, v, run) {
  global.everlitVigil.crew(server, v).forEach(run)
}

function everlitVigilMark(mob, v) {
  mob.persistentData.putString(EVERLIT_VIGIL_TAG, v.id)
  mob.setPersistenceRequired()
}

function everlitVigilPut(level, v, id, spot) {
  var mob = level.createEntity(id)
  if (mob == null) throw Error('Cannot create ' + id)
  mob.setPos(spot.x + 0.5, spot.y, spot.z + 0.5)
  // 骷髅的弓、僵尸的装备都在这一步发。不走自然刷怪事件，灯塔的规则不会把它拦下来。
  var Why = Java.loadClass('net.minecraft.world.entity.MobSpawnType')
  mob.finalizeSpawn(level, level.getCurrentDifficultyAt(everlitVigilPos(spot.x, spot.y, spot.z)), Why.EVENT, null, null)
  everlitVigilMark(mob, v)
  if (!level.addFreshEntity(mob)) throw Error('Cannot place ' + id)
  return mob
}

// 借宿的人坐在火边不动，守夜的人要替他挡着。
function everlitVigilInvite(level, v, spot) {
  var seats = [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 1], [-2, 1], [1, 2], [1, -2]]
  for (var i = 0; i < seats.length; i++) {
    var x = spot.x + seats[i][0], z = spot.z + seats[i][1]
    if (level.getBlockState(everlitVigilPos(x, spot.y, z)).blocksMotion() ||
        level.getBlockState(everlitVigilPos(x, spot.y + 1, z)).blocksMotion() ||
        !level.getBlockState(everlitVigilPos(x, spot.y - 1, z)).blocksMotion()) continue
    var guest = everlitVigilPut(level, v, 'minecraft:villager', {x: x, y: spot.y, z: z})
    guest.setNoAi(true)
    guest.setCustomName(Text.translate('everlit.vigil.guest_name'))
    guest.setCustomNameVisible(true)
    v.guest = String(guest.uuid)
    v.guestHealth = guest.getHealth()
    return true
  }
  return false
}

function everlitVigilEntity(level, id) {
  if (!id) return null
  var e = level.getEntity(Java.loadClass('java.util.UUID').fromString(id))
  return e != null && e.isAlive() ? e : null
}

// 人多就多来一些，旅人档每拨少一只。专家档和塔外威胁沿用塔外怪物的加成。
function everlitVigilWave(server, level, v, count) {
  var plan = EVERLIT_VIGIL_KINDS[v.kind]
  var n = plan.waves[v.wave][1] + Math.min(4, 2 * (count - 1))
  if (global.everlitTier && global.everlitTier.traveler(server)) n = Math.max(2, n - 1)
  var pool = EVERLIT_VIGIL_MOBS[v.dim] || EVERLIT_VIGIL_MOBS.overworld
  var spots = []
  for (var f = 0; f < v.fires.length; f++) spots = spots.concat(everlitVigilSpots(level, v.fires[f], 15, 21))
  if (!spots.length) return 0
  for (var i = 0; i < n; i++) {
    var spot = spots[Math.floor(Math.random() * spots.length)]
    var boss = plan.leader === v.wave && i == 0
    var mob = everlitVigilPut(level, v, 'minecraft:' + (boss ? 'ravager' : pool[(i + v.wave) % pool.length]), spot)
    global.everlitDanger.spawn(mob, server, v.dim)
    v.mobs.push({id: String(mob.uuid), goal: i % v.fires.length, douse: i % 3 == 0})
  }
  return n
}

// 弄灭的是方块状态，营火还在原处，打火石、火矢、火焰弹都能再点着。
function everlitVigilDouse(level, spot) {
  var block = level.getBlock(spot.x, spot.y, spot.z)
  var old = block.properties
  block.set(String(block.id), {lit: 'false', facing: String(old.get('facing')), signal_fire: String(old.get('signal_fire')),
    waterlogged: String(old.get('waterlogged'))})
  var Sounds = Java.loadClass('net.minecraft.sounds.SoundEvents')
  var Source = Java.loadClass('net.minecraft.sounds.SoundSource')
  level.playSound(null, everlitVigilPos(spot.x, spot.y, spot.z), Sounds.GENERIC_EXTINGUISH_FIRE, Source.BLOCKS, 1, 1)
}

function everlitVigilMobs(level, v) {
  var alive = []
  var beside = v.fires.map(function () { return false })
  for (var i = 0; i < v.mobs.length; i++) {
    var row = v.mobs[i]
    var mob = everlitVigilEntity(level, row.id)
    if (mob == null) continue
    alive.push(row)
    var fire = v.fires[row.goal]
    var dx = mob.getX() - fire.x - 0.5, dz = mob.getZ() - fire.z - 0.5
    if (dx * dx + dz * dz <= 4 && Math.abs(mob.getY() - fire.y) <= 2) beside[row.goal] = true
    // 三只里有一只专冲着火去，其余的没有目标时也往火边走。
    if ((row.douse || mob.getTarget() == null) && fire.cold == 0) mob.getNavigation().moveTo(fire.x + 0.5, fire.y, fire.z + 0.5, 1.1)
  }
  v.mobs = alive
  return beside
}

function everlitVigilClear(server, v) {
  var level = server.getLevel(v.dim)
  if (level != null) {
    v.mobs.concat([{id: v.guest}]).forEach(function (row) {
      var e = everlitVigilEntity(level, row.id)
      if (e != null) e.discard()
    })
  }
  global.everlitVigilLive = global.everlitVigilLive.filter(function (other) { return other.id != v.id })
}

function everlitVigilFail(server, v, why) {
  var players = server.players
  for (var i = 0; i < players.size(); i++) {
    if (v.crew[String(players.get(i).uuid)]) everlitVigilTell(players.get(i), 'fail_' + why)
  }
  everlitVigilClear(server, v)
  return why
}

// 天亮了。守满六成时间、此刻还在火边的人才记，路过的不算。
function everlitVigilFinish(server, v) {
  var keys = ['first']
  if (v.kind != 'first') keys.push(v.kind)
  if (v.dim != 'minecraft:overworld') keys.push('far')
  if (!v.out) keys.push('clean')
  if (v.relit) keys.push('relight')
  if (!v.byHand) keys.push('quiet')
  if (!v.placed) keys.push('open')
  if (v.kind == 'guest' && !v.hurt) keys.push('unhurt')
  if (v.most == 1) keys.push('alone')
  var kept = global.everlitVigil.crew(server, v).filter(function (p) {
    var row = v.crew[String(p.uuid)]
    return row && row.seen * 10 >= v.beats * 6
  })
  kept.forEach(function (p) {
    keys.forEach(function (key) { global.everlitVigil.stamp(server, p, key) })
    everlitVigilTell(p, v.kind == 'guest' ? 'dawn_guest' : 'dawn', [v.kills, v.out])
  })
  everlitVigilClear(server, v)
  return keys
}

// 每秒一次。返回 on、done 或者失败原因。
function everlitVigilBeat(server, v) {
  var level = server.getLevel(v.dim)
  if (level == null || !everlitVigilLoaded(level, v.fires[0].x, v.fires[0].y, v.fires[0].z)) return everlitVigilFail(server, v, 'away')
  var time = Number(level.getDayTime())
  if (time < v.last || time - v.last > 200) return everlitVigilFail(server, v, 'slept')
  v.last = time
  v.beats++
  var here = global.everlitVigil.crew(server, v)
  v.most = Math.max(v.most, here.length)
  here.forEach(function (p) {
    var id = String(p.uuid)
    if (!v.crew[id]) v.crew[id] = {seen: 0}
    v.crew[id].seen++
  })
  v.away = here.length ? 0 : v.away + 1
  if (v.away > EVERLIT_VIGIL_AWAY) return everlitVigilFail(server, v, 'away')

  var beside = everlitVigilMobs(level, v)
  for (var i = 0; i < v.fires.length; i++) {
    var fire = v.fires[i]
    if (everlitVigilFire(level, fire) == 2) {
      if (fire.cold) {
        fire.cold = 0
        v.relit++
        here.forEach(function (p) { everlitVigilTell(p, 'relit') })
      }
      fire.near = beside[i] ? fire.near + 1 : 0
      if (fire.near >= 2) {
        everlitVigilDouse(level, fire)
        fire.near = 0
      } else continue
    }
    if (!fire.cold) {
      v.out++
      here.forEach(function (p) { everlitVigilTell(p, 'out', [EVERLIT_VIGIL_COLD]) })
    }
    fire.cold++
    if (fire.cold > EVERLIT_VIGIL_COLD) return everlitVigilFail(server, v, 'cold')
  }
  if (v.guest) {
    var guest = everlitVigilEntity(level, v.guest)
    if (guest == null) return everlitVigilFail(server, v, 'guest')
    if (guest.getHealth() < v.guestHealth - 0.01) v.hurt = true
    v.guestHealth = guest.getHealth()
  }
  var plan = EVERLIT_VIGIL_KINDS[v.kind].waves
  if (v.wave < plan.length && v.age >= plan[v.wave][0]) {
    everlitVigilWave(server, level, v, Math.max(1, here.length))
    v.wave++
    here.forEach(function (p) { everlitVigilTell(p, v.wave == plan.length ? 'wave_last' : 'wave', [v.wave, plan.length]) })
  }
  v.age += EVERLIT_VIGIL_STEP
  if (v.age >= EVERLIT_VIGIL_LENGTH) {
    everlitVigilFinish(server, v)
    return 'done'
  }
  var left = Math.floor((EVERLIT_VIGIL_LENGTH - v.age) / 20)
  var cold = v.fires.some(function (f) { return f.cold > 0 })
  here.forEach(function (p) {
    p.displayClientMessage(Text.translate(cold ? 'everlit.vigil.bar_cold' : 'everlit.vigil.bar',
      String(Math.floor(left / 60)), String(left % 60 + 100).slice(1), String(v.mobs.length)), true)
  })
  return 'on'
}

global.everlitVigil = {crew: everlitVigilCrew, stamp: everlitVigilStamp, start: everlitVigilStart, beat: everlitVigilBeat,
  check: everlitVigilCheck, find: everlitVigilFind, clear: everlitVigilClear, spots: everlitVigilSpots, length: EVERLIT_VIGIL_LENGTH}

ServerEvents.tick(function (event) {
  if (!global.everlitVigilLive.length || event.server.tickCount % EVERLIT_VIGIL_STEP != 0) return
  global.everlitVigilLive.slice().forEach(function (v) {
    try {
      everlitVigilBeat(event.server, v)
    } catch (error) {
      console.error('[everlit] 守夜出错，这一夜作废：' + error)
      everlitVigilFail(event.server, v, 'broken')
    }
  })
})

ServerEvents.loaded(function (event) { global.everlitVigilLive = [] })

// 倒下的来客记一笔。没有守夜时直接放行，不查每只怪物的数据。
EntityEvents.death(function (event) {
  if (!global.everlitVigilLive.length) return
  var id = String(event.entity.persistentData.getString(EVERLIT_VIGIL_TAG))
  if (!id) return
  global.everlitVigilLive.forEach(function (v) {
    if (v.id != id || String(event.entity.uuid) == v.guest) return
    v.kills++
    var killer = event.source.getActual()
    if (killer && killer.isPlayer()) v.byHand++
  })
})

// 不搭墙的那一夜：火边十二格内放过方块就不算。营火可以补。
BlockEvents.placed(function (event) {
  if (!global.everlitVigilLive.length || event.block.hasTag('minecraft:campfires')) return
  var dim = String(event.level.dimension)
  global.everlitVigilLive.forEach(function (v) {
    if (v.dim == dim && everlitVigilNear(v, event.block.x + 0.5, event.block.y, event.block.z + 0.5, 12)) v.placed++
  })
})

// 区块存盘时留下的旧来客，再加载时直接收走。
global.everlitVigilReload = function (event) {
  if (!event.loadedFromDisk() || event.getLevel().isClientSide()) return
  var id = String(event.getEntity().persistentData.getString(EVERLIT_VIGIL_TAG))
  if (!id) return
  for (var i = 0; i < global.everlitVigilLive.length; i++) if (global.everlitVigilLive[i].id == id) return
  event.setCanceled(true)
}

BlockEvents.rightClicked(function (event) {
  var p = event.player
  if (String(event.hand) != 'MAIN_HAND' || String(event.item.id) != 'minecraft:clock' || !p.isShiftKeyDown() ||
      p.isSpectator() || !event.block.hasTag('minecraft:campfires')) return
  everlitVigilStart(event.server, p, event.level, {x: event.block.x, y: event.block.y, z: event.block.z})
  event.cancel()
})
