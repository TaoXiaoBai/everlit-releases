// priority: -500
// 保持第 0 刻，在正式脚本读取本世界配方、启用生存规则后检查。
// 只在 CI 启动测试时由 boot_test.sh 拷进服务端，不随整合包发布。
// 启动测试用同一个世界启动三次：
//   第一次跑全部自测，最后留下一座点亮的灯塔（“探针”），结果写到 selftest.json；
//   第二次检查探针在重启后是否还在，再量三种场景的每刻耗时，结果写到 selftest_second.json。
//   第三次复核专家规则、配方和连续生产，结果写到 selftest_expert.json。
// 每一项测试单独捕获异常：一项写错了不影响其他项，异常本身记为不通过。
// 写法：只用 var 和具名函数（Rhino 对回调里的 const 会报 redeclaration）。

var EVERLIT_SELFTEST_OUT = 'kubejs/exported/everlit/'
var EVERLIT_SELFTEST_RESULTS = []

function everlitSelftestRecord(name, ok, detail) {
  EVERLIT_SELFTEST_RESULTS.push({ name: name, ok: ok ? true : false, detail: String(detail) })
}

function everlitSelftestGroup(name, action) {
  try {
    action()
  } catch (error) {
    everlitSelftestRecord(name + '：没有抛异常', false, error)
  }
}

function everlitSelftestWrite(file, finished) {
  try {
    JsonIO.write(EVERLIT_SELFTEST_OUT + file, { finished: finished, results: EVERLIT_SELFTEST_RESULTS })
  } catch (error) {
    console.warn('[everlit-ci] 写自测结果失败: ' + error)
  }
}

// ---------- 任务书 ----------

