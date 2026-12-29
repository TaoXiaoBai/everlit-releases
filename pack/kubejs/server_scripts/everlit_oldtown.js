// 旧城 · 末班车。主手拿指南针，蹲下右击主世界的钟，去队伍自己的旧城月台；在月台的钟上再来一次就回来。
// 模组自带的“床加头骨”入口可能把人放进墙里，已经在 defaultconfigs 里关掉，进出都走这里。
// 月台按正式队伍开，一队一座，记在世界存档里。只在玩家附近、已经载入的区块里动手，不强加载，不删玩家的方块。
var EVERLIT_OLD_DIM = 'lostcities:lostcity'
var EVERLIT_OLD_KEY = 'everlit_oldtown_v1'
var EVERLIT_OLD_TAG = 'everlit_oldtown'
var EVERLIT_OLD_STAGE = 'everlit_lit_ch4'
var EVERLIT_OLD_BILL = 400 // 灯亮着，每秒耗这么多电
var EVERLIT_OLD_STEADY = 300 // 连着亮五分钟
var EVERLIT_OLD_WINDOW = 60 // 看一分钟里电是攒着还是往下掉
var EVERLIT_OLD_WAIT = 60 // 等车最多一分钟
var EVERLIT_OLD_SCRAP = 32
var EVERLIT_OLD_NESTS = 5
var EVERLIT_OLD_SHADE = 48 // 灯亮时月台周围这么远不自然刷怪
var EVERLIT_OLD_LEADS = {1: 0, 3: 1, 6: 2} // 开到第几只没人动过的箱子，翻出第几张字条
var EVERLIT_OLD_KINDS = ['meal', 'stairs', 'call']
// 建筑按编号归成几类，去过三类就算认得路
var EVERLIT_OLD_SIGHTS = [['library', /library/], ['hall', /town/], ['shop', /shopping/], ['center', /center/], ['radio', /radiotower/], ['fuel', /gas_station/]]

// 只放普通数据。换世界时清空，/reload 时保留。
if (!global.everlitOldtownLive) global.everlitOldtownLive = {}
if (!global.everlitOldtownWait) global.everlitOldtownWait = {}
if (!global.everlitOldtownHunt) global.everlitOldtownHunt = false

function everlitOldPos(x, y, z) {
  return new (Java.loadClass('net.minecraft.core.BlockPos'))(x, y, z)
}

// 区块真的生成好了才算。isLoaded 和 hasChunk 只看有没有票：票刚留下就答“在”，一读方块全服就陪着等它生成。
function everlitOldLoaded(level, x, z) {
  return level != null && level.getChunkSource().getChunkNow(x >> 4, z >> 4) != null
}

function everlitOldRead(server) {
  var raw = String(server.persistentData.getString(EVERLIT_OLD_KEY))
  return raw ? JSON.parse(raw) : {r: 0, sites: {}}
}

function everlitOldWrite(server, book) {
  server.persistentData.putString(EVERLIT_OLD_KEY, JSON.stringify(book))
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
      spot = {x: (cx + m) * 16 + 8, y: c.y, z: (cz + n) * 16 + 8}
      return true
    })
  }
  return spot
}

