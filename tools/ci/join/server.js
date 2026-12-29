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
  return {race: rows.length == 1 && rows[0].n == EVERLIT_JOIN_NAME ? rows[0].t : -1,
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

// 月台东边放一只没人动过的箱子，上面压一块石头，原版规则下打不开。
function everlitJoinBox(p) {
  var s = global.everlitOldtown.site(p.server, global.everlitOldtown.scope(p))
  return {x: s.x + 2, y: s.y + 1, z: s.z, opened: s.opened, notes: s.leads.length, box: true}
}

function everlitJoinSet(p, x, y, z, what) {
  p.server.runCommandSilent('execute in ' + p.level.dimension + ' run setblock ' + x + ' ' + y + ' ' + z + ' ' + what)
}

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
  add('bell', function (p) {
    p.stages.add('everlit_lit_ch4')
    var x = Math.floor(p.x) + 2, y = Math.floor(p.y), z = Math.floor(p.z)
    p.level.getBlock(x, y - 1, z).set('minecraft:stone')
    p.level.getBlock(x, y, z).set('minecraft:bell')
    p.setMainHandItem(Item.of('minecraft:compass'))
    return {x: x, y: y, z: z, home: true}
  })
  add('platform', function (p) {
    var s = global.everlitOldtown.site(p.server, global.everlitOldtown.scope(p))
    return {x: s.x, y: s.y + 1, z: s.z}
  })
  add('box', function (p) {
    var at = everlitJoinBox(p)
    everlitJoinSet(p, at.x, at.y, at.z, 'minecraft:chest{LootTable:"minecraft:chests/simple_dungeon"}')
    everlitJoinSet(p, at.x, at.y + 1, at.z, 'minecraft:stone')
    return everlitJoinBox(p)
  })
  add('unblock', function (p) {
    var at = everlitJoinBox(p)
    everlitJoinSet(p, at.x, at.y + 1, at.z, 'minecraft:air')
    return at
  })
  add('notes', everlitJoinBox)
  // 交差要先完成本章点火。替玩家勾上，再给八个火种。
  add('tribute', function (p) {
    var ids = JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('ids')
    var code = function (key) { return String(ids.get(key)).replace(/"/g, '') }
    p.server.runCommandSilent('ftbquests change_progress ' + p.username + ' complete ' + code('ch1_ignite'))
    p.give(Item.of('8x everlit:kindling_artisan_t1'))
    return {quest: code('ch1_tribute_artisan')}
  })
  event.register(root)
})
