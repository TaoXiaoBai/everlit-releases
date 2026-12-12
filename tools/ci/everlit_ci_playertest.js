// 只在 CI 的客户端测试里拷进游戏目录，不随整合包发布。
// 客户端测试会进一次单人世界。玩家登录时，用这个真玩家把假玩家测不了的事测一遍：
// 阶段标记、进度、下界拦截放行、右键点灯、开场发任务书、任务完成后的奖励。
// 结果写到 kubejs/exported/everlit/selftest_player.json。
// 写法：只用 var 和具名函数。

var EVERLIT_PLAYERTEST_RESULTS = []

function everlitPlayertestRecord(name, ok, detail) {
  EVERLIT_PLAYERTEST_RESULTS.push({ name: name, ok: ok ? true : false, detail: String(detail) })
}

function everlitPlayertestGroup(name, action) {
  try {
    action()
  } catch (error) {
    everlitPlayertestRecord(name + '：没有抛异常', false, error)
  }
}

function everlitPlayertestRun(server, player) {
  var api = global.everlitBeacon
  var ForgeHooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var LevelClass = Java.loadClass('net.minecraft.world.level.Level')
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var InteractionHand = Java.loadClass('net.minecraft.world.InteractionHand')
  var BlockHitResult = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Direction = Java.loadClass('net.minecraft.core.Direction')

  everlitPlayertestRecord('记录：登录的是真玩家', true, String(player.username) + '；类 ' + String(player.getClass().getName()))

  everlitPlayertestGroup('阶段标记与下界', function () {
    player.stages.remove('everlit_lit_ch1')
    var blocked = ForgeHooks.onTravelToDimension(player, LevelClass.NETHER)
    everlitPlayertestRecord('真玩家没有阶段标记时去下界被拦', blocked == false, '允许=' + blocked)
    var added = player.stages.add('everlit_lit_ch1')
    everlitPlayertestRecord('真玩家身上能加阶段标记', added == true && player.stages.has('everlit_lit_ch1'), 'add 返回 ' + added + '；has=' + player.stages.has('everlit_lit_ch1'))
    var allowed = ForgeHooks.onTravelToDimension(player, LevelClass.NETHER)
    everlitPlayertestRecord('真玩家有阶段标记时可以去下界', allowed == true, '允许=' + allowed)
    player.stages.remove('everlit_lit_ch1')
    var again = ForgeHooks.onTravelToDimension(player, LevelClass.NETHER)
    everlitPlayertestRecord('去掉阶段标记后又被拦', again == false, '允许=' + again)
  })

  everlitPlayertestGroup('每一道维度门槛', function () { everlitPlayertestGates(player) })
  for (var n = 1; n <= 5; n++) {
    if (EVERLIT_PLAYERTEST_PARTS[n]) {
      everlitPlayertestLightGroup(server, player, n)
    }
  }
}

function everlitPlayertestLightGroup(server, player, n) {
  everlitPlayertestGroup(n + ' 级灯塔右键点灯', function () { everlitPlayertestLight(server, player, n) })
}

// 门槛表里的每一个维度：没有阶段标记时被拦，有了放行。
function everlitPlayertestGates(player) {
  var ForgeHooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var ResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey')
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries')
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var gates = global.everlitDimensionGates
  for (var id in gates) {
    var stage = gates[id]
    var key = ResourceKey.create(Registries.DIMENSION, new ResourceLocation(id))
    var had = player.stages.has(stage)
    player.stages.remove(stage)
    var blocked = ForgeHooks.onTravelToDimension(player, key)
    player.stages.add(stage)
    var allowed = ForgeHooks.onTravelToDimension(player, key)
    if (!had) {
      player.stages.remove(stage)
    }
    everlitPlayertestRecord('门槛：' + id + ' 要 ' + stage, blocked == false && allowed == true, '没有标记时允许=' + blocked + '；有标记时允许=' + allowed)
  }
}

