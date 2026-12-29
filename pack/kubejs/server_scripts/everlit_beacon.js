// 灯塔。手写脚本，规格见 docs/DESIGN.md 第 6 节。九种实体结构共用这一份逻辑。
// 写法约定：只用 var 和具名函数（Rhino 对回调里的 const 会报 redeclaration）。
// 对外的函数都挂在 global.everlitBeacon 上，CI 自测脚本会直接调用它们。

var EVERLIT_BEACON_KEY = 'everlit_beacons'
var EVERLIT_FUEL_PERIOD_TICKS = 24000 // 一个一阶生活火种管 20 分钟；每高一阶翻一倍
var EVERLIT_FUEL_MAX_TIER = 4
var EVERLIT_BUFF_PERIOD_TICKS = 100 // 每 5 秒刷新一次增益

// 灯塔用的“现在”：灯塔自己的时钟，也就是服务器累计运行了多少刻。
// 它存在服务器的持久数据里，每次结算（5 秒）走一步，重启后接着走。
// 不能用 server.tickCount：那是本次开服以来的刻数，重启归零，而增益的到期时间是存档的，
// 两者混用会让重启前喂的火种在重启后多管很久。
// 也没有用世界时间：在这套脚本环境里取不到它（level.getGameTime 调不到），自己记一个更稳。
var EVERLIT_CLOCK_KEY = 'everlit_clock'
var EVERLIT_CLOCK = null

function everlitBeaconNow(server) {
  if (EVERLIT_CLOCK == null) {
    EVERLIT_CLOCK = Number(server.persistentData.getLong(EVERLIT_CLOCK_KEY))
  }
  return EVERLIT_CLOCK
}

function everlitBeaconAdvance(server) {
  EVERLIT_CLOCK = everlitBeaconNow(server) + EVERLIT_BUFF_PERIOD_TICKS
  server.persistentData.putLong(EVERLIT_CLOCK_KEY, EVERLIT_CLOCK)
}

// 一个火种最长能管多久（最高阶）。
function everlitBeaconMaxFuelTicks() {
  return EVERLIT_FUEL_PERIOD_TICKS * Math.pow(2, EVERLIT_FUEL_MAX_TIER - 1)
}

// 点灯要不要消耗灯芯。默认不消耗：灯芯是工具，可以拿去点别的塔。
// 这个开关是留给以后的困难版的：在 kubejs/config/everlit.json 里把 beaconConsumesWick 写成 true 就打开。
// 打开以后，每座塔第一次点亮时扣一根手里的灯芯（创造模式不扣）；已经亮着的塔再点、升级，都不扣。
// 文件不存在、读不了、或者没有这一项，都按不消耗处理。
var EVERLIT_BEACON_CONSUMES_WICK = false
function everlitBeaconReadConfig() {
  var on = false
  try {
    var data = JsonIO.read('kubejs/config/everlit.json')
    if (data != null) {
      on = String(data.get('beaconConsumesWick')) == 'true'
    }
  } catch (error) {
    console.warn('[everlit] 读不了 kubejs/config/everlit.json，点灯按不消耗灯芯处理：' + error)
    on = false
  }
  EVERLIT_BEACON_CONSUMES_WICK = on
  return on
}
everlitBeaconReadConfig()

function everlitBeaconConsumesWick() {
  return EVERLIT_BEACON_CONSUMES_WICK
}

// 只给自测用：临时改开关，不写文件。
function everlitBeaconSetConsumesWick(on) {
  EVERLIT_BEACON_CONSUMES_WICK = on == true
}

// 等级 -> 规格。half 是占地边长的一半（3×3 为 1，5×5 为 2）。
// casing、lens、brazier、coil 都是方块标签：标签里放“这一级认可的方块”，高档的部件可以用在低级的塔上。
// coil 是线圈层：二级起，灯室正下方那一层塔身要换成线圈；一级没有。
// 这里列出全部九级的规格。七级（终章）的“火盆”是长明灯。某一级的灯芯和部件还没做出来时，那一级自然点不了。
var EVERLIT_BEACON_LEVELS = {
  1: { height: 5, half: 1, radius: 24, casing: 'everlit:beacon_casing', lens: 'everlit:beacon_lens', brazier: 'everlit:beacon_brazier_l1', coil: null, wick: 'everlit:wick_l1' },
  2: { height: 6, half: 1, radius: 32, casing: 'everlit:beacon_casing', lens: 'everlit:beacon_lens_l2', brazier: 'everlit:beacon_brazier_l2', coil: 'everlit:beacon_coil_l2', wick: 'everlit:wick_l2' },
  3: { height: 7, half: 1, radius: 40, casing: 'everlit:beacon_casing', lens: 'everlit:beacon_lens_l3', brazier: 'everlit:beacon_brazier_l3', coil: 'everlit:beacon_coil_l3', wick: 'everlit:wick_l3' },
  4: { height: 8, half: 2, radius: 48, casing: 'everlit:beacon_casing_l4', lens: 'everlit:beacon_lens_l4', brazier: 'everlit:beacon_brazier_l4', coil: 'everlit:beacon_coil_l4', wick: 'everlit:wick_l4' },
  5: { height: 9, half: 2, radius: 56, casing: 'everlit:beacon_casing_l4', lens: 'everlit:beacon_lens_l5', brazier: 'everlit:beacon_brazier_l5', coil: 'everlit:beacon_coil_l5', wick: 'everlit:wick_l5' },
  6: { height: 10, half: 2, radius: 64, casing: 'everlit:beacon_casing_l4', lens: 'everlit:beacon_lens_l6', brazier: 'everlit:beacon_brazier_l6', coil: 'everlit:beacon_coil_l6', wick: 'everlit:wick_l6' },
  7: { height: 11, half: 2, radius: 80, casing: 'everlit:beacon_casing_l4', lens: 'everlit:beacon_lens_l7', brazier: 'everlit:beacon_brazier_l7', coil: 'everlit:beacon_coil_l7', wick: 'everlit:wick_l7' },
  8: { height: 12, half: 2, radius: 96, casing: 'everlit:beacon_casing_l4', lens: 'everlit:beacon_lens_l7', brazier: 'everlit:beacon_brazier_l7', coil: 'everlit:beacon_coil_l7', wick: null },
  9: { height: 13, half: 2, radius: 112, casing: 'everlit:beacon_casing_l4', lens: 'everlit:beacon_lens_l7', brazier: 'everlit:beacon_brazier_l7', coil: 'everlit:beacon_coil_l7', wick: null }
}