// JsonIO.read 读回来的值可能是普通的数和字符串，也可能包了一层。这两个函数两种都能处理。
function everlitSelftestNum(value) {
  return parseFloat(String(value).replace(/"/g, ''))
}

function everlitSelftestStr(value) {
  return String(value).replace(/^"|"$/g, '')
}

// 按真实配方的形状组装样例。两条等价配方可能共用同一张网格，工作台选中的那条也必须能登记。
function everlitSelftestBench(server) {
  var list = JsonIO.read(EVERLIT_SELFTEST_OUT + 'quests_expected.json').get('bench')
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Shape = Java.loadClass('net.minecraft.world.item.crafting.ShapedRecipe')
  var Grid = Java.loadClass('net.minecraft.world.inventory.TransientCraftingContainer')
  var Type = Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
  var List = Java.loadClass('net.minecraft.core.NonNullList')
  var Stack = Java.loadClass('net.minecraft.world.item.ItemStack')
  var manager = server.getRecipeManager()
  var level = server.getLevel('minecraft:overworld')
  var entries = {}
  for (var i = 0; i < list.size(); i++) {
    var row = list.get(i)
    entries[everlitSelftestStr(row.get('id'))] = {
      adv: everlitSelftestStr(row.get('adv')),
      out: everlitSelftestStr(row.get('out')),
      count: everlitSelftestNum(row.get('count'))
    }
  }
  var bad = [], checked = 0
  function probe(id, entry) {
    if (!server.getAdvancements().getAdvancement(new Resource(entry.adv))) return '缺少进度'
    var recipe = manager.byKey(new Resource(id)).orElse(null)
    if (!recipe) return '配方未载入'
    var width = recipe instanceof Shape ? recipe.getWidth() : 3
    var grid = List.withSize(9, Stack.EMPTY)
    var ingredients = recipe.getIngredients()
    for (var n = 0; n < ingredients.size(); n++) {
      var choices = ingredients.get(n).getItemIds().toArray()
      if (choices.length) grid.set(3 * Math.floor(n / width) + n % width, Item.of(String(choices[0])))
    }
    var table = new Grid(null, 3, 3, grid)
    if (!recipe.matches(table, level)) return '样例不匹配'
    var product = recipe.assemble(table, level.registryAccess())
    if (String(product.id) != entry.out || product.getCount() != entry.count) return '产物不符 ' + product
    var actual = manager.getRecipeFor(Type.CRAFTING, table, level).orElse(null)
    if (!actual) return '工作台无结果'
    var picked = entries[String(actual.getId())]
    if (!picked || picked.adv != entry.adv) return '匹配到其他配方 ' + actual.getId()
    return ''
  }
  for (var key in entries) {
    try {
      var issue = probe(key, entries[key])
      if (issue) bad.push(key + ' ' + issue)
      else checked++
    } catch (error) {
      bad.push(key + ' ' + error)
    }
  }
  everlitSelftestRecord('手工作品 · 逐条合成与工作台匹配', list.size() >= 240 && checked == list.size(),
    checked + '/' + list.size() + ' ' + bad.join(', '))
}

function everlitSelftestSurveys(server) {
  var registries = Java.loadClass('net.minecraft.core.registries.Registries')
  var registry = server.registryAccess().registryOrThrow(registries.BIOME)
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var active = {}, bad = [], count = 0, dimensions = 0
  for (var id in global.everlitSurveys) {
    var rule = global.everlitSurveys[id]
    var dim = rule.dimension
    count++
    if (!active[dim]) {
      active[dim] = {}
      dimensions++
      var level = server.getLevel(dim)
      if (level) {
        var biomes = level.getChunkSource().getGenerator().getBiomeSource().possibleBiomes().iterator()
        while (biomes.hasNext()) active[dim][String(registry.getKey(biomes.next().value()))] = true
      } else bad.push(dim)
    }
    if (!active[dim][id]) bad.push(dim + ' / ' + id)
    if (String(Item.of(rule.sample).id) != rule.sample) bad.push(rule.sample)
    if (!server.getAdvancements().getAdvancement(new Resource('everlit', 'survey/' + rule.key))) bad.push(rule.key)
  }
  everlitSelftestRecord('实地勘察 · 维度群系源、随身用品与登记进度',
    count == 144 && dimensions == 14 && !bad.length, dimensions + ' 个维度，' + count + ' 项。' + bad.join(', '))
}

function everlitSelftestInspections(server) {
  var blocks = Java.loadClass('net.minecraftforge.registries.ForgeRegistries').BLOCKS
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var panels = global.everlitInspections
  var bad = [], count = 0, properties = 0
  for (var id in panels) {
    var rule = panels[id]
    count++
    var target = blocks.getValue(new Resource(id))
    if (!target || !blocks.containsKey(new Resource(id))) {
      bad.push(id)
      continue
    }
    if (!server.getAdvancements().getAdvancement(new Resource('everlit', 'inspection/' + rule.key))) {
      bad.push(rule.key)
    }
    var fixtures = rule.fixtures || []
    for (var i = 0; i < fixtures.length; i++) {
      if (!blocks.containsKey(new Resource(fixtures[i].block))) bad.push(fixtures[i].block)
    }
    if (!rule.state) continue
    // 验证登记使用的键名及序列化值确实属于这个方块。
    var definition = target.getStateDefinition()
    for (var name in rule.state) {
      var prop = definition.getProperty(name)
      properties++
      if (!prop || !prop.getValue(rule.state[name]).isPresent()) bad.push(id + '.' + name + '=' + rule.state[name])
    }
  }
  everlitSelftestRecord('现场巡检 · 目标、设施、属性取值与登记进度',
    count == 192 && properties > 0 && bad.length == 0, count + ' 项，' + properties + ' 个属性条件。' + bad.join(', '))
}

// 与 FTB Quests 登录时调用同一个封包入口。只在测试服构造，不向玩家发送。
// 构造时超过原版上限也会抛错，由独立测试组记录，不影响后续任务条件检查。
function everlitSelftestQuestSync() {
  var ServerQuestFile = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile')
  var SyncQuestsMessage = Java.loadClass('dev.ftb.mods.ftbquests.net.SyncQuestsMessage')
  var packet = new SyncQuestsMessage(ServerQuestFile.INSTANCE).toPacket()
  // Forge 返回缓冲区副本，读取后立即释放。
  var data = packet.getInternalData()
  try {
    var bytes = data.readableBytes()
    var limit = 1048576
    everlitSelftestRecord('任务书 · 登录同步大小', bytes > 0 && bytes <= limit,
      bytes + ' 字节，上限 ' + limit + '，余量 ' + (limit - bytes))
  } finally {
    data.release()
  }
}

// 进独立服务器时，Forge 把每张注册表的名单各发一个包。单机走内存不受限，联机时超过上限谁都进不来。
// 上限在 config/packetfixer.properties。登录那一段还没有压缩，再大也不能超过帧头三个字节能写的 2,097,151。
function everlitSelftestLoginNames() {
  var limit = 2000000
  var rows = []
  var tables = Java.loadClass('net.minecraftforge.registries.RegistryManager').ACTIVE.takeSnapshot(false).entrySet().iterator()
  while (tables.hasNext()) {
    var table = tables.next()
    rows.push([String(table.getKey()), Number(table.getValue().getPacketData().readableBytes())])
  }
  rows.sort(function (a, b) { return b[1] - a[1] })
  everlitSelftestRecord('登录名单 · 最大的一张', rows.length > 10 && rows[0][1] <= limit,
    rows.slice(0, 4).map(function (row) { return row[0] + ' ' + row[1] }).join('，') + ' 字节，上限 ' + limit)
}

function everlitSelftestQuests(server) {
  var expected = JsonIO.read(EVERLIT_SELFTEST_OUT + 'quests_expected.json')
  if (expected == null) {
    everlitSelftestRecord('任务书：有期望值文件', false, '没有 quests_expected.json')
    return
  }
  var ServerQuestFile = Java.loadClass('dev.ftb.mods.ftbquests.quest.ServerQuestFile')
  var ItemTask = Java.loadClass('dev.ftb.mods.ftbquests.quest.task.ItemTask')
  var file = ServerQuestFile.INSTANCE
  var chapters = file.getAllChapters()
  var quests = 0
  var tasks = 0
  var rewards = 0
  var badItems = []
  var unknown = []
  var byId = {}
  var chapterByQuest = {}
  for (var ci = 0; ci < chapters.size(); ci++) {
    var list = chapters.get(ci).getQuests()
    for (var qi = 0; qi < list.size(); qi++) {
      var quest = list.get(qi)
      quests++
      chapterByQuest[String(quest.getCodeString())] = String(chapters.get(ci).getCodeString())
      rewards += quest.getRewards().size()
      var taskList = quest.getTasksAsList()
      for (var ti = 0; ti < taskList.size(); ti++) {
        var task = taskList.get(ti)
        tasks++
        byId[String(task.getCodeString())] = task
        var title = String(task.getRawTitle())
        if (title.indexOf('Unknown type') >= 0) {
          unknown.push(String(quest.getRawTitle()) + '：' + title)
        }
        if (task instanceof ItemTask) {
          var stack = task.getItemStack()
          var id = String(stack.id)
          if (stack.isEmpty() || id == 'ftbquests:missing_item' || id == 'minecraft:air') {
            badItems.push(String(quest.getRawTitle()) + '：' + id)
          }
        }
      }
    }
  }
  everlitSelftestRecord('任务书：章节数对', chapters.size() == everlitSelftestNum(expected.get('chapters')), '读到 ' + chapters.size() + '，应有 ' + expected.get('chapters'))
  everlitSelftestRecord('任务书：任务数对', quests == everlitSelftestNum(expected.get('quests')), '读到 ' + quests + '，应有 ' + expected.get('quests'))
  everlitSelftestRecord('任务书：完成条件数对', tasks == everlitSelftestNum(expected.get('tasks')), '读到 ' + tasks + '，应有 ' + expected.get('tasks'))
  everlitSelftestRecord('任务书：奖励数对', rewards == everlitSelftestNum(expected.get('rewards')), '读到 ' + rewards + '，应有 ' + expected.get('rewards'))
  everlitSelftestRecord('任务书：没有不认识的条件类型', unknown.length == 0, unknown.join('；'))
  everlitSelftestRecord('任务书：条件里的物品都存在', badItems.length == 0, badItems.join('；'))

  var stock = global.everlitDispatchStock
  var desks = global.everlitDispatchDesks
  var matched = 0
  for (var si = 0; si < stock.length; si++) {
    for (var di = 0; di < desks.length; di++) {
      var goal = stock[si].goals[desks[di].guild]
      if (chapterByQuest[goal] == stock[si].chapter) matched++
    }
  }
  everlitSelftestRecord('任务书：六家六阶备料记录与加单查询一致', matched == 36, matched + '/36')

  // 按标签算的条件：标签里的物品要算数，不相干的物品不能算数
  var tagTasks = expected.get('tag_tasks')
  for (var k = 0; k < tagTasks.size(); k++) {
    var entry = tagTasks.get(k)
    var tag = everlitSelftestStr(entry.get('tag'))
    var questKey = everlitSelftestStr(entry.get('quest'))
    var found = byId[everlitSelftestStr(entry.get('task_id'))]
    if (!found) {
      everlitSelftestRecord('任务书：' + questKey + ' 的标签条件能找到', false, '没有编号 ' + entry.get('task_id'))
      continue
    }
    var members = Ingredient.of('#' + tag).getItemIds()
    var first = members.size() > 0 ? String(members.iterator().next()) : ''
    var accepts = first != '' && found.test(Item.of(first))
    if (tag == 'everlit:luv_assembly') {
      accepts = accepts && found.test(Item.of('gtceu:luv_machine_hull')) && found.test(Item.of('gtceu:luv_assembler'))
    }
    var rejects = !found.test(Item.of('minecraft:bedrock'))
    everlitSelftestRecord('任务书：' + questKey + ' 认 #' + tag + ' 里的物品', accepts && rejects, '成员 ' + members.size() + ' 个，拿 ' + first + ' 试：' + accepts + '；基岩不算：' + rejects)
  }
}

// 走注册表里的实际处理器，用同一份模板两次放置，检查旋转和副本隔离。无需改动玩家世界。
function everlitCheckStructureAnchors(server) {
  var prefix = 'net.minecraft.world.level.levelgen.structure.templatesystem.'
  var Template = Java.loadClass(prefix + 'StructureTemplate')
  var Info = Java.loadClass(prefix + 'StructureTemplate$StructureEntityInfo')
  var Block = Java.loadClass(prefix + 'StructureTemplate$StructureBlockInfo')
  var Settings = Java.loadClass(prefix + 'StructurePlaceSettings')
  var Rotation = Java.loadClass('net.minecraft.world.level.block.Rotation')
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Tag = Java.loadClass('net.minecraft.nbt.CompoundTag')
  var Res = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Reg = Java.loadClass('net.minecraft.core.registries.Registries')
  var List = Java.loadClass('java.util.ArrayList')
  var registry = server.registryAccess().registryOrThrow(Reg.PROCESSOR_LIST)
  // 用真实注册表确认追加到了目标列表，空处理器仍为空。不能只看 JSON 是否存在。
  var base = 'kubejs/data/everlit/lithostitched/worldgen_modifier/'
  var named = JsonIO.read(base + 'structure_lists.json').get('processor_lists')
  var specific = JsonIO.read(base + 'structure_pools.json')
  var targets = specific.get('locations')
  var pools = specific.get('template_pools')
  var expected = registry.get(new Res('everlit:structure_anchors')).list().get(0)
  var missing = []
  for (var a = 0; a < named.size(); a++) {
    var id = everlitSelftestStr(named.get(a))
    var entries = registry.get(new Res(id)).list()
    if (!entries.size() || !entries.get(entries.size() - 1).equals(expected)) missing.push(id)
  }
  everlitSelftestRecord('指定结构列表末尾有坐标修正，未覆盖原版空列表',
    missing.length == 0 && registry.get(new Res('minecraft:empty')).list().isEmpty(), missing.join(','))
  var selected = {}
  for (var b = 0; b < targets.size(); b++) selected[everlitSelftestStr(targets.get(b))] = false
  var Single = Java.loadClass('net.minecraft.world.level.levelgen.structure.pools.SinglePoolElement')
  var poolRegistry = server.registryAccess().registryOrThrow(Reg.TEMPLATE_POOL)
  var random = Java.loadClass('net.minecraft.util.RandomSource').create(211)
  for (var c = 0; c < pools.size(); c++) {
    var pool = poolRegistry.get(new Res(everlitSelftestStr(pools.get(c))))
    var items = pool.getShuffledTemplates(random)
    for (var d = 0; d < items.size(); d++) {
      var element = items.get(d)
      if (!(element instanceof Single)) continue
      var name = String(element.getTemplate().left().orElse(null))
      if (selected[name] === undefined) continue
      var list = element.getProcessors().value().list()
      if (list.size() && list.get(list.size() - 1).equals(expected)) selected[name] = true
    }
  }
  var absent = Object.keys(selected).filter(function (key) { return !selected[key] })
  everlitSelftestRecord('指定拼图模板保留原规则并追加坐标修正', absent.length == 0, absent.join(','))

  var level = server.overworld()
  var tag = new Tag()
  tag.putString('id', 'minecraft:glow_item_frame')
  tag.putInt('TileX', -500)
  tag.putByte('ItemRotation', 4)
  var source = new List()
  var local = new Pos(0, 1, 1)
  source.add(new Info(new Vec(0.5, 1.03125, 1.5), local, tag))
  var settings = new Settings().setRotation(Rotation.CLOCKWISE_90)
  var rules = registry.get(new Res('dungeons_arise:mechanical_nest_main')).list()
  for (var i = 0; i < rules.size(); i++) settings.addProcessor(rules.get(i))
  var origin = new Pos(90, 100, 80)
  var first = Template.processEntityInfos(null, level, origin, settings, source).get(0)
  var second = Template.processEntityInfos(null, level, new Pos(-25, 106, 75), settings, source).get(0)
  everlitSelftestRecord('旋转后展示框跟随放置点且保留原模板',
    first.nbt.getInt('TileX') == 89 && first.nbt.getInt('TileY') == 101 && first.nbt.getInt('TileZ') == 80 &&
    second.nbt.getInt('TileX') == -26 && first.nbt.getByte('ItemRotation') == 4 && tag.getInt('TileX') == -500, first.nbt)

  var old = new Tag()
  old.putString('id', 'minecraft:sculk_sensor')
  old.putInt('last_vibration_frequency', 1)
  var listener = new Tag()
  listener.put('source', new Tag())
  old.put('listener', listener)
  var sensor = Java.loadClass('net.minecraft.world.level.block.Blocks').SCULK_SENSOR.defaultBlockState()
  var raw = new Block(local, sensor, old)
  var processor = rules.get(rules.size() - 1)
  var clean = processor.process(level, origin, origin, raw, raw, settings, null)
  everlitSelftestRecord('重建旧监听器并保留频率', !clean.nbt().contains('listener') &&
    clean.nbt().getInt('last_vibration_frequency') == 1 && old.contains('listener'), clean.nbt())
  listener.put('selector', new Tag())
  var valid = processor.process(level, origin, origin, raw, raw, settings, null)
  everlitSelftestRecord('已有 selector 的监听器不变', valid.nbt().equals(old), valid.nbt())
}

// ---------- 首领的住处找不找得到 ----------

// 第一章只有远征会需要打两个首领。它们住在固定的结构里，这里用和 /locate 指令相同的办法从出生点找一次。
// 找不到就说明玩家在这个世界里很难完成这一章，要回头改设计。
// 只在 CI 已加载的出生区块取样。按原始注册名计数，不能从统一后的掉落倒推矿脉。
function everlitSurveyOres(server) {
  var level = server.getLevel('minecraft:overworld')
  var spawn = level.getSharedSpawnPos()
  var blocks = {}
  var metals = everlitOreMetals()
  var columns = 0
  var p = Java.loadClass('net.minecraft.core.BlockPos')
  for (var dx = -96; dx <= 96; dx += 6) {
    for (var dz = -96; dz <= 96; dz += 6) {
      var x = spawn.getX() + dx
      var z = spawn.getZ() + dz
      if (!level.hasChunkAt(new p(x, 64, z))) continue
      columns++
      for (var y = -60; y <= 96; y += 2) {
        var id = String(level.getBlock(x, y, z).id)
        if (metals[id] || id.indexOf('_ore') >= 0 || id.indexOf(':ore_') >= 0) blocks[id] = (blocks[id] || 0) + 1
      }
    }
  }
  JsonIO.write(EVERLIT_SELFTEST_OUT + 'ore_survey.json', {columns: columns, blocks: blocks, samples: columns * 79})
  var duplicates = Object.keys(blocks).filter(function (id) {
    return everlitUnexpectedOre(id, metals)
  })
  everlitSelftestRecord('出生区没有额外的同类散矿', duplicates.length == 0, duplicates.join(','))
  everlitSelftestRecord('出生区矿物取样', columns > 0 && Object.keys(blocks).length > 0, columns + ' 列，矿物方块 ' + Object.keys(blocks).length + ' 种')
}

// 新模组的方块名未必含矿种。按实际标签识别，漏标的深层黄铀矿等另按注册名查。
var EVERLIT_ORE_SOURCES = {
  tin: 'mekanism', lead: 'mekanism', uranium: 'mekanism', osmium: 'mekanism',
  nickel: 'immersiveengineering', zinc: 'create', silver: 'occultism'
}

function everlitOreMetals() {
  var metals = {}
  Object.keys(EVERLIT_ORE_SOURCES).forEach(function (metal) {
    var ids = Ingredient.of('#forge:ores/' + metal).getItemIds().iterator()
    while (ids.hasNext()) metals[String(ids.next())] = metal
  })
  return metals
}

function everlitUnexpectedOre(id, metals) {
  var mod = id.split(':')[0]
  // 龙洞仍可放普通银矿。散矿是否移除另从生物群系的生成列表判断。
  if (mod == 'gtceu' || id == 'iceandfire:silver_ore') return false
  var metal = metals[id]
  if (!metal) {
    var name = id.match(/^[^:]+:(?:deepslate_)?(?:ore_([a-z]+)|([a-z]+)_ore)(?:_deepslate)?$/)
    if (!name) return false
    metal = name[1] || name[2]
    if (metal == 'yellorite') metal = 'uranium'
  }
  return !!EVERLIT_ORE_SOURCES[metal] && EVERLIT_ORE_SOURCES[metal] != mod
}

// 区块抽样可能恰好漏掉某种矿。另查本次服务器实际加载的修改器，避免同名数据包覆盖失效。
function everlitCheckOreModifiers(server) {
  var key = Java.loadClass('net.minecraft.resources.ResourceKey')
  var loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var registry = server.registryAccess().registryOrThrow(key.createRegistryKey(new loc('forge', 'biome_modifier')))
  var ids = ['thermal:ore_tin', 'thermal:ore_lead', 'thermal:ore_nickel', 'thermal:ore_silver',
             'immersiveengineering:silver', 'immersiveengineering:lead', 'immersiveengineering:uranium',
             'bigreactors:yellorite', 'bigreactors:yellorite_deepslate']
  for (var i = 0; i < ids.length; i++) {
    var modifier = registry.get(new loc(ids[i]))
    var kind = modifier == null ? 'missing' : String(modifier.getClass().getSimpleName())
    everlitSelftestRecord('散矿覆盖 ' + ids[i], kind == 'NoneBiomeModifier', kind)
  }
}

// 查主世界实际挂载的特征。矿石方块可能来自龙洞，注册表里存在特征也不代表它还会生成。
function everlitCheckOreFeatures(server) {
  var registries = Java.loadClass('net.minecraft.core.registries.Registries')
  var features = server.registryAccess().registryOrThrow(registries.PLACED_FEATURE)
  var level = server.getLevel('minecraft:overworld')
  var biomes = level.getChunkSource().getGenerator().getBiomeSource().possibleBiomes().iterator()
  var active = {}
  while (biomes.hasNext()) {
    var steps = biomes.next().value().getGenerationSettings().features()
    for (var i = 0; i < steps.size(); i++) {
      var list = steps.get(i).iterator()
      while (list.hasNext()) {
        var id = String(features.getKey(list.next().value()))
        active[id] = (active[id] || 0) + 1
      }
    }
  }
  var removed = ['iceandfire:silver_ore', 'bigreactors:yellorite_ore', 'bigreactors:yellorite_deepslate_ore']
  var kept = ['mekanism:ore_tin_small', 'mekanism:ore_tin_large', 'mekanism:ore_lead_normal',
    'mekanism:ore_uranium_small', 'mekanism:ore_uranium_buried', 'mekanism:ore_osmium_upper',
    'mekanism:ore_osmium_middle', 'mekanism:ore_osmium_small', 'create:zinc_ore',
    'immersiveengineering:nickel', 'immersiveengineering:deep_nickel', 'immersiveengineering:bauxite',
    'occultism:ore_silver', 'occultism:ore_silver_deepslate', 'iceandfire:sapphire_ore',
    'iceandfire:fire_dragon_cave', 'iceandfire:ice_dragon_cave', 'iceandfire:lightning_dragon_cave',
    'iceandfire:fire_dragon_roost', 'iceandfire:ice_dragon_roost', 'iceandfire:lightning_dragon_roost']
  var extra = removed.filter(function (id) { return active[id] })
  var missing = kept.filter(function (id) { return !active[id] })
  everlitSelftestRecord('主世界停用的散矿特征', extra.length == 0, extra.join(','))
  everlitSelftestRecord('主世界保留矿源、龙洞和龙巢', missing.length == 0, missing.join(','))
}

// 检查每个匹配项。只取首个配方会让结果随加载顺序改变。
function everlitCheckOresInFurnaces(server) {
  var Container = Java.loadClass('net.minecraft.world.SimpleContainer')
  var Type = Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
  var manager = server.getRecipeManager()
  var level = server.getLevel('minecraft:overworld')
  var grid = new Container(1)
  function check(metal, raw, expected, kind, type) {
    grid.setItem(0, Item.of(raw))
    var matches = manager.getRecipesFor(type, grid, level)
    var result = []
    var ok = matches.size() > 0
    for (var i = 0; i < matches.size(); i++) {
      var recipe = matches.get(i)
      var made = recipe.assemble(grid, level.registryAccess())
      result.push(recipe.getId() + ' → ' + made.id + ' × ' + made.getCount())
      if (made.id != 'gtceu:' + metal + '_ingot' || made.getCount() != expected) ok = false
    }
    everlitSelftestRecord(kind + ' ' + raw + ' 应得 ' + expected + ' 锭', ok, result.join('，') || '无匹配')
  }
  function checkMetal(metal) {
    var ores = {}
    var rich = {}
    var rocks = ['basalt', 'blackstone', 'netherrack', 'endstone']
    for (var i = 0; i < rocks.length; i++) rich['gtceu:' + rocks[i] + '_' + metal + '_ore'] = true
    var tags = ['#forge:ores/', '#forge:raw_materials/']
    for (var t = 0; t < tags.length; t++) {
      var tag = tags[t] + metal
      var it = Ingredient.of(tag).getItemIds().iterator()
      if (!it.hasNext()) throw Error(tag + ' 为空')
      while (it.hasNext()) ores[String(it.next())] = true
    }
    Object.keys(rich).forEach(function (id) {
      if (!ores[id]) throw Error('整矿没有加入标签 ' + id)
    })
    Object.keys(ores).sort().forEach(function (id) {
      check(metal, id, rich[id] ? 2 : 1, '熔炉', Type.SMELTING)
      check(metal, id, rich[id] ? 2 : 1, '高炉', Type.BLASTING)
    })
  }
  checkMetal('tin')
  checkMetal('lead')
  checkMetal('silver')
}

// 走本次加载的熔炉配方和反应堆固体入口判定，不靠物品名或材料标签猜测。
function everlitCheckOreSupply(server, raw, ingot) {
  var Container = Java.loadClass('net.minecraft.world.SimpleContainer')
  var Type = Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
  var level = server.getLevel('minecraft:overworld')
  var grid = new Container(1)
  grid.setItem(0, Item.of(raw))
  var match = server.getRecipeManager().getRecipeFor(Type.SMELTING, grid, level)
  if (!match.isPresent()) {
    everlitSelftestRecord('矿物熔炼 ' + raw, false, '无熔炉配方')
    return
  }
  var made = match.get().assemble(grid, level.registryAccess())
  var detail = String(match.get().getId()) + ' → ' + made.id + ' × ' + made.getCount()
  everlitSelftestRecord('矿物熔炼 ' + raw, String(made.id) == ingot && made.getCount() == 1, detail)
  if (ingot == 'gtceu:uranium_ingot') {
    // isValidSource 同时接受固体和流体，Rhino 会把 ItemStack 视为两者。直接查固体映射。
    var Mappings = Java.loadClass('it.zerono.mods.extremereactors.api.reactor.ReactantMappingsRegistry')
    var fuel = Mappings.getFromSolid(made)
    var usable = fuel.isPresent() && fuel.get().getProduct().getType().isFuel() && fuel.get().getProductAmount() > 0
    everlitSelftestRecord('反应堆接受 ' + raw + ' 的熔炼产物', usable, detail +
      (fuel.isPresent() ? '，燃料量 ' + fuel.get().getProductAmount() : '，无固体映射'))
  }
}

// 使用游戏实际解析的击杀条件。只判断谓词，不击杀实体、不写玩家进度。
function everlitSelftestWeek(server) {
  var api = global.everlitWeekTest
  var monday = 1797206400000 // 2026-12-14 00:00 UTC
  var week = api.number(monday)
  everlitSelftestRecord('周一 UTC 零点准确换题', api.number(monday - 1) == week - 1 &&
    api.number(monday + 604799999) == week && api.number(monday + 604800000) == week + 1, String(week))
  var level = server.overworld()
  var fake = Java.loadClass('net.minecraftforge.common.util.FakePlayerFactory').getMinecraft(level)
  var hand = Java.loadClass('net.minecraft.world.InteractionHand').MAIN_HAND
  var previous = fake.getItemInHand(hand)
  var damage = level.damageSources()
  try {
    for (var n = 0; n < 6; n++) {
      var row = api.topic(n)
      if (row.goal) {
        everlitSelftestRecord('单塔周常 ' + row.goal + ' 批', api.topic(n + 6).goal == 8 + 2 * n, String(n))
        continue
      }
      var boss = level.createEntity(row.boss)
      fake.setItemInHand(hand, Item.of(row.weapon))
      var melee = damage.playerAttack(fake)
      var arrow = damage.arrow(level.createEntity('minecraft:arrow'), fake)
      var ok = boss && api.strike(row, row.boss, melee) == fake && !api.strike(row, row.boss, arrow) &&
        !api.strike(row, 'minecraft:cow', melee) && !api.strike(row, row.boss, damage.onFire())
      fake.setItemInHand(hand, Item.of('minecraft:stick'))
      everlitSelftestRecord('周常限定最后一击 ' + row.boss, ok && !api.strike(row, row.boss, melee), String(melee.getType()))
    }
  } finally {
    fake.setItemInHand(hand, previous)
  }
}

function everlitSelftestTrials(server) {
  var level = server.overworld()
  var fake = Java.loadClass('net.minecraftforge.common.util.FakePlayerFactory').getMinecraft(level)
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Id = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Predicate = Java.loadClass('net.minecraft.advancements.critereon.EntityPredicate')
  var damage = level.damageSources()
  function get(key) {
    var entry = server.getAdvancements().getAdvancement(new Id('everlit', 'trial/' + key))
    if (!entry) throw Error('挑战进度缺失 ' + key)
    return entry
  }
  var recipes = ['race_nether', 'race_sky', 'race_end', 'rate_artisan', 'rate_nexus',
    'rate_arcane', 'rate_expedition', 'rate_harvest', 'rate_builder']
  recipes.forEach(get)
  everlitSelftestRecord('限时出货与速通进度注册', recipes.length == 9, recipes.join(','))
  var previous = fake.getItemInHand(Hand.MAIN_HAND)
  try {
    var target = function (pair) {
      var criterion = get('strike_' + pair[0]).getCriteria().get('record').getTrigger()
      function check(id, item, hit, expected) {
        fake.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:' + item))
        var mob = level.createEntity('minecraft:' + id)
        var actual = criterion.matches(fake, Predicate.createContext(fake, mob), hit)
        everlitSelftestRecord('限定近战 ' + pair[0] + ' ' + id + ' ' + item + ' ' + hit, actual === expected, String(actual))
      }
      check(pair[0], pair[1], damage.playerAttack(fake), true)
      check(pair[0], 'stick', damage.playerAttack(fake), false)
      check('cow', pair[1], damage.playerAttack(fake), false)
      check(pair[0], pair[1], damage.onFire(), false)
      check(pair[0], pair[1], damage.arrow(level.createEntity('minecraft:arrow'), fake), false)
    }
    target(['zombie', 'wooden_sword'])
    target(['skeleton', 'stone_axe'])
    target(['creeper', 'iron_pickaxe'])
  } finally {
    fake.setItemInHand(Hand.MAIN_HAND, previous)
  }
}

function everlitCheckSpawnZone(server) {
  var level = server.overworld()
  var spawn = level.getSharedSpawnPos()
  var Factory = Java.loadClass('net.minecraftforge.event.ForgeEventFactory')
  var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType')
  function fire(id, dx, dz, reason, expected) {
    var mob = level.createEntity(id)
    mob.setPos(spawn.getX() + dx, spawn.getY(), spawn.getZ() + dz)
    Factory.onFinalizeSpawn(mob, level, level.getCurrentDifficultyAt(spawn), reason, null, null)
    var result = mob.isSpawnCancelled()
    everlitSelftestRecord('出生区 ' + id + ' ' + reason + ' ' + dx + ',' + dz, result === expected, String(result))
  }
  fire('minecraft:elder_guardian', 300, 400, Spawn.NATURAL, true)
  fire('minecraft:elder_guardian', 301, 400, Spawn.NATURAL, false)
  fire('minecraft:elder_guardian', 500, 0, Spawn.STRUCTURE, true)
  fire('minecraft:elder_guardian', 0, 0, Spawn.COMMAND, false)
  fire('minecraft:ravager', -500, 0, Spawn.CHUNK_GENERATION, true)
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries')
  var types = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').STRUCTURE_PLACEMENT
  var sets = server.registryAccess().registryOrThrow(Registries.STRUCTURE_SET)
  var state = level.getChunkSource().getGeneratorState()
  var startX = Math.floor(spawn.getX() / 16)
  var startZ = Math.floor(spawn.getZ() / 16)
  var seen = 0
  var near = 0
  var leaks = []
  sets.keySet().forEach(function (key) {
    var place = sets.get(key).placement()
    if (String(types.getKey(place.type())) !== 'everlit:spawn_zone') return
    seen++
    var step = place.spacing()
    // 对于一个分布格，原版只可能尝试其唯一候选。多走一格覆盖两端不对齐的边界。
    for (var x = startX - 32; x <= startX + 32 + step; x += step) {
      for (var z = startZ - 32; z <= startZ + 32 + step; z += step) {
        var pos = place.getPotentialStructureChunk(level.getSeed(), x, z)
        var dx = pos.x * 16 - spawn.getX()
        var dz = pos.z * 16 - spawn.getZ()
        if (dx * dx + dz * dz > 500 * 500) continue
        near++
        if (place.isStructureChunk(state, pos.x, pos.z)) leaks.push(String(key))
      }
    }
  })
  everlitSelftestRecord('出生区高危结构组', seen === 51 && near > 0 && !leaks.length,
    seen + ' 组，区内 ' + near + ' 个候选，漏过 ' + leaks.join(','))
}

function everlitSelftestLocate(server) {
  everlitSelftestGroup('出生区安全', function () { everlitCheckSpawnZone(server) })
  everlitSelftestGroup('散矿覆盖', function () { everlitCheckOreModifiers(server) })
  everlitSelftestGroup('散矿生成特征', function () { everlitCheckOreFeatures(server) })
  everlitSelftestGroup('整矿和粗矿的熔炉与高炉产量', function () { everlitCheckOresInFurnaces(server) })
  everlitSelftestGroup('银矿供料', function () { everlitCheckOreSupply(server, 'occultism:raw_silver', 'gtceu:silver_ingot') })
  everlitSelftestGroup('铀矿供料', function () { everlitCheckOreSupply(server, 'mekanism:raw_uranium', 'gtceu:uranium_ingot') })
  everlitSelftestGroup('出生区矿物', function () { everlitSurveyOres(server) })
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries')
  var ResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey')
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var HolderSet = Java.loadClass('net.minecraft.core.HolderSet')
  var ArrayList = Java.loadClass('java.util.ArrayList')
  var registry = server.registryAccess().registryOrThrow(Registries.STRUCTURE)
  // 要找哪些结构、在哪个维度找，来自首领清单（design/sheets/loot.csv）。自己召唤的首领没有住处，跳过。
  var bosses = everlitSelftestBossList()
  var targets = []
  for (var b = 0; b < bosses.length; b++) {
    if (bosses[b].structure != '') {
      targets.push([bosses[b].structure, bosses[b].entity + ' 的住处', bosses[b].dimension])
    }
  }
  for (var i = 0; i < targets.length; i++) {
    var id = targets[i][0]
    var label = targets[i][1]
    var level = server.getLevel(targets[i][2])
    if (level == null) {
      everlitSelftestRecord('从出生点能找到' + label, false, '没有维度 ' + targets[i][2])
      continue
    }
    var spawn = level.getSharedSpawnPos()
    try {
      var started = Date.now()
      var holder = registry.getHolder(ResourceKey.create(Registries.STRUCTURE, new ResourceLocation(id)))
      if (!holder.isPresent()) {
        everlitSelftestRecord('从出生点能找到' + label, false, '结构注册表里没有 ' + id)
        continue
      }
      var list = new ArrayList()
      list.add(holder.get())
      var found = level.getChunkSource().getGenerator().findNearestMapStructure(level, HolderSet.direct(list), spawn, 100, false)
      var seconds = Math.round((Date.now() - started) / 100) / 10
      if (found == null) {
        everlitSelftestRecord('从出生点能找到' + label, false, id + '：搜索范围内没有，用时 ' + seconds + ' 秒')
      } else {
        var pos = found.getFirst()
        var dx = pos.getX() - spawn.getX()
        var dz = pos.getZ() - spawn.getZ()
        var distance = Math.round(Math.sqrt(dx * dx + dz * dz))
        if (id == 'alexscaves:volcano') {
          everlitSelftestRecord('四阶讨伐：火山结构内可登记，出生点不可登记',
            global.everlitInVolcano(level, pos) && !global.everlitInVolcano(level, spawn), String(pos))
        }
        if (targets[i][2] == 'minecraft:overworld') {
          everlitSelftestRecord('首领住处在出生区之外 ' + id, dx * dx + dz * dz > 500 * 500, distance)
        }
        everlitSelftestRecord('从出生点能找到' + label, true, id + '（' + targets[i][2] + '）：在 x=' + pos.getX() + ' z=' + pos.getZ() + '，离出生点约 ' + distance + ' 格，搜索用时 ' + seconds + ' 秒')
      }
    } catch (error) {
      everlitSelftestRecord('从出生点能找到' + label, false, id + '：' + error)
    }
  }
}

// ---------- 搭灯塔 ----------

function everlitSelftestWarp(level) {
  var Fake = Java.loadClass('net.minecraftforge.common.util.FakePlayerFactory')
  var fake = Fake.getMinecraft(level)
  var Loc = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var UUID = Java.loadClass('java.util.UUID')
  var Level = Java.loadClass('net.minecraft.world.level.Level')
  var Way = Java.loadClass('net.blay09.mods.waystones.core.Waystone')
  var Origin = Java.loadClass('net.blay09.mods.waystones.api.WaystoneOrigin')
  var Context = Java.loadClass('net.blay09.mods.waystones.core.WaystoneTeleportContext')
  var Pre = Java.loadClass('net.blay09.mods.waystones.api.WaystoneTeleportEvent$Pre')
  var Balm = Java.loadClass('net.blay09.mods.balm.api.Balm')
  var Hand = Java.loadClass('net.minecraft.world.InteractionHand')
  var Hooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var previous = fake.getItemInHand(Hand.MAIN_HAND)
  var before = fake.getRespawnPosition()
  var dimension = fake.getRespawnDimension()
  var angle = fake.getRespawnAngle()
  var forced = fake.isRespawnForced()
  function useItem(item) {
    fake.setItemInHand(Hand.MAIN_HAND, item)
    return Hooks.onItemRightClick(fake, Hand.MAIN_HAND) != null
  }
  try {
    for (var i = 0; i < 2; i++) {
      var cross = i === 1
      var dest = cross ? Level.NETHER : Level.OVERWORLD
      var label = cross ? '未点灯跨维拦截' : '同维放行'
      var way = new Way(new Loc('waystones:waystone'), UUID.randomUUID(), dest, fake.blockPosition(), Origin.WILDERNESS, null)
      var pre = new Pre(new Context(fake, way, null))
      Balm.getEvents().fireEvent(pre)
      everlitSelftestRecord('传送石碑' + label, pre.isCanceled() === cross, pre.isCanceled())
      var stone = Item.of('l2complements:reinforced_warp_stone', {pos:{dim:String(dest.location())}})
      everlitSelftestRecord('回程石' + label, useItem(stone) === cross, dest.location())
      fake.setRespawnPosition(dest, fake.blockPosition(), 0, true, false)
      everlitSelftestRecord('魔镜' + label, useItem(Item.of('relics:magic_mirror')) === cross, dest.location())
    }
    everlitSelftestRecord('跨维传送事件没有捕获异常', !global.everlitHookErrors['传送石跨维'] && !global.everlitHookErrors['回程石跨维'], '')
  } finally {
    fake.setItemInHand(Hand.MAIN_HAND, previous)
    fake.setRespawnPosition(dimension, before, angle, forced, false)
  }
}

function everlitSelftestDamageSource(level, attacker, target, record) {
  // 必须传真实 DamageSource。KubeJS 在此类上给三个方法都改了脚本名。
  var Hurt = Java.loadClass('net.minecraftforge.event.entity.living.LivingHurtEvent')
  var sources = level.damageSources()
  var amount = function (source, expected, label) {
    var event = new Hurt(target, source, 10)
    global.everlitDangerIndirect(event)
    record('塔外伤害 ' + label, Math.abs(event.getAmount() - expected) < 0.0001, event.getAmount())
  }
  amount(sources.hotFloor(), 10, '岩浆块无攻击者')
  amount(sources.fall(), 10, '摔落')
  amount(sources.drown(), 10, '溺水')
  amount(sources.mobAttack(attacker), 10, '直接攻击不再叠乘')
  amount(sources.arrow(level.createEntity('minecraft:arrow'), attacker), 10.5, '箭矢只乘一次')
  amount(sources.explosion(attacker, attacker), 10.5, '爆炸只乘一次')
}

// 原生工匠站。用同一把未强化的匠魂镐比较两条路线，并检查缺料、重复和无槽。
function everlitSelftestInlay(server) {
  var Builder = Java.loadClass('slimeknights.tconstruct.library.tools.helper.ToolBuildHandler')
  var Tool = Java.loadClass('slimeknights.tconstruct.library.tools.nbt.ToolStack')
  var Slot = Java.loadClass('slimeknights.tconstruct.library.tools.SlotType')
  var Modifier = Java.loadClass('slimeknights.tconstruct.library.modifiers.ModifierId')
  var emerald = new Modifier('tconstruct', 'emerald')
  var level = server.getLevel('minecraft:overworld')
  var spawn = level.getSharedSpawnPos()
  var block = level.getBlock(spawn.getX() + 5, 250, spawn.getZ() + 5)
  var Materials = Java.loadClass('slimeknights.tconstruct.library.tools.nbt.MaterialNBT')
  var Parser = Java.loadClass('net.minecraft.nbt.TagParser')
  var parts = Parser.parseTag('{parts:["tconstruct:wood","tconstruct:wood","tconstruct:wood"]}').getList('parts', 8)
  var pick = Builder.buildItemFromMaterials(Item.of('tconstruct:pickaxe').getItem(), Materials.readFromNBT(parts))
  var record = everlitSelftestRecord
  var slots = function (stack) { return Tool.from(stack).getFreeSlots(Slot.UPGRADE) }
  try {
    block.set('tconstruct:tinker_station')
    var Pos = Java.loadClass('net.minecraft.core.BlockPos')
    var station = level.getBlockEntity(new Pos(spawn.getX() + 5, 250, spawn.getZ() + 5))
    var scales = function (stack, short) {
      station.setItem(0, stack.copy())
      station.setItem(1, Item.of('twilightforest:naga_scale'))
      station.setItem(2, Item.of(short ? 'minecraft:air' : 'twilightforest:naga_scale'))
      station.setItem(3, Item.of('minecraft:amethyst_shard'))
      return station.calcResult(null)
    }
    record('娜迦镶嵌少一片不成立', scales(pick, true).isEmpty(), '')
    var output = scales(pick, false)
    var recipe = station.getLastRecipe()
    record('工匠站识别娜迦镶嵌', !output.isEmpty() && String(recipe.getId()) == 'everlit:tools/naga_inlay', station.getCurrentError())
    var after = Tool.from(output)
    record('娜迦镶嵌加一级绿宝石且占一个升级槽', after.getModifiers().getLevel(emerald) == 1 &&
      slots(output) == slots(pick) - 1, slots(pick) + ' -> ' + slots(output))
    station.setItem(0, pick.copy())
    station.setItem(1, Item.of('minecraft:emerald'))
    station.setItem(2, Item.of('minecraft:air'))
    station.setItem(3, Item.of('minecraft:air'))
    var standard = station.calcResult(null)
    record('娜迦镶嵌耐久与原生绿宝石相同', !standard.isEmpty() && standard.getMaxDamage() == output.getMaxDamage() &&
      output.getMaxDamage() > pick.getMaxDamage(), pick.getMaxDamage() + ' -> ' + output.getMaxDamage() + ' / ' + standard.getMaxDamage())
    record('不能对绿宝石强化再镶嵌', scales(standard, false).isEmpty(), '')
    record('不能对娜迦镶嵌再镶嵌', scales(output, false).isEmpty(), '')
    var full = Tool.copyFrom(pick)
    full.getPersistentData().addSlots(Slot.UPGRADE, -slots(pick))
    record('没有升级槽不允许镶嵌', full.getFreeSlots(Slot.UPGRADE) == 0 && scales(full.createStack(), false).isEmpty(), '')
  } finally {
    block.set('minecraft:air')
  }
}

function everlitSelftestDanger(server, level, x, y, z) {
  var mode = global.everlitDanger
  var Factory = Java.loadClass('net.minecraftforge.event.ForgeEventFactory')
  var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType')
  var Attr = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
  var record = everlitSelftestRecord
  var near = function (a, b) { return Math.abs(a - b) < 0.0001 }
  var stats = function (mob) {
    return [mob.getMaxHealth(), mob.getAttribute(Attr.ATTACK_DAMAGE).getValue()]
  }
  var create = function (dx, reason) {
    var mob = level.createEntity('minecraft:zombie')
    mob.setPos(x + dx + 0.5, y, z + 0.5)
    Factory.onFinalizeSpawn(mob, level, level.getCurrentDifficultyAt(mob.blockPosition()), reason, null, null)
    return mob
  }
  var marked = function (mob) { return mob.persistentData.getLong('everlit_wild_epoch') > 0 }
  var outside = null
  try {
    var plain = create(48, Spawn.NATURAL)
    record('塔外威胁默认关闭', mode.epoch(server) == 0 && !marked(plain), stats(plain))
    var on = server.runCommandSilent('everlit_danger on')
    record('开启后不追加强化旧怪物', on == 1 && mode.epoch(server) > 0 && !marked(plain), on)
    var inside = create(5, Spawn.NATURAL)
    record('塔内仍拦截自然生成且不加属性', inside.isSpawnCancelled() && !marked(inside), stats(inside))
    record('塔外刷怪笼不加属性', !marked(create(48, Spawn.SPAWNER)), '')
    var boss = level.createEntity('minecraft:elder_guardian')
    mode.spawn(boss, server, 'minecraft:overworld')
    record('首领排除', !marked(boss), boss.type)
    outside = create(48, Spawn.NATURAL)
    var up = stats(outside)
    var added = level.addFreshEntity(outside)
    record('塔外僵尸自然生成且进世界', !outside.isSpawnCancelled() && added && marked(outside), up)
    everlitSelftestGroup('塔外真实伤害来源', function () {
      everlitSelftestDamageSource(level, outside, plain, record)
      record('塔外伤害事件没有捕获异常', !global.everlitHookErrors['塔外威胁伤害'], global.everlitHookErrors['塔外威胁伤害'])
    })
    var fresh = create(51, Spawn.NATURAL)
    outside.setHealth(outside.getMaxHealth() / 2)
    var off = server.runCommandSilent('everlit_danger off')
    var base = stats(outside)
    record('同一僵尸开关前后生命和攻击', off == 1 && mode.epoch(server) < 0 && !marked(outside) &&
      near(up[0], base[0] * 1.10) && near(up[1], base[1] * 1.05) &&
      near(outside.getHealth(), base[0] / 2), up + ' → ' + base + '，生命 ' + outside.getHealth())
    record('关闭后新生成的僵尸不再增强', !marked(create(48, Spawn.NATURAL)), '')
    server.runCommandSilent('everlit_danger on')
    mode.clean(fresh, mode.epoch(server))
    record('开关跨轮次清除未加载旧怪的加成', !marked(fresh), stats(fresh))
    var nether = level.createEntity('minecraft:zombie')
    var normal = stats(nether)
    mode.spawn(nether, server, 'minecraft:the_nether')
    var harder = stats(nether)
    record('同种僵尸按下界所属第二章计算', near(harder[0], normal[0] * 1.20) && near(harder[1], normal[1] * 1.10),
      normal + ' → ' + harder)
  } finally {
    if (outside) outside.discard()
    mode.set(server, false)
  }
}

// 专家档：直接写世界规则来测效果，测完清掉。开局条件另测（此时已有灯塔，应当拒绝）。
function everlitSelftestExpert(server, level) {
  var expert = global.everlitExpert
  var mode = global.everlitDanger
  var api = global.everlitBeacon
  var data = server.persistentData
  var Attr = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
  var record = everlitSelftestRecord
  var near = function (a, b) { return Math.abs(a - b) < 0.0001 }
  var stats = function (mob) { return [mob.getMaxHealth(), mob.getAttribute(Attr.ATTACK_DAMAGE).getValue()] }
  var oldCycle = data.getInt('everlit_cycle_rule')
  record('专家档默认关闭', !expert.on(server) && mode.scale(server) == 1 &&
    api.fuelRate(server, 'harvest') == (oldCycle == 1 ? 2 : 1), String(data.getInt(expert.key)))
  record('从控制台执行不会开启专家档', server.runCommandSilent('everlit_expert start') == 0 && !expert.on(server), '')
  try {
    data.putInt(expert.key, 1)
    mode.set(server, true)
    record('专家档下强度翻倍', expert.on(server) && mode.scale(server) == 2 && mode.epoch(server) > 0, String(mode.scale(server)))
    var mob = level.createEntity('minecraft:zombie')
    var normal = stats(mob)
    mode.spawn(mob, server, 'minecraft:the_nether')
    var harder = stats(mob)
    record('专家档下界僵尸生命 ×1.40、攻击 ×1.20', near(harder[0], normal[0] * 1.40) && near(harder[1], normal[1] * 1.20),
      normal + ' → ' + harder)
    var off = server.runCommandSilent('everlit_danger off')
    record('专家档不能关闭塔外威胁', off == 0 && mode.epoch(server) > 0, off + ' ' + mode.epoch(server))
    data.putInt('everlit_cycle_rule', 0)
    record('专家档两路火种消耗翻倍', api.fuelRate(server, 'harvest') == 2 && api.fuelRate(server, 'builder') == 2,
      api.fuelRate(server, 'harvest') + ' ' + api.fuelRate(server, 'builder'))
    data.putInt('everlit_cycle_rule', 1)
    record('专家档和新周目的翻倍相乘', api.fuelRate(server, 'harvest') == 4 && api.fuelRate(server, 'builder') == 2,
      api.fuelRate(server, 'harvest') + ' ' + api.fuelRate(server, 'builder'))
  } finally {
    data.remove(expert.key)
    if (oldCycle) data.putInt('everlit_cycle_rule', oldCycle)
    else data.remove('everlit_cycle_rule')
    mode.set(server, false)
  }
  // 旅人档：直接写世界规则，看真的燃料箱、状态文字和收尾。
  var tier = global.everlitTier
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var spot = level.getSharedSpawnPos()
  var x = spot.getX() + 3, y = 250, z = spot.getZ() + 3
  var box = level.getBlock(x, y - 1, z)
  var rows = [], ruleBefore = data.getInt(tier.key)
  try {
    box.set('minecraft:barrel')
    box.inventory.insertItem(0, Item.of('everlit:kindling_harvest_t1', 4), false)
    data.putInt(tier.key, 2)
    ;[1, 9, 10, 12].forEach(function (n) {
      var tower = {dim: String(level.dimension), x: x, y: y, z: z, level: n, lit: true, harvestUntil: 0, builderUntil: 0, grid: ''}
      var filled = api.fuelOnce(server, tower, 1000)
      rows.push([n, filled, tower.harvestUntil, tower.builderUntil, box.inventory.getStackInSlot(0).getCount()].join('/'))
    })
    record('旅人档灯塔两路续满，不动燃料箱', rows.join(' ') == '1/true/25000/25000/4 9/true/25000/25000/4 10/true/25000/25000/4 12/true/25000/25000/4' &&
      api.fuelRate(server, 'harvest') >= 1, rows.join(' '))
    data.putInt(tier.key, 1)
    var usual = {dim: String(level.dimension), x: x, y: y, z: z, level: 1, lit: true, harvestUntil: 0, builderUntil: 0, grid: ''}
    api.fuelOnce(server, usual, 1000)
    record('标准档照旧从燃料箱取一个', usual.harvestUntil > 1000 && usual.builderUntil == 0 && box.inventory.getStackInSlot(0).getCount() == 3,
      usual.harvestUntil + ' ' + usual.builderUntil + ' 剩 ' + box.inventory.getStackInSlot(0).getCount())
  } finally {
    if (ruleBefore) data.putInt(tier.key, ruleBefore)
    else data.remove(tier.key)
    box.set('minecraft:air')
  }
  record('控制台不能替玩家选难度', server.runCommandSilent('everlit_tier traveler') == 0 && !tier.traveler(server), tier.now(server))
  record('专家档测完已清除', !expert.on(server) && mode.scale(server) == 1 && mode.epoch(server) <= 0 &&
    data.getInt('everlit_cycle_rule') == oldCycle, String(mode.epoch(server)))
}

// 守夜：半空搭一块石台，用真的营火、真的怪物走一遍。守夜的人用替身，凭据只记名字不发。
// 前半段在一刻里推完，后半段让怪物自己走过去把火弄灭。
// 真的问一遍城市模组：旧城用自己的设定，主世界不长城市，自带的床入口关着，能找到两处隔开的月台。
// 只算地形，不生成区块。找完把记录清掉。
function everlitSelftestOldtown(server) {
  var api = global.everlitOldtown
  var record = everlitSelftestRecord
  var Config = Java.loadClass('mcjty.lostcities.setup.Config')
  var info = api.info(server.getLevel(api.dim))
  var over = Java.loadClass('mcjty.lostcities.LostCities').lostCitiesImp.getLostInfo(server.getLevel('minecraft:overworld'))
  record('旧城：用自己的城市设定，主世界不长城市', String(Config.getProfileForDimension(info.dimensionInfo().getType())) == 'everlit' && over == null,
    String(Config.getProfileForDimension(info.dimensionInfo().getType())))
  record('旧城：模组自带的床入口关着', String(Config.SPECIAL_BED_BLOCK.get()) == 'minecraft:barrier', String(Config.SPECIAL_BED_BLOCK.get()))
  var data = server.persistentData
  var ring = data.getInt('everlit_oldtown_ring'), step = data.getInt('everlit_oldtown_step')
  var names = ['ci-one', 'ci-two']
  try {
    var spent = 0, steps = 0, longest = 0
    for (var i = 0; i < 2; i++) {
      global.everlitOldtownWait = {ci: {scope: names[i]}}
      while (!api.site(server, names[i]) && steps < 20000 && spent < 90000) {
        var from = Date.now()
        api.hunt(server, 12)
        var took = Date.now() - from
        spent += took
        longest = Math.max(longest, took)
        steps++
      }
    }
    var a = api.site(server, names[0]), b = api.site(server, names[1])
    var street = a && b && [a, b].every(function (s) {
      var c = api.chunk(info, s.x >> 4, s.z >> 4)
      return c.city && !c.id && c.y == s.y
    })
    record('旧城：找得到两处隔开的月台，都在街上', !!street && Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) >= 450,
      JSON.stringify([a && [a.x, a.y, a.z], b && [b.x, b.y, b.z]]) + ' ' + steps + ' 刻，共 ' + spent + ' 毫秒，最长一刻 ' + longest)
  } finally {
    global.everlitOldtownWait = {}
    global.everlitOldtownHunt = false
    names.forEach(function (name) { global.everlitStore.remove(server, api.prefix + name) })
    data.putInt('everlit_oldtown_ring', ring)
    data.putInt('everlit_oldtown_step', step)
  }
  everlitSelftestFooting(server.getLevel('minecraft:overworld'))
}

// 落脚点在真的方块上量一遍：碰撞形状、流体、标签都问游戏自己。认领那边确认问得到，没人认领时不算别人的。
function everlitSelftestFooting(level) {
  var api = global.everlitOldtown
  var spawn = level.getSharedSpawnPos()
  var x = spawn.getX() + 6, y = 240, z = spawn.getZ() + 6
  function put(floor, feet, head, roof, tall) {
    [floor, feet, head, roof || 'air'].forEach(function (id, i) {
      var door = /^trapdoor_(\w+)$/.exec(id)
      if (door) level.getBlock(x, y + i, z).set('minecraft:oak_trapdoor', {open: door[1] == 'shut' ? 'false' : 'true', facing: door[1] == 'shut' ? 'north' : door[1], half: 'bottom'})
      else level.getBlock(x, y + i, z).set('minecraft:' + id)
    })
    return api.stand(level, x, y + 1, z, tall)
  }
  try {
    // 站定以后脚比那一格的底高多少。竖着的活板门贴在边上，下面是空的，人会从中间漏下去
    var rows = [[0, 'stone', 'air', 'air'], [-0.5, 'stone_slab', 'air', 'air'], [-0.0625, 'dirt_path', 'air', 'air'], [0.0625, 'stone', 'white_carpet', 'air'], [0.1875, 'stone', 'trapdoor_shut', 'air'],
      [-0.8125, 'trapdoor_shut', 'air', 'air'], [null, 'trapdoor_north', 'air', 'air'], [null, 'trapdoor_south', 'air', 'air'], [null, 'trapdoor_west', 'air', 'air'], [null, 'trapdoor_east', 'air', 'air'],
      [null, 'air', 'air', 'air'], [null, 'stone', 'stone', 'air'], [null, 'stone', 'air', 'stone'], [null, 'oak_fence', 'air', 'air'], [null, 'stone_brick_wall', 'air', 'air'],
      [null, 'stone', 'water', 'air'], [null, 'stone', 'lava', 'air'], [null, 'magma_block', 'air', 'air'], [null, 'campfire', 'air', 'air'], [null, 'stone', 'powder_snow', 'air'],
      [null, 'stone', 'cobweb', 'air'], [null, 'stone', 'stone_slab', 'air'], [null, 'stone', 'air', 'white_carpet']]
    var wrong = []
    rows.forEach(function (row) {
      var foot = put(row[1], row[2], row[3])
      if (foot == null ? row[0] != null : row[0] == null || Math.abs(foot - (y + 1) - row[0]) > 0.001) wrong.push(row.concat([foot]))
    })
    everlitSelftestRecord('旧城：按身子大小量落脚点，活板门、半砖、水火和压顶都认得', !wrong.length, rows.length + ' 种，' + JSON.stringify(wrong))
    // 村民比玩家高一截。头两列是玩家和村民各自站定的高度，最后一列是两格高处压的顶
    var mob = level.createEntity('minecraft:villager')
    var size = [Math.round(Number(mob.getBbWidth()) * 100) / 100, Math.round(Number(mob.getBbHeight()) * 100) / 100]
    var pairs = [[0, 0, 'air', 'stone'], [0.0625, null, 'white_carpet', 'stone'], [0.1875, null, 'trapdoor_shut', 'stone'], [0.0625, 0.0625, 'white_carpet', 'air'], [0.1875, 0.1875, 'trapdoor_shut', 'air']]
    var off = pairs.filter(function (row) {
      return String(put('stone', row[2], 'air', row[3])) != String(row[0] == null ? null : y + 1 + row[0]) ||
        String(put('stone', row[2], 'air', row[3], api.folk)) != String(row[1] == null ? null : y + 1 + row[1])
    })
    everlitSelftestRecord('旧城：村民按自己的身高量，矮顶下玩家站得住、村民站不住', size[0] == 0.6 && size[1] == api.folk && !off.length, size + '，' + JSON.stringify(off))
    // 人站偏了会跨进隔壁那一格。偏 0.35 身子伸过去五厘米，偏 0.15 还在自己格里
    put('stone', 'air', 'air')
    var lean = []
    ;['lava', 'water', 'fire', 'air'].forEach(function (id) {
      level.getBlock(x + 1, y, z).set('minecraft:stone')
      level.getBlock(x + 1, y + 1, z).set('minecraft:' + id)
      lean.push(id + ' ' + [0.35, 0.15].map(function (dx) { return api.foot(level, x + 0.5 + dx, y + 1, z + 0.5) != null }))
      level.getBlock(x + 1, y + 1, z).set('minecraft:air')
      level.getBlock(x + 1, y, z).set('minecraft:air')
    })
    everlitSelftestRecord('旧城：身子跨到的每一格都查水火', lean.join('；') == 'lava false,true；water false,true；fire false,true；air true,true', lean.join('；'))
    // 月台四周全站不下时，把六格以内翻一遍要多久。悬空最费事，每格都要往下探。记下来给隔几秒找一次作依据
    level.getBlock(x, y, z).set('minecraft:air')
    var cost = [0, 1, 2, 3].map(function () { var began = Date.now(); var none = api.beside(level, {x: x, y: y + 1, z: z}, 6, api.folk); return none == null ? Date.now() - began : -1 })
    everlitSelftestRecord('旧城：四周没处站就说没有，翻一遍的耗时', cost.every(function (ms) { return ms >= 0 }), cost + ' 毫秒')
  } finally {
    for (var i = 0; i < 4; i++) level.getBlock(x, y + i, z).set('minecraft:air')
    for (var j = 0; j < 2; j++) level.getBlock(x + 1, y + j, z).set('minecraft:air')
  }
  var free = api.foreign(level, {x: x, y: y, z: z}, null)
  everlitSelftestRecord('旧城：没人认领的地方不算别人的', free === false, free)
}

function everlitSelftestVigil(server) {
  var api = global.everlitVigil
  var level = server.getLevel('minecraft:overworld')
  var Pos = Java.loadClass('net.minecraft.core.BlockPos')
  var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks')
  var UUID = Java.loadClass('java.util.UUID')
  var spawn = level.getSharedSpawnPos()
  // 250、280 一带有别的台架，血之祭坛要跑一千多刻。石台放在它们上面。
  var spot = {x: spawn.getX(), y: 301, z: spawn.getZ()}
  var day = level.getDayTime()
  var realCrew = api.crew, realStamp = api.stamp
  var stamps = [], heard = [], off = 'minecraft:air'
  var record = everlitSelftestRecord
  var watcher = {uuid: '00000000-0000-4000-8000-00000000e071', isAlive: function () { return true }, isSpectator: function () { return false },
    isCreative: function () { return false }, stages: {has: function () { return true }}, getOffhandItem: function () { return Item.of(off) },
    tell: function (text) { heard.push(String(text.getString())) }, displayClientMessage: function (text, bar) {}}
  function floor(state) {
    for (var dx = -23; dx <= 23; dx++) {
      for (var dz = -23; dz <= 23; dz++) level.setBlock(new Pos(spot.x + dx, spot.y - 1, spot.z + dz), state, 2)
    }
  }
  function light(x, on) { level.getBlock(x, spot.y, spot.z).set('minecraft:campfire', {lit: on ? 'true' : 'false'}) }
  function burning() { return String(level.getBlock(spot.x, spot.y, spot.z).properties.get('lit')) }
  function entity(id) { return level.getEntity(UUID.fromString(id)) }
  function start(item) {
    off = item
    stamps = []
    light(spot.x, true)
    var result = api.start(server, watcher, level, spot)
    return {result: result, v: api.find('minecraft:overworld', spot)}
  }
  function beats(v, n) { var last = ''; for (var i = 0; i < n; i++) last = api.beat(server, v); return last }
  function restore() {
    global.everlitVigilLive.slice().forEach(function (v) { api.clear(server, v) })
    api.crew = realCrew
    api.stamp = realStamp
    ;[0, 14].forEach(function (dx) { level.setBlock(new Pos(spot.x + dx, spot.y, spot.z), Blocks.AIR.defaultBlockState(), 2) })
    floor(Blocks.AIR.defaultBlockState())
    level.setDayTime(day)
  }
  var done = function () {
    everlitSelftestGroup('守夜收尾', restore)
    everlitSelftestPartDone(server)
  }
  try {
    api.crew = function () { return [watcher] }
    api.stamp = function (s, p, key) { stamps.push(key); return true }
    var taken = 0
    for (var tx = -23; tx <= 23; tx++) {
      for (var tz = -23; tz <= 23; tz++) {
        for (var ty = -1; ty <= 3; ty++) if (!level.getBlockState(new Pos(spot.x + tx, spot.y + ty, spot.z + tz)).isAir()) taken++
      }
    }
    record('守夜：石台的位置没有压到别的台架', taken == 0, taken + ' 格有东西')
    if (taken) {
      restore = function () { api.crew = realCrew; api.stamp = realStamp }
      return done()
    }
    floor(Blocks.STONE.defaultBlockState())
    level.setDayTime(6000)
    var noon = start('minecraft:air')
    record('守夜：白天只看地方，不开始', noon.result == 'site' && noon.v == null && stamps.join(',') == 'site', noon.result)
    level.setDayTime(13000)
    var first = start('minecraft:air')
    var v = first.v
    beats(v, 11)
    var mobs = v.mobs.map(function (row) { return entity(row.id) })
    var placed = mobs.every(function (mob) {
      var dx = mob.getX() - spot.x - 0.5, dz = mob.getZ() - spot.z - 0.5, far = Math.sqrt(dx * dx + dz * dz)
      return mob.isAlive() && mob.isPersistenceRequired() && mob.getY() == spot.y && far > 13 && far < 23
    })
    record('守夜：第一拨三只落在十五到二十一格外的地面', first.result == 'started' && mobs.length == 3 && placed,
      mobs.map(function (mob) { return String(mob.type) + '@' + Math.round(mob.getX() - spot.x) + ',' + Math.round(mob.getZ() - spot.z) }).join(' '))
    record('守夜：骷髅带着弓', String(mobs[1].type) == 'minecraft:skeleton' && String(mobs[1].getMainHandItem().id) == 'minecraft:bow',
      String(mobs[1].getMainHandItem().id))
    mobs[0].setPos(spot.x + 1.5, spot.y, spot.z + 0.5)
    beats(v, 2)
    var dark = burning()
    mobs[0].setPos(spot.x + 18.5, spot.y, spot.z + 0.5)
    light(spot.x, true)
    beats(v, 1)
    record('守夜：来客站到火边两秒营火熄灭，重新点着继续', dark == 'false' && burning() == 'true' && v.out == 1 && v.relit == 1,
      dark + ' ' + burning() + ' ' + v.out + '/' + v.relit)
    mobs[2].attack(level.damageSources().genericKill(), 100000)
    record('守夜：不是玩家杀的只记倒下', v.kills == 1 && v.byHand == 0, v.kills + '/' + v.byHand)
    var Join = Java.loadClass('net.minecraftforge.event.entity.EntityJoinLevelEvent')
    var Bus = Java.loadClass('net.minecraftforge.common.MinecraftForge').EVENT_BUS
    var kept = Bus.post(new Join(mobs[0], level, true))
    v.age = api.length - 20
    var end = beats(v, 1)
    record('守夜：天亮以后来客全部收走，凭据齐全', end == 'done' && global.everlitVigilLive.length == 0 &&
      mobs.every(function (mob) { return !mob.isAlive() }) && stamps.join(',') == 'site,first,relight,quiet,open,alone', stamps.join(','))
    var stale = Bus.post(new Join(mobs[1], level, true))
    record('守夜：正在守的来客照常加载，旧来客被拦下', kept == false && stale == true, kept + ' ' + stale)

    var guest = start('minecraft:bread')
    var lodger = guest.v && entity(guest.v.guest)
    beats(guest.v, 1)
    lodger.attack(level.damageSources().generic(), 4)
    beats(guest.v, 1)
    var hurt = guest.v.hurt
    lodger.attack(level.damageSources().genericKill(), 100000)
    record('守夜：借宿的人坐着不动，受伤有记录，倒下就作废', guest.result == 'started' && String(lodger.type) == 'minecraft:villager' &&
      lodger.isNoAi() && hurt && beats(guest.v, 1) == 'guest' && global.everlitVigilLive.length == 0, guest.result + ' ' + hurt)

    light(spot.x + 14, true)
    var twin = start('minecraft:lantern')
    record('守夜：十四格外的第二堆火也算进来', twin.result == 'started' && twin.v.fires.length == 2 && twin.v.fires[1].x == spot.x + 14, twin.result)
    api.clear(server, twin.v)
    level.setBlock(new Pos(spot.x + 14, spot.y, spot.z), Blocks.AIR.defaultBlockState(), 2)

    var long = start('minecraft:shield')
    long.v.wave = 4
    long.v.age = 5200
    beats(long.v, 1)
    var leaders = long.v.mobs.filter(function (row) { return String(entity(row.id).type) == 'minecraft:ravager' }).length
    record('守夜：长夜第五拨由一头劫掠兽带头', long.result == 'started' && leaders == 1 && long.v.mobs.length == 7, leaders + '/' + long.v.mobs.length)
    api.clear(server, long.v)

    // 接下来由游戏自己每秒推进。来客要自己走到火边。
    var walk = start('minecraft:air')
    var waited = 0
    var poll = function () {
      waited += 20
      var v = walk.v
      if (v.out == 0 && waited < 1600 && global.everlitVigilLive.length == 1) return server.scheduleInTicks(20, poll)
      record('守夜：来客自己走到火边把火弄灭', v.out == 1 && v.age >= 220, '第 ' + v.age + ' 刻，等了 ' + waited + ' 刻，还剩 ' + v.mobs.length + ' 只')
      done()
    }
    server.scheduleInTicks(20, poll)
  } catch (error) {
    record('守夜：没有抛异常', false, error)
    done()
  }
}

function everlitSelftestBuild(level, x, y, z) {
  // 核心座在 (x, y, z)，塔心在它北面一格 (x, z-1)。一级灯塔：3×3，高 5。
  var cz = z - 1
  for (var dy = 0; dy < 5; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      for (var dz = -1; dz <= 1; dz++) {
        var id = 'minecraft:air'
        var ring = dx != 0 || dz != 0
        if (dy == 0 || dy == 4) {
          id = 'everlit:beacon_casing_t1'
        } else if (dy == 3) {
          id = ring ? 'everlit:beacon_lens_t1' : 'everlit:beacon_brazier'
        } else {
          id = ring ? 'everlit:beacon_casing_t1' : 'minecraft:air'
        }
        level.getBlock(x + dx, y + dy, cz + dz).set(id)
      }
    }
  }
  level.getBlock(x, y, z).set('everlit:beacon_core')
}

