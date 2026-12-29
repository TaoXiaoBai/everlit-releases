// 失落都市试装：不进主干。替客户端逐步执行，读数写进日志。
var LC = {chunks: [], info: null, city: null, street: null, types: {}, views: []}

function lcSay(text) { console.info('[everlit-lc] ' + text) }
function lcLevel(server) { return server.getLevel('lostcities:lostcity') }
function lcHow(list) { var n = {}; list.forEach(function (k) { n[k] = (n[k] || 0) + 1 }); return JSON.stringify(n) }

function lcScan(server) {
  var level = lcLevel(server)
  var info = LC.info = Java.loadClass('mcjty.lostcities.LostCities').lostCitiesImp.getLostInfo(level)
  lcSay('profile=' + Java.loadClass('mcjty.lostcities.setup.Config').getProfileForDimension(info.dimensionInfo().getType()) + ' overworld=' +
    String(Java.loadClass('mcjty.lostcities.LostCities').lostCitiesImp.getLostInfo(server.getLevel('minecraft:overworld'))) +
    ' bed=' + Java.loadClass('mcjty.lostcities.setup.Config').SPECIAL_BED_BLOCK.get())
  var Info = Java.loadClass('mcjty.lostcities.worldgen.lost.BuildingInfo')
  var Coord = Java.loadClass('mcjty.lostcities.varia.ChunkCoord')
  var step = 4, half = 50, grid = {}, hits = 0, all = 0, t = Date.now()
  for (var i = -half; i <= half; i++) {
    for (var j = -half; j <= half; j++) {
      if (Date.now() - t > 45000) break
      all++
      if (Info.isCity(new Coord(info.dimensionInfo().getType(), i * step, j * step), info.dimensionInfo())) { grid[i + ',' + j] = 1; hits++ }
    }
  }
  lcSay('scan samples=' + all + ' city=' + hits + ' ms=' + (Date.now() - t))
  var groups = []
  Object.keys(grid).forEach(function (key) {
    if (!grid[key]) return
    var open = [key], cells = []
    grid[key] = 0
    while (open.length) {
      var at = open.pop().split(',').map(Number)
      cells.push(at)
      ;[[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var next = (at[0] + d[0]) + ',' + (at[1] + d[1])
        if (grid[next]) { grid[next] = 0; open.push(next) }
      })
    }
    var x = 0, z = 0
    cells.forEach(function (c) { x += c[0]; z += c[1] })
    groups.push({n: cells.length, x: Math.round(x / cells.length * step), z: Math.round(z / cells.length * step)})
  })
  groups.forEach(function (g) {
    g.away = Math.round(Math.sqrt(g.x * g.x + g.z * g.z) * 16)
    g.next = 1e9
    groups.forEach(function (o) { if (o !== g) g.next = Math.min(g.next, Math.round(Math.sqrt((o.x - g.x) * (o.x - g.x) + (o.z - g.z) * (o.z - g.z)) * 16)) })
  })
  groups.sort(function (a, b) { return a.away - b.away })
  lcSay('groups=' + groups.length + ' nearest=' + JSON.stringify(groups.slice(0, 12)))
  LC.city = groups.filter(function (g) { return g.n >= 6 })[0] || groups[0]
}

function lcPick(server) {
  var g = LC.city, t = Date.now(), kinds = [], streets = [], n = 0
  for (var r = 0; r <= 16 && Date.now() - t < 35000; r++) {
    for (var dx = -r; dx <= r; dx++) {
      for (var dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) != r) continue
        var c = LC.info.getChunkInfo(g.x + dx, g.z + dz)
        n++
        if (!c.isCity()) { kinds.push('open'); continue }
        var id = c.getBuildingId()
        var name = id == null ? 'street' : String(id)
        kinds.push(name)
        var row = {name: name, x: (g.x + dx) * 16 + 8, z: (g.z + dz) * 16 + 8, y: LC.info.getRealHeight(c.getCityLevel()), floors: c.getNumFloors(), cellars: c.getNumCellars(), ruin: c.getRuinLevel()}
        if (id == null) streets.push(row)
        else if (!LC.types[name]) { LC.types[name] = row; LC.views.push(row) }
      }
    }
  }
  LC.street = streets[0]
  lcSay('pick center=' + JSON.stringify(g) + ' chunks=' + n + ' ms=' + (Date.now() - t) + ' ' + lcHow(kinds))
  lcSay('street=' + JSON.stringify(streets.slice(0, 3)) + ' buildings=' + JSON.stringify(LC.views))
}

