// priority: -1000
// 登录后核对开场和商店。必须晚于默认优先级的正式脚本注册，文件名前缀不保证顺序。
// 只在 CI 的客户端测试里拷进游戏目录，不随整合包发布。
// 客户端测试会进一次单人世界。玩家登录时，用这个真玩家把假玩家测不了的事测一遍：
// 阶段标记、进度、下界拦截放行、右键点灯、开场发任务书、任务完成后的奖励。
// 结果写到 kubejs/exported/everlit/selftest_player.json。
// 写法：只用 var 和具名函数。

var EVERLIT_PLAYERTEST_RESULTS = []

// 原版和 FTB Quests 都用 EntityArgument 解析玩家。只取登录事件里的服务端实体，
// 不把客户端显示名（试玩时可能含花括号）拼进指令，也不选择最近的玩家。
function everlitPlayertestTarget(player) {
  var id = String(player.uuid)
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw Error('自测缺少服务端玩家 UUID')
  }
  // EntityArgument.players() 会把裸 UUID 当作可能包含非玩家的实体并拒绝。
  // 用玩家选择器精确匹配原版 UUID 的四个有符号整数。保留 clear ... 0 的原始计数。
  var hex = id.replace(/-/g, '')
  var words = []
  for (var i = 0; i < 32; i += 8) {
    words.push(parseInt(hex.slice(i, i + 8), 16) | 0)
  }
  return '@a[limit=1,nbt={UUID:[I;' + words.join(',') + ']}]'
}

function everlitPlayertestRecord(name, ok, detail) {
  EVERLIT_PLAYERTEST_RESULTS.push({ name: name, ok: ok ? true : false, detail: String(detail) })
}

// 刚进世界那一刻还没有计时，要过几秒再读。
function everlitPlayertestClock(player) {
  var played = global.everlitRace.played(player)
  everlitPlayertestRecord('游玩时间读得到', played >= 4000, global.everlitRace.time(played))
}

function everlitPlayertestGroup(name, action) {
  try {
    action()
  } catch (error) {
    everlitPlayertestRecord(name + '：没有抛异常', false, error)
  }
}

// 读取 Forge 返回给钓钩的实际渔获。零级和五级用同一批种子，触发时只应多一条同种鱼。
function everlitPlayertestFishing(player, changeRank, record) {
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Builder = Java.loadClass('net.minecraft.world.level.storage.loot.LootParams$Builder')
  var Params = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParams')
  var Sets = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParamSets')
  var Hook = Java.loadClass('net.minecraft.world.entity.projectile.FishingHook')
  var table = player.server.getLootData().getLootTable(new Resource('minecraft:gameplay/fishing/fish'))
  var hook = new Hook(player, player.level, 0, 0)
  try {
    var params = new Builder(player.level).withParameter(Params.ORIGIN, player.position())
      .withParameter(Params.TOOL, Item.of('minecraft:fishing_rod'))
      .withParameter(Params.THIS_ENTITY, hook).withParameter(Params.KILLER_ENTITY, player).create(Sets.FISHING)
    var fish = function (seed) {
      var result = table.getRandomItems(params, seed)
      var ids = []
      for (var j = 0; j < result.size(); j++) {
        var stack = result.get(j)
        for (var k = 0; k < stack.getCount(); k++) ids.push(String(stack.id))
      }
      return ids
    }
    var base = []
    var hits = 0
    var normal = 0
    var invalid = 0
    changeRank(false)
    for (var i = 1; i <= 64; i++) base.push(fish(i))
    changeRank(true)
    for (var n = 1; n <= 64; n++) {
      var before = base[n - 1]
      var after = fish(n)
      if (before.length != 1 || !/^minecraft:(cod|salmon|pufferfish|tropical_fish)$/.test(before[0])) continue
      if (after.length == 2 && after[0] == before[0] && after[1] == before[0]) hits++
      else if (after.length == 1 && after[0] == before[0]) normal++
      else invalid++
    }
    record('额外渔获进入钓鱼表实际返回值', hits > 0 && normal > 0 && invalid == 0,
      '加一 ' + hits + ' 原样 ' + normal + ' 异常 ' + invalid)
  } finally {
    changeRank(false)
    hook.discard()
  }
}

// 要塞图书馆和末地城的战利品都曾超过单桶 27 格。
// 走原版双箱的 Container 和 LootTable.fill，生成一次，逐格查收，不重抽。
function everlitPlayertestLeaf(server, level, x, y, z, leaf) {
  var BlockPos = Java.loadClass('net.minecraft.core.BlockPos')
  var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks')
  var Chest = Java.loadClass('net.minecraft.world.level.block.entity.ChestBlockEntity')
  var Pair = Java.loadClass('net.minecraft.world.CompoundContainer')
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Builder = Java.loadClass('net.minecraft.world.level.storage.loot.LootParams$Builder')
  var Params = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParams')
  var Sets = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParamSets')
  var state = Blocks.CHEST.defaultBlockState()
  var chest = new Pair(new Chest(new BlockPos(x, y, z), state), new Chest(new BlockPos(x + 1, y, z), state))
  var table = server.getLootData().getLootTable(new Resource(leaf.table))
  var params = new Builder(level).withParameter(Params.ORIGIN, new Vec(x + 0.5, y + 0.5, z + 0.5)).create(Sets.CHEST)
  var capacity = chest.getContainerSize()
  if (capacity != 54 || !chest.isEmpty()) throw Error('战利品测试需要空的 54 格双箱')
  table.fill(chest, params, 0)
  var stacks = []
  var count = 0
  for (var slot = 0; slot < capacity; slot++) {
    var stack = chest.getItem(slot)
    if (stack.isEmpty()) continue
    stacks.push(String(stack.id))
    if (String(stack.id) == leaf.item) count += stack.getCount()
  }
  var result = {dirty: 0, inserted: stacks.length, used: stacks.length, capacity: capacity, count: count}
  if (count != 1) result.items = stacks
  return result
}

// 只在全新的临时单人自测世界，使用当前玩家自己的指令来源，不提升权限。
function everlitPlayertestExpertFirstDay(server, player) {
  var expert = global.everlitExpert
  var api = global.everlitBeacon
  var danger = global.everlitDanger
  var data = server.persistentData
  var source = player.createCommandSourceStack()
  var oldEpoch = data.getLong('everlit_wild_epoch')
  var hadEpoch = data.contains('everlit_wild_epoch')
  var hadExpert = data.contains(expert.key)
  var oldFlag = data.getInt(expert.key)
  var config = server.getWorldData().getDataConfiguration()
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  function ordinary() {
    var manager = server.getRecipeManager()
    return manager.byKey(new RL('everlit:kindling_artisan_t1')).isPresent() &&
      !manager.byKey(new RL('everlit:expert_kindling_t1')).isPresent() &&
      !server.getPackRepository().getSelectedIds().contains(expert.pack)
  }
  var tick = api.now(server)
  if (oldFlag != 0 || tick >= 24000 || api.load(server).length ||
      player.stages.has('everlit_lit_ch1') || player.stages.has('everlit_lit_final')) {
    throw Error('首日专家档指令测试需要空白世界，时钟 ' + tick)
  }
  try {
    var preview = server.getCommands().performPrefixedCommand(source, 'everlit_expert')
    everlitPlayertestRecord('首日查询专家档不锁定世界或切换配方', preview == 0 &&
      !expert.pending(server) && !expert.on(server) && danger.epoch(server) == oldEpoch &&
      data.contains(expert.key) == hadExpert && data.getInt(expert.key) == oldFlag &&
      server.getWorldData().getDataConfiguration().equals(config) && ordinary(),
      '时钟 ' + tick + '，查询返回 ' + preview)
    var result = server.getCommands().performPrefixedCommand(source, 'everlit_expert start')
    var epoch = danger.epoch(server)
    var next = server.getWorldData().getDataConfiguration()
    everlitPlayertestRecord('首日玩家指令锁定专家档，重启前规则配方仍普通', result == 1 &&
      expert.pending(server) && !expert.on(server) && epoch == oldEpoch && ordinary() &&
      next.dataPacks().getEnabled().contains(expert.pack) && !next.dataPacks().getDisabled().contains(expert.pack) &&
      next.dataPacks().getEnabled().containsAll(config.dataPacks().getEnabled()) &&
      danger.scale(server) == 1 && api.fuelRate(server, 'builder') == 1 && api.fuelRate(server, 'harvest') == 1,
      '时钟 ' + tick + '，返回 ' + result + '，塔外威胁 ' + epoch)
    var waiting = server.getCommands().performPrefixedCommand(source, 'everlit_expert')
    everlitPlayertestRecord('锁定后查询仍待重启，不提前生效', waiting == 1 &&
      expert.pending(server) && !expert.on(server) && danger.epoch(server) == epoch &&
      server.getWorldData().getDataConfiguration().equals(next) && ordinary(), '查询返回 ' + waiting)
    var repeat = expert.start(source)
    everlitPlayertestRecord('重复开启不叠加专家档', repeat == 'pending' && danger.epoch(server) == epoch &&
      server.getWorldData().getDataConfiguration().equals(next) && danger.scale(server) == 1 && ordinary(), repeat)
  } finally {
    server.getWorldData().setDataConfiguration(config)
    if (hadExpert) data.putInt(expert.key, oldFlag)
    else data.remove(expert.key)
    if (oldEpoch <= 0) danger.set(server, false)
    if (hadEpoch) data.putLong('everlit_wild_epoch', oldEpoch)
    else data.remove('everlit_wild_epoch')
  }
  everlitPlayertestRecord('首日指令测试后恢复普通档', ordinary() && !expert.on(server) && danger.epoch(server) == oldEpoch &&
    !expert.pending(server) && server.getWorldData().getDataConfiguration().equals(config) &&
    data.contains(expert.key) == hadExpert && data.contains('everlit_wild_epoch') == hadEpoch &&
    danger.scale(server) == 1 && api.fuelRate(server, 'builder') == 1 && api.fuelRate(server, 'harvest') == 1,
    String(danger.epoch(server)))
}

// 用玩家自己的指令走一遍标准、旅人和互斥，测完恢复成没选过。
function everlitPlayertestTierFirstDay(server, player) {
  var tier = global.everlitTier
  var expert = global.everlitExpert
  var data = server.persistentData
  var source = player.createCommandSourceStack()
  var config = server.getWorldData().getDataConfiguration()
  function run(command) { return server.getCommands().performPrefixedCommand(source, command) }
  if (data.contains(tier.key) || tier.now(server) != 'open' || tier.gate(source) != 'ready') {
    throw Error('选难度测试需要没选过的首日世界 ' + tier.now(server) + ' ' + tier.gate(source) + ' ' + tier.clock(server))
  }
  try {
    everlitPlayertestRecord('没选难度时按标准档走，查询不改档', run('everlit_tier') == 1 && tier.now(server) == 'open' &&
      !tier.traveler(server) && !global.everlitBeacon.fuelFree(server), '有人在线 ' + tier.clock(server) + ' 刻')
    everlitPlayertestRecord('选标准档以后首日内还能改', run('everlit_tier standard') == 1 && tier.now(server) == 'standard' &&
      tier.gate(source) == 'ready', tier.now(server))
    everlitPlayertestRecord('旅人档当场生效并锁定', run('everlit_tier traveler') == 1 && tier.now(server) == 'traveler' &&
      tier.gate(source) == 'locked' && global.everlitBeacon.fuelFree(server) && run('everlit_tier standard') == 0 &&
      tier.now(server) == 'traveler', tier.now(server))
    everlitPlayertestRecord('锁定旅人档以后不能再开专家档', run('everlit_expert start') == 0 && run('everlit_tier expert') == 0 &&
      !expert.pending(server) && !expert.on(server) && server.getWorldData().getDataConfiguration().equals(config), tier.now(server))
  } finally {
    data.remove(tier.key)
  }
  everlitPlayertestRecord('选难度测试后恢复成没选过', tier.now(server) == 'open' && tier.gate(source) == 'ready' &&
    !global.everlitBeacon.fuelFree(server), tier.now(server))
}

// 旅人档的交差和减伤，用真的任务书进度、真的上交和 Forge 的受伤事件。
function everlitPlayertestTraveler(server, player) {
  var ids = JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('ids')
  var tier = global.everlitTier
  var rules = server.persistentData
  var Hooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var empty = Java.loadClass('net.minecraft.world.item.ItemStack').EMPTY
  var data = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(player)
  var target = everlitPlayertestTarget(player)
  var guilds = ['artisan', 'nexus', 'arcane', 'expedition', 'harvest', 'builder']
  var gate = everlitPlayertestStr(ids.get('ch1_ignite'))
  function quest(guild) { return everlitPlayertestFindQuest(everlitPlayertestStr(ids.get('ch1_tribute_' + guild))) }
  function amount(guild) { return Number(data.getProgress(everlitPlayertestTasks(quest(guild))[0])) }
  function row() { return guilds.map(amount).join(' ') }
  function reset() {
    server.runCommandSilent('clear ' + target + ' everlit:kindling_artisan_t1')
    guilds.forEach(function (guild) {
      server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + everlitPlayertestStr(ids.get('ch1_tribute_' + guild)))
    })
    server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + gate)
  }
  function hurt(type) {
    var mob = player.level.createEntity(type)
    try {
      return Number(Hooks.onLivingHurt(player, player.level.damageSources().mobAttack(mob), 8))
    } finally {
      mob.discard()
    }
  }
  if (rules.contains(tier.key)) throw Error('旅人档测试需要没选过的世界')
  reset()
  try {
    everlitPlayertestRecord('旅人档认得出 42 项交差', tier.tasks().length == 42, tier.tasks().length)
    var zombie = hurt('minecraft:zombie')
    var wither = hurt('minecraft:wither')
    everlitPlayertestRecord('标准档不替玩家记交差', tier.credit(player) == 0 && row() == '0 0 0 0 0 0', row())
    rules.putInt(tier.key, 2)
    everlitPlayertestRecord('旅人档前置没做完时先不记', tier.credit(player) == 0 && row() == '0 0 0 0 0 0', row())
    server.runCommandSilent('ftbquests change_progress ' + target + ' complete ' + gate)
    var raised = tier.credit(player)
    everlitPlayertestRecord('点火以后六家交差各记一半，再核一遍不多给', row() == '8 8 8 8 8 8' && raised <= 6 &&
      tier.credit(player) == 0 && row() == '8 8 8 8 8 8', '这一次抬了 ' + raised + ' 项，进度 ' + row())
    player.give(Item.of('everlit:kindling_artisan_t1', 11))
    everlitPlayertestTasks(quest('artisan'))[0].submitTask(data, player, empty)
    everlitPlayertestRecord('再交八个就完成，多出来的留在背包', data.isCompleted(quest('artisan')) &&
      everlitPlayertestCount(player, 'everlit:kindling_artisan_t1') == 3 && row() == '16 8 8 8 8 8', row())
    var soft = hurt('minecraft:zombie')
    var boss = hurt('minecraft:wither')
    everlitPlayertestRecord('旅人档僵尸伤害少四分之一', zombie > 0 && Math.abs(soft - zombie * 0.75) < 0.001, zombie + ' → ' + soft)
    everlitPlayertestRecord('旅人档首领伤害不变', wither > 0 && Math.abs(boss - wither) < 0.001, wither + ' → ' + boss)
  } finally {
    rules.remove(tier.key)
    reset()
  }
  everlitPlayertestRecord('旅人档测试后恢复', tier.now(server) == 'open' && row() == '0 0 0 0 0 0' &&
    !data.isCompleted(quest('artisan')), row())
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

  everlitPlayertestGroup('首日开启专家档', function () { everlitPlayertestExpertFirstDay(server, player) })
  everlitPlayertestGroup('首日选难度', function () { everlitPlayertestTierFirstDay(server, player) })

  // 只把构造的取景数据交给运行中的 Exposure 条件，不调用拍摄事件、不发放进度。
  everlitPlayertestGroup('远征影集取景判定', function () {
    var Frame = Java.loadClass('io.github.mortuusars.exposure.world.camera.frame.Frame')
    var Subject = Java.loadClass('io.github.mortuusars.exposure.world.camera.frame.EntityInFrame')
    var Photographer = Java.loadClass('io.github.mortuusars.exposure.world.camera.frame.Photographer')
    var Film = Java.loadClass('io.github.mortuusars.exposure.world.camera.ExposureType')
    var Identifier = Java.loadClass('io.github.mortuusars.exposure.world.level.storage.ExposureIdentifier')
    var Extra = Java.loadClass('io.github.mortuusars.exposure.util.ExtraData')
    var List = Java.loadClass('java.util.ArrayList')
    var Tag = Java.loadClass('net.minecraft.nbt.CompoundTag')
    function check(name, key, entities, distance, film, time, expected) {
      var subjects = new List()
      entities.forEach(function (id) {
        subjects.add(new Subject(new ResourceLocation(id), id, player.blockPosition(), distance, Extra.EMPTY))
      })
      var tag = new Tag()
      tag.putInt('focal_length', 35)
      tag.putInt('light_level', 12)
      tag.putInt('day_time', time)
      var sample = new Frame(Identifier.id('everlit_test'), film, Photographer.EMPTY, subjects, tag)
      var entry = server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'album/' + key))
      var trigger = entry.getCriteria().get('shot').getTrigger()
      var ok = trigger.matches(player, player, Item.of('exposure:camera'), sample, new List(), new List())
      var progress = player.getAdvancements().getOrStartProgress(entry)
      everlitPlayertestRecord('远征影集 · ' + name, !!ok === expected && !progress.isDone(), key)
    }
    check('近景边界', 'minecraft_sheep', ['minecraft:sheep'], 5, Film.COLOR, 6000, true)
    check('超出近景', 'minecraft_sheep', ['minecraft:sheep'], 6, Film.COLOR, 6000, false)
    check('鸡牛同框', 'minecraft_chicken_minecraft_cow', ['minecraft:cow', 'minecraft:chicken'], 4, Film.COLOR, 6000, true)
    check('单只不计同框', 'minecraft_chicken_minecraft_cow', ['minecraft:cow'], 4, Film.COLOR, 6000, false)
    check('彩色底片', 'minecraft_pig', ['minecraft:pig'], 3, Film.COLOR, 6000, true)
    check('黑白不能代彩色', 'minecraft_pig', ['minecraft:pig'], 3, Film.BLACK_AND_WHITE, 6000, false)
    check('夜间取景', 'alexsmobs_raccoon', ['alexsmobs:raccoon'], 6, Film.COLOR, 13000, true)
    check('日间不能代夜间', 'alexsmobs_raccoon', ['alexsmobs:raccoon'], 6, Film.COLOR, 6000, false)
    check('主世界不计下界机位', 'site_incendium_quartz_kitchen', [], 0, Film.COLOR, 6000, false)
  })

  everlitPlayertestGroup('单人世界近战条件', function () {
    var Predicate = Java.loadClass('net.minecraft.advancements.critereon.EntityPredicate')
    var previous = player.getItemInHand(InteractionHand.MAIN_HAND).copy()
    var damage = player.level.damageSources()
    var cases = [['zombie', 'wooden_sword'], ['skeleton', 'stone_axe'], ['creeper', 'iron_pickaxe']]
    try {
      cases.forEach(function (pair) {
        var key = new ResourceLocation('everlit', 'trial/strike_' + pair[0])
        var entry = server.getAdvancements().getAdvancement(key)
        var progress = player.getAdvancements().getOrStartProgress(entry)
        var trigger = entry.getCriteria().get('record').getTrigger()
        var mob = player.level.createEntity('minecraft:' + pair[0])
        player.setItemInHand(InteractionHand.MAIN_HAND, Item.of('minecraft:' + pair[1]))
        var context = Predicate.createContext(player, mob)
        var melee = trigger.matches(player, context, damage.playerAttack(player))
        var fire = trigger.matches(player, context, damage.onFire())
        everlitPlayertestRecord('限定装备只匹配近战且不发进度 ' + pair[0],
          melee && !fire && !progress.isDone(), String(key))
      })
    } finally {
      player.setItemInHand(InteractionHand.MAIN_HAND, previous)
    }
  })

  everlitPlayertestGroup('限时出货按游戏账号记账', function () {
    var id = global.everlitAccountId(player)
    var rate = 'everlit_rate_' + id + '_artisan_'
    var race = 'everlit_race_' + id + '_'
    var bank = server.persistentData
    var had = player.stages.has('everlit_lit_ch5')
    try {
      player.stages.add('everlit_lit_ch5')
      var plan = {stage:'everlit_master_artisan_stone_'}
      global.everlitTrialProduction(player, plan, 4, 1000)
      global.everlitTrialProduction(player, plan, 2, 61000)
      everlitPlayertestRecord('限时加工在边界累计六批', bank.getInt(rate + 'count') == 6, id)
      global.everlitTrialProduction(player, plan, 1, 61001)
      everlitPlayertestRecord('限时加工超时后只计新批次', bank.getInt(rate + 'count') == 1, id)
      server.runCommandSilent('execute as ' + everlitPlayertestTarget(player) + ' run everlit_race nether')
      everlitPlayertestRecord('下界速通起点按本人记账', String(bank.getString(race + 'route')) == 'nether' &&
        bank.getInt(race + 'next') == 1, id)
      var board = global.everlitRace
      var kept = String(bank.getString('everlit_race_top_nether'))
      bank.remove('everlit_race_top_nether')
      try {
        var first = board.record(player, 'nether', 31000)
        var slower = board.record(player, 'nether', 32000)
        var rows = board.rows(server, 'nether')
        everlitPlayertestRecord('本服排行只留最快一次', first == 1 && slower == 0 && rows.length == 1 && rows[0].t == 31000 &&
          rows[0].id == String(id) && rows[0].n.length > 0, JSON.stringify(rows))
        server.runCommandSilent('execute as ' + everlitPlayertestTarget(player) + ' run everlit_race top nether')
        server.runCommandSilent('execute as ' + everlitPlayertestTarget(player) + ' run everlit_race clear nether')
        everlitPlayertestRecord('管理员可以清空一张榜', !board.rows(server, 'nether').length, '')
      } finally {
        if (kept) bank.putString('everlit_race_top_nether', kept)
        else bank.remove('everlit_race_top_nether')
      }
    } finally {
      if (!had) player.stages.remove('everlit_lit_ch5')
      bank.remove(rate + 'count')
      bank.remove(rate + 'recipe')
      bank.remove(rate + 'start')
      bank.remove(race + 'route')
      bank.remove(race + 'start')
      bank.remove(race + 'next')
    }
  })

  everlitPlayertestGroup('营造两项加成', function () {
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
    var Attr = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes').MOVEMENT_SPEED
    var speed = player.getAttribute(Attr)
    var hand = player.getMainHandItem().copy()
    var added = []
    var give = function (key) {
      if (player.stages.has(key)) return
      player.stages.add(key)
      added.push(key)
    }
    var villager = null
    try {
      player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:stick'))
      global.everlitPerks.placesave.slice(0, 2).forEach(give)
      global.everlitPerks.merchant.slice(0, 2).forEach(give)
      give('everlit_lit_ch1')
      give('everlit_lit_ch2')
      global.everlitPerkTest.refresh(player, false)
      var base = speed.getValue()
      player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:stone_bricks'))
      global.everlitPerkTest.refresh(player, false)
      var carry = speed.getValue()
      player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:stick'))
      global.everlitPerkTest.refresh(player, false)
      everlitPlayertestRecord('拿着方块走得快，放下就恢复', carry > base * 1.02 && carry < base * 1.05 &&
        Math.abs(speed.getValue() - base) < 0.000001, base + ' -> ' + carry)
      // 走真的 Forge 事件，确认挂钩接上了。
      var Deal = Java.loadClass('net.minecraftforge.event.entity.player.TradeWithVillagerEvent')
      var Offer = Java.loadClass('net.minecraft.world.item.trading.MerchantOffer')
      villager = player.level.createEntity('minecraft:villager')
      var points = player.totalExperience
      Java.loadClass('net.minecraftforge.common.MinecraftForge').EVENT_BUS.post(
        new Deal(player, new Offer(Item.of('minecraft:emerald'), Item.of('minecraft:bread'), 1, 1, 0), villager))
      everlitPlayertestRecord('和村民成交多得两点经验', player.totalExperience - points == 2, player.totalExperience - points)
    } finally {
      player.setItemInHand(Hand.MAIN_HAND, hand)
      added.forEach(function (key) { player.stages.remove(key) })
      global.everlitPerkTest.refresh(player, false)
    }
  })

  everlitPlayertestGroup('领地与地图', function () {
    var Client = Java.loadClass('dev.ftb.mods.ftbchunks.client.FTBChunksClientConfig')
    // Use KubeJS's supported mod lookup. The script class filter blocks FML internals.
    var xaero = Platform.isLoaded('xaerominimap') && Platform.isLoaded('xaeroworldmap')
    everlitPlayertestRecord('Xaero 两款地图加载且 FTB 不重复显示小地图',
      xaero && Client.hasOtherMinimapMod() && String(Client.MINIMAP_ENABLED.get()) == 'false', xaero)
    var Api = Java.loadClass('dev.ftb.mods.ftbchunks.api.FTBChunksAPI')
    var Protection = Java.loadClass('dev.ftb.mods.ftbchunks.api.Protection')
    var Props = Java.loadClass('dev.ftb.mods.ftbchunks.api.FTBChunksProperties')
    var Chunk = Java.loadClass('dev.ftb.mods.ftblibrary.math.ChunkDimPos')
    var Factory = Java.loadClass('net.minecraftforge.common.util.FakePlayerFactory')
    var manager = Api.api().getManager()
    var data = manager.getOrCreateData(player)
    var team = data.getTeam()
    var fake = Factory.getMinecraft(player.level)
    var pos = player.blockPosition()
    var chunk = new Chunk(player.level, pos)
    var source = player.createCommandSourceStack()
    var blocked = function (who) {
      return manager.shouldPreventInteraction(who, InteractionHand.MAIN_HAND, pos, Protection.EDIT_BLOCK, null)
    }
    everlitPlayertestRecord('个人队伍的认领和常加载额度',
      data.getMaxClaimChunks() == 200 && data.getMaxForceLoadChunks() == 25,
      data.getMaxClaimChunks() + '/' + data.getMaxForceLoadChunks())
    everlitPlayertestRecord('新队默认只有队员可交互且防爆',
      String(team.getProperty(Props.BLOCK_INTERACT_MODE)).toLowerCase() == 'private' &&
      String(team.getProperty(Props.ENTITY_INTERACT_MODE)).toLowerCase() == 'private' &&
      !data.canExplosionsDamageTerrain(), '')
    if (manager.getChunk(chunk) != null) throw Error('跳过已认领的区块，不覆盖原有领地')
    var before = blocked(fake)
    if (!data.claim(source, chunk, false).isSuccess()) throw Error('未能认领空区块')
    try {
      everlitPlayertestRecord('认领后队员可以操作，假玩家被拒绝',
        manager.getChunk(chunk) != null && !blocked(player) && blocked(fake) && !before, '认领前拦截=' + before)
    } finally {
      var removed = data.unclaim(source, chunk, false)
      everlitPlayertestRecord('取消认领不留下保护', removed.isSuccess() && manager.getChunk(chunk) == null && !blocked(fake), '')
    }
  })
  everlitPlayertestGroup('周常加工按本人记账', function () {
    var key = 'everlit_contest_' + global.everlitAccountId(player)
    var bank = server.persistentData
    var had = player.stages.has('everlit_lit_ch5')
    try {
      player.stages.add('everlit_lit_ch5')
      var plan = {stage: 'everlit_master_artisan_stone_'}
      var time = 1797206400000 + 5 * 604800000 // 第 2976 周，单塔 8 批
      var block = player.blockPosition()
      global.everlitWeekProduction(player, plan, 4, block, time)
      everlitPlayertestRecord('周常四批登记，不提前完成', bank.getInt(key + '_batches') == 4 &&
        bank.getInt(key) == 0, String(bank.getInt(key + '_batches')))
      global.everlitWeekProduction(player, plan, 4, block, time + 60000)
      everlitPlayertestRecord('单塔 60 秒完成八批', bank.getInt(key) == 2977, String(bank.getInt(key)))
    } finally {
      if (!had) player.stages.remove('everlit_lit_ch5')
      bank.remove(key)
      bank.remove(key + '_line')
      bank.remove(key + '_batches')
      bank.remove(key + '_start')
    }
  })

  everlitPlayertestGroup('蜂巢开局可达', function () {
    var Key = Java.loadClass('net.minecraft.resources.ResourceKey')
    var Registries = Java.loadClass('net.minecraft.core.registries.Registries')
    var hive = Key.create(Registries.DIMENSION, new ResourceLocation('the_bumblezone:the_bumblezone'))
    var exists = server.getLevel('the_bumblezone:the_bumblezone') != null
    var open = ForgeHooks.onTravelToDimension(player, hive)
    everlitPlayertestRecord('点灯前蜂巢已注册且允许进入', exists && open && !player.stages.has('everlit_lit_ch1'), '注册=' + exists + '；允许=' + open)
  })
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

  // 本次单人测试只用真实玩家的阶段后端和临时账本，不读写房主的周目文件。
  everlitPlayertestGroup('精通继承', function () {
    var Tag = Java.loadClass('net.minecraft.nbt.CompoundTag')
    var data = new Tag()
    data.putInt('everlit_cycle_rule', 1)
    var api = global.everlitCycle
    var id = global.everlitAccountId(player)
    var first = 'everlit_master_artisan_pay'
    var second = 'everlit_master_artisan_stone_open'
    var record = {version: 1, owner: id, nodes: [first, second]}
    if (api.snapshot(player).nodes.length) throw Error('测试玩家之前已有精通')
    try {
      var bad = {version: 1, owner: id, nodes: [first, 'everlit_lit_final']}
      var refused = api.apply(player, data, bad)
      everlitPlayertestRecord('精通继承拒绝夹带终章', refused == 'bad' && !player.stages.has(first) &&
        !player.stages.has('everlit_lit_final'), refused)
      var reply = api.apply(player, data, record)
      var out = api.snapshot(player)
      everlitPlayertestRecord('继承夜班与塔内加工，不带点灯', reply == 'received' && out.nodes.length == 2 &&
        player.stages.has(first) && player.stages.has(second) && !player.stages.has('everlit_lit_ch1'), reply)
      player.stages.remove(first)
      player.stages.remove(second)
      everlitPlayertestRecord('同一世界的继承记录只结算一次', api.apply(player, data, record) == 'late' &&
        api.snapshot(player).nodes.length == 0, String(data.getInt('everlit_cycle_inherited_' + id)))
    } finally {
      if (player.stages.has(first)) player.stages.remove(first)
      if (player.stages.has(second)) player.stages.remove(second)
    }
  })

  everlitPlayertestGroup('额外渔获', function () {
    var added = []
    everlitPlayertestFishing(player, function (active) {
      if (active) {
        global.everlitPerks.angler.concat(['everlit_lit_ch1', 'everlit_lit_ch2', 'everlit_lit_ch4',
          'everlit_lit_ch5', 'everlit_lit_final']).forEach(function (key) {
          if (!player.stages.has(key)) {
            added.push(key)
            player.stages.add(key)
          }
        })
      } else {
        added.forEach(function (key) { player.stages.remove(key) })
        added = []
      }
    }, everlitPlayertestRecord)
  })

  // 测试专用工作台，按正式配方匹配并从 ResultSlot 取件。只拿现成物品不得完成制作。
  everlitPlayertestGroup('手工作品的取件事件', function () {
    var Menu = Java.loadClass('net.minecraft.world.inventory.CraftingMenu')
    var Grid = Java.loadClass('net.minecraft.world.inventory.TransientCraftingContainer')
    var List = Java.loadClass('net.minecraft.core.NonNullList')
    var Stack = Java.loadClass('net.minecraft.world.item.ItemStack')
    var Type = Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
    var Result = Java.loadClass('net.minecraft.world.inventory.ResultContainer')
    var ResultSlot = Java.loadClass('net.minecraft.world.inventory.ResultSlot')
    var progress = player.getAdvancements()
    var menu = new Menu(0, player.getInventory())
    function entry(id) {
      return server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'bench/' + id))
    }
    function done(id) { return progress.getOrStartProgress(entry(id)).isDone() }
    function take(name, cells, output) {
      var stacks = List.withSize(9, Stack.EMPTY)
      for (var i = 0; i < cells.length; i++) {
        if (cells[i]) stacks.set(i, Item.of('minecraft:' + cells[i]))
      }
      var table = new Grid(menu, 3, 3, stacks)
      var recipe = server.getRecipeManager().getRecipeFor(Type.CRAFTING, table, player.level).get()
      var product = recipe.assemble(table, player.level.registryAccess())
      var result = new Result()
      result.setRecipeUsed(recipe)
      result.setItem(0, product)
      var slot = new ResultSlot(player, table, result, 0, 0, 0)
      var before = done(name)
      var taken = slot.remove(product.getCount())
      slot.onTake(player, taken)
      everlitPlayertestRecord('手工作品 · 取出才登记 ' + output, !before && done(name) &&
        String(taken.id) == output && table.isEmpty(), String(recipe.getId()))
    }
    var held = player.getMainHandItem().copy()
    try {
      player.setItemInHand(InteractionHand.MAIN_HAND, Item.of('exposure:camera'))
      everlitPlayertestRecord('手工作品 · 持有相机不算制作', !done('exposure_camera'), '')
      take('minecraft_writable_book', ['feather', 'book', 'ink_sac'], 'minecraft:writable_book')
      everlitPlayertestRecord('手工作品 · 其他配方不计相机', !done('exposure_camera'), '')
      take('exposure_camera', ['lever', 'iron_ingot', 'oak_button', 'iron_ingot', 'glass_pane', 'iron_ingot',
        'iron_ingot', 'iron_ingot', 'iron_ingot'], 'exposure:camera')
      take('minecraft_bamboo_chest_raft', ['bamboo_raft', 'chest'], 'minecraft:bamboo_chest_raft')
      take('ae2_crank', ['stick', 'stick', 'stick', null, null, 'stick', null, null, 'copper_ingot'], 'ae2:crank')
      take('irons_spellbooks_copper_spell_book', ['copper_ingot', 'paper', 'paper', 'string', 'paper', 'paper',
        'copper_ingot', 'paper', 'paper'], 'irons_spellbooks:copper_spell_book')
    } finally {
      player.setItemInHand(InteractionHand.MAIN_HAND, held)
    }
  })

  everlitPlayertestGroup('四阶火山猎证', function () {
    // 用真实玩家的工作台菜单走锁定 KubeJS 的阶段检查。这里单独测制证，不冒充打过首领。
    var Menu = Java.loadClass('net.minecraft.world.inventory.CraftingMenu')
    var Container = Java.loadClass('net.minecraft.world.inventory.TransientCraftingContainer')
    var List = Java.loadClass('net.minecraft.core.NonNullList')
    var Stack = Java.loadClass('net.minecraft.world.item.ItemStack')
    var Type = Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
    var materials = ['everlit:mark_warden', 'everlit:mark_forgotten_guardian', 'everlit:mark_stalker',
      'everlit:mark_ignis', 'minecraft:paper', 'alexscaves:tectonic_shard']
    var stage = 'everlit_volcano_hunt'
    var had = player.stages.has(stage)
    var menu = new Menu(0, player.getInventory())
    var craft = function (skip) {
      var stacks = List.withSize(9, Stack.EMPTY)
      for (var i = 0; i < materials.length; i++) {
        if (i != skip) stacks.set(i, Item.of(materials[i]))
      }
      var grid = new Container(menu, 3, 3, stacks)
      var match = server.getRecipeManager().getRecipeFor(Type.CRAFTING, grid, player.level)
      if (!match.isPresent()) return Stack.EMPTY
      return match.get().assemble(grid, player.level.registryAccess())
    }
    try {
      if (had) player.stages.remove(stage)
      var denied = craft(-1)
      everlitPlayertestRecord('四阶首证：只有材料不能制证', denied.isEmpty(), String(denied))
      player.stages.add(stage)
      var made = craft(-1)
      everlitPlayertestRecord('四阶首证：本人有资格且材料齐全', String(made.id) == 'everlit:hunt_license_ch4' &&
        made.getCount() == 1, String(made))
      for (var j = 0; j < materials.length; j++) {
        var missing = craft(j)
        everlitPlayertestRecord('四阶首证：缺少 ' + materials[j], missing.isEmpty(), String(missing))
      }
    } finally {
      if (!had) player.stages.remove(stage)
      else if (!player.stages.has(stage)) player.stages.add(stage)
    }
  })

  everlitPlayertestGroup('精通属性', function () {
    var perks = global.everlitPerkTest
    var attrs = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
    var reach = player.getAttribute(Java.loadClass('net.minecraftforge.common.ForgeMod').BLOCK_REACH.get())
    var speed = player.getAttribute(attrs.MOVEMENT_SPEED)
    var Hurt = Java.loadClass('net.minecraftforge.event.entity.living.LivingHurtEvent')
    var Xp = Java.loadClass('net.minecraftforge.event.entity.living.LivingExperienceDropEvent')
    var stages = ['everlit_lit_ch1', 'everlit_lit_ch2', 'everlit_lit_ch4', 'everlit_lit_ch5', 'everlit_lit_final']
    var mod = Java.loadClass('net.minecraftforge.common.ForgeMod')
    var stats = [mod.ENTITY_REACH.get(), attrs.MAX_HEALTH, attrs.LUCK, attrs.ATTACK_DAMAGE,
      attrs.ARMOR, attrs.KNOCKBACK_RESISTANCE, mod.STEP_HEIGHT_ADDITION.get(), mod.SWIM_SPEED.get()]
    var before = stats.map(function (attr) { return player.getAttribute(attr).getValue() })
    var deltas = [1.5, 10, 1.5, player.getAttribute(attrs.ATTACK_DAMAGE).getBaseValue() * 0.15,
      5, 0.25, 1, player.getAttribute(mod.SWIM_SPEED.get()).getBaseValue() * 0.25]
    var added = []
    var base = reach.getValue()
    var stride = speed.getValue()
    function grant(key) {
      if (!player.stages.has(key)) {
        added.push(key)
        player.stages.add(key)
      }
    }
    try {
      Object.keys(global.everlitPerks).forEach(function (key) { global.everlitPerks[key].forEach(grant) })
      perks.refresh(player, false)
      everlitPlayertestRecord('未点灯不提前得加成', reach.getValue() == base && speed.getValue() == stride, String(base))
      for (var n = 1; n <= 5; n++) {
        grant(stages[n - 1])
        perks.refresh(player, false)
        perks.refresh(player, false)
        everlitPlayertestRecord('精通 ' + n + ' 级不叠加', Math.abs(reach.getValue() - base - n * 0.5) < 0.00001 &&
          Math.abs(speed.getValue() - stride * (1 + 0.02 * n)) < 0.00001, reach.getValue() + ' ' + speed.getValue())
      }
      stats.forEach(function (attr, i) {
        var v = player.getAttribute(attr).getValue()
        everlitPlayertestRecord('精通满级属性 ' + attr.getDescriptionId(),
          Math.abs(v - before[i] - deltas[i]) < 0.0001, before[i] + ' -> ' + v)
      })
      var magic = new Hurt(player, player.level.damageSources().magic(), 20)
      global.everlitPerkHurt(magic)
      everlitPlayertestRecord('魔法减伤', magic.getAmount() == 14, magic.getAmount())
      var fall = new Hurt(player, player.level.damageSources().fall(), 20)
      var fire = new Hurt(player, player.level.damageSources().onFire(), 20)
      global.everlitPerkHurt(fall)
      global.everlitPerkHurt(fire)
      everlitPlayertestRecord('跌落减伤不影响火焰', fall.getAmount() == 5 && fire.getAmount() == 20, String(fall.getAmount()))
      var mob = new Xp(player.level.createEntity('minecraft:zombie'), player, 20)
      var animal = new Xp(player.level.createEntity('minecraft:cow'), player, 20)
      global.everlitPerkXp(mob)
      global.everlitPerkXp(animal)
      var victim = new Xp(player, player, 20)
      global.everlitPerkXp(victim)
      everlitPlayertestRecord('秘法击杀经验排除玩家', mob.getDroppedExperience() == 30 &&
        animal.getDroppedExperience() == 30 && victim.getDroppedExperience() == 20, String(mob.getDroppedExperience()))
      var Orb = Java.loadClass('net.minecraft.world.entity.ExperienceOrb')
      var Pickup = Java.loadClass('net.minecraftforge.event.entity.player.PlayerXpEvent$PickupXp')
      var orb = new Orb(player.level, player.getX(), player.getY(), player.getZ(), 10)
      var oldXp = player.totalExperience
      global.everlitPerkPickup(new Pickup(player, orb))
      var diff = player.totalExperience - oldXp
      everlitPlayertestRecord('枢机拾取经验单算', diff == 3, diff)
      if (diff > 0) player.giveExperiencePoints(-diff)
    } finally {
      added.forEach(function (stage) { player.stages.remove(stage) })
      perks.refresh(player, false)
    }
    var restored = stats.every(function (attr, i) { return player.getAttribute(attr).getValue() == before[i] })
    everlitPlayertestRecord('清理后玩家属性复原', restored && reach.getValue() == base && speed.getValue() == stride, String(reach.getValue()))
  })

  everlitPlayertestGroup('每一道维度门槛', function () { everlitPlayertestGates(player) })
  for (var n = 1; n <= 7; n++) {
    if (EVERLIT_PLAYERTEST_PARTS[n]) {
      everlitPlayertestLightGroup(server, player, n)
    }
  }
}

