// 旧城 · 末班车。主手拿指南针，蹲下右击主世界的钟，去队伍自己的旧城月台；在月台的钟上再来一次就回来。
// 模组自带的“床加头骨”入口可能把人放进墙里，已经在 defaultconfigs 里关掉，进出都走这里。
// 月台按正式队伍开，一队一座，各记各的，存在世界存档里。只在玩家附近、已经载入的区块里动手，不强加载，不删玩家的方块。
// 人和进度都以真正发生的为准：到站了才算到，箱子开了才算开，这一秒看得见的灯才算亮。
var EVERLIT_OLD_DIM = 'lostcities:lostcity'
var EVERLIT_OLD_SITE = 'everlit_oldtown_site_' // 后面接队伍编号，一队一条
var EVERLIT_OLD_RIDE = 'everlit_oldtown_ride_' // 后面接账号，记出发的钟，到家就删
var EVERLIT_OLD_V1 = 'everlit_oldtown_v1' // 早先所有队伍挤在一条里，读到就拆开
var EVERLIT_OLD_TAG = 'everlit_oldtown'
var EVERLIT_OLD_STAGE = 'everlit_lit_ch4'
var EVERLIT_OLD_BILL = 400 // 灯亮着，每秒耗这么多电
var EVERLIT_OLD_STEADY = 300 // 连着亮五分钟
var EVERLIT_OLD_WINDOW = 60 // 看一分钟里电是攒着还是往下掉
var EVERLIT_OLD_MEND = 30 // 月台的钟没了，过这么多秒才补
var EVERLIT_OLD_WAIT = 60 // 等车最多一分钟
var EVERLIT_OLD_SCRAP = 32
var EVERLIT_OLD_NESTS = 5
var EVERLIT_OLD_SHADE = 48 // 灯亮时月台周围这么远不自然刷怪
var EVERLIT_OLD_GAP = 450 // 两站中心至少在一个方向上隔开这么多格
var EVERLIT_OLD_LEADS = {1: 0, 3: 1, 6: 2} // 开到第几只没人动过的箱子，翻出第几张字条
var EVERLIT_OLD_KINDS = ['meal', 'stairs', 'call']
// 建筑按编号归成几类，去过三类就算认得路
var EVERLIT_OLD_SIGHTS = [['library', /library/], ['hall', /town/], ['shop', /shopping/], ['center', /center/], ['radio', /radiotower/], ['fuel', /gas_station/]]

// 只放普通数据。换世界时清空，/reload 时保留。
if (!global.everlitOldtownLive) global.everlitOldtownLive = {}
if (!global.everlitOldtownWait) global.everlitOldtownWait = {}
if (!global.everlitOldtownHunt) global.everlitOldtownHunt = false
if (!global.everlitOldtownBoxes) global.everlitOldtownBoxes = {}
if (!global.everlitOldtownBroken) global.everlitOldtownBroken = {}

function everlitOldPos(x, y, z) {
  return new (Java.loadClass('net.minecraft.core.BlockPos'))(x, y, z)
}

// 区块真的生成好了才算。isLoaded 和 hasChunk 只看有没有票：票刚留下就答“在”，一读方块全服就陪着等它生成。
function everlitOldLoaded(level, x, z) {
  return level != null && level.getChunkSource().getChunkNow(x >> 4, z >> 4) != null
}

function everlitOldSite(server, scope) {
  var raw = global.everlitStore.read(server, EVERLIT_OLD_SITE + scope)
  return raw ? JSON.parse(raw) : null
}

function everlitOldKeep(server, scope, s) {
  global.everlitStore.write(server, EVERLIT_OLD_SITE + scope, JSON.stringify(s))
}

// null 是没建过站，false 是记录坏了。坏了不能当成没建过，不然会悄悄换一座站，三个人和进度就没了。
function everlitOldFind(server, scope) {
  try {
    return everlitOldSite(server, scope)
  } catch (error) {
    if (!global.everlitOldtownBroken[scope]) console.error('[everlit] 旧城记录读不出来，没有重建。确认不要了再删掉存档里的 ' + EVERLIT_OLD_SITE + scope + '：' + error)
    global.everlitOldtownBroken[scope] = true
    return false
  }
}

// 各队月台的位置，选新站时要避开
function everlitOldTaken(server) {
  var out = []
  var keys = server.persistentData.getAllKeys().iterator()
  while (keys.hasNext()) {
    var key = String(keys.next())
    // 长记录的分片带点号，跳过
    if (key.indexOf(EVERLIT_OLD_SITE) != 0 || key.indexOf('.') >= 0) continue
    var s = everlitOldFind(server, key.substring(EVERLIT_OLD_SITE.length))
    if (s) out.push({x: s.x, z: s.z})
  }
  return out
}

function everlitOldTicketRead(server, p) {
  var raw = String(server.persistentData.getString(EVERLIT_OLD_RIDE + global.everlitAccountId(p)))
  return raw ? JSON.parse(raw) : null
}

function everlitOldTicketKeep(server, p, ride) {
  var key = EVERLIT_OLD_RIDE + global.everlitAccountId(p)
  if (ride) server.persistentData.putString(key, JSON.stringify(ride))
  else server.persistentData.remove(key)
}

// 早先的记录把所有队伍写在一条字符串里，队伍一多就会超过单条上限，重启后整条变空。
function everlitOldMigrate(server) {
  var data = server.persistentData
  if (!data.contains(EVERLIT_OLD_V1)) return
  var raw = String(data.getString(EVERLIT_OLD_V1))
  try {
    if (!raw) throw Error('内容是空的，多半是超过上限被清掉了')
    var book = JSON.parse(raw)
    for (var scope in book.sites) {
      var s = book.sites[scope]
      for (var account in s.homes) {
        var at = s.homes[account]
        if (!data.contains(EVERLIT_OLD_RIDE + account)) data.putString(EVERLIT_OLD_RIDE + account, JSON.stringify({x: at[0], y: at[1], z: at[2]}))
      }
      delete s.homes
      delete s.lit
      if (!data.contains(EVERLIT_OLD_SITE + scope)) everlitOldKeep(server, scope, s)
    }
    data.putInt('everlit_oldtown_ring', book.r || 0)
  } catch (error) {
    console.error('[everlit] 旧城的旧记录读不出来，各队要重新选站。残片留在 everlit_oldtown_v1_broken：' + error)
    data.putString(EVERLIT_OLD_V1 + '_broken', raw)
  }
  data.remove(EVERLIT_OLD_V1)
}