// 塔里该空着的格子：洞穴里的空气是 cave_air，世界边缘是 void_air，都算空气
function everlitBeaconIsAir(id) {
  return id == 'minecraft:air' || id == 'minecraft:cave_air' || id == 'minecraft:void_air'
}

var EVERLIT_DIRECTIONS = [[0, -1], [0, 1], [-1, 0], [1, 0]]

// 登记表存在服务器的持久数据里，内存里留一份缓存。刷怪检查调用很频繁，不能每次都解析。
// 脚本重载时这个变量会重新变成 null，下一次读取会从持久数据重新加载。
var EVERLIT_BEACON_CACHE = null

// 每座塔是一小段互不嵌套的 JSON，断开的地方只会丢正好跨在上面的那一座。
function everlitBeaconSalvage(shards) {
  var list = []
  shards.forEach(function (text) {
    var rows = text.match(/\{"dim":[^{}]*\}/g) || []
    rows.forEach(function (raw) {
      try {
        var row = JSON.parse(raw)
        if (typeof row.dim == 'string' && row.x % 1 == 0 && row.y % 1 == 0 && row.z % 1 == 0 && row.level >= 0 && everlitBeaconFind(list, row.dim, row.x, row.y, row.z) < 0) list.push(row)
      } catch (error) {
        // 半截的不要
      }
    })
  })
  return list
}

function everlitBeaconLoad(server) {
  if (EVERLIT_BEACON_CACHE != null) {
    return EVERLIT_BEACON_CACHE
  }
  var list = []
  try {
    var raw = global.everlitStore.read(server, EVERLIT_BEACON_KEY)
    if (raw) list = JSON.parse(raw)
  } catch (error) {
    // 残片整份留着，读得出来的塔先接着用，缺的那几座要重新点。
    var kept = global.everlitStore.aside(server, EVERLIT_BEACON_KEY)
    list = everlitBeaconSalvage(global.everlitStore.shards(server, kept))
    console.error('[everlit] 灯塔登记读不全，救回 ' + list.length + ' 座，其余要重新点灯。残片留在 ' + kept + '：' + error)
    if (list.length) global.everlitStore.write(server, EVERLIT_BEACON_KEY, JSON.stringify(list))
  }
  // 到期时间不可能比“现在加上一个火种最长能管的时间”更晚。更晚的是旧口径（按开服刻数）留下的值，截回来。
  var limit = everlitBeaconNow(server) + everlitBeaconMaxFuelTicks()
  for (var i = 0; i < list.length; i++) {
    if (list[i].harvestUntil > limit) {
      list[i].harvestUntil = limit
    }
    if (list[i].builderUntil > limit) {
      list[i].builderUntil = limit
    }
  }
  EVERLIT_BEACON_CACHE = list
  return list
}

// 只在多塔时按维度和 128 格网格索引。保存、重新加载后按需重建，不把索引写入存档。
// 每座塔按最大增益半径放入可能覆盖的格子，查询时仍按当刻的燃料、等级和圆形边界判定。
var EVERLIT_COVER_INDEX = null
var EVERLIT_COVER_CELL = 128
var EVERLIT_COVER_THRESHOLD = 8
var EVERLIT_COVER_MAX = 0
for (var everlitTier in EVERLIT_BEACON_LEVELS) {
  EVERLIT_COVER_MAX = Math.max(EVERLIT_COVER_MAX, EVERLIT_BEACON_LEVELS[everlitTier].radius * 1.5)
}

function everlitBeaconCandidates(list, dim, x, z) {
  if (list.length < EVERLIT_COVER_THRESHOLD) return list
  if (EVERLIT_COVER_INDEX == null || EVERLIT_COVER_INDEX.source !== list || EVERLIT_COVER_INDEX.count != list.length) {
    var cells = {}
    for (var i = 0; i < list.length; i++) {
      var b = list[i]
      var maximum = b.level > 9 ? 192 : EVERLIT_COVER_MAX
      var left = Math.floor((b.x + 0.5 - maximum) / EVERLIT_COVER_CELL)
      var right = Math.floor((b.x + 0.5 + maximum) / EVERLIT_COVER_CELL)
      var front = Math.floor((b.z + 0.5 - maximum) / EVERLIT_COVER_CELL)
      var back = Math.floor((b.z + 0.5 + maximum) / EVERLIT_COVER_CELL)
      for (var cx = left; cx <= right; cx++) {
        for (var cz = front; cz <= back; cz++) {
          var key = b.dim + '/' + cx + '/' + cz
          if (!cells[key]) cells[key] = []
          cells[key].push(b)
        }
      }
    }
    EVERLIT_COVER_INDEX = { source: list, count: list.length, cells: cells }
  }
  return EVERLIT_COVER_INDEX.cells[dim + '/' + Math.floor(x / EVERLIT_COVER_CELL) + '/' + Math.floor(z / EVERLIT_COVER_CELL)]
}

function everlitBeaconSave(server, list) {
  EVERLIT_COVER_INDEX = null
  EVERLIT_BEACON_CACHE = list
  global.everlitStore.write(server, EVERLIT_BEACON_KEY, JSON.stringify(list))
}

function everlitBeaconFind(list, dim, x, y, z) {
  for (var i = 0; i < list.length; i++) {
    var b = list[i]
    if (b.dim == dim && b.x == x && b.y == y && b.z == z) {
      return i
    }
  }
  return -1
}

function everlitBeaconRegister(server, dim, x, y, z) {
  var list = everlitBeaconLoad(server)
  if (everlitBeaconFind(list, dim, x, y, z) < 0) {
    list.push({ dim: dim, x: x, y: y, z: z, level: 0, lit: false, harvestUntil: 0, builderUntil: 0 })
    everlitBeaconSave(server, list)
  }
  return list
}

function everlitBeaconUnregister(server, dim, x, y, z) {
  var list = everlitBeaconLoad(server)
  var index = everlitBeaconFind(list, dim, x, y, z)
  if (index >= 0) {
    list.splice(index, 1)
    everlitBeaconSave(server, list)
  }
}