// 各级灯塔用哪些方块来搭，以及点它的灯芯。高度和占地从脚本的规格表里读。
var EVERLIT_PLAYERTEST_PARTS = {
  1: { casing: 'everlit:beacon_casing_t1', lens: 'everlit:beacon_lens_t1', brazier: 'everlit:beacon_brazier', coil: null, wick: 'everlit:wick_l1' },
  2: { casing: 'everlit:beacon_casing_t1', lens: 'everlit:beacon_lens_t2', brazier: 'everlit:beacon_brazier_t2', coil: 'everlit:beacon_coil_t2', wick: 'everlit:wick_l2' },
  3: { casing: 'everlit:beacon_casing_t1', lens: 'everlit:beacon_lens_t3', brazier: 'everlit:beacon_brazier_t3', coil: 'everlit:beacon_coil_t3', wick: 'everlit:wick_l3' },
  4: { casing: 'everlit:beacon_casing_t2', lens: 'everlit:beacon_lens_t4', brazier: 'everlit:beacon_brazier_t4', coil: 'everlit:beacon_coil_t4', wick: 'everlit:wick_l4' },
  5: { casing: 'everlit:beacon_casing_t2', lens: 'everlit:beacon_lens_t5', brazier: 'everlit:beacon_brazier_t5', coil: 'everlit:beacon_coil_t5', wick: 'everlit:wick_l5' }
}

// 搭一座 n 级灯塔，让真玩家拿着对应的灯芯右键核心座，看登记、进度和增益。
function everlitPlayertestLight(server, player, n) {
  var api = global.everlitBeacon
  var ForgeHooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var InteractionHand = Java.loadClass('net.minecraft.world.InteractionHand')
  var BlockHitResult = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Direction = Java.loadClass('net.minecraft.core.Direction')
  var label = n + ' 级：'
  var spec = api.levels[n]
  var parts = EVERLIT_PLAYERTEST_PARTS[n]
  var level = player.level
  var x = Math.floor(player.x) + 6
  var y = 250
  var z = Math.floor(player.z)
  var dim = String(level.dimension)
  var half = spec.half
  var top = spec.height - 1
  var cz = z - half
  for (var dy = 0; dy <= top; dy++) {
    for (var dx = -half; dx <= half; dx++) {
      for (var dz = -half; dz <= half; dz++) {
        var ring = Math.abs(dx) == half || Math.abs(dz) == half
        var center = dx == 0 && dz == 0
        var id = 'minecraft:air'
        if (dy == 0 || dy == top) {
          id = parts.casing
        } else if (dy == top - 1) {
          id = center ? parts.brazier : (ring ? parts.lens : 'minecraft:air')
        } else if (ring) {
          id = (parts.coil != null && dy == top - 2) ? parts.coil : parts.casing
        }
        level.getBlock(x + dx, y + dy, cz + dz).set(id)
      }
    }
  }
  level.getBlock(x, y, z).set('everlit:beacon_core')

  var advancement = server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'beacon/lit_l' + n))
  if (advancement == null) {
    everlitPlayertestRecord(label + '进度 everlit:beacon/lit_l' + n + ' 已加载', false, '找不到')
    return
  }
  var doneBefore = player.getAdvancements().getOrStartProgress(advancement).isDone()
  everlitPlayertestRecord(label + '点灯前真玩家还没有进度', doneBefore == false, '已完成=' + doneBefore)

  var pos = new BlockPos(x, y, z)
  var hit = new BlockHitResult(new Vec3(x + 0.5, y + 0.5, z + 1.0), Direction.SOUTH, pos, false)
  var previous = player.getItemInHand(InteractionHand.MAIN_HAND).copy()
  if (n > 1) {
    // 拿低一级的灯芯点不亮高一级的塔
    player.setItemInHand(InteractionHand.MAIN_HAND, Item.of(EVERLIT_PLAYERTEST_PARTS[n - 1].wick))
    ForgeHooks.onRightClickBlock(player, InteractionHand.MAIN_HAND, pos, hit)
    var early = everlitPlayertestFind(api.load(server), dim, x, y, z)
    everlitPlayertestRecord(label + '拿低一级的灯芯点不亮', early == null || !early.lit, JSON.stringify(early))
  }
  player.setItemInHand(InteractionHand.MAIN_HAND, Item.of(parts.wick))
  ForgeHooks.onRightClickBlock(player, InteractionHand.MAIN_HAND, pos, hit)
  var wickLeft = String(player.getItemInHand(InteractionHand.MAIN_HAND).id) == parts.wick
  player.setItemInHand(InteractionHand.MAIN_HAND, previous)

  var found = everlitPlayertestFind(api.load(server), dim, x, y, z)
  everlitPlayertestRecord(label + '真玩家右键核心座点亮了灯塔', found != null && found.lit && found.level == n, JSON.stringify(found))
  everlitPlayertestRecord(label + '点灯不消耗灯芯', wickLeft, '')
  var doneAfter = player.getAdvancements().getOrStartProgress(advancement).isDone()
  everlitPlayertestRecord(label + '点灯后真玩家拿到了进度', doneAfter == true, '已完成=' + doneAfter)

  if (found != null) {
    var now = api.now(server)
    found.harvestUntil = now + 1000
    var given = api.buffPlayer(found, player, now)
    everlitPlayertestRecord(label + '真玩家在灯塔旁得到生命恢复', given && player.potionEffects.isActive('minecraft:regeneration'), '')
  }
  api.unregister(server, dim, x, y, z)
  for (var cy = 0; cy <= top; cy++) {
    for (var cx = -half; cx <= half; cx++) {
      for (var cz2 = -2 * half; cz2 <= 0; cz2++) {
        level.getBlock(x + cx, y + cy, z + cz2).set('minecraft:air')
      }
    }
  }
  // 进度收回去，免得影响后面的任务书测试
  server.runCommandSilent('advancement revoke ' + player.username + ' only everlit:beacon/lit_l' + n)
}