function everlitPlayertestLightGroup(server, player, n) {
  everlitPlayertestGroup(n + ' 级灯塔右键点灯', function () { everlitPlayertestLight(server, player, n) })
  // 散页用独立的临时双箱。即便码头失败，也保留它的错误并继续抽完 80 张表。
  if (n == 1) everlitPlayertestGroup('散页抽样', function () {
    everlitPlayertestLeaves(server, player.level, Math.floor(player.x) + 2, 250, Math.floor(player.z) + 3)
  })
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
  5: { casing: 'everlit:beacon_casing_t2', lens: 'everlit:beacon_lens_t5', brazier: 'everlit:beacon_brazier_t5', coil: 'everlit:beacon_coil_t5', wick: 'everlit:wick_l5' },
  6: { casing: 'everlit:beacon_casing_t2', lens: 'everlit:beacon_lens_t6', brazier: 'everlit:beacon_brazier_t6', coil: 'everlit:beacon_coil_t6', wick: 'everlit:wick_l6' },
  7: { casing: 'everlit:beacon_casing_t2', lens: 'everlit:beacon_lens_t6', brazier: 'everlit:everlit_lamp', coil: 'everlit:beacon_coil_t6', wick: 'everlit:wick_l7' }
}

// 一次性测试世界的出生点可能在山顶。搭一级塔前，先给码头留出验收区和两根越界栅栏的空位。
// 只在原来的水平位置查六层，最高探到 315。找不到就明确报错，不清空山体。
function everlitPlayertestDockY(level, x, start, z) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  for (var y = start; y <= 310; y += 12) {
    var clear = true
    for (var dx = -6; dx <= 5 && clear; dx++) {
      for (var dz = -5; dz <= 5 && clear; dz++) {
        if (dx == -6 && dz != 0) continue
        if (!level.isLoaded(new Pos(x + dx, y, z + dz))) throw Error('码头自测区块未加载')
        var low = dx == -6 ? 2 : -3
        var high = dx == -6 ? 2 : (dx == -4 && dz == 0 ? 5 : 4)
        for (var dy = low; dy <= high; dy++) {
          if (String(level.getBlock(x + dx, y + dy, z + dz).id) != 'minecraft:air') {
            clear = false
            break
          }
        }
      }
    }
    if (clear) return y
  }
  throw Error('码头自测缺少空场地，已查到 Y=315')
}