// 以 (cx, cz) 为塔心检查结构，返回不符之处的说明列表。空列表表示结构正确。
function everlitBeaconMismatches(level, coreX, coreY, coreZ, cx, cz, spec, limit) {
  var problems = []
  var half = spec.half
  var top = spec.height - 1
  for (var dy = 0; dy <= top; dy++) {
    for (var dx = -half; dx <= half; dx++) {
      for (var dz = -half; dz <= half; dz++) {
        var x = cx + dx
        var y = coreY + dy
        var z = cz + dz
        var block = level.getBlock(x, y, z)
        var onRing = Math.abs(dx) == half || Math.abs(dz) == half
        var isCenter = dx == 0 && dz == 0
        var want = ''
        var ok = true
        if (dy == 0) {
          if (x == coreX && z == coreZ) {
            want = '核心座'
            ok = String(block.id) == 'everlit:beacon_core'
          } else {
            want = '外壳'
            ok = block.hasTag(spec.casing)
          }
        } else if (dy == top) {
          want = '外壳'
          ok = block.hasTag(spec.casing)
        } else if (dy == top - 1) {
          if (isCenter) {
            want = '火盆'
            ok = block.hasTag(spec.brazier)
          } else if (onRing) {
            want = '透镜'
            ok = block.hasTag(spec.lens)
          } else {
            want = '空气'
            ok = everlitBeaconIsAir(String(block.id))
          }
        } else {
          if (onRing && spec.coil != null && dy == top - 2) {
            want = '线圈'
            ok = block.hasTag(spec.coil)
          } else if (onRing) {
            want = '外壳'
            ok = block.hasTag(spec.casing)
          } else {
            want = '空气'
            ok = everlitBeaconIsAir(String(block.id))
          }
        }
        if (!ok) {
          // 相同错数时保留原来的方向，后面的方向已经不可能更好。
          if (limit != null && problems.length + 1 >= limit) return null
          problems.push('第 ' + (dy + 1) + ' 层 (' + x + ', ' + y + ', ' + z + ') 应该是' + want)
          // 给玩家看的消息走语言文件；problems 里的中文字符串留给自测和日志。
          if (problems.length == 1) problems.first = { layer: dy + 1, x: x, y: y, z: z, part: EVERLIT_BEACON_PART_KEYS[want] }
        }
      }
    }
  }
  return problems
}

var EVERLIT_BEACON_PART_KEYS = { '核心座': 'core', '外壳': 'casing', '火盆': 'brazier', '透镜': 'lens', '空气': 'air', '线圈': 'coil' }

// 结构不对时给玩家看的消息（按客户端语言显示）。
function everlitBeaconWrongText(problems, beaconLevel) {
  var f = problems.first
  if (f == null) return Text.translate('everlit.beacon.nospec', String(beaconLevel))
  var where = Text.translate('everlit.beacon.mismatch', String(f.layer), String(f.x), String(f.y), String(f.z), Text.translate('everlit.beacon.part.' + f.part))
  return Text.translate('everlit.beacon.wrong', where, String(problems.length))
}

// 核心座在底座一条边的正中，塔心在它四个方向之一。四个方向都试，取不符最少的。
function everlitBeaconCheck(level, x, y, z, beaconLevel) {
  var spec = EVERLIT_BEACON_LEVELS[beaconLevel]
  if (!spec) {
    return { ok: false, problems: ['没有 ' + beaconLevel + ' 级灯塔的规格'] }
  }
  var best = null
  for (var i = 0; i < EVERLIT_DIRECTIONS.length; i++) {
    var dir = EVERLIT_DIRECTIONS[i]
    var problems = everlitBeaconMismatches(level, x, y, z, x + dir[0] * spec.half, z + dir[1] * spec.half, spec, best == null ? null : best.length)
    if (problems == null) continue
    if (best == null || problems.length < best.length) {
      best = problems
    }
    if (problems.length == 0) {
      break
    }
  }
  return { ok: best.length == 0, problems: best }
}

function everlitBeaconLevelForWick(itemId) {
  for (var key in EVERLIT_BEACON_LEVELS) {
    if (EVERLIT_BEACON_LEVELS[key].wick == itemId) {
      return parseInt(key)
    }
  }
  return 0
}

// 点亮。player 可以为 null（自测时没有玩家）。返回 { ok, message }。
function everlitBeaconLight(server, level, x, y, z, beaconLevel, player) {
  var result = everlitBeaconCheck(level, x, y, z, beaconLevel)
  if (!result.ok) {
    return { ok: false, message: '结构不对：' + result.problems[0] + '（共 ' + result.problems.length + ' 处）', text: everlitBeaconWrongText(result.problems, beaconLevel) }
  }
  var dim = String(level.dimension)
  var list = everlitBeaconRegister(server, dim, x, y, z)
  var index = everlitBeaconFind(list, dim, x, y, z)
  // fresh：这座塔此前没亮过。只有这种情况才可能消耗灯芯（见上面的开关）。
  if (list[index].level > 7 && list[index].level > beaconLevel) {
    return { ok: false, text: Text.translate('everlit.grid.downgrade') }
  }
  var fresh = !list[index].lit
  // 第一次点亮，或者升到了新的等级，只给范围内的本队成员补发进度
  var first = fresh || list[index].level != beaconLevel
  list[index].lit = true
  list[index].level = beaconLevel
  everlitBeaconSave(server, list)
  // 排行要在发凭据之前记：它靠凭据分辨更新以前就点过的塔。已经亮着的塔再点一次不算。
  if (first && player != null && global.everlitRace) global.everlitRace.lit(player, beaconLevel)
  if (player != null) {
    everlitBeaconGrant(server, player, beaconLevel)
  }
  if (first && player != null) {
    var party = global.everlitParty(player)
    var radius = EVERLIT_BEACON_LEVELS[beaconLevel].radius
    var players = server.players
    for (var i = 0; i < players.size(); i++) {
      var p = players.get(i)
      if (party && !p.isSpectator() && party.has(global.everlitAccountId(p)) &&
          String(p.level.dimension) == dim && everlitBeaconWithin(p.x, p.z, x, z, radius)) {
        everlitBeaconGrant(server, p, beaconLevel)
      }
    }
  }
  return { ok: true, fresh: fresh, message: beaconLevel + ' 级灯塔已点亮', text: Text.translate('everlit.beacon.lit', String(beaconLevel)) }
}

// 授予“点亮 n 级灯塔”的进度。找不到进度时返回 false。
function everlitBeaconGrant(server, player, beaconLevel) {
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var advancement = server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'beacon/lit_l' + beaconLevel))
  if (advancement == null) {
    console.warn('[everlit] 找不到进度 everlit:beacon/lit_l' + beaconLevel)
    return false
  }
  player.getAdvancements().award(advancement, 'lit')
  return true
}