function everlitPlayertestFind(list, dim, x, y, z) {
  for (var i = 0; i < list.length; i++) {
    if (list[i].dim == dim && list[i].x == x && list[i].y == y && list[i].z == z) {
      return list[i]
    }
  }
  return null
}

function everlitPlayertestCount(player, itemId) {
  var total = 0
  var inv = player.getInventory()
  for (var i = 0; i < inv.getContainerSize(); i++) {
    var stack = inv.getItem(i)
    if (!stack.isEmpty() && String(stack.id) == itemId) {
      total += stack.getCount()
    }
  }
  return total
}

function everlitPlayertestStr(value) {
  return String(value).replace(/^"|"$/g, '')
}

// 开场：第一次登录发任务书，之后不再发。正式脚本的登录处理排在这个脚本前面，所以这时已经发过了。
function everlitPlayertestWelcome(player) {
  var books = everlitPlayertestCount(player, 'ftbquests:book')
  everlitPlayertestRecord('第一次登录发了一本任务书', books == 1 && player.stages.has('everlit_welcomed'), '任务书 ' + books + ' 本；标记=' + player.stages.has('everlit_welcomed'))
  var again = global.everlitWelcome(player)
  var after = everlitPlayertestCount(player, 'ftbquests:book')
  everlitPlayertestRecord('再次登录不重复发', again == false && after == books, '返回 ' + again + '；任务书 ' + after + ' 本')
}