function everlitSelftestClear(level, x, y, z) {
  for (var dy = -1; dy < 5; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      for (var dz = -2; dz <= 0; dz++) {
        level.getBlock(x + dx, y + dy, z + dz).set('minecraft:air')
      }
    }
  }
}

function everlitSelftestFindBeacon(list, dim, x, y, z) {
  for (var i = 0; i < list.length; i++) {
    if (list[i].dim == dim && list[i].x == x && list[i].y == y && list[i].z == z) {
      return list[i]
    }
  }
  return null
}

// ---------- 一、灯塔逻辑（不需要玩家） ----------

// 只在本次同步测试里借用缓存，不放方块、不加载远处区块。结束时原样恢复。
function everlitSelftestBeaconGrid(server) {
  var api = global.everlitBeacon
  var list = api.load(server)
  var original = list.length
  var now = api.now(server)
  var dim = 'everlit:test_grid'
  try {
    for (var i = 0; i < 128; i++) {
      list.push({ dim: dim, x: (i - 64) * 512 - 1, z: -128, y: 64, level: 1, lit: true, builderUntil: 0, harvestUntil: 0 })
    }
    var b = list[original + 64]
    var x = b.x + 0.5
    var z = b.z + 0.5
    var count = 0
    for (var j = original; j < list.length; j++) {
      var px = list[j].x + 0.5
      if (api.covers(server, dim, px + 24, z) && !api.covers(server, dim, px + 24.01, z)) count++
    }
    everlitSelftestRecord('多塔查询跨过负坐标网格仍按圆形判定', count == 128 && !api.covers(server, dim, x + 20, z + 20) && !api.covers(server, 'everlit:other_grid', x, z), count + '/128')
    b.level = 7
    b.builderUntil = now + 100
    var extended = api.covers(server, dim, x + 120, z) && api.covers(server, dim, x, z - 120) && !api.covers(server, dim, x + 120.01, z)
    b.builderUntil = now
    var expired = !api.covers(server, dim, x + 81, z) && api.covers(server, dim, x - 80, z)
    b.lit = false
    everlitSelftestRecord('索引不缓存点亮状态和到期半径', extended && expired && !api.covers(server, dim, x, z), '')
    b.level = 10
    b.lit = true
    b.harvestUntil = now + 100
    api.save(server, list)
    var boost = api.covers(server, dim, x - 120, z) && !api.covers(server, dim, x - 120.01, z)
    b.harvestUntil = now
    everlitSelftestRecord('十级塔有油保护 120 格，缺油恢复 112 格', boost && api.covers(server, dim, x + 112, z) && !api.covers(server, dim, x + 112.01, z), '')
    b.level = 109
    b.builderUntil = now + 100
    everlitSelftestRecord('高阶塔扩大范围不漏掉远端网格', api.covers(server, dim, x + 191, z) && !api.covers(server, dim, x + 192, z), '')
    b.level = 18
    b.grid = 'ci_high'
    b.builderUntil = now
    var balanceKey = 'everlit_oil_ci_high_builder'
    var data = server.persistentData
    var originalBalance = data.getInt(balanceKey)
    try {
      data.putInt(balanceKey, 2)
      var low = api.gridDraw(server, b, now) && b.builderUntil == now && b.builderCredit == 480 && data.getInt(balanceKey) == 0
      data.putInt(balanceKey, 2)
      var fed = api.gridDraw(server, b, now + 100)
      everlitSelftestRecord('十八级塔抵扣余油，只取实际所需的一份', low && fed && b.builderUntil == now + 200 && b.builderCredit == 208 && data.getInt(balanceKey) == 1, String(b.builderCredit))
    } finally {
      if (originalBalance) data.putInt(balanceKey, originalBalance)
      else data.remove(balanceKey)
    }
    list.pop()
    everlitSelftestRecord('减少一座塔后远端保护消失', !api.covers(server, dim, 63 * 512 - 0.5, z), '')
  } finally {
    list.splice(original, list.length - original)
    api.save(server, list)
  }
  var reads = 0
  var boxes = 0
  var empty = Item.of('minecraft:air')
  var inventory = {
    getSlots: function () { return 54 },
    getStackInSlot: function () { reads++; return empty }
  }
  var emptyLevel = {
    isLoaded: function () { return true },
    getBlock: function () { boxes++; return { inventory: inventory } }
  }
  var noFuel = !api.fuelOnce({persistentData: server.persistentData, getLevel: function () { return emptyLevel }}, {
    x: 0, y: 64, z: 0, dim: dim, harvestUntil: 0, builderUntil: 0
  }, now)
  everlitSelftestRecord('双路缺料只读一次空箱', noFuel && reads == 54 && boxes == 1, '箱子 ' + boxes + ' 次，槽位 ' + reads + ' 次')
}

// 专服夹具挂载真实的 Create 货箱。这里没有铺轨，不把车站和库存接口检查算作列车运行。
function everlitSelftestRail(server) {
  var Station = Java.loadClass('com.simibubi.create.content.trains.station.GlobalStation')
  var Cargo = Java.loadClass('com.simibubi.create.content.contraptions.minecart.TrainCargoManager')
  var empty = new Station()
  everlitSelftestRecord('空车站不报告到站列车', empty.getPresentTrain() == null, '')
  var level = server.getLevel('minecraft:overworld')
  var spawn = level.getSharedSpawnPos()
  var x = spawn.getX()
  var z = spawn.getZ()
  var pos = x + ' 289 ' + z
  if (String(level.getBlock(x, 289, z).id) != 'minecraft:air') {
    everlitSelftestRecord('列车货箱夹具位置可用', false, pos)
    return
  }
  try {
    server.runCommandSilent('setblock ' + pos + ' minecraft:barrel{Items:[{Slot:0b,id:"create:railway_casing",Count:1b},{Slot:1b,id:"minecraft:stone_bricks",Count:16b}]}')
    var box = level.getBlock(x, 289, z)
    var cargo = new Cargo()
    cargo.addBlock(level, box.getBlockState(), box.getPos(), box.getPos(), box.getEntity())
    cargo.initialize()
    var cars = {size: function () { return 1 }, get: function () { return {storage: cargo} }}
    var routes = global.everlitRailFreight
    everlitSelftestRecord('联运读取车载货箱且不扣货', global.everlitRailCargo(cars, routes[0].cargo) &&
      global.everlitRailCargo(cars, routes[0].cargo) && cargo.getMountedItems().getStackInSlot(1).getCount() == 16, pos)
    everlitSelftestRecord('联运拒绝用建材冒充重件', !global.everlitRailCargo(cars, routes[1].cargo), '')
  } finally {
    server.runCommandSilent('setblock ' + pos + ' minecraft:air')
  }
}

function everlitSelftestBeacon(server) {
  var api = global.everlitBeacon
  if (!api) {
    everlitSelftestRecord('灯塔脚本已加载', false, 'global.everlitBeacon 不存在')
    return
  }
  everlitSelftestRecord('灯塔脚本已加载', true, '')
  var level = server.getLevel('minecraft:overworld')
  var spawn = level.getSharedSpawnPos()
  var x = spawn.getX()
  var y = 250
  var z = spawn.getZ()
  var dim = String(level.dimension)

  everlitSelftestBuild(level, x, y, z)
  var good = api.check(level, x, y, z, 1)
  everlitSelftestRecord('结构正确时检查通过', good.ok, good.problems.length > 0 ? good.problems[0] : '')

  level.getBlock(x + 1, y + 2, z - 1).set('minecraft:stone')
  var bad = api.check(level, x, y, z, 1)
  everlitSelftestRecord('错一块时检查不通过', !bad.ok && bad.problems.length == 1, bad.problems.length + ' 处：' + (bad.problems[0] || ''))
  var refused = api.light(server, level, x, y, z, 1, null)
  everlitSelftestRecord('结构不对时点不亮', !refused.ok, refused.message)
  level.getBlock(x + 1, y + 2, z - 1).set('everlit:beacon_casing_t1')

  var lit = api.light(server, level, x, y, z, 1, null)
  everlitSelftestRecord('结构正确时能点亮', lit.ok, lit.message)
  var found = everlitSelftestFindBeacon(api.load(server), dim, x, y, z)
  everlitSelftestRecord('点亮后已登记', found != null && found.lit && found.level == 1, JSON.stringify(found))

  everlitSelftestRecord('半径内被覆盖', api.covers(server, dim, x + 10, z + 10), '')
  everlitSelftestRecord('半径外不被覆盖', !api.covers(server, dim, x + 200, z + 200), '')

  server.runCommandSilent('setblock ' + x + ' ' + (y - 1) + ' ' + z + ' minecraft:chest{Items:[{Slot:0b,id:"everlit:kindling_harvest_t1",Count:3b},{Slot:1b,id:"minecraft:stone",Count:5b}]}')
  var inventory = level.getBlock(x, y - 1, z).inventory
  if (inventory == null || found == null) {
    everlitSelftestRecord('燃料箱可读', false, 'inventory 为空或灯塔未登记')
  } else {
    everlitSelftestRecord('燃料箱可读', inventory.getStackInSlot(0).getCount() == 3, '第 0 格数量 ' + inventory.getStackInSlot(0).getCount())
    var now = api.now(server)
    var blocked = { getBlock: function () {
      return { inventory: {
        getSlots: function () { return 1 },
        getStackInSlot: function () { return Item.of('everlit:kindling_harvest_t1') },
        extractItem: function () { return Item.of('minecraft:air') }
      } }
    } }
    everlitSelftestRecord('拒绝提取时不给增益', api.takeFuel(blocked, found, 'everlit:fuel_harvest') == 0, '')
    var settled = api.fuelOnce(server, found, now)
    var summary = api.status(level, found, now)
    everlitSelftestRecord('查状态显示半径、箱子和时间', summary.indexOf('24 格') >= 0 && summary.indexOf('已连接') >= 0 && summary.indexOf('20 分') >= 0, summary)
    var lines = api.statusLines(level, found, now)
    everlitSelftestRecord('给玩家的状态走语言文件，共三行', lines.length == 3 && String(lines[0].getContents()).indexOf('everlit.beacon.status') >= 0, lines.length + ' 行：' + String(lines[0].getContents()))
    var left = level.getBlock(x, y - 1, z).inventory.getStackInSlot(0).getCount()
    everlitSelftestRecord('取走 1 个灶台火种', settled && left == 2, '结算 ' + settled + '，剩 ' + left)
    everlitSelftestRecord('取到燃料后增益计时开始', found.harvestUntil > now, 'harvestUntil ' + found.harvestUntil + '，now ' + now)
    everlitSelftestRecord('一阶火种管的时间正好是一个周期', found.harvestUntil == now + api.fuelPeriod, '到期 ' + found.harvestUntil + '，现在 ' + now + '，周期 ' + api.fuelPeriod)
    everlitSelftestRecord('没有窑炉火种时不给营造增益', found.builderUntil <= now, 'builderUntil ' + found.builderUntil)
    var stone = level.getBlock(x, y - 1, z).inventory.getStackInSlot(1).getCount()
    everlitSelftestRecord('不是燃料的物品不被取走', stone == 5, '石头剩 ' + stone)
    var again = api.fuelOnce(server, found, now + 100)
    var leftAgain = level.getBlock(x, y - 1, z).inventory.getStackInSlot(0).getCount()
    everlitSelftestRecord('增益没到期时不再取火种', !again && leftAgain == 2, '结算 ' + again + '，剩 ' + leftAgain)
    var later = api.fuelOnce(server, found, found.harvestUntil + 1)
    var leftLater = level.getBlock(x, y - 1, z).inventory.getStackInSlot(0).getCount()
    everlitSelftestRecord('增益到期后取下一个火种', later && leftLater == 1, '结算 ' + later + '，剩 ' + leftLater)
    server.runCommandSilent('setblock ' + x + ' ' + (y - 1) + ' ' + z + ' minecraft:air')
    server.runCommandSilent('setblock ' + x + ' ' + (y - 1) + ' ' + z + ' minecraft:chest')
    found.harvestUntil = 0
    var empty = api.fuelOnce(server, found, now + 200)
    // 这里不能再用 setblock：目标位置已经是同样的箱子，setblock 会判定“没有变化”而什么都不做
    server.runCommandSilent('item replace block ' + x + ' ' + (y - 1) + ' ' + z + ' container.0 with everlit:kindling_builder_t1 1')
    var refilled = api.fuelOnce(server, found, now + 300)
    everlitSelftestRecord('空箱子不结算，后放进去的火种下一次就取', !empty && refilled && found.builderUntil > now + 300, '空箱 ' + empty + '，补放后 ' + refilled)
  }

  // 核心座不是被玩家挖掉（这里用指令换成石头，不会触发“方块被破坏”事件）时，登记也要能清掉。
  var gx = x + 40
  server.runCommandSilent('setblock ' + gx + ' ' + y + ' ' + z + ' everlit:beacon_core')
  var ghostList = api.register(server, dim, gx, y, z)
  var ghost = everlitSelftestFindBeacon(ghostList, dim, gx, y, z)
  if (ghost == null) {
    everlitSelftestRecord('核心座被指令换掉后登记被清除', false, '登记没建成')
  } else {
    ghost.lit = true
    ghost.level = 1
    var coveredBefore = api.covers(server, dim, gx + 5, z + 5)
    var keptWhilePresent = api.sweep(server)
    server.runCommandSilent('setblock ' + gx + ' ' + y + ' ' + z + ' minecraft:stone')
    var removed = api.sweep(server)
    var gone = everlitSelftestFindBeacon(api.load(server), dim, gx, y, z) == null
    everlitSelftestRecord('核心座还在时不会被误删', coveredBefore && keptWhilePresent == 0, '覆盖=' + coveredBefore + '，删掉 ' + keptWhilePresent + ' 条')
    everlitSelftestRecord('核心座被指令换掉后登记被清除', removed == 1 && gone && !api.covers(server, dim, gx + 5, z + 5), '删掉 ' + removed + ' 条，登记已无=' + gone)
    server.runCommandSilent('setblock ' + gx + ' ' + y + ' ' + z + ' minecraft:air')
    var stillThere = everlitSelftestFindBeacon(api.load(server), dim, x, y, z) != null
    everlitSelftestRecord('清除时不影响别的灯塔', stillThere, '')
  }

  api.unregister(server, dim, x, y, z)
  everlitSelftestRecord('注销后不再覆盖', !api.covers(server, dim, x + 10, z + 10), '')
  everlitSelftestClear(level, x, y, z)
}

// ---------- 二、用假玩家触发真实事件 ----------

function everlitSelftestPlayer(server) {
  var api = global.everlitBeacon
  var level = server.getLevel('minecraft:overworld')
  var spawn = level.getSharedSpawnPos()
  var x = spawn.getX() + 20
  var y = 250
  var z = spawn.getZ()
  var dim = String(level.dimension)

  var FakePlayerFactory = Java.loadClass('net.minecraftforge.common.util.FakePlayerFactory')
  var InteractionHand = Java.loadClass('net.minecraft.world.InteractionHand')
  var BlockHitResult = Java.loadClass('net.minecraft.world.phys.BlockHitResult')
  var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3')
  var Direction = Java.loadClass('net.minecraft.core.Direction')
  var ForgeHooks = Java.loadClass('net.minecraftforge.common.ForgeHooks')
  var LevelClass = Java.loadClass('net.minecraft.world.level.Level')
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')

  everlitSelftestBuild(level, x, y, z)
  var fake = FakePlayerFactory.getMinecraft(level)
  fake.setPos(x + 0.5, y + 1, z + 2.5)
  everlitSelftestRecord('假玩家已创建', fake != null, String(fake.username))
  var pos = new BlockPos(x, y, z)
  var hit = new BlockHitResult(new Vec3(x + 0.5, y + 0.5, z + 1.0), Direction.SOUTH, pos, false)

  everlitSelftestGroup('右键点灯', function () {
    fake.setItemInHand(InteractionHand.MAIN_HAND, Item.of('minecraft:stick'))
    ForgeHooks.onRightClickBlock(fake, InteractionHand.MAIN_HAND, pos, hit)
    var before = everlitSelftestFindBeacon(api.load(server), dim, x, y, z)
    everlitSelftestRecord('拿着木棍右键核心座不会点亮', before == null || !before.lit, JSON.stringify(before))

    fake.setItemInHand(InteractionHand.MAIN_HAND, Item.of('everlit:wick_l1'))
    var clicked = ForgeHooks.onRightClickBlock(fake, InteractionHand.MAIN_HAND, pos, hit)
    var after = everlitSelftestFindBeacon(api.load(server), dim, x, y, z)
    everlitSelftestRecord('拿着灯芯右键核心座会点亮', after != null && after.lit && after.level == 1, JSON.stringify(after))
    everlitSelftestRecord('点灯后右键事件被取消（不触发别的交互）', clicked.isCanceled(), '')
    var held = fake.getItemInHand(InteractionHand.MAIN_HAND)
    everlitSelftestRecord('点灯不消耗灯芯', String(held.id) == 'everlit:wick_l1' && held.getCount() == 1, String(held.id) + ' ×' + held.getCount())
  })

  // 留给困难版的开关：打开以后，一座塔第一次点亮扣一根灯芯，之后再点不扣。测完关回去。
  everlitSelftestGroup('灯芯开关', function () {
    everlitSelftestRecord('默认不消耗灯芯（开关是关的）', api.consumesWick() == false, String(api.consumesWick()))
    try {
      // 把这座塔退回“没点亮”的状态，结构还在
      api.unregister(server, dim, x, y, z)
      api.register(server, dim, x, y, z)
      api.setConsumesWick(true)
      fake.setItemInHand(InteractionHand.MAIN_HAND, Item.of('everlit:wick_l1'))
      ForgeHooks.onRightClickBlock(fake, InteractionHand.MAIN_HAND, pos, hit)
      var relit = everlitSelftestFindBeacon(api.load(server), dim, x, y, z)
      var left = fake.getItemInHand(InteractionHand.MAIN_HAND)
      everlitSelftestRecord('开关打开：点亮一座没亮过的塔，扣一根灯芯', relit != null && relit.lit && left.isEmpty(), JSON.stringify(relit) + ' 手里剩 ' + left.getCount())
      fake.setItemInHand(InteractionHand.MAIN_HAND, Item.of('everlit:wick_l1'))
      ForgeHooks.onRightClickBlock(fake, InteractionHand.MAIN_HAND, pos, hit)
      var again = fake.getItemInHand(InteractionHand.MAIN_HAND)
      everlitSelftestRecord('开关打开：已经亮着的塔再点一次，不再扣', String(again.id) == 'everlit:wick_l1' && again.getCount() == 1, String(again.id) + ' ×' + again.getCount())
    } finally {
      api.setConsumesWick(false)
      fake.setItemInHand(InteractionHand.MAIN_HAND, Item.of('everlit:wick_l1'))
    }
    everlitSelftestRecord('测完开关已关回', api.consumesWick() == false, String(api.consumesWick()))
  })

  // 专家档不看配置开关，同样在首次点亮时扣一根灯芯。
  everlitSelftestGroup('专家档灯芯', function () {
    var rule = global.everlitExpert.key
    var denied = global.everlitExpert.start(fake.createCommandSourceStack())
    everlitSelftestRecord('没有权限的玩家不能开启专家档', denied == 'owner' && !global.everlitExpert.on(server), String(denied))
    try {
      api.unregister(server, dim, x, y, z)
      api.register(server, dim, x, y, z)
      server.persistentData.putInt(rule, 1)
      fake.setItemInHand(InteractionHand.MAIN_HAND, Item.of('everlit:wick_l1'))
      ForgeHooks.onRightClickBlock(fake, InteractionHand.MAIN_HAND, pos, hit)
      var lit = everlitSelftestFindBeacon(api.load(server), dim, x, y, z)
      var rest = fake.getItemInHand(InteractionHand.MAIN_HAND)
      everlitSelftestRecord('专家档：点亮一座没亮过的塔，扣一根灯芯', api.consumesWick() == false && lit != null && lit.lit && rest.isEmpty(),
        JSON.stringify(lit) + ' 手里剩 ' + rest.getCount())
    } finally {
      server.persistentData.remove(rule)
      fake.setItemInHand(InteractionHand.MAIN_HAND, Item.of('everlit:wick_l1'))
    }
  })

  everlitSelftestGroup('进度', function () {
    var advancement = server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'beacon/lit_l1'))
    everlitSelftestRecord('进度 everlit:beacon/lit_l1 已加载', advancement != null, '')
    everlitSelftestRecord('授予函数能找到进度并执行授予', api.grant(server, fake, 1) == true, '')
    if (advancement != null) {
      var done = fake.getAdvancements().getOrStartProgress(advancement).isDone()
      everlitSelftestRecord('记录：假玩家身上进度是否显示为已完成', true, done + '（为 false 时说明假玩家拿不到进度，真玩家要进游戏确认）')
    }
  })

  everlitSelftestGroup('燃料增益', function () {
    var beacon = everlitSelftestFindBeacon(api.load(server), dim, x, y, z)
    var now = api.now(server)
    var none = api.buffPlayer(beacon, fake, now)
    everlitSelftestRecord('没有燃料时不给增益', !none && !fake.potionEffects.isActive('minecraft:regeneration'), '')
    beacon.harvestUntil = now + 1000
    beacon.builderUntil = now + 1000
    var given = api.buffPlayer(beacon, fake, now)
    everlitSelftestRecord('烧灶台火种时半径内玩家得到生命恢复', given && fake.potionEffects.isActive('minecraft:regeneration'), '')
    everlitSelftestRecord('烧窑炉火种时半径内玩家得到急迫', fake.potionEffects.isActive('minecraft:haste'), '')
    fake.removeAllEffects()
    fake.setPos(x + 300.5, y + 1, z + 0.5)
    var far = api.buffPlayer(beacon, fake, now)
    everlitSelftestRecord('半径外的玩家得不到增益', !far && !fake.potionEffects.isActive('minecraft:regeneration'), '')
    fake.setPos(x + 0.5, y + 1, z + 2.5)
  })

  // 灶台火种的第二个增益：范围内的作物定期被催熟（相当于撒一次骨粉）。
  everlitSelftestGroup('作物催熟', function () {
    var beacon = everlitSelftestFindBeacon(api.load(server), dim, x, y, z)
    var now = api.now(server)
    function age(px, py, pz) {
      return parseInt(String(level.getBlock(px, py, pz).properties.get('age')))
    }
    // 在灯塔旁边 6 格远的地方放一块耕地和一株刚种下的小麦，头顶上再盖一块玻璃：有顶的农田也要能催
    var cx = x + 6
    var cz = z + 1
    level.getBlock(cx, y, cz).set('minecraft:farmland')
    level.getBlock(cx, y + 1, cz).set('minecraft:wheat')
    level.getBlock(cx, y + 3, cz).set('minecraft:glass')
    var crop = level.getBlock(cx, y + 1, cz)
    everlitSelftestRecord('小麦放上去了，是 0 级，头顶有玻璃', String(crop.id) == 'minecraft:wheat' && age(cx, y + 1, cz) == 0 && String(level.getBlock(cx, y + 3, cz).id) == 'minecraft:glass', String(crop.id) + ' age=' + age(cx, y + 1, cz))
    var grew = api.growAt(level, cx, cz, y)
    var first = age(cx, y + 1, cz)
    everlitSelftestRecord('催一次，有顶的小麦也长（撒一次骨粉长 2 到 5 级）', grew == 1 && first >= 2 && first <= 5, '催了 ' + grew + ' 株，age=' + first)
    everlitSelftestRecord('不是作物的位置不动', api.growAt(level, x + 6, z + 3, y) == 0, '')
    beacon.harvestUntil = 0
    everlitSelftestRecord('没烧灶台火种时不催熟', api.growCrops(server, beacon, now, 20000) == 0 && age(cx, y + 1, cz) == first, 'age=' + age(cx, y + 1, cz))
    beacon.harvestUntil = now + 1000
    // 随机取 100000 个位置。先把窑炉火种的范围加成关掉，范围就是 24 格：取样的方块是 48 乘 48，
    // 这株小麦平均会被取到四十多次，一次都没取到的可能性可以忽略。
    var builderBefore = beacon.builderUntil
    beacon.builderUntil = 0
    var grown = api.growCrops(server, beacon, now, 100000)
    beacon.builderUntil = builderBefore
    everlitSelftestRecord('烧灶台火种时，范围内的小麦被催到成熟', grown >= 1 && age(cx, y + 1, cz) == 7, '这一次范围内一共催了 ' + grown + ' 株次，小麦现在 age=' + age(cx, y + 1, cz))
    everlitSelftestRecord('成熟以后不再动', api.growAt(level, cx, cz, y) == 0 && age(cx, y + 1, cz) == 7, 'age=' + age(cx, y + 1, cz))
    // 上面指定了取样数。真正结算时按面积自己算，这个数在引擎里算成 NaN 就一次都不催，所以照玩家的走法再测一遍。
    beacon.builderUntil = 0
    var columns = api.cropColumns(beacon, now)
    var area = Math.ceil(3.141592653589793 * Math.pow(api.levels[beacon.level].radius, 2) / 144)
    level.getBlock(cx, y + 1, cz).set('minecraft:wheat')
    var rounds = 0
    while (rounds < 12000 && age(cx, y + 1, cz) < 7) {
      api.growCrops(server, beacon, now)
      rounds++
    }
    beacon.builderUntil = builderBefore
    everlitSelftestRecord('不指定取样数时按面积催熟', columns == area && columns > 0 && age(cx, y + 1, cz) == 7,
      '每次 ' + columns + ' 列，第 ' + rounds + ' 次结算时成熟')
    // 模组作物：Farmer's Delight 的卷心菜。催到头，方块还得是卷心菜。
    level.getBlock(cx, y + 1, cz).set('farmersdelight:cabbages')
    var cabbageStart = String(level.getBlock(cx, y + 1, cz).id) + ' age=' + age(cx, y + 1, cz)
    for (var k = 0; k < 8; k++) {
      api.growAt(level, cx, cz, y)
    }
    var cabbage = level.getBlock(cx, y + 1, cz)
    everlitSelftestRecord('模组作物（卷心菜）催到成熟，方块没变', String(cabbage.id) == 'farmersdelight:cabbages' && age(cx, y + 1, cz) == 7, '开始 ' + cabbageStart + '；结束 ' + String(cabbage.id) + ' age=' + age(cx, y + 1, cz))
    // 带别的属性的模组作物：番茄藤的“绑了绳子”。只记录，不判对错：这种方块的属性名是照模组的通行写法写的。
    try {
      level.getBlock(cx, y + 1, cz).set('farmersdelight:tomatoes', { ropelogged: 'true' })
      var before = String(level.getBlock(cx, y + 1, cz).properties)
      var tomatoGrew = api.growAt(level, cx, cz, y)
      everlitSelftestRecord('记录：带绳子的番茄藤催一次前后的属性', true, '催了 ' + tomatoGrew + ' 株；之前 ' + before + '；之后 ' + String(level.getBlock(cx, y + 1, cz).id) + ' ' + String(level.getBlock(cx, y + 1, cz).properties))
    } catch (error) {
      everlitSelftestRecord('记录：带绳子的番茄藤催一次前后的属性', true, '没放成：' + error)
    }
    for (var h = 1; h <= 4; h++) {
      level.getBlock(cx, y + h, cz).set('minecraft:air')
    }
    level.getBlock(cx, y, cz).set('minecraft:air')
    beacon.harvestUntil = now + 1000
  })

  everlitSelftestGroup('下界拦截', function () {
    // 事件有没有接上：用假玩家触发真实的跨维度事件。
    var blocked = ForgeHooks.onTravelToDimension(fake, LevelClass.NETHER)
    everlitSelftestRecord('没有阶段标记时去下界被拦', blocked == false, '允许=' + blocked)
    // 回主世界从来不设门槛。原先这里用的是末地，第四章给末地加了门槛以后就不能再拿它当例子了。
    var home = ForgeHooks.onTravelToDimension(fake, LevelClass.OVERWORLD)
    everlitSelftestRecord('没设门槛的维度不受影响', home == true, '允许=' + home)
    // 有标记时放行：假玩家身上加不了阶段标记，所以用一个替身对象单测处理函数的两个分支。
    // 真玩家身上的阶段标记，放在客户端测试里用真玩家测。
    var actor = {
      stage: false,
      told: 0,
      isPlayer: function () { return true },
      tell: function (message) { actor.told++ }
    }
    actor.stages = { has: function (name) { return actor.stage && name == 'everlit_lit_ch1' } }
    var makeEvent = function () {
      return {
        canceled: false,
        getEntity: function () { return actor },
        getDimension: function () { return LevelClass.NETHER },
        setCanceled: function (value) { this.canceled = value }
      }
    }
    var first = makeEvent()
    global.everlitOnTravel(first)
    everlitSelftestRecord('处理函数：没有标记时拦截并提示一次', first.canceled == true && actor.told == 1, '拦截=' + first.canceled + '，提示 ' + actor.told + ' 次')
    actor.stage = true
    var second = makeEvent()
    global.everlitOnTravel(second)
    everlitSelftestRecord('处理函数：有标记时放行且不提示', second.canceled == false && actor.told == 1, '拦截=' + second.canceled + '，提示 ' + actor.told + ' 次')
    everlitSelftestRecord('记录：假玩家身上能否加阶段标记', true, 'add 返回 ' + fake.stages.add('everlit_lit_ch1') + '（false 说明假玩家不支持）')
  })

  everlitSelftestGroup('不刷怪', function () {
    var ForgeEventFactory = Java.loadClass('net.minecraftforge.event.ForgeEventFactory')
    var MobSpawnType = Java.loadClass('net.minecraft.world.entity.MobSpawnType')
    var fire = function (entityId, dx, type) {
      var mob = level.createEntity(entityId)
      mob.setPos(x + dx + 0.5, y, z + 5.5)
      ForgeEventFactory.onFinalizeSpawn(mob, level, level.getCurrentDifficultyAt(mob.blockPosition()), type, null, null)
      return mob
    }
    var before = global.everlitSpawnChecks || 0
    var inside = fire('minecraft:zombie', 5, MobSpawnType.NATURAL)
    var after = global.everlitSpawnChecks || 0
    // 至少多一次，不要求恰好一次：僵尸生成时有小概率带一只坐骑（鸡骑士），坐骑自己也会触发一次生成事件
    everlitSelftestRecord('生成事件接到了本包的处理函数', after >= before + 1, '调用次数 ' + before + ' → ' + after)
    everlitSelftestRecord('灯塔半径内的敌对生物自然生成被取消', inside.isSpawnCancelled() == true, 'isSpawnCancelled=' + inside.isSpawnCancelled())
    var outside = fire('minecraft:zombie', 300, MobSpawnType.NATURAL)
    everlitSelftestRecord('半径外的自然生成不受影响', outside.isSpawnCancelled() == false, '')
    var cow = fire('minecraft:cow', 5, MobSpawnType.NATURAL)
    everlitSelftestRecord('半径内的友好生物照常生成', cow.isSpawnCancelled() == false, '')
    var fromSpawner = fire('minecraft:zombie', 5, MobSpawnType.SPAWNER)
    everlitSelftestRecord('半径内刷怪笼刷出的怪不受影响', fromSpawner.isSpawnCancelled() == false, '')
    everlitSelftestGroup('跨维传送', function () { everlitSelftestWarp(level) })
    everlitSelftestGroup('塔外威胁', function () { everlitSelftestDanger(server, level, x, y, z) })
    everlitSelftestGroup('专家档', function () { everlitSelftestExpert(server, level) })
    api.unregister(server, dim, x, y, z)
    var afterUnregister = fire('minecraft:zombie', 5, MobSpawnType.NATURAL)
    everlitSelftestRecord('灯塔注销后同一位置恢复刷怪', afterUnregister.isSpawnCancelled() == false, '')
    // 处理函数是直接挂在 Forge 事件上的。它要是抛了异常，不能把世界带崩。
    // 这里把处理函数临时换成一个必定抛异常的，触发一次生成，再换回来。
    var realHook = global.everlitSpawnHook
    var errorsBefore = global.everlitHookErrors['不刷怪'] || 0
    var survived = true
    global.everlitHookQuiet = true
    global.everlitSpawnHook = function () { throw new Error('自测故意抛出') }
    try {
      fire('minecraft:zombie', 5, MobSpawnType.NATURAL)
    } catch (error) {
      survived = false
    }
    global.everlitSpawnHook = realHook
    global.everlitHookQuiet = false
    var errorsAfter = global.everlitHookErrors['不刷怪'] || 0
    everlitSelftestRecord('生成事件的处理函数抛异常时不会带崩世界', survived && errorsAfter > errorsBefore, '触发后没有异常外泄=' + survived + '，记下的出错次数 ' + errorsBefore + ' → ' + errorsAfter)
  })

  api.unregister(server, dim, x, y, z)
  everlitSelftestClear(level, x, y, z)
}