// 搭一座 n 级灯塔，让真玩家拿着对应的灯芯右键核心座，看登记、进度和增益。
function everlitPlayertestLight(server, player, n, keepProgress) {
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
  if (n == 1 && !keepProgress) y = everlitPlayertestDockY(level, x - 4, y, z + 3)
  var dim = String(level.dimension)
  var half = spec.half
  var top = spec.height - 1
  var cz = z - half
  // 一级塔里面填洞穴空气（cave_air），测在洞里搭的塔也能点亮
  var inside = n == 1 ? 'minecraft:cave_air' : 'minecraft:air'
  for (var dy = 0; dy <= top; dy++) {
    for (var dx = -half; dx <= half; dx++) {
      for (var dz = -half; dz <= half; dz++) {
        var ring = Math.abs(dx) == half || Math.abs(dz) == half
        var center = dx == 0 && dz == 0
        var id = inside
        if (dy == 0 || dy == top) {
          id = parts.casing
        } else if (dy == top - 1) {
          id = center ? parts.brazier : (ring ? parts.lens : inside)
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
  if (!keepProgress) {
    everlitPlayertestGroup('灯下人家 ' + n, function () {
      everlitPlayertestHarbor(server, player, n, x - 4, y, z + 3)
    })
  }
  if (n == 7 && !keepProgress && found != null) {
    everlitPlayertestGroup('长明后的升级与供油', function () {
      var off = player.getOffhandItem().copy()
      var oldShift = player.isShiftKeyDown()
      var had = player.stages.has('everlit_lit_final')
      var key = 'everlit_oil_' + global.everlitAccountId(player) + '_builder'
      var data = server.persistentData
      function click() { ForgeHooks.onRightClickBlock(player, InteractionHand.MAIN_HAND, pos, hit) }
      try {
        player.setShiftKeyDown(true)
        var skills = ['everlit_lit_ch1', 'everlit_master_artisan_stone_open', 'everlit_master_artisan_stone_trim', 'everlit_master_artisan_stone_batch', 'everlit_master_artisan_stone_save']
        var prior = []
        for (var k = 0; k < skills.length; k++) prior.push(player.stages.has(skills[k]))
        try {
          player.setItemInHand(InteractionHand.MAIN_HAND, Item.of('minecraft:orange_dye', 2))
          player.setItemInHand(InteractionHand.OFF_HAND, Item.of('minecraft:cobblestone', 9))
          player.stages.add(skills[0])
          player.stages.remove(skills[1])
          click()
          everlitPlayertestRecord('未学塔内加工不扣料', player.getOffhandItem().getCount() == 9, player.getOffhandItem().getCount())
          for (var si = 1; si < skills.length; si++) player.stages.add(skills[si])
          var countStone = 'clear ' + everlitPlayertestTarget(player) + ' minecraft:stone 0'
          var countGravel = 'clear ' + everlitPlayertestTarget(player) + ' minecraft:gravel 0'
          var beforeStone = server.runCommandSilent(countStone)
          var beforeGravel = server.runCommandSilent(countGravel)
          click()
          everlitPlayertestRecord('亮塔加工两批只收八份', player.getOffhandItem().getCount() == 1 &&
            player.getMainHandItem().getCount() == 2, player.getOffhandItem().getCount())
          everlitPlayertestRecord('主产物和余料同时入包', server.runCommandSilent(countStone) == beforeStone + 8 &&
            server.runCommandSilent(countGravel) == beforeGravel + 2, '')
        } finally {
          for (var sk = 0; sk < skills.length; sk++) if (!prior[sk]) player.stages.remove(skills[sk])
        }
        player.stages.remove('everlit_lit_final')
        player.setItemInHand(InteractionHand.MAIN_HAND, Item.of('everlit:wick_l7'))
        for (var tier = 8; tier <= 9; tier++) {
          top = api.levels[tier].height - 1
          for (var h = top - 3; h <= top; h++) {
            for (var u = -half; u <= half; u++) {
              for (var v = -half; v <= half; v++) {
                var edge = Math.max(Math.abs(u), Math.abs(v)) == half
                var cell = h == top ? parts.casing : (edge ? (h == top - 1 ? parts.lens : (h == top - 2 ? parts.coil : parts.casing)) : (h == top - 1 && u == 0 && v == 0 ? parts.brazier : 'minecraft:air'))
                level.getBlock(x + u, y + h, cz + v).set(cell)
              }
            }
          }
          player.setItemInHand(InteractionHand.OFF_HAND, Item.of('everlit:relay_' + (tier == 8 ? 'eight' : 'nine')))
          if (tier == 8) {
            click()
            everlitPlayertestRecord('终章完成前不能升级', found.level == 7, found.level)
            player.stages.add('everlit_lit_final')
          }
          click()
          everlitPlayertestRecord('实点高塔 ' + tier, found.level == tier && player.getOffhandItem().getCount() == 1, found.level)
        }
        player.setItemInHand(InteractionHand.MAIN_HAND, Item.of('minecraft:ender_eye'))
        player.setItemInHand(InteractionHand.OFF_HAND, Item.of('everlit:kindling_builder_t2', 2))
        click()
        everlitPlayertestRecord('存一枚二阶火种换两份油', data.getInt(key) == 2 && player.getOffhandItem().getCount() == 1, data.getInt(key))
        data.putInt(key, 128)
        click()
        everlitPlayertestRecord('满储备不扣料', data.getInt(key) == 128 && player.getOffhandItem().getCount() == 1, data.getInt(key))
        data.putInt(key, 2)
        player.setItemInHand(InteractionHand.OFF_HAND, Item.of('minecraft:air'))
        click()
        var time = api.now(server)
        found.builderUntil = 0
        everlitPlayertestRecord('接入个人油路并结算', api.fuelOnce(server, found, time) && data.getInt(key) == 1 && found.builderUntil == time + api.fuelPeriod, data.getInt(key))
        click()
        everlitPlayertestRecord('断开油路', !found.grid, found.grid)
        // In the disposable client world, verify a real activation, a missing light and replay.
        var sx = x - 7
        var lodestone = new BlockPos(sx, y, z)
        var target = new BlockHitResult(new Vec3(sx + 0.5, y + 1, z + 0.5), Direction.UP, lodestone, false)
        var skyAdv = server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'exhibit/observatory'))
        // Rhino does not bind a function declaration inside this try block.
        var inspectSky = function () {
          ForgeHooks.onRightClickBlock(player, InteractionHand.MAIN_HAND, lodestone, target)
          return player.getAdvancements().getOrStartProgress(skyAdv).isDone()
        }
        try {
          for (var ix = -3; ix <= 3; ix += 3) {
            for (var iz = -3; iz <= 3; iz += 3) {
              if (ix == 0 && iz == 0) continue
              level.getBlock(sx + ix, y, z + iz).set(ix == 0 || iz == 0 ? 'minecraft:purpur_pillar' : 'minecraft:amethyst_block')
              level.getBlock(sx + ix, y + 1, z + iz).set(ix == -3 && iz == -3 ? 'minecraft:air' : 'minecraft:sea_lantern')
            }
          }
          level.getBlock(sx, y, z).set('minecraft:lodestone')
          player.setItemInHand(InteractionHand.MAIN_HAND, Item.of('everlit:dock_star'))
          everlitPlayertestRecord('星台缺一灯不签收', !inspectSky(), '')
          level.getBlock(sx - 3, y + 1, z - 3).set('minecraft:sea_lantern')
          everlitPlayertestRecord('星台实地验收保留总控盘', inspectSky() && inspectSky() &&
            String(player.getItemInHand(InteractionHand.MAIN_HAND).id) == 'everlit:dock_star', '')
        } finally {
          for (var ax = -3; ax <= 3; ax += 3) {
            for (var az = -3; az <= 3; az += 3) {
              level.getBlock(sx + ax, y + 1, z + az).set('minecraft:air')
              level.getBlock(sx + ax, y, z + az).set('minecraft:air')
            }
          }
          server.runCommandSilent('advancement revoke ' + everlitPlayertestTarget(player) + ' only everlit:exhibit/observatory')
        }
      } finally {
        data.remove(key)
        player.setShiftKeyDown(oldShift)
        if (!had) player.stages.remove('everlit_lit_final')
        player.setItemInHand(InteractionHand.MAIN_HAND, previous)
        player.setItemInHand(InteractionHand.OFF_HAND, off)
      }
    })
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
  if (!keepProgress) server.runCommandSilent('advancement revoke ' + everlitPlayertestTarget(player) + ' only everlit:beacon/lit_l' + n)
}

// 走真实的右键事件。临时柜台放在测试塔外侧，和塔一起清掉。
function everlitPlayertestHarbor(server, player, n, x, y, z) {
  var site = global.everlitHarborSites[n - 1]
  var level = player.level
  var BlockPos = Java.loadClass('net.minecraft.core.BlockPos')
  var ForgeHooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Direction = Java.loadClass('net.minecraft.core.Direction')
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var pos = new BlockPos(x, y, z)
  var hit = new Hit(new Vec(x + 0.5, y + 1, z + 0.5), Direction.UP, pos, false)
  var main = player.getItemInHand(Hand.MAIN_HAND).copy()
  var off = player.getItemInHand(Hand.OFF_HAND).copy()
  var shift = player.isShiftKeyDown()
  var had = player.stages.has(site.stage)
  var flag = 'everlit_harbor_next_' + n
  var label = '灯下人家 ' + n + ' '
  var a = site.orders[0]
  var b = site.orders[1]
  function visit() {
    ForgeHooks.onRightClickBlock(player, Hand.MAIN_HAND, pos, hit)
  }
  function done(step) {
    var loc = new ResourceLocation('everlit', 'harbor/' + n + '_' + step)
    var adv = server.getAdvancements().getAdvancement(loc)
    return adv != null && player.getAdvancements().getOrStartProgress(adv).isDone()
  }
  function hold(id, count) {
    player.setItemInHand(Hand.OFF_HAND, Item.of(id, count))
  }
  function left() {
    return player.getItemInHand(Hand.OFF_HAND).getCount()
  }
  function at(i) {
    return level.getBlock(x + i - 1, y, z + 1)
  }
  try {
    level.getBlock(x, y - 1, z).set('minecraft:stone')
    level.getBlock(x, y, z).set(site.block)
    for (var f = 0; f < 3; f++) at(f).set(site.fixtures[f])
    player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:paper'))
    player.setShiftKeyDown(true)
    hold(a[0], a[1] + 1)
    player.stages.remove(site.stage)
    visit()
    everlitPlayertestRecord(label + '未过章不开张', !done('open') && left() == a[1] + 1, '')
    player.stages.add(site.stage)
    at(2).set('minecraft:air')
    visit()
    everlitPlayertestRecord(label + '缺一件不登记', !done('open'), '')
    at(2).set(site.fixtures[2])
    visit()
    everlitPlayertestRecord(label + '开张只查单', done('open') && !done('first') && left() == a[1] + 1, '')
    hold(b[0], b[1])
    visit()
    everlitPlayertestRecord(label + '错货不收', !done('first') && left() == b[1], '')
    player.setItemInHand(Hand.OFF_HAND, Item.of(a[0], a[1], {everlit_test: 1}))
    visit()
    everlitPlayertestRecord(label + '自定义货物不收', !done('first') && left() == a[1] && player.getOffhandItem().nbt != null, '')
    hold(a[0], a[1] - 1)
    visit()
    everlitPlayertestRecord(label + '不足不收', !done('first') && left() == a[1] - 1, '')
    hold(a[0], a[1] + 1)
    var before = everlitPlayertestCount(player, a[2])
    visit()
    everlitPlayertestRecord(label + '首单扣料与找零', done('first') && left() == 1 && player.stages.has(flag) && everlitPlayertestCount(player, a[2]) == before + a[3], 'left=' + left() + ' paid=' + (everlitPlayertestCount(player, a[2]) - before) + ' first=' + done('first'))
    hold(a[0], a[1])
    visit()
    everlitPlayertestRecord(label + '同一单不能连交', !done('round') && left() == a[1] && everlitPlayertestCount(player, a[2]) == before + a[3], 'left=' + left() + ' paid=' + (everlitPlayertestCount(player, a[2]) - before) + ' first=' + done('first'))
    hold(b[0], b[1])
    at(1).set('minecraft:air')
    visit()
    everlitPlayertestRecord(label + '拆掉配套就停业', left() == b[1] && !done('round'), '')
    at(1).set(site.fixtures[1])
    before = everlitPlayertestCount(player, b[2])
    visit()
    everlitPlayertestRecord(label + '补回后接着交第二单', done('round') && left() == 0 && !player.stages.has(flag) && everlitPlayertestCount(player, b[2]) == before + b[3], 'left=' + left() + ' paid=' + (everlitPlayertestCount(player, b[2]) - before) + ' round=' + done('round'))
    server.runCommandSilent('effect clear ' + everlitPlayertestTarget(player) + ' ' + site.effect)
    visit()
    everlitPlayertestRecord(label + '回访增益且纸张保留', player.potionEffects.isActive(site.effect) && String(player.getMainHandItem().id) == 'minecraft:paper', '')
    hold(a[0], a[1])
    visit()
    everlitPlayertestRecord(label + '能再开一轮', left() == 0 && player.stages.has(flag), '')
    if (n == 1) {
      // 与灯下人家复用烟熏炉。查单、扣货、换单、持久进度和奖励各自核算。
      var orders = 'everlit_orders_harvest_' + global.everlitAccountId(player)
      var coins = everlitPlayertestCount(player, 'everlit:guild_coin_harvest')
      player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:book'))
      hold('minecraft:baked_potato', 15)
      visit()
      everlitPlayertestRecord('加单不足不扣货', left() == 15 && server.persistentData.getInt(orders) == 0, left())
      hold('minecraft:baked_potato', 17)
      visit()
      everlitPlayertestRecord('加单首笔扣货与付币', left() == 1 && server.persistentData.getInt(orders) == 1 && everlitPlayertestCount(player, 'everlit:guild_coin_harvest') == coins + 1, left())
      player.stages.add('everlit_master_harvest_choice')
      hold('minecraft:paper', 1)
      visit()
      everlitPlayertestRecord('换单不加难度不扣纸', left() == 1 && server.persistentData.getInt(orders + '_slot') == 2 && server.persistentData.getInt(orders) == 1, '')
      player.stages.remove('everlit_master_harvest_choice')
      player.stages.add('everlit_master_harvest_pay')
      hold('minecraft:cooked_cod', 8)
      visit()
      everlitPlayertestRecord('熟手额外付币', left() == 0 && everlitPlayertestCount(player, 'everlit:guild_coin_harvest') == coins + 3, '')
      player.stages.add('everlit_master_harvest_aid')
      player.stages.add('everlit_master_harvest_lead')
      server.persistentData.putInt(orders, 9)
      server.runCommandSilent('effect clear ' + everlitPlayertestTarget(player) + ' minecraft:regeneration')
      hold('minecraft:baked_potato', 64)
      visit()
      everlitPlayertestRecord('领班满档只付三枚并给增益', left() == 0 && player.potionEffects.isActive('minecraft:regeneration') &&
        everlitPlayertestCount(player, 'everlit:guild_coin_harvest') == coins + 6 && server.persistentData.getInt(orders) == 9, left())
      var quotaKey = 'everlit_dispatch_full_' + global.everlitAccountId(player)
      var now = global.everlitBeacon.now(server)
      var builderCoins = everlitPlayertestCount(player, 'everlit:guild_coin_builder')
      var paid = function () { return everlitPlayertestCount(player, 'everlit:guild_coin_harvest') - coins }
      var building = function () { return everlitPlayertestCount(player, 'everlit:guild_coin_builder') - builderCoins }
      hold('everlit:guild_coin', 3)
      visit()
      everlitPlayertestRecord('满额可等额兑换旧币且不触发加单', left() == 0 && paid() == 9 &&
        Number(server.persistentData.getLong(quotaKey)) == now + 24000 && server.persistentData.getInt(orders) == 9, left())
      coins += 3
      hold('minecraft:bread', 32)
      visit()
      everlitPlayertestRecord('满额拒绝第四单且不扣货', left() == 32 && paid() == 6 &&
        Number(server.persistentData.getLong(quotaKey)) == now + 24000, left())
      player.stages.add('everlit_master_harvest_choice')
      hold('minecraft:paper', 1)
      visit()
      player.stages.remove('everlit_master_harvest_choice')
      everlitPlayertestRecord('满额不扣纸也不滚动订单', left() == 1 && server.persistentData.getInt(orders + '_slot') == 1, '')
      level.getBlock(x, y, z).set('minecraft:crafting_table')
      hold('minecraft:stone_bricks', 16)
      visit()
      everlitPlayertestRecord('切换行会不能绕过限额', left() == 16 && paid() == 6 && building() == 0, left())
      server.persistentData.putLong(quotaKey, now + 16000)
      visit()
      everlitPlayertestRecord('恢复一单可以在另一家交付', left() == 0 && paid() == 6 && building() == 1 &&
        Number(server.persistentData.getLong(quotaKey)) == now + 24000, left())
      server.persistentData.remove(quotaKey)
      level.getBlock(x, y, z).set('minecraft:smoker')
      player.stages.add('everlit_master_harvest_pack')
      player.stages.add('everlit_master_harvest_rest')
      player.stages.add('everlit_master_harvest_aid')
      server.runCommandSilent('effect clear ' + everlitPlayertestTarget(player) + ' minecraft:regeneration')
      server.persistentData.putInt(orders + '_slot', 1)
      hold('minecraft:bread', 25)
      visit()
      everlitPlayertestRecord('合箱扣二十四且仍只占一单', left() == 1 && paid() == 9 && building() == 1 &&
        Number(server.persistentData.getLong(quotaKey)) == now + 8000, left())
      everlitPlayertestRecord('长班交货得到增益', player.potionEffects.isActive('minecraft:regeneration'), '')
      player.stages.remove('everlit_master_harvest_pack')
      player.stages.remove('everlit_master_harvest_rest')
      player.stages.remove('everlit_master_harvest_aid')
      server.runCommandSilent('effect clear ' + everlitPlayertestTarget(player) + ' minecraft:regeneration')
      server.persistentData.remove(quotaKey)
      level.getBlock(x, y, z).set('minecraft:crafting_table')
      var builderKey = 'everlit_orders_builder_' + global.everlitAccountId(player)
      server.persistentData.remove(builderKey)
      server.persistentData.remove(builderKey + '_slot')
      player.stages.remove('everlit_master_harvest_aid')
      player.stages.remove('everlit_master_harvest_lead')
      player.stages.remove('everlit_master_harvest_pay')
      server.runCommandSilent('clear ' + everlitPlayertestTarget(player) + ' everlit:guild_coin_harvest 12')
      server.runCommandSilent('clear ' + everlitPlayertestTarget(player) + ' everlit:guild_coin_builder 1')
      server.persistentData.remove(orders)
      server.persistentData.remove(orders + '_slot')
      var timer = 'everlit_stopwatch_' + global.everlitAccountId(player)
      player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:clock'))
      hold('minecraft:air', 0)
      visit()
      var time = Number(server.persistentData.getLong(timer))
      hold('everlit:kindling_harvest_t1', 16)
      visit()
      everlitPlayertestRecord('记工不扣样品也不重置', time == now + 1 && left() == 16 && Number(server.persistentData.getLong(timer)) == time, time)
      hold('minecraft:paper', 1)
      visit()
      everlitPlayertestRecord('纸张清表不扣纸', left() == 1 && Number(server.persistentData.getLong(timer)) == 0, '')
      player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:compass'))
      level.getBlock(x, y, z).set('minecraft:barrel')
      var stamp = server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'station/ch1_post'))
      at(0).set('minecraft:crafting_table')
      at(1).set('minecraft:air')
      hold('minecraft:bread', 3)
      visit()
      everlitPlayertestRecord('驿站缺设施不盖章不扣货', left() == 3 && !player.getAdvancements().getOrStartProgress(stamp).isDone(), left())
      at(1).set('minecraft:furnace')
      hold('minecraft:bread', 1)
      visit()
      everlitPlayertestRecord('驿站缺口粮不扣货', left() == 1, '')
      hold('minecraft:bread', 5)
      visit()
      everlitPlayertestRecord('驿站首次盖章扣两份', left() == 3 && player.getAdvancements().getOrStartProgress(stamp).isDone() &&
        player.potionEffects.isActive('minecraft:speed'), left())
      visit()
      everlitPlayertestRecord('驿站续用再次付费', left() == 1, left())
      server.runCommandSilent('effect clear ' + everlitPlayertestTarget(player) + ' minecraft:speed')
      var goal = server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'quay/2c'))
      player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:stick'))
      level.getBlock(x, y, z).set('minecraft:barrel')
      at(0).set('farmersdelight:onion_crate')
      at(1).set('farmersdelight:tomato_crate')
      level.getBlock(x, y + 1, z).set('minecraft:hopper')
      visit()
      everlitPlayertestRecord('只有设备不签收', !player.getAdvancements().getOrStartProgress(goal).isDone(), '')
      server.runCommandSilent('item replace block ' + x + ' ' + y + ' ' + z + ' container.0 with farmersdelight:cabbage_rolls 1')
      visit()
      everlitPlayertestRecord('实地验收保留样品', player.getAdvancements().getOrStartProgress(goal).isDone() && level.getBlock(x, y, z).inventory.getStackInSlot(0).getCount() == 1, '')
      everlitPlayertestDock(server, player, level, x, y, z, visit)
      level.getBlock(x, y + 1, z).set('minecraft:air')
      // 在主世界验证返港签收。此处用指令授予异地登记，不能替代跨维度生存试玩。
      player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:feather'))
      var freight = 'everlit:freight/ch5_freight_2_'
      var freightStage = player.stages.has('everlit_lit_ch4')
      player.stages.add('everlit_lit_ch4')
      hold('minecraft:end_stone_bricks', 25)
      visit()
      everlitPlayertestRecord('货单未经异地登记不扣货', left() == 25, left())
      var granted = server.runCommandSilent('advancement grant ' + everlitPlayertestTarget(player) + ' only ' + freight + 'load')
      hold('minecraft:end_stone_bricks', 23)
      visit()
      everlitPlayertestRecord('回程不足不扣货', left() == 23, left())
      hold('minecraft:end_stone_bricks', 25)
      visit()
      everlitPlayertestRecord('回程只收一批', left() == 1, '异地登记指令=' + granted + '，剩余=' + left())
      hold('minecraft:end_stone_bricks', 25)
      visit()
      everlitPlayertestRecord('已签收不可重复提交', left() == 25, left())
      server.runCommandSilent('advancement revoke ' + everlitPlayertestTarget(player) + ' only ' + freight + 'load')
      server.runCommandSilent('advancement revoke ' + everlitPlayertestTarget(player) + ' only ' + freight + 'land')
      if (!freightStage) player.stages.remove('everlit_lit_ch4')
      // 复用测试区，走 Forge 右击事件。仅在巡检条件满足后登记个人进度。
      var panel = server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'inspection/minecraft_campfire'))
      var records = player.getAdvancements()
      var fire = level.getBlock(x, y, z)
      var base = level.getBlock(x, y - 1, z)
      player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:flint'))
      hold('minecraft:iron_ingot', 3)
      base.set('minecraft:stone')
      fire.set('minecraft:campfire')
      visit()
      everlitPlayertestRecord('现场巡检 · 普通营火不算高烟', !records.getOrStartProgress(panel).isDone(), '')
      base.set('minecraft:hay_block')
      player.setShiftKeyDown(false)
      visit()
      everlitPlayertestRecord('现场巡检 · 普通右击不登记', !records.getOrStartProgress(panel).isDone(), '')
      player.setShiftKeyDown(true)
      visit()
      visit()
      everlitPlayertestRecord('现场巡检 · 有火有烟且复查不耗材',
        records.getOrStartProgress(panel).isDone() && left() == 3 && String(player.getMainHandItem().id) == 'minecraft:flint' &&
        String(fire.id) == 'minecraft:campfire' && String(base.id) == 'minecraft:hay_block', '')
      var sample = server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'inspection/minecraft_stonecutter'))
      fire.set('minecraft:stonecutter')
      base.set('minecraft:stone')
      at(1).set('minecraft:crafting_table')
      visit()
      everlitPlayertestRecord('现场巡检 · 副手物品不符', !records.getOrStartProgress(sample).isDone(), '')
      hold('minecraft:stone_bricks', 2)
      at(1).set('minecraft:air')
      visit()
      everlitPlayertestRecord('现场巡检 · 缺相邻工作台', !records.getOrStartProgress(sample).isDone(), '')
      at(1).set('minecraft:crafting_table')
      visit()
      everlitPlayertestRecord('现场巡检 · 补回后登记并保留样品', records.getOrStartProgress(sample).isDone() && left() == 2, '')
      records.revoke(sample, 'record')
      records.revoke(panel, 'record')
      server.runCommandSilent('advancement revoke ' + everlitPlayertestTarget(player) + ' only everlit:quay/2c')
    }
  } finally {
    player.setShiftKeyDown(shift)
    player.setItemInHand(Hand.MAIN_HAND, main)
    player.setItemInHand(Hand.OFF_HAND, off)
    player.stages.remove(flag)
    if (!had) player.stages.remove(site.stage)
    for (var i = 0; i < 3; i++) at(i).set('minecraft:air')
    level.getBlock(x, y, z).set('minecraft:air')
    level.getBlock(x, y - 1, z).set('minecraft:air')
    server.runCommandSilent('clear ' + everlitPlayertestTarget(player) + ' ' + a[2])
    server.runCommandSilent('clear ' + everlitPlayertestTarget(player) + ' ' + b[2])
    server.runCommandSilent('effect clear ' + everlitPlayertestTarget(player) + ' ' + site.effect)
  }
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
    server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' complete ' + lightId)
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
    note(label + '通关奖励保留个人领取', !rewards[0].isTeamReward(), '')
    var shardsAfter = everlitPlayertestCount(player, shard)
    note(label + '领奖后背包里多了一个灯塔碎片', shardsAfter == shardsBefore + 1, '奖励共 ' + rewards.length + ' 项；碎片 ' + shardsBefore + ' -> ' + shardsAfter)
    // 复原，免得影响后面的测试
    server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' reset ' + lightId)
    player.stages.remove(stage)
    server.runCommandSilent('clear ' + everlitPlayertestTarget(player) + ' ' + shard)
    note(label + '重置后“点灯”回到未完成', !data.isCompleted(quest), '')
  }
  // 收支表把七张固定单记为团队每轮 56 枚。逐张读取 FTB 载入的奖品与冷却，不领取。
  var guilds = ['artisan', 'nexus', 'arcane', 'expedition', 'harvest', 'builder']
  for (var gi = 0; gi < guilds.length; gi++) {
    var totalCoins = 0
    for (var tier = 1; tier <= 7; tier++) {
      var orderKey = 'board_' + guilds[gi] + '_t' + tier
      var orderQuest = byCode[everlitPlayertestStr(expected.get('ids').get(orderKey))]
      var payments = orderQuest && orderQuest.getRewards()
      var payment = payments && payments.size() == 1 && payments.get(0)
      var coins = payment ? payment.getCount() : 0
      note(orderKey + ' 团队单金额和冷却', !!payment && payment.isTeamReward() &&
        String(payment.getItem().id) == 'everlit:guild_coin_' + guilds[gi] && coins == 2 * tier &&
        orderQuest.canBeRepeated() && orderQuest.getRepeatCooldown() == 72000, coins)
      totalCoins += coins
    }
    note(guilds[gi] + ' 固定单一轮金额', totalCoins == 56, totalCoins)
  }
  // 抽查委托板、两个换过货的商店栏位（保留旧编号）：用指令标成完成，领奖，看背包里是不是多了该给的东西。
  // 这样测的是“奖励接对了”；“交上去的东西被收走”这一步指令会跳过，没有测到。
  var trades = [
    ['board_artisan_t1', 'everlit:guild_coin_artisan', 2],
    ['board_harvest_t5', 'everlit:guild_coin_harvest', 10],
    ['board_builder_t5', 'everlit:guild_coin_builder', 10],
    ['shop_ender_pearl', 'minecraft:glow_item_frame', 4],
    ['shop_shulker_shell', 'minecraft:spore_blossom', 2]
  ]
  for (var ti = 0; ti < trades.length; ti++) {
    var tradeRaw = expected.get('ids').get(trades[ti][0])
    if (tradeRaw == null) {
      note(trades[ti][0] + '：任务编号存在', false, '没有任务编号')
      continue
    }
    var tradeId = everlitPlayertestStr(tradeRaw)
    var trade = byCode[tradeId]
    if (trade == null) {
      note(trades[ti][0] + '：找到任务', false, '没有编号 ' + tradeId)
      continue
    }
    var before = everlitPlayertestCount(player, trades[ti][1])
    server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' complete ' + tradeId)
    var tradeRewards = trade.getRewards().toArray()
    for (var tr = 0; tr < tradeRewards.length; tr++) {
      data.claimReward(player, tradeRewards[tr], false)
    }
    note(trades[ti][0] + '按队结算', tradeRewards[0].isTeamReward(), '')
    var after = everlitPlayertestCount(player, trades[ti][1])
    note(trades[ti][0] + '：完成并领奖后多了 ' + trades[ti][2] + ' 个 ' + trades[ti][1], after == before + trades[ti][2], before + ' -> ' + after)
    server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' reset ' + tradeId)
    server.runCommandSilent('clear ' + everlitPlayertestTarget(player) + ' ' + trades[ti][1])
  }
  // Supply fixtures only to the CI world. Submit via the same player context as SubmitTaskMessage.
  var perkLedger = function (key, kind, guild, input, count, bonus, prereqs) {
    var id = everlitPlayertestStr(expected.get('ids').get(key))
    var quest = byCode[id]
    var added = []
    var target = everlitPlayertestTarget(player)
    var coin = 'everlit:guild_coin_' + guild
    function gate(k, action) {
      server.runCommandSilent('ftbquests change_progress ' + target + ' ' + action + ' ' + everlitPlayertestStr(expected.get('ids').get(k)))
    }
    try {
      prereqs.forEach(function (k) { gate(k, 'complete') })
      global.everlitPerks[kind + '_' + guild].concat(['everlit_lit_ch1','everlit_lit_ch2',
        'everlit_lit_ch4','everlit_lit_ch5','everlit_lit_final']).forEach(function (stage) {
        if (!player.stages.has(stage)) {
          added.push(stage)
          player.stages.add(stage)
        }
      })
      server.runCommandSilent('clear ' + target + ' ' + coin)
      player.give(Item.of(input, count))
      var task = everlitPlayertestTasks(quest)[0]
      var empty = Java.loadClass('net.minecraft.world.item.ItemStack').EMPTY
      file.withPlayerContext(player, function () { task.submitTask(data, player, empty) })
      var got = everlitPlayertestCount(player, coin)
      var completed = data.isCompleted(quest)
      var due = 'everlit_perk_refund_' + player.uuid + '_' + guild
      var booked = kind == 'refund' ? server.persistentData.getInt(due) : got
      note('个人入账 ' + key, completed && booked == bonus && (kind != 'refund' || got == 0),
        '已完成 ' + completed + ' 应得 ' + bonus + ' 入账 ' + booked + ' 背包 ' + got)
      file.withPlayerContext(player, function () { task.submitTask(data, player, empty) })
      var again = kind == 'refund' ? server.persistentData.getInt(due) : everlitPlayertestCount(player, coin)
      note('已完成订单不重付 ' + key, again == booked, again)
      if (kind == 'refund') {
        // 回调没执行也要留下失败。第二刻检查实际背包，不能只查账本。
        note('个人结算 ' + key, false, '等待写回后实际到账')
        var payout = records[records.length - 1]
        server.scheduleInTicks(2, function () {
          var actual = everlitPlayertestCount(player, coin)
          payout.ok = completed && actual == bonus && server.persistentData.getInt(due) == 0
          payout.detail = '应得 ' + bonus + ' 实得 ' + actual
          server.runCommandSilent('clear ' + target + ' ' + coin)
        })
      } else {
        note('个人结算 ' + key, completed && got == bonus, '应得 ' + bonus + ' 实得 ' + got)
      }
    } finally {
      gate(key, 'reset')
      prereqs.forEach(function (k) { gate(k, 'reset') })
      server.runCommandSilent('clear ' + target + ' ' + input)
      server.runCommandSilent('clear ' + target + ' ' + coin)
      added.forEach(function (stage) { player.stages.remove(stage) })
    }
  }
  perkLedger('board_artisan_t1', 'commission', 'artisan', 'everlit:kindling_artisan_t1', 8, 1, ['board_intro','artisan_kindling'])
  perkLedger('shop_ender_pearl', 'refund', 'builder', 'everlit:guild_coin_builder', 4, 1, ['board_intro','shop_intro','ch1_light'])
  // 故意不拦的任务（委托板、单项挑战）：前置没完成也能开始
  var ungated = expected.get('ungated')
  if (ungated != null) {
    for (var ui = 0; ui < ungated.size(); ui++) {
      var uKey = everlitPlayertestStr(ungated.get(ui).get(0))
      var uQuest = byCode[everlitPlayertestStr(ungated.get(ui).get(1))]
      if (uQuest == null) {
        note(uKey + '：找到任务', false, '没有编号')
        continue
      }
      var uDeps = ungated.get(ui).get(2)
      for (var ud = 0; ud < uDeps.size(); ud++) {
        server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' reset ' + everlitPlayertestStr(uDeps.get(ud)))
      }
      note(uKey + '：前置没完成也能开始（不拦）', data.canStartTasks(uQuest), 'canStartTasks=' + data.canStartTasks(uQuest))
    }
  }
  // 要拦的任务（打勾补发、商店等）：前置没完成时不能开始（不然打勾任务第一天就能领），前置完成后才能开始
  var gated = expected.get('gated')
  if (gated != null) {
    var stagesBefore = {}
    var allStages = player.stages.getAll().toArray()
    for (var si = 0; si < allStages.length; si++) {
      stagesBefore[String(allStages[si])] = true
    }
    for (var gi = 0; gi < gated.size(); gi++) {
      var gKey = everlitPlayertestStr(gated.get(gi).get(0))
      var gId = everlitPlayertestStr(gated.get(gi).get(1))
      var gDeps = gated.get(gi).get(2)
      var gQuest = byCode[gId]
      if (gQuest == null) {
        note(gKey + '：找到任务', false, '没有编号 ' + gId)
        continue
      }
      server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' reset ' + gId)
      for (var gd = 0; gd < gDeps.size(); gd++) {
        server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' reset ' + everlitPlayertestStr(gDeps.get(gd)))
      }
      note(gKey + '：前置没完成时不能开始', !data.canStartTasks(gQuest), 'canStartTasks=' + data.canStartTasks(gQuest))
      for (var gc = 0; gc < gDeps.size(); gc++) {
        server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' complete ' + everlitPlayertestStr(gDeps.get(gc)))
      }
      note(gKey + '：前置都完成后可以开始', data.canStartTasks(gQuest), 'canStartTasks=' + data.canStartTasks(gQuest))
      // 复原：前置重置，前置自动发的阶段标记收回
      for (var gr = 0; gr < gDeps.size(); gr++) {
        server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' reset ' + everlitPlayertestStr(gDeps.get(gr)))
      }
      var nowStages = player.stages.getAll().toArray()
      for (var ns = 0; ns < nowStages.length; ns++) {
        if (!stagesBefore[String(nowStages[ns])]) {
          player.stages.remove(String(nowStages[ns]))
        }
      }
    }
  }
  // 独立检查三选二与六家交差的交集。只模拟路线末项完成状态，不替代实际物品和进度测试。
  var ids = expected.get('ids')
  function projectId(key) {
    return everlitPlayertestStr(ids.get(key))
  }
  function progress(key, done) {
    server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + (done ? ' complete ' : ' reset ') + projectId(key))
  }
  function available(key) {
    return data.canStartTasks(byCode[projectId(key)])
  }
  // 同时查可见性和能否勾选。第四章未选某一家，也要能在第五章转行。
  function checkFifthEntry(key, open) {
    var quest = byCode[projectId(key)]
    var visible = quest.isVisible(data)
    var canStart = data.canStartTasks(quest)
    note(key + (open ? ' 可见且能开始' : ' 隐藏且不能开始'),
      visible == open && canStart == open, 'visible=' + visible + ', canStartTasks=' + canStart)
  }
  progress('ch5_start', false)
  progress('ch4_done', false)
  checkFifthEntry('ch5_start', false)
  progress('ch4_done', true)
  checkFifthEntry('ch5_start', true)
  for (var g = 0; g < 4; g++) {
    progress(guilds[g] + '4_done', false)
    checkFifthEntry(guilds[g] + '5_intro', false)
  }
  progress('ch5_start', true)
  for (var g = 0; g < 4; g++) checkFifthEntry(guilds[g] + '5_intro', true)
  progress('ch5_start', false)
  progress('ch4_done', false)
  function openCount(prefix) {
    var total = 0
    for (var j = 0; j < guilds.length; j++) {
      if (available(prefix + 'tribute_' + guilds[j])) total++
    }
    return total
  }
  for (var chapter = 2; chapter <= 6; chapter++) {
    var prefix = 'ch' + chapter + '_'
    var seal = prefix + 'project'
    var memory = prefix + 'keepsake'
    var ignition = prefix + 'ignite'
    var ends = [prefix + 'route_a3', prefix + 'route_b3', prefix + 'route_c3']
    // 第二章多一条建造路线。仍是任选两条签收，任意三条留念。
    if (chapter == 2) ends.push(prefix + 'route_d3')
    var title = '渡口工程第 ' + chapter + ' 章 '
    progress(seal, false)
    progress(memory, false)
    progress(ignition, false)
    for (var e = 0; e < ends.length; e++) progress(ends[e], false)
    note(title + '空白不能签收', !available(seal), '')
    for (var i = 0; i < ends.length; i++) {
      progress(ends[i], true)
      note(title + ends[i] + ' 单路不能签收', !available(seal), '')
      for (var next = i + 1; next < ends.length; next++) {
        progress(ends[next], true)
        note(title + ends[i] + ' 和 ' + ends[next] + ' 可签收但不能留念', available(seal) && !available(memory), '')
        progress(ends[next], false)
      }
      progress(ends[i], false)
    }
    for (var all = 0; all < ends.length; all++) progress(ends[all], true)
    if (ends.length > 3) {
      for (var skip = 0; skip < ends.length; skip++) {
        progress(ends[skip], false)
        note(title + '缺 ' + ends[skip] + ' 仍有三路可以留念', available(memory), '')
        progress(ends[skip], true)
      }
    }
    note(title + '各路走完可以留念', available(memory), '')
    progress(ignition, true)
    note(title + '只点火不能交差', openCount(prefix) == 0, '')
    progress(seal, true)
    note(title + '签收和点火后六家都能交差', openCount(prefix) == 6, '')
    progress(ignition, false)
    note(title + '只签收不能交差', openCount(prefix) == 0, '')
    progress(seal, false)
    for (var clean = 0; clean < ends.length; clean++) progress(ends[clean], false)
  }
  return records
}

// 真实上交：照玩家在任务书里点条目上交的做法走一遍，不再用指令把任务直接标成完成（issue #10）。
// 玩家点上交时，客户端发一条消息，服务端收到后调用的就是 task.submitTask(队伍数据, 玩家, 空物品)。这里直接调这一步。
// 进度那一条不调 submitTask：用指令给玩家这个进度，看任务书自己会不会给它打勾。
// 分两段：准备前置、发东西、上交、给进度。最迟第 60 刻检查结果、领奖、复原。
var EVERLIT_PLAYERTEST_SUBMIT = []

function everlitPlayertestTasks(quest) {
  var raw = quest.getTasks()
  return raw.toArray ? raw.toArray() : raw
}

// 六选三：一家一家真实上交“交差”任务。交到差一家时点灯还不能开始，交够了才能开始。
function everlitPlayertestFindQuest(id) {
  var ServerQuestFile = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile')
  var chapters = ServerQuestFile.INSTANCE.getAllChapters()
  for (var ci = 0; ci < chapters.size(); ci++) {
    var quests = chapters.get(ci).getQuests()
    for (var qi = 0; qi < quests.size(); qi++) {
      if (String(quests.get(qi).getCodeString()) == id) {
        return quests.get(qi)
      }
    }
  }
  return null
}

function everlitPlayertestTributes(server, player, label, quest, data, tributes, field) {
  var ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')
  var target = everlitPlayertestTarget(player)
  var problems = []
  for (var i = 0; i < tributes.size(); i++) {
    var entry = tributes.get(i)
    var tid = everlitPlayertestStr(entry.get(0))
    var item = everlitPlayertestStr(entry.get(1))
    var count = parseInt(everlitPlayertestStr(entry.get(2)))
    if (i == tributes.size() - 1) {
      if (field) everlitPlayertestRecord(label + '两家时下界仍关闭', !player.stages.has('everlit_lit_ch1') && !everlitPlayertestNether(player), '')
      everlitPlayertestRecord(label + '只交了 ' + i + ' 家时点灯还不能开始', !data.canStartTasks(quest), 'canStartTasks=' + data.canStartTasks(quest))
      everlitPlayertestRecord(label + '只交了 ' + i + ' 家时点灯任务没有完成', !data.isCompleted(quest), 'isCompleted=' + data.isCompleted(quest))
    }
    var tq = everlitPlayertestFindQuest(tid)
    if (tq == null) {
      problems.push('找不到交差任务 ' + tid)
      continue
    }
    if (!data.canStartTasks(tq)) {
      problems.push(item + ' 的交差任务还不能开始')
    }
    server.runCommandSilent('clear ' + target + ' ' + item)
    player.give(Item.of(item, count + 3))
    var before = everlitPlayertestCount(player, item)
    var tasks = everlitPlayertestTasks(tq)
    for (var t = 0; t < tasks.length; t++) {
      tasks[t].submitTask(data, player, ItemStack.EMPTY)
    }
    var left = everlitPlayertestCount(player, item)
    if (before - left != count) {
      problems.push(item + ' 收走 ' + (before - left) + '，应为 ' + count)
    }
    if (!data.isCompleted(tq)) {
      problems.push(item + ' 交完以后交差任务没有完成')
    }
    server.runCommandSilent('clear ' + target + ' ' + item)
  }
  everlitPlayertestRecord(label + '交差任务按要求的数量收走并完成', problems.length == 0, problems.join('；'))
  everlitPlayertestRecord(label + '交够 ' + tributes.size() + ' 家以后点灯可以开始', data.canStartTasks(quest), 'canStartTasks=' + data.canStartTasks(quest))
}

function everlitPlayertestNether(player) {
  var hooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var levelClass = Java.loadClass('net.minecraft.world.level.Level')
  return hooks.onTravelToDimension(player, levelClass.NETHER)
}

function everlitPlayertestSubmitStart(server, player, key, spec, id, quest, data, field) {
  var ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')
  var target = everlitPlayertestTarget(player)
  var label = key + ' ' + everlitPlayertestStr(spec.get('route')) + ' 真实上交：'
  var deps = spec.get('deps')
  for (var d = 0; !field && d < deps.size(); d++) {
    server.runCommandSilent('ftbquests change_progress ' + target + ' complete ' + everlitPlayertestStr(deps.get(d)))
  }
  var tributes = spec.get('tributes')
  // 终章的“长明”只看进度，玩家多半是先点亮灯塔、后交差（issue #74）：先给进度，确认交差没完时它不会完成，交完后能自己补勾
  var advFirst = tributes != null && spec.get('submit').size() == 0
  if (advFirst && !field) {
    var preAdvs = spec.get('advancement')
    for (var pa = 0; pa < preAdvs.size(); pa++) {
      server.runCommandSilent('advancement grant ' + target + ' only ' + everlitPlayertestStr(preAdvs.get(pa)))
    }
  }
  if (tributes != null) {
    everlitPlayertestTributes(server, player, label, quest, data, tributes, field)
  } else {
    everlitPlayertestRecord(label + '前置都已完成，可以开始交', data.canStartTasks(quest), 'canStartTasks=' + data.canStartTasks(quest))
  }
  // 一种一种地交：后面几章一种就要两三百个，一起发会把背包撑满
  var submits = spec.get('submit')
  var tasks = everlitPlayertestTasks(quest)
  var submitted = []
  var advTasks = []
  var wanted = []
  var taken = []
  var wrong = []
  var si = 0
  for (var t = 0; t < tasks.length; t++) {
    var task = tasks[t]
    var kind = String(task.getClass().getSimpleName())
    if (kind != 'ItemTask') {
      advTasks.push(task)
      continue
    }
    if (si >= submits.size()) {
      wrong.push('任务里的上交条目比源表多')
      continue
    }
    var item = everlitPlayertestStr(submits.get(si).get(0))
    var count = parseInt(everlitPlayertestStr(submits.get(si).get(1)))
    si++
    server.runCommandSilent('clear ' + target + ' ' + item)
    // 多给 3 个，看上交是不是只收走要求的数量
    player.give(Item.of(item, count + 3))
    var before = everlitPlayertestCount(player, item)
    task.submitTask(data, player, ItemStack.EMPTY)
    submitted.push(task)
    var left = everlitPlayertestCount(player, item)
    wanted.push({ item: item, count: count })
    taken.push(item + ' ' + before + '→' + left)
    if (before - left != count) {
      wrong.push(item + ' 收走 ' + (before - left) + '，应为 ' + count)
    }
    server.runCommandSilent('clear ' + target + ' ' + item)
  }
  if (si != submits.size()) {
    wrong.push('源表里有 ' + submits.size() + ' 种要上交，任务里只有 ' + si + ' 个上交条目')
  }
  everlitPlayertestRecord(label + '点上交后物品按要求的数量被收走', wrong.length == 0, wrong.length == 0 ? taken.join('；') : wrong.join('；'))
  var notDone = []
  for (var s = 0; s < submitted.length; s++) {
    if (!data.isCompleted(submitted[s])) {
      notDone.push(String(submitted[s].getTitle ? submitted[s].getTitle().getString() : submitted[s]) + ' 进度 ' + data.getProgress(submitted[s]))
    }
  }
  everlitPlayertestRecord(label + '上交的 ' + submitted.length + ' 个条目都打了勾', notDone.length == 0, notDone.join('；'))
  if (!advFirst) {
    everlitPlayertestRecord(label + '上交完、还没给进度时任务没有完成', !data.isCompleted(quest), '')
  }
  var advs = spec.get('advancement')
  for (var a = 0; !field && a < advs.size(); a++) {
    server.runCommandSilent('advancement grant ' + target + ' only ' + everlitPlayertestStr(advs.get(a)))
  }
  EVERLIT_PLAYERTEST_SUBMIT.push({ field: field, key: key, id: id, quest: quest, data: data, spec: spec, advTasks: advTasks, wanted: wanted })
}