function everlitOldScope(p) {
  var team = global.everlitParty(p)
  return team ? String(team.id) : 'solo-' + global.everlitAccountId(p)
}

function everlitOldStamp(server, p, key) {
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var token = server.getAdvancements().getAdvancement(new Loc('everlit', 'oldtown/' + key))
  if (!token) throw Error('Missing old town receipt ' + key)
  var record = p.getAdvancements()
  if (record.getOrStartProgress(token).isDone()) return false
  record.award(token, 'record')
  return true
}

function everlitOldTell(p, key, values) {
  var name = 'everlit.oldtown.' + key
  var v = (values || []).map(String)
  if (v.length > 3) p.tell(Text.translate(name, v[0], v[1], v[2], v[3]))
  else if (v.length > 2) p.tell(Text.translate(name, v[0], v[1], v[2]))
  else if (v.length) p.tell(Text.translate(name, v[0], v[1] == null ? '' : v[1]))
  else p.tell(Text.translate(name))
}

function everlitOldFit(p) {
  return p.isAlive() && !p.isSpectator() && !p.isCreative()
}

// ---------- 从模组那里问清楚哪里有城 ----------

function everlitOldInfo(level) {
  var info = Java.loadClass('mcjty.lostcities.LostCities').lostCitiesImp.getLostInfo(level)
  if (info == null) throw Error('旧城维度没有城市设定')
  return info
}

// 一个区块上是什么。house 是有楼，y 是街面的高度。
function everlitOldChunk(info, cx, cz) {
  var c = info.getChunkInfo(cx, cz)
  if (!c.isCity()) return {city: false}
  var id = c.getBuildingId()
  return {city: true, id: id == null ? '' : String(id), floors: Number(c.getNumFloors()), cellars: Number(c.getNumCellars()),
    road: Number(c.getMaxHighwayLevel()), y: Number(info.getRealHeight(c.getCityLevel()))}
}

function everlitOldRing(r, run) {
  if (r == 0) return run(0, 0)
  for (var i = -r; i < r; i++) {
    if (run(i, -r) || run(r, i) || run(-i, r) || run(-r, -i)) return true
  }
  return false
}

// 这一处够不够当月台：是城区，离别队的月台够远，周围楼够多，中间有一段没有楼、没有高架的街。
function everlitOldTry(info, taken, cx, cz) {
  if (taken.some(function (t) { return Math.abs((t.x >> 4) - cx) < 28 && Math.abs((t.z >> 4) - cz) < 28 })) return null
  if (!info.getChunkInfo(cx, cz).isCity()) return null
  var houses = 0
  for (var a = -6; a <= 6; a += 3) for (var b = -6; b <= 6; b += 3) if (everlitOldChunk(info, cx + a, cz + b).id) houses++
  if (houses < 7) return null
  var spot = null
  for (var q = 0; q <= 4 && !spot; q++) {
    everlitOldRing(q, function (m, n) {
      var c = everlitOldChunk(info, cx + m, cz + n)
      if (!c.city || c.id || c.road >= 0) return false
      // 粗筛的是城区中心，街道还能向别队的站偏移四个区块。以最终落点为准。
      var x = (cx + m) * 16 + 8, z = (cz + n) * 16 + 8
      if (taken.some(function (t) { return Math.max(Math.abs(t.x - x), Math.abs(t.z - z)) < EVERLIT_OLD_GAP })) return false
      spot = {x: x, y: c.y, z: z}
      return true
    })
  }
  return spot
}

// 每看一处要算地形，几百处一口气看完会卡住全服几秒。所以每刻只看几毫秒，从原点往外一圈圈找。
// 一次只替一支队伍找。下一支从上次找到的地方接着往外。
function everlitOldHunt(server, budget) {
  var from = Date.now()
  var hunt = global.everlitOldtownHunt
  var data = server.persistentData
  if (!hunt) {
    var waiting = Object.keys(global.everlitOldtownWait)
    for (var n = 0; n < waiting.length && !hunt; n++) {
      var scope = global.everlitOldtownWait[waiting[n]].scope
      if (everlitOldFind(server, scope) === null) {
        hunt = {scope: scope, r: data.getInt('everlit_oldtown_ring'), i: data.getInt('everlit_oldtown_step'), taken: everlitOldTaken(server)}
      }
    }
    if (!hunt) return false
  }
  var info = everlitOldInfo(server.getLevel(EVERLIT_OLD_DIM))
  var spot = null
  while (!spot && hunt.r <= 80 && Date.now() - from < budget) {
    var ring = []
    everlitOldRing(hunt.r, function (i, j) { ring.push([i, j]); return false })
    while (!spot && hunt.i < ring.length && Date.now() - from < budget) {
      spot = everlitOldTry(info, hunt.taken, ring[hunt.i][0] * 5, ring[hunt.i][1] * 5)
      hunt.i++
    }
    if (!spot && hunt.i >= ring.length) {
      hunt.r++
      hunt.i = 0
    }
  }
  global.everlitOldtownHunt = hunt
  if (!spot && hunt.r <= 80) return true
  global.everlitOldtownHunt = false
  if (!spot) {
    // 走到了边上也没有合适的城区，让等车的人别等了
    for (var id in global.everlitOldtownWait) if (global.everlitOldtownWait[id].scope == hunt.scope) global.everlitOldtownWait[id].hunt = 999
    return false
  }
  everlitOldKeep(server, hunt.scope, {x: spot.x, y: spot.y, z: spot.z, opened: 0, leads: [], runs: 0})
  // 看过的地方不再看：要么不是城，要么离已有的站太近，这两样都不会变
  data.putInt('everlit_oldtown_ring', hunt.r)
  data.putInt('everlit_oldtown_step', hunt.i)
  return true
}

// ---------- 月台 ----------

var EVERLIT_OLD_POSTS = [[-2, -2], [2, -2], [-2, 2], [2, 2]]

// 这个区块被别的队伍认领了
function everlitOldForeign(level, s, p) {
  var Dim = Java.loadClass('dev.ftb.mods.ftblibrary.math.ChunkDimPos')
  var claim = Java.loadClass('dev.ftb.mods.ftbchunks.api.FTBChunksAPI').api().getManager().getChunk(new Dim(level, everlitOldPos(s.x, s.y, s.z)))
  return claim != null && !claim.getTeamData().isTeamMember(Java.loadClass('java.util.UUID').fromString(global.everlitAccountId(p)))
}