function everlitBeaconWithin(px, pz, x, z, radius) {
  var dx = px - (x + 0.5)
  var dz = pz - (z + 0.5)
  return dx * dx + dz * dz <= radius * radius
}

function everlitBeaconRadius(beacon, now) {
  var base = EVERLIT_BEACON_LEVELS[beacon.level > 9 ? 9 : beacon.level].radius
  if (beacon.level > 9 && (beacon.builderUntil > now || beacon.harvestUntil > now)) {
    var extra = beacon.level - 9
    base += 16 * extra / (extra + 1)
  }
  return beacon.builderUntil > now ? base * 1.5 : base
}

// 从核心座正下方的容器里取 1 个带指定标签的物品。返回取到的火种的阶数（1 到 4），没取到返回 0。
// 阶数看标签：带 <tag>_t2 的算二阶，以此类推；都不带的算一阶。
function everlitBeaconTakeFuel(level, beacon, tag) {
  return everlitBeaconReadFuel(level.getBlock(beacon.x, beacon.y - 1, beacon.z).inventory, tag, null)
}

// 双路同时缺料时顺便记录有没有窑炉火种。空箱、杂物箱只遍历一次。
// 取过物品后容器可能移动堆叠，因此仍从头检查第二路。
function everlitBeaconReadFuel(inventory, tag, other, need) {
  if (inventory == null) {
    return 0
  }
  var slots = inventory.getSlots()
  for (var slot = 0; slot < slots; slot++) {
    var stack = inventory.getStackInSlot(slot)
    if (stack.isEmpty()) continue
    if (other != null && !other.checkBuilder && stack.hasTag('everlit:fuel_builder')) other.checkBuilder = true
    if (stack.hasTag(tag)) {
      // 模组容器可以展示物品却禁止提取。仅按实际取到的物品结算。
      if (other != null) other.checkBuilder = true // 即使提取失败也重新读取第二路
      var request = 1
      if (need > 0) {
        var value = EVERLIT_FUEL_PERIOD_TICKS / EVERLIT_BUFF_PERIOD_TICKS
        for (var rank = EVERLIT_FUEL_MAX_TIER; rank >= 2; rank--) {
          if (stack.hasTag(tag + '_t' + rank)) {
            value *= Math.pow(2, rank - 1)
            break
          }
        }
        request = Math.min(stack.getCount(), Math.ceil(need / value))
      }
      var taken = inventory.extractItem(slot, request, false)
      if (taken == null || taken.isEmpty() || taken.getCount() < 1 || taken.getCount() > request || !taken.hasTag(tag)) {
        continue
      }
      var tier = 1
      for (var t = EVERLIT_FUEL_MAX_TIER; t >= 2; t--) {
        if (taken.hasTag(tag + '_t' + t)) {
          tier = t
          break
        }
      }
      if (need > 0) return taken.getCount() * Math.pow(2, tier - 1)
      return tier
    }
  }
  return 0
}

// 九级以上按五秒为一份结算。余额用九级的五秒为单位，不足一次的余量随塔保存。
// 单次最多结算一个本地堆叠和已有油路余额，不按等级循环。
// 新周目的一路消耗翻倍。普通世界不改变油量或结算周期。
// 专家档两路都翻倍，和新周目的翻倍相乘。
function everlitCycleRate(server, lane) {
  var expert = global.everlitExpert && global.everlitExpert.on(server) ? 2 : 1
  if (!global.everlitCycle) return expert
  var rule = server.persistentData.getInt('everlit_cycle_rule')
  return ((rule == 1 && lane == 'harvest') || (rule == 2 && lane == 'builder') ? 2 : 1) * expert
}

// 只作显示。一份油等于一个一阶生活火种，以九级及以下的单座接收塔为准。
function everlitFuelMinutes(server, lane) {
  return EVERLIT_FUEL_PERIOD_TICKS / 1200 / everlitCycleRate(server, lane)
}

// 旅人档的灯塔不烧火种。只看世界选择，不改倍率函数：十级以上的算式要除以倍率，不能让它变成 0。
function everlitFuelFree(server) {
  return !!(global.everlitTier && global.everlitTier.traveler(server))
}

function everlitHighCredit(server, b, lane, now, units) {
  var rate = Math.pow(2, b.level - 9) * everlitCycleRate(server, lane)
  var key = lane + 'Credit'
  var total = (b[key] || 0) + units
  var periods = Math.floor(total / rate)
  b[key] = total % rate
  b[lane + 'Until'] = now + periods * EVERLIT_BUFF_PERIOD_TICKS
}

function everlitHighNeed(server, b, lane) {
  return Math.pow(2, b.level - 9) * everlitCycleRate(server, lane) - (b[lane + 'Credit'] || 0)
}

function everlitHighUpgrade(event) {
  var p = event.player
  var list = everlitBeaconLoad(event.server)
  var block = event.block
  var i = everlitBeaconFind(list, String(event.level.dimension), block.x, block.y, block.z)
  var b = list[i]
  if (!b || !b.lit || b.level < 9 || !p.stages.has('everlit_lit_final') ||
      event.item.nbt != null || event.item.isEmpty() || !p.getOffhandItem().isEmpty()) {
    p.tell(Text.translate('everlit.grid.more_rules'))
    return
  }
  var owns = b.grid == global.everlitAccountId(p)
  if (b.grid && b.grid.indexOf('party_') == 0) {
    var party = global.everlitParty(p)
    owns = party && party.owner && b.grid == 'party_' + party.id
  }
  if (!owns) {
    p.tell(Text.translate('everlit.grid.more_owner'))
    return
  }
  var result = everlitBeaconCheck(event.level, block.x, block.y, block.z, 9)
  if (!result.ok) {
    p.tell(everlitBeaconWrongText(result.problems, 9))
    return
  }
  var now = everlitBeaconNow(event.server)
  var rate = Math.pow(2, b.level - 9)
  if (!p.isCreative()) event.item.shrink(1)
  b.level++
  // 折回原油量再按新倍率分配，不能带着低阶剩余时间换高阶范围。
  var lanes = ['harvest', 'builder']
  for (var n = 0; n < lanes.length; n++) {
    var lane = lanes[n]
    var left = b[lane + 'Until'] - now
    if (left > 0) everlitHighCredit(event.server, b, lane, now, Math.floor(left / EVERLIT_BUFF_PERIOD_TICKS) * rate * everlitCycleRate(event.server, lane))
  }
  everlitBeaconSave(event.server, list)
  p.tell(Text.translate('everlit.grid.more', String(b.level), String(b.level - 9)))
}