// 两种首塔路线沿用刚领的碎片。仅在 CI 测试世界补入样品，验证 FTB 检测和勾选，
// 不替代服务端合成检查、实际采集或下界传送。
function everlitPlayertestChapterOneFinish(server, player, data, ids, label) {
  var empty = Java.loadClass('net.minecraft.world.item.ItemStack').EMPTY
  var listener = Java.loadClass('dev.ftb.mods.ftbquests.util.FTBQuestsInventoryListener')
  var keys = ['ch2_start', 'ch1_done', 'ch1_nether_prep', 'ch1_tech_core', 'ch1_shard']
  var samples = ['minecraft:obsidian', 'minecraft:flint_and_steel', 'everlit:tech_core_ch1']
  var quests = {}
  // ch2_start 是可提前阅读的说明。真正受「第一章完」限制的是渡口复航的四个起点。
  var routes = ['ch2_route_a1', 'ch2_route_b1', 'ch2_route_c1', 'ch2_route_d1']
  function routeCount() {
    var count = 0
    for (var i = 0; i < routes.length; i++) {
      var entry = everlitPlayertestFindQuest(everlitPlayertestStr(ids.get(routes[i])))
      if (data.canStartTasks(entry)) count++
    }
    return count
  }
  function reset() {
    for (var i = 0; i < samples.length; i++) server.runCommandSilent('clear ' + everlitPlayertestTarget(player) + ' ' + samples[i])
    for (var j = 0; j < keys.length; j++) {
      server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' reset ' + everlitPlayertestStr(ids.get(keys[j])))
    }
  }
  // FTB 的持有条件只在背包监听器构建的物品快照里查询。
  // 直接调用 ItemTask.submitTask 会读到空快照。手动勾选仍沿用任务书点击入口。
  function detect(key) {
    listener.detect(player, empty, 0)
    return data.isCompleted(quests[key])
  }
  function submit(key) {
    if (!data.canStartTasks(quests[key])) throw Error('尚不可开始 ' + key)
    var tasks = everlitPlayertestTasks(quests[key])
    for (var i = 0; i < tasks.length; i++) tasks[i].submitTask(data, player, empty)
    return data.isCompleted(quests[key])
  }
  for (var i = 0; i < keys.length; i++) quests[keys[i]] = everlitPlayertestFindQuest(everlitPlayertestStr(ids.get(keys[i])))
  reset()
  try {
    everlitPlayertestRecord(label + '领取的碎片能被任务识别', detect('ch1_shard'), '')
    player.give(Item.of(samples[0], 9))
    player.give(Item.of(samples[1], 1))
    everlitPlayertestRecord(label + '九块黑曜石不够', !detect('ch1_nether_prep') && !data.canStartTasks(quests.ch1_done), '')
    player.give(Item.of(samples[0], 1))
    everlitPlayertestRecord(label + '备齐门料仍缺工艺核心', detect('ch1_nether_prep') &&
      !data.canStartTasks(quests.ch1_done) && everlitPlayertestCount(player, samples[0]) == 10 &&
      everlitPlayertestCount(player, samples[1]) == 1, '')
    player.give(Item.of(samples[2], 1))
    everlitPlayertestRecord(label + '工艺核心只查持有，待手动收尾', detect('ch1_tech_core') &&
      everlitPlayertestCount(player, samples[2]) == 1 && data.canStartTasks(quests.ch1_done) &&
      !data.isCompleted(quests.ch1_done), '')
    var before = routeCount()
    everlitPlayertestRecord(label + '未勾选第一章完时渡口各路关闭', before == 0, '开放 ' + before)
    var done = submit('ch1_done')
    var after = routeCount()
    everlitPlayertestRecord(label + '勾选第一章完后渡口各路开放', done && after == routes.length, '开放 ' + after)
    everlitPlayertestRecord(label + '勾选第一章完并开始第二章', done && submit('ch2_start'), '')
  } finally {
    reset()
  }
}

function everlitPlayertestSubmitFinish(server, player, entry, ids) {
  var target = everlitPlayertestTarget(player)
  var label = entry.key + ' ' + everlitPlayertestStr(entry.spec.get('route')) + ' 真实上交：'
  // 终章（final_light）的阶段标记是 everlit_lit_final，不发碎片
  var isFinal = entry.key.indexOf('final') == 0
  var n = parseInt(entry.key.substring(2))
  var stage = isFinal ? 'everlit_lit_final' : 'everlit_lit_ch' + n
  var shard = isFinal ? 'everlit:beacon_shard_ch6' : 'everlit:beacon_shard_ch' + n
  var data = entry.data
  var unchecked = []
  for (var a = 0; a < entry.advTasks.length; a++) {
    if (!data.isCompleted(entry.advTasks[a])) {
      unchecked.push(String(entry.advTasks[a].getClass().getSimpleName()) + ' 进度 ' + data.getProgress(entry.advTasks[a]))
    }
  }
  everlitPlayertestRecord(label + '达成进度后，进度条目在 60 刻内自己打了勾', unchecked.length == 0 && entry.advTasks.length > 0, entry.advTasks.length + ' 个进度条目' + (unchecked.length ? '；没打勾：' + unchecked.join('；') : ''))
  everlitPlayertestRecord(label + '全部条目完成后任务完成', data.isCompleted(entry.quest), '')
  everlitPlayertestRecord(label + '任务完成后得到阶段标记 ' + stage, player.stages.has(stage), 'has=' + player.stages.has(stage))
  if (entry.field) everlitPlayertestRecord(label + '三家后下界放行', everlitPlayertestNether(player), '')
  var before = everlitPlayertestCount(player, shard)
  var rewards = entry.quest.getRewards().toArray()
  var claimedInfo = []
  for (var c = 0; c < rewards.length; c++) {
    var claimed = '?'
    try {
      claimed = data.isRewardClaimed(player.uuid, rewards[c])
    } catch (error) {
      claimed = '查不了'
    }
    claimedInfo.push(String(rewards[c].getClass().getSimpleName()) + ' 已领=' + claimed)
  }
  for (var r = 0; r < rewards.length; r++) {
    data.claimReward(player, rewards[r], false)
  }
  var after = everlitPlayertestCount(player, shard)
  everlitPlayertestRecord(label + (isFinal ? '领奖后没有多出碎片' : '领奖后多了一个灯塔碎片'), after == before + (isFinal ? 0 : 1), before + ' -> ' + after + '；领奖前：' + claimedInfo.join('，'))
  if (entry.field) {
    everlitPlayertestGroup('第一章收尾 ' + label, function () {
      everlitPlayertestChapterOneFinish(server, player, data, ids, label)
    })
  }
  // 复原
  server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + entry.id)
  var deps = entry.spec.get('deps')
  for (var d = 0; d < deps.size(); d++) {
    server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + everlitPlayertestStr(deps.get(d)))
  }
  var tribs = entry.spec.get('tributes')
  if (tribs != null) {
    for (var tr = 0; tr < tribs.size(); tr++) {
      server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + everlitPlayertestStr(tribs.get(tr).get(0)))
    }
  }
  var advs = entry.spec.get('advancement')
  for (var v = 0; v < advs.size(); v++) {
    server.runCommandSilent('advancement revoke ' + target + ' only ' + everlitPlayertestStr(advs.get(v)))
  }
  for (var w = 0; w < entry.wanted.length; w++) {
    server.runCommandSilent('clear ' + target + ' ' + entry.wanted[w].item)
  }
  player.stages.remove(stage)
  server.runCommandSilent('clear ' + target + ' ' + shard)
}

// 只在测试世界重现「醒来」奖励和混合原木入包。完成原木时的再检测不应把 4 个面包算成 8 个。
function everlitPlayertestWakeInventory(server, player, data, ids) {
  var listener = Java.loadClass('dev.ftb.mods.ftbquests.util.FTBQuestsInventoryListener')
  var empty = Java.loadClass('net.minecraft.world.item.ItemStack').EMPTY
  function quest(key) { return everlitPlayertestFindQuest(everlitPlayertestStr(ids.get(key))) }
  var wake = quest('ch0_wake')
  var food = quest('ch0_food')
  var wood = quest('ch0_wood')
  function amount(q) { return Number(data.getProgress(everlitPlayertestTasks(q)[0])) }
  function bread() { return everlitPlayertestCount(player, 'minecraft:bread') }
  function detail() {
    return '醒来=' + data.isCompleted(wake) + ' 原木=' + amount(wood) + '/' + data.isCompleted(wood) +
      ' 口粮=' + amount(food) + '/' + data.isCompleted(food) + ' 背包面包=' + bread()
  }
  function reset() {
    server.runCommandSilent('clear ' + everlitPlayertestTarget(player) + ' minecraft:bread')
    server.runCommandSilent('clear ' + everlitPlayertestTarget(player) + ' minecraft:torch')
    server.runCommandSilent('clear ' + everlitPlayertestTarget(player) + ' #minecraft:logs')
    var keys = ['ch0_food', 'ch0_wood', 'ch0_wake']
    for (var i = 0; i < keys.length; i++) {
      server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' reset ' + everlitPlayertestStr(ids.get(keys[i])))
    }
  }
  reset()
  try {
    // 允许提前累计持有数量，但任务打勾仍要求完成「醒来」。从实际奖励取得首批口粮。
    everlitPlayertestTasks(wake)[0].submitTask(data, player, empty)
    var rewards = wake.getRewards().toArray()
    for (var r = 0; r < rewards.length; r++) data.claimReward(player, rewards[r], false)
    listener.detect(player, empty, 0)
    everlitPlayertestRecord('醒火：勾选醒来领取火把与口粮', data.isCompleted(wake) &&
      everlitPlayertestCount(player, 'minecraft:torch') == 16 && bread() == 4 &&
      amount(food) == 4 && !data.isCompleted(food), detail())
    player.give(Item.of('minecraft:oak_log', 12))
    player.give(Item.of('minecraft:birch_log', 3))
    listener.detect(player, empty, 0)
    everlitPlayertestRecord('醒火：两种原木合计十五未完成', !data.isCompleted(wood) && amount(wood) == 15, detail())
    player.give(Item.of('minecraft:birch_log', 1))
    listener.detect(player, empty, 0)
    everlitPlayertestRecord('醒火：原木完成不重复计算口粮', data.isCompleted(wood) && !data.isCompleted(food) &&
      amount(wood) == 16 && amount(food) == 4 && bread() == 4, detail())
    player.give(Item.of('minecraft:bread', 4))
    listener.detect(player, empty, 0)
    everlitPlayertestRecord('醒火：八个面包完成且保留', data.isCompleted(food) &&
      amount(food) == 8 && bread() == 8, detail())
  } finally {
    reset()
  }
}

// 只在隔离测试档内授予进度、设置前置，不模拟打开页面或实际完成农事。
// 第一轮先达成四项进度，第二轮先完成两条支线的前置，再依次触发各项。
function everlitPlayertestWatch(server, player, data, ids, done) {
  var rows = [
    ['watch_camp', 'farmersdelight:main/place_campfire', '营火'],
    ['watch_market', 'minecraft:adventure/trade', '交易'],
    ['watch_garden', 'minecraft:husbandry/plant_seed', '播种'],
    ['watch_yard', 'minecraft:husbandry/breed_an_animal', '繁育']
  ]
  var gates = ['watch_bag', 'watch_return']
  var prerequisites = ['watch_bank', 'watch_tower', 'ch1_light']
  var samples = [['minecraft:bread', 8], ['minecraft:torch', 16],
    ['everlit:tech_core_ch1', 1], ['everlit:beacon_shard_ch1', 1]]
  var listener = Java.loadClass('dev.ftb.mods.ftbquests.util.FTBQuestsInventoryListener')
  var empty = Java.loadClass('net.minecraft.world.item.ItemStack').EMPTY
  function id(key) { return everlitPlayertestStr(ids.get(key)) }
  function setGate(key, action) {
    server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' ' + action + ' ' + id(key))
  }
  function grant(i) {
    server.runCommandSilent('advancement grant ' + everlitPlayertestTarget(player) + ' only ' + rows[i][1])
  }
  function clearWatch() {
    for (var s = 0; s < samples.length; s++) {
      server.runCommandSilent('clear ' + everlitPlayertestTarget(player) + ' ' + samples[s][0])
    }
    for (var i = rows.length - 1; i >= 0; i--) {
      server.runCommandSilent('advancement revoke ' + everlitPlayertestTarget(player) + ' only ' + rows[i][1])
      setGate(rows[i][0], 'reset')
    }
    for (var g = 0; g < gates.length; g++) setGate(gates[g], 'reset')
    for (var p = 0; p < prerequisites.length; p++) setGate(prerequisites[p], 'reset')
  }
  function openPaths(label) {
    // 直接把过夜包或回程的火设成已完成，不会经过 Quest.onCompleted 的后续检查。
    // 只预置再上一层。两项前置本身通过 FTB 的正常持有检测完成。
    for (var p = 0; p < prerequisites.length; p++) setGate(prerequisites[p], 'complete')
    for (var s = 0; s < samples.length; s++) {
      player.give(Item.of(samples[s][0], samples[s][1]))
      listener.detect(player, empty, 0)
    }
    var missing = []
    for (var g = 0; g < gates.length; g++) {
      if (!data.isCompleted(everlitPlayertestFindQuest(id(gates[g])))) missing.push(gates[g])
    }
    for (var n = 0; n < samples.length; n++) {
      if (everlitPlayertestCount(player, samples[n][0]) != samples[n][1]) missing.push(samples[n][0])
    }
    everlitPlayertestRecord('值夜簿：' + label + '持有达标且保留四样物品', !missing.length, missing.join('、'))
  }
  function checkRow(i, step, amount, complete, ready) {
    var q = everlitPlayertestFindQuest(id(rows[i][0]))
    var actual = Number(data.getProgress(everlitPlayertestTasks(q)[0]))
    var checked = data.isCompleted(q)
    var parent = i % 2 ? rows[i - 1][0] : gates[i / 2]
    var unlocked = data.isCompleted(everlitPlayertestFindQuest(id(parent)))
    everlitPlayertestRecord('值夜簿：' + rows[i][2] + step,
      actual == amount && checked == complete && unlocked == ready,
      '进度=' + actual + ' 完成=' + checked + ' 前置=' + unlocked)
  }
  function later(fn) {
    server.scheduleInTicks(60, function () {
      try { fn() } catch (error) {
        everlitPlayertestRecord('值夜簿：触发顺序检查', false, error)
        done()
      }
    })
  }
  function afterGate(i) {
    checkRow(i, '前置已齐仍需进度', 0, false, true)
    grant(i)
    later(function () {
      checkRow(i, '后达成自动完成', 1, true, true)
      if (i + 1 < rows.length) return afterGate(i + 1)
      clearWatch()
      done()
    })
  }
  clearWatch()
  for (var i = 0; i < rows.length; i++) grant(i)
  later(function () {
    for (var i = 0; i < rows.length; i++) checkRow(i, '提前达成只记进度', 1, false, false)
    openPaths('先达成进度，')
    later(function () {
      for (var i = 0; i < rows.length; i++) checkRow(i, '前置补齐自动完成', 1, true, true)
      clearWatch()
      openPaths('先满足前置，')
      afterGate(0)
    })
  })
}

// 一章一章地来：上一章检查完、复原以后，再开始下一章
function everlitPlayertestSubmitAll(server, player, done) {
  var expected = JsonIO.read('kubejs/exported/everlit/quests_expected.json')
  var light = expected == null ? null : expected.get('light')
  if (light == null) {
    everlitPlayertestRecord('真实上交：有“点灯”任务的清单', false, 'quests_expected.json 里没有 light')
    done()
    return
  }
  var ServerQuestFile = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile')
  var TeamData = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData')
  var file = ServerQuestFile.INSTANCE
  var data = TeamData.get(player)
  everlitPlayertestGroup('醒火背包', function () {
    everlitPlayertestWakeInventory(server, player, data, expected.get('ids'))
  })
  var keys = light.keySet().toArray()
  var list = []
  for (var k = 0; k < keys.length; k++) {
    var cases = light.get(String(keys[k]))
    for (var ci = 0; ci < cases.size(); ci++) {
      list.push({ key: String(keys[k]), spec: cases.get(ci) })
    }
  }
  list.sort(function (a, b) { return a.key == b.key ? 0 : (a.key < b.key ? -1 : 1) })
  everlitPlayertestSubmitStep(server, player, file, data, expected, light, list, 0, done)
}

function everlitPlayertestSubmitStep(server, player, file, data, expected, light, list, index, done) {
  if (index >= list.length) {
    var tested = 0
    for (var i = 0; i < EVERLIT_PLAYERTEST_SUBMIT.length; i++) {
      if (EVERLIT_PLAYERTEST_SUBMIT[i].key == 'ch1_light') tested++
    }
    var fieldCount = 0
    for (var f = 0; f < EVERLIT_PLAYERTEST_SUBMIT.length; f++) {
      if (EVERLIT_PLAYERTEST_SUBMIT[f].field) fieldCount++
    }
    everlitPlayertestRecord('首塔实点覆盖两个互补组合', fieldCount == 2, fieldCount + '/2')
    everlitPlayertestRecord('第一章实际交差 20 组，全部章节没有漏测', tested == 20 && EVERLIT_PLAYERTEST_SUBMIT.length == list.length, tested + ' / ' + list.length)
    everlitPlayertestWatch(server, player, data, expected.get('ids'), done)
    return
  }
  var key = list[index].key
  var id = everlitPlayertestStr(expected.get('ids').get(key))
  var quest = null
  var chapters = file.getAllChapters()
  for (var ci = 0; ci < chapters.size() && quest == null; ci++) {
    var quests = chapters.get(ci).getQuests()
    for (var qi = 0; qi < quests.size(); qi++) {
      if (String(quests.get(qi).getCodeString()) == id) {
        quest = quests.get(qi)
        break
      }
    }
  }
  if (quest == null) {
    everlitPlayertestRecord(key + ' 真实上交：找到任务', false, '没有编号 ' + id)
    everlitPlayertestSubmitStep(server, player, file, data, expected, light, list, index + 1, done)
    return
  }
  var route = everlitPlayertestStr(list[index].spec.get('route'))
  var field = key == 'ch1_light' && (route == 'artisan + nexus + builder' || route == 'arcane + expedition + harvest')
  // 两个互补组合只预置塔的部件任务，点火、点灯和维度放行都走正式脚本。
  if (field) {
    everlitPlayertestGroup('首塔实点 ' + route, function () {
      var ids = expected.get('ids')
      var keys = ['ch1_casing', 'ch1_lens', 'ch1_core', 'ch1_wick', 'ch0_brazier']
      for (var t = 0; t < keys.length; t++) {
        server.runCommandSilent('ftbquests change_progress ' + everlitPlayertestTarget(player) + ' complete ' + everlitPlayertestStr(ids.get(keys[t])))
      }
      var ignite = everlitPlayertestFindQuest(everlitPlayertestStr(ids.get('ch1_ignite')))
      everlitPlayertestRecord(route + '右键前点火尚未完成', !data.isCompleted(ignite) && data.canStartTasks(ignite), '')
      everlitPlayertestLight(server, player, 1, true)
    })
    server.scheduleInTicks(60, function () {
      everlitPlayertestGroup('检查首塔 ' + route, function () {
        var fire = everlitPlayertestFindQuest(everlitPlayertestStr(expected.get('ids').get('ch1_ignite')))
        everlitPlayertestRecord(route + '右键后点火自动完成', data.isCompleted(fire) && !data.isCompleted(quest), '')
      })
      everlitPlayertestSubmitContinue(server, player, file, data, expected, light, list, index, done, quest, id, key, true)
    })
    return
  }
  everlitPlayertestSubmitContinue(server, player, file, data, expected, light, list, index, done, quest, id, key, false)
}

// Let FTB update on its own. Two consecutive observations must agree before
// finishing early. At the 60-tick deadline the full assertions still run.
function everlitPlayertestWaitForSubmit(server, player, entry, finish) {
  if (!entry || entry.field) {
    server.scheduleInTicks(60, finish)
    return
  }
  var stage = 'everlit_lit_' + entry.key.split('_')[0]
  var elapsed = 0, seen = false
  function probe() {
    elapsed += 5
    if (elapsed < 60) {
      try {
        var ready = entry.advTasks.length > 0 && entry.data.isCompleted(entry.quest) && player.stages.has(stage)
        for (var i = 0; ready && i < entry.advTasks.length; i++) {
          ready = entry.data.isCompleted(entry.advTasks[i])
        }
        if (!seen || !ready) {
          seen = ready
          server.scheduleInTicks(5, probe)
          return
        }
      } catch (error) {
        everlitPlayertestRecord(entry.key + ' 真实上交：等待期间没有抛异常', false, error)
        server.scheduleInTicks(60 - elapsed, finish)
        return
      }
    }
    console.info('[everlit-ci] turn-in ' + entry.key + ' ticks=' + elapsed)
    finish()
  }
  server.scheduleInTicks(5, probe)
}

function everlitPlayertestSubmitContinue(server, player, file, data, expected, light, list, index, done, quest, id, key, field) {
  var before = EVERLIT_PLAYERTEST_SUBMIT.length
  try {
    everlitPlayertestSubmitStart(server, player, key, list[index].spec, id, quest, data, field)
  } catch (error) {
    everlitPlayertestRecord(key + ' 真实上交：第一段没有抛异常', false, error)
  }
  var entry = EVERLIT_PLAYERTEST_SUBMIT.length > before ? EVERLIT_PLAYERTEST_SUBMIT[before] : null
  everlitPlayertestWaitForSubmit(server, player, entry, function () {
    if (entry) {
      try {
        everlitPlayertestSubmitFinish(server, player, entry, expected.get('ids'))
      } catch (error) {
        everlitPlayertestRecord(key + ' 真实上交：第二段没有抛异常', false, error)
      }
    }
    everlitPlayertestWrite()
    server.scheduleInTicks(10, function () {
      everlitPlayertestSubmitStep(server, player, file, data, expected, light, list, index + 1, done)
    })
  })
}

// 登录阶段只固定位置。结构地图会同步搜索区块，每个服务端刻至多填一次新双箱。
// 其他玩家测试与这条队列独立，写完全部结果才能通知客户端。
var EVERLIT_PLAYERTEST_LEAF_STARTED = false
var EVERLIT_PLAYERTEST_LEAF_DONE = false

// 建造路线：在木桶上方三层空位里临时搭齐码头，验完原样拆掉。只占用整列都是空气的位置，不动场地里原有的东西。
// 水、灯柱和台阶在同一刻里放上又拆掉，水来不及流开。
function everlitPlayertestDock(server, player, level, x, y, z, visit) {
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var goal = server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'quay/2d'))
  var records = player.getAdvancements()
  var fixed = [level.getBlock(x - 1, y, z + 1), level.getBlock(x, y, z + 1)]
  var old = [String(fixed[0].id), String(fixed[1].id)]
  var brick = 'minecraft:stone_bricks'
  var slab = 'minecraft:stone_brick_slab'
  var fence = 'minecraft:oak_fence'
  // 每种柱子从下往上三格，各要几列。合计石砖 48、台阶 48、楼梯 24、栅栏 25，多一根栅栏用来单独验灯柱。
  var stacks = [[['minecraft:water', slab, 'minecraft:air'], 24], [[brick, slab, 'minecraft:air'], 24],
    [[brick, 'minecraft:air', 'minecraft:air'], 24], [['minecraft:stone_brick_stairs', 'minecraft:air', 'minecraft:air'], 7],
    [['minecraft:stone_brick_stairs', fence, 'minecraft:air'], 17], [[fence, fence, 'minecraft:lantern'], 4]]
  var placed = []
  var water = null
  var post = null
  var rails = []
  function sample(id) {
    var stack = level.getBlock(x, y, z).inventory.getStackInSlot(0)
    return String(stack.id) == id && stack.getCount() == 1
  }
  function outside(dx, dy, label) {
    var extra = level.getBlock(x + dx, y + dy, z)
    if (String(extra.id) != 'minecraft:air') throw Error('码头越界测试位置不空 ' + label)
    try {
      extra.set('minecraft:oak_fence')
      visit()
      everlitPlayertestRecord('建造路线 · ' + label + '不签收',
        String(extra.id) == 'minecraft:oak_fence' && !passed() && sample('minecraft:stone_bricks'), '')
    } finally {
      extra.set('minecraft:air')
    }
  }
  function passed() {
    return records.getOrStartProgress(goal).isDone()
  }
  try {
    fixed[0].set('minecraft:stonecutter')
    fixed[1].set('minecraft:lantern')
    server.runCommandSilent('item replace block ' + x + ' ' + y + ' ' + z + ' container.0 with minecraft:stone_bricks 1')
    visit()
    everlitPlayertestRecord('建造路线 · 没搭码头不签收', !passed(), '')
    for (var dx = -5; dx <= 5; dx++) {
      for (var dz = -5; dz <= 5; dz++) {
        if (stacks.length == 0) continue
        var column = []
        for (var dy = 2; dy <= 4; dy++) column.push(level.getBlock(x + dx, y + dy, z + dz))
        if (String(column[0].id) != 'minecraft:air' || String(column[1].id) != 'minecraft:air' ||
            String(column[2].id) != 'minecraft:air') continue
        for (var c = 0; c < 3; c++) {
          var id = stacks[0][0][c]
          if (id == 'minecraft:air') continue
          placed.push(column[c])
          column[c].set(id)
          if (id == 'minecraft:water') water = column[c]
          if (id == fence && String(stacks[0][0][0]) == 'minecraft:stone_brick_stairs' && rails.length < 2) rails.push(column[c])
          if (id == 'minecraft:lantern') post = column[0]
        }
        stacks[0][1]--
        if (stacks[0][1] == 0) stacks.shift()
      }
    }
    var ready = stacks.length == 0 && water != null && post != null
    if (ready) water.set('minecraft:air')
    visit()
    everlitPlayertestRecord('建造路线 · 少一块架在水上的台阶不签收', ready && !passed(), '占用 ' + placed.length + ' 格')
    if (ready) water.set('minecraft:water')
    if (ready) post.set('minecraft:air')
    visit()
    everlitPlayertestRecord('建造路线 · 灯柱只有一格高不签收', ready && !passed(), '')
    if (ready) post.set(fence)
    // 场地里有 25 根栅栏，拿掉两根剩 23。两次在界外各补一根，分别越过水平和高度边界，避免把拒签归因于样品错误。
    for (var r = 0; r < rails.length; r++) rails[r].set('minecraft:air')
    visit()
    everlitPlayertestRecord('建造路线 · 少一根栅栏不签收', ready && rails.length == 2 && !passed(), '')
    outside(-6, 2, '栅栏横向隔六格')
    outside(-4, 5, '栅栏在上方第五格')
    for (var k = 0; k < rails.length; k++) rails[k].set(fence)
    var replace = 'item replace block ' + x + ' ' + y + ' ' + z + ' container.0 with '
    server.runCommandSilent(replace + 'minecraft:cobblestone 1')
    visit()
    everlitPlayertestRecord('建造路线 · 搭齐但样品错误不签收', !passed() && sample('minecraft:cobblestone'), '')
    server.runCommandSilent(replace + 'minecraft:stone_bricks 1')
    visit()
    everlitPlayertestRecord('建造路线 · 搭齐后签收并保留码头和样品', passed() && ready && String(post.id) == fence &&
      sample('minecraft:stone_bricks'), '')
    if (ready) water.set('minecraft:air')
    visit()
    everlitPlayertestRecord('建造路线 · 签收过的码头改动后仍算通过', passed(), '')
  } finally {
    // 从上往下拆，灯笼和栅栏不会先失去支撑。
    for (var i = placed.length - 1; i >= 0; i--) placed[i].set('minecraft:air')
    fixed[0].set(old[0])
    fixed[1].set(old[1])
    server.runCommandSilent('advancement revoke ' + everlitPlayertestTarget(player) + ' only everlit:quay/2d')
  }
}

function everlitPlayertestLeaves(server, level, x, y, z) {
  if (EVERLIT_PLAYERTEST_LEAF_STARTED) throw Error('散页抽样重复启动')
  EVERLIT_PLAYERTEST_LEAF_STARTED = true
  var leaves = global.everlitLeaves
  var total = leaves.length
  var index = 0
  var last = server.getTickCount()
  everlitPlayertestRecord('八十张散页的战利品表', total == 80, total)
  function sampleNext() {
    var tick = server.getTickCount()
    if (tick <= last || index >= total) throw Error('散页抽样时序异常 '+ index)
    last = tick
    var leaf = leaves[index++]
    var name = '散页入箱 ' + leaf.table
    var start = Date.now()
    try {
      var sample = everlitPlayertestLeaf(server, level, x, y, z, leaf)
      sample.tick = tick
      sample.ms = Date.now() - start
      everlitPlayertestRecord(name, sample.dirty == 0 && sample.inserted > 0 && sample.count == 1, JSON.stringify(sample))
    } catch (error) {
      // 不重抽。坏表记失败，其余表仍需留下实测记录。
      everlitPlayertestRecord(name, false, String(error))
    }
    if (index < total) server.scheduleInTicks(1, sampleNext)
    else EVERLIT_PLAYERTEST_LEAF_DONE = index == 80
    if (index == total || index % 10 == 0) everlitPlayertestWrite()
  }
  if (total > 0) server.scheduleInTicks(2, sampleNext)
}

var EVERLIT_PLAYERTEST_QUESTBOOK_DONE = false
var EVERLIT_PLAYERTEST_SUBMIT_DONE = false

function everlitPlayertestWrite() {
  try {
    var finished = EVERLIT_PLAYERTEST_QUESTBOOK_DONE && EVERLIT_PLAYERTEST_SUBMIT_DONE && EVERLIT_PLAYERTEST_LEAF_DONE
    JsonIO.write('kubejs/exported/everlit/selftest_player.json', { finished: finished, questbook_done: EVERLIT_PLAYERTEST_QUESTBOOK_DONE, submit_done: EVERLIT_PLAYERTEST_SUBMIT_DONE,
      leaf_done: EVERLIT_PLAYERTEST_LEAF_DONE, results: EVERLIT_PLAYERTEST_RESULTS })
    // 仅在文件写入后通知界面。完成标志只代表记录齐备，断言由 inspect_client.py 逐项检查。
    global.everlitCiPlayerCount = EVERLIT_PLAYERTEST_RESULTS.length
    global.everlitCiPlayertestDone = finished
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
    everlitPlayertestRecord('记录：任务书测试在第 ' + attempt + ' 次尝试跑完', true, '')
  } catch (error) {
    everlitPlayertestRecord(last ? '任务书测试没有抛异常' : '记录：任务书测试第 ' + attempt + ' 次尝试没跑完，稍后重试', last ? false : true, error)
  }
  everlitPlayertestWrite()
  console.info('[everlit-ci] playertest questbook attempt ' + attempt + ': done=' + EVERLIT_PLAYERTEST_QUESTBOOK_DONE)
}