// 第一次搭之前看一眼：有别人的认领，或者摆着箱子、机器，这块地就不要了，换一处。
function everlitOldVacant(level, s, p) {
  if (everlitOldForeign(level, s, p)) return false
  for (var dx = -2; dx <= 2; dx++) {
    for (var dz = -2; dz <= 2; dz++) {
      for (var dy = 0; dy <= 4; dy++) if (level.getBlockEntity(everlitOldPos(s.x + dx, s.y + dy, s.z + dz)) != null) return false
    }
  }
  return true
}

// 五乘五的石台，四角立柱托灯，中间一口钟，钟北边两格的铜板放储电的方块。整座只搭一次。
function everlitOldBuild(level, s) {
  for (var dx = -2; dx <= 2; dx++) {
    for (var dz = -2; dz <= 2; dz++) {
      level.getBlock(s.x + dx, s.y, s.z + dz).set(dx == 0 && dz == -2 ? 'minecraft:waxed_copper_block' : 'minecraft:polished_andesite')
      for (var dy = 1; dy <= 4; dy++) level.getBlock(s.x + dx, s.y + dy, s.z + dz).set('minecraft:air')
    }
  }
  EVERLIT_OLD_POSTS.forEach(function (c) {
    level.getBlock(s.x + c[0], s.y + 1, s.z + c[1]).set('minecraft:stone_brick_wall')
    level.getBlock(s.x + c[0], s.y + 2, s.z + c[1]).set('minecraft:stone_brick_wall')
    level.getBlock(s.x + c[0], s.y + 3, s.z + c[1]).set('minecraft:redstone_lamp')
  })
  level.getBlock(s.x, s.y + 1, s.z).set('minecraft:bell', {attachment: 'floor', facing: 'north'})
  s.built = true
}

function everlitOldRung(level, s) {
  return String(level.getBlock(s.x, s.y + 1, s.z).id) == 'minecraft:bell'
}

// 搭好以后就归玩家了，日后只管那口钟，别的方块一格都不动。钟没了过半分钟补一口，位置占着就不补。
function everlitOldMend(level, s, live, here) {
  if (everlitOldRung(level, s)) {
    live.gone = 0
    live.jammed = false
    return
  }
  if (++live.gone < EVERLIT_OLD_MEND) return
  var spot = level.getBlock(s.x, s.y + 1, s.z)
  if (spot.hasTag('minecraft:replaceable') && !everlitOldForeign(level, s, here[0])) {
    var floor = level.getBlock(s.x, s.y, s.z)
    if (floor.hasTag('minecraft:replaceable')) floor.set('minecraft:polished_andesite')
    spot.set('minecraft:bell', {attachment: 'floor', facing: 'north'})
    live.gone = 0
  } else if (!live.jammed) {
    live.jammed = true
    here.forEach(function (p) { everlitOldTell(p, 'bell_jammed') })
  }
}

// 点的是不是自己队的月台。钟在就只认钟，钟没了，石台上哪一格都行，免得回不去。
function everlitOldMine(level, s, spot) {
  if (!s || !s.built || Math.abs(spot.x - s.x) > 2 || Math.abs(spot.z - s.z) > 2 || spot.y < s.y || spot.y > s.y + 1) return false
  return spot.x == s.x && spot.y == s.y + 1 && spot.z == s.z || !everlitOldRung(level, s)
}

function everlitOldLamps(level, s, on) {
  var want = on ? 'true' : 'false'
  EVERLIT_OLD_POSTS.forEach(function (c) {
    var block = level.getBlock(s.x + c[0], s.y + 3, s.z + c[1])
    if (String(block.id) == 'minecraft:redstone_lamp' && String(block.properties.get('lit')) != want) block.set('minecraft:redstone_lamp', {lit: want})
  })
}

// 五乘五的顶棚全是玻璃，就算补好了。
function everlitOldRoof(level, s) {
  for (var dx = -2; dx <= 2; dx++) {
    for (var dz = -2; dz <= 2; dz++) if (!level.getBlock(s.x + dx, s.y + 4, s.z + dz).hasTag('forge:glass')) return false
  }
  return true
}

// 铜板上那只储电方块。各家机器开放的面不一样，挑第一个肯放电的面。
function everlitOldCell(be) {
  if (be == null) return null
  var Cap = Java.loadClass('net.minecraftforge.common.capabilities.ForgeCapabilities').ENERGY
  var sides = [null].concat(everlitOldList(Java.loadClass('net.minecraft.core.Direction').values()))
  for (var i = 0; i < sides.length; i++) {
    var cell = be.getCapability(Cap, sides[i]).orElse(null)
    if (cell != null && cell.extractEnergy(EVERLIT_OLD_BILL, true) > 0) return cell
  }
  return null
}

function everlitOldList(values) {
  var out = []
  for (var i = 0; i < values.length; i++) out.push(values[i])
  return out
}

// ---------- 上车 ----------

// 传过去以后要看人真的在那儿。被别的模组拦下、拐去别处，都不算到。
function everlitOldTeleport(server, p, dim, spot) {
  var x = spot.x + 0.5, z = spot.z + 0.5
  server.runCommandSilent('execute in ' + dim + ' run tp ' + p.uuid + ' ' + x + ' ' + spot.y + ' ' + z)
  return p.isAlive() && String(p.level.dimension) == dim && Math.abs(p.x - x) < 2 && Math.abs(p.z - z) < 2 && Math.abs(p.y - spot.y) < 3
}

var EVERLIT_OLD_HARM = ['minecraft:magma_block', 'minecraft:cactus', 'minecraft:sweet_berry_bush', 'minecraft:wither_rose', 'minecraft:powder_snow',
  'minecraft:cobweb', 'minecraft:nether_portal', 'minecraft:end_portal', 'minecraft:pointed_dripstone']

function everlitOldHarm(block) {
  return EVERLIT_OLD_HARM.indexOf(String(block.id)) >= 0 || block.hasTag('minecraft:fire') || block.hasTag('minecraft:campfires')
}