// 给一座灯塔结算一次燃料：哪种增益已经到期，就试着取一个对应的火种。now 是 everlitBeaconNow 的值。
// 取到任意一种返回 true。箱子空着的时候每 5 秒会再来看一次，所以后放进去的火种不用等。
function everlitBeaconFuelOnce(server, beacon, now) {
  var level = server.getLevel(beacon.dim)
  if (level == null || !level.isLoaded(new BlockPos(beacon.x, beacon.y, beacon.z))) {
    return false
  }
  if (beacon.harvestUntil > now && beacon.builderUntil > now) return false
  if (everlitFuelFree(server)) {
    // 不碰燃料箱和油路。两路一起续满，到期再续。
    beacon.harvestUntil = now + EVERLIT_FUEL_PERIOD_TICKS
    beacon.builderUntil = now + EVERLIT_FUEL_PERIOD_TICKS
    return true
  }
  var inventory = level.getBlock(beacon.x, beacon.y - 1, beacon.z).inventory
  var taken = false
  var other = beacon.builderUntil <= now && beacon.harvestUntil <= now ? { checkBuilder: false } : null
  if (beacon.harvestUntil <= now) {
    var harvestTier = everlitBeaconReadFuel(inventory, 'everlit:fuel_harvest', other,
      beacon.level > 9 ? everlitHighNeed(server, beacon, 'harvest') : 0)
    if (harvestTier > 0) {
      if (beacon.level > 9) everlitHighCredit(server, beacon, 'harvest', now, harvestTier * EVERLIT_FUEL_PERIOD_TICKS / EVERLIT_BUFF_PERIOD_TICKS)
      else beacon.harvestUntil = now + EVERLIT_FUEL_PERIOD_TICKS * Math.pow(2, harvestTier - 1) / everlitCycleRate(server, 'harvest')
      taken = true
    }
  }
  if (beacon.builderUntil <= now && (other == null || other.checkBuilder)) {
    var builderTier = everlitBeaconReadFuel(inventory, 'everlit:fuel_builder', null,
      beacon.level > 9 ? everlitHighNeed(server, beacon, 'builder') : 0)
    if (builderTier > 0) {
      if (beacon.level > 9) everlitHighCredit(server, beacon, 'builder', now, builderTier * EVERLIT_FUEL_PERIOD_TICKS / EVERLIT_BUFF_PERIOD_TICKS)
      else beacon.builderUntil = now + EVERLIT_FUEL_PERIOD_TICKS * Math.pow(2, builderTier - 1) / everlitCycleRate(server, 'builder')
      taken = true
    }
  }
  return everlitGridDraw(server, beacon, now) || taken
}

// 每名玩家一份双路储备，存于服务器而非区块。只在已加载的接收塔结算，每次最多补一段。
function everlitGridRetired(id) {
  if (!id || id.indexOf('party_') != 0) return false
  var api = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI')
  var uuid = Java.loadClass('java.util.UUID')
  return !api.api().getManager().getTeamByID(uuid.fromString(id.slice(6))).isPresent()
}

function everlitGridDraw(server, beacon, now) {
  if (!beacon.grid || !beacon.lit || everlitGridRetired(beacon.grid)) return false
  var changed = false
  var data = server.persistentData
  var lanes = ['harvest', 'builder']
  for (var i = 0; i < lanes.length; i++) {
    var until = lanes[i] + 'Until'
    if (beacon[until] > now) continue
    var key = 'everlit_oil_' + beacon.grid + '_' + lanes[i]
    var balance = data.getInt(key)
    if (balance <= 0) continue
    if (beacon.level > 9) {
      var units = EVERLIT_FUEL_PERIOD_TICKS / EVERLIT_BUFF_PERIOD_TICKS
      var draws = Math.min(balance, Math.ceil(everlitHighNeed(server, beacon, lanes[i]) / units))
      data.putInt(key, balance - draws)
      everlitHighCredit(server, beacon, lanes[i], now, draws * units)
    } else {
      data.putInt(key, balance - 1)
      beacon[until] = now + EVERLIT_FUEL_PERIOD_TICKS / everlitCycleRate(server, lanes[i])
    }
    changed = true
  }
  return changed
}

// KubeJS 6 把实体标识暴露为 uuid 属性。拒绝无效标识，防止不同玩家共用空键。
global.everlitAccountId = function (player) {
  var id = String(player.uuid)
  var valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!valid.test(id)) id = String(player.getGameProfile().getId())
  if (!valid.test(id)) throw Error('Invalid Everlit player UUID')
  return id.toLowerCase()
}

function everlitGridUse(event) {
  var p = event.player
  var off = p.getOffhandItem()
  var server = event.server
  var block = event.block
  var list = everlitBeaconLoad(server)
  var index = everlitBeaconFind(list, String(event.level.dimension), block.x, block.y, block.z)
  function msg(key) { p.tell(Text.translate('everlit.grid.' + key)) }
  if (index < 0 || !list[index].lit || !p.stages.has('everlit_lit_final')) return msg('locked')
  var b = list[index]
  var shared = String(event.item.id) == 'minecraft:chain'
  var party = shared ? global.everlitParty(p) : null
  if (shared && !party) return msg('solo')
  var owner = shared ? 'party_' + party.id : global.everlitAccountId(p)
  var data = server.persistentData
  var prefix = 'everlit_oil_' + owner + '_'
  if (off.isEmpty()) {
    if (shared && !party.owner) return msg('leader')
    // 旧队已解散才允许清除失效连接，不把旧余额转给新队。
    if (everlitGridRetired(b.grid)) b.grid = ''
    if (b.grid && b.grid != owner) return msg('other')
    b.grid = b.grid ? '' : owner
    everlitBeaconSave(server, list)
    if (b.grid && shared) global.everlitCrewStamp(server, p, 'link')
    msg(b.grid ? (shared ? 'shared' : 'on') : 'off')
  } else {
    if (b.level < 8) return msg('source')
    if (shared && b.grid != owner) return msg('link')
    var match = /^everlit:kindling_(harvest|builder)_t([1-4])$/.exec(String(off.id))
    if (!match || off.nbt != null) return msg('type')
    var amount = Math.pow(2, Number(match[2]) - 1)
    var key = prefix + match[1]
    if (data.getInt(key) + amount > 128) return msg('full')
    off.shrink(1)
    data.putInt(key, data.getInt(key) + amount)
    if (shared && !party.owner) global.everlitCrewStamp(server, p, 'supply')
    msg(shared ? 'contribute' : 'deposit')
  }
  if (everlitFuelFree(server)) p.tell(Text.translate('everlit.grid.free'))
  p.tell(Text.translate('everlit.grid.balance', String(data.getInt(prefix + 'harvest')), String(data.getInt(prefix + 'builder')),
    String(everlitFuelMinutes(server, 'harvest')), String(everlitFuelMinutes(server, 'builder'))))
}

