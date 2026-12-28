// 巡检档：替客户端执行服务端指令，或在天上搭一座某一级的灯塔并把人放到塔前。
var EVERLIT_TOUR_AT = null

function everlitTourTower(server, tier) {
  var p = server.players.get(0)
  var level = server.getLevel('minecraft:overworld')
  if (!EVERLIT_TOUR_AT) EVERLIT_TOUR_AT = {x: Math.floor(p.x), y: 200, z: Math.floor(p.z)}
  var at = EVERLIT_TOUR_AT
  var spec = global.everlitBeacon.levels[tier]
  var top = spec.height - 1
  for (var dy = -1; dy <= 16; dy++) {
    for (var dx = -5; dx <= 5; dx++) {
      for (var dz = -5; dz <= 5; dz++) {
        var ring = Math.abs(dx) == spec.half || Math.abs(dz) == spec.half
        var center = dx == 0 && dz == 0
        var id = 'minecraft:air'
        if (dy == -1) id = 'minecraft:grass_block'
        else if (Math.abs(dx) <= spec.half && Math.abs(dz) <= spec.half && dy <= top) {
          if (dy == 0 || dy == top) id = 'everlit:beacon_casing_t' + (tier > 3 ? 2 : 1)
          else if (dy == top - 1) id = center ? tier > 6 ? 'everlit:everlit_lamp' : 'everlit:beacon_brazier' + (tier > 1 ? '_t' + tier : '') : ring ? 'everlit:beacon_lens_t' + Math.min(6, tier) : id
          else if (ring) id = tier > 1 && dy == top - 2 ? 'everlit:beacon_coil_t' + Math.min(6, tier) : 'everlit:beacon_casing_t' + (tier > 3 ? 2 : 1)
        }
        level.getBlock(at.x + dx, at.y + dy, at.z + dz).set(id)
      }
    }
  }
  level.getBlock(at.x, at.y, at.z + spec.half).set('everlit:beacon_core')
  var far = spec.height + 3
  server.runCommandSilent('time set 6000')
  server.runCommandSilent('gamemode spectator @a')
  // 站在塔的西南，稍高，回头看塔。
  server.runCommandSilent('tp @a ' + (at.x + 0.5 - far * 0.6) + ' ' + (at.y + spec.height * 0.62) + ' ' + (at.z + 0.5 + far) + ' facing ' +
    (at.x + 0.5) + ' ' + (at.y + spec.height * 0.45) + ' ' + (at.z + 0.5))
}

ServerEvents.tick(function (event) {
  var command = global.everlitTourCommand
  if (!command) return
  global.everlitTourCommand = ''
  try {
    if (command.indexOf('tower ') == 0) return everlitTourTower(event.server, Number(command.slice(6)))
    console.info('[everlit-tour] command ' + command + ' -> ' + event.server.runCommandSilent(command))
  } catch (error) {
    console.info('[everlit-tour] failed ' + command + ' ' + error)
  }
})
