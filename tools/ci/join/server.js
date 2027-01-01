// 联机测试的服务端一侧，只装进测试用的专服。替客户端备料、报状态，规则和判定都走整合包自己的代码。
// 只听 EverlitJoin 一个人的，而且要先由控制台给他管理权限。这里没有让玩家自己提权的指令。
var EVERLIT_JOIN_NAME = 'EverlitJoin'

function everlitJoinSend(p, row) {
  console.info('[everlit-join] server ' + JSON.stringify(row))
  p.sendData('everlit_ci', {row: JSON.stringify(row)})
}

function everlitJoinState(p) {
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var server = p.server
  var lit = 0
  global.everlitBeacon.load(server).forEach(function (row) { if (row.lit) lit++ })
  var award = server.getAdvancements().getAdvancement(new RL('everlit', 'beacon/lit_l1'))
  var rows = global.everlitRace.rows(server, 'ch1')
  return {race: rows.length == 1 && rows[0].n == EVERLIT_JOIN_NAME ? rows[0].t : -1, played: global.everlitRace.played(p),
    tier: String(global.everlitTier.now(server)), lit: lit, award: p.getAdvancements().getOrStartProgress(award).isDone(),
    online: Number(server.players.size()), tick: Math.round(Number(server.getAverageTickTime()) * 10) / 10}
}

// 一级塔搭在玩家北边，核心座朝着玩家。
function everlitJoinTower(p) {
  var spec = global.everlitBeacon.levels[1]
  var level = p.level
  var x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z) - 3
  for (var dy = 0; dy < spec.height; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      for (var dz = -2; dz <= 0; dz++) {
        var center = dx == 0 && dz == -1
        var lamp = dy == spec.height - 2
        var id = dy == 0 || dy == spec.height - 1 ? 'everlit:beacon_casing_t1'
          : lamp ? (center ? 'everlit:beacon_brazier' : 'everlit:beacon_lens_t1') : center ? 'minecraft:air' : 'everlit:beacon_casing_t1'
        level.getBlock(x + dx, y + dy, z + dz).set(id)
      }
    }
  }
  level.getBlock(x, y, z).set('everlit:beacon_core')
  p.setMainHandItem(Item.of(spec.wick))
  return {x: x, y: y, z: z}
}