// ---- #37：核心座不在了就注销 ----
// 登记只在玩家亲手挖掉核心座时才会被删。爆炸、活塞、指令、别的模组的机器把它弄没时不会触发那个事件，
// 所以这里定期核对：登记的位置上如果已经不是核心座，就删掉登记。区块没加载时不判断，免得误删。
// 返回删掉了几条。
function everlitBeaconSweep(server) {
  var list = everlitBeaconLoad(server)
  var removed = 0
  for (var i = list.length - 1; i >= 0; i--) {
    var beacon = list[i]
    var level = server.getLevel(beacon.dim)
    if (level == null || !level.isLoaded(new BlockPos(beacon.x, beacon.y, beacon.z))) {
      continue
    }
    if (String(level.getBlock(beacon.x, beacon.y, beacon.z).id) != 'everlit:beacon_core') {
      list.splice(i, 1)
      removed++
    }
  }
  if (removed > 0) {
    everlitBeaconSave(server, list)
  }
  return removed
}

function everlitBeaconTick(server) {
  if (server.tickCount % EVERLIT_BUFF_PERIOD_TICKS != 0) {
    return
  }
  everlitBeaconAdvance(server)
  everlitBeaconSweep(server)
  var now = everlitBeaconNow(server)
  var list = everlitBeaconLoad(server)
  if (list.length == 0) {
    return
  }
  var changed = false
  var players = server.players
  for (var i = 0; i < list.length; i++) {
    var beacon = list[i]
    if (!beacon.lit) {
      continue
    }
    if (beacon.harvestUntil <= now || beacon.builderUntil <= now) {
      if (everlitBeaconFuelOnce(server, beacon, now)) {
        changed = true
      }
    }
    if (beacon.harvestUntil <= now && beacon.builderUntil <= now) {
      continue
    }
    for (var j = 0; j < players.size(); j++) {
      everlitBeaconBuffPlayer(beacon, players.get(j), now)
    }
    try {
      everlitBeaconGrowCrops(server, beacon, now, null)
    } catch (error) {
      console.warn('[everlit] 作物催熟出错，这一次跳过：' + error)
    }
  }
  if (changed) {
    everlitBeaconSave(server, list)
  }
}

// 作物催熟（灶台火种的第二个增益）。
// 不扫描世界：每次结算在灯塔范围内随机取若干个位置，在那一格上下找作物，找到就替它“撒一次骨粉”。
// 取多少个位置按面积算：平均下来，范围内每一格大约每 12 分钟被取到一次；原版作物撒一次骨粉长 2 到 5 级。
// 上下找的范围是核心座往下 6 格到往上 12 格，所以盖了顶的温室、室内和多层的农田也算。
// 什么算作物：能撒骨粉，并且是照原版作物写的方块（CropBlock）或者带 minecraft:crops 标签。生长用的是方块自己的骨粉逻辑，
// 所以模组作物上别的属性（比如番茄藤有没有绑绳）不会被冲掉。树苗、草、花不带这个标签，不管。
// 包里这版 Rhino 的 Math 没有 PI、E 这些常数，读出来是 undefined，算式会变成 NaN，循环一次都不跑。
var EVERLIT_CIRCLE = 3.141592653589793
var EVERLIT_CROP_COLUMN_PERIOD = 144 // 每一格平均隔多少次结算被取到一次（一次结算 5 秒）
var EVERLIT_CROP_SCAN_DOWN = 6
var EVERLIT_CROP_SCAN_UP = 12

// 一列要读 19 个方块，空气无需查类，其他位置复用当前脚本环境的类引用。
var EVERLIT_BONEMEAL_CLASS = null
var EVERLIT_CROP_CLASS = null

function everlitBeaconGrowBlock(level, x, y, z) {
  var pos = new BlockPos(x, y, z)
  var state = level.getBlockState(pos)
  if (state.isAir()) {
    return false
  }
  if (EVERLIT_BONEMEAL_CLASS == null) {
    EVERLIT_BONEMEAL_CLASS = Java.loadClass('net.minecraft.world.level.block.BonemealableBlock')
  }
  var block = state.getBlock()
  if (!(block instanceof EVERLIT_BONEMEAL_CLASS)) {
    return false
  }
  if (EVERLIT_CROP_CLASS == null) {
    EVERLIT_CROP_CLASS = Java.loadClass('net.minecraft.world.level.block.CropBlock')
  }
  if (!(block instanceof EVERLIT_CROP_CLASS) && !level.getBlock(x, y, z).hasTag('minecraft:crops')) {
    return false
  }
  if (!block.isValidBonemealTarget(level, pos, state, false)) {
    return false
  }
  block.performBonemeal(level, level.random, pos, state)
  return true
}

// 在 (x, z) 这一格上，从 centerY 往下 6 格到往上 12 格，每找到一株作物就催一次。返回催了几株。区块没生成好返回 0。
// 不用 hasChunk：它只看有没有票，视距边上刚要到的区块也算“在”，一读方块主线程就停下来等。
function everlitBeaconGrowAt(level, x, z, centerY) {
  if (level.getChunkSource().getChunkNow(x >> 4, z >> 4) == null) {
    return 0
  }
  var grown = 0
  for (var y = centerY + EVERLIT_CROP_SCAN_UP; y >= centerY - EVERLIT_CROP_SCAN_DOWN; y--) {
    if (everlitBeaconGrowBlock(level, x, y, z)) {
      grown++
    }
  }
  return grown
}

// 一次结算要取多少个位置。九级以上扩大取样范围，不增加单塔每五秒扫描列数。
function everlitBeaconCropColumns(beacon, now) {
  var budget = beacon.level > 9 ? (beacon.builderUntil > now ? 168 : 112) : everlitBeaconRadius(beacon, now)
  return Math.ceil(EVERLIT_CIRCLE * budget * budget / EVERLIT_CROP_COLUMN_PERIOD)
}