// 任务书：用指令把“点灯”任务标成完成，看奖励链是不是通的。
// 记录先放进临时列表，整段跑完才并入结果；中途抛异常就整段重试（队伍数据可能还没准备好）。
function everlitPlayertestQuestbook(server, player) {
  var records = []
  function note(name, ok, detail) {
    records.push({ name: name, ok: ok ? true : false, detail: String(detail) })
  }
  var expected = JsonIO.read('kubejs/exported/everlit/quests_expected.json')
  if (expected == null) {
    note('记录：没有 quests_expected.json，跳过任务书测试', true, '')
    return records
  }
  var ServerQuestFile = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile')
  var ForgeHooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var LevelClass = Java.loadClass('net.minecraft.world.level.Level')
  var file = ServerQuestFile.INSTANCE
  var byCode = {}
  var count = 0
  var chapters = file.getAllChapters()
  for (var ci = 0; ci < chapters.size(); ci++) {
    var list = chapters.get(ci).getQuests()
    for (var qi = 0; qi < list.size(); qi++) {
      count++
      byCode[String(list.get(qi).getCodeString())] = list.get(qi)
    }
  }
  note('客户端这边任务书也读全了', count == parseFloat(String(expected.get('quests'))), '读到 ' + count + ' 个任务')
  // 不用 file.getOrCreateTeamData(player)：它有三个同名的重载，Rhino 分不清该调哪个
  var TeamData = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData')
  var data = TeamData.get(player)
  if (data == null) {
    throw new Error('玩家的队伍数据还没准备好')
  }
  // 源表里有第几章的“点灯”任务，就测第几章
  for (var n = 1; n <= 8; n++) {
    var rawId = expected.get('ids').get('ch' + n + '_light')
    if (rawId == null) {
      continue
    }
    var lightId = everlitPlayertestStr(rawId)
    var label = '第 ' + n + ' 章：'
    var stage = 'everlit_lit_ch' + n
    var shard = 'everlit:beacon_shard_ch' + n
    var quest = byCode[lightId]
    if (quest == null) {
      note(label + '找到“点灯”任务', false, '没有编号 ' + lightId)
      continue
    }
    note(label + '“点灯”任务一开始没完成', !data.isCompleted(quest), '')
    player.stages.remove(stage)
    var shardsBefore = everlitPlayertestCount(player, shard)
    server.runCommandSilent('ftbquests change_progress ' + player.username + ' complete ' + lightId)
    note(label + '用指令能把“点灯”标成完成', data.isCompleted(quest), '')
    note(label + '完成“点灯”后自动得到阶段标记 ' + stage, player.stages.has(stage), 'has=' + player.stages.has(stage))
    if (n == 1) {
      var allowed = ForgeHooks.onTravelToDimension(player, LevelClass.NETHER)
      note(label + '完成“点灯”后可以去下界', allowed == true, '允许=' + allowed)
    }
    // claimReward 自己会跳过已经领过的奖励，所以这里对每一项都调一次就行
    var rewards = quest.getRewards().toArray()
    for (var ri = 0; ri < rewards.length; ri++) {
      data.claimReward(player, rewards[ri], false)
    }
    var shardsAfter = everlitPlayertestCount(player, shard)
    note(label + '领奖后背包里多了一个灯塔碎片', shardsAfter == shardsBefore + 1, '奖励共 ' + rewards.length + ' 项；碎片 ' + shardsBefore + ' -> ' + shardsAfter)
    // 复原，免得影响后面的测试
    server.runCommandSilent('ftbquests change_progress ' + player.username + ' reset ' + lightId)
    player.stages.remove(stage)
    server.runCommandSilent('clear ' + player.username + ' ' + shard)
    note(label + '重置后“点灯”回到未完成', !data.isCompleted(quest), '')
  }
  // 委托板和行会商店各抽一个：用指令标成完成，领奖，看背包里是不是多了该给的东西。
  // 这样测的是“奖励接对了”；“交上去的东西被收走”这一步指令会跳过，没有测到。
  var trades = [['board_artisan_t1', 'everlit:guild_coin', 2], ['shop_ender_pearl', 'minecraft:ender_pearl', 4]]
  for (var ti = 0; ti < trades.length; ti++) {
    var tradeRaw = expected.get('ids').get(trades[ti][0])
    if (tradeRaw == null) {
      continue
    }
    var tradeId = everlitPlayertestStr(tradeRaw)
    var trade = byCode[tradeId]
    if (trade == null) {
      note(trades[ti][0] + '：找到任务', false, '没有编号 ' + tradeId)
      continue
    }
    var before = everlitPlayertestCount(player, trades[ti][1])
    server.runCommandSilent('ftbquests change_progress ' + player.username + ' complete ' + tradeId)
    var tradeRewards = trade.getRewards().toArray()
    for (var tr = 0; tr < tradeRewards.length; tr++) {
      data.claimReward(player, tradeRewards[tr], false)
    }
    var after = everlitPlayertestCount(player, trades[ti][1])
    note(trades[ti][0] + '：完成并领奖后多了 ' + trades[ti][2] + ' 个 ' + trades[ti][1], after == before + trades[ti][2], before + ' -> ' + after)
    server.runCommandSilent('ftbquests change_progress ' + player.username + ' reset ' + tradeId)
    server.runCommandSilent('clear ' + player.username + ' ' + trades[ti][1])
  }
  return records
}