// ---------- 二级及以上的灯塔 ----------

// 各级灯塔用哪些方块来搭。高度和占地从脚本的规格表里读。
var EVERLIT_SELFTEST_PARTS = {
  1: { casing: 'everlit:beacon_casing_t1', lens: 'everlit:beacon_lens_t1', brazier: 'everlit:beacon_brazier', coil: null },
  2: { casing: 'everlit:beacon_casing_t1', lens: 'everlit:beacon_lens_t2', brazier: 'everlit:beacon_brazier_t2', coil: 'everlit:beacon_coil_t2' },
  3: { casing: 'everlit:beacon_casing_t1', lens: 'everlit:beacon_lens_t3', brazier: 'everlit:beacon_brazier_t3', coil: 'everlit:beacon_coil_t3' },
  4: { casing: 'everlit:beacon_casing_t2', lens: 'everlit:beacon_lens_t4', brazier: 'everlit:beacon_brazier_t4', coil: 'everlit:beacon_coil_t4' },
  5: { casing: 'everlit:beacon_casing_t2', lens: 'everlit:beacon_lens_t5', brazier: 'everlit:beacon_brazier_t5', coil: 'everlit:beacon_coil_t5' },
  6: { casing: 'everlit:beacon_casing_t2', lens: 'everlit:beacon_lens_t6', brazier: 'everlit:beacon_brazier_t6', coil: 'everlit:beacon_coil_t6' },
  7: { casing: 'everlit:beacon_casing_t2', lens: 'everlit:beacon_lens_t6', brazier: 'everlit:everlit_lamp', coil: 'everlit:beacon_coil_t6' },
  8: { casing: 'everlit:beacon_casing_t2', lens: 'everlit:beacon_lens_t6', brazier: 'everlit:everlit_lamp', coil: 'everlit:beacon_coil_t6' },
  9: { casing: 'everlit:beacon_casing_t2', lens: 'everlit:beacon_lens_t6', brazier: 'everlit:everlit_lamp', coil: 'everlit:beacon_coil_t6' }
}

// 核心座在 (x, y, z)，塔心在它北面 half 格。
function everlitSelftestBuildLevel(level, x, y, z, n) {
  var spec = global.everlitBeacon.levels[n]
  var parts = EVERLIT_SELFTEST_PARTS[n]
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
}

function everlitSelftestClearLevel(level, x, y, z, n) {
  var spec = global.everlitBeacon.levels[n]
  for (var dy = -1; dy <= spec.height; dy++) {
    for (var dx = -spec.half; dx <= spec.half; dx++) {
      for (var dz = -2 * spec.half; dz <= 0; dz++) {
        level.getBlock(x + dx, y + dy, z + dz).set('minecraft:air')
      }
    }
  }
}

// 二级及以上的灯塔，每一级测同一套。各级用同一块地方，一级测完清干净再测下一级。
// 位置都在出生点附近常驻加载的范围里：取燃料那一步要求区块已加载。
function everlitSelftestBeaconLevel(server, n) {
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var api = global.everlitBeacon
  var level = server.getLevel('minecraft:overworld')
  var dim = String(level.dimension)
  var spawn = level.getSharedSpawnPos()
  var label = n + ' 级：'
  var spec = api.levels[n]
  var parts = EVERLIT_SELFTEST_PARTS[n]
  var lower = EVERLIT_SELFTEST_PARTS[n - 1]
  var x = spawn.getX() + 60
  var y = 250
  var z = spawn.getZ()

  everlitSelftestBuildLevel(level, x, y, z, n)
  var check = api.check(level, x, y, z, n)
  everlitSelftestRecord(label + '按规格搭好的塔通过检查', check.ok, check.problems.length > 0 ? check.problems[0] : '')
  everlitSelftestRecord(label + n + ' 级的塔不能当 ' + (n - 1) + ' 级点', !api.check(level, x, y, z, n - 1).ok, '')

  // 线圈层换成外壳、透镜和火盆换成低一档的，都应该不通过
  var top = spec.height - 1
  var rx = x + spec.half
  var cz = z - spec.half
  level.getBlock(rx, y + top - 2, z).set(parts.casing)
  var noCoil = api.check(level, x, y, z, n)
  everlitSelftestRecord(label + '线圈层少一个线圈时不通过', !noCoil.ok && noCoil.problems[0].indexOf('线圈') >= 0, noCoil.problems.length > 0 ? noCoil.problems[0] : '')
  // 七级（终章）沿用六档的线圈和透镜，这两项没有“低一档”可比
  if (lower.coil != null && lower.coil != parts.coil) {
    level.getBlock(rx, y + top - 2, z).set(lower.coil)
    var oldCoil = api.check(level, x, y, z, n)
    everlitSelftestRecord(label + '混进低一档的线圈时不通过', !oldCoil.ok && oldCoil.problems[0].indexOf('线圈') >= 0, oldCoil.problems.length > 0 ? oldCoil.problems[0] : '')
  }
  level.getBlock(rx, y + top - 2, z).set(parts.coil)
  if (lower.lens != parts.lens) {
    level.getBlock(rx, y + top - 1, z).set(lower.lens)
    var oldLens = api.check(level, x, y, z, n)
    everlitSelftestRecord(label + '混进低一档的透镜时不通过', !oldLens.ok && oldLens.problems[0].indexOf('透镜') >= 0, oldLens.problems.length > 0 ? oldLens.problems[0] : '')
    level.getBlock(rx, y + top - 1, z).set(parts.lens)
  }
  if (lower.brazier != parts.brazier) {
    level.getBlock(x, y + top - 1, cz).set(lower.brazier)
    var oldBrazier = api.check(level, x, y, z, n)
    everlitSelftestRecord(label + '用低一档的火盆时不通过', !oldBrazier.ok && oldBrazier.problems[0].indexOf('火盆') >= 0, oldBrazier.problems.length > 0 ? oldBrazier.problems[0] : '')
    level.getBlock(x, y + top - 1, cz).set(parts.brazier)
  }

  if (lower.casing != parts.casing) {
    level.getBlock(rx, y + 1, z).set(lower.casing)
    var oldCasing = api.check(level, x, y, z, n)
    everlitSelftestRecord(label + '混进低一档的外壳时不通过', !oldCasing.ok && oldCasing.problems[0].indexOf('外壳') >= 0, oldCasing.problems.length > 0 ? oldCasing.problems[0] : '')
    level.getBlock(rx, y + 1, z).set(parts.casing)
  }

  var lit = api.light(server, level, x, y, z, n, null)
  var entry = everlitSelftestFindBeacon(api.load(server), dim, x, y, z)
  everlitSelftestRecord(label + '点亮后登记为 ' + n + ' 级', lit.ok && entry != null && entry.lit && entry.level == n, lit.message)
  var r = spec.radius
  everlitSelftestRecord(label + '范围是 ' + r + ' 格', api.covers(server, dim, x + r - 2, z) && !api.covers(server, dim, x + r + 2, z), (r - 2) + ' 格处=' + api.covers(server, dim, x + r - 2, z) + '，' + (r + 2) + ' 格处=' + api.covers(server, dim, x + r + 2, z))
  everlitSelftestRecord(label + '进度 everlit:beacon/lit_l' + n + ' 已加载', server.getAdvancements().getAdvancement(new ResourceLocation('everlit', 'beacon/lit_l' + n)) != null, '')

  // t 阶的生活火种管 2 的 t-1 次方个周期。生活行会最高四阶（D-51），五级塔用四阶的来测。
  var lifeTier = Math.min(n, 4)
  server.runCommandSilent('setblock ' + x + ' ' + (y - 1) + ' ' + z + ' minecraft:chest{Items:[{Slot:0b,id:"everlit:kindling_harvest_t' + lifeTier + '",Count:1b},{Slot:1b,id:"everlit:kindling_builder_t1",Count:1b}]}')
  if (entry != null) {
    var now = api.now(server)
    var fed = api.fuelOnce(server, entry, now)
    var periods = Math.pow(2, lifeTier - 1)
    everlitSelftestRecord(label + lifeTier + ' 阶灶台火种管 ' + periods + ' 个周期', fed && entry.harvestUntil == now + periods * api.fuelPeriod, '到期 ' + entry.harvestUntil + '，现在 ' + now)
    everlitSelftestRecord(label + '同一个箱子里的一阶窑炉火种仍管一个周期', entry.builderUntil == now + api.fuelPeriod, '到期 ' + entry.builderUntil)
    var wide = r * 1.5
    everlitSelftestRecord(label + '烧窑炉火种时范围扩大到 ' + wide + ' 格', api.covers(server, dim, x + wide - 2, z) && !api.covers(server, dim, x + wide + 2, z), '')
  }
  server.runCommandSilent('setblock ' + x + ' ' + (y - 1) + ' ' + z + ' minecraft:air')
  api.unregister(server, dim, x, y, z)
  everlitSelftestClearLevel(level, x, y, z, n)

  // 从低一级升上来：同一个核心座，先按低一级点亮，再改建成 n 级重新点
  var ux = spawn.getX() - 100
  var uz = spawn.getZ()
  everlitSelftestBuildLevel(level, ux, y, uz, n - 1)
  var first = api.light(server, level, ux, y, uz, n - 1, null)
  everlitSelftestClearLevel(level, ux, y, uz, n - 1)
  everlitSelftestBuildLevel(level, ux, y, uz, n)
  var midway = everlitSelftestFindBeacon(api.load(server), dim, ux, y, uz)
  everlitSelftestRecord(label + '改建期间原来的 ' + (n - 1) + ' 级灯塔仍然亮着', first.ok && midway != null && midway.lit && midway.level == n - 1, JSON.stringify(midway))
  var second = api.light(server, level, ux, y, uz, n, null)
  var upgraded = everlitSelftestFindBeacon(api.load(server), dim, ux, y, uz)
  everlitSelftestRecord(label + '改建后重新点，等级变成 ' + n + ' 级', second.ok && upgraded != null && upgraded.level == n, second.message)
  api.unregister(server, dim, ux, y, uz)
  everlitSelftestClearLevel(level, ux, y, uz, n)
}

function everlitSelftestBeaconLevels(server) {
  var api = global.everlitBeacon
  var key = 'everlit_oil_test_builder'
  var bank = server.persistentData
  var b = { lit: true, grid: 'test', dim: 'minecraft:the_nether', harvestUntil: 0, builderUntil: 0 }
  bank.putInt(key, 2)
  var ok = api.gridDraw(server, b, 100)
  everlitSelftestRecord('灯油只扣一份，未到期不再扣', ok && !api.gridDraw(server, b, 101) && b.builderUntil == api.fuelPeriod + 100 && bank.getInt(key) == 1, '')
  b.grid = 'other_test'
  everlitSelftestRecord('灯油按户隔离', !api.gridDraw(server, b, 100 + api.fuelPeriod) && bank.getInt(key) == 1, '')
  bank.remove(key)
  for (var n = 2; n <= 9; n++) {
    if (EVERLIT_SELFTEST_PARTS[n]) {
      everlitSelftestBeaconLevel(server, n)
    }
  }
}

// ---------- 三、配方按设计工作 ----------

// 合成测试的清单由 tools/ci/ci_inputs.py 按 design/sheets/recipes.json 生成（crafts_expected.json）：
// 每条工作台配方实际合成一次，核对产物、数量、留在格子里的物品；再各做一个少一样原料的反例。
// 被替换的锚点件配方另有一个“不放工艺核心”的反例，也就是别的模组原来的摆法，确认它已经做不出来。

// 格子里写的是物品编号；以 # 开头的是标签，换成标签里的第一个物品。
function everlitSelftestResolve(cell) {
  if (cell == '' || cell.charAt(0) != '#') {
    return cell
  }
  var ids = Ingredient.of(cell).getItemIds()
  return ids.size() > 0 ? String(ids.iterator().next()) : ''
}

function everlitSelftestCraftList(file) {
  var raw = JsonIO.read(EVERLIT_SELFTEST_OUT + file)
  var out = []
  if (raw == null) {
    return out
  }
  var list = raw.get('crafts')
  for (var i = 0; i < list.size(); i++) {
    var entry = list.get(i)
    var grid = []
    var cells = entry.get('grid')
    for (var c = 0; c < cells.size(); c++) {
      grid.push(everlitSelftestResolve(everlitSelftestStr(cells.get(c))))
    }
    var remains = []
    var kept = entry.get('remains')
    for (var k = 0; k < kept.size(); k++) {
      remains.push(everlitSelftestStr(kept.get(k)))
    }
    var stage = entry.get('stage')
    out.push([everlitSelftestStr(entry.get('name')), grid, everlitSelftestStr(entry.get('out')),
      everlitSelftestNum(entry.get('count')), remains, String(entry.get('negative')) == 'true',
      stage == null ? '' : everlitSelftestStr(stage)])
  }
  return out
}

function everlitSelftestCraftOne(server, level, test) {
  var NonNullList = Java.loadClass('net.minecraft.core.NonNullList')
  var ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')
  var TransientCraftingContainer = Java.loadClass('net.minecraft.world.inventory.TransientCraftingContainer')
  var RecipeType = Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
  var name = test[0]
  var grid = test[1]
  var stacks = NonNullList.withSize(9, ItemStack.EMPTY)
  for (var i = 0; i < 9; i++) {
    if (grid[i] != '') {
      stacks.set(i, Item.of(grid[i]))
    }
  }
  var container = new TransientCraftingContainer(null, 3, 3, stacks)
  var match = server.getRecipeManager().getRecipeFor(RecipeType.CRAFTING, container, level)
  if (test[5]) {
    // 反例：要么什么都做不出，要么做出来的不是这个东西
    var made = match.isPresent() ? String(match.get().assemble(container, level.registryAccess()).id) : ''
    everlitSelftestRecord('合成：' + name, made != test[2], made == '' ? '做不出任何东西' : '做出的是 ' + made + '（配方 ' + match.get().getId() + '）')
    return
  }
  if (!match.isPresent()) {
    everlitSelftestRecord('合成：' + name, false, '没有匹配到任何配方')
    return
  }
  var recipe = match.get()
  var result = recipe.assemble(container, level.registryAccess())
  if (test[6]) {
    // 空菜单不能取得任何个人阶段。声明产物和余料继续检查，玩家正反例在客户端工作台执行。
    everlitSelftestRecord('合成：' + name + ' 无人工作台不能制证',
      String(recipe.getId()) == 'everlit:' + name && result.isEmpty(), String(recipe.getId()) + ' / ' + result)
    result = recipe.getResultItem(level.registryAccess())
  }
  var remaining = recipe.getRemainingItems(container)
  var kept = []
  for (var j = 0; j < remaining.size(); j++) {
    if (!remaining.get(j).isEmpty()) {
      kept.push(String(remaining.get(j).id))
    }
  }
  kept.sort()
  var expected = test[4].slice().sort()
  var keptOk = kept.join(',') == expected.join(',')
  var ok = String(result.id) == test[2] && result.getCount() == test[3] && keptOk
  everlitSelftestRecord('合成：' + name, ok, '产物 ' + result.id + ' ×' + result.getCount() + '；留下 [' + kept.join(', ') + ']；配方 ' + recipe.getId())
}

function everlitSelftestCrafting(server, file) {
  var level = server.getLevel('minecraft:overworld')
  var tests = everlitSelftestCraftList(file || 'crafts_expected.json')
  everlitSelftestRecord('合成：读到了测试清单', tests.length > 0, tests.length + ' 项')
  for (var i = 0; i < tests.length; i++) {
    var test = tests[i]
    try {
      everlitSelftestCraftOne(server, level, test)
    } catch (error) {
      everlitSelftestRecord('合成：' + test[0], false, error)
    }
  }
}

// 每条配方都要在游戏里，类型要对；被替换掉的旧配方都不能还在。清单是 recipes_expected.json。
function everlitSelftestRailRecipes(server) {
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var manager = server.getRecipeManager()
  function recipe(id) { return manager.byKey(new ResourceLocation(id)).orElse(null) }
  var ns = 'createoreexcavation:'
  var open = ['coal', 'copper', 'iron', 'zinc']
  var closed = ['diamond', 'emerald', 'glowstone', 'gold', 'hardened_diamond',
    'lapis', 'nether_gold', 'netherite', 'quartz', 'redstone']
  open.forEach(function (id) {
    var vein = recipe(ns + 'ore_vein_type/' + id)
    var drill = recipe(ns + 'drilling/' + id)
    var finite = vein != null && !vein.isInfiniteClient()
    everlitSelftestRecord('货场矿脉有储量上限 ' + id, finite && drill != null, 'finite=' + finite + ' drill=' + (drill != null))
  })
  var left = []
  closed.forEach(function (id) {
    if (recipe(ns + 'ore_vein_type/' + id) != null || recipe(ns + 'drilling/' + id) != null) left.push(id)
  })
  everlitSelftestRecord('货场其余十种矿脉与钻取配方均关闭', !left.length, left.join(','))
  var arms = ['cannon_builder', 'cannon_carriage', 'fixed_cannon_mount', 'powder_charge',
    'empty_powder_charge', 'he_shell', 'solid_shot', 'ap_shell', 'log_cannon_chamber',
    'wrought_iron_cannon_chamber', 'cutting/large_cast_mould', 'sequenced_assembly/pressing_big_cartridge',
    'compacting/packed_gunpowder', 'big_cartridge_filling', 'machine_gun_round', 'hardened_nitro']
  var leaks = arms.filter(function (id) { return recipe('createbigcannons:' + id) != null })
  everlitSelftestRecord('货场炮架保留，炮身、铸模、发射药与弹药入口关闭',
    !leaks.length && recipe('everlit:home_rail_cannon_mount') != null &&
    recipe('enderio:smelting/createbigcannons/hardened_nitro') == null, leaks.join(','))
  // 动力合成器按实际加载的配方逐格核对，再由带动力的机组实做。
  var core = Item.of('everlit:tech_core_ch2')
  var early = Item.of('everlit:tech_core_ch1')
  var empty = Item.of('minecraft:air')
  var machinery = ['sample_drill', 'drilling_machine', 'extractor']
  machinery.forEach(function (id) {
    var ingredients = recipe('everlit:home_rail_' + id).getIngredients()
    var required = 0
    for (var i = 0; i < ingredients.size(); i++) {
      var input = ingredients.get(i)
      if (input.test(core) && !input.test(early) && !input.test(empty)) required++
    }
    everlitSelftestRecord('动力合成器必须放二章工艺核心 ' + id, required == 1, '必需格数 ' + required)
  })
}

function everlitSelftestMachines(server) {
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
  var manager = server.getRecipeManager()
  var raw = JsonIO.read(EVERLIT_SELFTEST_OUT + 'recipes_expected.json')
  if (raw == null) {
    everlitSelftestRecord('配方：读到了清单', false, '没有 recipes_expected.json')
    return
  }
  var present = raw.get('present')
  var missing = []
  var wrongType = []
  for (var i = 0; i < present.size(); i++) {
    var id = everlitSelftestStr(present.get(i).get('id'))
    var type = everlitSelftestStr(present.get(i).get('type'))
    var found = manager.byKey(new ResourceLocation(id))
    if (!found.isPresent()) {
      missing.push(id)
    } else if (type != '') {
      // 多数模组的配方类型转成字符串就是编号；有的会带上类名，形如 某某类型[编号]；再不行就查注册表。
      var text = String(found.get().getType())
      var matches = text == type || text.indexOf('[' + type + ']') >= 0
      if (!matches) {
        var key = null
        try {
          key = ForgeRegistries.RECIPE_TYPES.getKey(found.get().getType())
        } catch (error) {
          key = null
        }
        matches = key != null && String(key) == type
      }
      if (!matches) {
        wrongType.push(id + ' 是 ' + text + '，应为 ' + type)
      }
    }
  }
  everlitSelftestRecord('配方：源表里的 ' + present.size() + ' 条都在游戏里', missing.length == 0, missing.join('；'))
  everlitSelftestRecord('配方：机器配方的类型都对', wrongType.length == 0, wrongType.join('；'))
  var absent = raw.get('absent')
  var still = []
  for (var j = 0; j < absent.size(); j++) {
    var oldId = everlitSelftestStr(absent.get(j))
    if (manager.byKey(new ResourceLocation(oldId)).isPresent()) {
      still.push(oldId)
    }
  }
  everlitSelftestRecord('配方：被替换的 ' + absent.size() + ' 条旧配方都已经不在', still.length == 0, still.join('；'))
  var nexus = manager.byKey(new ResourceLocation('everlit', 'alloy_smelter/kindling_nexus_t1'))
  if (nexus.isPresent()) {
    var raw1 = ''
    try {
      raw1 = String(nexus.get().tickInputs)
    } catch (error) {
      raw1 = '读不到 tickInputs：' + error
    }
    everlitSelftestRecord('记录：一阶电弧火种配方的每刻输入（含耗电）', true, raw1.substring(0, 200) + '；时长 ' + nexus.get().duration)
  }
}

// ---------- 四、首领掉落 ----------

// 召唤后立刻用指令杀死，过几秒再数地上的印记。只杀自己召唤的那一只。
// 首领的清单由 ci_inputs.py 按 design/sheets/loot.csv 生成（bosses_expected.json）。
function everlitSelftestBossList() {
  var raw = JsonIO.read(EVERLIT_SELFTEST_OUT + 'bosses_expected.json')
  var out = []
  if (raw == null) {
    return out
  }
  var list = raw.get('bosses')
  for (var i = 0; i < list.size(); i++) {
    var entry = list.get(i)
    out.push({
      entity: everlitSelftestStr(entry.get('entity')),
      item: everlitSelftestStr(entry.get('item')),
      count: everlitSelftestNum(entry.get('count')),
      structure: everlitSelftestStr(entry.get('structure')),
      dimension: everlitSelftestStr(entry.get('dimension'))
    })
  }
  return out
}

function everlitSelftestCountEntities(level, entityId) {
  var total = 0
  var entities = level.getEntities()
  for (var i = 0; i < entities.size(); i++) {
    if (String(entities.get(i).type) == entityId) {
      total++
    }
  }
  return total
}

// Ice and Fire 2.1.13 的龙在 kill() 里直接移除实体，不触发 LivingDeathEvent。
// 对一野一驯两只龙都造成致命伤害。下方照常核对地上恰有两枚印记。
function everlitSelftestDragon(level, id, x, z, tame) {
  var dragon = level.createEntity(id)
  dragon.setPos(x + 0.5, 240, z + 0.5)
  dragon.setTame(tame)
  try {
    var added = level.addFreshEntity(dragon)
    var alive = dragon.getHealth() > 0 && dragon.isTame() == tame
    // 生物的 hurt 方法在这个 Rhino 版本中没有以该名暴露。仅伤害本次新建的实体。
    var hurt = level.getServer().runCommandSilent('damage ' + String(dragon.uuid) + ' 1000000 minecraft:generic_kill') == 1
    var marked = dragon.persistentData.getBoolean('everlit_drop_done')
    everlitSelftestRecord((tame ? '驯养龙不发印记 ' : '野生龙死亡发印记 ') + id,
      added && alive && hurt && dragon.getHealth() <= 0 && marked == !tame,
      '加入=' + added + ' 目标正确=' + alive + ' 受伤=' + hurt + ' 剩余生命=' + dragon.getHealth() + ' 已发=' + marked)
  } finally {
    dragon.discard()
  }
}

function everlitSelftestLootStart(server) {
  var level = server.getLevel('minecraft:overworld')
  var spawn = level.getSharedSpawnPos()
  var bosses = everlitSelftestBossList()
  everlitSelftestRecord('首领：读到了清单', bosses.length > 0, bosses.length + ' 个')
  for (var i = 0; i < bosses.length; i++) {
    var entityId = bosses[i].entity
    var before = everlitSelftestCountEntities(level, entityId)
    everlitSelftestRecord('记录：召唤前已加载的 ' + entityId + ' 数量', true, before)
    if (entityId == 'iceandfire:fire_dragon' || entityId == 'iceandfire:ice_dragon' || entityId == 'iceandfire:lightning_dragon') {
      var x = spawn.getX() + 4 + i * 4
      everlitSelftestGroup('野生龙 ' + entityId, function () { everlitSelftestDragon(level, entityId, x, spawn.getZ(), false) })
      everlitSelftestGroup('驯养龙 ' + entityId, function () { everlitSelftestDragon(level, entityId, x, spawn.getZ() + 4, true) })
      continue
    }
    server.runCommandSilent('summon ' + entityId + ' ' + (spawn.getX() + 4 + i * 4) + ' 240 ' + spawn.getZ() + ' {Tags:["everlit_selftest"]}')
    server.runCommandSilent('kill @e[tag=everlit_selftest]')
  }
  // 有的首领自己挡掉了一切伤害，连 kill 指令也杀不死（要用特定的办法打）。
  // 这里测的是“它死的时候掉不掉印记”，所以对还活着的，直接让它走一遍死亡流程，并记下来是哪几个。
  var stubborn = []
  var entities = level.getEntities()
  for (var j = 0; j < entities.size(); j++) {
    var entity = entities.get(j)
    if (entity.getTags().contains('everlit_selftest') && entity.isLiving() && entity.isAlive()) {
      stubborn.push(String(entity.type))
      try {
        entity.die(level.damageSources().genericKill())
      } catch (error) {
        stubborn.push('调用死亡流程出错：' + error)
      }
    }
  }
  everlitSelftestRecord('记录：kill 指令杀不死、改用直接触发死亡的首领', true, stubborn.length == 0 ? '没有' : stubborn.join('；'))
}

function everlitSelftestCountItems(level, itemId) {
  var total = 0
  var entities = level.getEntities()
  for (var i = 0; i < entities.size(); i++) {
    var entity = entities.get(i)
    if (String(entity.type) == 'minecraft:item') {
      var stack = entity.getItem()
      if (String(stack.id) == itemId) {
        total += stack.getCount()
      }
    }
  }
  return total
}

function everlitSelftestLootFinish(server) {
  var level = server.getLevel('minecraft:overworld')
  var bosses = everlitSelftestBossList()
  for (var i = 0; i < bosses.length; i++) {
    var count = everlitSelftestCountItems(level, bosses[i].item)
    everlitSelftestRecord('首领掉落 ' + bosses[i].count + ' 个印记：' + bosses[i].entity, count == bosses[i].count, '地上有 ' + count + ' 个')
  }
  // 顺带记一笔：有些首领的关键掉落不在数据包的掉落表里，是模组用别的办法加的，只能这样看。
  // 首领是用指令杀的，不算玩家击杀，所以这里是 0 也不说明玩家打不出来。
  var extras = ['deeperdarker:heart_of_the_deep']
  for (var e = 0; e < extras.length; e++) {
    everlitSelftestRecord('记录：首领被指令击杀后地上的 ' + extras[e] + ' 数量', true, everlitSelftestCountItems(level, extras[e]))
  }
  // 这里只清理首领区。机器台从出生点以南 48 格起，首批掉落和正在加工的胚要留给后续采样。
  var spawn = level.getSharedSpawnPos()
  server.runCommandSilent('kill @e[type=minecraft:item,x=' + (spawn.getX() - 16) +
    ',y=-64,z=' + (spawn.getZ() - 16) + ',dx=' + (bosses.length * 4 + 32) + ',dy=383,dz=32]')
}

// ---------- 五、重启后状态保留 ----------

function everlitSelftestLong() {
  var out = []
  for (var i = 0; i < 20000; i++) out.push('灯塔' + i)
  return out.join('，')
}

function everlitSelftestProbePlant(server) {
  var api = global.everlitBeacon
  var level = server.getLevel('minecraft:overworld')
  var spawn = level.getSharedSpawnPos()
  var x = spawn.getX() - 20
  var y = 250
  var z = spawn.getZ()
  everlitSelftestBuild(level, x, y, z)
  var lit = api.light(server, level, x, y, z, 1, null)
  everlitSelftestRecord('探针灯塔已点亮并留在世界里', lit.ok, lit.message)
  // 给探针灯塔喂一个火种，记下到期时间和当时灯塔时钟的读数。重启后核对剩余时长没有变长。
  server.runCommandSilent('setblock ' + x + ' ' + (y - 1) + ' ' + z + ' minecraft:chest{Items:[{Slot:0b,id:"everlit:kindling_harvest_t1",Count:1b}]}')
  var dim = String(level.dimension)
  var list = api.load(server)
  var entry = everlitSelftestFindBeacon(list, dim, x, y, z)
  var now = api.now(server)
  // 本地箱里有一份灶台火种，油路同样有存量。本地优先，存量和加单数都要跨重启。
  var bank = server.persistentData
  bank.putInt('everlit_oil_probe_harvest', 3)
  // 一条远超 65,535 字节的记录，重启后要一字不差。旧写法会被清成空串。
  global.everlitStore.write(server, 'everlit_ci_long', everlitSelftestLong())
  // 两份故意弄坏的，留到重启以后看：一份只剩第 3 片往后，一份第 2 片变成空的
  global.everlitStore.write(server, 'everlit_ci_tail', everlitSelftestLong())
  ;['', '.1', '.parts', '.size'].forEach(function (end) { bank.remove('everlit_ci_tail' + end) })
  global.everlitStore.write(server, 'everlit_ci_gap', everlitSelftestLong())
  bank.putString('everlit_ci_gap.1', '')
  // 名单开服后只列一次：事后背着它塞一片进去，它不会再去翻所有记录。塞的这片当场拿掉
  bank.putString('everlit_ci_late.4', 'x')
  var late = ''
  try { late = 'read ' + global.everlitStore.read(server, 'everlit_ci_late') } catch (error) { late = String(error) }
  bank.remove('everlit_ci_late.4')
  everlitSelftestRecord('读写长记录不会每次翻遍存档', late == 'read ', late)
  var budget = global.everlitDispatchBudget
  everlitSelftestRecord('加单初始与久置最多三单', budget(0, 0).left == 3 && budget(96000, 2000).left == 3, '')
  everlitSelftestRecord('恢复前一刻仍满额，整点只恢复一单', budget(7999, 24000).left == 0 &&
    budget(7999, 24000).seconds == 1 && budget(8000, 24000).left == 1 && budget(16000, 24000).left == 2, '')
  bank.putLong('everlit_dispatch_full_probe', now + 24000)
  bank.putInt('everlit_orders_harvest_probe', 8)
  bank.putInt('everlit_orders_harvest_probe_slot', 2)
  if (entry != null) entry.grid = 'probe'
  var fed = entry != null && api.fuelOnce(server, entry, now)
  api.save(server, list)
  everlitSelftestRecord('本地有料时不动存油', bank.getInt('everlit_oil_probe_harvest') == 3, '')
  everlitSelftestRecord('探针灯塔喂了一个火种', fed && entry.harvestUntil == now + api.fuelPeriod, '到期 ' + (entry == null ? '?' : entry.harvestUntil) + '，现在 ' + now)
  var enabled = server.runCommandSilent('everlit_danger on')
  everlitSelftestRecord('留下塔外威胁开关等待重启', enabled == 1 && global.everlitDanger.epoch(server) > 0, enabled)
  JsonIO.write(EVERLIT_SELFTEST_OUT + 'persist_probe.json', { x: x, y: y, z: z, dim: dim, until: entry == null ? 0 : entry.harvestUntil, now: now })
}