// 给一座灯塔结算一次催熟。samples 不给时按面积算。返回这一次催了几株次。
function everlitBeaconGrowCrops(server, beacon, now, samples) {
  if (beacon.harvestUntil <= now) {
    return 0
  }
  var level = server.getLevel(beacon.dim)
  if (level == null) {
    return 0
  }
  var radius = everlitBeaconRadius(beacon, now)
  var count = samples != null ? samples : everlitBeaconCropColumns(beacon, now)
  var grown = 0
  for (var i = 0; i < count; i++) {
    var dx = Math.floor((Math.random() * 2 - 1) * radius)
    var dz = Math.floor((Math.random() * 2 - 1) * radius)
    if (dx * dx + dz * dz > radius * radius) {
      continue
    }
    grown += everlitBeaconGrowAt(level, beacon.x + dx, beacon.z + dz, beacon.y)
  }
  return grown
}

// 给一名玩家结算一座灯塔的增益。玩家不在范围内或灯塔没有燃料时返回 false。
function everlitBeaconBuffPlayer(beacon, p, now) {
  var harvest = beacon.harvestUntil > now
  var builder = beacon.builderUntil > now
  if (!harvest && !builder) {
    return false
  }
  if (String(p.level.dimension) != beacon.dim || !everlitBeaconWithin(p.x, p.z, beacon.x, beacon.z, everlitBeaconRadius(beacon, now))) {
    return false
  }
  if (harvest) {
    p.potionEffects.add('minecraft:regeneration', EVERLIT_BUFF_PERIOD_TICKS + 60, 0, true, false)
  }
  if (builder) {
    p.potionEffects.add('minecraft:haste', EVERLIT_BUFF_PERIOD_TICKS + 60, 0, true, false)
  }
  return true
}

// 某个位置是否处在任意一座已点亮灯塔的半径内。
function everlitBeaconCovers(server, dim, x, z) {
  var list = everlitBeaconCandidates(everlitBeaconLoad(server), dim, x, z)
  if (!list || list.length == 0) return false
  var now = everlitBeaconNow(server)
  for (var i = 0; i < list.length; i++) {
    var beacon = list[i]
    if (beacon.lit && beacon.dim == dim && everlitBeaconWithin(x, z, beacon.x, beacon.z, everlitBeaconRadius(beacon, now))) {
      return true
    }
  }
  return false
}

function everlitFuelTime(until, now) {
  if (until <= now) {
    return '未生效'
  }
  var seconds = Math.ceil((until - now) / 20)
  return Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒'
}

// 查看状态不结算燃料，也不改动库存或保存的时钟。
function everlitBeaconStatus(level, beacon, now) {
  var box = level.getBlock(beacon.x, beacon.y - 1, beacon.z).inventory
  var harvest = beacon.harvestUntil > now ? '回血、作物催熟，剩余 ' : ''
  var builder = beacon.builderUntil > now ? '急迫、范围扩大，剩余 ' : ''
  return beacon.level + ' 级灯塔 · 防自然刷怪半径 ' + everlitBeaconRadius(beacon, now) +
    ' 格 · 燃料箱' + (box == null ? '未连接' : '已连接') +
    '\n灶台火种 · ' + harvest + everlitFuelTime(beacon.harvestUntil, now) +
    '\n窑炉火种 · ' + builder + everlitFuelTime(beacon.builderUntil, now)
}

// 给玩家看的状态，三行，按客户端语言显示。上面的 everlitBeaconStatus 是同样内容的中文字符串，留给自测和日志。
function everlitFuelTimeText(until, now) {
  var seconds = Math.ceil((until - now) / 20)
  return Text.translate('everlit.beacon.time', String(Math.floor(seconds / 60)), String(seconds % 60))
}

function everlitBeaconStatusLines(level, beacon, now) {
  var box = level.getBlock(beacon.x, beacon.y - 1, beacon.z).inventory
  var lines = [Text.translate('everlit.beacon.status', String(beacon.level), String(Math.floor(100 * everlitBeaconRadius(beacon, now)) / 100),
    Text.translate(box == null ? 'everlit.beacon.box.off' : 'everlit.beacon.box.on'))]
  var free = everlitFuelFree(level.getServer())
  var lanes = [['hearth', beacon.harvestUntil], ['kiln', beacon.builderUntil]]
  for (var i = 0; i < lanes.length; i++) {
    var key = 'everlit.beacon.' + lanes[i][0]
    if (lanes[i][1] <= now) lines.push(Text.translate(key + '.off'))
    else lines.push(free ? Text.translate(key + '.free') : Text.translate(key + '.on', everlitFuelTimeText(lanes[i][1], now)))
  }
  if (beacon.level >= 9) lines.push(Text.translate('everlit.grid.more', String(beacon.level), String(beacon.level - 9)))
  return lines
}

global.everlitBeacon = {
  gridDraw: everlitGridDraw,
  gridUse: everlitGridUse,
  takeFuel: everlitBeaconTakeFuel,
  status: everlitBeaconStatus,
  statusLines: everlitBeaconStatusLines,
  load: everlitBeaconLoad,
  register: everlitBeaconRegister,
  unregister: everlitBeaconUnregister,
  check: everlitBeaconCheck,
  light: everlitBeaconLight,
  fuelOnce: everlitBeaconFuelOnce,
  buffPlayer: everlitBeaconBuffPlayer,
  growAt: everlitBeaconGrowAt,
  cropColumns: everlitBeaconCropColumns,
  growCrops: everlitBeaconGrowCrops,
  grant: everlitBeaconGrant,
  covers: everlitBeaconCovers,
  now: everlitBeaconNow,
  save: everlitBeaconSave,
  sweep: everlitBeaconSweep,
  consumesWick: everlitBeaconConsumesWick,
  setConsumesWick: everlitBeaconSetConsumesWick,
  fuelPeriod: EVERLIT_FUEL_PERIOD_TICKS,
  fuelRate: everlitCycleRate,
  fuelMinutes: everlitFuelMinutes,
  fuelFree: everlitFuelFree,
  levels: EVERLIT_BEACON_LEVELS
}

BlockEvents.placed('everlit:beacon_core', function (event) {
  var block = event.block
  everlitBeaconRegister(event.server, String(event.level.dimension), block.x, block.y, block.z)
})