var EVERLIT_PLAYERTEST_QUESTBOOK_DONE = false

function everlitPlayertestWrite() {
  try {
    JsonIO.write('kubejs/exported/everlit/selftest_player.json', { finished: true, questbook_done: EVERLIT_PLAYERTEST_QUESTBOOK_DONE, results: EVERLIT_PLAYERTEST_RESULTS })
  } catch (error) {
    console.warn('[everlit-ci] 写真玩家自测结果失败: ' + error)
  }
}

function everlitPlayertestQuestbookAttempt(server, player, attempt, last) {
  if (EVERLIT_PLAYERTEST_QUESTBOOK_DONE) {
    return
  }
  try {
    var records = everlitPlayertestQuestbook(server, player)
    for (var i = 0; i < records.length; i++) {
      EVERLIT_PLAYERTEST_RESULTS.push(records[i])
    }
    EVERLIT_PLAYERTEST_QUESTBOOK_DONE = true
    global.everlitCiPlayertestDone = true
    everlitPlayertestRecord('记录：任务书测试在第 ' + attempt + ' 次尝试跑完', true, '')
  } catch (error) {
    everlitPlayertestRecord(last ? '任务书测试没有抛异常' : '记录：任务书测试第 ' + attempt + ' 次尝试没跑完，稍后重试', last ? false : true, error)
  }
  everlitPlayertestWrite()
  console.info('[everlit-ci] playertest questbook attempt ' + attempt + ': done=' + EVERLIT_PLAYERTEST_QUESTBOOK_DONE)
}

PlayerEvents.loggedIn(function (event) {
  var server = event.server
  var player = event.player
  everlitPlayertestGroup('开场', function () { everlitPlayertestWelcome(player) })
  try {
    everlitPlayertestRun(server, player)
  } catch (error) {
    everlitPlayertestRecord('真玩家自测没有抛异常', false, error)
  }
  everlitPlayertestWrite()
  console.info('[everlit-ci] playertest finished: ' + EVERLIT_PLAYERTEST_RESULTS.length + ' 项')
  // 任务书要等队伍数据就绪。登录当下先试一次，不行就隔一会儿再试。
  // 全部结束后把 global.everlitCiPlayertestDone 设成 true；界面脚本看到它才让客户端退出。
  everlitPlayertestQuestbookAttempt(server, player, 1, false)
  server.scheduleInTicks(10, function () { everlitPlayertestQuestbookAttempt(server, player, 2, false) })
  server.scheduleInTicks(40, function () { everlitPlayertestQuestbookAttempt(server, player, 3, false) })
  server.scheduleInTicks(100, function () {
    everlitPlayertestQuestbookAttempt(server, player, 4, true)
    global.everlitCiPlayertestDone = true
  })
})