function lcTp(server, x, y, z, more) {
  server.runCommandSilent('execute in lostcities:lostcity as @p run tp @s ' + x + ' ' + y + ' ' + z + (more || ''))
}

function lcStand(level, x, z) {
  var Types = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types')
  level.getChunk(x >> 4, z >> 4)
  return level.getHeight(Types.MOTION_BLOCKING_NO_LEAVES, x, z)
}

function lcEach(level, p, range, run) {
  var cx = p.blockX >> 4, cz = p.blockZ >> 4
  for (var i = -range; i <= range; i++) for (var j = -range; j <= range; j++) {
    if (!level.hasChunk(cx + i, cz + j)) continue
    var all = level.getChunk(cx + i, cz + j).getBlockEntities().values().iterator()
    while (all.hasNext()) run(all.next())
  }
}

function lcDo(server, words) {
  var p = server.players.get(0), what = words[0]
  if (what == 'finish') return lcSay('finish ' + server.runCommandSilent('ftbquests change_progress @a complete 1'))
  if (what == 'mark') return lcSay('mark ' + words[1] + ' at ' + new Date().toISOString())
  if (what == 'where') {
    var under = p.level.getBlock(p.blockX, p.blockY - 1, p.blockZ), at = p.level.getBlock(p.blockX, p.blockY, p.blockZ)
    return lcSay('where ' + words[1] + ' ' + p.level.dimension + ' ' + p.blockX + ' ' + p.blockY + ' ' + p.blockZ + ' under=' + under.id + ' at=' + at.id + ' health=' + p.health)
  }
  if (what == 'deny') { p.stages.remove('everlit_lit_ch4'); return lcTp(server, 8, 120, 8) }
  if (what == 'scan') return lcScan(server)
  if (what == 'pick') return lcPick(server)
  var level = lcLevel(server)
  if (what == 'enter') {
    p.stages.add('everlit_lit_ch4')
    server.runCommandSilent('gamemode survival @a')
    server.runCommandSilent('effect give @a minecraft:resistance 1200 255 true')
    var t = Date.now(), y = lcStand(level, LC.street.x, LC.street.z)
    lcSay('street top=' + y + ' expected=' + LC.street.y + ' ms=' + (Date.now() - t))
    return lcTp(server, LC.street.x + 0.5, y, LC.street.z + 0.5)
  }
  var old = global.everlitOldtown
  function site() { return old.read(server).sites[old.scope(p)] }
  if (what == 'ride') {
    p.stages.add('everlit_lit_ch4')
    server.runCommandSilent('gamemode survival @a')
    server.runCommandSilent('effect give @a minecraft:resistance 1200 255 true')
    var home = {x: p.blockX + 2, y: p.blockY, z: p.blockZ}
    if (words[1] != 'again') for (var ax = -3; ax <= 3; ax++) for (var az = -3; az <= 3; az++) for (var ay = -1; ay <= 3; ay++) p.level.getBlock(home.x + ax, home.y + ay, home.z + az).set(ay < 0 ? 'minecraft:smooth_stone' : 'minecraft:air')
    p.level.getBlock(home.x, home.y, home.z).set('minecraft:bell')
    var began = Date.now()
    var said = old.bell(server, p, p.level, home)
    return lcSay('ride -> ' + said + ' ms=' + (Date.now() - began) + ' site=' + JSON.stringify(site()))
  }
  if (what == 'leads') {
    var out = []
    for (var k = 0; k < 6; k++) out.push(old.opened(server, p, level))
    return lcSay('leads ' + out.join(',') + ' ' + JSON.stringify(site().leads))
  }
  if (what == 'cells') {
    var s0 = site(), Dir = Java.loadClass('net.minecraft.core.Direction').values(), Cap = Java.loadClass('net.minecraftforge.common.capabilities.ForgeCapabilities').ENERGY
    var at = new (Java.loadClass('net.minecraft.core.BlockPos'))(s0.x, s0.y + 1, s0.z - 2)
    ;['thermal:energy_cell', 'powah:energy_cell_starter', 'mekanism:basic_energy_cube', 'enderio:basic_capacitor_bank', 'immersiveengineering:capacitor_lv', 'ae2:energy_cell', 'createaddition:modular_accumulator', 'industrialforegoing:pitiful_black_hole_unit'].forEach(function (id) {
      try {
        level.getBlock(s0.x, s0.y + 1, s0.z - 2).set('minecraft:air')
        level.getBlock(s0.x, s0.y + 1, s0.z - 2).set(id)
        var be = level.getBlockEntity(at)
        if (be == null) return lcSay('cell ' + id + ' no block entity ' + level.getBlock(s0.x, s0.y + 1, s0.z - 2).id)
        var notes = []
        for (var d = -1; d < Dir.length; d++) {
          var c = be.getCapability(Cap, d < 0 ? null : Dir[d]).orElse(null)
          if (c == null) { notes.push('-'); continue }
          var put = 0
          for (var k = 0; k < 40; k++) put += Number(c.receiveEnergy(5000, false))
          notes.push(put + '/' + Number(c.extractEnergy(400, true)))
        }
        var mine = old.cell(level, s0)
        lcSay('cell ' + id + ' any,d,u,n,s,w,e=' + notes.join(' ') + ' found=' + (mine != null) + ' stored=' + (mine == null ? '' : mine.getEnergyStored()))
      } catch (error) { lcSay('cell ' + id + ' ' + error) }
    })
    return
  }
  if (what == 'power') {
    var s1 = site()
    level.getBlock(s1.x, s1.y + 1, s1.z - 2).set('minecraft:air')
    level.getBlock(s1.x, s1.y + 1, s1.z - 2).set('thermal:energy_cell')
    var be = level.getBlockEntity(new (Java.loadClass('net.minecraft.core.BlockPos'))(s1.x, s1.y + 1, s1.z - 2))
    var cell = be.getCapability(Java.loadClass('net.minecraftforge.common.capabilities.ForgeCapabilities').ENERGY, null).orElse(null)
    var put = 0
    for (var e = 0; cell != null && e < 400; e++) put += Number(cell.receiveEnergy(1000000, false))
    return lcSay('power cell=' + (cell != null) + ' put=' + put + ' stored=' + (cell == null ? '' : cell.getEnergyStored()))
  }
  if (what == 'visit') {
    var l = site().leads[Number(words[1])]
    var floor = old.room(level, l)
    lcSay('visit ' + words[1] + ' ' + JSON.stringify(l) + ' room=' + JSON.stringify(floor))
    return lcTp(server, floor.x + 0.5, floor.y, floor.z + 0.5)
  }
  if (what == 'face') {
    var f = site().leads[Number(words[1])]
    lcSay('face ' + JSON.stringify(f) + ' me=' + p.blockX + ' ' + p.blockY + ' ' + p.blockZ)
    if (f.px == null) return
    var spots = [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1], [1, 0], [0, 1]]
    for (var q = 0; q < spots.length; q++) {
      var a = level.getBlockState(new (Java.loadClass('net.minecraft.core.BlockPos'))(f.px + spots[q][0], f.py, f.pz + spots[q][1]))
      if (!a.blocksMotion()) return lcTp(server, f.px + spots[q][0] + 0.5, f.py, f.pz + spots[q][1] + 0.5, ' facing ' + (f.px + 0.5) + ' ' + (f.py + 1.5) + ' ' + (f.pz + 0.5))
    }
    return
  }
  if (what == 'help') {
    var h = site().leads[Number(words[1])]
    var who = level.getEntity(Java.loadClass('java.util.UUID').fromString(h.id))
    if (who == null) return lcSay('help ' + words[1] + ' nobody')
    var got = []
    got.push(old.talk(server, p, who))
    if (h.k == 'meal') ['minecraft:cooked_beef', 'minecraft:cooked_beef', 'minecraft:golden_carrot', 'minecraft:baked_potato', 'minecraft:cooked_porkchop'].forEach(function (food) {
      p.setMainHandItem(Item.of('4x ' + food))
      if (who.isAlive()) got.push(food + '=' + old.talk(server, p, who))
    })
    if (h.k == 'stairs') { level.getBlock(h.px, h.py + 2, h.pz).set('minecraft:lantern', {hanging: 'true'}); level.getBlock(h.px + 1, h.py, h.pz).set('minecraft:glowstone') }
    if (h.k == 'call') level.getBlock(h.px, h.py, h.pz + 1).set('minecraft:bell')
    if (h.k != 'meal') { server.scheduleInTicks(20, function () { lcSay('help later ' + h.k + ' ' + old.talk(server, p, who)) }) }
    p.setMainHandItem(Item.of('minecraft:compass'))
    return lcSay('help ' + h.k + ' ' + got.join(','))
  }
  if (what == 'platform') {
    var s2 = site()
    lcSay('platform ' + JSON.stringify(s2))
    return lcTp(server, s2.x + 0.5, s2.y + 1, s2.z - 1.5, ' facing ' + (s2.x + 0.5) + ' ' + (s2.y + 2) + ' ' + (s2.z + 2.5))
  }
  if (what == 'last') {
    var s3 = site()
    var end = old.bell(server, p, level, {x: s3.x, y: s3.y + 1, z: s3.z})
    var folk = p.level.getEntitiesOfClass(Java.loadClass('net.minecraft.world.entity.npc.Villager'), p.getBoundingBox().inflate(6)).size()
    return lcSay('last -> ' + end + ' villagers=' + folk + ' site=' + JSON.stringify(site()))
  }
  if (what == 'chests') {
    var types = [], tables = [], items = {}, late = {}, empty = 0, boxes = 0
    var Box = Java.loadClass('net.minecraft.world.level.block.entity.RandomizableContainerBlockEntity')
    lcEach(level, p, 5, function (be) {
      var tag = be.saveWithFullMetadata()
      types.push(String(tag.getString('id')))
      if (!(be instanceof Box) || !tag.contains('LootTable')) return
      tables.push(String(tag.getString('LootTable')))
      boxes++
      be.unpackLootTable(p)
      var got = 0
      for (var i = 0; i < be.getContainerSize(); i++) {
        var stack = be.getItem(i)
        if (stack.isEmpty()) continue
        got++
        var id = String(stack.id)
        items[id] = (items[id] || 0) + stack.count
        var need = Math.max(global.everlitLootLimits[id] || 1, global.everlitLootLimits[id.split(':')[0] + ':*'] || 1)
        if (need > 5) late[id] = need
      }
      if (!got) empty++
    })
    return lcSay('chests boxes=' + boxes + ' empty=' + empty + ' late=' + JSON.stringify(late) + ' types=' + lcHow(types) + ' tables=' + lcHow(tables) + ' items=' + JSON.stringify(items))
  }
  if (what == 'spawners') {
    var mobs = []
    lcEach(level, p, 5, function (be) {
      var tag = be.saveWithFullMetadata()
      if (String(tag.getString('id')) == 'minecraft:mob_spawner') mobs.push(String(tag.getCompound('SpawnData').getCompound('entity').getString('id')))
    })
    server.runCommandSilent('time set 18000')
    return lcSay('spawners=' + lcHow(mobs))
  }
  if (what == 'mobs') {
    var here = []
    var it = level.getAllEntities().iterator()
    while (it.hasNext()) { var e = it.next(); if (!e.isPlayer()) here.push(String(e.type)) }
    server.runCommandSilent('time set 6000')
    return lcSay('entities=' + lcHow(here))
  }
  if (what == 'view') {
    var n = Number(words[1])
    server.runCommandSilent('gamemode spectator @a')
    server.runCommandSilent('effect give @a minecraft:night_vision 1200 0 true')
    if (n < 2) return lcTp(server, LC.city.x * 16 - 90 + n * 180, 190, LC.city.z * 16 - 90, ' facing ' + LC.city.x * 16 + ' 80 ' + LC.city.z * 16)
    var row = LC.views[(n - 2) >> 1]
    if (!row) return
    lcSay('view ' + n + ' ' + JSON.stringify(row))
    if (n % 2 == 0) return lcTp(server, row.x - 30, row.y + 22, row.z - 34, ' facing ' + row.x + ' ' + (row.y + 10) + ' ' + row.z)
    return lcTp(server, row.x - 5, row.y + 2, row.z - 5, ' facing ' + (row.x + 3) + ' ' + (row.y + 2) + ' ' + (row.z + 3))
  }
  if (what == 'run') {
    // 每次往前走十二个区块，看新区块多久补齐。
    var a = Number(words[1]), x = LC.city.x * 16 + 200 + a * 192, z = LC.city.z * 16
    var from = Date.now()
    lcTp(server, x, 150, z)
    server.scheduleInTicks(1, function () { lcSay('run ' + a + ' first tick after ' + (Date.now() - from) + ' ms') })
    server.scheduleInTicks(200, function () { lcSay('run ' + a + ' 200 ticks took ' + (Date.now() - from) + ' ms chunks=' + level.getChunkSource().getLoadedChunksCount() + ' mspt=' + Math.round(server.getAverageTickTime())) })
    return
  }
  if (what == 'die') { server.runCommandSilent('gamemode survival @a'); return server.runCommandSilent('kill @p') }
  if (what == 'home') { server.runCommandSilent('gamemode creative @a'); return server.runCommandSilent('execute in minecraft:overworld as @p run tp @s ~ 120 ~') }
}

ServerEvents.tick(function (event) {
  var command = global.everlitTourCommand
  if (!command) return
  global.everlitTourCommand = ''
  try {
    lcDo(event.server, command.split(' ').slice(1))
  } catch (error) {
    lcSay('failed ' + command + ' ' + error + ' ' + (error.stack || ''))
  }
})