// 脚下有东西托着、不高过一格，身位两格没有碰撞、没有水和岩浆，也不烫不扎。脚边铺着地毯不碍事。
function everlitOldStand(level, x, y, z) {
  var Y = Java.loadClass('net.minecraft.core.Direction$Axis').Y
  for (var up = 0; up < 2; up++) {
    var at = everlitOldPos(x, y + up, z)
    var state = level.getBlockState(at)
    var body = state.getCollisionShape(level, at)
    if (!body.isEmpty() && (up == 1 || Number(body.max(Y)) > 0.2) || !state.getFluidState().isEmpty() || everlitOldHarm(level.getBlock(x, y + up, z))) return false
  }
  var below = everlitOldPos(x, y - 1, z)
  var shape = level.getBlockState(below).getCollisionShape(level, below)
  if (shape.isEmpty() || everlitOldHarm(level.getBlock(x, y - 1, z))) return false
  return Number(shape.max(Y)) <= 1
}

// 钟边上能站人的一格，由近到远，最后才是钟顶上。一格都没有就是 null。
function everlitOldBeside(level, b, reach) {
  var spots = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]
  for (var r = 2; r <= reach; r++) everlitOldRing(r, function (i, j) { spots.push([i, j]); return false })
  var drops = [0, -1, -2, 1]
  for (var n = 0; n < spots.length; n++) {
    for (var d = 0; d < drops.length; d++) {
      if (everlitOldStand(level, b.x + spots[n][0], b.y + drops[d], b.z + spots[n][1])) return {x: b.x + spots[n][0], y: b.y + drops[d], z: b.z + spots[n][1]}
    }
  }
  return everlitOldStand(level, b.x, b.y + 1, b.z) ? {x: b.x, y: b.y + 1, z: b.z} : null
}

function everlitOldGo(server, p, spot) {
  if (!p.stages.has(EVERLIT_OLD_STAGE)) {
    everlitOldTell(p, 'locked')
    return 'locked'
  }
  var w = {x: spot.x, y: spot.y, z: spot.z, left: EVERLIT_OLD_WAIT, hunt: 0, scope: everlitOldScope(p)}
  var said = everlitOldCall(server, p, w)
  if (said == 'wait') {
    global.everlitOldtownWait[String(p.uuid)] = w
    everlitOldTell(p, 'wait')
  }
  return said
}

// 车能不能上。月台还没选好、街区还没生成，就再等等。
function everlitOldCall(server, p, w) {
  var s = everlitOldFind(server, w.scope)
  if (s === false) {
    everlitOldTell(p, 'broken')
    return 'broken'
  }
  if (!s) return ++w.hunt > 180 ? 'late' : 'wait'
  var level = server.getLevel(EVERLIT_OLD_DIM)
  if (everlitOldLoaded(level, s.x, s.z)) return everlitOldBoard(server, p, w, level, s)
  // 留一张十五秒的临时票，让街区在后台生成，不让全服陪着等。
  if (w.left % 10 == 0) everlitOldTicket(level, s)
  return --w.left < 0 ? 'late' : 'wait'
}

function everlitOldTicket(level, s) {
  var Chunk = Java.loadClass('net.minecraft.world.level.ChunkPos')
  level.getChunkSource().addRegionTicket(Java.loadClass('net.minecraft.server.level.TicketType').PORTAL, new Chunk(s.x >> 4, s.z >> 4), 3, everlitOldPos(s.x, s.y, s.z))
}

// 每秒看一眼车到了没有。人走开、换了队就不等了。
function everlitOldQueue(server) {
  var waiting = global.everlitOldtownWait
  Object.keys(waiting).forEach(function (id) {
    var w = waiting[id]
    var p = null
    for (var i = 0; i < server.players.size(); i++) if (String(server.players.get(i).uuid) == id) p = server.players.get(i)
    if (p == null) return delete waiting[id]
    var dx = p.x - w.x - 0.5, dz = p.z - w.z - 0.5
    if (!everlitOldFit(p) || String(p.level.dimension) != 'minecraft:overworld' || dx * dx + dz * dz > 64 || Math.abs(p.y - w.y) > 6 ||
        everlitOldScope(p) != w.scope) {
      delete waiting[id]
      return everlitOldTell(p, 'missed')
    }
    var said = everlitOldCall(server, p, w)
    if (said != 'wait') delete waiting[id]
    if (said == 'late') everlitOldTell(p, 'late')
  })
}

function everlitOldBoard(server, p, w, level, s) {
  if (!s.built) {
    if (!everlitOldVacant(level, s, p)) {
      // 选中的地方已经有人用了。记录删掉，下一刻接着往外找。
      global.everlitStore.remove(server, EVERLIT_OLD_SITE + w.scope)
      w.left = EVERLIT_OLD_WAIT
      return 'wait'
    }
    everlitOldBuild(level, s)
    everlitOldKeep(server, w.scope, s)
  }
  // 月台在区块正中，往外六格仍在这一个区块里
  var spot = everlitOldBeside(level, {x: s.x, y: s.y + 1, z: s.z}, 6)
  if (!spot) {
    everlitOldTell(p, 'crowded')
    return 'crowded'
  }
  if (!everlitOldTeleport(server, p, EVERLIT_OLD_DIM, spot)) {
    everlitOldTell(p, 'stuck')
    return 'stuck'
  }
  var ride = everlitOldTicketRead(server, p)
  everlitOldTicketKeep(server, p, {x: w.x, y: w.y, z: w.z, late: ride && ride.late || 0})
  everlitOldStamp(server, p, 'arrive')
  everlitOldTell(p, 'arrive', [s.leads.filter(function (l) { return l.done }).length, s.leads.length])
  return 'arrive'
}

// 主世界出生点边上，按每一列的地面找，最远八格。
function everlitOldSpawn(level) {
  var at = level.getSharedSpawnPos()
  var Types = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types')
  var spot = null
  for (var r = 0; r <= 8 && !spot; r++) {
    everlitOldRing(r, function (i, j) {
      var x = at.getX() + i, z = at.getZ() + j
      level.getChunk(x >> 4, z >> 4)
      var y = Number(level.getHeight(Types.MOTION_BLOCKING_NO_LEAVES, x, z))
      if (!everlitOldStand(level, x, y, z)) return false
      spot = {x: x, y: y, z: z}
      return true
    })
  }
  return spot
}