function everlitSelftestProbeCheck(server, probe) {
  // 先读第一次关服时留下的值，不能在这次启动补写。验证后恢复普通档，接着验证原来的开关。
  everlitSelftestGroup('专家档重启', function () {
    var expert = global.everlitExpert
    var mode = global.everlitDanger
    var beacon = global.everlitBeacon
    var epoch = mode.epoch(server)
    var flag = server.persistentData.getInt(expert.key)
    try {
      everlitSelftestRecord('重启后保留专家档标记和强度', flag == 1 && expert.on(server) &&
        mode.scale(server) == 2 && epoch > 0, flag + ' ' + epoch)
      var harvest = beacon.fuelRate(server, 'harvest')
      var builder = beacon.fuelRate(server, 'builder')
      everlitSelftestRecord('重启后两路油耗仍翻倍', harvest == 2 && builder == 2, harvest + ' ' + builder)
      var off = server.runCommandSilent('everlit_danger off')
      everlitSelftestRecord('重启后专家档仍禁止关闭塔外威胁', off == 0 &&
        mode.epoch(server) == epoch && epoch > 0 && expert.on(server), off + ' ' + mode.epoch(server))
    } finally {
      server.persistentData.remove(expert.key)
    }
    everlitSelftestRecord('重启核对后恢复普通档倍率', !expert.on(server) && mode.scale(server) == 1 &&
      beacon.fuelRate(server, 'harvest') == 1 && beacon.fuelRate(server, 'builder') == 1, String(mode.scale(server)))
  })
  everlitSelftestGroup('塔外威胁重启', function () {
    var mode = global.everlitDanger
    everlitSelftestRecord('重启后塔外威胁仍然开启', mode.epoch(server) > 0, mode.epoch(server))
    var disabled = server.runCommandSilent('everlit_danger off')
    everlitSelftestRecord('重启后仍能关闭塔外威胁', disabled == 1 && mode.epoch(server) < 0, disabled)
  })
  var api = global.everlitBeacon
  var x = parseInt(probe.get('x'))
  var y = parseInt(probe.get('y'))
  var z = parseInt(probe.get('z'))
  var dim = String(probe.get('dim'))
  var level = server.getLevel(dim)
  var found = everlitSelftestFindBeacon(api.load(server), dim, x, y, z)
  everlitSelftestRecord('重启后灯塔的登记还在，且仍是点亮状态', found != null && found.lit && found.level == 1, JSON.stringify(found))
  var bank = server.persistentData
  everlitSelftestRecord('重启后油路与余额保留', found != null && found.grid == 'probe' &&
    bank.getInt('everlit_oil_probe_harvest') == 3, '')
  everlitSelftestRecord('重启后加单数与轮换位置保留', bank.getInt('everlit_orders_harvest_probe') == 8 &&
    bank.getInt('everlit_orders_harvest_probe_slot') == 2, '')
  var kept = ''
  try {
    kept = global.everlitStore.read(server, 'everlit_ci_long')
  } catch (error) {
    kept = String(error)
  }
  everlitSelftestRecord('重启后超过单条上限的长记录一字不差', kept == everlitSelftestLong(), kept.length + ' 字')
  global.everlitStore.remove(server, 'everlit_ci_long')
  // 重启后才看得出的两种坏法。都要报错，残片一个字不少，断口两边不接
  var whole = everlitSelftestLong()
  ;[['everlit_ci_tail', '只剩后面几片', whole.substring(40000), [whole.substring(40000)]],
    ['everlit_ci_gap', '有一片是空的', whole.substring(0, 20000) + whole.substring(40000), [whole.substring(0, 20000), whole.substring(40000)]]].forEach(function (row) {
    var said = ''
    try { global.everlitStore.read(server, row[0]) } catch (error) { said = String(error) }
    var name = global.everlitStore.aside(server, row[0])
    var got = global.everlitStore.shards(server, name)
    var same = got.length == row[3].length && row[3].every(function (text, i) { return text == got[i] })
    everlitSelftestRecord('重启后认得出坏记录：' + row[1], said != '' && same && got.join('') == row[2] && global.everlitStore.read(server, row[0]) == '',
      said + '，' + got.map(function (text) { return text.length }))
    var names = []
    var keys = bank.getAllKeys().iterator()
    while (keys.hasNext()) { var key = String(keys.next()); if (key.indexOf(name) == 0) names.push(key) }
    names.forEach(function (key) { bank.remove(key) })
  })
  bank.remove('everlit_oil_probe_harvest')
  var fullAt = Number(bank.getLong('everlit_dispatch_full_probe'))
  everlitSelftestRecord('重启保留个人加单限额', fullAt == parseInt(probe.get('now')) + 24000 &&
    global.everlitDispatchBudget(api.now(server), fullAt).left == 0, fullAt)
  bank.remove('everlit_dispatch_full_probe')
  bank.remove('everlit_orders_harvest_probe')
  bank.remove('everlit_orders_harvest_probe_slot')
  everlitSelftestRecord('重启后核心座方块还在', String(level.getBlock(x, y, z).id) == 'everlit:beacon_core', String(level.getBlock(x, y, z).id))
  var check = api.check(level, x, y, z, 1)
  everlitSelftestRecord('重启后结构检查仍通过', check.ok, check.problems.length > 0 ? check.problems[0] : '')
  everlitSelftestRecord('重启后半径内仍被覆盖', api.covers(server, dim, x + 10, z + 10), '')
  // 增益的到期时间按灯塔自己的时钟算（存档保存），重启不该让剩余时长变长
  var untilBefore = everlitSelftestNum(probe.get('until'))
  var nowBefore = everlitSelftestNum(probe.get('now'))
  var nowAfter = api.now(server)
  var untilAfter = found == null ? -1 : found.harvestUntil
  var remainBefore = untilBefore - nowBefore
  var remainAfter = untilAfter - nowAfter
  everlitSelftestRecord('重启后增益的到期时间没变', untilAfter == untilBefore, '重启前 ' + untilBefore + '，重启后 ' + untilAfter)
  everlitSelftestRecord('重启后灯塔时钟接着走，剩余时长没有变长', nowAfter >= nowBefore && remainAfter <= remainBefore && remainAfter > 0, '重启前剩 ' + remainBefore + ' 刻（时钟 ' + nowBefore + '），重启后剩 ' + remainAfter + ' 刻（时钟 ' + nowAfter + '）')
  api.unregister(server, dim, x, y, z)
  server.runCommandSilent('setblock ' + x + ' ' + (y - 1) + ' ' + z + ' minecraft:air')
  everlitSelftestClear(level, x, y, z)
  var enabled = server.runCommandSilent('everlit_danger on')
  everlitSelftestRecord('留下塔外威胁开关等待重启', enabled == 1 && global.everlitDanger.epoch(server) > 0, enabled)
  JsonIO.write(EVERLIT_SELFTEST_OUT + 'persist_probe.json', null)
}

// ---------- 六、机器配方实跑 ----------

// 每条机器配方在世界里摆一台真的机器，放进材料，给它动力（蒸汽、电、转速、魔力、血、气压），等产物出来。
// 清单由 ci_inputs.py 按 recipes.json 生成（machines_expected.json），所以加一条机器配方，这里就多测一台机器。
// 每台机器一个“台子”：setup 摆好机器、放材料；feed 每 10 刻补一次动力；check 看产物出来没有。
// 结果记成“机器实跑：配方编号”。没跑出来时，detail 里写机器里还剩什么、机器的状态，供下一轮调试。
var EVERLIT_RIGS = []
var EVERLIT_RIG_AREA = null
var EVERLIT_RIG_LIMIT = 2000

function everlitRigPos(x, y, z) {
  var BlockPosClass = Java.loadClass('net.minecraft.core.BlockPos')
  return new BlockPosClass(x, y, z)
}

function everlitRigCaps() {
  return Java.loadClass('net.minecraftforge.common.capabilities.ForgeCapabilities')
}

function everlitRigSides() {
  var Direction = Java.loadClass('net.minecraft.core.Direction')
  return [null, Direction.UP, Direction.DOWN, Direction.NORTH, Direction.SOUTH, Direction.EAST, Direction.WEST]
}

function everlitRigCap(be, cap) {
  var sides = everlitRigSides()
  for (var i = 0; i < sides.length; i++) {
    var opt = be.getCapability(cap, sides[i])
    if (opt != null && opt.isPresent()) {
      return opt.orElse(null)
    }
  }
  return null
}

// 标签换成标签里的第一个物品
function everlitRigItem(id) {
  if (id.charAt(0) != '#') {
    return id
  }
  var ids = Ingredient.of(id).getItemIds()
  return ids.size() > 0 ? String(ids.iterator().next()) : ''
}

function everlitRigStack(id, count) {
  return Item.of(everlitRigItem(id), count)
}

// 往方块实体的物品接口里塞，换着面试，直到能整个塞进去
function everlitRigInsert(be, stack) {
  var sides = everlitRigSides()
  var caps = everlitRigCaps()
  for (var s = 0; s < sides.length; s++) {
    var opt = be.getCapability(caps.ITEM_HANDLER, sides[s])
    if (opt == null || !opt.isPresent()) {
      continue
    }
    var handler = opt.orElse(null)
    var rest = stack.copy()
    for (var i = 0; i < handler.getSlots() && !rest.isEmpty(); i++) {
      rest = handler.insertItem(i, rest, true)
    }
    if (rest.isEmpty()) {
      rest = stack.copy()
      for (var j = 0; j < handler.getSlots() && !rest.isEmpty(); j++) {
        rest = handler.insertItem(j, rest, false)
      }
      return true
    }
  }
  return false
}

// 不直接 new FluidStack：它有两个两参数的构造函数，Rhino 分不清。改从 NBT 读出来。
function everlitRigFluid(id, amount) {
  var FluidStack = Java.loadClass('net.minecraftforge.fluids.FluidStack')
  var CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag')
  var tag = new CompoundTag()
  tag.putString('FluidName', id)
  tag.putInt('Amount', amount)
  return FluidStack.loadFluidStackFromNBT(tag)
}

var EVERLIT_RIG_FLUID_NOTES = {}

// 往流体接口里灌。上一轮直接传 Forge 的 FluidStack，每个面都只能灌 0：KubeJS 会把传给 fill 的参数
// 再转换一遍，转出来的可能是空的。所以几种写法都试，记下哪种成了。
function everlitRigFillOne(handler, id, amount, action) {
  var tries = []
  var Action = Java.loadClass('net.minecraftforge.fluids.capability.IFluidHandler$FluidAction')
  var act = action ? Action.EXECUTE : Action.SIMULATE
  try {
    var a = handler.fill(Fluid.of(id, amount), act)
    tries.push('Fluid.of=' + a)
    if (a > 0) {
      return { amount: a, via: 'Fluid.of', tries: tries }
    }
  } catch (error) {
    tries.push('Fluid.of 出错 ' + error)
  }
  try {
    var b = handler.fill({ fluid: id, amount: amount }, act)
    tries.push('对象=' + b)
    if (b > 0) {
      return { amount: b, via: '对象', tries: tries }
    }
  } catch (error) {
    tries.push('对象 出错 ' + error)
  }
  try {
    var stack = everlitRigFluid(id, amount)
    var method = handler.getClass().getMethod('fill', [stack.getClass(), act.getClass()])
    var c = method.invoke(handler, [stack, act])
    tries.push('反射=' + c)
    if (c > 0) {
      return { amount: c, via: '反射', tries: tries }
    }
  } catch (error) {
    tries.push('反射 出错 ' + error)
  }
  try {
    var d = handler.fill(everlitRigFluid(id, amount), act)
    tries.push('FluidStack=' + d)
    if (d > 0) {
      return { amount: d, via: 'FluidStack', tries: tries }
    }
  } catch (error) {
    tries.push('FluidStack 出错 ' + error)
  }
  return { amount: 0, via: '', tries: tries }
}

function everlitRigFill(be, id, amount) {
  var sides = everlitRigSides()
  var caps = everlitRigCaps()
  var best = 0
  var seen = []
  for (var s = 0; s < sides.length; s++) {
    var opt = be.getCapability(caps.FLUID_HANDLER, sides[s])
    if (opt == null || !opt.isPresent()) {
      continue
    }
    var handler = opt.orElse(null)
    var sim = everlitRigFillOne(handler, id, amount, false)
    seen.push(String(sides[s]) + ' ' + handler.getTanks() + ' 个罐：' + sim.tries.join('/'))
    if (sim.amount >= amount) {
      var done = everlitRigFillOne(handler, id, amount, true)
      EVERLIT_RIG_FLUID_NOTES[id] = '用 ' + done.via + ' 从 ' + String(sides[s]) + ' 灌进 ' + done.amount
      return done.amount
    }
    best = Math.max(best, sim.amount)
  }
  EVERLIT_RIG_FLUID_NOTES[id] = seen.length ? seen.join('，') : '没有流体接口'
  return best
}

// 物品接口里现在有什么（调试用，也用来找产物）
function everlitRigContents(be) {
  var out = []
  if (be == null) {
    return out
  }
  var handler = everlitRigCap(be, everlitRigCaps().ITEM_HANDLER)
  if (handler == null) {
    return out
  }
  for (var i = 0; i < handler.getSlots(); i++) {
    var stack = handler.getStackInSlot(i)
    if (!stack.isEmpty()) {
      out.push({ id: String(stack.id), count: stack.getCount() })
    }
  }
  return out
}

function everlitRigCountIn(list, id) {
  var total = 0
  for (var i = 0; i < list.length; i++) {
    if (list[i].id == id) {
      total += list[i].count
    }
  }
  return total
}

function everlitRigShow(list) {
  var parts = []
  for (var i = 0; i < list.length; i++) {
    parts.push(list[i].id + '×' + list[i].count)
  }
  return parts.length ? parts.join(', ') : '空'
}

// 台子周围掉在地上的物品
function everlitRigDropped(level, x, y, z, r) {
  var AABB = Java.loadClass('net.minecraft.world.phys.AABB')
  var ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity')
  var list = level.getEntitiesOfClass(ItemEntity, new AABB(x - r, y - r, z - r, x + r + 1, y + r + 1, z + r + 1))
  var out = []
  for (var i = 0; i < list.size(); i++) {
    var stack = list.get(i).getItem()
    out.push({ id: String(stack.id), count: stack.getCount() })
  }
  return out
}

function everlitRigDrop(level, x, y, z, stack) {
  var ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity')
  // 用带速度的构造函数把速度设成 0：setDeltaMovement 有两个重载，Rhino 找不到
  var entity = new ItemEntity(level, x, y, z, stack, 0.0, 0.0, 0.0)
  level.addFreshEntity(entity)
  return entity
}

// 看一个对象上有哪些候选的方法名（调试下一轮用）。不用反射：反射会把只在客户端的类也加载一遍，日志里报错。
function everlitRigMethods(obj, names) {
  var have = []
  for (var i = 0; i < names.length; i++) {
    try {
      if (obj[names[i]] != null) {
        have.push(names[i])
      }
    } catch (error) {
      continue
    }
  }
  return String(obj.getClass().getSimpleName()) + ' 有：' + (have.length ? have.join(',') : '（都没有）')
}

// 按名字调一个方法；不存在就试下一个名字。Rhino 里 Java 方法不能 apply，只能按参数个数直接调。
function everlitRigCall(obj, names, args) {
  for (var i = 0; i < names.length; i++) {
    var name = names[i]
    try {
      if (obj[name] == null) {
        continue
      }
      var value
      if (args.length == 0) {
        value = obj[name]()
      } else if (args.length == 1) {
        value = obj[name](args[0])
      } else if (args.length == 2) {
        value = obj[name](args[0], args[1])
      } else {
        value = obj[name](args[0], args[1], args[2])
      }
      return { ok: true, value: value, via: name }
    } catch (error) {
      return { ok: false, error: name + ' 出错：' + error }
    }
  }
  return { ok: false, error: '没有这些方法：' + names.join('/') }
}

// 方块状态（朝向之类）用 setblock 指令写，比 KubeJS 的 set 可靠
function everlitRigPlace(level, x, y, z, id) {
  level.getServer().runCommandSilent('setblock ' + x + ' ' + y + ' ' + z + ' ' + id + ' replace')
}

function everlitRigState(level, x, y, z) {
  return String(level.getBlockState(everlitRigPos(x, y, z)))
}

function everlitRigFloor(level, x, y, z) {
  // 台子底下铺一层玻璃，四周留空：掉出来的东西落在玻璃上，好数
  for (var dx = -3; dx <= 7; dx++) {
    for (var dz = -3; dz <= 5; dz++) {
      level.getBlock(x + dx, y - 1, z + dz).set('minecraft:glass')
    }
  }
}

function everlitRigOutputs(run) {
  var outs = []
  var list = run.get('outputs')
  for (var i = 0; i < list.size(); i++) {
    outs.push({ id: everlitRigItem(everlitSelftestStr(list.get(i).get(0))), count: everlitSelftestNum(list.get(i).get(1)) })
  }
  return outs
}

// 实跑工作盆用同一变体投料、查堵料和续料，避免拿物品和标签字面值比。
function everlitRigBasinItem(id) {
  if (id == '#minecraft:stone_bricks') return 'minecraft:stone_bricks'
  if (id == '#minecraft:planks') return 'minecraft:oak_planks'
  if (id == '#forge:glass') return 'minecraft:glass'
  if (id == '#minecraft:terracotta') return 'minecraft:terracotta'
  if (id == '#forge:plates/brass') return 'gtceu:brass_plate'
  return id
}

function everlitRigInputs(run) {
  var ins = []
  var list = run.get('inputs')
  for (var i = 0; i < list.size(); i++) {
    ins.push({ id: everlitSelftestStr(list.get(i).get(0)), count: everlitSelftestNum(list.get(i).get(1)) })
  }
  return ins
}

function everlitRigFluids(run) {
  var fl = []
  var list = run.get('fluids')
  for (var i = 0; i < list.size(); i++) {
    fl.push({ id: everlitSelftestStr(list.get(i).get(0)), amount: everlitSelftestNum(list.get(i).get(1)) })
  }
  return fl
}

// 产物在机器里或者地上，数量够了就算出来了
function everlitRigFound(rig, contents) {
  for (var i = 0; i < rig.outputs.length; i++) {
    if (everlitRigCountIn(contents, rig.outputs[i].id) < rig.outputs[i].count) {
      return false
    }
  }
  return true
}

// ---- 各种机器的台子 ----

// 外港四台机器各只跑一批。中间件必须从上一台的输出槽取出，不能按清单再生成一份。
function everlitRigDockTransfer(rig, elapsed) {
  var source = null
  for (var i = 0; i < EVERLIT_RIGS.length; i++) {
    if ('everlit:' + EVERLIT_RIGS[i].id == rig.waitForPart) source = EVERLIT_RIGS[i]
  }
  if (!source) throw Error('没有前级机器 ' + rig.waitForPart)
  if (!source.done) return
  if (!source.passed) throw Error('前级机器未出货 ' + rig.waitForPart)
  var handler = everlitRigCap(source.be, everlitRigCaps().ITEM_HANDLER)
  for (var j = 0; j < handler.getSlots(); j++) {
    var stack = handler.getStackInSlot(j)
    if (String(stack.id) != rig.waitForPart) continue
    var part = handler.extractItem(j, 1, false)
    if (String(part.id) != rig.waitForPart || part.getCount() != 1 ||
        everlitRigCountIn(everlitRigContents(source.be), rig.waitForPart) != 0 ||
        !everlitRigInsert(rig.be, part)) throw Error('转交失败 ' + rig.waitForPart)
    rig.notes.push('第 ' + elapsed + ' 刻从前机取出并转入 ' + rig.waitForPart + '×1')
    rig.waitForPart = null
    return
  }
  throw Error('输出槽里没有 ' + rig.waitForPart)
}

// GregTech：低压蒸汽机器灌蒸汽；电动机器直接往它的电量里加电
// 单独读罐名与毫桶数，避免同名物品或残留原料顶替产物。
function everlitRigTankContents(be) {
  var fluids = everlitRigCap(be, everlitRigCaps().FLUID_HANDLER)
  if (!fluids) throw Error('读不到流体接口')
  var reg = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
  var out = []
  for (var i = 0; i < fluids.getTanks(); i++) {
    var stack = fluids.getFluidInTank(i)
    if (!stack.isEmpty()) out.push({ id: 'fluid/' + reg.FLUIDS.getKey(stack.getFluid()), count: stack.getAmount() })
  }
  return out
}

// 用机器自己的倒桶和装桶逻辑，只给电、油桶和空桶。退桶必须来自原油输入侧。
function everlitRigRefinery(level, rig, run) {
  everlitRigPlace(level, rig.x, rig.y, rig.z, everlitSelftestStr(run.get('block')))
  var be = level.getBlockEntity(everlitRigPos(rig.x, rig.y, rig.z))
  rig.be = be
  rig.noDrops = true
  rig.feed = function () {
    var energy = everlitRigCap(be, everlitRigCaps().ENERGY)
    energy.receiveEnergy(10000, false)
  }
  rig.feed()
  var items = everlitRigInputs(run)
  be.setItem(1, everlitRigStack(items[0].id, items[0].count))
  be.setItem(3, everlitRigStack(items[1].id, items[1].count))
  rig.readOutput = function () {
    var out = []
    for (var slot = 2; slot <= 4; slot += 2) {
      var item = be.getItem(slot)
      if (!item.isEmpty()) out.push({ id: String(item.id), count: item.getCount() })
    }
    return out
  }
}

// 一阶专家厨锅与合金炉：先用普通投料等 220 刻，补齐时堵住出口，再等 220 刻后清堵。
// 堵料不使用本批产物，避免把预置的物品计为出货。
function everlitRigHoldOutput(rig, handler, slots, supply, check) {
  var block = 'minecraft:cobblestone'
  for (var i = 0; i < slots.length; i++) {
    if (!handler.getStackInSlot(slots[i]).isEmpty()) throw Error('缺料时已出货')
    handler.setStackInSlot(slots[i], Item.of(block, 64))
  }
  supply()
  rig.unblock = function () {
    check()
    for (var i = 0; i < slots.length; i++) {
      var stack = handler.extractItem(slots[i], 64, false)
      if (String(stack.id) != block || stack.getCount() != 64 || !handler.getStackInSlot(slots[i]).isEmpty()) {
        throw Error('堵料被替换或未清空')
      }
    }
    rig.notes.push('出口堵料 220 刻未扣原料，清堵后续跑')
  }
}

// GregTech 读独立的进、出口，未处理的液体和透镜不会被当成出货。蒸汽机只有物品进出口。
function everlitRigGtStock(items, fluids) {
  var seen = []
  var registry = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
  for (var i = 0; i < items.getSlots(); i++) {
    var item = items.getStackInSlot(i)
    if (!item.isEmpty()) seen.push({ id: String(item.id), count: item.getCount() })
  }
  for (var j = 0; fluids !== null && j < fluids.getTanks(); j++) {
    var stack = fluids.getFluidInTank(j)
    if (!stack.isEmpty()) seen.push({ id: 'fluid/' + registry.FLUIDS.getKey(stack.getFluid()), count: stack.getAmount() })
  }
  return seen
}

function everlitRigGtExact(expected, actual, label) {
  var both = expected.concat(actual)
  for (var i = 0; i < both.length; i++) {
    var id = both[i].id
    if (everlitRigCountIn(actual, id) != everlitRigCountIn(expected, id)) {
      throw Error(label + '，需要 ' + everlitRigShow(expected) + '，实际 ' + everlitRigShow(actual))
    }
  }
}

function everlitRigGtBatches(rig, run, inputs) {
  var machine = rig.be.getMetaMachine()
  var logic = machine.getRecipeLogic()
  var expected = everlitSelftestStr(run.get('verify_recipe'))
  var tools = run.get('reusable')
  var retained = []
  var raw = []
  var fluids = everlitRigFluids(run)
  var i
  for (i = 0; i < tools.size(); i++) {
    var lens = everlitSelftestStr(tools.get(i))
    if (!everlitRigInsert(rig.be, Item.of(lens))) throw Error('未装入 ' + lens)
    retained.push({ id: lens, count: 1 })
  }
  for (i = 0; i < inputs.length; i++) raw.push({ id: everlitRigItem(inputs[i].id), count: inputs[i].count })
  for (i = 0; i < fluids.length; i++) raw.push({ id: 'fluid/' + fluids[i].id, count: fluids[i].amount })
  var inlet = function () { return everlitRigGtStock(machine.importItems, rig.steam ? null : machine.importFluids) }
  rig.noDrops = true
  rig.readOutput = function () { return everlitRigGtStock(machine.exportItems, rig.steam ? null : machine.exportFluids) }
  var running = ''
  var feed = rig.feed
  rig.feed = function () {
    feed()
    if (rig.feedError) throw Error(rig.feedError)
    if (logic.getProgress() > 0) {
      var recipe = logic.getLastRecipe()
      running = recipe == null ? '' : String(recipe.id)
      if (running != expected) throw Error('误选配方 ' + running + '，需要 ' + expected)
    }
  }
  rig.verifyBatch = function (contents) {
    if (running != expected) throw Error('未在加工时读到配方 ' + expected)
    everlitRigGtExact(rig.outputs, contents, '出货不符')
    everlitRigGtExact(retained, inlet(), '原料余量或留在机内的工具不符')
    rig.notes.push('第 ' + rig.batch + ' 批命中 ' + expected + (retained.length ? '，保留 ' + everlitRigShow(retained) : ''))
  }
  rig.nextCraft = function () {
    running = ''
    for (var j = 0; j < inputs.length; j++) {
      if (!everlitRigInsert(rig.be, everlitRigStack(inputs[j].id, inputs[j].count))) throw Error('续料失败 ' + inputs[j].id)
    }
    for (var k = 0; k < fluids.length; k++) {
      if (everlitRigFill(rig.be, fluids[k].id, fluids[k].amount) != fluids[k].amount) throw Error('续液失败 ' + fluids[k].id)
    }
  }
  if (rig.id == 'expert_kindling_nexus_t1' || rig.change) {
    var delta = rig.change || {id:'gtceu:coke_gem', normal:1, target:2}
    var slot = -1
    for (var n = 0; n < inputs.length; n++) if (inputs[n].id == delta.id) slot = n
    if ((!rig.change && (!rig.steam || inputs.length != 2 || slot != 1)) ||
        slot < 0 || inputs[slot].count != delta.target || machine.exportItems.getSlots() < 1) {
      throw Error('专家机台或差额不符 ' + rig.id)
    }
    rig.shortSlot = slot
    rig.shortCount = delta.normal
    var ordinary = raw.slice()
    ordinary[slot] = {id:raw[slot].id, count:delta.normal}
    rig.probe = function (elapsed) {
      if (elapsed != 220) return
      if (rig.steam) {
        if (!rig.steamOk) throw Error('缺料测试供汽不足')
      } else {
        var cap = Java.loadClass('com.gregtechceu.gtceu.api.capability.forge.GTCapability')
        var power = everlitRigCap(rig.be, cap.CAPABILITY_ENERGY_CONTAINER)
        if (!power || power.getEnergyStored() <= 0) throw Error('缺料测试没有电力')
      }
      if (running || logic.getProgress() > 0) throw Error('普通用量已启动')
      everlitRigGtExact(ordinary.concat(retained), inlet(), '普通投料已被扣')
      rig.notes.push('普通投料 220 刻未启动')
      var slots = []
      for (var j = 0; j < machine.exportItems.getSlots(); j++) slots.push(j)
      everlitRigHoldOutput(rig, machine.exportItems, slots, function () {
        if (!everlitRigInsert(rig.be, Item.of(delta.id, delta.target - delta.normal))) throw Error('补料失败 ' + delta.id)
      }, function () {
        if (running || logic.getProgress() > 0) throw Error('堵料期间已启动')
        everlitRigGtExact(raw.concat(retained), inlet(), '堵料期间扣料')
      })
      rig.probe = null
    }
    rig.resumeTick = 440
    return
  }
  // 在投第一批前塞满每个相关出口，再取走等量的堵料。只通过机器的真实接口读写。
  if (rig.outputs.length <= 1) return
  var waste = rig.outputs[1].id
  var liquid = waste.indexOf('fluid/') == 0
  var outlet = liquid ? machine.exportFluids : machine.exportItems
  var size = liquid ? outlet.getTanks() : outlet.getSlots()
  var fill = 0
  if (!size) throw Error('缺少副产物出口 ' + waste)
  for (i = 0; i < size; i++) {
    if (liquid) {
      var cap = outlet.getTankCapacity(i)
      outlet.setFluidInTank(i, Fluid.of(waste.substring(6), cap))
      fill += cap
    } else {
      outlet.setStackInSlot(i, Item.of(waste, 64))
      fill += 64
    }
  }
  var full = [{id:waste, count:fill}]
  if (fill <= 0) throw Error('副产物出口容量为零')
  everlitRigGtExact(full, rig.readOutput(), '未塞满副产物')
  rig.unblock = function () {
    var GT = Java.loadClass('com.gregtechceu.gtceu.api.capability.forge.GTCapability')
    var energy = everlitRigCap(rig.be, GT.CAPABILITY_ENERGY_CONTAINER)
    if (!energy || energy.getEnergyStored() <= 0 || running || logic.getProgress() > 0) throw Error('堵料期间供能或进度异常')
    everlitRigGtExact(full, rig.readOutput(), '堵料发生变化')
    everlitRigGtExact(raw.concat(retained), inlet(), '堵料时原料被扣')
    if (liquid) {
      var Action = Java.loadClass('net.minecraftforge.fluids.capability.IFluidHandler$FluidAction')
      var drained = outlet.drain(Fluid.of(waste.substring(6), fill), Action.EXECUTE)
      if (drained.getAmount() != fill) throw Error('废液未抽完')
    } else {
      for (var s = 0; s < size; s++) {
        if (outlet.extractItem(s, 64, false).getCount() != 64) throw Error('余粉未取完')
      }
    }
    everlitRigGtExact([], rig.readOutput(), '副产物出口未清空')
    rig.notes.push('塞满 ' + waste + ' ×' + fill + ' 220 刻，原料和流体未扣，已清空出口')
  }
}

function everlitRigGtceu(level, rig, run) {
  var x = rig.x
  var y = rig.y
  var z = rig.z
  rig.block = everlitSelftestStr(run.get('block'))
  rig.steam = String(run.get('steam')) == 'true'
  everlitRigPlace(level, x, y, z, rig.block)
  var be = level.getBlockEntity(everlitRigPos(x, y, z))
  if (be == null) {
    rig.setupError = '摆不出 ' + rig.block
    return
  }
  rig.be = be
  rig.feed = function () {
    if (rig.steam) {
      var got = everlitRigFill(rig.be, 'gtceu:steam', 1000)
      if (got <= 0 && !rig.steamNoted) {
        rig.steamNoted = true
        rig.notes.push('灌不进蒸汽（' + EVERLIT_RIG_FLUID_NOTES['gtceu:steam'] + '）')
      }
      if (got > 0 && !rig.steamOk) {
        rig.steamOk = true
        rig.notes.push('蒸汽：' + EVERLIT_RIG_FLUID_NOTES['gtceu:steam'])
      }
      return
    }
    var GTCapability = Java.loadClass('com.gregtechceu.gtceu.api.capability.forge.GTCapability')
    var energy = everlitRigCap(rig.be, GTCapability.CAPABILITY_ENERGY_CONTAINER)
    if (energy == null) {
      rig.feedError = '拿不到电量接口'
      return
    }
    var room = energy.getEnergyCanBeInserted()
    if (room > 0) {
      energy.changeEnergy(room)
    }
  }
  // 先给动力，再放材料：机器一收到材料就开始找配方
  rig.feed()
  var inputs = everlitRigInputs(run)
  var refused = []
  if (run.get('verify_recipe') != null) everlitRigGtBatches(rig, run, inputs)
  // 只把普通洁净室环境作为夹具。先让原机在室外有电有料空转，再提供环境，核对实物出货。
  if (everlitSelftestStr(run.get('cleanroom')) == 'cleanroom') {
    rig.provideCleanroom = function () {
      var machine = be.getMetaMachine()
      if (String(machine.getRecipeLogic().getStatus()) != 'IDLE' || everlitRigFound(rig, everlitRigContents(be))) {
        throw Error('未提供洁净室就启动了 ' + rig.id)
      }
      var Room = Java.loadClass('com.gregtechceu.gtceu.api.machine.multiblock.DummyCleanroom')
      var Types = Java.loadClass('com.gregtechceu.gtceu.api.machine.multiblock.CleanroomType')
      var Collections = Java.loadClass('java.util.Collections')
      machine.setCleanroom(Room.createForTypes(Collections.singleton(Types.CLEANROOM)))
      rig.notes.push('室外 60 刻未启动，随后接普通洁净室测试夹具')
    }
  }
  if (run.get('circuit') != null) {
    var Circuit = Java.loadClass('com.gregtechceu.gtceu.common.item.IntCircuitBehaviour')
    if (!everlitRigInsert(be, Circuit.stack(everlitSelftestNum(run.get('circuit'))))) throw Error('编程电路未装入')
  }
  if (rig.id.startsWith('gtceu:')) {
    rig.noDrops = true
    if (rig.outputs.some(function (o) { return o.id.startsWith('fluid/') })) {
      rig.extraContents = function () { return everlitRigTankContents(be) }
    }
  }
  for (var i = 0; i < inputs.length; i++) {
    if (rig.id.startsWith('dock_') && inputs[i].id.startsWith('everlit:dock_')) {
      if (rig.waitForPart || inputs[i].count != 1) throw Error('外港每步只接一件上游产物')
      rig.waitForPart = inputs[i].id
      continue
    }
    var count = i === rig.shortSlot ? rig.shortCount : inputs[i].count
    if (!everlitRigInsert(be, everlitRigStack(inputs[i].id, count))) {
      refused.push(inputs[i].id)
    }
  }
  var fluids = everlitRigFluids(run)
  for (var f = 0; f < fluids.length; f++) {
    var filled = everlitRigFill(be, fluids[f].id, fluids[f].amount)
    if (filled < fluids[f].amount) {
      refused.push(fluids[f].id + ' 只灌进 ' + filled + '（' + EVERLIT_RIG_FLUID_NOTES[fluids[f].id] + '）')
    } else {
      rig.notes.push(fluids[f].id + '：' + EVERLIT_RIG_FLUID_NOTES[fluids[f].id])
    }
  }
  rig.notes.push(refused.length ? '没放进去：' + refused.join('；') : '材料都放进去了')
  rig.status = function () {
    var text = ''
    try {
      var machine = rig.be.getMetaMachine()
      var logic = machine.getRecipeLogic()
      text = '机器状态 ' + logic.getStatus() + '；进度 ' + logic.getProgress() + '/' + logic.getMaxProgress()
      var GTCap = Java.loadClass('com.gregtechceu.gtceu.api.capability.forge.GTCapability')
      var en = everlitRigCap(rig.be, GTCap.CAPABILITY_ENERGY_CONTAINER)
      if (en != null) {
        text += '；电量 ' + en.getEnergyStored() + '/' + en.getEnergyCapacity()
      }
    } catch (error) {
      text = '读不到机器状态：' + error
    }
    return text
  }
}