// CI 临时单人档。用真实 FTB 队伍、Forge 模拟成员和实际登录玩家检验成员边界。
// 出发记录用服务器账本注入，不声称有两个远程客户端实际飞过星际航线。
function everlitPlayertestParty(server, player) {
  var FTB = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI')
  var TeamData = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData')
  var Factory = Java.loadClass('net.minecraftforge.common.util.FakePlayerFactory')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var manager = FTB.api().getManager()
  var level = server.getLevel('minecraft:overworld')
  var fake = Factory.getMinecraft(level)
  var account = global.everlitAccountId(fake)
  var uuid = Java.loadClass('java.util.UUID').fromString(account)
  var bank = server.persistentData
  var report = everlitPlayertestRecord
  var api = global.everlitBeacon
  var pos = { x: 128, y: 298, z: 128 }
  var dim = 'minecraft:overworld'
  var old = player.getOffhandItem().copy()
  var team = null
  var personalKey = global.everlitPerks.reach[0]
  // Rhino 在 finally 中看不到 try 块内声明的局部变量。
  var hadNode = player.stages.has(personalKey)
  var withPerk = null
  var personalStages = [personalKey, 'everlit_lit_ch1'].filter(function (key) { return !player.stages.has(key) })
  var ids = JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('ids')
  var file = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile').INSTANCE
  var artisan = everlitPlayertestFindQuest(everlitPlayertestStr(ids.get('master_artisan_pay')))
  var personalData = TeamData.get(player)
  var original = []
  var target = everlitPlayertestTarget(player)
  var token = 'everlit:guild_coin_artisan'
  function progress(key, action) {
    server.runCommandSilent('ftbquests change_progress ' + target + ' ' + action + ' ' + everlitPlayertestStr(ids.get(key)))
  }
  var reach = player.getAttribute(Java.loadClass('net.minecraftforge.common.ForgeMod').BLOCK_REACH.get())
  var prefix = 'everlit_freight_ch6_freight_2_'
  var before = player.stages.has('everlit_lit_final')
  var had = player.stages.has('everlit_lit_ch5')
  var list = api.register(server, dim, pos.x, pos.y, pos.z)
  var tower = list[list.length - 1]
  tower.lit = true
  tower.level = 8
  var test = { player: player, block: pos, server: server, level: level, item: Item.of('minecraft:chain') }
  function hold(id, n) { player.setItemInHand(Hand.OFF_HAND, Item.of(id, n)) }
  try {
    player.stages.add('everlit_lit_final')
    hold('minecraft:air', 0)
    api.gridUse(test)
    report('未组队不能绑定公用灯油', !tower.grid && !global.everlitParty(player), '')
    manager.playerLoggedIn(null, uuid, 'EverlitCourier')
    // 仅在重建的 CI 档备好前置与八枚币，节点本身走 FTB 实际扣款与奖励。
    var setup = ['ch1_light', 'master_artisan_desk']
    setup.forEach(function (key) {
      if (!personalData.isCompleted(everlitPlayertestFindQuest(everlitPlayertestStr(ids.get(key))))) {
        original.unshift(key)
        progress(key, 'complete')
      }
    })
    if (!player.stages.has('everlit_lit_ch1')) player.stages.add('everlit_lit_ch1')
    global.everlitPerkTest.refresh(player, false)
    var withoutPerk = reach.getValue()
    var coins = everlitPlayertestCount(player, token)
    player.give(Item.of(token, 8))
    var task = everlitPlayertestTasks(artisan)[0]
    var empty = Java.loadClass('net.minecraft.world.item.ItemStack').EMPTY
    file.withPlayerContext(player, function () { task.submitTask(personalData, player, empty) })
    var reward = artisan.getRewards().get(0)
    personalData.claimReward(player, reward, false)
    global.everlitPerkTest.refresh(player, false)
    withPerk = reach.getValue()
    report('上交八枚工匠币领取熟手后本人触及距离增加半格', !hadNode && personalData.isCompleted(artisan) &&
      !reward.isTeamReward() && player.stages.has(personalKey) && everlitPlayertestCount(player, token) == coins &&
      Math.abs(withPerk - withoutPerk - 0.5) < 0.00001, withoutPerk + ' -> ' + withPerk)
    team = manager.createPartyTeam(player, 'EverlitHarborTest', null, null)
    global.everlitPerkTest.refresh(player, false)
    report('组队保留个人精通和触及距离', player.stages.has(personalKey) && reach.getValue() == withPerk, reach.getValue())
    var party = global.everlitParty(player)
    report('FTB 队长身份及个人账户隔离', party.owner && party.id != global.everlitAccountId(player) && !party.has(account), party.id)
    var key = 'everlit_oil_party_' + party.id + '_harvest'
    var personal = 'everlit_oil_' + global.everlitAccountId(player) + '_harvest'
    var balance = bank.getInt(personal)
    api.gridUse(test)
    report('队长接上队伍油路', tower.grid == 'party_' + party.id, tower.grid)
    hold('everlit:kindling_harvest_t2', 2)
    api.gridUse(test)
    report('公用入账不碰个人储备', bank.getInt(key) == 2 && bank.getInt(personal) == balance && player.getOffhandItem().getCount() == 1, bank.getInt(key))
    report('接收塔只扣公用储备', api.gridDraw(server, tower, api.now(server)) && bank.getInt(key) == 1 && bank.getInt(personal) == balance, '')
    var desk = prefix + 'team_' + party.id
    bank.putString(desk, account)
    bank.putString(prefix + 'book_' + account, desk)
    player.stages.add('everlit_lit_ch5')
    hold('ad_astra:mars_sand', 17)
    server.runCommandSilent('advancement revoke ' + everlitPlayertestTarget(player) + ' only everlit:freight/ch6_freight_2_load')
    server.runCommandSilent('advancement revoke ' + everlitPlayertestTarget(player) + ' only everlit:freight/ch6_freight_2_land')
    report('非成员登记无效且不扣货', global.everlitFreightVisit(test) == 'wrong' && player.getOffhandItem().getCount() == 17, '')
    team.join(fake)
    var courier = global.everlitParty(fake)
    report('两名 FTB 成员共享同一队伍', courier.id == party.id && !courier.owner && courier.has(global.everlitAccountId(player)), courier.id)
    report('两人读取同一任务进度', String(TeamData.get(fake).getTeamId()) == String(TeamData.get(player).getTeamId()), '')
    var Compound = Java.loadClass('net.minecraft.nbt.CompoundTag')
    var prior = new Compound()
    var sample = '3CEC670DDAC9A33E'
    prior.putLong(account.replace(/-/g, '') + ':' + sample, 1234567)
    var records = TeamData.get(player)
    var migrated = global.everlitMigrateClaims(player, records, prior)
    var receipts = records.serializeNBT().getCompound('claimed_rewards')
    var nil = '00000000000000000000000000000000:'
    report('原个人一次性收据折为队伍收据', migrated == 1 && Number(receipts.getLong(nil + sample)) == 1234567, migrated + ' / ' + sample)
    report('同一收据不会二次迁移', global.everlitMigrateClaims(player, records, prior) == 0, '')
    var result = global.everlitFreightVisit(test)
    report('同队接力只扣一次货', result == 'land' && player.getOffhandItem().getCount() == 1 &&
      String(bank.getString(desk)) == 'closed' && bank.getBoolean(prefix + 'paid_' + account), result)
    hold('ad_astra:mars_sand', 16)
    report('接力后重复交付不扣货', global.everlitFreightVisit(test) == 'done' && player.getOffhandItem().getCount() == 16, '')
    team.leave(uuid)
    report('离队立即失去队伍权限', !global.everlitParty(player).has(account) && !global.everlitParty(fake), '')
    hold('minecraft:air', 0)
    api.gridUse(test)
    report('队长解除接收不清空余额', !tower.grid && bank.getInt(key) == 1, '')
    bank.remove(key)
    bank.remove(desk)
    bank.remove(prefix + 'book_' + account)
    bank.remove(prefix + 'paid_' + account)
    bank.remove(prefix + 'paid_' + global.everlitAccountId(player))
  } finally {
    if (!before) player.stages.remove('everlit_lit_final')
    if (!had) player.stages.remove('everlit_lit_ch5')
    player.setItemInHand(Hand.OFF_HAND, old)
    api.unregister(server, dim, pos.x, pos.y, pos.z)
    if (team != null && team.getMembers().contains(uuid)) team.leave(uuid)
    if (team != null && team.getMembers().contains(player.uuid)) team.leave(player.uuid)
    global.everlitPerkTest.refresh(player, false)
    report('退队保留个人精通和触及距离', !global.everlitParty(player) &&
      player.stages.has(personalKey) && reach.getValue() == withPerk, reach.getValue())
    // 读取玩家实际序列化结果。此处不写回，也不把序列化当作断线重登。
    var Compound = Java.loadClass('net.minecraft.nbt.CompoundTag')
    var tags = player.saveWithoutId(new Compound()).getList('Tags', 8)
    var recorded = false
    for (var ti = 0; ti < tags.size(); ti++) if (String(tags.getString(ti)) == personalKey) recorded = true
    report('退队后玩家存档仍含熟手标记', recorded, personalKey)
    if (!hadNode) progress('master_artisan_pay', 'reset')
    original.forEach(function (key) { progress(key, 'reset') })
    personalStages.forEach(function (key) { player.stages.remove(key) })
    global.everlitPerkTest.refresh(player, false)
  }
}


// Keep the original level and integer centre even if the player moves.
function everlitPlayertestBoothSite(player) {
  var level = player.level
  var x = Math.floor(player.x), y = Math.floor(player.y), z = Math.floor(player.z)
  return {level: level, x: x, y: y, z: z, key: String(level.dimension) + ' ' + [x, y, z].join(',')}
}

function everlitPlayertestBoothEnd(player, origin) {
  everlitPlayertestRecord('交差结束 · 玩家存活', player.isAlive(), '')
  var current = everlitPlayertestBoothSite(player)
  everlitPlayertestRecord('交差结束 · 玩家仍在原维度原位', origin.key == current.key, origin.key + ' -> ' + current.key)
  try {
    var checked = everlitPlayertestBooth(origin, false)
    everlitPlayertestRecord('交差结束 · 原测试间完整', true, checked)
  } catch (error) {
    everlitPlayertestRecord('交差结束 · 原测试间完整', false, error)
  }
}

// 仅用于每次重建的客户端测试世界。先搭建测试间，交差结束后在同一处复查。
// 沿海出生时先封外壁再排水。死亡重生会使排队的回调仍引用已死亡的玩家。
function everlitPlayertestBooth(player, build) {
  var level = player.level
  var x = Math.floor(player.x)
  var y = Math.floor(player.y)
  var z = Math.floor(player.z)
  var bad = 0
  for (var pass = 0; pass < 2; pass++) {
    for (var dx = -2; dx <= 2; dx++) {
      for (var dz = -2; dz <= 2; dz++) {
        for (var dy = -1; dy <= 3; dy++) {
          var wall = Math.abs(dx) == 2 || Math.abs(dz) == 2 || dy == -1 || dy == 3
          if (wall != (pass == 0)) continue
          var id = !wall ? 'minecraft:air' : dy == -1 ? 'minecraft:sea_lantern' : 'minecraft:glass'
          var block = level.getBlock(x + dx, y + dy, z + dz)
          if (build) block.set(id)
          if (String(level.getBlock(x + dx, y + dy, z + dz).id) != id) bad++
        }
      }
    }
  }
  if (bad) throw new Error('交差测试间有 ' + bad + ' 格不符')
  return x + ',' + y + ',' + z
}

// 只在自测的一次性主世界使用。出生点可能不在勘察表内，不能因此跳过成功登记。
// 请原版 BiomeManager 选出脚下实际采样的那一个群系格（不是简单地把坐标除以四）。
// 临时把该格换成另一个勘察点，走完真实 Forge 事件立即还原，不移动玩家。
function everlitPlayertestSurveySite(server, level, registry, pos, before, target, action) {
  if (String(level.dimension) != 'minecraft:overworld' || before == target) throw Error('勘察测试地点异常')
  function biome(holder) { return String(registry.getKey(holder.value())) }
  var cell = ''
  var picked = level.getBiomeManager().withDifferentSource(function (x, y, z) {
    if (cell) throw Error('勘察测试选中了多个群系格')
    cell = [x * 4, y * 4, z * 4].join(' ')
    return level.getNoiseBiome(x, y, z)
  }).getBiome(pos)
  if (!cell || biome(picked) != before) throw Error('无法确定勘察测试的原群系')
  function replace(from, to) {
    return server.runCommandSilent('fillbiome ' + cell + ' ' + cell + ' ' + to + ' replace ' + from) == 1
  }
  try {
    if (!replace(before, target) || biome(level.getBiome(pos)) != target) throw Error('勘察测试群系未就绪')
    action()
  } finally {
    var restored = replace(target, before)
    everlitPlayertestRecord('实地勘察 · 复原交差间群系', restored && biome(level.getBiome(pos)) == before,
      before + ' → ' + target + ' → ' + before)
  }
}

function everlitPlayertestSurveys(server, player) {
  var registries = Java.loadClass('net.minecraft.core.registries.Registries')
  var registry = server.registryAccess().registryOrThrow(registries.BIOME)
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Hooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var level = player.level
  var biome = String(registry.getKey(level.getBiome(player.blockPosition()).value()))
  var rule = global.everlitSurveys[biome]
  var here = rule && rule.dimension == String(level.dimension)
  var main = player.getMainHandItem().copy()
  var off = player.getOffhandItem().copy()
  var shift = player.isShiftKeyDown()
  var records = player.getAdvancements()
  var checks = 0, allowed = 0
  var errors = global.everlitHookErrors['实地勘察'] || 0
  function entry(r) {
    return server.getAdvancements().getAdvancement(new Resource('everlit', 'survey/' + r.key))
  }
  function done(r) { return records.getOrStartProgress(entry(r)).isDone() }
  function look() {
    checks++
    if (Hooks.onItemRightClick(player, Hand.MAIN_HAND) == null) allowed++
  }
  function checkSite(site, caption) {
    var label = caption == biome ? '实地勘察 · ' : '实地勘察 · 临时群系 · '
    if (done(site)) throw Error('该勘察点在举镜前已经登记')
    try {
      player.setItemInHand(Hand.OFF_HAND, Item.of(site.sample))
      player.setShiftKeyDown(false)
      look()
      everlitPlayertestRecord(label + '普通观察不登记', !done(site), caption)
      player.setShiftKeyDown(true)
      look()
      var first = done(site)
      look()
      var retained = String(player.getOffhandItem().id) == site.sample && player.getOffhandItem().getCount() == 1
      var scope = player.getMainHandItem()
      everlitPlayertestRecord(label + '原地登记与复查，保留两手物品',
        first && done(site) && retained && String(scope.id) == 'minecraft:spyglass' && scope.getCount() == 1, caption)
    } finally {
      if (done(site)) records.revoke(entry(site), 'record')
    }
  }
  var target = biome == 'minecraft:plains' ? 'minecraft:forest' : 'minecraft:plains'
  var other = global.everlitSurveys[target]
  try {
    player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:spyglass'))
    player.setItemInHand(Hand.OFF_HAND, Item.of(other.sample))
    player.setShiftKeyDown(true)
    look()
    everlitPlayertestRecord('实地勘察 · 带着别处的用品不能登记任一处',
      !done(other) && (!here || !done(rule)), biome)
    if (here) checkSite(rule, biome)
    everlitPlayertestSurveySite(server, level, registry, player.blockPosition(), biome, target, function () {
      checkSite(other, '临时群系 ' + target)
    })
    everlitPlayertestRecord('实地勘察 · 不取消望远镜使用且回调无异常',
      allowed == checks && (global.everlitHookErrors['实地勘察'] || 0) == errors, biome + ' ' + allowed + '/' + checks)
  } finally {
    player.setShiftKeyDown(shift)
    player.setItemInHand(Hand.MAIN_HAND, main)
    player.setItemInHand(Hand.OFF_HAND, off)
  }
}

// 只给一次性测试世界构造实体。跳过寻找、喂养和等待，调用游戏的繁殖结算、驯服或互动入口。
// 照料和装桶走 interactOn。照料还需按原版网络处理器的顺序，把交互前物品交给成功互动判定。
function everlitPlayertestPasture(server, player) {
  var rows = JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('pasture')
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Triggers = Java.loadClass('net.minecraft.advancements.CriteriaTriggers')
  var progress = player.getAdvancements()
  var level = player.level
  var held = player.getMainHandItem().copy()
  var groups = {breed: [], tame: [], care: [], bucket: []}
  function value(row, key) { return everlitPlayertestStr(row.get(key)) }
  function done(row) {
    var entry = server.getAdvancements().getAdvancement(new Resource(value(row, 'adv')))
    return progress.getOrStartProgress(entry).isDone()
  }
  function create(id) {
    var mob = level.createEntity(id)
    mob.setPos(player.x, player.y, player.z)
    return mob
  }
  function breed(id, row) {
    var hybrid = id == 'minecraft:mule'
    var parent = create(hybrid ? 'minecraft:horse' : id)
    var mate = create(hybrid ? 'minecraft:donkey' : id)
    var child = value(row, 'match') == 'parents' ? null : create(id)
    if (child) child.setBaby(true)
    if (!child) {
      Triggers.BRED_ANIMALS.trigger(player, parent, create('minecraft:cow'), null)
      if (done(row)) return '双亲物种不一致却登记'
    }
    parent.setInLove(player)
    parent.finalizeSpawnChildFromBreeding(level, mate, child)
    return ''
  }
  function tame(id) {
    var mob = create(id)
    if (id == 'minecraft:horse' || id == 'minecraft:donkey' || id == 'minecraft:llama') mob.tameWithName(player)
    else mob.tame(player)
    return ''
  }
  function interact(id, row, capture) {
    var mob = create(id)
    var item = value(row, 'item')
    if (capture) {
      player.setItemInHand(Hand.MAIN_HAND, Item.of(item))
      if (done(row)) return '持有装好的桶却登记'
    } else {
      Triggers.PLAYER_INTERACTED_WITH_ENTITY.trigger(player, Item.of('minecraft:stick'), mob)
      if (done(row)) return '拿错工具却登记'
      if (id == 'minecraft:donkey') mob.setTamed(true)
      if (id == 'minecraft:iron_golem') mob.setHealth(10)
    }
    var before = Item.of(capture ? 'minecraft:water_bucket' : item)
    player.setItemInHand(Hand.MAIN_HAND, before.copy())
    var result = player.interactOn(mob, Hand.MAIN_HAND)
    if (!result.consumesAction()) return '互动未成功 ' + result
    var after = String(player.getMainHandItem().id)
    if (capture) {
      if (after != item || !mob.isRemoved()) return '活体未正确装桶 ' + after
    } else {
      if (id == 'minecraft:cow' && after != 'minecraft:milk_bucket') return '未挤到奶 ' + after
      if (id == 'minecraft:mooshroom' && after != 'minecraft:mushroom_stew') return '未盛出汤 ' + after
      if (id == 'minecraft:donkey' && !mob.hasChest()) return '未挂箱'
      if (id == 'minecraft:pig' && !mob.isSaddled()) return '未上鞍'
      if (id == 'minecraft:sheep' && !mob.isSheared()) return '未剪毛'
      if (id == 'minecraft:iron_golem' && mob.getHealth() <= 10) return '未修复'
      Triggers.PLAYER_INTERACTED_WITH_ENTITY.trigger(player, before, mob)
    }
    return ''
  }
  function check(row, kind, id) {
    if (done(row)) return '开始前已登记'
    var error = kind == 'breed' ? breed(id, row) : kind == 'tame' ? tame(id) : interact(id, row, kind == 'bucket')
    return error || (done(row) ? '' : '完成后没有登记')
  }
  function report(kind, title, count) {
    var entries = groups[kind]
    var bad = entries.filter(function (line) { return line != '' })
    everlitPlayertestRecord('牧场与水族箱 · ' + title, entries.length == count && !bad.length,
      (entries.length - bad.length) + '/' + count + ' ' + bad.join(', '))
  }
  try {
    for (var i = 0; i < rows.size(); i++) {
      var row = rows.get(i)
      var kind = value(row, 'kind')
      var id = value(row, 'entity')
      try {
        var reason = check(row, kind, id)
        groups[kind].push(reason ? id + ' ' + reason : '')
      } catch (problem) {
        groups[kind].push(id + ' ' + problem)
      }
    }
    report('breed', '繁殖结算及双亲检查', 24)
    report('tame', '驯服登记', 6)
    report('care', '照料交互与错误工具', 6)
    report('bucket', '活体装桶和持有反例', 12)
  } finally {
    player.setItemInHand(Hand.MAIN_HAND, held)
  }
}

// 在一次性测试世界的最后执行。使用预置成品调用物品完成使用的逻辑，
// 不走指令授予进度。不会检查长按时长、饥饿门槛或上游收集过程。
function everlitPlayertestTasting(server, player) {
  var list = JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('tasting')
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var progress = player.getAdvancements()
  var held = player.getMainHandItem().copy()
  var bad = []
  function done(row) {
    var id = new Resource(everlitPlayertestStr(row.get('adv')))
    return progress.getOrStartProgress(server.getAdvancements().getAdvancement(id)).isDone()
  }
  function taste(id, row) {
    var stack = Item.of(id)
    var action = String(stack.getUseAnimation())
    if (action != 'EAT' && action != 'DRINK') return '不可食用 ' + action
    player.setItemInHand(Hand.MAIN_HAND, stack)
    if (done(row)) return '进食前已登记'
    stack.finishUsingItem(player.level, player)
    return done(row) ? '' : '进食后未登记'
  }
  try {
    var first = list.get(0)
    player.setItemInHand(Hand.MAIN_HAND, Item.of(everlitPlayertestStr(first.get('food'))))
    everlitPlayertestRecord('旅途食单 · 拿到成品不算吃完', !done(first), '')
    var apple = Item.of('minecraft:apple')
    player.setItemInHand(Hand.MAIN_HAND, apple)
    apple.finishUsingItem(player.level, player)
    everlitPlayertestRecord('旅途食单 · 吃普通苹果不记其他菜', !done(first), '')
    for (var i = 0; i < list.size(); i++) {
      var row = list.get(i)
      var id = everlitPlayertestStr(row.get('food'))
      try {
        var problem = taste(id, row)
        if (problem) bad.push(id + ' ' + problem)
      } catch (error) {
        bad.push(id + ' ' + error)
      }
    }
    everlitPlayertestRecord('旅途食单 · 逐份吃完登记', list.size() == 112 && !bad.length,
      (list.size() - bad.length) + '/' + list.size() + ' ' + bad.join(', '))
  } finally {
    player.setItemInHand(Hand.MAIN_HAND, held)
  }
}

PlayerEvents.loggedIn(function (event) {
  // 附加的两次登录只用于检查切档。不重复写第一世界的完整自测结果。
  var extra = global.everlitCiExtraWorld
  if (extra === 'EverlitProbeB' || extra === 'EverlitProbeC') {
    if (global.everlitCiPlayertestDone !== true || String(event.server.getWorldData().getLevelName()) != extra) {
      throw Error('world probe login before completion or in unexpected level')
    }
    console.info('[everlit-ci] extra login ' + extra)
    return
  }
  global.everlitCiPlayertestDone = false
  global.everlitCiPlayerCount = 0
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
  var booth
  server.scheduleInTicks(1, function () {
    everlitPlayertestGroup('交差测试间', function () {
      booth = everlitPlayertestBoothSite(player)
      var centre = everlitPlayertestBooth(booth, true)
      everlitPlayertestRecord('临时世界交差起点已隔水', true, centre)
    })
  })
  // 任务书要等队伍数据就绪。登录当下先试一次，不行就隔一会儿再试。
  // 全部结束后把 global.everlitCiPlayertestDone 设成 true；界面脚本看到它才让客户端退出。
  everlitPlayertestQuestbookAttempt(server, player, 1, false)
  server.scheduleInTicks(10, function () { everlitPlayertestQuestbookAttempt(server, player, 2, false) })
  server.scheduleInTicks(40, function () { everlitPlayertestQuestbookAttempt(server, player, 3, false) })
  server.scheduleInTicks(100, function () {
    everlitPlayertestGroup('游玩时间', function () { everlitPlayertestClock(player) })
    everlitPlayertestQuestbookAttempt(server, player, 4, true)
  })
  // 指令那一段跑完、复原以后，再一章一章地走一遍真实上交；全部结束才让客户端退出
  server.scheduleInTicks(140, function () {
    everlitPlayertestGroup('旅人档', function () { everlitPlayertestTraveler(server, player) })
    try {
      everlitPlayertestSubmitAll(server, player, function () {
        everlitPlayertestGroup('交差结束', function () {
          everlitPlayertestBoothEnd(player, booth)
        })
        everlitPlayertestGroup('多人协作', function () { everlitPlayertestParty(server, player) })
        everlitPlayertestGroup('实地勘察', function () { everlitPlayertestSurveys(server, player) })
        everlitPlayertestGroup('牧场与水族箱', function () { everlitPlayertestPasture(server, player) })
        everlitPlayertestRecovery(server, player, function () {
          everlitPlayertestSalvage(server, player, function () {
            everlitPlayertestReply(server, player, function () {
              everlitPlayertestOar(server, player, function () {
                everlitPlayertestSeed(server, player, function () {
                  everlitPlayertestWool(server, player, function () {
                    everlitPlayertestLatch(server, player, function () {
                      everlitPlayertestFieldwork(server, player, function () {
                        // 蜜蜂汤可能让玩家飘浮 800 刻。所有现场都已清理后再试吃，避免影响距离判定。
                        everlitPlayertestGroup('旅途食单', function () { everlitPlayertestTasting(server, player) })
                        EVERLIT_PLAYERTEST_SUBMIT_DONE = true
                        everlitPlayertestWrite()
                      })
                    })
                  })
                })
              })
            })
          })
        })
      })
    } catch (error) {
      everlitPlayertestRecord('真实上交没有抛异常', false, error)
      EVERLIT_PLAYERTEST_SUBMIT_DONE = true
      everlitPlayertestWrite()
    }
  })
})

// Disposable CI world only. Exercise the same ticket controls as clock-on-barrel.
// Blocks, account ownership and starting materials are fixture inputs. Generation and smelting are real.
function everlitPlayertestRecovery(server, player, done) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Hands = Java.loadClass('net.minecraft.world.InteractionHand')
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var level = player.level
  var target = everlitPlayertestTarget(player)
  var px = player.getX(), py = player.getY(), pz = player.getZ()
  var x = Math.floor(px) + 5, y = 286, z = Math.floor(pz)
  var stage = 'everlit_lit_ch5', had = player.stages.has(stage)
  var hand = player.getMainHandItem().copy(), off = player.getOffhandItem().copy()
  var placed = [], stopped = false, moved = false, phase = '', begin = server.getTickCount()
  var desk, a, b, c, g
  var ticket = 'everlit_recovery_v1_' + global.everlitAccountId(player)
  function note(label, ok, detail) {
    console.info('[recovery] ' + label + ' ok=' + ok + ' ' + detail)
    everlitPlayertestRecord('复产 · ' + label, ok, detail)
    if (!ok) throw Error(label + ' ' + detail)
    everlitPlayertestWrite()
  }
  function place(dx,dy,dz,id) {
    var coords = (x+dx) + ' ' + (y+dy) + ' ' + (z+dz)
    if (String(level.getBlock(x+dx,y+dy,z+dz).id) != 'minecraft:air' ||
        server.runCommandSilent('setblock ' + coords + ' ' + id) != 1) throw Error('no room for ' + id)
    placed.push(coords)
    return level.getBlockEntity(new Pos(x+dx,y+dy,z+dz))
  }
  function machine(dx,dz,id) {
    place(dx,-1,dz,'minecraft:stone')
    var tile = place(dx,0,dz,id)
    tile.getSecurity().setOwnerUUID(player.uuid)
    return tile
  }
  function input(tile,id,n) {
    var slot = tile.getInventorySlots(null).get(0)
    if (!slot.getStack().isEmpty()) throw Error('slot occupied')
    slot.setStack(Item.of('minecraft:' + id,n))
  }
  function fuel() {
    var slot = g.getInventorySlots(null).get(0)
    if (!slot.getStack().isEmpty()) throw Error('fuel slot occupied')
    slot.setStack(Item.of('mekanism:bio_fuel'))
  }
  function visit(id,n) {
    player.setItemInHand(Hands.OFF_HAND,Item.of('minecraft:' + (id || 'air'), n || 1))
    return global.everlitRecoveryVisit({player:player,server:server,block:desk})
  }
  function finish(err) {
    if (stopped) return
    stopped = true
    if (err) {
      console.info('[recovery] failure ' + phase + ' ' + err)
      everlitPlayertestRecord('复产 · 整班走完',false,phase+' '+err)
    }
    everlitPlayertestGroup('复产清理', function () {
      server.persistentData.remove(ticket)
      if (!had) player.stages.remove(stage)
      player.setItemInHand(Hands.MAIN_HAND,hand)
      player.setItemInHand(Hands.OFF_HAND,off)
      if (moved) server.runCommandSilent('tp ' + target + ' ' + px.toFixed(5) + ' ' + py.toFixed(5) + ' ' + pz.toFixed(5))
      for (var j = placed.length - 1; j >= 0; j--) {
        if (!server.runCommandSilent('setblock ' + placed[j] + ' minecraft:air')) throw Error('cleanup '+j)
      }
    })
    done()
  }
  function check() {
    if (stopped) return
    try {
      var s = global.everlitRecoveryRead(server, player)
      var now = server.getTickCount() - begin
      if (!s || s.phase == 'fault' || now > 3600) throw Error('state at '+now+' '+JSON.stringify(s && [s.phase,s.elapsed]))
      if (!s.job) {
        if (phase == 'fuel1' && now >= 225) {
          note('首班实物启动', visit() == 'running' && visit() == 'running','one timer')
          phase = 'base'
        } else if (phase == 'base' && s.phase == 'second') {
          note('首件留样',b.getInventorySlots(null).get(1).getStack().getCount() == 1,'glass=1')
          input(a,'gravel',1)
          if (visit() != 'running') throw Error('outage')
          phase = 'empty'
        } else if (phase == 'empty' && s.phase == 'choose_empty') {
          note('空炉先得电', visit('coal') == 'running','slow order')
          phase = 'jam'
        } else if (phase == 'jam' && s.phase == 'stock') {
          note('空炉实等供料',s.emptyTime >= 650 && s.emptyTime <= 680,'ticks='+s.emptyTime)
          input(a,'gravel',1)
          input(b,'sand',64)
          note('堵料只移整组',visit('sand',63)=='need_stock' && player.getOffhandItem().getCount()==63 &&
            visit('sand',64)=='running' && player.getOffhandItem().isEmpty(),'63 rejected, 64 moved')
          phase = 'full'
        } else if (phase == 'full' && s.phase == 'choose_full') {
          if (visit('coal') != 'running') throw Error('branch')
          phase = 'unload'
        } else if (phase == 'unload' && s.phase == 'unload') {
          var left = a.getInventorySlots(null).get(1), right = b.getInventorySlots(null).get(0)
          note('同样先熔炼，库存改变用时',s.fullTime>=450 && s.fullTime<=480 &&
            left.getStack().getCount()==64 && right.getStack().getCount()==64,'empty='+s.emptyTime+' full='+s.fullTime)
          left.setEmpty()
          right.setEmpty()
          input(a,'gravel',1)
          if (visit() != 'running') throw Error('partial')
          phase = 'short'
        } else if (phase == 'short' && s.phase == 'fuel') {
          note('短供实停',a.getOperatingTicks() == 30 && visit()=='fuel','30/200')
          fuel()
          beginFuel = now
          phase = 'fuel2'
        } else if (phase == 'fuel2' && now - beginFuel >= 225) {
          if (visit() != 'running') throw Error('resume')
          phase = 'sign'
        } else if (phase == 'sign' && s.phase == 'sign') {
          note('补余量、回充与一次交班',visit()=='closed' && visit()=='done' && visit('paper')=='done' &&
            b.getInventorySlots(null).get(1).getStack().getCount()==4,'glass=4')
          var keys = 'desk charge baseline dark pass empty buffer jam clear stall resume reserve close'.split(' ')
          var seen = 0
          for (var i = 0; i < keys.length; i++) {
            var proof = server.getAdvancements().getAdvancement(new Loc('everlit','recovery/'+keys[i]))
            if (proof && player.getAdvancements().getOrStartProgress(proof).isDone()) seen++
          }
          note('本人逐项验收',seen==keys.length,'records='+seen)
          finish(null)
          return
        }
      }
      server.scheduleInTicks(5,check)
    } catch (e) { finish(e) }
  }
  var beginFuel = 0
  try {
    if (server.persistentData.contains(ticket)) throw Error('fixture not fresh')
    place(0,0,0,'minecraft:barrel')
    desk = level.getBlock(x,y,z)
    a = machine(-2,0,'mekanism:crusher')
    b = machine(2,0,'mekanism:energized_smelter')
    c = machine(0,-2,'mekanism:basic_energy_cube')
    g = machine(0,2,'mekanismgenerators:bio_generator')
    moved = true
    if (!server.runCommandSilent('tp '+target+' '+(x+0.5)+' '+(y+1)+' '+(z+0.5))) throw Error('move')
    player.setItemInHand(Hands.MAIN_HAND,Item.of('minecraft:clock'))
    if (!had) {
      note('第五灯门槛',visit()=='locked','locked')
      player.stages.add(stage)
    }
    note('认领四机',visit()=='load','bound')
    input(a,'gravel',1)
    fuel()
    phase='fuel1'
    begin = server.getTickCount()
    server.scheduleInTicks(5,check)
  } catch (e) { finish(e) }
}