// 每看一处要算地形，几百处一口气看完会卡住全服几秒。所以每刻只看几毫秒，从原点往外一圈圈找。
// 一次只替一支队伍找。下一支从上次找到的那一圈接着往外。
function everlitOldHunt(server, budget) {
  var from = Date.now()
  var hunt = global.everlitOldtownHunt
  var book = everlitOldRead(server)
  if (!hunt) {
    var waiting = Object.keys(global.everlitOldtownWait)
    for (var n = 0; n < waiting.length && !hunt; n++) {
      var scope = global.everlitOldtownWait[waiting[n]].scope
      if (!book.sites[scope]) hunt = {scope: scope, r: book.r || 0, i: 0}
    }
    if (!hunt) return false
  }
  var info = everlitOldInfo(server.getLevel(EVERLIT_OLD_DIM))
  var taken = Object.keys(book.sites).map(function (k) { return book.sites[k] })
  var spot = null
  while (!spot && hunt.r <= 80 && Date.now() - from < budget) {
    var ring = []
    everlitOldRing(hunt.r, function (i, j) { ring.push([i, j]); return false })
    while (!spot && hunt.i < ring.length && Date.now() - from < budget) {
      spot = everlitOldTry(info, taken, ring[hunt.i][0] * 5, ring[hunt.i][1] * 5)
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
  book.sites[hunt.scope] = {x: spot.x, y: spot.y, z: spot.z, homes: {}, opened: 0, leads: [], runs: 0, lit: false}
  book.r = hunt.r
  everlitOldWrite(server, book)
  return true
}

// ---------- 月台 ----------

var EVERLIT_OLD_POSTS = [[-2, -2], [2, -2], [-2, 2], [2, 2]]

// 五乘五的石台，四角立柱托灯，中间一口钟，钟北边两格的铜板放储电的方块。钟在就不重搭。
function everlitOldBuild(level, s) {
  if (String(level.getBlock(s.x, s.y + 1, s.z).id) == 'minecraft:bell') return false
  for (var dx = -2; dx <= 2; dx++) {
    for (var dz = -2; dz <= 2; dz++) {
      level.getBlock(s.x + dx, s.y, s.z + dz).set(dx == 0 && dz == -2 ? 'minecraft:waxed_copper_block' : 'minecraft:polished_andesite')
      for (var dy = 1; dy <= 4; dy++) {
        // 重搭时不碰已经放了东西的格子，只清出第一次要用的地方
        if (!s.built || (dx == 0 && dz == 0 && dy == 1)) level.getBlock(s.x + dx, s.y + dy, s.z + dz).set('minecraft:air')
      }
    }
  }
  EVERLIT_OLD_POSTS.forEach(function (c) {
    level.getBlock(s.x + c[0], s.y + 1, s.z + c[1]).set('minecraft:stone_brick_wall')
    level.getBlock(s.x + c[0], s.y + 2, s.z + c[1]).set('minecraft:stone_brick_wall')
    level.getBlock(s.x + c[0], s.y + 3, s.z + c[1]).set('minecraft:redstone_lamp')
  })
  level.getBlock(s.x, s.y + 1, s.z).set('minecraft:bell', {attachment: 'floor', facing: 'north'})
  s.built = true
  return true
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
function everlitOldCell(level, s) {
  var be = level.getBlockEntity(everlitOldPos(s.x, s.y + 1, s.z - 2))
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

function everlitOldTeleport(server, p, dim, x, y, z) {
  server.runCommandSilent('execute in ' + dim + ' run tp ' + p.uuid + ' ' + x + ' ' + y + ' ' + z)
}

// 钟边上能站人的一格。都站不了就站到钟顶上。
function everlitOldBeside(level, b) {
  var around = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]
  for (var i = 0; i < around.length; i++) {
    var x = b.x + around[i][0], z = b.z + around[i][1]
    for (var y = b.y; y >= b.y - 2; y--) {
      if (!level.getBlockState(everlitOldPos(x, y, z)).blocksMotion() && !level.getBlockState(everlitOldPos(x, y + 1, z)).blocksMotion() &&
          level.getBlockState(everlitOldPos(x, y - 1, z)).blocksMotion()) return {x: x, y: y, z: z}
    }
  }
  return {x: b.x, y: b.y + 1, z: b.z}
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
  var s = everlitOldRead(server).sites[w.scope]
  if (!s) return ++w.hunt > 180 ? 'late' : 'wait'
  var level = server.getLevel(EVERLIT_OLD_DIM)
  if (everlitOldLoaded(level, s.x, s.z)) return everlitOldBoard(server, p, w)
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

function everlitOldBoard(server, p, w) {
  var book = everlitOldRead(server)
  var s = book.sites[w.scope]
  s.homes[global.everlitAccountId(p)] = [w.x, w.y, w.z]
  everlitOldBuild(server.getLevel(EVERLIT_OLD_DIM), s)
  everlitOldWrite(server, book)
  everlitOldTeleport(server, p, EVERLIT_OLD_DIM, s.x + 0.5, s.y + 1, s.z + 1.5)
  if (String(p.level.dimension) != EVERLIT_OLD_DIM) return 'refused'
  everlitOldStamp(server, p, 'arrive')
  everlitOldTell(p, 'arrive', [s.leads.filter(function (l) { return l.done }).length, s.leads.length])
  return 'arrive'
}

// 原来的钟还在就回到钟边，不在了回出生点。
function everlitOldBack(server, p, s) {
  var home = s && s.homes[global.everlitAccountId(p)]
  var level = server.getLevel('minecraft:overworld')
  var spot = null
  if (home) {
    level.getChunk(home[0] >> 4, home[2] >> 4)
    if (String(level.getBlock(home[0], home[1], home[2]).id) == 'minecraft:bell') spot = everlitOldBeside(level, {x: home[0], y: home[1], z: home[2]})
  }
  if (!spot) {
    var at = level.getSharedSpawnPos()
    level.getChunk(at.getX() >> 4, at.getZ() >> 4)
    spot = everlitOldBeside(level, {x: at.getX(), y: level.getHeight(Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types').MOTION_BLOCKING_NO_LEAVES, at.getX(), at.getZ()), z: at.getZ()})
    everlitOldTell(p, 'lost_bell')
  }
  everlitOldTeleport(server, p, 'minecraft:overworld', spot.x + 0.5, spot.y, spot.z + 0.5)
  return spot
}

function everlitOldAllHome(s) {
  return s.leads.length == 3 && s.leads.every(function (l) { return l.done })
}

// 三位都到齐、灯亮着，站台上的队员一起走，三位在发车人的钟边住下。
function everlitOldLast(server, level, p, scope, book) {
  var s = book.sites[scope]
  var riders = []
  for (var i = 0; i < server.players.size(); i++) {
    var q = server.players.get(i)
    var dx = q.x - s.x - 0.5, dz = q.z - s.z - 0.5
    if (String(q.level.dimension) == EVERLIT_OLD_DIM && everlitOldScope(q) == scope && dx * dx + dz * dz <= 144 && Math.abs(q.y - s.y) <= 8) riders.push(q)
  }
  s.leads.forEach(function (l) { everlitOldGone(level, l.seat) })
  s.leads = []
  s.opened = 0
  s.runs++
  everlitOldWrite(server, book)
  var over = server.getLevel('minecraft:overworld')
  riders.forEach(function (q) {
    var spot = everlitOldBack(server, q, s)
    if (String(q.uuid) == String(p.uuid)) {
      for (var n = 0; n < 3; n++) {
        var v = over.createEntity('minecraft:villager')
        v.setPos(spot.x + 0.5, spot.y, spot.z + 0.5)
        v.setCustomName(Text.translate('everlit.oldtown.name.' + EVERLIT_OLD_KINDS[n]))
        v.setPersistenceRequired()
        over.addFreshEntity(v)
      }
    }
    everlitOldStamp(server, q, 'last')
    if (s.runs > 1) everlitOldStamp(server, q, 'again')
    everlitOldTell(q, 'last', [s.runs])
  })
  return riders.length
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
  var book = everlitOldRead(server)
  var s = book.sites[scope]
  var mine = s && s.x == spot.x && s.y + 1 == spot.y && s.z == spot.z
  if (mine && everlitOldAllHome(s)) {
    if (s.lit) return everlitOldLast(server, level, p, scope, book) ? 'last' : 'nobody'
    everlitOldTell(p, 'dark')
  }
  if (s && s.leads.length) everlitOldStamp(server, p, 'home')
  everlitOldBack(server, p, s)
  return 'back'
}

// ---------- 字条和留在楼里的人 ----------

// 四到九个区块外、两层以上、还没用过的楼里挑一栋。
function everlitOldHouse(info, s, serial) {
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
    if (found.length >= 24) break
  }
  return found.length ? found[(serial * 7 + 3) % found.length] : null
}

function everlitOldOpened(server, p, level) {
  var scope = everlitOldScope(p)
  var book = everlitOldRead(server)
  var s = book.sites[scope]
  if (!s) return ''
  s.opened++
  var slot = EVERLIT_OLD_LEADS[s.opened]
  if (slot == null || s.leads.length > slot) {
    everlitOldWrite(server, book)
    return 'nothing'
  }
  var house = everlitOldHouse(everlitOldInfo(level), s, s.runs * 5 + slot)
  if (!house) {
    s.opened--
    return 'nowhere'
  }
  var kind = EVERLIT_OLD_KINDS[(slot + s.runs) % 3]
  s.leads.push({k: kind, x: house.x, y: house.y, z: house.z, floor: house.floor, done: false, fed: [], id: '', seat: ''})
  everlitOldWrite(server, book)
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
function everlitOldPeople(server, level, scope, book, here) {
  var s = book.sites[scope]
  var live = global.everlitOldtownLive[scope]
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
  var book = everlitOldRead(server)
  var s = book.sites[scope]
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
    ok = s.lit && everlitOldBellNear(target.level, l)
    if (!ok) everlitOldTell(p, s.lit ? 'ask_bell' : 'ask_lamp')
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
  everlitOldWrite(server, book)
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

function everlitOldPower(server, level, scope, s, live, here) {
  var cell = everlitOldCell(level, s)
  var got = cell == null ? 0 : Number(cell.extractEnergy(EVERLIT_OLD_BILL, false))
  var on = got >= EVERLIT_OLD_BILL
  everlitOldLamps(level, s, on)
  if (!on) {
    live.beats = 0
    live.window = null
    return false
  }
  live.beats++
  here.forEach(function (p) {
    everlitOldStamp(server, p, 'power')
    if (live.beats >= EVERLIT_OLD_STEADY) everlitOldStamp(server, p, 'steady')
  })
  // 扣掉灯耗以后还不比一分钟前少，说明现场在发电。
  var stored = Number(cell.getEnergyStored())
  if (!live.window) live.window = {at: live.beats, stored: stored}
  else if (live.beats - live.window.at >= EVERLIT_OLD_WINDOW) {
    if (stored >= live.window.stored) here.forEach(function (p) { everlitOldStamp(server, p, 'charge') })
    live.window = {at: live.beats, stored: stored}
  }
  return true
}

function everlitOldBeat(server) {
  var level = server.getLevel(EVERLIT_OLD_DIM)
  var players = server.players
  var crowd = 0
  for (var n = 0; n < players.size(); n++) if (String(players.get(n).level.dimension) == EVERLIT_OLD_DIM) crowd++
  if (level == null || !crowd) {
    global.everlitOldtownLive = {}
    return
  }
  var groups = {}
  var info = everlitOldInfo(level)
  for (var i = 0; i < players.size(); i++) {
    var p = players.get(i)
    if (String(p.level.dimension) != EVERLIT_OLD_DIM || !everlitOldFit(p)) continue
    everlitOldWalk(server, p, info)
    var scope = everlitOldScope(p)
    if (!groups[scope]) groups[scope] = []
    groups[scope].push(p)
  }
  var book = everlitOldRead(server)
  var changed = false
  Object.keys(groups).forEach(function (scope) {
    var s = book.sites[scope]
    if (!s) return
    var live = global.everlitOldtownLive[scope]
    if (!live) live = global.everlitOldtownLive[scope] = {beats: 0, window: null, missing: [], x: s.x, z: s.z, lit: false}
    if (everlitOldLoaded(level, s.x, s.z)) {
      if (everlitOldBuild(level, s)) changed = true
      var on = everlitOldPower(server, level, scope, s, live, groups[scope])
      if (on != s.lit) {
        s.lit = on
        changed = true
        groups[scope].forEach(function (p) { everlitOldTell(p, on ? 'lamp_on' : 'lamp_off') })
      }
    }
    live.lit = s.lit
    if (everlitOldPeople(server, level, scope, book, groups[scope])) changed = true
  })
  if (changed) everlitOldWrite(server, book)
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

global.everlitOldtown = {read: everlitOldRead, write: everlitOldWrite, scope: everlitOldScope, hunt: everlitOldHunt, info: everlitOldInfo,
  bell: everlitOldBell, opened: everlitOldOpened, talk: everlitOldTalk, beat: everlitOldBeat, queue: everlitOldQueue, cell: everlitOldCell, chunk: everlitOldChunk, room: everlitOldRoom,
  dim: EVERLIT_OLD_DIM}

ServerEvents.loaded(function (event) {
  global.everlitOldtownLive = {}
  global.everlitOldtownWait = {}
  global.everlitOldtownHunt = false
})

function everlitOldGuard(server, run) {
  try {
    run(server)
  } catch (error) {
    if (!global.everlitOldtownError) console.error('[everlit] 旧城出错：' + error)
    global.everlitOldtownError = true
    global.everlitOldtownWait = {}
    global.everlitOldtownHunt = false
  }
}

ServerEvents.tick(function (event) {
  // 有人等车、月台还没选好时才逐刻找，平时只看一眼
  if (Object.keys(global.everlitOldtownWait).length) everlitOldGuard(event.server, function (server) { everlitOldHunt(server, 12) })
  if (event.server.tickCount % 20 != 0) return
  everlitOldGuard(event.server, everlitOldQueue)
  everlitOldGuard(event.server, everlitOldBeat)
})

BlockEvents.rightClicked(function (event) {
  var p = event.player
  if (String(event.hand) != 'MAIN_HAND') return
  if (String(event.item.id) == 'minecraft:compass' && p.isShiftKeyDown() && String(event.block.id) == 'minecraft:bell') {
    if (!p.isSpectator()) everlitOldBell(event.server, p, event.level, {x: event.block.x, y: event.block.y, z: event.block.z})
    event.cancel()
    return
  }
  if (String(event.level.dimension) != EVERLIT_OLD_DIM || !everlitOldFit(p) || p.isShiftKeyDown()) return
  // 没人动过的箱子还带着战利品表，打开以后就没有了，所以一只箱子只算一次。
  var be = event.level.getBlockEntity(everlitOldPos(event.block.x, event.block.y, event.block.z))
  if (be != null && be.saveWithoutMetadata().contains('LootTable')) everlitOldOpened(event.server, p, event.level)
})

BlockEvents.broken(function (event) {
  if (String(event.level.dimension) != EVERLIT_OLD_DIM || event.player == null || !everlitOldFit(event.player)) return
  var id = String(event.block.id)
  if (id == 'minecraft:iron_bars') {
    if (everlitOldCount(event.player, 'everlit_oldtown_scrap') >= EVERLIT_OLD_SCRAP) everlitOldStamp(event.server, event.player, 'scrap')
  } else if (id == 'minecraft:spawner') {
    if (everlitOldCount(event.player, 'everlit_oldtown_nests') >= EVERLIT_OLD_NESTS) everlitOldStamp(event.server, event.player, 'nest')
  }
})

BlockEvents.placed(function (event) {
  if (String(event.level.dimension) != EVERLIT_OLD_DIM || event.player == null || !event.block.hasTag('forge:glass')) return
  var s = everlitOldRead(event.server).sites[everlitOldScope(event.player)]
  if (s && event.block.y == s.y + 4 && everlitOldRoof(event.level, s)) everlitOldStamp(event.server, event.player, 'roof')
})

ItemEvents.entityInteracted(function (event) {
  if (String(event.hand) != 'MAIN_HAND' || String(event.level.dimension) != EVERLIT_OLD_DIM ||
      !String(event.target.persistentData.getString(EVERLIT_OLD_TAG))) return
  if (everlitOldFit(event.player)) everlitOldTalk(event.server, event.player, event.target)
  event.cancel()
})