// 先回出发的钟边，钟没了或边上站不下人就去出生点。人真的到了才把票收走，返回落脚的地方。
// 到不了就返回 null，人留在原地，什么都不记，可以再试。
function everlitOldBack(server, p) {
  var ride = everlitOldTicketRead(server, p)
  var level = server.getLevel('minecraft:overworld')
  var spot = null
  var word = 'lost_bell'
  if (ride) {
    level.getChunk(ride.x >> 4, ride.z >> 4)
    if (String(level.getBlock(ride.x, ride.y, ride.z).id) == 'minecraft:bell') {
      spot = everlitOldBeside(level, ride, 4)
      word = spot ? '' : 'walled_bell'
    }
  }
  if (!spot) spot = everlitOldSpawn(level)
  if (!spot) {
    everlitOldTell(p, 'nowhere')
    return null
  }
  if (!everlitOldTeleport(server, p, 'minecraft:overworld', spot)) {
    everlitOldTell(p, 'stuck')
    return null
  }
  everlitOldTicketKeep(server, p, null)
  if (word) everlitOldTell(p, word)
  if (ride && ride.late) everlitOldCredit(server, p, ride.late)
  return spot
}

function everlitOldCredit(server, p, runs) {
  everlitOldStamp(server, p, 'last')
  if (runs > 1) everlitOldStamp(server, p, 'again')
  everlitOldTell(p, 'last', [runs])
}

function everlitOldAllHome(s) {
  return s.leads.length == 3 && s.leads.every(function (l) { return l.done })
}

// 三位都到齐、灯亮着，站台上的队员一起走，三位在发车人的钟边住下。
// 顺序不能换：发车人先到家，三位都落了地，才销掉这一趟。中间哪一步没成，月台上的人和进度都原样留着。
function everlitOldLast(server, level, p, scope, s) {
  var others = []
  for (var i = 0; i < server.players.size(); i++) {
    var q = server.players.get(i)
    var dx = q.x - s.x - 0.5, dz = q.z - s.z - 0.5
    if (String(q.uuid) != String(p.uuid) && String(q.level.dimension) == EVERLIT_OLD_DIM && everlitOldScope(q) == scope &&
        dx * dx + dz * dz <= 144 && Math.abs(q.y - s.y) <= 8) others.push(q)
  }
  var spot = everlitOldBack(server, p)
  if (!spot) return 'stay'
  var over = server.getLevel('minecraft:overworld')
  var folk = []
  for (var n = 0; n < 3; n++) {
    var v = over.createEntity('minecraft:villager')
    if (v == null) break
    v.setPos(spot.x + 0.5, spot.y, spot.z + 0.5)
    v.setCustomName(Text.translate('everlit.oldtown.name.' + EVERLIT_OLD_KINDS[n]))
    v.setPersistenceRequired()
    if (!over.addFreshEntity(v)) break
    folk.push(v)
  }
  if (folk.length < 3) {
    folk.forEach(function (one) { one.discard() })
    everlitOldTell(p, 'folk_lost')
    return 'back'
  }
  s.leads.forEach(function (l) { everlitOldGone(level, l.seat) })
  s.leads = []
  s.opened = 0
  s.runs++
  everlitOldKeep(server, scope, s)
  everlitOldCredit(server, p, s.runs)
  others.forEach(function (one) {
    if (everlitOldBack(server, one)) return everlitOldCredit(server, one, s.runs)
    // 没走成的人先欠着，他自己再坐车回去时补上
    var ride = everlitOldTicketRead(server, one) || {x: 0, y: -999, z: 0}
    ride.late = s.runs
    everlitOldTicketKeep(server, one, ride)
  })
  return 'last'
}

// 灯是不是这一秒还亮着。没人看着、区块没载入、断了电，都不算亮。
function everlitOldLit(scope) {
  var live = global.everlitOldtownLive[scope]
  return !!live && live.lit
}

function everlitOldBell(server, p, level, spot) {
  var dim = String(level.dimension)
  if (!everlitOldFit(p)) {
    everlitOldTell(p, 'mode')
    return 'mode'
  }
  if (dim == 'minecraft:overworld') return everlitOldGo(server, p, spot)
  if (dim != EVERLIT_OLD_DIM) {
    everlitOldTell(p, 'wrong')
    return 'wrong'
  }
  var scope = everlitOldScope(p)
  var s = everlitOldFind(server, scope)
  if (everlitOldMine(level, s, spot) && everlitOldAllHome(s)) {
    if (everlitOldLit(scope)) return everlitOldLast(server, level, p, scope, s)
    everlitOldTell(p, 'dark')
  }
  var carrying = s && s.leads.length
  if (!everlitOldBack(server, p)) return 'stay'
  if (carrying) everlitOldStamp(server, p, 'home')
  return 'back'
}

// ---------- 字条和留在楼里的人 ----------

// 四到九个区块外、两层以上、还没用过的楼里挑一栋。尽量不超过服务器的视距：听钟的人要在她身边看得见月台的灯。
// 视距里一栋都没有，才往更远处找。
function everlitOldHouse(info, s, serial, sight) {
  var found = []
  for (var r = 4; r <= 9; r++) {
    everlitOldRing(r, function (i, j) {
      var cx = (s.x >> 4) + i, cz = (s.z >> 4) + j
      var c = everlitOldChunk(info, cx, cz)
      if (c.city && c.id && c.floors >= 2 && !s.leads.some(function (l) { return l.x >> 4 == cx && l.z >> 4 == cz })) {
        found.push({x: cx * 16 + 8, y: c.y, z: cz * 16 + 8, floor: 1 + serial % Math.min(c.floors - 1, 3)})
      }
      return false
    })
    if (found.length >= 24 || found.length && r >= sight) break
  }
  return found.length ? found[(serial * 7 + 3) % found.length] : null
}

// 右击的那一刻箱子还没开，可能被压着、被护着、被别的模组拦下。先记下是谁，等战利品真的倒出来再算。
// 倒出来以前再有人点，就换成后来的人：真打开的总是最后点的那一个。
function everlitOldTouch(p, level, block) {
  var be = level.getBlockEntity(everlitOldPos(block.x, block.y, block.z))
  if (be == null || !be.saveWithoutMetadata().contains('LootTable')) return
  global.everlitOldtownBoxes[block.x + ',' + block.y + ',' + block.z] = {x: block.x, y: block.y, z: block.z, id: String(p.uuid), left: 3}
}