BlockEvents.broken('everlit:beacon_core', function (event) {
  var block = event.block
  everlitBeaconUnregister(event.server, String(event.level.dimension), block.x, block.y, block.z)
})

// A dye selects a guild. Only completed whole batches are charged.
// Validate the clicked tower, never a neighbouring beacon or a stored claim.
function everlitTowerWork(event) {
  var seal = event.item
  var id = String(seal.id)
  var p = event.player
  var off = p.getOffhandItem()
  var plan = null
  var known = false
  var rows = global.everlitTowerWork
  for (var r = 0; r < rows.length; r++) {
    if (rows[r].stamp != id) continue
    known = true
    if (rows[r].input == String(off.id)) {
      plan = rows[r]
      break
    }
  }
  if (!known) return false
  function tell(key, value) {
    var k = 'everlit.work.' + key
    p.tell(value == null ? Text.translate(k) : Text.translate(k, String(value)))
    return true
  }
  if (!plan || off.nbt != null || seal.nbt != null || off.isEmpty()) return tell('input')
  function learned(s) { return p.stages.has(plan.stage + s) }
  if (!p.stages.has('everlit_lit_ch1') || !learned('open')) return tell('locked')
  var b = event.block
  var list = everlitBeaconLoad(event.server)
  var i = everlitBeaconFind(list, String(event.level.dimension), b.x, b.y, b.z)
  if (i < 0 || !list[i].lit || list[i].level < plan.level) return tell('tower', plan.level)
  var cost = plan.cost - (learned('trim') ? 1 : 0)
  var cap = learned('batch') ? Math.min(4, seal.getCount()) : 1
  var n = Math.min(cap, Math.floor(off.getCount() / cost))
  if (n < 1) return tell('short', cost)
  if (!everlitBeaconCheck(event.level, b.x, b.y, b.z, Math.min(9, list[i].level)).ok) return tell('tower', plan.level)
  // Unstackable products must be handed out separately.
  var outputs = []
  for (var j = 0; j < n; j++) outputs.push(Item.of(plan.output, plan.amount))
  if (learned('save')) outputs.push(Item.of(plan.bonus, n))
  for (var a = 0; a < outputs.length; a++) if (outputs[a].isEmpty()) return tell('input')
  off.shrink(n * cost)
  for (var k = 0; k < outputs.length; k++) p.give(outputs[k])
  if (plan.exhibit && n == 4 && learned("save")) global.everlitExhibit(event, plan.exhibit)
  if (global.everlitTrialProduction) global.everlitTrialProduction(p, plan, n, Date.now())
  if (global.everlitWeekProduction) global.everlitWeekProduction(p, plan, n, b, Date.now())
  return tell('ok', n)
}

BlockEvents.rightClicked('everlit:beacon_core', function (event) {
  if (String(event.hand) != 'MAIN_HAND') {
    return
  }
  var block = event.block
  var player = event.player
  if (player.isSpectator()) return
  if (player.isShiftKeyDown() && (String(event.item.id) == 'minecraft:ender_eye' || String(event.item.id) == 'minecraft:chain')) {
    everlitGridUse(event)
    event.cancel()
    return
  }
  if (player.isShiftKeyDown() && String(event.item.id) == 'everlit:relay_nine') {
    everlitHighUpgrade(event)
    event.cancel()
    return
  }
  if (player.isShiftKeyDown() && everlitTowerWork(event)) {
    event.cancel()
    return
  }
  var beaconLevel = everlitBeaconLevelForWick(String(event.item.id))
  // 高塔沿用七级灯芯，副手展示分油器，必须已通关并逐级升级。
  if (beaconLevel == 7 && player.isShiftKeyDown()) {
    var hull = String(player.getOffhandItem().id)
    if (hull == 'everlit:relay_eight') beaconLevel = 8
    if (hull == 'everlit:relay_nine') beaconLevel = 9
  }
  if (beaconLevel >= 7) {
    var towers = everlitBeaconLoad(event.server)
    var previous = everlitBeaconFind(towers, String(event.level.dimension), block.x, block.y, block.z)
    var oldTier = previous < 0 ? 0 : towers[previous].level
    if (beaconLevel > 7 && (!player.stages.has('everlit_lit_final') || oldTier < beaconLevel - 1)) {
      player.tell(Text.translate('everlit.grid.upgrade'))
      event.cancel()
      return
    }
  }
  if (beaconLevel == 0) {
    var list = everlitBeaconLoad(event.server)
    var index = everlitBeaconFind(list, String(event.level.dimension), block.x, block.y, block.z)
    if (index >= 0 && list[index].lit) {
      var lines = everlitBeaconStatusLines(event.level, list[index], everlitBeaconNow(event.server))
      for (var i = 0; i < lines.length; i++) player.tell(lines[i])
    } else {
      player.tell(Text.translate('everlit.beacon.unlit'))
    }
    return
  }
  var result = everlitBeaconLight(event.server, event.level, block.x, block.y, block.z, beaconLevel, player)
  if (result.ok && result.fresh && !player.isCreative() &&
      (EVERLIT_BEACON_CONSUMES_WICK || (global.everlitExpert && global.everlitExpert.on(event.server)))) {
    player.getMainHandItem().shrink(1)
  }
  player.tell(result.text != null ? result.text : result.message)
  event.cancel()
})

ServerEvents.tick(function (event) {
  everlitBeaconTick(event.server)
})

// 灯塔半径内不自然生成敌对生物。
// 这里不用 KubeJS 的 EntityEvents.checkSpawn：实测它的处理函数在这个版本组合下不会被调用。
// 改由启动脚本 everlit_forge_hooks.js 监听 Forge 原生的生成事件，再转到这个函数。
global.everlitSpawnChecks = 0
global.everlitSpawnHook = function (event) {
  global.everlitSpawnChecks++
  if (global.everlitSpawnElite && global.everlitSpawnElite(event)) return
  if (String(event.getSpawnType()) != 'NATURAL') {
    return
  }
  var mob = event.getEntity()
  if (mob == null || !mob.isMonster()) {
    return
  }
  var level = event.getLevel().getLevel()
  if (everlitBeaconCovers(level.getServer(), String(level.dimension), event.getX(), event.getZ()) ||
      (global.everlitOldtownShelter && global.everlitOldtownShelter(String(level.dimension), event.getX(), event.getZ()))) {
    event.setSpawnCancelled(true)
  } else if (global.everlitDanger) {
    global.everlitDanger.spawn(mob, level.getServer(), String(level.dimension))
  }
}