// Disposable single-player fixture. Only positioning the swimmer and moving to/from the
// tank use commands. The hull makes both crossings under its own in-game acceleration.
function everlitPlayertestSalvage(server, player, done) {
  var level = player.level
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var hand = Hand.MAIN_HAND
  var held = player.getMainHandItem().copy(), spare = player.getOffhandItem().copy()
  var air = player.getAirSupply(), stage = 'everlit_lit_ch4', had = player.stages.has(stage)
  var px = player.getX(), py = player.getY(), pz = player.getZ()
  var x = Math.floor(px) + 6, y = 293, z = Math.floor(pz) - 22
  var data = server.persistentData, ticket = 'everlit_salvage_v1_' + global.everlitAccountId(player)
  var vessel = null, age = 0, ended = false, built = false, moved = false, owns = false
  var target = everlitPlayertestTarget(player), barrel, bed, previous = '', startZ, peak = 0, reboard = 0
  var proof = 'port bottle hull light away deep dive sample cargo inlet home land mend ready close'.split(' ')
  var progress = player.getAdvancements()
  function entry(k) {
    return server.getAdvancements().getAdvancement(new Loc('everlit','salvage/' + k))
  }
  function expect(title, ok, detail) {
    everlitPlayertestRecord('打捞 · ' + title, ok, detail)
    console.info('[salvage] ' + title + ' ok=' + ok + ' ' + detail)
    if (!ok) throw Error(title + ' ' + detail)
    everlitPlayertestWrite()
  }
  function xyz(dx, dy, dz) { return (x + dx) + ' ' + (y + dy) + ' ' + (z + dz) }
  function block(dx, dy, dz) { return level.getBlock(x + dx, y + dy, z + dz) }
  function boats() {
    var list = level.getEntities(), found = []
    for (var i = 0; i < list.size(); i++) {
      var e = list.get(i)
      if (String(e.type) == 'alexscaves:submarine' && Math.abs(e.getX() - x) < 3 && Math.abs(e.getY() - y) < 4 && Math.abs(e.getZ() - z) < 3) found.push(e)
    }
    return found
  }
  function aboard() {
    var vehicle = player.getVehicle()
    return vehicle != null && String(vehicle.uuid) == String(vessel.uuid) &&
      vessel.getPassengers().size() == 1 && String(vessel.getPassengers().get(0).uuid) == String(player.uuid)
  }
  function use(id, count) {
    player.setItemInHand(hand, Item.of(id, count))
    player.interactOn(vessel, hand)
  }
  function visit(b) {
    return global.everlitSalvageVisit({player:player,server:server,block:b || barrel})
  }
  function off(id) { player.setItemInHand(Hand.OFF_HAND,Item.of('minecraft:' + id)) }
  function position(dx,dy,dz) {
    if (!server.runCommandSilent('tp ' + target + ' ' + xyz(dx,dy,dz))) throw Error('test station')
    moved = true
  }
  function clean() {
    if (vessel != null) {
      if (player.getVehicle() != null) player.stopRiding()
      vessel.discard()
    }
    player.setItemInHand(hand,held)
    player.setItemInHand(Hand.OFF_HAND,spare)
    if (moved) server.runCommandSilent('tp ' + target + ' ' + px.toFixed(5) + ' ' + py.toFixed(5) + ' ' + pz.toFixed(5))
    player.setAirSupply(air)
    if (built) server.runCommandSilent('fill ' + xyz(-4,-4,-5) + ' ' + xyz(4,12,54) + ' minecraft:air')
    if (owns) {
      data.remove(ticket)
      if (!had) player.stages.remove(stage)
      for (var j = 0; j < proof.length; j++) {
        var a = entry(proof[j])
        if (progress.getOrStartProgress(a).isDone()) progress.revoke(a,'record')
      }
    }
    expect('恢复玩家、拆除试验池', player.isAlive() && player.getVehicle() == null &&
      Math.abs(player.getY() - py) < 0.1 && !data.contains(ticket) && String(block(0,0,0).id) == 'minecraft:air','ticks=' + age)
  }
  function finish(problem) {
    if (ended) return
    ended = true
    if (problem) {
      everlitPlayertestRecord('打捞 · 全程完成',false,String(problem))
      console.info('[salvage] failed ' + problem)
    }
    everlitPlayertestGroup('打捞清理',clean)
    done()
  }
  function board() {
    var cargo = player.getMainHandItem().copy()
    player.setItemInHand(hand,Item.of('minecraft:air'))
    player.interactOn(vessel,hand)
    player.setItemInHand(hand,cargo)
    if (!aboard()) throw Error('failed to reboard')
  }
  function step() {
    if (ended) return
    try {
      age++
      var s = global.everlitSalvageRead(server,player)
      var dz = vessel.getZ() - startZ
      if (dz > peak) peak = dz
      if (!s || age > 620 || !vessel.isAlive() || !player.isAlive()) throw Error('voyage t='+age+' state='+(s && s.phase)+' z='+dz)
      if (s.phase != previous) {
        previous = s.phase
        expect('进度 ' + s.phase, progress.getOrStartProgress(entry(s.phase)).isDone(),
          'tick='+age+' z='+dz.toFixed(2)+' wet='+vessel.getWaterHeight())
      }
      if (s.phase == 'hull') {
        if (s.hull != String(vessel.uuid) || !aboard()) throw Error('pilot mismatch')
        if (!vessel.areLightsOn()) vessel.onKeyPacket(player,2)
      } else if (s.phase == 'light' || s.phase == 'away') {
        vessel.setAcceleration(dz < 43 ? 0.43 : 0)
      } else if (s.phase == 'deep' && aboard()) {
        expect('实航到达深水',peak >= 40 && s.dwell >= 4,'peak='+peak)
        vessel.setAcceleration(0)
        player.stopRiding()
        reboard = age + 70
        var iz = Math.floor(vessel.getZ()) - z
        bed = block(2,-2,iz)
        bed.set('minecraft:clay')
        bed = block(2,-2,iz)
        position(2,-1,iz)
      } else if (s.phase == 'dive') {
        off('copper_ingot')
        expect('不收错件',visit(bed)=='kit' && String(player.getOffhandItem().id)=='minecraft:copper_ingot','no charge')
        off('glass_bottle')
        expect('离艇封样',visit(bed)=='sample' && player.getMainHandItem().nbt != null &&
          player.getOffhandItem().nbt != null,'both marked')
      } else if ((s.phase == 'sample' || s.phase == 'mend') && !aboard() && age >= reboard) {
        board()
      } else if (s.phase == 'cargo' || s.phase == 'inlet') {
        vessel.setAcceleration(-0.25)
      } else if (s.phase == 'home' && dz > 1.5) {
        vessel.setAcceleration(-0.20)
      } else if (s.phase == 'home') {
        vessel.setAcceleration(0)
        player.stopRiding()
        position(2,0,0)
        var signed = player.getOffhandItem().copy()
        off('glass_bottle')
        expect('空瓶不能冒领',visit()=='cargo_missing' && player.getOffhandItem().nbt == null,'kept')
        player.setItemInHand(Hand.OFF_HAND,signed)
        expect('同艇交回样本',visit()=='land' && player.getOffhandItem().nbt == null && visit()=='copper','separated')
        off('copper_ingot')
        expect('修钩扣一铜',visit()=='mend' && player.getOffhandItem().isEmpty(),'spent=1')
        off('glass_bottle')
        reboard = age + 70
      } else if (s.phase == 'ready') {
        player.stopRiding()
        position(2,0,0)
        expect('整备只收一次',visit()=='close' && visit()=='done' && player.getMainHandItem().nbt == null,'peak='+peak)
        for (var r = 0; r < proof.length; r++) {
          if (!progress.getOrStartProgress(entry(proof[r])).isDone()) throw Error('missed '+proof[r])
        }
        expect('全部航次回执',proof.length==15,'receipts='+proof.length)
        finish(null)
        return
      }
      server.scheduleInTicks(1,step)
    } catch (e) { finish(e) }
  }
  try {
    if (player.getVehicle() != null || data.contains(ticket) || player.isCreative()) throw Error('invalid starting fixture')
    for (var r = 0; r < proof.length; r++) {
      if (progress.getOrStartProgress(entry(proof[r])).isDone()) throw Error('voyage already recorded')
    }
    owns = true
    for (var a = -4; a <= 4; a++) for (var b = -4; b <= 12; b++) for (var c = -5; c <= 54; c++) {
      if (String(block(a,b,c).id) != 'minecraft:air') throw Error('test site occupied')
    }
    built = true
    server.runCommandSilent('fill ' + xyz(-4,-4,-5) + ' ' + xyz(4,12,54) + ' minecraft:glass hollow')
    server.runCommandSilent('fill ' + xyz(-3,-3,-4) + ' ' + xyz(3,11,53) + ' minecraft:water')
    var glass = 'alexscaves:depth_glass', copper = 'minecraft:copper_block'
    var n = 0, panes = 0
    for (var a1 = -1; a1 <= 1; a1++) for (var b1 = -1; b1 <= 1; b1++) for (var c1 = -1; c1 <= 1; c1++) {
      if (a1 == 0 && b1 == 0 && c1 == 0) continue
      var front = c1 == 1 && b1 >= 0
      block(a1, b1, c1).set(front ? glass : copper)
      if (front) panes++
      else n++
    }
    block(-1, 1, 1).set('minecraft:water')
    block(0, 0, 0).set('alexscaves:enigmatic_engine')
    var engine = level.getBlockEntity(new Pos(x, y, z))
    expect('少一块观察窗不组装', !engine.attemptAssembly() && !boats().length, 'glass=5')
    block(1, -1, -1).set('minecraft:water')
    block(-1, 1, 1).set(glass)
    expect('缺一块船壳不组装', !engine.attemptAssembly() && !boats().length, 'hull=19')
    block(1, -1, -1).set(copper)
    if (level.getBlockEntity(new Pos(x, y, z)) != null) engine.attemptAssembly()
    var found = boats()
    if (found.length == 1) vessel = found[0]
    var remains = 0
    for (var a2 = -1; a2 <= 1; a2++) for (var b2 = -1; b2 <= 1; b2++) for (var c2 = -1; c2 <= 1; c2++) {
      var id = String(block(a2, b2, c2).id)
      if (id != 'minecraft:air' && id != 'minecraft:water') remains++
    }
    expect('引擎生成一艇并消耗全结构', vessel != null && n == 20 && panes == 6 && !remains, 'entities=' + found.length + ' left=' + remains)
    server.runCommandSilent('fill ' + xyz(-1, -1, -1) + ' ' + xyz(1, 1, 1) + ' minecraft:water')
    block(3,0,0).set('minecraft:barrel')
    barrel = block(3,0,0)
    position(2,0,0)
    player.setItemInHand(hand,Item.of('minecraft:tripwire_hook'))
    off('air')
    if (!had) {
      expect('第四灯门槛',visit()=='locked','locked')
      player.stages.add(stage)
    }
    expect('登记岸站',visit()=='port','waterfront')
    off('glass_bottle')
    expect('查验取样瓶',visit()=='bottle','kit')
    vessel.setDamageLevel(4)
    use('minecraft:iron_ingot', 1)
    expect('四级损坏拒载且铁锭无效', !aboard() && vessel.getDamageLevel() == 4 && player.getMainHandItem().getCount() == 1, 'damage=4')
    use('minecraft:copper_ingot', 4)
    expect('一锭修一级', !aboard() && vessel.getDamageLevel() == 3 && player.getMainHandItem().getCount() == 3, '4->3')
    for (var k = 0; k < 3; k++) player.interactOn(vessel, hand)
    expect('再修三级消耗三枚铜锭', vessel.getDamageLevel() == 0 && player.getMainHandItem().isEmpty(), '3->0')
    player.interactOn(vessel, hand)
    expect('交互登艇与乘员互认', aboard(), 'damage=' + vessel.getDamageLevel())
    player.setItemInHand(hand,Item.of('minecraft:tripwire_hook'))
    startZ = vessel.getZ()
    server.scheduleInTicks(1,step)
  } catch (e) { finish(e) }
}

// 一次性客户端测试世界。预置空中灯台和终章首页；开关照原版更新，四张卡必须自己入账。
function everlitPlayertestReply(server, player, done) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Dir = Java.loadClass('net.minecraft.core.Direction')
  var Hooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(player)
  var ids = JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('ids')
  var level = player.level, target = everlitPlayertestTarget(player)
  var px = player.getX(), py = player.getY(), pz = player.getZ(), yaw = player.getYRot(), pitch = player.getXRot()
  var main = player.getMainHandItem().copy(), off = player.getOffhandItem().copy(), shift = player.isShiftKeyDown()
  var stages = ['lamp','flashes','steady','shore'], progress = player.getAdvancements()
  var x, y, z = Math.floor(pz), placed = [], moved = false, owned = false, started = false, tick = 0
  function check(label, good, detail) {
    everlitPlayertestRecord('回信 · ' + label, good, detail)
    if (!good) throw Error(label + ' ' + detail)
  }
  function id(key) { return everlitPlayertestStr(ids.get(key)) }
  function complete(key) { return team.isCompleted(everlitPlayertestFindQuest(id(key))) }
  function entry(part) {
    return server.getAdvancements().getAdvancement(new Loc('everlit', 'replylight/' + part))
  }
  function has(part) { return progress.getOrStartProgress(entry(part)).isDone() }
  function spot(dx,dy,dz) { return new Pos(x+dx,y+dy,z+dz) }
  function vacant() {
    for (var i = 0; i <= 21; i++) {
      for (var h = -2; h <= 1; h++) {
        var pos = spot(0,h,i)
        if (!level.isLoaded(pos) || !level.getBlockState(pos).isAir()) return false
      }
    }
    return level.isLoaded(spot(1,0,0)) && level.getBlockState(spot(1,0,0)).isAir()
  }
  function choose() {
    for (var a = 0; a < 4; a++) {
      x = Math.floor(px) + [8,-8,12,-12][a]
      for (y = 316; y >= 300; y -= 4) if (vacant()) return
    }
    throw Error('no clear sightline for reply light')
  }
  function put(dx,dy,dz,kind) {
    var at = [x+dx,y+dy,z+dz].join(' ')
    if (server.runCommandSilent('setblock ' + at + ' minecraft:' + kind) != 1) throw Error('place ' + kind)
    placed.push(at)
  }
  function stand(dz) {
    if (!server.runCommandSilent('tp ' + target + ' ' + (x+0.5) + ' ' + (y-1) + ' ' + (z+dz+0.5) + ' 180 0')) {
      throw Error('sightline ' + dz)
    }
    moved = true
  }
  function use(dx,dy,paper) {
    var pos = spot(dx,dy,0)
    var hit = new Hit(new Vec(x+dx+0.5,y+dy+0.5,z+1), Dir.SOUTH, pos, false)
    var event = Hooks.onRightClickBlock(player, Hand.MAIN_HAND, pos, hit)
    if (!paper) {
      if (event.isCanceled()) throw Error('blocked control')
      level.getBlockState(pos).use(level, player, Hand.MAIN_HAND, hit)
    }
  }
  function lit(dx,dy) {
    return String(level.getBlock(spot(dx,dy,0)).properties.get(dx || dy ? 'powered' : 'lit')) == 'true'
  }
  function sight() {
    player.setYRot(180)
    player.setXRot(0)
    if (!player.isUsingItem()) player.getMainHandItem().use(level, player, Hand.MAIN_HAND)
  }
  function clean() {
    player.stopUsingItem()
    player.setShiftKeyDown(shift)
    player.setItemInHand(Hand.MAIN_HAND,main)
    player.setItemInHand(Hand.OFF_HAND,off)
    if (moved) server.runCommandSilent('tp ' + target + ' ' + [px,py,pz,yaw,pitch].join(' '))
    for (var i = placed.length - 1; i >= 0; i--) server.runCommandSilent('setblock ' + placed[i] + ' minecraft:air')
    if (owned) {
      for (var j = stages.length - 1; j >= 0; j--) {
        var s = stages[j]
        if (has(s)) progress.revoke(entry(s),'record')
        if (complete('final_reply_' + s)) server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + id('final_reply_' + s))
      }
    }
    if (started) server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + id('final_start'))
    check('撤场并回到原位', moved && vacant() && player.isAlive() && Math.abs(player.getX()-px) < 0.1 &&
      Math.abs(player.getY()-py) < 0.1 && Math.abs(player.getZ()-pz) < 0.1, 'ticks=' + tick)
  }
  function finish(error) {
    if (error) everlitPlayertestRecord('回信 · 信号测试完成', false, error)
    everlitPlayertestGroup('回信清理', clean)
    done()
  }
  function step() {
    try {
      tick++
      if (tick == 5 || tick == 32) use(0,1,false)
      if (tick == 10 || tick == 37) {
        check(tick == 10 ? '第一次短闪' : '第二次短闪', lit(0,0) && lit(0,1) && !lit(1,0) && !has('flashes'), tick)
      }
      if (tick == 31) check('只闪一次不入账', !lit(0,0) && !lit(0,1) && !has('flashes'), tick)
      if (tick == 59) {
        check('两次熄灭后入账', !lit(0,0) && !lit(0,1) && has('flashes') && !has('steady'), tick)
        use(1,0,false)
      }
      if (tick == 96) check('拉杆未满两秒', lit(1,0) && lit(0,0) && !has('steady'), tick)
      if (tick == 104) {
        check('同灯常亮两秒', lit(1,0) && lit(0,0) && has('steady') && !has('shore'), tick)
        player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:spyglass'))
        sight()
      }
      if (tick == 109) {
        sight()
        check('近处举镜不算', player.isUsingItem() && !has('shore'), tick)
        player.stopUsingItem()
        stand(20)
      }
      if (tick >= 112 && tick <= 118) sight()
      if (tick == 119) {
        sight()
        check('二十格外举镜收到回信', has('shore') && player.isUsingItem() &&
          String(player.getUseItem().id) == 'minecraft:spyglass' && lit(0,0), tick)
        player.stopUsingItem()
      }
      if (tick == 145) {
        var found = 0
        for (var i = 0; i < stages.length; i++) if (has(stages[i]) && complete('final_reply_' + stages[i])) found++
        check('任务书自动记满四张', found == 4, found + '/4')
        return finish(null)
      }
      server.scheduleInTicks(1,step)
    } catch (err) { finish(err) }
  }
  try {
    for (var i = 0; i < stages.length; i++) {
      if (has(stages[i]) || complete('final_reply_' + stages[i])) throw Error('prior receipt ' + stages[i])
    }
    owned = true
    choose()
    put(0,-2,2,'stone')
    put(0,-2,20,'stone')
    put(0,0,0,'redstone_lamp')
    put(0,1,0,'stone_button[face=floor,facing=south,powered=false]')
    put(1,0,0,'lever[face=wall,facing=east,powered=false]')
    if (!complete('final_start')) {
      started = true
      server.runCommandSilent('ftbquests change_progress ' + target + ' complete ' + id('final_start'))
    }
    stand(2)
    player.setShiftKeyDown(true)
    player.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:paper'))
    player.setItemInHand(Hand.OFF_HAND,Item.of('minecraft:air'))
    use(0,0,true)
    check('终章登记暗灯不耗纸', complete('final_start') && has('lamp') && !lit(0,0) &&
      String(player.getMainHandItem().id) == 'minecraft:paper' && player.getMainHandItem().getCount() == 1, 'Y=' + y)
    player.setShiftKeyDown(false)
    player.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:air'))
    server.scheduleInTicks(1,step)
  } catch (err) { finish(err) }
}

// 仅在一次性集成服中预置水道、木船与两项前置。两程由客户端送前进输入，服务端核对原船和任务进度。
function everlitPlayertestOar(server, player, done) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Boat = Java.loadClass('net.minecraft.world.entity.vehicle.Boat')
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Dir = Java.loadClass('net.minecraft.core.Direction')
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Use = Java.loadClass('net.minecraft.world.item.context.UseOnContext')
  var Hooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(player)
  var ids = JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('ids')
  var level = player.level, target = everlitPlayertestTarget(player), progress = player.getAdvancements()
  var px = player.getX(), py = player.getY(), pz = player.getZ(), yaw = player.getYRot(), pitch = player.getXRot()
  var main = player.getMainHandItem().copy(), off = player.getOffhandItem().copy(), shift = player.isShiftKeyDown()
  var stages = ['lamp','away','bank','home'], reset = [], owned = false, built = false, moved = false
  var x, y, z = Math.floor(pz), tick = 0, leg = 'wait', since = 0, vessel = null, start, peak = 0, ended = false
  function check(label, good, detail) {
    everlitPlayertestRecord('初航 · ' + label, good, detail)
    if (!good) throw Error(label + ' ' + detail)
  }
  function id(key) { return everlitPlayertestStr(ids.get(key)) }
  function complete(key) { return team.isCompleted(everlitPlayertestFindQuest(id(key))) }
  function entry(part) { return server.getAdvancements().getAdvancement(new Loc('everlit','firstoar/' + part)) }
  function has(part) { return progress.getOrStartProgress(entry(part)).isDone() }
  function spot(a,b,c) { return new Pos(x+a,y+b,z+c) }
  function xyz(a,b,c) { return [x+a,y+b,z+c].join(' ') }
  function vacant() {
    for (var a = -2; a <= 2; a++) for (var c = 0; c <= 23; c++) for (var b = -1; b <= 3; b++) {
      var at = spot(a,b,c)
      if (!level.isLoaded(at) || !level.getBlockState(at).isAir()) return false
    }
    return true
  }
  function choose() {
    for (var n = 0; n < 4; n++) {
      x = Math.floor(px) + [7,-7,12,-12][n]
      for (y = 315; y >= 300; y -= 5) if (vacant()) return
    }
    throw Error('no clear site for first boat')
  }
  function stand(c) {
    if (!server.runCommandSilent('tp ' + target + ' ' + [x+2.5,y+1,z+c+0.5,90,0].join(' '))) throw Error('bank ' + c)
    moved = true
  }
  function hand(item) { player.setItemInHand(Hand.MAIN_HAND,Item.of('minecraft:' + item)) }
  function board() {
    hand('air')
    player.interactOn(vessel,Hand.MAIN_HAND)
    return player.getVehicle() && String(player.getVehicle().uuid) == start &&
      vessel.getControllingPassenger() && String(vessel.getControllingPassenger().uuid) == String(player.uuid)
  }
  function clean() {
    if (player.getVehicle()) player.stopRiding()
    if (vessel && vessel.isAlive()) vessel.discard()
    player.setShiftKeyDown(shift)
    player.setItemInHand(Hand.MAIN_HAND,main)
    player.setItemInHand(Hand.OFF_HAND,off)
    if (moved) server.runCommandSilent('tp ' + target + ' ' + [px,py,pz,yaw,pitch].join(' '))
    if (built) server.runCommandSilent('fill ' + xyz(-2,-1,0) + ' ' + xyz(2,1,23) + ' minecraft:air')
    if (owned) {
      for (var j = stages.length - 1; j >= 0; j--) {
        var s = stages[j]
        if (has(s)) progress.revoke(entry(s),'record')
        if (complete('ch0_oar_' + s)) server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + id('ch0_oar_' + s))
      }
      for (var k = reset.length-1; k >= 0; k--) server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + id(reset[k]))
    }
    check('撤船撤池回到原位', moved && vacant() && player.isAlive() && !player.getVehicle() &&
      Math.abs(player.x-px) < 0.1 && Math.abs(player.y-py) < 0.1 && Math.abs(player.z-pz) < 0.1, 'ticks=' + tick)
  }
  function finish(error) {
    if (ended) return
    ended = true
    if (error) everlitPlayertestRecord('初航 · 完成往返', false, String(error))
    everlitPlayertestGroup('初航清理', clean)
    done()
  }
  function step() {
    if (ended) return
    try {
      tick++
      var dz = vessel.getZ() - z - 0.5
      peak = Math.max(peak, dz)
      if (tick > 400 || !player.isAlive() || !vessel.isAlive()) {
        throw Error(leg + ' t=' + tick + ' dz=' + dz + ' peak=' + peak + ' paddle=' + vessel.getPaddleState(0) +
          ' aboard=' + !!player.getVehicle() + ' wet=' + level.isWaterAt(vessel.blockPosition()) + ' yaw=' + vessel.getYRot())
      }
      if (leg == 'wait' && tick == 10) {
        check('从灯旁登船掌舵', board(), 'front')
      } else if (leg == 'wait' && tick == 24) {
        check('静止不算离岸', !has('away') && dz < 5, 'still')
        vessel.setCustomName(Text.of('everlit_ci_oar_out'))
        leg = 'out'
      } else if (leg == 'out' && dz >= 19 && has('away')) {
        check('划到十六格外', !has('bank') && player.getVehicle() && String(player.getVehicle().uuid) == start, 'z=' + dz.toFixed(2))
        vessel.setCustomName(Text.of('everlit_ci_oar_stop'))
        player.stopRiding()
        stand(20)
        leg = 'land'
        since = tick
      } else if (leg == 'land' && tick-since == 20) {
        hand('torch')
        var hit = new Hit(new Vec(x+2.5,y+1,z+19.5), Dir.UP, spot(2,0,19), false)
        player.getMainHandItem().useOn(new Use(player,Hand.MAIN_HAND,hit))
        check('上岸亲手插火把', !player.getVehicle() && !player.isInWater() &&
          String(level.getBlock(spot(2,1,19)).id) == 'minecraft:torch' && player.getMainHandItem().isEmpty(), 'torch=1')
      } else if (leg == 'land' && tick-since == 25) {
        check('落地后第二盏入账', has('bank') && !has('home'), 'bank')
        check('重新登上原船', board(), 'same')
        vessel.setCustomName(Text.of('everlit_ci_oar_back'))
        leg = 'back'
      } else if (leg == 'back' && has('home')) {
        check('原船循灯返航', dz <= 6 && peak >= 19 && player.getVehicle() &&
          String(player.getVehicle().uuid) == start, 'z=' + dz.toFixed(2))
        vessel.setCustomName(Text.of('everlit_ci_oar_stop'))
        leg = 'verify'
        since = tick
      } else if (leg == 'verify' && tick-since == 30) {
        var found = 0
        for (var i = 0; i < stages.length; i++) if (has(stages[i]) && complete('ch0_oar_' + stages[i])) found++
        check('任务书自动记满四张', found == 4, found + '/4')
        return finish(null)
      }
      server.scheduleInTicks(1,step)
    } catch (error) { finish(error) }
  }
  try {
    if (player.getVehicle() || player.isCreative() || player.isSpectator()) throw Error('invalid starting player')
    for (var i = 0; i < stages.length; i++) {
      if (has(stages[i]) || complete('ch0_oar_' + stages[i])) throw Error('prior receipt ' + stages[i])
    }
    owned = true
    choose()
    built = true
    server.runCommandSilent('fill ' + xyz(-2,-1,0) + ' ' + xyz(2,0,23) + ' minecraft:stone')
    // 高空水道可能在冷群系结冰。只照亮临时水槽，防止随机冻结把船卡住。
    server.runCommandSilent('fill ' + xyz(-1,-1,1) + ' ' + xyz(1,-1,22) + ' minecraft:sea_lantern')
    server.runCommandSilent('fill ' + xyz(-1,0,1) + ' ' + xyz(1,0,22) + ' minecraft:water')
    server.runCommandSilent('setblock ' + xyz(2,1,1) + ' minecraft:torch')
    var pre = ['ch0_wake','ch0_wood']
    for (var n = 0; n < pre.length; n++) if (!complete(pre[n])) {
      reset.push(pre[n])
      server.runCommandSilent('ftbquests change_progress ' + target + ' complete ' + id(pre[n]))
    }
    stand(2)
    player.setShiftKeyDown(true)
    player.setItemInHand(Hand.OFF_HAND,Item.of('minecraft:air'))
    hand('stick')
    var lamp = spot(2,1,1)
    Hooks.onRightClickBlock(player, Hand.MAIN_HAND, lamp,
      new Hit(new Vec(x+2.5,y+1.5,z+2), Dir.SOUTH, lamp, false))
    check('原木后登记岸灯不耗木棍', complete('ch0_wood') && has('lamp') &&
      String(player.getMainHandItem().id) == 'minecraft:stick' && player.getMainHandItem().getCount() == 1, 'Y=' + y)
    player.setShiftKeyDown(false)
    vessel = new Boat(level,x+0.5,y+0.6,z+2.5)
    start = String(vessel.uuid)
    if (!level.addFreshEntity(vessel)) throw Error('test boat spawn')
    server.scheduleInTicks(1,step)
  } catch (error) { finish(error) }
}

// 只读观察测试玩家按丢弃键后产生的原实体与拾取请求。离线单元测试没有物品事件总线。
var everlitSeedTestDrop = null
if (typeof ItemEvents != 'undefined') {
  ItemEvents.dropped('minecraft:wheat_seeds', function (event) {
    var d = everlitSeedTestDrop
    if (d && !d.grain && String(event.player.uuid) == d.player) d.grain = event.itemEntity
  })
  ItemEvents.canPickUp('minecraft:wheat_seeds', function (event) {
    var d = everlitSeedTestDrop
    if (d && d.grain && String(event.player.uuid) == d.player && String(event.itemEntity.uuid) == String(d.grain.uuid)) d.contacts++
  })
}