function everlitOldBoxes(server) {
  var boxes = global.everlitOldtownBoxes
  var level = server.getLevel(EVERLIT_OLD_DIM)
  Object.keys(boxes).forEach(function (key) {
    var box = boxes[key]
    var be = everlitOldLoaded(level, box.x, box.z) ? level.getBlockEntity(everlitOldPos(box.x, box.y, box.z)) : null
    if (be != null && be.saveWithoutMetadata().contains('LootTable')) {
      if (--box.left <= 0) delete boxes[key]
      return
    }
    delete boxes[key]
    if (be == null) return // 拆掉的不算打开
    for (var i = 0; i < server.players.size(); i++) {
      var p = server.players.get(i)
      if (String(p.uuid) == box.id && String(p.level.dimension) == EVERLIT_OLD_DIM && everlitOldFit(p)) everlitOldOpened(server, p, level)
    }
  })
}

function everlitOldOpened(server, p, level) {
  var scope = everlitOldScope(p)
  var s = everlitOldFind(server, scope)
  if (!s) return ''
  s.opened++
  var slot = EVERLIT_OLD_LEADS[s.opened]
  if (slot == null || s.leads.length > slot) {
    everlitOldKeep(server, scope, s)
    return 'nothing'
  }
  var house = everlitOldHouse(everlitOldInfo(level), s, s.runs * 5 + slot, Number(server.getPlayerList().getViewDistance()))
  if (!house) {
    s.opened--
    return 'nowhere'
  }
  var kind = EVERLIT_OLD_KINDS[(slot + s.runs) % 3]
  s.leads.push({k: kind, x: house.x, y: house.y, z: house.z, floor: house.floor, done: false, fed: [], id: '', seat: ''})
  everlitOldKeep(server, scope, s)
  everlitOldTeam(server, scope, function (q) {
    everlitOldStamp(server, q, 'note')
    if (s.leads.length == 3) everlitOldStamp(server, q, 'three')
    everlitOldTell(q, 'note_' + kind, [house.x, house.z, house.floor + 1])
  })
  return kind
}

function everlitOldTeam(server, scope, run) {
  for (var i = 0; i < server.players.size(); i++) {
    var q = server.players.get(i)
    if (String(q.level.dimension) == EVERLIT_OLD_DIM && everlitOldScope(q) == scope) run(q)
  }
}

function everlitOldEntity(level, id) {
  if (!id) return null
  var e = level.getEntity(Java.loadClass('java.util.UUID').fromString(id))
  return e != null && e.isAlive() ? e : null
}

function everlitOldGone(level, id) {
  var e = everlitOldEntity(level, id)
  if (e != null) e.discard()
}

function everlitOldVillager(level, scope, kind, at) {
  var v = level.createEntity('minecraft:villager')
  if (v == null) throw Error('Cannot create villager')
  v.setPos(at.x + 0.5, at.y, at.z + 0.5)
  v.setNoAi(true)
  v.setInvulnerable(true)
  v.setPersistenceRequired()
  v.setCustomName(Text.translate('everlit.oldtown.name.' + kind))
  v.setCustomNameVisible(true)
  v.persistentData.putString(EVERLIT_OLD_TAG, scope + '|' + kind)
  if (!level.addFreshEntity(v)) throw Error('Cannot place villager')
  return String(v.uuid)
}

// 楼里能站人的一格：脚下实心、身位两格空、没有水。先找字条上写的那一层，塌了就换别的层，再不行上楼顶。
function everlitOldRoom(level, l) {
  for (var turn = 0; turn < 8; turn++) {
    var floor = (l.floor + turn) % 8
    for (var up = 1; up <= 3; up++) {
      var y = l.y + floor * 6 + up
      for (var r = 0; r <= 6; r++) {
        var hit = null
        everlitOldRing(r, function (i, j) {
          var feet = level.getBlockState(everlitOldPos(l.x + i, y, l.z + j))
          if (feet.blocksMotion() || !feet.getFluidState().isEmpty()) return false
          if (level.getBlockState(everlitOldPos(l.x + i, y + 1, l.z + j)).blocksMotion()) return false
          if (!level.getBlockState(everlitOldPos(l.x + i, y - 1, l.z + j)).blocksMotion()) return false
          if (level.canSeeSky(everlitOldPos(l.x + i, y, l.z + j))) return false
          hit = {x: l.x + i, y: y, z: l.z + j}
          return true
        })
        if (hit) return hit
      }
    }
  }
  var Types = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types')
  return {x: l.x, y: level.getHeight(Types.MOTION_BLOCKING_NO_LEAVES, l.x, l.z), z: l.z}
}

// 队员走到四十格内才把人放出来。区块重新载入后人不见了，隔几秒补一个。
function everlitOldPeople(level, scope, s, live, here) {
  var changed = false
  s.leads.forEach(function (l, i) {
    var at = l.done ? {x: s.x + [-1, 1, 1][i], y: s.y + 1, z: s.z + [2, 2, -1][i]} : {x: l.px == null ? l.x : l.px, y: l.py == null ? l.y : l.py, z: l.pz == null ? l.z : l.pz}
    var near = here.some(function (p) { var dx = p.x - at.x, dz = p.z - at.z; return dx * dx + dz * dz <= 1600 })
    if (!near || !everlitOldLoaded(level, at.x, at.z)) return
    var key = l.done ? 'seat' : 'id'
    if (everlitOldEntity(level, l[key])) {
      live.missing[i] = 0
      return
    }
    live.missing[i] = (live.missing[i] || 0) + 1
    if (l[key] && live.missing[i] < 5) return
    if (l.done && !everlitOldStand(level, at.x, at.y, at.z)) at = everlitOldBeside(level, {x: s.x, y: s.y + 1, z: s.z}, 6) || at
    if (!l.done && l.px == null) {
      at = everlitOldRoom(level, l)
      l.px = at.x
      l.py = at.y
      l.pz = at.z
    }
    l[key] = everlitOldVillager(level, scope, l.k, at)
    live.missing[i] = 0
    changed = true
  })
  return changed
}

function everlitOldFood(stack, p) {
  if (stack.isEmpty() || !stack.isEdible()) return 0
  var food = stack.getFoodProperties(p)
  return food == null ? 0 : Number(food.getNutrition())
}