// Create 动力方块的内部状态：有没有动力源、有没有网络、是不是过载
function everlitRigKinetic(be) {
  if (be == null) {
    return '没有方块实体'
  }
  var parts = []
  var names = ['getTheoreticalSpeed', 'isOverStressed', 'hasSource', 'hasNetwork', 'getGeneratedSpeed']
  for (var i = 0; i < names.length; i++) {
    var r = everlitRigCall(be, [names[i]], [])
    parts.push(names[i] + '=' + (r.ok ? r.value : '?'))
  }
  try {
    parts.push('source=' + be.source + ' network=' + be.network + ' capacity=' + be.capacity + ' stress=' + be.stress)
  } catch (error) {
    parts.push('字段读不到')
  }
  return parts.join(' ')
}

// Create 搅拌：工作盆、上面隔一格放搅拌器、搅拌器上面放创造马达（朝下）
function everlitRigMixing(level, rig, run) {
  var x = rig.x
  var y = rig.y
  var z = rig.z
  // 搅拌器没有传动轴（MechanicalMixerBlock.hasShaftTowards 一律 false），只能靠旁边的齿轮带。
  // 所以在搅拌器旁边放一个竖轴小齿轮，马达从上面带齿轮。搅拌器最低要中速，创造马达默认 16 转不够，设成 64 转
  everlitRigPlace(level, x + 1, y + 3, z, 'create:creative_motor[facing=down]{ScrollValue:64}')
  everlitRigPlace(level, x + 1, y + 2, z, 'create:cogwheel[axis=y]')
  everlitRigPlace(level, x, y + 2, z, 'create:mechanical_mixer')
  everlitRigPlace(level, x, y, z, 'create:basin')
  // 要加热的配方：工作盆下面放烈焰人燃烧室。燃料等级 1 是加热，2 是超级加热（烈焰蛋糕），燃烧时间给足
  if (run.heat == 'heated' || run.heat == 'superheated') {
    var fuel = run.heat == 'superheated' ? 2 : 1
    var blaze = run.heat == 'superheated' ? 'seething' : 'kindled'
    everlitRigPlace(level, x, y - 1, z, 'create:blaze_burner[blaze=' + blaze + ']{fuelLevel:' + fuel + ',burnTimeRemaining:20000}')
    rig.notes.push('燃烧室 ' + everlitRigState(level, x, y - 1, z))
  }
  rig.notes.push('马达 ' + everlitRigState(level, x + 1, y + 3, z) + '；齿轮 ' + everlitRigState(level, x + 1, y + 2, z) + '；搅拌器 ' + everlitRigState(level, x, y + 2, z))
  rig.kick = [[x + 1, y + 3, z]]
  var be = level.getBlockEntity(everlitRigPos(x, y, z))
  rig.be = be
  var inputs = everlitRigInputs(run)
  if (rig.id == 'hearth_batch_t7' || rig.expert) {
    for (var j = 0; j < inputs.length; j++) inputs[j].id = everlitRigItem(inputs[j].id)
    var drive = level.getBlockEntity(everlitRigPos(x, y + 2, z))
    var waste = rig.outputs.length > 1 ? rig.outputs[1].id : 'minecraft:gravel'
    if (rig.change) everlitRigShortBasin(rig, inputs, drive, waste)
    else everlitRigBlockBasin(rig, inputs, drive, waste)
  }
  var refused = []
  for (var i = 0; !rig.change && i < inputs.length; i++) {
    if (!everlitRigInsert(be, everlitRigStack(inputs[i].id, inputs[i].count))) {
      refused.push(inputs[i].id)
    }
  }
  if (!rig.change) rig.notes.push(refused.length ? '没放进去：' + refused.join('；') : '材料都放进了工作盆')
  rig.status = function () {
    var mixer = level.getBlockEntity(everlitRigPos(x, y + 2, z))
    var motor = level.getBlockEntity(everlitRigPos(x + 1, y + 3, z))
    var speed = '?'
    var gen = '?'
    try {
      speed = mixer.getSpeed()
      gen = motor.getGeneratedSpeed() + '，马达转速 ' + motor.getSpeed()
    } catch (error) {
      speed = speed + '；读不到：' + error
    }
    return '搅拌器转速 ' + speed + '；马达产生 ' + gen + '；搅拌器 ' + everlitRigKinetic(mixer) + '；马达 ' + everlitRigKinetic(motor)
  }
}

// Create 动力合成器：三乘三或五乘五竖着摆，朝北；除底排外箭头朝下，最下一排朝同一侧，最后一台就是出口。背后放创造马达。
function everlitRigCrafter(level, rig, run) {
  var x = rig.x
  var y = rig.y
  var z = rig.z
  var grid = run.get('grid')
  var side = Math.sqrt(grid.size())
  if (side != 3 && side != 5) throw new Error('未知的合成器阵列 ' + grid.size())
  var positions = []
  // 动力合成器也没有传动轴，只能靠齿轮：在左边中间那台旁边放一个朝南北轴的小齿轮，马达在齿轮后面
  everlitRigPlace(level, x - 1, y + 1, z + 1, 'create:creative_motor[facing=north]{ScrollValue:64}')
  everlitRigPlace(level, x - 1, y + 1, z, 'create:cogwheel[axis=z]')
  for (var row = 0; row < side; row++) {
    for (var col = 0; col < side; col++) {
      var px = x + col
      var py = y + side - 1 - row
      var pointing = row < side - 1 ? 'down' : 'right'
      var empty = everlitSelftestStr(grid.get(row * side + col)) == ''
      everlitRigPlace(level, px, py, z, 'create:mechanical_crafter[facing=north,pointing=' + pointing + ']' +
        (empty ? '{Cover:1b}' : ''))
      positions.push([px, py, z])
    }
  }
  rig.notes.push('马达 ' + everlitRigState(level, x - 1, y + 1, z + 1) + '；齿轮 ' + everlitRigState(level, x - 1, y + 1, z) + '；左上合成器 ' + everlitRigState(level, x, y + side - 1, z))
  rig.kick = [[x - 1, y + 1, z + 1]]
  rig.loadGrid = function () {
    var covered = 0
    for (var i = 0; i < grid.size(); i++) {
      var cell = everlitSelftestStr(grid.get(i))
      var be = level.getBlockEntity(everlitRigPos(positions[i][0], positions[i][1], positions[i][2]))
      if (cell == '') {
        if (be == null || !be.craftingItemOrCoverPresent()) throw Error('空位没有合成槽盖板 ' + (i + 1))
        covered++
      } else if (be == null || !everlitRigInsert(be, everlitRigStack(cell, 1))) {
        throw Error('合成器拒收 ' + (i + 1) + ' 号格 ' + cell)
      }
    }
    rig.notes.push((positions.length - covered) + ' 格已投料，盖板 ' + covered + ' 格')
  }
  rig.loadGrid()
  // 出口的掉落由 extraContents 统计。重复扫描地面会把同一批计作两批。
  rig.noDrops = true
  rig.be = null
  rig.extraContents = function () {
    // 朝北的出口也可能落在低 X 一侧。按底板 x−3 至 x+7 扫一次，避免遗漏五乘五产物。
    var all = everlitRigDropped(level, x + 2, y, z, 5)
    for (var j = 0; j < positions.length; j++) {
      var c = everlitRigContents(level.getBlockEntity(everlitRigPos(positions[j][0], positions[j][1], positions[j][2])))
      for (var k = 0; k < c.length; k++) {
        all.push(c[k])
      }
    }
    return all
  }
  rig.status = function () {
    var states = []
    for (var j = 0; j < positions.length; j++) {
      var be2 = level.getBlockEntity(everlitRigPos(positions[j][0], positions[j][1], positions[j][2]))
      try {
        states.push(String(be2.getClass().getSimpleName()) + '@' + be2.getSpeed())
      } catch (error) {
        states.push('?')
      }
    }
    return '各合成器 阶段@转速：' + states.join(' ') + '；左中那台 ' + everlitRigKinetic(level.getBlockEntity(everlitRigPos(x, y + 1, z))) + '；马达 ' + everlitRigKinetic(level.getBlockEntity(everlitRigPos(x - 1, y + 1, z + 1)))
  }
}

// Botania 魔力灌注：创造魔力池，把材料扔进池子里
function everlitRigManaPool(level, rig, run) {
  var x = rig.x
  var y = rig.y
  var z = rig.z
  everlitRigPlace(level, x, y, z, 'botania:creative_pool')
  var inputs = everlitRigInputs(run)
  rig.dropLater = []
  for (var i = 0; i < inputs.length; i++) {
    rig.dropLater.push(everlitRigStack(inputs[i].id, inputs[i].count))
  }
  rig.be = level.getBlockEntity(everlitRigPos(x, y, z))
  rig.feed = function () {
    // 魔力池第一刻还没准备好，过一会儿再扔
    if (rig.dropLater.length > 0 && rig.age >= 20) {
      for (var j = 0; j < rig.dropLater.length; j++) {
        everlitRigDrop(level, x + 0.5, y + 0.3, z + 0.5, rig.dropLater[j])
      }
      rig.dropLater = []
      rig.notes.push('第 ' + rig.age + ' 刻把材料扔进了池子')
    }
  }
}

// Botania 符文祭坛：放材料、充魔力、扔一块活石、用法杖点
function everlitRigRunicAltar(level, rig, run) {
  var x = rig.x
  var y = rig.y
  var z = rig.z
  everlitRigPlace(level, x, y, z, 'botania:runic_altar')
  var be = level.getBlockEntity(everlitRigPos(x, y, z))
  rig.be = be
  var inputs = everlitRigInputs(run)
  function addBatch() {
    var added = 0
    for (var i = 0; i < inputs.length; i++) {
      for (var c = 0; c < inputs[i].count; c++) {
        var res = everlitRigCall(be, ['addItem'], [null, everlitRigStack(inputs[i].id, 1), null])
        if (!res.ok || !res.value) throw Error('祭坛拒收 ' + inputs[i].id + '：' + (res.ok ? res.value : res.error))
        added++
      }
    }
    rig.notes.push('放进祭坛 ' + added + ' 件')
  }
  addBatch()
  rig.mana = everlitSelftestNum(run.get('mana'))
  rig.waved = 0
  rig.altarStart = 0
  rig.altarUses = 0
  rig.verifyBatch = function (contents) {
    var batch = rig.batch || 1
    if (rig.altarUses != batch || !rig.altarStone || !rig.altarStone.getItem().isEmpty() ||
        everlitRigCountIn(contents, 'botania:livingrock') != 0) {
      throw Error('祭坛第 ' + batch + ' 批未恰好消耗一块活石：' + everlitRigShow(contents))
    }
    rig.notes.push('第 ' + batch + ' 批消耗活石 1，场内无残留')
  }
  rig.feed = function () {
    if (rig.altarReady) {
      if (rig.age < rig.altarReady) return
      addBatch()
      rig.waved = 0
      rig.altarStone = null
      rig.altarStart = rig.age
      rig.altarReady = 0
    }
    everlitRigCall(be, ['receiveMana'], [rig.mana])
    var active = rig.age - rig.altarStart
    // 活石刚投在 y+1 时还在祭坛检测框外。提前一个采样间隔投放，重试挥杖绝不再投。
    if (active >= 30 && !rig.altarStone) {
      rig.altarStone = everlitRigDrop(level, x + 0.5, y + 1.0, z + 0.5, Item.of('botania:livingrock'))
      rig.altarDropTime = rig.age
    }
    if (active >= 40 && active % 40 == 0 && rig.waved < 5 && rig.age > rig.altarDropTime &&
        rig.altarUses < (rig.batch || 1)) {
      if (rig.altarStone.getItem().getCount() != 1) throw Error('挥杖前活石缺失或堆叠')
      rig.waved++
      var FakePlayerFactory = Java.loadClass('net.minecraftforge.common.util.FakePlayerFactory')
      var Direction = Java.loadClass('net.minecraft.core.Direction')
      var fake = FakePlayerFactory.getMinecraft(level)
      var res2 = everlitRigCall(be, ['onUsedByWand'], [fake, Item.of('botania:twig_wand'), Direction.UP])
      if (res2.ok && rig.altarStone.getItem().isEmpty()) rig.altarUses++
      rig.notes.push('第 ' + rig.age + ' 刻用法杖点：' + (res2.ok ? res2.value : res2.error))
    }
  }
  rig.status = function () {
    var mana = everlitRigCall(be, ['getCurrentMana'], [])
    return '祭坛魔力 ' + (mana.ok ? mana.value : mana.error) + '；' + everlitRigMethods(be, ['getCurrentMana', 'receiveMana', 'addItem', 'onUsedByWand', 'getItemHandler', 'manaToGet', 'getManaToGet'])
  }
}

// 机械花房按机器实际完成刻取数，另用四级祭坛整组灌注。只在第一次启动与主机台同时跑。
var EVERLIT_MAGIC_BATCH = null

function everlitMagicInventory(inventory) {
  var stacks = []
  for (var i = 0; i < inventory.getSlots(); i++) {
    var item = inventory.getStackInSlot(i)
    if (!item.isEmpty()) stacks.push(String(item.id) + '×' + item.getCount())
  }
  return stacks.join('、')
}

function everlitMagicMachine(level, x, y, z, name, from, inputs, output, count, supply, cost) {
  everlitRigPlace(level, x, y, z, 'botanicalmachinery:' + name)
  var be = level.getBlockEntity(everlitRigPos(x, y, z))
  var inv = be.getInventory()
  var sides = Java.loadClass('net.minecraft.core.Direction').values()
  var fe = everlitRigCaps().ENERGY
  for (var side = 0; side <= sides.length; side++) {
    if (be.getCapability(fe, side == sides.length ? null : sides[side]).isPresent()) throw Error(name + ' 存在 FE 接口')
  }
  if (be.getCurrentMana() != 0 || everlitMagicInventory(inv)) throw Error(name + ' 不是空机')
  be.receiveMana(supply)
  if (be.getCurrentMana() != supply) throw Error(name + ' 魔力未填足')
  for (var i = 0; i < inputs.length; i++) {
    var stack = Item.of(inputs[i])
    if (stack.isEmpty() || !inv.insertItem(from + i, stack, false).isEmpty()) throw Error(name + ' 不能放入 ' + inputs[i])
  }
  return function (age) {
    var content = everlitMagicInventory(inv)
    if (content.indexOf(output + '×') < 0 && age < 400) return false
    var used = supply - be.getCurrentMana()
    everlitSelftestRecord('记录：机械花房 ' + name, used == cost && content == output + '×' + count,
      age + ' 刻，注入 ' + supply + ' 魔力，消耗 ' + used + '，无 FE 接口，收 ' + content)
    return true
  }
}

// 祭坛会把 LP 移到出口。只减主槽会把尚未消耗的出口存量算进成本。
function everlitMagicLp(be) {
  var tag = be.saveWithFullMetadata().getCompound('bloodAltar')
  return be.getCurrentBlood() + tag.getInt('inputAmount') + tag.getInt('outputAmount')
}

function everlitMagicAltar(level, x, y, z) {
  var be = everlitRigBuildAltar(level, {x: x, y: y - 2, z: z, notes: []}, 3)
  be.checkTier()
  var before = everlitMagicLp(be)
  if (be.getTier() != 4 || before != 0 || !be.getItem(0).isEmpty()) throw Error('需要空的四级祭坛')
  var added = be.fillMainTank(10000)
  be.setItem(0, Item.of('everlit:kindling_blank_arcane_t5', 16))
  if (be.getItem(0).getCount() != 16) throw Error('未放入 16 个五阶胚')
  return function (age) {
    var stack = be.getItem(0)
    if (String(stack.id) == 'everlit:kindling_blank_arcane_t5' && age < 2000) {
      added += be.fillMainTank(5000)
      return false
    }
    var rest = everlitMagicLp(be)
    var used = before + added - rest
    everlitSelftestRecord('记录：四级血之祭坛一次放 16 个五阶胚',
      be.getTier() == 4 && used == 64000 && String(stack.id) == 'everlit:kindling_arcane_t5' && stack.getCount() == 16,
      age + ' 刻，补入 ' + added + ' LP，主槽与出入口共余 ' + rest + '，消耗 ' + used + '，收 ' + stack.id + '×' + stack.getCount())
    return true
  }
}

function everlitMagicSetup(server) {
  var level = server.getLevel('minecraft:overworld')
  var pos = level.getSharedSpawnPos()
  var x = pos.getX()
  var y = 280
  var z = pos.getZ() - 16
  return [
    everlitMagicMachine(level, x, y, z, 'mechanical_mana_pool', 1, ['minecraft:diamond'],
      'botania:mana_diamond', 1, 20000, 10000),
    everlitMagicMachine(level, x + 3, y, z, 'mechanical_runic_altar', 0, ['botania:livingrock', 'botania:mana_powder',
      'botania:manasteel_ingot', 'minecraft:stone', 'minecraft:coal_block', 'minecraft:brown_mushroom'],
      'botania:rune_earth', 2, 15000, 5200),
    everlitMagicMachine(level, x + 6, y, z, 'industrial_agglomeration_factory', 0,
      ['botania:manasteel_ingot', 'botania:mana_pearl', 'botania:mana_diamond'],
      'botania:terrasteel_ingot', 1, 510000, 500000),
    everlitMagicAltar(level, x - 11, y, z)
  ]
}

ServerEvents.tick(function (event) {
  var test = EVERLIT_MAGIC_BATCH
  if (!test) return
  var server = event.server
  var tick = server.getTickCount()
  if (tick < 40) return
  try {
    if (test.start == null) {
      test.start = tick
      test.probes = everlitMagicSetup(server)
      return
    }
    var pending = []
    for (var i = 0; i < test.probes.length; i++) {
      if (!test.probes[i](tick - test.start)) pending.push(test.probes[i])
    }
    test.probes = pending
    if (pending.length) return
  } catch (error) {
    everlitSelftestRecord('魔力台架没有抛异常', false, error)
  }
  EVERLIT_MAGIC_BATCH = null
  everlitSelftestPartDone(server)
})

// Blood Magic 血之祭坛：按祭坛等级的结构表摆符文和柱子，灌生命源质，放材料
function everlitRigBuildAltar(level, rig, level2) {
  var x = rig.x
  var y = rig.y + 2
  var z = rig.z
  rig.y = y
  everlitRigPlace(level, x, y, z, 'bloodmagic:altar')
  var AltarTier = Java.loadClass('wayoftime.bloodmagic.altar.AltarTier')
  var tiers = AltarTier.values()
  var blocks = { GLOWSTONE: 'minecraft:glowstone', BLOODSTONE: 'bloodmagic:largebloodstonebrick', BEACON: 'minecraft:beacon', BLOODRUNE: 'bloodmagic:blankrune', NOTAIR: 'minecraft:stone_bricks' }
  var placed = 0
  for (var t = 1; t <= level2 && t < tiers.length; t++) {
    var comps = tiers[t].getAltarComponents()
    for (var i = 0; i < comps.size(); i++) {
      var comp = comps.get(i)
      var off = comp.getOffset()
      var type = String(comp.getComponent())
      var id = blocks[type]
      if (id == null) {
        rig.notes.push('不认识的祭坛部件 ' + type)
        continue
      }
      everlitRigPlace(level, x + off.getX(), y + off.getY(), z + off.getZ(), id)
      placed++
    }
  }
  rig.notes.push('摆了 ' + placed + ' 个祭坛部件（到第 ' + (level2 + 1) + ' 级）')
  return level.getBlockEntity(everlitRigPos(x, y, z))
}

function everlitRigBloodAltar(level, rig, run) {
  var be = everlitRigBuildAltar(level, rig, parseInt(everlitSelftestNum(run.get('level'))))
  rig.be = be
  rig.lp = everlitSelftestNum(run.get('lp'))
  var inputs = everlitRigInputs(run)
  rig.inputStack = everlitRigStack(inputs[0].id, inputs[0].count)
  rig.feed = function () {
    var res = everlitRigCall(be, ['fillMainTank'], [5000])
    if (!res.ok) {
      everlitRigFill(be, 'bloodmagic:life_essence_fluid', 5000)
    }
    if (rig.age == 40) {
      everlitRigCall(be, ['checkTier'], [])
      var set = everlitRigCall(be, ['setItem'], [0, rig.inputStack])
      rig.notes.push('第 40 刻放入材料：' + (set.ok ? '好' : set.error))
    }
  }
  rig.extraContents = function () {
    var res = everlitRigCall(be, ['getItem'], [0])
    if (res.ok && res.value != null && !res.value.isEmpty()) {
      return [{ id: String(res.value.id), count: res.value.getCount() }]
    }
    return []
  }
  rig.status = function () {
    var tier = everlitRigCall(be, ['getTier'], [])
    var blood = everlitRigCall(be, ['getCurrentBlood'], [])
    return '祭坛等级 ' + (tier.ok ? tier.value : tier.error) + '；血量 ' + (blood.ok ? blood.value : blood.error)
  }
}

// PneumaticCraft 压力室：三乘三乘三的墙，北面中间一个阀门，中间一格是空的。成型后加气，把材料放进室内。
function everlitRigPressure(level, rig, run) {
  var x = rig.x
  var y = rig.y
  var z = rig.z
  for (var dx = 0; dx < 3; dx++) {
    for (var dy = 0; dy < 3; dy++) {
      for (var dz = 0; dz < 3; dz++) {
        if (dx == 1 && dy == 1 && dz == 1) {
          everlitRigPlace(level, x + dx, y + dy, z + dz, 'minecraft:air')
        } else {
          everlitRigPlace(level, x + dx, y + dy, z + dz, 'pneumaticcraft:pressure_chamber_wall')
        }
      }
    }
  }
  everlitRigPlace(level, x + 1, y + 1, z, 'pneumaticcraft:pressure_chamber_valve[facing=north]')
  var pos = everlitRigPos(x + 1, y + 1, z)
  rig.notes.push('阀门方块状态 ' + level.getBlockState(pos))
  try {
    var Valve = Java.loadClass('me.desht.pneumaticcraft.common.block.entity.PressureChamberValveBlockEntity')
    rig.notes.push('成型检查：' + Valve.checkIfProperlyFormed(level, pos))
  } catch (error) {
    rig.notes.push('成型检查出错：' + error)
  }
  var be = level.getBlockEntity(pos)
  rig.be = be
  rig.pressure = everlitSelftestNum(run.get('pressure'))
  var inputs = everlitRigInputs(run)
  rig.items = []
  for (var i = 0; i < inputs.length; i++) {
    rig.items.push(everlitRigStack(inputs[i].id, inputs[i].count))
  }
  rig.feed = function () {
    var p = everlitRigCall(be, ['getPressure'], [])
    if (p.ok && p.value < rig.pressure + 0.3) {
      everlitRigCall(be, ['addAir'], [2000])
    }
    if (rig.age == 190) {
      try {
        var Valve2 = Java.loadClass('me.desht.pneumaticcraft.common.block.entity.PressureChamberValveBlockEntity')
        rig.notes.push('第 190 刻再做成型检查：' + Valve2.checkIfProperlyFormed(level, pos) + '；阀门状态 ' + level.getBlockState(pos) + '；' + everlitRigChamber(be))
      } catch (error) {
        rig.notes.push('第 190 刻成型检查出错：' + error)
      }
    }
    // 保留首轮成型检查后十刻的投料时序。
    if (rig.age == 200) {
      // 先试阀门自己的室内物品栏；不行就把物品放在室内，看它会不会收进去
      var inv = everlitRigCall(be, ['getItemsInChamber', 'getChamberItems'], [])
      var inserted = false
      if (inv.ok && inv.value != null) {
        inserted = true
        for (var j = 0; j < rig.items.length; j++) {
          var rest = rig.items[j].copy()
          for (var k = 0; k < inv.value.getSlots() && !rest.isEmpty(); k++) {
            rest = inv.value.insertItem(k, rest, false)
          }
          if (!rest.isEmpty()) {
            inserted = false
          }
        }
        rig.notes.push('用 ' + inv.via + ' 放进室内：' + inserted)
      } else {
        rig.notes.push('没有室内物品栏的方法（' + inv.error + '）；改为把物品放在室内')
        for (var m = 0; m < rig.items.length; m++) {
          everlitRigDrop(level, x + 1.5, y + 1.2, z + 1.5, rig.items[m].copy())
        }
      }
      rig.chamberInv = inv.ok ? inv.value : null
    }
    // 压力室只在“成型”那一刻把室内的掉落物收进去（PressureChamberValveBlockEntity.checkIfProperlyFormed 末尾）。
    // 上一轮物品放进去以后一直躺在地上。所以放完再强制重新成型一次
    if (rig.age == 210) {
      try {
        var Valve3 = Java.loadClass('me.desht.pneumaticcraft.common.block.entity.PressureChamberValveBlockEntity')
        rig.notes.push('第 210 刻重新成型：' + Valve3.checkIfProperlyFormed(level, pos, true) + '；室内 ' + everlitRigShow(everlitRigChamberItems(be, 'itemsInChamber')))
      } catch (error) {
        rig.notes.push('第 210 刻重新成型出错：' + error)
      }
    }
  }
  rig.extraContents = function () {
    var all = everlitRigDropped(level, x + 1, y + 1, z + 1, 0)
    var crafted = everlitRigChamberItems(be, 'craftedItems')
    for (var c = 0; c < crafted.length; c++) {
      all.push(crafted[c])
    }
    if (rig.chamberInv != null) {
      for (var n = 0; n < rig.chamberInv.getSlots(); n++) {
        var st = rig.chamberInv.getStackInSlot(n)
        if (!st.isEmpty()) {
          all.push({ id: String(st.id), count: st.getCount() })
        }
      }
    }
    return all
  }
  if (rig.batchFinish) everlitRigPressureBatches(level, rig, pos, inputs)
  rig.status = function () {
    var p = everlitRigCall(be, ['getPressure'], [])
    return '气压 ' + (p.ok ? p.value : p.error) + '；' + everlitRigChamber(be) + '；阀门状态 ' + level.getBlockState(pos)
  }
}

// 压力室里的物品（字段是私有的，从方块实体存档里读）：itemsInChamber 是放进去的，craftedItems 是做出来的
function everlitRigChamberItems(be, key) {
  var out = []
  try {
    var tag = be.saveWithoutMetadata()
    var list = tag.getCompound(key).getList('Items', 10)
    for (var i = 0; i < list.size(); i++) {
      var t = list.getCompound(i)
      out.push({ id: String(t.getString('id')), count: t.getInt('Count') })
    }
  } catch (error) {
    out.push({ id: '读不到 ' + key + '：' + error, count: 0 })
  }
  return out
}

// 压力室阀门的多方块信息（这些是公开字段）
function everlitRigChamber(be) {
  var parts = []
  var names = ['multiBlockSize', 'multiBlockX', 'multiBlockY', 'multiBlockZ', 'isValidRecipeInChamber', 'isSufficientPressureInChamber', 'recipePressure']
  for (var i = 0; i < names.length; i++) {
    try {
      parts.push(names[i] + '=' + be[names[i]])
    } catch (error) {
      parts.push(names[i] + '=?')
    }
  }
  try {
    var acc = be.accessoryValves
    parts.push('accessoryValves=' + (acc == null ? 'null' : acc.size()))
  } catch (error) {
    parts.push('accessoryValves=?')
  }
  var prim = everlitRigCall(be, ['getPrimaryValve'], [])
  parts.push('primary=' + (prim.ok ? prim.value : prim.error))
  return parts.join(' ')
}

// Industrial Foregoing 溶解成型机：通电，放材料，灌流体
// 专家溶解室先校验普通用量，再补足塑料、清空堵料，按批读取实际污泥和火种。
function everlitRigExpertDissolution(rig, inputs, fluids) {
  var be = rig.be
  // 无方向的总接口还包含升级栏。只堵标题为 output 的三格，避免误占进料口。
  var handlers = be.getMultiInventoryComponent().getInventoryHandlers().iterator()
  var inv = null
  while (handlers.hasNext()) {
    var part = handlers.next()
    if (String(part.getName()) == 'output') inv = part
  }
  var delta = rig.change
  if (inputs[inputs.length - 1].id != delta.id || delta.target != delta.normal + 1 ||
      fluids.length != 1 || fluids[0].id != 'industrialforegoing:latex' || fluids[0].amount != 250 ||
      !inv || inv.getSlots() != 3) throw Error('溶解室投料、罐或槽位不符 ' + (inv && inv.getSlots()))
  for (var j = 0; j < inputs.length; j++) inputs[j].id = everlitRigItem(inputs[j].id)
  var fill = function (list) {
    for (var i = 0; i < list.length; i++) {
      if (!everlitRigInsert(be, everlitRigStack(list[i].id, list[i].count))) throw Error('溶解室拒收 ' + list[i].id)
    }
    if (everlitRigFill(be, fluids[0].id, 250) != 250) throw Error('溶解室拒收胶乳')
  }
  var ordinary = inputs.slice(0, -1)
  var held = function (stock) {
    var power = everlitRigCap(be, everlitRigCaps().ENERGY)
    if (!power || power.getEnergyStored() <= 0 || be.canIncrease()) throw Error('溶解室无电或提前开工')
    everlitRigGtExact(stock, everlitRigContents(be), '溶解室投料不符')
    everlitRigGtExact([{id:'fluid/industrialforegoing:latex', count:250}], everlitRigTankContents(be), '胶乳不符')
  }
  fill(ordinary)
  rig.noDrops = true
  rig.probe = function (elapsed) {
    if (elapsed != 220) return
    held(ordinary)
    rig.notes.push('普通投料 220 刻未启动')
    everlitRigHoldOutput(rig, inv, [0, 1, 2], function () {
      if (!everlitRigInsert(be, Item.of(delta.id))) throw Error('溶解室补料失败')
    }, function () {
      held(inputs.concat([{id:'minecraft:cobblestone', count:192}]))
    })
    rig.probe = null
  }
  rig.resumeTick = 440
  rig.nextCraft = function () { fill(inputs) }
  rig.verifyBatch = function (contents) {
    everlitRigGtExact(rig.outputs, contents, '溶解室仍有余料')
    var volume = 250 * rig.batch
    everlitRigGtExact([{id:'fluid/industrialforegoing:sludge', count:volume}], everlitRigTankContents(be), '污泥不符')
    rig.notes.push('第 ' + rig.batch + ' 批后污泥 ' + volume + ' mB')
  }
}

function everlitRigDissolution(level, rig, run) {
  var x = rig.x
  var y = rig.y
  var z = rig.z
  everlitRigPlace(level, x, y, z, 'industrialforegoing:dissolution_chamber')
  var be = level.getBlockEntity(everlitRigPos(x, y, z))
  rig.be = be
  var inputs = everlitRigInputs(run)
  rig.feed = function () {
    var energy = everlitRigCap(be, everlitRigCaps().ENERGY)
    if (energy != null) {
      energy.receiveEnergy(100000, false)
    } else {
      rig.feedError = '拿不到能量接口'
    }
  }
  rig.status = function () {
    var energy = everlitRigCap(be, everlitRigCaps().ENERGY)
    return '电量 ' + (energy == null ? '?' : energy.getEnergyStored())
  }
  if (rig.change) {
    everlitRigExpertDissolution(rig, inputs, everlitRigFluids(run))
    return
  }
  var refused = []
  for (var i = 0; i < inputs.length; i++) {
    if (!everlitRigInsert(be, everlitRigStack(inputs[i].id, inputs[i].count))) {
      refused.push(inputs[i].id)
    }
  }
  var fluids = everlitRigFluids(run)
  for (var f = 0; f < fluids.length; f++) {
    var filled = everlitRigFill(be, fluids[f].id, fluids[f].amount)
    if (filled < fluids[f].amount) {
      refused.push(fluids[f].id + ' 只灌进 ' + filled + '（' + EVERLIT_RIG_FLUID_NOTES[fluids[f].id] + '）')
    } else {
      rig.notes.push(fluids[f].id + '：' + EVERLIT_RIG_FLUID_NOTES[fluids[f].id])
    }
  }
  rig.notes.push(refused.length ? '没放进去：' + refused.join('；') : '材料和流体都放进去了')
}

// 用真副产物堵满输出格。只取走堵料，不重放机器或补投第一批。
function everlitRigBlockBasin(rig, inputs, drive, waste) {
  var output = rig.be.getOutputInventory()
  var slots = output.getSlots()
  if (slots < 1) throw Error('工作盆没有输出格')
  for (var slot = 0; slot < slots; slot++) output.setStackInSlot(slot, Item.of(waste, 64))
  rig.noDrops = true
  rig.unblock = function () {
    var held = everlitRigContents(rig.be)
    if (everlitRigCountIn(held, waste) != slots * 64 || Number(drive.getSpeed()) == 0) {
      throw Error('工作盆堵塞时输出或转速异常：' + everlitRigShow(held))
    }
    // 配方逐格列料，盆内同类材料会堆叠，按实际投料物品汇总两边。
    for (var j = 0; j < inputs.length; j++) {
      var id = inputs[j].id
      if (everlitRigCountIn(held, id) != everlitRigCountIn(inputs, id)) throw Error('工作盆堵塞时原料不符：' + everlitRigShow(held))
    }
    for (var k = 0; k < slots; k++) {
      var cleared = output.extractItem(k, 64, false)
      if (cleared.getCount() != 64 || String(cleared.id) != waste) throw Error('未能清空工作盆')
    }
    rig.notes.push('工作盆 ' + slots + ' 个输出格塞满 ' + waste + ' 220 刻，原料未扣，取出堵料')
  }
}