function everlitJoinCode(key) {
  return String(JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('ids').get(key)).replace(/"/g, '')
}

function everlitJoinFinish(p, key) {
  p.server.runCommandSilent('ftbquests change_progress ' + p.username + ' complete ' + everlitJoinCode(key))
}

// 月台东边放一只没人动过的箱子。looted 是战利品有没有倒出来。
function everlitJoinBox(p) {
  var s = everlitJoinSite(p)
  var be = p.level.getBlockEntity(new (Java.loadClass('net.minecraft.core.BlockPos'))(s.x + 2, s.y + 1, s.z))
  var box = be != null && String(p.level.getBlock(s.x + 2, s.y + 1, s.z).id) == 'minecraft:chest'
  return {x: s.x + 2, y: s.y + 1, z: s.z, opened: s.opened, notes: s.leads.length,
    box: box, looted: box && !be.saveWithoutMetadata().contains('LootTable')}
}

function everlitJoinSite(p) {
  return global.everlitOldtown.site(p.server, global.everlitOldtown.scope(p))
}

function everlitJoinChest(p) {
  var s = everlitJoinSite(p)
  everlitJoinSet(p, s.x + 2, s.y + 1, s.z, 'minecraft:air')
  everlitJoinSet(p, s.x + 2, s.y + 1, s.z, 'minecraft:chest{LootTable:"minecraft:chests/simple_dungeon"}')
}

function everlitJoinGo(p, x, y, z) {
  p.server.runCommandSilent('execute in ' + p.level.dimension + ' run tp ' + p.uuid + ' ' + (x + 0.5) + ' ' + y + ' ' + (z + 0.5))
}

// 正在找第几个人，给厨子端第几样
var EVERLIT_JOIN_NOW = 0
var EVERLIT_JOIN_FOODS = ['minecraft:cooked_beef', 'minecraft:cooked_porkchop', 'minecraft:cooked_mutton']

function everlitJoinSet(p, x, y, z, what) {
  p.server.runCommandSilent('execute in ' + p.level.dimension + ' run setblock ' + x + ' ' + y + ' ' + z + ' ' + what)
}

// 三位乘客落地的那一刻量一次，用村民自己的身子。过后他们会走开，再量就看不出当时卡没卡住。
var EVERLIT_JOIN_HOME = null
var EVERLIT_JOIN_LANDED = []
var EVERLIT_JOIN_RETURNING = false
var EVERLIT_JOIN_KINDS = ['meal', 'stairs', 'call']

// 只在本趟返程期间记录三种乘客。UUID 留在服务端，回话只带角色、状态和相对位置。
function everlitJoinKind(v) {
  if (!v.hasCustomName()) return ''
  var name = String(v.getCustomName().getString())
  for (var i = 0; i < EVERLIT_JOIN_KINDS.length; i++) {
    var k = EVERLIT_JOIN_KINDS[i]
    if (name == String(Text.translate('everlit.oldtown.name.' + k).getString())) return k
  }
  return ''
}

// 初次到达必须在钟旁。等客户端画面切换完，村民会自己走动，再按本趟 UUID 逐一确认。
function everlitJoinPassengers(level, low) {
  var UUID = Java.loadClass('java.util.UUID')
  var Villager = Java.loadClass('net.minecraft.world.entity.npc.Villager')
  var seen = {}
  return EVERLIT_JOIN_LANDED.map(function (at) {
    var who = level.getEntity(UUID.fromString(at.uuid))
    var distinct = !seen[at.kind] && !seen[at.uuid]
    seen[at.kind] = seen[at.uuid] = true
    var nearby = Math.abs(at.x - low.x) <= 8 && Math.abs(at.y - low.y) <= 8 && Math.abs(at.z - low.z) <= 8
    var same = who instanceof Villager && String(who.uuid) == at.uuid && everlitJoinKind(who) == at.kind
    var home = same && String(who.level.dimension) == 'minecraft:overworld'
    var offset = !same ? [] : [Math.floor(who.x) - low.x, Math.floor(who.y) - low.y, Math.floor(who.z) - low.z]
    return {kind: at.kind, found: same, alive: same && who.isAlive(), home: home, distinct: distinct, landedNear: nearby, offset: offset}
  })
}

// 旧城里放出来的人也当场量：高出整格多少、身子碰没碰着东西、脚下是不是实的
var EVERLIT_JOIN_PLACED = []
var EVERLIT_JOIN_YARD = null
EntityEvents.spawned('minecraft:villager', function (event) {
  var v = event.entity
  if (!v.hasCustomName()) return
  if (String(event.level.dimension) == 'lostcities:lostcity') {
    var api = global.everlitOldtown
    var foot = api.foot(event.level, Number(v.x), Number(v.y), Number(v.z), api.folk)
    var yard = EVERLIT_JOIN_YARD
    EVERLIT_JOIN_PLACED.push({seat: yard != null && Math.abs(v.x - yard.x) <= 7 && Math.abs(v.z - yard.z) <= 7, up: Math.round((v.y - Math.floor(v.y)) * 10000) / 10000,
      clear: !!event.level.noCollision(v.getBoundingBox()), stands: foot != null && Math.abs(foot - v.y) < 0.001})
    return
  }
  if (!EVERLIT_JOIN_RETURNING || String(event.level.dimension) != 'minecraft:overworld') return
  var kind = everlitJoinKind(v)
  if (!kind) return
  EVERLIT_JOIN_LANDED.push({uuid: String(v.uuid), kind: kind, x: Math.floor(v.x), y: Number(v.y), z: Math.floor(v.z), tall: Math.round(Number(v.getBbHeight()) * 100) / 100, clear: !!event.level.noCollision(v.getBoundingBox())})
})

ServerEvents.commandRegistry(function (event) {
  var c = event.commands
  var root = c.literal('everlit_ci').requires(function (source) { return source.hasPermission(2) })
  function add(name, run) {
    root.then(c.literal(name).executes(function (ctx) {
      var p = ctx.getSource().getPlayerOrException()
      if (String(p.username) != EVERLIT_JOIN_NAME) {
        console.info('[everlit-join] stranger ' + p.username)
        return 0
      }
      try {
        everlitJoinSend(p, run(p))
      } catch (error) {
        console.info('[everlit-join] server failed ' + name + ' ' + error)
      }
      return 1
    }))
  }
  add('state', everlitJoinState)
  add('tower', everlitJoinTower)
  // 旧城要第四次点灯。替玩家记上，在旁边放一口钟，主手换成指南针。
  // 回程先看钟南边那一格。那里铺上地毯、压个两格高的顶：玩家站得下，村民差一点。
  add('bell', function (p) {
    p.stages.add('everlit_lit_ch4')
    var x = Math.floor(p.x) + 2, y = Math.floor(p.y), z = Math.floor(p.z)
    p.level.getBlock(x, y - 1, z).set('minecraft:stone')
    p.level.getBlock(x, y, z).set('minecraft:bell')
    var low = ['stone', 'white_carpet', 'air', 'stone']
    for (var i = 0; i < 4; i++) p.level.getBlock(x, y - 1 + i, z + 1).set('minecraft:' + low[i])
    EVERLIT_JOIN_HOME = {x: x, y: y, z: z + 1}
    p.setMainHandItem(Item.of('minecraft:compass'))
    return {x: x, y: y, z: z, home: true}
  })
  add('platform', function (p) {
    var s = everlitJoinSite(p)
    return {x: s.x, y: s.y + 1, z: s.z}
  })
  // 上面压一块石头，原版规则下打不开
  add('box', function (p) {
    var s = everlitJoinSite(p)
    everlitJoinChest(p)
    everlitJoinSet(p, s.x + 2, s.y + 2, s.z, 'minecraft:stone')
    return everlitJoinBox(p)
  })
  // 底下换成漏斗，不用谁开界面，战利品也会倒出来
  add('drain', function (p) {
    var s = everlitJoinSite(p)
    everlitJoinSet(p, s.x + 2, s.y, s.z, 'minecraft:hopper')
    return {drain: true}
  })
  add('notes', everlitJoinBox)
  // 撤掉石头和漏斗，换一只没人动过的
  add('fresh', function (p) {
    var s = everlitJoinSite(p)
    everlitJoinSet(p, s.x + 2, s.y + 2, s.z, 'minecraft:air')
    everlitJoinSet(p, s.x + 2, s.y, s.z, 'minecraft:polished_andesite')
    everlitJoinChest(p)
    return everlitJoinBox(p)
  })
  // 铜板上放一只真的能量单元，充上电，灯亮不亮由每秒那一拍自己判。楼里刷怪笼多，先给点抗性，免得半路死掉。
  add('power', function (p) {
    var s = everlitJoinSite(p)
    everlitJoinSet(p, s.x, s.y + 1, s.z - 2, 'thermal:energy_cell')
    var be = p.level.getBlockEntity(new (Java.loadClass('net.minecraft.core.BlockPos'))(s.x, s.y + 1, s.z - 2))
    var cap = Java.loadClass('net.minecraftforge.common.capabilities.ForgeCapabilities').ENERGY
    // 新放的能量单元每一面都只出不进，充电走不分面的那个口
    var cell = be.getCapability(cap, null).orElse(null)
    var put = 0
    for (var k = 0; cell != null && k < 400 && put < 400000; k++) put += Number(cell.receiveEnergy(100000, false))
    p.server.runCommandSilent('effect give ' + p.username + ' minecraft:resistance 900 4 true')
    // 三个座位里，一个铺地毯，一个盖活板门，一个不动
    p.level.getBlock(s.x - 1, s.y + 1, s.z + 2).set('minecraft:white_carpet')
    p.level.getBlock(s.x + 1, s.y + 1, s.z + 2).set('minecraft:oak_trapdoor')
    EVERLIT_JOIN_YARD = {x: s.x, z: s.z}
    return {charge: put}
  })
  // 照字条走到楼里。人由每秒那一拍自己放出来，这里只先在他要站的那格铺上地毯。
  add('visit', function (p) {
    var l = everlitJoinSite(p).leads[EVERLIT_JOIN_NOW]
    p.level.getChunk(l.x >> 4, l.z >> 4)
    var at = l.px == null ? global.everlitOldtown.room(p.level, l) : {x: l.px, y: l.py, z: l.pz}
    if (!l.id) p.level.getBlock(at.x, at.y, at.z).set('minecraft:white_carpet')
    everlitJoinGo(p, at.x, at.y, at.z)
    return {k: l.k, x: at.x, y: at.y, z: at.z}
  })
  // 说过一次话以后来看：办妥了就换下一个，没办妥就照他要的备一样
  add('prep', function (p) {
    var l = everlitJoinSite(p).leads[EVERLIT_JOIN_NOW]
    if (l.done) {
      EVERLIT_JOIN_NOW++
      return {done: true, k: l.k, fed: l.fed.length, more: EVERLIT_JOIN_NOW < 3}
    }
    if (l.k == 'meal') p.setMainHandItem(Item.of(EVERLIT_JOIN_FOODS[l.fed.length]))
    else if (l.k == 'stairs') everlitJoinSet(p, l.px, l.py + 2, l.pz, 'minecraft:glowstone')
    else everlitJoinSet(p, l.px + 1, l.py, l.pz, 'minecraft:bell')
    return {done: false, k: l.k, fed: l.fed.length}
  })
  add('gather', function (p) {
    var s = everlitJoinSite(p)
    everlitJoinGo(p, s.x, s.y + 1, s.z + 1)
    p.setMainHandItem(Item.of('minecraft:compass'))
    EVERLIT_JOIN_LANDED = []
    EVERLIT_JOIN_RETURNING = true
    return {gather: true}
  })
  add('crew', function (p) {
    var api = global.everlitOldtown
    var s = api.site(p.server, api.scope(p))
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
    var has = function (key) { return p.getAdvancements().getOrStartProgress(p.server.getAdvancements().getAdvancement(new RL('everlit', 'oldtown/' + key))).isDone() }
    // 八格内的命名村民总数只做对照，不能用路人补缺，也不能漏掉已经走远的乘客。
    var folk = p.level.getEntitiesOfClass(Java.loadClass('net.minecraft.world.entity.npc.Villager'), p.getBoundingBox().inflate(8))
    var named = 0
    for (var i = 0; i < folk.size(); i++) if (folk.get(i).hasCustomName()) named++
    EVERLIT_JOIN_RETURNING = false
    var low = EVERLIT_JOIN_HOME
    var passengers = everlitJoinPassengers(p.level, low)
    var delivered = passengers.filter(function (one) { return one.distinct && one.landedNear && one.home && one.alive })
    return {nearbyNamed: named, passengers: passengers, low: String(p.level.getBlock(low.x, low.y + 2, low.z).id) == 'minecraft:stone' && Number(p.blockX) == low.x && Number(p.blockZ) == low.z,
      landed: EVERLIT_JOIN_LANDED.map(function (at) { return {tall: at.tall, clear: at.clear, beside: at.x != low.x || at.z != low.z} }),
      placed: EVERLIT_JOIN_PLACED, folk: delivered.length, runs: s.runs, notes: s.leads.length, power: has('power'), last: has('last'),
      ticket: p.server.persistentData.contains('everlit_oldtown_ride_' + global.everlitAccountId(p))}
  })
  // 交差要先完成本章点火。替玩家勾上，再给八个火种。
  add('tribute', function (p) {
    everlitJoinFinish(p, 'ch1_ignite')
    p.give(Item.of('8x everlit:kindling_artisan_t1'))
    return {quest: everlitJoinCode('ch1_tribute_artisan')}
  })
  // 灯早就点了，前置任务这时候才补完，发下一章的阶段
  add('light', function (p) {
    everlitJoinFinish(p, 'ch1_light')
    return {light: true}
  })
  event.register(root)
})