function everlitOldBellNear(level, l) {
  for (var dx = -5; dx <= 5; dx++) {
    for (var dy = -3; dy <= 3; dy++) {
      for (var dz = -5; dz <= 5; dz++) if (String(level.getBlock(l.px + dx, l.py + dy, l.pz + dz).id) == 'minecraft:bell') return true
    }
  }
  return false
}

// 和楼里的人说话。答对了他自己走去月台。
function everlitOldTalk(server, p, target) {
  var tag = String(target.persistentData.getString(EVERLIT_OLD_TAG)).split('|')
  var scope = everlitOldScope(p)
  var s = everlitOldFind(server, scope)
  if (tag[0] != scope || !s) {
    everlitOldTell(p, 'stranger')
    return 'stranger'
  }
  var l = s.leads.filter(function (row) { return row.k == tag[1] })[0]
  if (!l) return 'stranger'
  if (l.done) {
    everlitOldTell(p, everlitOldAllHome(s) ? 'seat_ready' : 'seat')
    return 'seat'
  }
  var ok = false
  if (l.k == 'meal') {
    var hand = p.getMainHandItem()
    var id = hand.isEmpty() ? '' : String(hand.id)
    if (everlitOldFood(hand, p) < 6) {
      everlitOldTell(p, 'ask_meal', [3 - l.fed.length])
      return 'ask'
    }
    if (l.fed.indexOf(id) >= 0) {
      everlitOldTell(p, 'same_meal')
      return 'ask'
    }
    hand.shrink(1)
    l.fed.push(id)
    ok = l.fed.length >= 3
    if (!ok) everlitOldTell(p, 'ask_meal', [3 - l.fed.length])
  } else if (l.k == 'stairs') {
    var bright = Number(everlitOldLight(target))
    ok = bright >= 12
    if (!ok) everlitOldTell(p, 'ask_stairs', [bright])
  } else {
    var lit = everlitOldLit(scope)
    ok = lit && everlitOldBellNear(target.level, l)
    if (!ok) everlitOldTell(p, lit ? 'ask_bell' : everlitOldLoaded(target.level, s.x, s.z) ? 'ask_lamp' : 'ask_far')
  }
  if (ok) {
    l.done = true
    l.id = ''
    target.discard()
    everlitOldTeam(server, scope, function (q) {
      everlitOldStamp(server, q, l.k)
      everlitOldTell(q, 'saved_' + l.k)
    })
  }
  everlitOldKeep(server, scope, s)
  return ok ? 'saved' : 'ask'
}

function everlitOldLight(target) {
  return target.level.getBrightness(Java.loadClass('net.minecraft.world.level.LightLayer').BLOCK, target.blockPosition())
}

// ---------- 每秒一次 ----------

function everlitOldWalk(server, p, info) {
  var c = everlitOldChunk(info, p.blockX >> 4, p.blockZ >> 4)
  if (!c.city || !c.id) return
  if (c.floors >= 5 && p.y >= c.y + c.floors * 6 && p.level.canSeeSky(p.blockPosition())) everlitOldStamp(server, p, 'high')
  if (c.cellars > 0 && p.y < c.y - 2) everlitOldStamp(server, p, 'deep')
  var seen = String(p.persistentData.getString('everlit_oldtown_sights')).split(',').filter(String)
  EVERLIT_OLD_SIGHTS.forEach(function (row) {
    if (!row[1].test(c.id) || seen.indexOf(row[0]) >= 0) return
    seen.push(row[0])
    p.persistentData.putString('everlit_oldtown_sights', seen.join(','))
    if (seen.length <= 3) everlitOldTell(p, 'sight', [seen.length, 3])
  })
  if (seen.length >= 3) everlitOldStamp(server, p, 'sights')
}

// 月台不在眼前就什么都不能保证：灯按灭了算，五分钟和一分钟都从头数。
function everlitOldForget(live) {
  live.beats = 0
  live.window = null
  live.lit = false
}

function everlitOldPower(server, level, s, live, here) {
  var be = level.getBlockEntity(everlitOldPos(s.x, s.y + 1, s.z - 2))
  var cell = everlitOldCell(be)
  // 先问够不够，不够就一点也不抽
  var on = cell != null && Number(cell.extractEnergy(EVERLIT_OLD_BILL, true)) >= EVERLIT_OLD_BILL &&
    Number(cell.extractEnergy(EVERLIT_OLD_BILL, false)) >= EVERLIT_OLD_BILL
  everlitOldLamps(level, s, on)
  if (!on) return everlitOldForget(live)
  live.lit = true
  live.beats++
  here.forEach(function (p) {
    everlitOldStamp(server, p, 'power')
    if (live.beats >= EVERLIT_OLD_STEADY) everlitOldStamp(server, p, 'steady')
  })
  // 同一只储电方块，一分钟里至少一半时间有电进来，扣掉灯耗还不比开头少，说明现场在发电。
  // 换一只充满的上去，方块实体就不是原来那个了，从头看起。
  var stored = Number(cell.getEnergyStored())
  var box = Number(be.hashCode())
  var w = live.window
  if (!w || w.box != box) {
    live.window = {box: box, at: live.beats, first: stored, last: stored, fed: 0}
    return
  }
  if (stored + EVERLIT_OLD_BILL > w.last) w.fed++
  w.last = stored
  if (live.beats - w.at < EVERLIT_OLD_WINDOW) return
  if (stored >= w.first && w.fed * 2 >= EVERLIT_OLD_WINDOW) here.forEach(function (p) { everlitOldStamp(server, p, 'charge') })
  live.window = {box: box, at: live.beats, first: stored, last: stored, fed: 0}
}

function everlitOldBeat(server) {
  var level = server.getLevel(EVERLIT_OLD_DIM)
  var players = server.players
  var groups = {}
  var info = null
  for (var i = 0; level != null && i < players.size(); i++) {
    var p = players.get(i)
    if (String(p.level.dimension) != EVERLIT_OLD_DIM || !everlitOldFit(p)) continue
    if (info == null) info = everlitOldInfo(level)
    everlitOldWalk(server, p, info)
    var scope = everlitOldScope(p)
    if (!groups[scope]) groups[scope] = []
    groups[scope].push(p)
  }
  // 这一队的人都走了，灯和计时就作废。别的队还在城里也一样。
  Object.keys(global.everlitOldtownLive).forEach(function (scope) { if (!groups[scope]) delete global.everlitOldtownLive[scope] })
  Object.keys(groups).forEach(function (scope) { everlitOldTend(server, level, scope, groups[scope]) })
}