// 新增材料在配方末尾。先用普通量空出口运行，再补齐并堵出口，不能出现扣料或提前出货。
function everlitRigShortBasin(rig, inputs, drive, waste) {
  var delta = rig.change
  var id = everlitRigItem(everlitRigBasinItem(delta.id))
  var split = inputs.length - (delta.target - delta.normal)
  if (split <= 0 || everlitRigCountIn(inputs, id) != delta.target ||
      everlitRigCountIn(inputs.slice(0, split), id) != delta.normal) throw Error('工作盆差额不符 ' + id)
  var put = function (start, end) {
    for (var j = start; j < end; j++) {
      if (!everlitRigInsert(rig.be, everlitRigStack(inputs[j].id, inputs[j].count))) throw Error('工作盆拒收 ' + inputs[j].id)
    }
  }
  // 四阶蜜脾在热盆里还会命中其他工序。缺料时限定成品。满料后首批无过滤，用这批实物制样再跑第二批。
  var filter = null
  if (rig.id == 'expert_kindling_harvest_t4') {
    filter = rig.be.getFilter()
    var product = Item.of(rig.outputs[0].id)
    if (!filter.setFilter(product) || String(filter.getFilter().id) != rig.outputs[0].id) throw Error('未设工作盆成品过滤')
    rig.verifyBatch = function () {
      if (rig.batch == 1) {
        if (!filter.getFilter().isEmpty()) throw Error('首批仍有过滤')
        var output = rig.be.getOutputInventory()
        for (var k = 0; k < output.getSlots(); k++) {
          var sample = output.getStackInSlot(k)
          if (String(sample.id) == rig.outputs[0].id && !sample.isEmpty() && filter.setFilter(sample.copy())) {
            rig.notes.push('首批无过滤，用实际成品设过滤')
            return
          }
        }
        throw Error('没有拿到首批过滤样品')
      }
      if (String(filter.getFilter().id) != rig.outputs[0].id) throw Error('续料丢失过滤')
      rig.notes.push('第二批成品过滤有效')
    }
  }
  rig.noDrops = true
  put(0, split)
  rig.probe = function (elapsed) {
    if (elapsed != 220) return
    var held = everlitRigContents(rig.be)
    if (Number(drive.getSpeed()) == 0) throw Error('缺料时没有转速')
    everlitRigGtExact(inputs.slice(0, split), held, '普通用量已被加工')
    rig.notes.push('普通投料 220 刻未启动')
    everlitRigBlockBasin(rig, inputs, drive, waste)
    put(split, inputs.length)
    if (filter) {
      var clear = rig.unblock
      rig.unblock = function () {
        if (!filter.setFilter(Item.of('minecraft:air')) || !filter.getFilter().isEmpty()) throw Error('未撤工作盆过滤')
        clear()
        rig.notes.push('缺料时限定成品，整批到齐后撤掉过滤')
      }
    }
    rig.probe = null
  }
  rig.resumeTick = 440
}

// 置物台只读真实出货。再次投料前从物品接口抽走整批，累计已经拿到的成品。
function everlitRigPressDepot(rig, inputs) {
  var be = rig.be
  var handler = everlitRigCap(be, everlitRigCaps().ITEM_HANDLER)
  if (handler == null || inputs.length != 1 || inputs[0].count != 1) throw Error('置物台或大胚输入有误')
  rig.noDrops = true
  var taken = []
  rig.readOutput = function () {
    return taken.concat(everlitRigContents(be))
  }
  function loadBlank() {
    if (!everlitRigInsert(be, everlitRigStack(inputs[0].id, 1))) throw Error('置物台拒收大胚')
  }
  rig.nextCraft = function () {
    var part = rig.perBatch[0]
    for (var slot = 0; slot < handler.getSlots(); slot++) {
      var stack = handler.extractItem(slot, 64, false)
      if (stack.isEmpty()) continue
      if (String(stack.id) != part.id || stack.getCount() != part.count) throw Error('置物台取出数量或物品错误')
      taken.push({ id: String(stack.id), count: stack.getCount() })
    }
    if (everlitRigCountIn(taken, part.id) != rig.batch * part.count) throw Error('没有取到整批火种')
    loadBlank()
  }
  loadBlank()
}

// 6.0.23 的阀门没有输出物品接口，成品在独立的九格 craftedItems 中。
// 用同一阀门的快照只换这个栏位。输入、压力、成品配方和计时都由原机器处理。
function everlitRigSetChamberBlockage(be, waste, full) {
  var tag = be.saveWithoutMetadata()
  var Handler = Java.loadClass('net.minecraftforge.items.ItemStackHandler')
  if (tag.getCompound('craftedItems').getInt('Size') != 9) throw Error('压力室输出槽位数异常')
  var output = new Handler(9)
  if (full) {
    for (var slot = 0; slot < 9; slot++) output.setStackInSlot(slot, Item.of(waste, 64))
  }
  tag.put('craftedItems', output.serializeNBT())
  be.load(tag)
}

function everlitRigCheckChamberStock(be, inputs, waste, blocked) {
  var ready = everlitRigChamberItems(be, 'craftedItems')
  if (blocked ? everlitRigCountIn(ready, waste) != 9 * 64 : ready.length != 0) {
    throw Error('压力室堵料数量不符 ' + everlitRigShow(ready))
  }
  var held = everlitRigChamberItems(be, 'itemsInChamber')
  for (var j = 0; j < inputs.length; j++) {
    var id = inputs[j].id
    if (everlitRigCountIn(held, id) != everlitRigCountIn(inputs, id)) {
      throw Error('压力室堵塞时原料不符 ' + everlitRigShow(held))
    }
  }
}

function everlitRigPressureBatches(level, rig, pos, inputs) {
  var be = rig.be
  var Valve = Java.loadClass('me.desht.pneumaticcraft.common.block.entity.PressureChamberValveBlockEntity')
  rig.noDrops = true
  rig.extraContents = null
  rig.readOutput = function () { return everlitRigChamberItems(be, 'craftedItems') }
  rig.nextCraft = function () {
    for (var m = 0; m < rig.items.length; m++) {
      everlitRigDrop(level, rig.x + 1.5, rig.y + 1.2, rig.z + 1.5, rig.items[m].copy())
    }
    if (!Valve.checkIfProperlyFormed(level, pos, true)) throw Error('压力室续料后未成型')
    rig.notes.push('同室续料 ' + everlitRigShow(everlitRigChamberItems(be, 'itemsInChamber')))
  }
  if (rig.id != 'boiler_batch_t6' && !rig.change) return
  var waste = rig.outputs[1].id
  var short = null
  var slot = -1
  for (var j = 0; j < inputs.length; j++) {
    if (rig.change && inputs[j].id == rig.change.id) slot = j
    inputs[j].id = everlitRigItem(inputs[j].id)
  }
  if (rig.change) {
    if (slot < 0 || inputs[slot].count != rig.change.target) throw Error('压力室缺少对照材料')
    short = inputs.slice()
    short[slot] = {id:inputs[slot].id, count:rig.change.normal}
    rig.items[slot] = Item.of(inputs[slot].id, rig.change.normal)
  }
  var feed = rig.feed
  var since = -1
  rig.feed = function () {
    feed()
    if (rig.age < 210) return
    var blockNow = rig.age == 210
    if (short) {
      // 压力到位后开始计时，不把充气时间算成缺料验证。
      everlitRigCheckChamberStock(be, short, waste, false)
      if (be.getPressure() < rig.pressure) {
        if (since != -1) throw Error('缺料期间压力不足')
        return
      }
      if (since == -1) since = rig.age
      if (rig.age - since < 220) return
      rig.notes.push('普通投料 220 刻未启动')
      var part = inputs[slot]
      everlitRigDrop(level, rig.x + 1.5, rig.y + 1.2, rig.z + 1.5, Item.of(part.id, part.count - rig.change.normal))
      if (!Valve.checkIfProperlyFormed(level, pos, true)) throw Error('补料后未成型')
      rig.items[slot] = Item.of(part.id, part.count)
      short = null
      blockNow = true
      since = -1
    }
    if (blockNow) {
      everlitRigCheckChamberStock(be, inputs, waste, false)
      everlitRigSetChamberBlockage(be, waste, true)
    }
    everlitRigCheckChamberStock(be, inputs, waste, true)
    var sufficient = be.isValidRecipeInChamber && be.isSufficientPressureInChamber && be.getPressure() >= rig.pressure
    if (since == -1) {
      if (sufficient) since = rig.age
      return
    }
    if (!sufficient) throw Error('压力室堵料期间配方或压力不再满足')
    if (rig.age - since < 220) return
    everlitRigSetChamberBlockage(be, waste, false)
    everlitRigCheckChamberStock(be, inputs, waste, false)
    rig.notes.push('达到 ' + rig.pressure + ' 巴后九格塞满 ' + waste + ' 220 刻，原料未扣，取出堵料')
    rig.feed = feed
  }
}

// 只喂材料和动力。输出一律由原机器生成，沿用统一的超时和掉落物检查。
function everlitRigPress(level, rig, run) {
  var x = rig.x, y = rig.y, z = rig.z
  // 冲压机是水平轴方块，不能套用齿轮的 axis 属性。读取实际轴向再接马达。
  everlitRigPlace(level, x, y + 2, z, 'create:mechanical_press')
  var pos = everlitRigPos(x, y + 2, z)
  var state = level.getBlockState(pos)
  var press = level.getBlockEntity(pos)
  if (press == null) throw Error('冲压机放置失败：' + String(state))
  var alongX = /axis=x|facing=east|facing=west/.test(String(state))
  try {
    alongX = String(state.getBlock().getRotationAxis(state)).toLowerCase() == 'x'
  } catch (err) {
    rig.notes.push('按方块状态读轴向：' + String(err))
  }
  var mx = x + (alongX ? 1 : 0), mz = z + (alongX ? 0 : 1)
  var facing = alongX ? 'west' : 'north'
  everlitRigPlace(level, mx, y + 2, mz, 'create:creative_motor[facing=' + facing + ']{ScrollValue:64}')
  everlitRigPlace(level, x, y, z, rig.kind == 'create:pressing' ? 'create:depot' : 'create:basin')
  rig.notes.push('冲压机 ' + String(state) + '；马达 ' + everlitRigState(level, mx, y + 2, mz))
  rig.kick = [[mx, y + 2, mz]]
  rig.be = level.getBlockEntity(everlitRigPos(x, y, z))
  var inputs = everlitRigInputs(run)
  rig.status = function () { return String(state) + '，转速 ' + press.getSpeed() }
  if (rig.kind == 'create:pressing') {
    everlitRigPressDepot(rig, inputs)
    return
  }
  if (rig.change) {
    for (var j = 0; j < inputs.length; j++) inputs[j].id = everlitRigItem(everlitRigBasinItem(inputs[j].id))
    everlitRigShortBasin(rig, inputs, press, rig.outputs[1].id)
    return
  }
  if (rig.id == 'builder_panel_t1' || rig.wasteTest || rig.expert) {
    everlitRigBlockBasin(rig, inputs, press, rig.wasteTest ? rig.outputs[1].id : 'minecraft:gravel')
  }
  for (var i = 0; i < inputs.length; i++) {
    var item = everlitRigBasinItem(inputs[i].id)
    inputs[i].id = item
    if (!everlitRigInsert(rig.be, everlitRigStack(item, inputs[i].count))) {
      throw Error('工作盆拒收 ' + item)
    }
  }
}

function everlitRigHeat(level, rig, run) {
  var item = everlitRigInputs(run)[0].id

  if (rig.kind == 'minecraft:campfire_cooking') {
    var ticks = everlitSelftestNum(run.get('ticks'))
    var pieces = []
    for (var slot = 0; slot < 4; slot++) pieces.push('{Slot:' + slot + 'b,id:"' + item + '",Count:1b}')
    everlitRigPlace(level, rig.x, rig.y, rig.z, 'minecraft:campfire[lit=true]{Items:[' + pieces.join(',') +
      '],CookingTimes:[I;0,0,0,0],CookingTotalTimes:[I;' + [ticks,ticks,ticks,ticks].join(',') + ']}')
    rig.outputs[0].count *= 4
    rig.notes.push('同一营火四格同时烤制')
  } else {
    var block = rig.kind == 'minecraft:smoking' ? 'minecraft:smoker' : 'minecraft:furnace'
    // 走原版容器投料流程，让熔炉自己初始化 CookTimeTotal，不能只写 Items。
    everlitRigPlace(level, rig.x, rig.y, rig.z, block)
    var replace = 'item replace block ' + rig.x + ' ' + rig.y + ' ' + rig.z + ' container.'
    var server = level.getServer()
    // 烟熏炉一块煤燃烧 800 刻，普通熔炉 1600 刻。续料时也有间隔，按整批备煤。
    var burn = rig.kind == 'minecraft:smoking' ? 800 : 1600
    var batches = rig.batches || 1
    var fuel = Math.ceil((everlitSelftestNum(run.get('ticks')) * batches + 10 * (batches - 1)) / burn)
    if (!server.runCommandSilent(replace + '0 with ' + item + ' 1') ||
        !server.runCommandSilent(replace + '1 with minecraft:coal ' + fuel)) {
      throw Error('投料失败：' + block + ' ' + item)
    }
    rig.notes.push('预放煤 ' + fuel + ' 块')
    if (/^kindling_builder_t[12]$/.test(rig.id) || rig.id == 'expert_cured_t1') {
      // 先用整组异物堵住出料槽，清空后必须由同一台炉恢复生产。
      if (!server.runCommandSilent(replace + '2 with minecraft:cobblestone 64')) throw Error('未能堵塞出料槽')
      rig.unblock = function () {
        var inputStack = rig.be.getItem(0)
        var outputStack = rig.be.getItem(2)
        var held = String(inputStack.id) == item && inputStack.getCount() == 1 &&
          String(outputStack.id) == 'minecraft:cobblestone' && outputStack.getCount() == 64 &&
          String(rig.be.getItem(1).id) == 'minecraft:coal' && rig.be.getItem(1).getCount() == fuel
        if (!held || !server.runCommandSilent(replace + '2 with minecraft:air')) throw Error('出料堵塞时状态异常')
        // 装真实漏斗，后续只认下方箱子里的产出，不将炉内、漏斗内或地面物品计入。
        everlitRigPlace(level, rig.x, rig.y - 2, rig.z, 'minecraft:chest')
        everlitRigPlace(level, rig.x, rig.y - 1, rig.z, 'minecraft:hopper[facing=down]')
        var box = level.getBlockEntity(everlitRigPos(rig.x, rig.y - 2, rig.z))
        var hopper = level.getBlockEntity(everlitRigPos(rig.x, rig.y - 1, rig.z))
        for (var i = 0; i < box.getContainerSize(); i++) box.setItem(i, Item.of('minecraft:cobblestone', 64))
        rig.feed = function () {
          if (rig.age < 520) return
          var blocked = everlitRigContents(box)
          var waiting = everlitRigContents(hopper)
          if (everlitRigCountIn(blocked, 'minecraft:cobblestone') != 27 * 64 ||
              everlitRigCountIn(waiting, rig.outputs[0].id) != 1) {
            throw Error('满箱时首件未留在漏斗：' + everlitRigShow(waiting))
          }
          box.removeItem(0, 64)
          rig.notes.push('满箱 300 刻，首件留在漏斗，腾出一格')
          rig.feed = null
        }
        rig.readOutput = function () { return everlitRigContents(box) }
        rig.noDrops = true
        rig.notes.push('出料槽堵塞 220 刻未消耗材料或燃料，已清空，产物经漏斗入箱')
      }
    }
    // 普通物品接口可能只露出上方的原料格。成品只从底部读。
    rig.readOutput = function () {
      var down = Java.loadClass('net.minecraft.core.Direction').DOWN
      var inv = rig.be.getCapability(everlitRigCaps().ITEM_HANDLER, down).orElse(null)
      if (inv == null) return everlitRigContents(rig.be)
      var out = []
      for (var i = 0; i < inv.getSlots(); i++) {
        var stack = inv.getStackInSlot(i)
        if (!stack.isEmpty()) out.push({ id: String(stack.id), count: stack.getCount() })
      }
      return out
    }
    rig.status = function () { return String(level.getBlock(rig.x, rig.y, rig.z).entityData) }
  }
  rig.be = level.getBlockEntity(everlitRigPos(rig.x, rig.y, rig.z))
}

// 厨锅按占用的格数匹配。自动插入会把两块粗布叠到一格，须分别投到第五、第六格。
function everlitRigExpertPot(rig, inputs) {
  var inv = rig.be.getInventory()
  var cloth = 'farmersdelight:canvas'
  if (inputs.length != 6 || inputs[4].id != cloth || inputs[5].id != cloth) throw Error('专家厨锅配方不符')
  var put = function (slot) {
    if (!inv.insertItem(slot, Item.of(inputs[slot].id), false).isEmpty()) throw Error('厨锅拒收第 ' + slot + ' 格')
  }
  var check = function (stacked, full) {
    for (var i = 0; i < 6; i++) {
      var stack = inv.getStackInSlot(i)
      var count = i == 5 && !full ? 0 : (stacked && i == 4 ? 2 : 1)
      if (stack.getCount() != count || (count && String(stack.id) != inputs[i].id)) throw Error('厨锅扣料异常 ' + i)
    }
  }
  for (var i = 0; i < 5; i++) put(i)
  rig.probe = function (elapsed) {
    if (elapsed == 220) {
      check(false, false)
      rig.notes.push('普通投料 220 刻未启动')
      put(4)
    } else if (elapsed == 440) {
      check(true, false)
      rig.notes.push('粗布同格 220 刻未启动')
      if (inv.extractItem(4, 1, false).getCount() != 1) throw Error('粗布无法分格')
      everlitRigHoldOutput(rig, inv, [6, 8], function () { put(5) }, function () { check(false, true) })
      rig.probe = null
    }
  }
  rig.resumeTick = 660
  rig.nextCraft = function () {
    for (var slot = 0; slot < 6; slot++) put(slot)
  }
  rig.verifyBatch = function () {
    for (var slot = 0; slot < 6; slot++) {
      if (!inv.getStackInSlot(slot).isEmpty()) throw Error('厨锅原料未耗尽 ' + slot)
    }
  }
}

// 满六格的厨锅不追加材料。堵住两个出货格，清堵后按服务器刻逐锅验实际耗时和退碗。
function everlitRigTimedPot(rig, inputs, run) {
  var inv = rig.be.getInventory()
  var ticks = everlitSelftestNum(run.get('ticks'))
  if (inputs.length != 6 || ticks != rig.change.target || ticks <= rig.change.normal) throw Error('厨锅规格不符')
  var start = 220
  var load = function () {
    for (var i = 0; i < 6; i++) {
      if (!inv.insertItem(i, everlitRigStack(inputs[i].id, 1), false).isEmpty()) throw Error('厨锅拒收第 ' + i + ' 格')
    }
  }
  everlitRigHoldOutput(rig, inv, [6, 8], load, function () {
    for (var i = 0; i < 6; i++) {
      var stack = inv.getStackInSlot(i)
      if (stack.getCount() != 1 || String(stack.id) != everlitRigItem(inputs[i].id)) throw Error('堵料时扣了第 ' + i + ' 格')
    }
  })
  rig.nextCraft = load
  rig.verifyBatch = function () {
    var elapsed = rig.age - start
    if (elapsed < ticks || elapsed > ticks + 10) throw Error('实际煮制时长不符 ' + elapsed + ' 刻')
    for (var slot = 0; slot < 6; slot++) {
      if (!inv.getStackInSlot(slot).isEmpty()) throw Error('出锅后第 ' + slot + ' 格还有余料')
    }
    rig.notes.push('第 ' + rig.batch + ' 锅用 ' + elapsed + ' 刻')
    start = rig.age
  }
}

function everlitRigKitchen(level, rig, run) {
  var cutting = rig.kind == 'farmersdelight:cutting'
  var x = rig.x, y = rig.y, z = rig.z
  if (!cutting) everlitRigPlace(level, x, y - 1, z, 'minecraft:campfire[lit=true]')
  everlitRigPlace(level, x, y, z, cutting ? 'farmersdelight:cutting_board' : 'farmersdelight:cooking_pot')
  var be = level.getBlockEntity(everlitRigPos(x, y, z))
  rig.be = be
  var inputs = everlitRigInputs(run)
  if (rig.id == 'expert_kindling_blank_harvest_t1') {
    everlitRigExpertPot(rig, inputs)
  } else if (rig.change && rig.change.id == 'cookingtime') {
    everlitRigTimedPot(rig, inputs, run)
  } else {
    for (var i = 0; i < inputs.length; i++) {
      if (!everlitRigInsert(be, everlitRigStack(inputs[i].id, inputs[i].count))) {
        throw Error('厨具拒收 ' + inputs[i].id)
      }
    }
  }
  if (cutting) {
    if (!be.processStoredItemUsingTool(Item.of('farmersdelight:flint_knife'), null)) {
      throw Error('砧板未匹配燧石刀和火种胚')
    }
  } else {
    // 当前版本的普通物品接口也能看见成品，叠加读取会把同一份胚统计两次。
    rig.readOutput = function () {
      var out = be.getInventory().getStackInSlot(8)
      return out.isEmpty() ? [] : [{ id: String(out.id), count: out.getCount() }]
    }
  }
}

// 专用大胚只能有唯一出口。普通砖块有多种装饰做法，仍须精确选择长明的那一条。
function everlitRigStoneIndex(recipes, id) {
  if (/^kindling_builder_t[47]$/.test(id) && recipes.size() != 1) {
    throw Error('大胚未匹配唯一切石配方 ' + id)
  }
  var match = -1
  for (var i = 0; i < recipes.size(); i++) {
    if (String(recipes.get(i).getId()) != 'everlit:' + id) continue
    if (match != -1) throw Error('切石机编号重复 ' + id)
    match = i
  }
  if (match == -1) throw Error('切石机缺配方 ' + id)
  return match
}

// 打开原版切石机菜单，按配方编号选择，实际取走成品并走 onTake 扣料。
// Forge 测试玩家只负责点击与取走结果，不赋予阶段、任务或在线玩家身份。
function everlitRigStonecutter(level, rig, run) {
  var Fake = Java.loadClass('net.minecraftforge.common.util.FakePlayerFactory')
  var Menu = Java.loadClass('net.minecraft.world.inventory.StonecutterMenu')
  var Access = Java.loadClass('net.minecraft.world.inventory.ContainerLevelAccess')
  var player = Fake.getMinecraft(level)
  everlitRigPlace(level, rig.x, rig.y, rig.z, 'minecraft:stonecutter')
  var menu = new Menu(0, player.getInventory(), Access.create(level, everlitRigPos(rig.x, rig.y, rig.z)))
  var ingredient = everlitRigInputs(run)[0]
  var taken = []
  rig.noDrops = true
  rig.readOutput = function () { return taken.slice() }
  rig.nextCraft = function () {
    var input = menu.getSlot(0)
    var output = menu.getSlot(1)
    if (input.hasItem() || output.hasItem() || ingredient.count != 1) throw Error('切石机首格或成品格异常')
    input.set(everlitRigStack(ingredient.id, 1))
    var index = everlitRigStoneIndex(menu.getRecipes(), rig.id)
    if (!menu.clickMenuButton(player, index) || !output.hasItem()) throw Error('切石机无法选择配方')
    var product = output.remove(output.getItem().getCount())
    output.onTake(player, product)
    if (product.isEmpty() || input.hasItem() || output.hasItem()) throw Error('切石机取料后仍有余料')
    taken.push({ id: String(product.id), count: product.getCount() })
    rig.notes.push('切石机取出 ' + product.getCount() + ' 件，消耗 ' + ingredient.id + ' ×1')
  }
  rig.nextCraft()
}

// 动力锯和水洗在地面出货，没有输出格。围住落点，按实际掉落逐批核对。
// 只投喂原料。锯片转动、鼓风和水洗都由 Create 的方块实体执行。
function everlitRigExpertOpen(level, rig, run) {
  var x = rig.x, y = rig.y, z = rig.z
  var saw = rig.kind == 'create:cutting'
  var input = everlitRigInputs(run)[0]
  for (var d = -2; d <= 2; d++) {
    for (var h = 0; h < 3; h++) {
      for (var side = -2; side <= 2; side += 4) {
        level.getBlock(x + d, y + h, z + side).set('minecraft:glass')
        level.getBlock(x + side, y + h, z + d).set('minecraft:glass')
      }
    }
  }
  var mx = x - 3, mz = z, facing = 'east'
  var pos = everlitRigPos(saw ? x : x - 2, y, z)
  if (saw) {
    everlitRigPlace(level, x, y, z, 'create:mechanical_saw[facing=up]')
    var state = level.getBlockState(pos)
    var alongX = String(state.getBlock().getRotationAxis(state)).toLowerCase() == 'x'
    mx = alongX ? x + 1 : x
    mz = alongX ? z : z + 1
    facing = alongX ? 'west' : 'north'
  } else {
    everlitRigPlace(level, x - 2, y, z, 'create:encased_fan[facing=east]')
    // 水源留在风口，物品在水的下游，不靠投影或调用配方函数模拟清洗。
    everlitRigPlace(level, x - 1, y, z, 'minecraft:iron_bars[waterlogged=true]')
  }
  everlitRigPlace(level, mx, y, mz, 'create:creative_motor[facing=' + facing + ']{ScrollValue:64}')
  var drive = level.getBlockEntity(pos)
  rig.be = drive
  rig.kick = [[mx, y, mz]]
  rig.readOutput = function () { return [] }
  rig.status = function () {
    return String(level.getBlockState(pos)) + ' 转速 ' + drive.getSpeed() +
      (saw ? '' : ' 风向 ' + drive.getAirFlowDirection()) + ' ' + everlitRigShow(everlitRigLook(level, rig))
  }
  rig.nextCraft = function () {
    if (!drive.getSpeed()) throw Error('没有动力 ' + rig.status())
    var entity = everlitRigDrop(level, x + 0.5, y + (saw ? 1.1 : 0.2), z + 0.5, Item.of(input.id, input.count))
    if (saw) drive.insertItem(entity)
  }
  rig.feed = function () {
    if (rig.age < 40) return
    rig.nextCraft()
    rig.feed = null
  }
}

var EVERLIT_RIG_BUILDERS = {
  'create:cutting': everlitRigExpertOpen,
  'create:splashing': everlitRigExpertOpen,
  'minecraft:stonecutting': everlitRigStonecutter,
  'create:compacting': everlitRigPress,
  'create:pressing': everlitRigPress,
  'minecraft:smelting': everlitRigHeat,
  'minecraft:smoking': everlitRigHeat,
  'minecraft:campfire_cooking': everlitRigHeat,
  'farmersdelight:cooking': everlitRigKitchen,
  'farmersdelight:cutting': everlitRigKitchen,
  'gtceu': everlitRigGtceu,
  'ad_astra:refining': everlitRigRefinery,
  'create:mixing': everlitRigMixing,
  'create:mechanical_crafting': everlitRigCrafter,
  'botania:mana_infusion': everlitRigManaPool,
  'botania:runic_altar': everlitRigRunicAltar,
  'bloodmagic:altar': everlitRigBloodAltar,
  'pneumaticcraft:pressure_chamber': everlitRigPressure,
  'industrialforegoing:dissolution_chamber': everlitRigDissolution
}

// 附带看一件试玩才能回答的事（issue #31 的评论）：胶乳加工机吐的是干橡胶还是小块干橡胶
function everlitRigLatex(level, rig) {
  var x = rig.x
  var y = rig.y
  var z = rig.z
  everlitRigPlace(level, x, y, z, 'industrialforegoing:latex_processing_unit')
  var be = level.getBlockEntity(everlitRigPos(x, y, z))
  rig.be = be
  rig.observe = true
  rig.outputs = []
  rig.feed = function () {
    everlitRigFill(be, 'industrialforegoing:latex', 1000)
    everlitRigFill(be, 'minecraft:water', 1000)
    var energy = everlitRigCap(be, everlitRigCaps().ENERGY)
    if (energy != null) {
      energy.receiveEnergy(100000, false)
    }
  }
}

// 五个档位、饮品退瓶和分餐。测试玩家只在隔离服触发完成事件。
function everlitTestMeals(server) {
  var Fake = Java.loadClass('net.minecraftforge.common.util.FakePlayerFactory')
  var Finish = Java.loadClass('net.minecraftforge.event.entity.living.LivingEntityUseItemEvent$Finish')
  var p = Fake.getMinecraft(server.overworld())
  var Effects = Java.loadClass('net.minecraft.world.effect.MobEffects')
  var Instance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance')
  var Bus = Java.loadClass('net.minecraftforge.common.MinecraftForge').EVENT_BUS
  var speed = Effects.MOVEMENT_SPEED, vision = Effects.NIGHT_VISION, fire = Effects.FIRE_RESISTANCE
  var eat = function (id) {
    Bus.post(new Finish(p, Item.of(id), 0, Item.of('minecraft:bowl')))
  }
  var duration = function (effect) {
    var value = p.getEffect(effect)
    return value ? value.getDuration() : 0
  }
  var clean = function () {
    p.removeEffect(speed)
    p.removeEffect(vision)
    p.removeEffect(fire)
  }
  try {
    var grades = {
      'farmersdelight:cooked_rice': 1, 'farmersdelight:cabbage_rolls': 2,
      'farmersdelight:beef_stew': 3, 'farmersdelight:hot_cocoa': 4,
      'farmersdelight:vegetable_noodles': 5, 'farmersdelight:roast_chicken': 5
    }
    Object.keys(grades).forEach(function (id) {
      clean()
      var grade = grades[id]
      var item = Item.of(id)
      var time = [0,600,1200,2400,6000,12000][grade]
      eat(id)
      var durations = [duration(speed),duration(vision),duration(fire)]
      var expected = [time,grade >= 4 ? time : 0,grade >= 5 ? time : 0]
      var usable = item.isEdible()
      var detail = durations.join()
      if (id == 'farmersdelight:hot_cocoa') {
        var animation = String(item.getUseAnimation())
        var result = item.finishUsingItem(server.overworld(), p)
        usable = animation == 'DRINK' && String(result.id) == 'minecraft:glass_bottle'
        detail += ' ' + animation + ' ' + result.id
      }
      everlitSelftestRecord('远征口粮：' + id, usable && durations.join() == expected.join(), detail)
    })
    clean()
    eat('minecraft:bread')
    everlitSelftestRecord('远征口粮：不在档内', !duration(speed), duration(speed))
    p.addEffect(new Instance(speed, 300, 1))
    eat('farmersdelight:roast_chicken')
    eat('farmersdelight:cooked_rice')
    everlitSelftestRecord('远征口粮：不覆盖更强或更久的效果', p.getEffect(speed).getAmplifier() == 1 && duration(speed) == 300 && duration(fire) == 12000 && duration(vision) == 12000, [duration(speed),duration(fire),duration(vision)].join())
  } finally { clean() }
}

// 在一次服务器回调内驱动真实方块的 tick，排除背景耗电和相邻设备的自耗。
function everlitFluxfieldTest(server) {
  var level = server.getLevel('minecraft:overworld')
  var spawn = level.getSharedSpawnPos()
  var x = spawn.getX(), y = 240, z = spawn.getZ()
  var pos = everlitRigPos(x, y, z)
  var stone = 'botania:livingrock'
  var red = 'minecraft:redstone_block'
  var pattern = [stone, red, stone, red, 'botania:manasteel_ingot', red, stone, red, stone]
  var craft = function (label, hull, circuit, negative) {
    pattern[0] = hull
    pattern[1] = circuit
    everlitSelftestCraftOne(server, level, [label, pattern, 'botania:mana_fluxfield', 1, [], negative])
  }
  var hv = 'gtceu:hv_machine_hull'
  var chip = 'gtceu:advanced_integrated_circuit'
  craft('魔力转换器原配方', stone, red, true)
  craft('魔力转换器缺外壳', stone, chip, true)
  craft('魔力转换器缺电路', hv, red, true)
  craft('魔力转换器低压外壳', 'gtceu:mv_machine_hull', chip, true)
  craft('魔力转换器低压电路', hv, 'gtceu:good_integrated_circuit', true)
  craft('魔力转换器 HV 归位', hv, chip, false)
  var Flux = Java.loadClass('vazkii.botania.common.block.block_entity.mana.PowerGeneratorBlockEntity')
  var cap = everlitRigCaps().ENERGY
  var tick = function (be) { Flux.serverTick(level, pos, level.getBlockState(pos), be) }
  if (String(level.getBlock(x, y, z).id) != 'minecraft:air' ||
      String(level.getBlock(x + 1, y, z).id) != 'minecraft:air') throw Error('转换器台位已被占用')
  try {
    everlitRigPlace(level, x, y, z, 'botania:mana_fluxfield')
    var be = level.getBlockEntity(pos)
    be.receiveMana(100)
    tick(be)
    everlitSelftestRecord('魔力转换：无负载不扣电', be.getCurrentMana() == 100 && be.getEnergy() == 1000, be.getEnergy())
    var reverse = false
    var sides = everlitRigSides()
    for (var i = 0; i < sides.length; i++) {
      var energy = be.getCapability(cap, sides[i]).orElse(null)
      if (energy && energy.receiveEnergy(100, true) > 0) reverse = true
    }
    everlitSelftestRecord('魔力转换：没有反向 FE 输入', !reverse, reverse)
    everlitRigPlace(level, x + 1, y, z, 'mekanism:ultimate_energy_cube')
    var cube = level.getBlockEntity(everlitRigPos(x + 1, y, z))
    var load = everlitRigCap(cube, cap)
    var initial = load.getEnergyStored()
    tick(be)
    var received = load.getEnergyStored() - initial
    everlitSelftestRecord('魔力转换：100 魔力存入相邻能量立方', received == 1000 && be.getEnergy() == 0, received + ' FE，余 ' + be.getEnergy())
    be.receiveMana(1281)
    everlitSelftestRecord('魔力转换：缓存超过上限时截断', be.isFull() && be.getEnergy() == 12800, be.getEnergy())
    var good = true
    var samples = []
    for (var t = 0; t < 9; t++) {
      var before = load.getEnergyStored()
      tick(be)
      var gain = load.getEnergyStored() - before
      samples.push(gain)
      if (gain != (t < 8 ? 1600 : 0)) good = false
    }
    everlitSelftestRecord('魔力转换：每刻总输出上限和空载', good && be.getEnergy() == 0, samples.join(','))
  } finally {
    everlitRigPlace(level, x, y, z, 'minecraft:air')
    everlitRigPlace(level, x + 1, y, z, 'minecraft:air')
  }
}

function everlitRigHigher(raw) {
  var list = raw.get('higher')
  var rigs = {}, count = 0, crafts = 0, seen = {}
  if (!list || !list.size()) throw Error('无高阶专家清单')
  for (var i = 0; i < list.size(); i++) {
    var row = list.get(i)
    var id = String(row.get('expert')).split('/').pop()
    if (seen[id] || !/^expert_[a-z_]+_t[2-7](_straw|_bread)?$/.test(id)) throw Error('高阶专家编号不符 ' + id)
    seen[id] = true
    var cases = everlitSelftestNum(row.get('crafts'))
    if (cases) crafts += cases
    else {
      rigs[id] = true
      count++
    }
  }
  return {rigs:rigs, count:count, crafts:crafts, pairs:list.size()}
}