// 仅一次性集成服。预置沟、工具与起点，用单个水源自然成流。只移动测试玩家，不碰漂流中的种子。
function everlitPlayertestSeed(server, player, done) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Dir = Java.loadClass('net.minecraft.core.Direction')
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Use = Java.loadClass('net.minecraft.world.item.context.UseOnContext')
  var Hooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(player)
  var ids = JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('ids')
  var level = player.level, target = everlitPlayertestTarget(player), progress = player.getAdvancements()
  var px = player.getX(), py = player.getY(), pz = player.getZ(), yaw = player.getYRot(), pitch = player.getXRot()
  var inv = player.getInventory(), saved = [], off = player.getOffhandItem().copy(), shift = player.isShiftKeyDown()
  var stages = ['channel','launch','catch','sow'], owned = false, built = false, moved = false, reset = false
  var x, y, z = Math.floor(pz), tick = 0, leg = 'fill', since = 0, grain = null, peak = 0, ended = false
  var bankY = 0, entryY = 1, walked = 0, entered = false, overlaps = 0, marker, probe = {player:String(player.uuid), grain:null, contacts:0}
  var seed = 'minecraft:wheat_seeds', original = everlitPlayertestCount(player, seed), before
  function check(label, good, detail) {
    everlitPlayertestRecord('送种 · ' + label, good, detail)
    if (!good) throw Error(label + ' ' + detail)
  }
  function id(key) { return everlitPlayertestStr(ids.get(key)) }
  function complete(key) { return team.isCompleted(everlitPlayertestFindQuest(id(key))) }
  function entry(part) { return server.getAdvancements().getAdvancement(new Loc('everlit','seedrun/' + part)) }
  function has(part) { return progress.getOrStartProgress(entry(part)).isDone() }
  function spot(a,b,c) { return new Pos(x+a,y+b,z+c) }
  function xyz(a,b,c) { return [x+a,y+b,z+c].join(' ') }
  function vacant() {
    for (var a = -2; a <= 2; a++) for (var c = 0; c <= 8; c++) for (var b = -1; b <= 3; b++) {
      var at = spot(a,b,c)
      if (!level.isLoaded(at) || !level.getBlockState(at).isAir()) return false
    }
    return true
  }
  function choose() {
    for (var n = 0; n < 4; n++) {
      x = Math.floor(px) + [7,-7,12,-12][n]
      for (y = 315; y >= 300; y -= 5) if (vacant()) return
    }
    throw Error('no clear site for channel')
  }
  function stand(a,c,angle) {
    if (!server.runCommandSilent('tp ' + target + ' ' + [x+a,y+1,z+c,0,angle].join(' '))) throw Error('stand ' + c)
    moved = true
  }
  function hand(stack) { player.setItemInHand(Hand.MAIN_HAND,stack) }
  function useBank() {
    var hit = new Hit(new Vec(x+1.5,y+1,z+6.5), Dir.UP, spot(1,0,6), false)
    player.getMainHandItem().useOn(new Use(player,Hand.MAIN_HAND,hit))
  }
  function mark() {
    hand(Item.of('minecraft:stick'))
    player.setShiftKeyDown(true)
    Hooks.onRightClickBlock(player, Hand.MAIN_HAND, spot(0,0,0),
      new Hit(new Vec(x+0.5,y+1,z+0.5),Dir.UP,spot(0,0,0),false))
    player.setShiftKeyDown(false)
  }
  function clean() {
    everlitSeedTestDrop = null
    if (grain && grain.isAlive()) grain.discard()
    player.setShiftKeyDown(shift)
    for (var i = 0; i < saved.length; i++) inv.setItem(i,saved[i])
    player.setItemInHand(Hand.OFF_HAND,off)
    if (moved) server.runCommandSilent('tp ' + target + ' ' + [px,py,pz,yaw,pitch].join(' '))
    if (built) {
      server.runCommandSilent('fill ' + xyz(0,0,1) + ' ' + xyz(0,0,6) + ' minecraft:air')
      server.runCommandSilent('fill ' + xyz(-2,-1,0) + ' ' + xyz(2,1,8) + ' minecraft:air')
    }
    if (owned) {
      for (var j = stages.length - 1; j >= 0; j--) {
        var s = stages[j]
        if (has(s)) progress.revoke(entry(s),'record')
        if (complete('ch1_seed_' + s)) server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + id('ch1_seed_' + s))
      }
      if (reset) server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + id('ch1_start'))
    }
    check('撤渠还物回到原位', moved && vacant() && player.isAlive() && everlitPlayertestCount(player,seed) == original &&
      Math.abs(player.x-px) < 0.1 && Math.abs(player.y-py) < 0.1 && Math.abs(player.z-pz) < 0.1, 'ticks=' + tick)
  }
  function finish(error) {
    if (ended) return
    ended = true
    if (error) everlitPlayertestRecord('送种 · 投种到播种', false, String(error))
    everlitPlayertestGroup('送种清理', clean)
    done()
  }
  function step() {
    if (ended) return
    try {
      tick++
      if (grain) peak = Math.max(peak,grain.getZ()-z)
      if (leg == 'pickup') {
        entryY = Math.min(entryY, player.getY()-y)
        walked = Math.max(walked, z+7.75-player.z)
        if (!entered && (entryY < 0.1 || walked > 1.5)) {
          entered = true
          if (String(player.getMainHandItem().id) != 'minecraft:stick') throw Error('walk marker missing')
          hand(Item.of('minecraft:air'))
        }
      }
      if (leg == 'pickup' && grain.isAlive() && player.getBoundingBox().inflate(1,0.5,1).intersects(grain.getBoundingBox())) overlaps++
      if (leg == 'pickup' && tick - since > 100 && !has('catch')) {
        var tag = grain.saveWithoutId(new (Java.loadClass('net.minecraft.nbt.CompoundTag'))())
        var area = player.getBoundingBox().inflate(1,0.5,1)
        throw Error('pickup requests=' + probe.contacts + ' walked=' + walked + ' handAnimation=' + marker.getPopTime() +
          ' riding=' + !!player.getVehicle() + ' listed=' + level.getEntities(player,area).contains(grain) +
          ' target=' + (!tag.hasUUID('Owner') ? 'any' : String(tag.getUUID('Owner')) == probe.player ? 'self' : 'other') +
          ' delayTicks=' + tag.getShort('PickupDelay') + ' age=' + tag.getShort('Age') +
          ' stack=' + grain.item.id + '/' + grain.item.getCount() + ' health=' + player.getHealth() +
          ' spec=' + player.isSpectator() + ' Y=' + (player.getY()-y) + ' seedY=' + (grain.getY()-y) + ' deltaX=' + (player.x-grain.getX()) +
          ' deltaZ=' + (player.z-grain.getZ()) + ' overlap=' + overlaps + ' alive=' + grain.isAlive() +
          ' delay=' + grain.hasPickUpDelay() + ' freeSlot=' + inv.getFreeSlot() + ' picked=' + everlitPlayertestCount(player,seed))
      }
      if (tick > 360 || !player.isAlive()) throw Error(leg + ' tick=' + tick + ' z=' + peak +
        ' live=' + !!(grain && grain.isAlive()) + ' y=' + (grain && grain.getY()-y) +
        ' start=' + has('launch') + ' pickup=' + has('catch') + ' sown=' + has('sow'))
      if (leg == 'fill' && tick == 36) {
        var water = []
        for (var i = 1; i <= 6; i++) water.push(String(level.getBlock(spot(0,0,i)).properties.get('level')))
        check('一桶水自然流到末端', water.join(',') == '0,1,2,3,4,5', water.join(','))
        mark()
        check('木棍登记不消耗', complete('ch1_start') && has('channel') && !has('launch') &&
          String(player.getMainHandItem().id) == 'minecraft:stick', 'start')
        stand(0.5,0.91,66)
        leg = 'aim'
      } else if (leg == 'aim' && tick == 46) {
        hand(Item.of(seed))
        before = everlitPlayertestCount(player, seed) - 1
        // 与服务端收到 DROP_ITEM 相同。由物品负责同意丢弃，原版负责扣除一粒、同步所选格并调用 Forge。
        everlitSeedTestDrop = probe
        var dropped = player.drop(false)
        grain = probe.grain
        check('玩家丢出一粒种子', dropped && !!grain && grain.isAlive() && player.getMainHandItem().isEmpty() &&
          everlitPlayertestCount(player,seed) == before, 'pitch=' + player.getXRot())
        leg = 'water'
      } else if (leg == 'water' && has('launch')) {
        check('上游投入尚未接回', !has('catch') && grain.isAlive() && peak < 4, 'z=' + peak.toFixed(2))
        // 朝北站在尾墙上。确认原粒到达后才允许临时客户端向水里走。
        if (!server.runCommandSilent('tp ' + target + ' ' + [x+0.5,y+1,z+7.75,180,0].join(' '))) throw Error('end bank')
        leg = 'float'
      } else if (leg == 'float' && peak >= 6.2) {
        check('原掉落物顺水漂到渠尾', grain.isAlive() && !has('catch'), 'z=' + peak.toFixed(2))
        bankY = player.getY()-y
        if (Math.abs(player.z-z-7.75) > 0.1) throw Error('lost end bank')
        marker = Item.of('minecraft:stick')
        marker.setHoverName(Text.of('everlit_ci_walk_into_water'))
        marker.setPopTime(20)
        hand(marker)
        leg = 'pickup'
        since = tick
      } else if (leg == 'pickup' && has('catch') && entryY < 0.1) {
        check('入包后才记接种', probe.contacts > 0 && bankY >= 0.9 && entryY < 0.1 && entered && walked >= 0.8 && !grain.isAlive() && !has('sow') &&
          everlitPlayertestCount(player,seed) == before+1, 'delta=1 bank=' + bankY.toFixed(2) + ' bed=' + entryY.toFixed(2) + ' walk=' + walked.toFixed(2) + ' requests=' + probe.contacts)
        stand(2.5,6.5,0)
        leg = 'plant'
        since = tick
      } else if (leg == 'plant' && tick-since == 10) {
        var held = player.getMainHandItem()
        if (held.isEmpty()) {
          for (var n = 0; n < 36; n++) if (String(inv.getItem(n).id) == seed) {
            hand(inv.getItem(n).split(1))
            break
          }
        }
        if (String(player.getMainHandItem().id) != seed) throw Error('missing wheat seed')
        var grainStack = player.getMainHandItem().copy()
        hand(Item.of('minecraft:wooden_hoe'))
        useBank()
        check('木锄翻土不算播种', String(level.getBlock(spot(1,0,6)).id) == 'minecraft:farmland' && !has('sow'), 'tilled')
        hand(grainStack)
        useBank()
        check('亲手种下小麦', String(level.getBlock(spot(1,1,6)).id) == 'minecraft:wheat' &&
          everlitPlayertestCount(player,seed) == before, 'delta=-1')
        leg = 'book'
        since = tick
      } else if (leg == 'book' && tick-since == 30) {
        var found = 0
        for (var j = 0; j < stages.length; j++) if (has(stages[j]) && complete('ch1_seed_' + stages[j])) found++
        check('任务书自动记满四张', found == 4, found + '/4')
        return finish(null)
      }
      server.scheduleInTicks(1,step)
    } catch (error) { finish(error) }
  }
  try {
    if (player.getVehicle() || player.isCreative() || player.isSpectator()) throw Error('invalid starting player')
    for (var i = 0; i < stages.length; i++) {
      if (has(stages[i]) || complete('ch1_seed_' + stages[i])) throw Error('prior receipt ' + stages[i])
    }
    owned = true
    for (var t = 0; t < 36; t++) {
      saved.push(inv.getItem(t).copy())
      inv.setItem(t,Item.of('minecraft:air'))
    }
    choose()
    built = true
    server.runCommandSilent('fill ' + xyz(-2,-1,0) + ' ' + xyz(2,0,8) + ' minecraft:stone')
    server.runCommandSilent('fill ' + xyz(0,-1,1) + ' ' + xyz(0,-1,6) + ' minecraft:sea_lantern')
    server.runCommandSilent('setblock ' + xyz(0,0,0) + ' minecraft:cobblestone')
    server.runCommandSilent('setblock ' + xyz(1,0,6) + ' minecraft:dirt')
    server.runCommandSilent('fill ' + xyz(0,0,1) + ' ' + xyz(0,0,6) + ' minecraft:air')
    if (!complete('ch1_start')) {
      reset = true
      server.runCommandSilent('ftbquests change_progress ' + target + ' complete ' + id('ch1_start'))
    }
    stand(0.5,0.5,0)
    player.setItemInHand(Hand.OFF_HAND,Item.of('minecraft:air'))
    server.runCommandSilent('setblock ' + xyz(0,0,1) + ' minecraft:water')
    mark()
    check('水流未到不登记', !has('channel'), 'one source')
    server.scheduleInTicks(1,step)
  } catch (error) { finish(error) }
}

// 一次性集成服。预置围栏、羊和工具，用小麦诱食 AI 走完整段；生成后不移动羊，不代剪、代发羊毛。
function everlitPlayertestWool(server, player, done) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Dir = Java.loadClass('net.minecraft.core.Direction')
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Use = Java.loadClass('net.minecraft.world.item.context.UseOnContext')
  var Dye = Java.loadClass('net.minecraft.world.item.DyeColor')
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(player)
  var ids = JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('ids')
  var level = player.level, target = everlitPlayertestTarget(player), progress = player.getAdvancements()
  var px = player.getX(), py = player.getY(), pz = player.getZ(), yaw = player.getYRot(), pitch = player.getXRot()
  var inv = player.getInventory(), saved = [], off = player.getOffhandItem().copy(), shift = player.isShiftKeyDown()
  var stages = ['guide','walk','clip','flag'], owned = false, built = false, moved = false, reset = false
  var x, y, z = Math.floor(pz), tick = 0, leg = 'lead', since = 0, sheep = null, lead = 7, ended = false
  var red = 'minecraft:red_wool', original = everlitPlayertestCount(player,red), fleece = [], start, identity, fetchZ
  function check(label, good, detail) {
    everlitPlayertestRecord('牧羊 · ' + label, good, detail)
    if (!good) throw Error(label + ' ' + detail)
  }
  function id(key) { return everlitPlayertestStr(ids.get(key)) }
  function complete(key) { return team.isCompleted(everlitPlayertestFindQuest(id(key))) }
  function entry(part) { return server.getAdvancements().getAdvancement(new Loc('everlit','woolpost/' + part)) }
  function has(part) { return progress.getOrStartProgress(entry(part)).isDone() }
  function spot(a,b,c) { return new Pos(x+a,y+b,z+c) }
  function xyz(a,b,c) { return [x+a,y+b,z+c].join(' ') }
  function vacant() {
    for (var a = -2; a <= 2; a++) for (var c = 0; c <= 18; c++) for (var b = 0; b <= 4; b++) {
      var at = spot(a,b,c)
      if (!level.isLoaded(at) || !level.getBlockState(at).isAir()) return false
    }
    return true
  }
  function choose() {
    for (var n = 0; n < 4; n++) {
      x = Math.floor(px) + [7,-7,12,-12][n]
      for (y = 314; y >= 299; y -= 5) if (vacant()) return
    }
    throw Error('no clear site for pasture')
  }
  function stand(a,c) {
    if (!server.runCommandSilent('tp ' + target + ' ' + [x+a,y+1,z+c,180,0].join(' '))) throw Error('stand ' + c)
    moved = true
  }
  function hand(item) { player.setItemInHand(Hand.MAIN_HAND,item) }
  function place(a) {
    var hit = new Hit(new Vec(x+a+0.5,y+2.5,z+14.5), Dir.UP, spot(a,1,14), false)
    player.getMainHandItem().useOn(new Use(player,Hand.MAIN_HAND,hit))
    return String(level.getBlock(spot(a,2,14)).id)
  }
  function clean() {
    if (sheep && sheep.isAlive()) sheep.discard()
    for (var w = 0; w < fleece.length; w++) if (fleece[w].isAlive()) fleece[w].discard()
    player.setShiftKeyDown(shift)
    for (var i = 0; i < saved.length; i++) inv.setItem(i,saved[i])
    player.setItemInHand(Hand.OFF_HAND,off)
    if (moved) server.runCommandSilent('tp ' + target + ' ' + [px,py,pz,yaw,pitch].join(' '))
    if (built) server.runCommandSilent('fill ' + xyz(-2,0,0) + ' ' + xyz(2,4,18) + ' minecraft:air')
    if (owned) {
      for (var j = stages.length - 1; j >= 0; j--) {
        var s = stages[j]
        if (has(s)) progress.revoke(entry(s),'record')
        if (complete('ch1_wool_' + s)) server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + id('ch1_wool_' + s))
      }
      if (reset) server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + id('ch1_start'))
    }
    check('撤围栏还物回到原位', moved && vacant() && player.isAlive() && everlitPlayertestCount(player,red) == original &&
      Math.abs(player.x-px) < 0.1 && Math.abs(player.y-py) < 0.1 && Math.abs(player.z-pz) < 0.1, 'ticks=' + tick)
  }
  function finish(error) {
    if (ended) return
    ended = true
    if (error) everlitPlayertestRecord('牧羊 · 跟随到立标', false, String(error))
    everlitPlayertestGroup('牧羊清理', clean)
    done()
  }
  function step() {
    if (ended) return
    try {
      tick++
      var dz = sheep.getZ()-z
      if (tick > 500 || !player.isAlive() || !sheep.isAlive())
        throw Error(leg + ' tick=' + tick + ' sheep=' + dz + ' player=' + (player.z-z) +
          ' arrived=' + has('walk') + ' sheared=' + sheep.isSheared() + ' wool=' + everlitPlayertestCount(player,red))
      if (leg == 'lead') {
        if (lead < 15 && lead+0.5-dz < 4) {
          lead += 4
          stand(0.5,lead+0.5)
        }
        if (has('walk') && dz >= 12 && Math.abs(player.z-sheep.getZ()) < 3.4) {
          check('持麦引原羊走过八格', String(sheep.uuid) == identity && sheep.getZ()-start >= 8 &&
            String(player.getMainHandItem().id) == 'minecraft:wheat' && !sheep.isLeashed() && !has('clip'),
            'distance=' + (sheep.getZ()-start).toFixed(2))
          hand(Item.of('minecraft:shears'))
          player.interactOn(sheep,Hand.MAIN_HAND)
          check('原羊确实剪毛', sheep.isSheared() && everlitPlayertestCount(player,red) == 0, 'red')
          var entities = level.getEntities()
          for (var n = 0; n < entities.size(); n++) {
            var e = entities.get(n)
            if (String(e.type) == 'minecraft:item' && Math.abs(e.getX()-sheep.getX()) < 2 &&
                Math.abs(e.getZ()-sheep.getZ()) < 2 && Math.abs(e.getY()-sheep.getY()) < 2 &&
                String(e.item.id) == red) fleece.push(e)
          }
          check('地上有剪下的同色羊毛', fleece.length >= 1 && fleece.length <= 3, 'items=' + fleece.length)
          fetchZ = player.getZ()
          var marker = Item.of('minecraft:stick')
          marker.setHoverName(Text.of('everlit_ci_walk_to_wool'))
          hand(marker)
          leg = 'fetch'
          since = tick
        }
      } else if (leg == 'fetch' && tick-since >= 15) {
        if (everlitPlayertestCount(player,red) > 0) {
          var walked = fetchZ-player.getZ()
          check('拾回羊毛还没立标', has('clip') && !has('flag') && walked > 0.25,
            'collected walk=' + walked.toFixed(2))
          hand(Item.of('minecraft:air'))
          stand(0.5,16.5)
          leg = 'wrong'
          since = tick
        } else if (tick-since > 60) {
          throw Error('no wool in inventory after walk=' + (fetchZ-player.z).toFixed(2) + ' clip=' + has('clip'))
        }
      } else if (leg == 'wrong' && tick-since == 10) {
        hand(Item.of('minecraft:blue_wool'))
        check('蓝色对照确实放在杆顶', place(-1) == 'minecraft:blue_wool', 'blue')
      } else if (leg == 'wrong' && tick-since == 15) {
        check('异色不计入', !has('flag'), 'pending')
        var count = everlitPlayertestCount(player,red)
        for (var k = 0; k < 36; k++) if (String(inv.getItem(k).id) == red) {
          hand(inv.getItem(k).split(1))
          break
        }
        check('红色路标消耗一块原羊毛', count > 0 && place(1) == red && everlitPlayertestCount(player,red) == count-1, 'delta=-1')
        leg = 'book'
        since = tick
      } else if (leg == 'book' && tick-since == 30) {
        var found = 0
        for (var j = 0; j < stages.length; j++) if (has(stages[j]) && complete('ch1_wool_' + stages[j])) found++
        check('任务书自动记满四张', found == 4, found + '/4')
        return finish(null)
      }
      server.scheduleInTicks(1,step)
    } catch (error) { finish(error) }
  }
  try {
    if (player.getVehicle() || player.isCreative() || player.isSpectator()) throw Error('invalid starting player')
    for (var i = 0; i < stages.length; i++) {
      if (has(stages[i]) || complete('ch1_wool_' + stages[i])) throw Error('prior receipt ' + stages[i])
    }
    owned = true
    for (var k = 0; k < 36; k++) {
      saved.push(inv.getItem(k).copy())
      inv.setItem(k,Item.of('minecraft:air'))
    }
    choose()
    built = true
    server.runCommandSilent('fill ' + xyz(-2,0,0) + ' ' + xyz(2,4,18) + ' minecraft:glass hollow')
    server.runCommandSilent('fill ' + xyz(-1,0,1) + ' ' + xyz(1,0,17) + ' minecraft:sea_lantern')
    server.runCommandSilent('setblock ' + xyz(-1,1,14) + ' minecraft:oak_fence')
    server.runCommandSilent('setblock ' + xyz(1,1,14) + ' minecraft:oak_fence')
    if (!complete('ch1_start')) {
      reset = true
      server.runCommandSilent('ftbquests change_progress ' + target + ' complete ' + id('ch1_start'))
    }
    stand(0.5,4.5)
    player.setItemInHand(Hand.OFF_HAND,Item.of('minecraft:air'))
    sheep = level.createEntity('minecraft:sheep')
    sheep.setColor(Dye.RED)
    start = z+2.5
    sheep.setPos(x+0.5,y+1,start)
    if (!level.addFreshEntity(sheep)) throw Error('test sheep spawn')
    identity = String(sheep.uuid)
    player.setShiftKeyDown(true)
    hand(Item.of('minecraft:oak_fence'))
    player.interactOn(sheep, Hand.MAIN_HAND)
    player.setShiftKeyDown(false)
    check('栅栏选羊不消耗', complete('ch1_start') && has('guide') && !has('walk') &&
      String(player.getMainHandItem().id) == 'minecraft:oak_fence' && !sheep.isSheared(), 'adult')
    hand(Item.of('minecraft:wheat'))
    stand(0.5,lead+0.5)
    server.scheduleInTicks(1,step)
  } catch (error) { finish(error) }
}

// 隔离测试房里预置一套门，调用原版木按钮和弓，让实际红石与箭触发门。穿门时只给客户端前进输入。
function everlitPlayertestLatch(server, player, done) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Dir = Java.loadClass('net.minecraft.core.Direction')
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Hooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(player)
  var ids = JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('ids')
  var level = player.level, target = everlitPlayertestTarget(player), progress = player.getAdvancements()
  var px = player.getX(), py = player.getY(), pz = player.getZ(), yaw = player.getYRot(), pitch = player.getXRot()
  var inv = player.getInventory(), saved = [], off = player.getOffhandItem().copy(), shift = player.isShiftKeyDown()
  var stages = ['pulse','hold','pass','reset'], owned = false, built = false, moved = false, reset = []
  var x, y, z = Math.floor(pz), tick = 0, leg = 'press', since = 0, arrow = null, ended = false
  var original = everlitPlayertestCount(player,'minecraft:arrow'), opened = 0, kept = 0, walk = 0, retrieval = 0
  function check(label, good, detail) {
    everlitPlayertestRecord('箭闩 · ' + label, good, detail)
    if (!good) throw Error(label + ' ' + detail)
  }
  function id(key) { return everlitPlayertestStr(ids.get(key)) }
  function complete(key) { return team.isCompleted(everlitPlayertestFindQuest(id(key))) }
  function entry(part) { return server.getAdvancements().getAdvancement(new Loc('everlit','arrowlatch/' + part)) }
  function has(part) { return progress.getOrStartProgress(entry(part)).isDone() }
  function spot(a,b,c) { return new Pos(x+a,y+b,z+c) }
  function xyz(a,b,c) { return [x+a,y+b,z+c].join(' ') }
  function vacant() {
    for (var a = -2; a <= 4; a++) for (var c = -6; c <= 5; c++) for (var b = 0; b <= 4; b++) {
      var at = spot(a,b,c)
      if (!level.isLoaded(at) || !level.getBlockState(at).isAir()) return false
    }
    return true
  }
  function choose() {
    for (var n = 0; n < 4; n++) {
      x = Math.floor(px) + [7,-7,12,-12][n]
      for (y = 314; y >= 299; y -= 5) if (vacant()) return
    }
    throw Error('no clear gate site')
  }
  function stand(a,c,angle) {
    if (!server.runCommandSilent('tp ' + target + ' ' + [x+a,y+1,z+c,0,angle].join(' '))) throw Error('stand ' + c)
    moved = true
  }
  function hand(item) { player.setItemInHand(Hand.MAIN_HAND,item) }
  function arrows() { return everlitPlayertestCount(player,'minecraft:arrow') }
  function state() {
    function v(i,key) { return String(level.getBlock(spot(i,1,0)).properties.get(key)) }
    return [v(0,'powered'),v(1,'power'),v(2,'powered'),v(2,'open')].join(',')
  }
  function on() { return state() == 'true,15,true,true' }
  function offState() { return state() == 'false,0,false,false' }
  function clean() {
    if (arrow && arrow.isAlive()) arrow.discard()
    player.stopUsingItem()
    player.setShiftKeyDown(shift)
    for (var i = 0; i < saved.length; i++) inv.setItem(i,saved[i])
    player.setItemInHand(Hand.OFF_HAND,off)
    if (moved) server.runCommandSilent('tp ' + target + ' ' + [px,py,pz,yaw,pitch].join(' '))
    if (built) server.runCommandSilent('fill ' + xyz(-2,0,-6) + ' ' + xyz(4,4,5) + ' minecraft:air')
    if (owned) {
      for (var j = stages.length - 1; j >= 0; j--) {
        var s = stages[j]
        if (has(s)) progress.revoke(entry(s),'record')
        if (complete('ch1_latch_' + s)) server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + id('ch1_latch_' + s))
      }
      for (var r = reset.length-1; r >= 0; r--) server.runCommandSilent('ftbquests change_progress ' + target + ' reset ' + id(reset[r]))
    }
    check('拆门还物回到原位', moved && vacant() && player.isAlive() && arrows() == original &&
      Math.abs(player.x-px) < 0.1 && Math.abs(player.y-py) < 0.1 && Math.abs(player.z-pz) < 0.1, 'ticks=' + tick)
  }
  function finish(error) {
    if (ended) return
    ended = true
    if (error) everlitPlayertestRecord('箭闩 · 试门到收箭', false, String(error))
    everlitPlayertestGroup('箭闩清理', clean)
    done()
  }
  function step() {
    if (ended) return
    try {
      tick++
      if (tick > 360 || !player.isAlive()) throw Error(leg + ' t=' + tick + ' power=' + state() +
        ' player=' + [player.x-x,player.y-y,player.z-z] + ' ground=' + player.onGround() + ' arrows=' + arrows() +
        ' arrow=' + (arrow && [arrow.getX()-x,arrow.getY()-y,arrow.getZ()-z,arrow.isAlive()]) + ' kept=' + kept)
      if (leg == 'press' && tick == 10) {
        check('河口驿后从断电闭门起步', complete('ch1_post0') && offState() && !has('pulse'), state())
        hand(Item.of('minecraft:arrow'))
        var button = spot(0,1,0)
        var hit = new Hit(new Vec(x+0.5,y+1.5,z+0.88),Dir.NORTH,button,false)
        if (Hooks.onRightClickBlock(player,Hand.MAIN_HAND,button,hit).isCanceled()) throw Error('button blocked')
        level.getBlockState(button).use(level,player,Hand.MAIN_HAND,hit)
        check('手按开门不耗箭', on() && arrows() == 1, state())
        leg = 'close'
        since = tick
      } else if (leg == 'close' && has('pulse')) {
        opened = tick-since
        check('手按脉冲自行关门', offState() && opened >= 28 && opened <= 32 && !has('hold'), 'ticks=' + opened)
        stand(0.5,-3.5,15)
        player.setItemInHand(Hand.OFF_HAND,player.getMainHandItem().copy())
        hand(Item.of('minecraft:bow'))
        leg = 'draw'
        since = tick
      } else if (leg == 'draw' && tick-since == 10) {
        player.setYRot(0)
        player.setXRot(15)
        var bow = player.getMainHandItem()
        bow.releaseUsing(level,player,bow.getUseDuration()-22)
        var entities = level.getEntities()
        for (var n = 0; n < entities.size(); n++) {
          var e = entities.get(n)
          if (String(e.type) == 'minecraft:arrow' && e.getOwner() && String(e.getOwner().uuid) == String(player.uuid) &&
              Math.abs(e.getX()-player.x) < 2 && Math.abs(e.getY()-player.y) < 3 &&
              Math.abs(e.getZ()-player.z) < 4) arrow = e
        }
        check('普通弓射出本人的箭', !!arrow && arrows() == 0 && !has('hold'), 'delta=-1')
        leg = 'arrow'
      } else if (leg == 'arrow') {
        if (on()) kept++
        if (has('hold')) {
          check('木钮受箭压住超过手按时长', arrow.isAlive() && kept > opened && on() && !has('pass'), 'ticks=' + kept)
          stand(2.5,-2,0)
          leg = 'line'
          since = tick
        }
      } else if (leg == 'line' && tick-since == 12) {
        check('门前站定未记穿门', !has('pass') && player.z < z && player.onGround() && on(), 'front')
        var marker = Item.of('minecraft:stick')
        marker.setHoverName(Text.of('everlit_ci_latch_go'))
        hand(marker)
        leg = 'walk'
      } else if (leg == 'walk') {
        if (player.z > z-2) walk++
        if (has('pass')) {
          hand(Item.of('minecraft:air'))
          check('客户端步行穿过通电的门', walk >= 6 && player.z-z > 1 && on() && arrow.isAlive() &&
            arrows() == 0 && !has('reset'), 'walk=' + walk)
          leg = 'fetch'
          since = tick
        }
      } else if (leg == 'fetch' && tick-since == 10) {
        // 绕回按钮这一面，在箭的拾取范围外对齐，再由客户端走近原箭。
        stand(0.5,-2.5,0)
        leg = 'approach'
        since = tick
      } else if (leg == 'approach' && tick-since == 10) {
        if (!arrow.isAlive() || arrows() != 0 || !on()) throw Error('early pickup')
        var approach = Item.of('minecraft:stick')
        approach.setHoverName(Text.of('everlit_ci_latch_go'))
        hand(approach)
        leg = 'return'
      } else if (leg == 'return' && !arrow.isAlive()) {
        if (!retrieval) {
          retrieval = player.z-z+2.5
          hand(Item.of('minecraft:air'))
        }
        if (has('reset')) {
          check('收箭后木钮红石和门复位', retrieval > 1 && arrows() == 1 && offState(),
            state() + ' walk=' + retrieval.toFixed(2))
          leg = 'book'
          since = tick
        }
      } else if (leg == 'book' && tick-since == 30) {
        var found = 0
        for (var j = 0; j < stages.length; j++) if (has(stages[j]) && complete('ch1_latch_' + stages[j])) found++
        check('任务书自动记满四张', found == 4, found + '/4')
        return finish(null)
      }
      server.scheduleInTicks(1,step)
    } catch (error) { finish(error) }
  }
  try {
    if (player.getVehicle() || player.isCreative() || player.isSpectator()) throw Error('invalid starting player')
    for (var i = 0; i < stages.length; i++) {
      if (has(stages[i]) || complete('ch1_latch_' + stages[i])) throw Error('prior receipt ' + stages[i])
    }
    owned = true
    for (var k = 0; k < 36; k++) {
      saved.push(inv.getItem(k).copy())
      inv.setItem(k,Item.of('minecraft:air'))
    }
    choose()
    built = true
    server.runCommandSilent('fill ' + xyz(-2,0,-6) + ' ' + xyz(4,4,5) + ' minecraft:glass hollow')
    server.runCommandSilent('fill ' + xyz(-1,0,-5) + ' ' + xyz(3,0,4) + ' minecraft:sea_lantern')
    server.runCommandSilent('setblock ' + xyz(1,0,0) + ' minecraft:stone')
    server.runCommandSilent('setblock ' + xyz(0,1,1) + ' minecraft:stone')
    server.runCommandSilent('setblock ' + xyz(0,1,0) + ' minecraft:oak_button[face=wall,facing=north]')
    server.runCommandSilent('setblock ' + xyz(2,1,0) + ' minecraft:oak_fence_gate[facing=north]')
    server.runCommandSilent('setblock ' + xyz(1,1,0) + ' minecraft:redstone_wire[east=side,west=side]')
    var pre = ['ch1_start','ch1_post0']
    for (var h = 0; h < pre.length; h++) if (!complete(pre[h])) {
      reset.push(pre[h])
      server.runCommandSilent('ftbquests change_progress ' + target + ' complete ' + id(pre[h]))
    }
    player.setItemInHand(Hand.OFF_HAND,Item.of('minecraft:air'))
    player.setShiftKeyDown(false)
    stand(0.5,-1.5,0)
    server.scheduleInTicks(1,step)
  } catch (error) { finish(error) }
}