function everlitOldTend(server, level, scope, here) {
  var s = everlitOldFind(server, scope)
  if (!s || !s.built) {
    delete global.everlitOldtownLive[scope]
    return
  }
  var live = global.everlitOldtownLive[scope]
  if (!live) live = global.everlitOldtownLive[scope] = {beats: 0, window: null, missing: [], x: s.x, z: s.z, lit: false, gone: 0, jammed: false}
  var was = live.lit
  if (everlitOldLoaded(level, s.x, s.z)) {
    everlitOldMend(level, s, live, here)
    everlitOldPower(server, level, s, live, here)
    if (was != live.lit) here.forEach(function (p) { everlitOldTell(p, live.lit ? 'lamp_on' : 'lamp_off') })
  } else {
    everlitOldForget(live)
  }
  if (everlitOldPeople(level, scope, s, live, here)) everlitOldKeep(server, scope, s)
}

// 灯亮着的月台周围不自然刷怪，由灯塔那边的刷怪钩子来问。
global.everlitOldtownShelter = function (dim, x, z) {
  if (dim != EVERLIT_OLD_DIM) return false
  for (var scope in global.everlitOldtownLive) {
    var live = global.everlitOldtownLive[scope]
    if (live.lit && Math.abs(live.x - x) <= EVERLIT_OLD_SHADE && Math.abs(live.z - z) <= EVERLIT_OLD_SHADE) return true
  }
  return false
}

function everlitOldCount(p, key) {
  var n = p.persistentData.getInt(key) + 1
  p.persistentData.putInt(key, n)
  return n
}

global.everlitOldtown = {site: everlitOldSite, keep: everlitOldKeep, find: everlitOldFind, scope: everlitOldScope, hunt: everlitOldHunt, info: everlitOldInfo,
  bell: everlitOldBell, opened: everlitOldOpened, talk: everlitOldTalk, beat: everlitOldBeat, queue: everlitOldQueue, cell: everlitOldCell, chunk: everlitOldChunk, room: everlitOldRoom,
  touch: everlitOldTouch, boxes: everlitOldBoxes, stand: everlitOldStand, foreign: everlitOldForeign, lit: everlitOldLit, migrate: everlitOldMigrate,
  dim: EVERLIT_OLD_DIM, prefix: EVERLIT_OLD_SITE}

ServerEvents.loaded(function (event) {
  global.everlitOldtownLive = {}
  global.everlitOldtownWait = {}
  global.everlitOldtownHunt = false
  global.everlitOldtownBoxes = {}
  global.everlitOldtownBroken = {}
  everlitOldGuard(event.server, everlitOldMigrate)
})

function everlitOldGuard(server, run) {
  try {
    run(server)
  } catch (error) {
    if (!global.everlitOldtownError) console.error('[everlit] 旧城出错：' + error)
    global.everlitOldtownError = true
    global.everlitOldtownWait = {}
    global.everlitOldtownHunt = false
    global.everlitOldtownBoxes = {}
  }
}

ServerEvents.tick(function (event) {
  // 有人等车、月台还没选好时才逐刻找，平时只看一眼
  if (Object.keys(global.everlitOldtownWait).length) everlitOldGuard(event.server, function (server) { everlitOldHunt(server, 12) })
  if (Object.keys(global.everlitOldtownBoxes).length) everlitOldGuard(event.server, everlitOldBoxes)
  if (event.server.tickCount % 20 != 0) return
  everlitOldGuard(event.server, everlitOldQueue)
  everlitOldGuard(event.server, everlitOldBeat)
})

BlockEvents.rightClicked(function (event) {
  var p = event.player
  if (String(event.hand) != 'MAIN_HAND') return
  var old = String(event.level.dimension) == EVERLIT_OLD_DIM
  var at = {x: event.block.x, y: event.block.y, z: event.block.z}
  if (String(event.item.id) == 'minecraft:compass' && p.isShiftKeyDown() && (String(event.block.id) == 'minecraft:bell' ||
      old && everlitOldMine(event.level, everlitOldFind(event.server, everlitOldScope(p)), at))) {
    if (!p.isSpectator()) everlitOldBell(event.server, p, event.level, at)
    event.cancel()
    return
  }
  if (old && everlitOldFit(p)) everlitOldTouch(p, event.level, at)
})

BlockEvents.broken(function (event) {
  if (String(event.level.dimension) != EVERLIT_OLD_DIM || event.player == null || !everlitOldFit(event.player)) return
  var id = String(event.block.id)
  // 月台的钟会自己补，拆得走就成了白送的金子
  if (id == 'minecraft:bell') {
    var s = everlitOldFind(event.server, everlitOldScope(event.player))
    if (!s || !s.built || event.block.x != s.x || event.block.y != s.y + 1 || event.block.z != s.z) return
    everlitOldTell(event.player, 'bell_fixed')
    event.cancel()
  } else if (id == 'minecraft:iron_bars') {
    if (everlitOldCount(event.player, 'everlit_oldtown_scrap') >= EVERLIT_OLD_SCRAP) everlitOldStamp(event.server, event.player, 'scrap')
  } else if (id == 'minecraft:spawner') {
    if (everlitOldCount(event.player, 'everlit_oldtown_nests') >= EVERLIT_OLD_NESTS) everlitOldStamp(event.server, event.player, 'nest')
  }
})

BlockEvents.placed(function (event) {
  if (String(event.level.dimension) != EVERLIT_OLD_DIM || event.player == null || !event.block.hasTag('forge:glass') || !everlitOldFit(event.player)) return
  var s = everlitOldFind(event.server, everlitOldScope(event.player))
  if (!s || event.block.y != s.y + 4 || Math.abs(event.block.x - s.x) > 2 || Math.abs(event.block.z - s.z) > 2) return
  // 月台固定在区块中心，五乘五的顶棚只占这一个区块。
  if (everlitOldLoaded(event.level, s.x, s.z) && everlitOldRoof(event.level, s)) everlitOldStamp(event.server, event.player, 'roof')
})

ItemEvents.entityInteracted(function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.level.dimension) != EVERLIT_OLD_DIM ||
      !String(event.target.persistentData.getString(EVERLIT_OLD_TAG))) return
  if (everlitOldFit(event.player)) everlitOldTalk(event.server, event.player, event.target)
  event.cancel()
})