function everlitSelftestMachineRunsStart(server, expertOnly) {
  var level = server.getLevel('minecraft:overworld')
  var spawn = level.getSharedSpawnPos()
  var file = expertOnly ? 'expert_expected.json' : 'machines_expected.json'
  var raw = JsonIO.read(EVERLIT_SELFTEST_OUT + file)
  if (raw == null) {
    everlitSelftestRecord('机器实跑：读到了清单', false, '没有 ' + file)
    return
  }
  var runs = raw.get('runs')
  var higher = expertOnly ? everlitRigHigher(raw) : null
  if (expertOnly) {
    if (runs.size() != 9 + higher.count) throw Error('专家机台数量不符 ' + runs.size())
    for (var index = 0; index < runs.size(); index++) {
      var rid = String(runs.get(index).get('id'))
      if (!higher.rigs[rid] && !/^expert_(ring|cut|gear|blank|paste|cured|kindling|kindling_nexus|kindling_blank_harvest)_t1$/.test(rid)) {
        throw Error('专家机台混入其他工序')
      }
    }
  }
  everlitSelftestRecord('机器实跑：读到了清单', runs.size() > 0, runs.size() + ' 条')
  var baseX = spawn.getX() - 60
  var baseY = expertOnly ? 240 : 200
  var baseZ = spawn.getZ() + 48
  var total = runs.size() + (expertOnly ? 0 : 1)
  var lastZ = baseZ + Math.floor((total - 1) / 10) * 12 + 8
  // 没有玩家在线时，世界空了 300 刻以后就不再让方块实体和实体动（原版的规则），机器会停在半路。
  // 强制加载台子所在的区块，世界就一直在动。测完再取消。
  server.runCommandSilent('forceload add ' + (baseX - 8) + ' ' + (baseZ - 8) + ' ' + (baseX + 10 * 12 + 8) + ' ' + (lastZ))
  EVERLIT_RIG_AREA = [baseX - 8, baseZ - 8, baseX + 10 * 12 + 8, lastZ]
  for (var i = 0; i < total; i++) {
    var rig = { x: baseX + (i % 10) * 12, y: baseY, z: baseZ + Math.floor(i / 10) * 12, age: 0, notes: [], timeline: [], done: false, be: null }
    everlitRigFloor(level, rig.x, rig.y, rig.z)
    if (i == runs.size()) {
      rig.id = '记录：胶乳加工机实际吐出的东西'
      rig.kind = 'industrialforegoing:latex_processing_unit'
      try {
        everlitRigLatex(level, rig)
      } catch (error) {
        rig.setupError = String(error)
      }
      EVERLIT_RIGS.push(rig)
      continue
    }
    var run = runs.get(i)
    rig.id = everlitSelftestStr(run.get('id'))
    rig.kind = everlitSelftestStr(run.get('kind'))
    rig.outputs = everlitRigOutputs(run)
    rig.material = rig.id.indexOf(':') !== -1
    // 原位连续生产。首批按原流程投料，其后增加目标总量，不能用首批产物冒充下一批。
    if (expertOnly && higher.rigs[rig.id]) {
      rig.change = {id:String(run.get('changed')), normal:everlitSelftestNum(run.get('normal')),
        target:everlitSelftestNum(run.get('target'))}
      if (!(rig.change.target > rig.change.normal && rig.change.normal > 0)) throw Error('机台差额无效 ' + rig.id)
    }
    rig.returnsBowls = /^(expert_)?kindling_blank_harvest_t1$/.test(rig.id)
    var bowls = rig.returnsBowls ? 4 : (rig.change && run.get('bowls') != null ? everlitSelftestNum(run.get('bowls')) : 0)
    if (bowls) {
      rig.outputs.push({ id: 'minecraft:bowl', count: bowls })
    }
    rig.wasteTest = rig.kind == 'create:compacting' &&
      (rig.id.startsWith('press_') || /^builder_panel_t[2-6]$/.test(rig.id))
    rig.secondTier = rig.id == 'minecraft:smooth_quartz' ||
      /^(kindling_(blank_)?(arcane|expedition|harvest|artisan|nexus|builder)|smoked_hunt)_t2(_rune|_straw)?$/.test(rig.id)
    rig.expert = !!expertOnly
    rig.batchFinish = rig.expert || (rig.kind == 'gtceu' && run.get('verify_recipe') != null) ||
      rig.kind == 'minecraft:stonecutting' || rig.kind == 'create:pressing' ||
      /^(builder_mortar_t4|boiler_batch_t[67]|ostrum_sleeve_t7|smoked_cheese_t7|hearth_batch_t7|kindling_harvest_t7)$/.test(rig.id)
    if (rig.batchFinish || rig.secondTier || rig.wasteTest || (/^kindling_harvest_t[567]$/.test(rig.id) && rig.kind == 'create:mixing') ||
        (rig.id.endsWith('_t1') && (rig.kind == 'create:mixing' || rig.kind == 'create:compacting' ||
        rig.kind == 'farmersdelight:cooking' || rig.kind == 'farmersdelight:cutting' ||
        rig.kind == 'botania:mana_infusion' ||
        rig.kind == 'gtceu' || rig.kind == 'minecraft:smoking' || rig.kind == 'minecraft:smelting'))) {
      var four = rig.id == 'expert_kindling_nexus_t1' || rig.id == 'expert_kindling_blank_harvest_t1'
      rig.batches = rig.expert ? (rig.id == 'expert_cured_t1' ? 8 : (four ? 4 : 2)) :
        rig.id == 'builder_panel_t1' ? 12 : (rig.id.endsWith('_t1') ? 6 : 2)
      rig.batch = 1
      rig.perBatch = everlitRigOutputs(run)
      rig.nextItems = everlitRigInputs(run)
      if (bowls) rig.perBatch.push({ id: 'minecraft:bowl', count: bowls })
    }
    // 防止砧板、厨锅和营火弹出的物品在多个批次间越过玻璃地板边缘。
    if (rig.kind == 'farmersdelight:cooking' || rig.kind == 'farmersdelight:cutting' ||
        rig.kind == 'minecraft:campfire_cooking' || rig.kind == 'botania:mana_infusion' ||
        (rig.secondTier && rig.kind == 'botania:runic_altar')) {
      for (var edge = -2; edge <= 2; edge++) {
        for (var height = 0; height <= 2; height++) {
          for (var side = -2; side <= 2; side += 4) {
            level.getBlock(rig.x + edge, rig.y + height, rig.z + side).set('minecraft:glass')
            level.getBlock(rig.x + side, rig.y + height, rig.z + edge).set('minecraft:glass')
          }
        }
      }
    }
    var builder = EVERLIT_RIG_BUILDERS[rig.kind]
    if (builder == null) {
      rig.setupError = '还没有 ' + rig.kind + ' 的台子'
    } else {
      try {
        builder(level, rig, run)
      } catch (error) {
        rig.setupError = '摆台子出错：' + error
      }
    }
    EVERLIT_RIGS.push(rig)
  }
}

function everlitRigKick(level, rig) {
  try {
    var Propagator = Java.loadClass('com.simibubi.create.content.kinetics.RotationPropagator')
    for (var i = 0; i < rig.kick.length; i++) {
      var p = rig.kick[i]
      var be = level.getBlockEntity(everlitRigPos(p[0], p[1], p[2]))
      Propagator.handleAdded(level, everlitRigPos(p[0], p[1], p[2]), be)
    }
    rig.notes.push('第 20 刻手动传了一次转速')
  } catch (error) {
    rig.notes.push('手动传转速出错：' + error)
  }
}

function everlitRigLook(level, rig) {
  var contents = rig.readOutput ? rig.readOutput() : everlitRigContents(rig.be)
  if (rig.extraContents) {
    var extra = rig.extraContents()
    for (var i = 0; i < extra.length; i++) {
      contents.push(extra[i])
    }
  }
  if (rig.noDrops) return contents
  var dropped = everlitRigDropped(level, rig.x, rig.y, rig.z, 4)
  for (var j = 0; j < dropped.length; j++) {
    contents.push(dropped[j])
  }
  return contents
}

function everlitRigFinish(rig, ok, detail) {
  rig.done = true
  rig.passed = ok
  if (rig.observe) {
    everlitSelftestRecord(rig.id, true, detail)
    return
  }
  var outs = []
  for (var i = 0; i < rig.outputs.length; i++) {
    outs.push(rig.outputs[i].id + '×' + rig.outputs[i].count)
  }
  everlitSelftestRecord('机器实跑：' + rig.id + '（' + rig.kind + (rig.block ? ' ' + rig.block : '') + '，等 ' + outs.join('、') + '）', ok, detail)
}

// 每 10 刻调一次：补动力、看产物。全部结束返回 true。
function everlitSelftestMachineRunsTick(server, elapsed) {
  var level = server.getLevel('minecraft:overworld')
  var pending = 0
  for (var i = 0; i < EVERLIT_RIGS.length; i++) {
    var rig = EVERLIT_RIGS[i]
    if (rig.done) {
      continue
    }
    rig.age = elapsed
    if (rig.setupError) {
      everlitRigFinish(rig, false, rig.setupError + '；' + rig.notes.join('；'))
      continue
    }
    try {
      if (rig.provideCleanroom && elapsed >= 60) {
        rig.provideCleanroom()
        rig.provideCleanroom = null
      }
      if (rig.waitForPart) everlitRigDockTransfer(rig, elapsed)
      if (rig.feed) {
        rig.feed()
      }
      // Create：第 20 刻手动让马达把转速传出去一次（方块是用指令放的，没有走玩家放置的那一套）
      if (rig.kick && elapsed == 20) {
        everlitRigKick(level, rig)
      }
      // 每 200 刻记一次机器状态，没跑出来时看得出是哪一段卡住的
      if (rig.status && elapsed % 200 == 0) {
        try {
          rig.timeline.push(elapsed + ' 刻：' + String(rig.status()).substring(0, 160))
        } catch (error) {
          rig.timeline.push(elapsed + ' 刻：读状态出错 ' + error)
        }
      }
      if (rig.probe) rig.probe(elapsed)
      if (rig.unblock && elapsed >= (rig.resumeTick || 220)) {
        rig.unblock()
        rig.unblock = null
      }
      var contents = everlitRigLook(level, rig)
      if (rig.observe) {
        if (contents.length > 0 && elapsed >= 600) {
          everlitRigFinish(rig, true, '第 ' + elapsed + ' 刻：' + everlitRigShow(contents))
          continue
        }
      } else if (everlitRigFound(rig, contents)) {
        if (rig.provideCleanroom) throw Error('无洁净室提前出货')
        if (rig.material) {
          for (var m = 0; m < rig.outputs.length; m++) {
            var expected = rig.outputs[m]
            if (everlitRigCountIn(contents, expected.id) != expected.count) throw Error('材料出货数量错误 ' + expected.id)
          }
        }
        if (rig.id.startsWith('dock_') &&
            (rig.waitForPart || everlitRigCountIn(contents, rig.outputs[0].id) != 1)) {
          throw Error('外港交接或出货量异常 ' + rig.id)
        }
        if (rig.probe || rig.unblock ||
            ((/^kindling_builder_t[12]$/.test(rig.id) || (rig.expert && !rig.change && !rig.steam)) && rig.feed)) throw Error('清堵前已出货')
        if (rig.verifyBatch) rig.verifyBatch(contents)
        if (rig.batchFinish || rig.secondTier || rig.wasteTest || rig.id == 'builder_panel_t1' || rig.id == 'kindling_builder_t1') {
          for (var q = 0; q < rig.outputs.length; q++) {
            if (everlitRigCountIn(contents, rig.outputs[q].id) != rig.outputs[q].count) {
              throw Error('产物或副产物数量不符：' + everlitRigShow(contents))
            }
          }
        }
        if (rig.returnsBowls &&
            (everlitRigCountIn(contents, rig.outputs[0].id) != rig.batch * 4 ||
             everlitRigCountIn(contents, 'minecraft:bowl') != rig.batch * 4)) {
          throw Error('厨锅的胚或退碗计数有误，批次 ' + rig.batch + '：' + everlitRigShow(contents))
        }
        if (rig.batches && rig.batch < rig.batches) {
          // 祭坛每次完成后有 60 刻冷却。留一个自测采样间隔，再走 addItem 逐件续料。
          var altar = rig.kind == 'botania:runic_altar'
          if (altar) rig.altarReady = rig.age + 70
          if (rig.loadGrid) rig.loadGrid()
          if (rig.nextCraft) rig.nextCraft()
          for (var m = 0; !altar && !rig.loadGrid && !rig.nextCraft && m < rig.nextItems.length; m++) {
            var entry = rig.nextItems[m]
            var id = everlitRigBasinItem(entry.id)
            if (rig.kind == 'botania:mana_infusion') {
              everlitRigDrop(level, rig.x + 0.5, rig.y + 0.3, rig.z + 0.5, everlitRigStack(id, entry.count))
            } else if (!everlitRigInsert(rig.be, everlitRigStack(id, entry.count))) {
              throw Error('续料失败 ' + id)
            }
          }
          if (rig.kind == 'farmersdelight:cutting' && !rig.be.processStoredItemUsingTool(Item.of('farmersdelight:flint_knife'), null)) {
            throw Error('砧板续料后没有出货')
          }
          rig.batch++
          for (var j = 0; j < rig.outputs.length; j++) rig.outputs[j].count = rig.batch * rig.perBatch[j].count
          pending++
          continue
        }
        if (rig.batches) rig.notes.push('同机连续 ' + rig.batch + ' 批，含全部副产物')
        everlitRigFinish(rig, true, '第 ' + elapsed + ' 刻出来了：' + everlitRigShow(contents) + '；' + rig.notes.join('；'))
        continue
      }
      if (elapsed >= (rig.batches ? 3200 : EVERLIT_RIG_LIMIT)) {
        var status = ''
        try {
          status = rig.status ? rig.status() : ''
        } catch (error) {
          status = '读状态出错：' + error
        }
        everlitRigFinish(rig, false, '等了 ' + elapsed + ' 刻没出来。现在有：' + everlitRigShow(contents) + '；' + rig.notes.join('；') + (rig.feedError ? '；' + rig.feedError : '') + '；' + status + '；过程：' + rig.timeline.join(' / '))
        continue
      }
    } catch (error) {
      everlitRigFinish(rig, false, '出错：' + error + '；' + rig.notes.join('；'))
      continue
    }
    pending++
  }
  if (pending == 0 && EVERLIT_RIG_AREA != null) {
    server.runCommandSilent('forceload remove ' + EVERLIT_RIG_AREA.join(' '))
    EVERLIT_RIG_AREA = null
  }
  return pending == 0
}


// ---------- 七、修理材料为空的工具（issue #29） ----------

// EMI 给每种有耐久的工具和盔甲生成“用材料修理”的条目；修理材料是空的时它报错跳过。这里把这些工具列出来。
function everlitSelftestRepairScan(server) {
  var ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
  var TieredItem = Java.loadClass('net.minecraft.world.item.TieredItem')
  var ArmorItem = Java.loadClass('net.minecraft.world.item.ArmorItem')
  var items = ForgeRegistries.ITEMS.getValues().toArray()
  var empty = []
  var byNs = {}
  var byTag = {}
  for (var i = 0; i < items.length; i++) {
    var item = items[i]
    var ing = null
    var kind = ''
    try {
      if (item instanceof TieredItem) {
        ing = item.getTier().getRepairIngredient()
        kind = '工具等级 ' + item.getTier()
      } else if (item instanceof ArmorItem) {
        ing = item.getMaterial().getRepairIngredient()
        kind = '盔甲材料 ' + item.getMaterial().getName()
      }
    } catch (error) {
      ing = null
    }
    // 原料本身不是空的（写了标签），但标签里一个物品都没有：EMI 取第一个物品时就出错。原料写成空的，EMI 会自己跳过
    // 上一轮只数“一个物品都没有”的，结果 0 种，但 EMI 还是报了 47 次。Forge 会给空标签塞一个“空标签”屏障方块占位，
    // 所以这轮把屏障方块和空气去掉再数
    var realIds = 0
    if (ing != null && !ing.isEmpty()) {
      var idList = ing.getItemIds().toArray()
      for (var r = 0; r < idList.length; r++) {
        var rid = String(idList[r])
        if (rid != 'minecraft:barrier' && rid != 'minecraft:air') {
          realIds++
        }
      }
    }
    if (ing != null && !ing.isEmpty() && realIds == 0) {
      var id = String(ForgeRegistries.ITEMS.getKey(item))
      var ns = id.split(':')[0]
      byNs[ns] = (byNs[ns] || 0) + 1
      empty.push(id + '（' + kind + '；材料 ' + String(ing.toJson()).substring(0, 80) + '）')
      var key = String(ing.toJson())
      if (byTag[key] == null) {
        byTag[key] = { n: 0, first: id }
      }
      byTag[key].n++
    }
  }
  // 按修理材料归并，再用同一个标签现查一次：现查有东西，说明是那件工具缓存了旧的空结果；现查也没有，才是标签真的空
  var tagLines = []
  for (var tk in byTag) {
    var fresh = '?'
    try {
      var parsed = JSON.parse(tk)
      if (parsed.tag) {
        fresh = String(Ingredient.of('#' + parsed.tag).getItemIds())
      } else if (parsed.item) {
        fresh = String(Ingredient.of(parsed.item).getItemIds())
      }
    } catch (error) {
      fresh = '查不了：' + error
    }
    tagLines.push(tk + ' ×' + byTag[tk].n + '（例 ' + byTag[tk].first + '；现查 ' + fresh + '）')
  }
  everlitSelftestRecord('记录：修理材料按标签归并', true, tagLines.join('；'))
  var delightful = []
  for (var e = 0; e < empty.length; e++) {
    if (empty[e].indexOf('delightful:') == 0) {
      delightful.push(empty[e].split('（')[0].substring(11))
    }
  }
  everlitSelftestRecord('记录：修理材料标签为空的 Delightful 刀', true, delightful.length + ' 把：' + delightful.join(','))
  var summary = []
  for (var key in byNs) {
    summary.push(key + ' ' + byNs[key])
  }
  everlitSelftestRecord('记录：修理材料写了标签、但标签是空的工具和盔甲（不算屏障占位）', true, empty.length + ' 种；' + summary.join('，') + '；' + empty.join('；'))
}

// 从 FTB Chunks 已加载的世界配置取值，避免配置文件放错目录后静默沿用默认值。
function everlitSelftestClaims() {
  var cfg = Java.loadClass('dev.ftb.mods.ftbchunks.FTBChunksWorldConfig')
  var check = function (field, value, wanted) {
    var actual = String(value.get()).toLowerCase()
    everlitSelftestRecord('领地配置 ' + field, actual == String(wanted), actual)
  }
  check('认领额度', cfg.MAX_CLAIMED_CHUNKS, 200)
  check('强制加载额度', cfg.MAX_FORCE_LOADED_CHUNKS, 25)
  check('整队认领上限', cfg.HARD_TEAM_CLAIM_LIMIT, 200)
  check('整队强制加载上限', cfg.HARD_TEAM_FORCE_LIMIT, 25)
  check('多人额度取最大值', cfg.PARTY_LIMIT_MODE, 'largest')
  check('不关闭保护', cfg.DISABLE_PROTECTION, false)
  // DENY 在查询领地前就拦截所有假玩家，会禁掉荒野中的自动设备。
  check('仅在领地内检查假玩家', cfg.FAKE_PLAYERS, 'check')
  everlitSelftestRecord('默认不按名称放行假玩家', cfg.DEF_ALLOW_NAMED_FAKE_PLAYERS.get().isEmpty(), '')
  check('默认不开假玩家', cfg.DEF_ALLOW_FAKE_PLAYERS, false)
  check('不按同名身份放行', cfg.DEF_ALLOW_FAKE_PLAYER_IDS, false)
  check('实体交互', cfg.DEF_ENTITY_INTERACT, 'private')
  check('方块交互', cfg.DEF_BLOCK_INTERACT, 'private')
  check('方块编辑', cfg.DEF_BLOCK_EDIT, 'private')
  check('编辑并交互', cfg.DEF_BLOCK_EDIT_INTERACT, 'private')
  check('非生物实体攻击', cfg.DEF_NONLIVING_ENTITY_ATTACK, 'private')
  check('默认不允许爆炸破坏', cfg.DEF_ALLOW_EXPLOSIONS, false)
  check('未知来源爆炸也保护', cfg.PROTECT_UNKNOWN_EXPLOSIONS, true)
  check('不显示双小地图', cfg.FORCE_DISABLE_MINIMAP, true)
}

// 只在第二次启动、查完重启状态后跑。建塔和开关切换都在两个窗口之间完成。
function everlitSelftestTicks(server, finish) {
  var config = JsonIO.read(EVERLIT_SELFTEST_OUT + 'tick_cost_config.json')
  var count = parseInt(config.get('samples'))
  var warmup = parseInt(config.get('warmup'))
  var level = server.getLevel('minecraft:overworld')
  var spawn = level.getSharedSpawnPos()
  var x = spawn.getX()
  var z = spawn.getZ()
  var api = global.everlitBeacon
  var mode = global.everlitDanger
  var Factory = Java.loadClass('net.minecraftforge.event.ForgeEventFactory')
  var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType')
  var rows = { idle: [], towers: [], danger: [] }
  var phase = 'idle'
  var index = -warmup
  var start = null
  var spawned = []
  function requireState(ok, detail) {
    if (!ok) throw new Error(detail)
  }
  function towers() {
    for (var dx = -8; dx <= 8; dx += 8) {
      for (var dz = -8; dz <= 8; dz += 8) {
        everlitSelftestBuild(level, x + dx, 250, z + dz)
        requireState(api.light(server, level, x + dx, 250, z + dz, 1, null).ok, '灯塔没点亮')
        var chest = 'setblock ' + (x + dx) + ' 249 ' + (z + dz) +
          ' minecraft:chest{Items:[{Slot:0b,id:"everlit:kindling_harvest_t1",Count:4b},{Slot:1b,id:"everlit:kindling_builder_t1",Count:4b}]}'
        requireState(server.runCommandSilent(chest) == 1, '灯塔下没有放好燃料箱')
      }
    }
  }
  function create(dx) {
    var mob = level.createEntity('minecraft:zombie')
    mob.setPos(x + dx + 0.5, 250, z + 0.5)
    Factory.onFinalizeSpawn(mob, level, level.getCurrentDifficultyAt(mob.blockPosition()), Spawn.NATURAL, null, null)
    return mob
  }
  function verify() {
    var lit = api.load(server)
    requireState(server.players.size() == 0, '有玩家在线')
    requireState((mode.epoch(server) > 0) == (phase == 'danger'), '危险开关不对')
    requireState(lit.length == (phase == 'idle' ? 0 : 9), '灯塔数量不对 ' + lit.length)
    var now = api.now(server)
    for (var i = 0; i < lit.length; i++) {
      requireState(lit[i].lit && lit[i].harvestUntil > now && lit[i].builderUntil > now, '灯塔没有两种有效增益')
    }
  }
  function done() {
    // global 是 Rhino 的 Java Map，下一刻读回 null 会在 ValueUnwrapper 里抛异常。
    global.everlitMeasureTick = false
    for (var i = 0; i < spawned.length; i++) spawned[i].discard()
    var after = parseInt(config.get('after'))
    server.scheduleInTicks(after, function () {
      everlitSelftestRecord('停用计时后仍能处理后续服务端刻', global.everlitMeasureTick === false, after)
      finish()
    })
  }
  mode.set(server, false)
  verify()
  global.everlitMeasureTick = function (edge, ms) {
    try {
      if (edge == 'START') {
        requireState(start == null, '上一刻没有结束')
        start = ms
        if (phase == 'danger' && index >= 0 && index % 10 == 0) {
          requireState(create(4).isSpawnCancelled(), '塔内生成未拦截')
          var mob = create(48)
          requireState(!mob.isSpawnCancelled() && level.addFreshEntity(mob), '塔外生成失败')
          spawned.push(mob)
          requireState(mob.persistentData.getLong('everlit_wild_epoch') > 0, '塔外没有增强')
        }
        return
      }
      if (start == null) return
      if (index >= 0) rows[phase].push(ms - start)
      start = null
      index++
      if (index == 0 || index == count) verify()
      if (index < count) return
      index = -warmup
      if (phase == 'idle') {
        towers()
        phase = 'towers'
      } else if (phase == 'towers') {
        level.getBlock(x + 48, 249, z).set('minecraft:stone')
        mode.set(server, true)
        phase = 'danger'
      } else {
        requireState(spawned.length * 10 == count, '生成次数不对')
        JsonIO.write(EVERLIT_SELFTEST_OUT + 'tick_cost.json', rows)
        everlitSelftestRecord('空载、九塔双油、危险开关及塔内外生成', true, spawned.length)
        done()
      }
    } catch (error) {
      everlitSelftestRecord('每刻计时 ' + phase, false, error)
      done()
    }
  }
}

// ---------- 入口 ----------

function everlitExpertReceipt(server) {
  var api = global.everlitExpert
  var mode = global.everlitDanger
  var data = JsonIO.read(EVERLIT_SELFTEST_OUT + 'expert_expected.json')
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var manager = server.getRecipeManager()
  var ids = []
  var fields = ['present', 'absent']
  fields.forEach(function (field) {
    var list = data.get(field)
    for (var i = 0; i < list.size(); i++) {
      var id = String(list.get(i))
      if (manager.byKey(new RL(id)).isPresent() != (field == 'present')) throw Error('配方切换失败 ' + id)
      ids.push(id)
    }
  })
  var higher = everlitRigHigher(data)
  everlitSelftestRecord('第 0 刻专家档只有长配方且没有标记', server.getTickCount() == 0 &&
    api.on(server) && !api.pending(server) && mode.epoch(server) > 0 && mode.scale(server) == 2 &&
    global.everlitBeacon.fuelRate(server, 'harvest') == 2 && global.everlitBeacon.fuelRate(server, 'builder') == 2 &&
    server.getPackRepository().getSelectedIds().contains(api.pack) && data.get('runs').size() == 9 + higher.count && data.get('crafts').size() == 19 + higher.crafts &&
    data.get('present').size() == 12 + higher.pairs && data.get('absent').size() == 8 + higher.pairs, ids.join(' '))
}

function everlitExpertLoop(server, elapsed) {
  server.scheduleInTicks(10, function () {
    var done = true
    everlitSelftestGroup('专家机台', function () { done = everlitSelftestMachineRunsTick(server, elapsed) })
    if (done || elapsed % 200 == 0) everlitSelftestWrite('selftest_expert.json', done)
    if (!done) everlitExpertLoop(server, elapsed + 10)
    else console.info('[everlit-ci] selftest finished: 专家档 ' + EVERLIT_SELFTEST_RESULTS.length + ' 项')
  })
}

ServerEvents.loaded(function (event) {
  var server = event.server
  if (JsonIO.read(EVERLIT_SELFTEST_OUT + 'expert_round.json') != null) {
    everlitSelftestGroup('专家档重启', function () { everlitExpertReceipt(server) })
    everlitSelftestGroup('专家档合成', function () { everlitSelftestCrafting(server, 'expert_expected.json') })
    everlitSelftestGroup('专家档机器', function () { everlitSelftestMachineRunsStart(server, true) })
    everlitSelftestWrite('selftest_expert.json', false)
    everlitExpertLoop(server, 10)
    return
  }
  var probe = null
  try {
    probe = JsonIO.read(EVERLIT_SELFTEST_OUT + 'persist_probe.json')
  } catch (error) {
    probe = null
  }

  everlitSelftestGroup('领地配置', everlitSelftestClaims)
  if (probe != null) {
    everlitSelftestGroup('专家档首次生效', function () { everlitExpertReceipt(server) })
    everlitSelftestGroup('重启后状态', function () { everlitSelftestProbeCheck(server, probe) })
    var finish = function () {
      // 先完成原有的普通倍率和开关测试，再恢复本轮第 0 刻已经验证的专家状态，交给第三次启动。
      everlitSelftestGroup('恢复专家档夹具', function () {
        server.persistentData.putInt(global.everlitExpert.key, 1)
        global.everlitDanger.set(server, true)
        everlitSelftestRecord('保留已生效的专家档，等待再次启动', global.everlitExpert.on(server) &&
          global.everlitDanger.scale(server) == 2 && global.everlitDanger.epoch(server) > 0, '')
      })
      everlitSelftestWrite('selftest_second.json', true)
      console.info('[everlit-ci] selftest finished: 第二次启动 ' + EVERLIT_SELFTEST_RESULTS.length + ' 项')
    }
    everlitSelftestWrite('selftest_second.json', false)
    everlitSelftestGroup('每刻计时准备', function () { everlitSelftestTicks(server, finish) })
    if (!global.everlitMeasureTick) finish()
    return
  }

  everlitSelftestGroup('工匠站镶嵌', function () { everlitSelftestInlay(server) })
  everlitSelftestGroup('结构放置', function () { everlitCheckStructureAnchors(server) })
  everlitSelftestGroup('列车货箱', function () { everlitSelftestRail(server) })
  everlitSelftestGroup('灯塔逻辑', function () { everlitSelftestBeacon(server) })
  everlitSelftestGroup('多塔与空箱', function () { everlitSelftestBeaconGrid(server) })
  everlitSelftestGroup('假玩家', function () { everlitSelftestPlayer(server) })
  everlitSelftestGroup('二级以上的灯塔', function () { everlitSelftestBeaconLevels(server) })
  everlitSelftestGroup('合成', function () { everlitSelftestCrafting(server) })
  everlitSelftestGroup('货场归位', function () { everlitSelftestRailRecipes(server) })
  everlitSelftestGroup('机器配方', function () { everlitSelftestMachines(server) })
  everlitSelftestGroup('周常挑战', function () { everlitSelftestWeek(server) })
  everlitSelftestGroup('挑战条件', function () { everlitSelftestTrials(server) })
  everlitSelftestGroup('首领掉落', function () { everlitSelftestLootStart(server) })
  everlitSelftestGroup('远征口粮', function () { everlitTestMeals(server) })
  everlitSelftestGroup('魔力转换', function () { everlitFluxfieldTest(server) })
  EVERLIT_MAGIC_BATCH = {}
  everlitSelftestGroup('机器实跑', function () { everlitSelftestMachineRunsStart(server) })
  everlitSelftestVigil(server)
  everlitSelftestGroup('修理材料', function () { everlitSelftestRepairScan(server) })
  everlitSelftestWrite('selftest.json', false)
  everlitSelftestMachineLoop(server, 10)
  server.scheduleInTicks(160, function () {
    everlitSelftestGroup('首领掉落', function () { everlitSelftestLootFinish(server) })
    // FTB Quests 读任务文件的时机比这个脚本的加载事件晚，所以放在延后的这一段里测
    everlitSelftestGroup('手工作品', function () { everlitSelftestBench(server) })
    everlitSelftestGroup('实地勘察', function () { everlitSelftestSurveys(server) })
    everlitSelftestGroup('现场巡检', function () { everlitSelftestInspections(server) })
    everlitSelftestGroup('任务书登录同步', everlitSelftestQuestSync)
    everlitSelftestGroup('登录名单', everlitSelftestLoginNames)
    everlitSelftestGroup('旧城', function () { everlitSelftestOldtown(server) })
    everlitSelftestGroup('任务书', function () { everlitSelftestQuests(server) })
    everlitSelftestGroup('探针', function () { everlitSelftestProbePlant(server) })
    // 搜首领的住处可能很慢。先把前面的结果存一份，万一搜索卡住，前面的结果还在。
    everlitSelftestWrite('selftest.json', false)
    everlitSelftestGroup('首领的住处', function () { everlitSelftestLocate(server) })
    everlitSelftestPartDone(server)
  })
})

// 第一次启动的首领住处、机器实跑、魔力台架和守夜四组全部结束才能写完。
var EVERLIT_SELFTEST_PARTS_LEFT = 4

function everlitSelftestPartDone(server) {
  EVERLIT_SELFTEST_PARTS_LEFT--
  if (EVERLIT_SELFTEST_PARTS_LEFT > 0) {
    everlitSelftestWrite('selftest.json', false)
    return
  }
  // 普通档三组自测都结束后才放入专服重启夹具。真实开局指令由单人客户端测试。
  everlitSelftestGroup('留存专家档', function () {
    var expert = global.everlitExpert
    var mode = global.everlitDanger
    if (expert.on(server) || mode.epoch(server) <= 0) throw Error('专服关服前的普通档状态异常')
    var epoch = mode.epoch(server)
    everlitSelftestRecord('留下专家档选择，重启前仍用普通配方和倍率', expert.arm(server) &&
      !expert.on(server) && expert.pending(server) && mode.scale(server) == 1 && mode.epoch(server) == epoch &&
      server.getWorldData().getDataConfiguration().dataPacks().getEnabled().contains(expert.pack) &&
      !server.getPackRepository().getSelectedIds().contains(expert.pack), String(server.persistentData.getInt(expert.key)))
  })
  everlitSelftestWrite('selftest.json', true)
  console.info('[everlit-ci] selftest finished: 第一次启动 ' + EVERLIT_SELFTEST_RESULTS.length + ' 项')
}

var everlitMachineMs = []
function everlitSelftestMachineLoop(server, elapsed) {
  var start = Date.now()
  server.scheduleInTicks(10, function () {
    everlitMachineMs.push((Date.now() - start) / 10)
    var finished = true
    try {
      finished = everlitSelftestMachineRunsTick(server, elapsed)
    } catch (error) {
      everlitSelftestRecord('机器实跑：没有抛异常', false, error)
      finished = true
    }
    if (finished) {
      var samples = everlitMachineMs.slice().sort(function (a, b) { return a - b })
      var mid = samples[Math.floor(samples.length / 2)]
      var slow = samples[Math.floor(samples.length * 0.95)]
      console.info('[everlit-ci] tick-sample: n=' + samples.length + ' median=' + mid + ' p95=' + slow + ' ms/tick (10 tick windows, includes waiting)')
      everlitSelftestPartDone(server)
    } else {
      everlitSelftestMachineLoop(server, elapsed + 10)
    }
  })
}