// 隔离集成服的章节实操。各段完成后先还原物品、场地和任务，再交给下一段。
var EVERLIT_FIELD_TRIALS = []
// 此版本的脚本映射没有 Direction.getStepX 等接口。按面选取中心坐标。
function everlitFieldNormal(Dir,side) {
  var nx=side==Dir.WEST ? -1 : side==Dir.EAST ? 1 : 0
  var ny=side==Dir.DOWN ? -1 : side==Dir.UP ? 1 : 0
  var nz=side==Dir.NORTH ? -1 : side==Dir.SOUTH ? 1 : 0
  return [nx,ny,nz]
}

function everlitPlayertestFieldwork(server, player, done) {
  var cursor = 0
  function next() {
    if (cursor == EVERLIT_FIELD_TRIALS.length) return done()
    var plan = EVERLIT_FIELD_TRIALS[cursor++]
    everlitPlayertestGroup(plan.name + '准备', function () {
      everlitRunFieldTrial(server, player, plan, function () { server.scheduleInTicks(1, next) })
    })
  }
  next()
}

function everlitRunFieldTrial(server, player, plan, done) {
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Dir = Java.loadClass('net.minecraft.core.Direction')
  var Hooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Use = Java.loadClass('net.minecraft.world.item.context.UseOnContext')
  var team = Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(player)
  var ids = JsonIO.read('kubejs/exported/everlit/quests_expected.json').get('ids')
  var level = player.level, target = everlitPlayertestTarget(player), progress = player.getAdvancements()
  var px = player.getX(), py = player.getY(), pz = player.getZ(), yaw = player.getYRot(), pitch = player.getXRot()
  var inv = player.getInventory(), saved = [], shift = player.isShiftKeyDown(), hp = player.getHealth()
  var x = Math.floor(px), z = Math.floor(pz), y, began = false, moved = false, cleared = false, reset = false
  var end = false, time = 0, tasks = plan.steps, a = plan.room || [-3,-3,3,4,6]
  function pos(i,j,k) { return new Pos(x+i,y+j,z+k) }
  function xyz(i,j,k) { return [x+i,y+j,z+k].join(' ') }
  function block(i,j,k) { return level.getBlock(pos(i,j,k)) }
  function id(key) { return everlitPlayertestStr(ids.get(key)) }
  function quest(key) { return team.isCompleted(everlitPlayertestFindQuest(id(key))) }
  function adv(part) { return server.getAdvancements().getAdvancement(new Loc('everlit',plan.slug+'/'+part)) }
  function has(part) { return progress.getOrStartProgress(adv(part)).isDone() }
  function free() {
    for (var i=a[0];i<=a[2];i++) for (var j=0;j<=a[4];j++) for (var k=a[1];k<=a[3];k++) {
      var at = pos(i,j,k)
      if (!level.isLoaded(at) || !level.getBlockState(at).isAir()) return false
    }
    return true
  }
  function cmd(s) { return server.runCommandSilent(s) }
  function fill(i,j,k,l,m,n,b) { cmd('fill '+xyz(i,j,k)+' '+xyz(l,m,n)+' minecraft:'+b) }
  function put(i,j,k,b) { cmd('setblock '+xyz(i,j,k)+' minecraft:'+b) }
  function stand(i,j,k,angle,tilt) {
    if (!cmd('tp '+target+' '+xyz(i,j,k)+' '+(angle||0)+' '+(tilt||0))) throw Error('cannot position tester')
    moved = true
  }
  function check(label,ok,detail) {
    everlitPlayertestRecord(plan.name+' · '+label,!!ok,String(detail))
    if (!ok) throw Error(label+' '+detail)
  }
  function hand(item) { player.setItemInHand(Hand.MAIN_HAND,typeof item == 'string' ? Item.of('minecraft:'+item) : item) }
  function use(i,j,k,face) {
    var b=pos(i,j,k), side=Dir[face || 'UP']
    var n=everlitFieldNormal(Dir,side)
    var h=new Hit(new Vec(x+i+0.5+0.5*n[0], y+j+0.5+0.5*n[1], z+k+0.5+0.5*n[2]),side,b,false)
    if (Hooks.onRightClickBlock(player,Hand.MAIN_HAND,b,h).isCanceled()) return 'cancel'
    var result = level.getBlockState(b).use(level,player,Hand.MAIN_HAND,h)
    if (result.consumesAction()) return String(result)
    return String(player.getMainHandItem().useOn(new Use(player,Hand.MAIN_HAND,h)))
  }
  function count(id) { return everlitPlayertestCount(player,'minecraft:'+id) }
  function clean() {
    if (plan.cleanup) plan.cleanup(player,level)
    player.stopUsingItem()
    player.setShiftKeyDown(shift)
    if (moved) cmd('tp '+target+' '+[px,py,pz,yaw,pitch].join(' '))
    if (cleared) fill(a[0],0,a[1],a[2],a[4],a[3],'air')
    for (var i=0;i<saved.length;i++) inv.setItem(i,saved[i])
    if (player.isAlive() && player.getHealth()<hp) player.setHealth(hp)
    if (began) {
      for (var j=tasks.length-1;j>=0;j--) {
        var t=tasks[j], key=plan.prefix+t
        if (has(t)) progress.revoke(adv(t),'record')
        if (quest(key)) cmd('ftbquests change_progress '+target+' reset '+id(key))
      }
      if (reset) cmd('ftbquests change_progress '+target+' reset '+id(plan.start))
    }
    check('撤场还物回到原位',moved && free() && player.isAlive() && Math.abs(player.x-px)<0.1 &&
      Math.abs(player.y-py)<0.1 && Math.abs(player.z-pz)<0.1,'ticks='+time)
  }
  function finish(e) {
    if (end) return
    end=true
    if (e) everlitPlayertestRecord(plan.name+' · 实操',false,String(e))
    everlitPlayertestGroup(plan.name+'清理',clean)
    done()
  }
  function later(n,fn) {
    server.scheduleInTicks(n,function () {
      if (end) return
      try {
        time+=n
        if (time>plan.limit || !player.isAlive()) throw Error('timeout or death at '+time)
        fn()
      } catch(e) { finish(e) }
    })
  }
  function book() {
    later(30,function () {
      var have=0
      for (var i=0;i<tasks.length;i++) if (has(tasks[i]) && quest(plan.prefix+tasks[i])) have++
      check('任务书自动记满四张',have==4,have+'/4')
      finish(null)
    })
  }
  try {
    if (player.getVehicle() || player.isCreative() || player.isSpectator()) throw Error('invalid actor')
    for (var i=0;i<tasks.length;i++) {
      if (has(tasks[i]) || quest(plan.prefix+tasks[i])) throw Error('unexpected receipt '+tasks[i])
    }
    for (y=318-a[4];y>=276;y-=a[4]+1) if (free()) break
    if (y<276) throw Error('no empty room')
    began=true
    for (var slot=0;slot<inv.getContainerSize();slot++) {
      saved.push(inv.getItem(slot).copy())
      inv.setItem(slot,Item.of('minecraft:air'))
    }
    player.setShiftKeyDown(false)
    if (!quest(plan.start)) {
      reset=true
      cmd('ftbquests change_progress '+target+' complete '+id(plan.start))
    }
    if (!quest(plan.start)) throw Error('missing prerequisite '+plan.start)
    cleared=true
    fill(a[0],0,a[1],a[2],0,a[3],'sea_lantern')
    stand(0.5,1,-1.5,0,10)
    later(10,function () {
      plan.play({p:player,server:server,level:level,x:x,y:y,z:z,stand:stand,put:put,fill:fill,pos:pos,block:block,
        hand:hand,count:count,use:use,check:check,has:has,later:later,book:book,Hand:Hand,Dir:Dir,Vec:Vec,Hit:Hit})
    })
  } catch(e) { finish(e) }
}

EVERLIT_FIELD_TRIALS.push({
  name:'窗台', slug:'sill', prefix:'ch0_sill_', start:'ch0_tools',
  steps:['beam', 'trim', 'pot', 'bloom'], limit:200, room:[-3, -3, 3, 4, 6],
  play:function (t) {
    var go=t.later, hit=t.use
    t.fill(-1,1,0,-1,2,0,'oak_log')
    t.fill(1,1,0,1,2,0,'oak_log')
    t.hand('oak_log')
    hit(0,0,0)
    go(3,function () {
      t.check('竖放不算窗台',!t.has('beam') && String(t.block(0,1,0).properties.get('axis'))=='y','vertical')
      t.put(0,1,0,'air')
      t.hand('oak_log')
      hit(-1,1,0,'EAST')
      go(3,function () {
        t.check('横放接住两柱',t.has('beam') && !t.has('trim') && t.count('oak_log')==0 &&
          String(t.block(0,1,0).properties.get('axis'))=='x','axis=x')
        t.hand('stone_axe')
        hit(0,1,0,'NORTH')
        go(3,function () {
          t.check('斧头只刨横木',t.has('trim') && !t.has('pot') &&
            String(t.block(0,1,0).id)=='minecraft:stripped_oak_log' && String(t.block(-1,1,0).id)=='minecraft:oak_log','stripped')
          t.hand('flower_pot')
          hit(0,1,0)
          go(3,function () {
            t.check('空盆落在窗台',t.has('pot') && !t.has('bloom') && t.count('flower_pot')==0,'empty')
            t.hand('poppy')
            hit(0,2,0,'NORTH')
            go(3,function () {
              t.check('栽花后木纹仍在',t.has('bloom') && String(t.block(0,2,0).id)=='minecraft:potted_poppy' &&
                String(t.block(0,1,0).properties.get('axis'))=='x' && t.count('poppy')==0,'potted_poppy')
              t.book()
            })
          })
        })
      })
    })
  }
})

EVERLIT_FIELD_TRIALS.push({
  name:'洗旗', slug:'washflag', prefix:'ch1_washflag_', start:'ch1_start',
  steps:['basin', 'fill', 'rinse', 'fly'], limit:170, room:[-3, -3, 3, 4, 6],
  play:function (t) {
    var go=t.later,p=t.p,hit=t.use
    function rows(tag) { return tag.getList('Patterns',10) }
    function red(data) { return data.size()==1 && String(data.getCompound(0).getString('Pattern'))=='bs' && data.getCompound(0).getInt('Color')==14 }
    function depth() { return Number(t.block(0,1,0).properties.get('level')) }
    t.put(0,1,0,'cauldron')
    t.hand('white_banner')
    p.setShiftKeyDown(true)
    var hook=Java.loadClass('net.minecraftforge.common.ForgeHooks')
    var a=t.pos(0,1,0),h=new t.Hit(new t.Vec(t.x+0.5,t.y+2,t.z+0.5),t.Dir.UP,a,false)
    t.check('不拦空白旗',!hook.onRightClickBlock(p,t.Hand.MAIN_HAND,a,h).isCanceled() && !t.has('basin'),'blank')
    t.hand(Item.of('minecraft:white_banner','{BlockEntityTag:{Patterns:[{Pattern:"bs",Color:14},{Pattern:"ts",Color:11}]}}'))
    var result=hit(0,1,0)
    p.setShiftKeyDown(false)
    var old=p.getMainHandItem().copy()
    t.check('上下双色各一道',result=='cancel' && t.has('basin') && rows(old.getTagElement('BlockEntityTag')).size()==2,'red,blue')
    t.hand('water_bucket')
    hit(0,1,0)
    go(3,function(){
      t.check('一桶水恰好灌满',t.has('fill') && !t.has('rinse') && depth()==3 && t.count('bucket')==1,'3')
      t.hand(old)
      hit(0,1,0)
      go(3,function(){
        var flag=p.getMainHandItem()
        t.check('掉一层水只留红边',t.has('rinse') && !t.has('fly') && depth()==2 && String(flag.id)=='minecraft:white_banner' &&
          red(rows(flag.getTagElement('BlockEntityTag'))),'2 bs/14')
        hit(1,0,0)
        go(3,function(){
          var be=t.level.getBlockEntity(t.pos(1,1,0))
          t.check('落地白旗仍带底纹',t.has('fly') && String(t.block(1,1,0).id)=='minecraft:white_banner' && be &&
            red(rows(be.saveWithoutMetadata())) && t.count('white_banner')==0,'white bs/14')
          t.book()
        })
      })
    })
  }
})

EVERLIT_FIELD_TRIALS.push({
  name:'升井', slug:'upwell', prefix:'ch2_upwell_', start:'ch2_start',
  steps:['foot', 'lift', 'ride', 'step'], limit:300, room:[-3, -5, 3, 5, 12],
  play:function (t) {
    var p=t.p,go=t.later,seenLow=false,seenMid=false,high=0,clock=0
    t.fill(-1,1,-4,1,1,-3,'stone')
    t.stand(0.5,2,-2.5,0,0)
    t.fill(-1,1,-2,1,1,1,'stone')
    t.fill(-1,2,-1,-1,6,1,'glass')
    t.fill(1,2,-1,1,6,1,'glass')
    t.fill(0,2,1,0,6,1,'glass')
    t.fill(0,4,-1,0,6,-1,'glass')
    t.fill(0,2,-1,0,3,-1,'oak_fence_gate[open=true,facing=north]')
    t.fill(-1,6,2,1,6,4,'glass')
    t.fill(-1,7,3,1,10,3,'glass')
    t.fill(0,2,0,0,6,0,'water')
    t.put(0,4,0,'water[level=3]')
    t.put(0,1,-1,'air')
    t.hand('stone_pickaxe')
    p.setShiftKeyDown(true)
    var partial=t.use(0,1,0,'NORTH')
    t.check('夹一格流水不能登记',partial!='cancel' && !t.has('foot'),'flow')
    t.put(0,4,0,'water')
    var marked=t.use(0,1,0,'NORTH')
    p.setShiftKeyDown(false)
    t.check('量足五格水源',marked=='cancel' && t.has('foot') && !t.has('lift'),'5')
    t.put(0,1,0,'air')
    t.hand('soul_sand')
    t.use(0,0,0)
    t.put(0,1,-1,'stone')
    function sample() {
      var h=p.y-t.y-1, dz=p.z-t.z
      clock++
      if (dz>=0 && dz<1) {
        if (h<2) seenLow=true
        if (h>2.2 && h<4) seenMid=true
        high=Math.max(high,h)
      }
      if (dz>1.2) t.hand('air')
      if (t.has('step') || clock>=160) {
        t.hand('air')
        t.check('从井底连续经过中段',seenLow && seenMid && high>=5.35 && t.has('ride'),
          'rise='+high.toFixed(2)+' low='+seenLow+' mid='+seenMid)
        t.check('走上井口玻璃平台',t.has('step') && p.onGround() && Math.abs(h-6)<0.04 && dz>=1 && dz<3,
          'h='+h.toFixed(2)+' z='+dz.toFixed(2))
        return t.book()
      }
      go(1,sample)
    }
    go(38,function(){
      var up=0
      for(var j=2;j<=6;j++)if(String(t.block(0,j,0).id)=='minecraft:bubble_column' && String(t.block(0,j,0).properties.get('drag'))=='false')up++
      t.check('亲手换底后气泡到顶',up==5 && t.has('lift') && t.count('soul_sand')==0 && !t.has('ride'),up+'/5')
      var marker=Item.of('minecraft:stick')
      marker.setHoverName(Text.of('everlit_ci_walk_into_water'))
      t.hand(marker)
      go(1,sample)
    })
  }
})

EVERLIT_FIELD_TRIALS.push({
  name:'灭火', slug:'firebreak', prefix:'ch3_firebreak_', start:'ch3_start',
  steps:['pair', 'cast', 'douse', 'signal'], limit:210, room:[-4, -6, 4, 3, 7],
  play:function (t) {
    var p=t.p,go=t.later
    function fires(){
      var lit=0
      if (String(t.block(-1,1,0).properties.get('lit'))=='true') lit++
      if (String(t.block(1,1,0).properties.get('lit'))=='true') lit+=2
      return lit
    }
    t.put(-1,0,0,'hay_block')
    t.fill(0,0,0,1,0,0,'stone')
    t.put(-1,1,0,'campfire[signal_fire=true]')
    t.put(1,1,0,'campfire[lit=false]')
    p.setShiftKeyDown(true)
    t.hand('charcoal')
    var miss=t.use(0,0,0)
    t.check('单火不能起练',fires()==1 && miss!='cancel' && !t.has('pair') && t.count('charcoal')==1 && String(t.block(0,1,0).id)=='minecraft:air','1')
    t.put(1,1,0,'campfire')
    var start=t.use(0,0,0)
    p.setShiftKeyDown(false)
    t.check('两火中留一格',start=='cancel' && t.has('pair') && fires()==3,'both')
    t.stand(0.5,1,-3.45,0,18.5)
    go(8,function(){
      t.hand(Item.of('minecraft:splash_potion','{Potion:"minecraft:water"}'))
      p.getMainHandItem().use(t.level,p,t.Hand.MAIN_HAND)
      go(3,function(){
        t.check('水瓶离手尚未落地',t.has('cast') && fires()==3 && !t.has('douse') && t.count('splash_potion')==0,'flight')
        go(16,function(){
          t.check('一瓶同时灭两堆',t.has('douse') && !t.has('signal') && fires()==0,'lit='+fires())
          t.hand('flint_and_steel')
          t.use(-1,1,0,'NORTH')
          go(3,function(){
            t.check('只重燃有干草的信号火',fires()==1 && t.has('signal') &&
              String(t.block(-1,1,0).properties.get('signal_fire'))=='true','signal only')
            t.book()
          })
        })
      })
    })
  }
})

EVERLIT_FIELD_TRIALS.push({
  name:'表盘', slug:'dialtest', prefix:'ch4_dialtest_', start:'ch4_start',
  steps:['blank', 'one', 'half', 'full'], limit:290, room:[-4, -3, 10, 3, 6],
  play:function(t){
    var go=t.later,p=t.p
    var Box=Java.loadClass('net.minecraft.world.phys.AABB')
    var Frame=Java.loadClass('net.minecraft.world.entity.decoration.ItemFrame')
    t.stand(-2.5,1,0.5,-90,0)
    t.put(0,1,0,'stone')
    t.put(1,1,0,'comparator[facing=west]')
    t.fill(2,1,0,9,1,0,'redstone_wire')
    t.hand('item_frame')
    t.use(0,1,0,'WEST')
    var frame=t.level.getEntitiesOfClass(Frame,new Box(t.pos(-1,1,0))).get(0)
    this.cleanup=function(){if(frame.isAlive())frame.discard()}
    function touch(){p.interactOn(frame,t.Hand.MAIN_HAND)}
    function meter(){
      var a=[frame.getAnalogOutput(),t.level.getBlockEntity(t.pos(1,1,0)).getOutputSignal()]
      for(var i=2;i<=9;i++)a.push(Number(t.block(i,1,0).properties.get('power')))
      return a.join(',')
    }
    function turn(n,done){if(n==0)return done();touch();go(5,function(){turn(n-1,done)})}
    go(8,function(){
      p.setShiftKeyDown(true)
      t.hand('stick')
      touch()
      p.setShiftKeyDown(false)
      t.check('空框八格皆暗',t.has('blank') && meter()=='0,0,0,0,0,0,0,0,0,0',meter())
      touch()
      go(7,function(){
        t.check('插棒只亮一格',t.has('one') && !t.has('half') && meter()=='1,1,1,0,0,0,0,0,0,0',meter())
        t.hand('stick')
        turn(3,function(){
          t.check('三转后读四格',t.has('half') && !t.has('full') && meter()=='4,4,4,3,2,1,0,0,0,0',meter())
          turn(4,function(){
            t.check('再转四次线尾一级',t.has('full') && meter()=='8,8,8,7,6,5,4,3,2,1',meter())
            frame.discard()
            t.check('移除表盘实体',!frame.isAlive(),'removed')
            t.book()
          })
        })
      })
    })
  }
})

EVERLIT_FIELD_TRIALS.push({
  name:'投递', slug:'pearlpost', prefix:'ch5_pearlpost_', start:'ch5_start',
  steps:['pad', 'throw', 'land', 'stamp'], limit:190, room:[-4, -16, 4, 4, 8],
  play:function(t) {
    var p=t.p,go=t.later
    var Mite=Java.loadClass('net.minecraft.world.entity.monster.Endermite')
    var Box=Java.loadClass('net.minecraft.world.phys.AABB')
    var range=new Box(t.x-4,t.y,t.z-16,t.x+5,t.y+7,t.z+5)
    var before=t.level.getEntitiesOfClass(Mite,range)
    this.cleanup=function(){
      var all=t.level.getEntitiesOfClass(Mite,range)
      for(var i=0;i<all.size();i++)if(!before.contains(all.get(i)))all.get(i).discard()
    }
    t.fill(-2,0,-2,2,0,2,'end_stone')
    t.fill(-1,0,-1,1,0,1,'purpur_block')
    t.put(0,0,-12,'end_stone')
    t.hand('feather')
    p.setShiftKeyDown(true)
    var edge=t.use(1,0,0)
    t.check('错一格不能登记',edge!='cancel' && !t.has('pad'),'edge')
    var pad=t.use(0,0,0)
    p.setShiftKeyDown(false)
    t.check('外圈和紫珀中心就位',pad=='cancel' && t.has('pad') && !t.has('throw'),'16+9')
    t.stand(0.5,1,-11.5,0,3)
    go(12,function(){
      var from=p.z,health=p.getHealth()
      if (health<=6) throw Error('not safe to throw at '+health)
      t.hand('ender_pearl')
      p.getMainHandItem().use(t.level,p,t.Hand.MAIN_HAND)
      go(3,function(){
        t.check('投出一颗尚未着地',t.has('throw') && t.count('ender_pearl')==0 && !t.has('land') && Math.abs(p.z-from)<0.2,'flight')
        go(18,function(){
          var x=p.x-t.x,z=p.z-t.z
          t.check('由珍珠带到靶内',t.has('land') && !t.has('stamp') && p.z-from>9 && x>=-2 && x<3 && z>=-2 && z<3 &&
            Math.abs(p.y-t.y-1)<0.05,'jump='+(p.z-from).toFixed(2)+' damage='+(health-p.getHealth()).toFixed(1))
          var ticks=0
          function stepAside(){
            if(p.z-t.z<1.45 && ++ticks<=50){
              if(ticks==1){
                var key=Item.of('minecraft:stick')
                key.setHoverName(Text.of('everlit_ci_clear_stamp'))
                t.hand(key)
              }
              return go(1,stepAside)
            }
            t.hand('air')
            go(4,function(){
              var dz=p.z-t.z
              t.check('让开靶心再落印',dz>1.3 && dz<3.6 && !t.has('stamp'),'z='+dz.toFixed(2))
              t.hand('purple_carpet')
              t.use(0,0,0)
              go(3,function(){
                t.check('中央紫珀添上地毯',t.has('stamp') && t.count('purple_carpet')==0 && String(t.block(0,1,0).id)=='minecraft:purple_carpet','purple')
                t.book()
              })
            })
          }
          stepAside()
        })
      })
    })
  }
})

EVERLIT_FIELD_TRIALS.push({
  name:'雪靴', slug:'snowdrill', prefix:'ch6_snowdrill_', start:'ch6_start',
  steps:['bay', 'sink', 'climb', 'cross'], limit:320, room:[-3, -3, 3, 9, 7],
  play:function(t) {
    var p=t.p,go=t.later,clock=0,phase=0,footprints={},maxY=0
    var slot=Java.loadClass('net.minecraft.world.entity.EquipmentSlot').FEET
    function key(name){
      var m=Item.of('minecraft:stick')
      m.setHoverName(Text.of('everlit_ci_snow_'+name))
      t.hand(m)
    }
    t.put(0,0,0,'polished_andesite')
    t.fill(0,0,1,0,0,5,'stone')
    t.fill(0,1,1,0,1,5,'powder_snow')
    t.put(0,1,6,'polished_andesite')
    t.fill(-1,1,7,1,3,7,'glass')
    t.stand(0.5,1,0.5,0,30)
    function run(){
      var h=p.y-t.y, z=p.z-t.z
      maxY=Math.max(maxY,h)
      if(++clock>180)throw Error('snow phase '+phase+' h='+h+' z='+z+' max='+maxY+' ground='+p.onGround()+' powder='+p.isInPowderSnow)
      if(phase==0 && t.has('sink')){
        t.hand('air')
        t.check('空脚陷到一格深',Math.abs(h-1)<0.06 && z>=1 && z<2 && !t.has('climb') &&
          p.getItemBySlot(slot).isEmpty(),'feet='+h.toFixed(2))
        phase=1
        return go(6,function(){
          t.hand('leather_boots')
          p.getMainHandItem().use(t.level,p,t.Hand.MAIN_HAND)
          t.check('在雪里装备皮靴',String(p.getItemBySlot(slot).id)=='minecraft:leather_boots' && p.y-t.y<1.85,'leather')
          key('climb')
          go(1,run)
        })
      }
      if(phase==1 && h>=1.98){
        t.hand('air')
        phase=2
      }
      if(phase==2 && t.has('climb')){
        t.check('跳回雪面站稳',Math.abs(h-2)<0.05 && p.onGround() && !t.has('cross'),'top='+h.toFixed(2))
        phase=3
        key('walk')
      }
      if(phase==3){
        if(Math.abs(h-2)<0.05 && p.onGround())footprints[Math.floor(z)]=true
        if(z>=6)t.hand('air')
        if(t.has('cross')){
          var marks=Object.keys(footprints).sort().join(',')
          t.check('连续走过五格抵达出口',marks=='1,2,3,4,5,6' && z>=6 && z<7,marks)
          return t.book()
        }
      }
      go(1,run)
    }
    go(5,function(){
      p.setShiftKeyDown(true)
      t.hand('leather_boots')
      var opened=t.use(0,0,0)
      p.setShiftKeyDown(false)
      t.check('先登记未穿靴',opened=='cancel' && t.has('bay') && !t.has('sink') && p.getItemBySlot(slot).isEmpty(),'barefoot')
      key('walk')
      go(1,run)
    })
  }
})

EVERLIT_FIELD_TRIALS.push({
  name:'留书', slug:'lastpage', prefix:'final_lastpage_', start:'final_start',
  steps:['desk', 'open', 'turn', 'shelve'], limit:200, room:[-3, -4, 4, 4, 7],
  play:function(t){
    var p=t.p,go=t.later,hit=t.use
    var desk=t.pos(0,1,0),shelf=t.pos(2,1,0)
    var Menu=Java.loadClass('net.minecraft.world.inventory.LecternMenu')
    t.put(0,1,0,'lectern[facing=north]')
    t.put(-1,1,0,'lantern')
    t.put(2,1,0,'chiseled_bookshelf[facing=north]')
    t.hand(Item.of('minecraft:writable_book','{pages:["a","b","c"]}'))
    hit(0,1,0)
    go(4,function(){
      var d=t.level.getBlockEntity(desk)
      t.check('书已上桌尚未打开',t.has('desk') && !t.has('open') && d.hasBook() && d.getPage()==0 && t.count('writable_book')==0,'page=1')
      t.hand('air')
      hit(0,1,0)
      go(4,function(){
        var menu=p.containerMenu
        t.check('打开讲台的第一页',t.has('open') && !t.has('turn') && menu instanceof Menu && menu.getPage()==0,'lectern')
        menu.clickMenuButton(p,2)
        go(4,function(){
          t.check('中页不当成末页',menu.getPage()==1 && !t.has('turn'),'page=2')
          menu.clickMenuButton(p,2)
          go(4,function(){
            t.check('翻到第三页才记账',menu.getPage()==2 && d.getPage()==2 && t.has('turn') && !t.has('shelve'),'page=3')
            menu.clickMenuButton(p,3)
            go(6,function(){
              var inv=p.getInventory()
              t.check('取回原书',!d.hasBook() && t.count('writable_book')==1 && !t.has('shelve'),'one')
              if(String(p.getMainHandItem().id)!='minecraft:writable_book'){
                for(var i=0;i<inv.getContainerSize();i++){
                  if(String(inv.getItem(i).id)=='minecraft:writable_book'){
                    var book=inv.getItem(i)
                    inv.setItem(i,Item.of('minecraft:air'))
                    t.hand(book)
                    break
                  }
                }
              }
              hit(2,1,0,'NORTH')
              go(5,function(){
                var storage=t.level.getBlockEntity(shelf),slot=storage.getLastInteractedSlot()
                t.check('书架空格收到原书',t.has('shelve') && slot>=0 && String(storage.getItem(slot).id)=='minecraft:writable_book' &&
                  t.count('writable_book')==0,'slot='+slot)
                t.book()
              })
            })
          })
        })
      })
    })
  }
})
