// priority: -1000
// 上面这一行让这个脚本排在最后加载：导出配方时，别的脚本对配方的增删都已经做完了。
// 只在 CI 启动测试时由 boot_test.sh 拷进服务端，不随整合包发布。
// 服务器加载完成后导出注册表、模组列表、本包的配方编号和标签，供 registry-snapshot/ 和启动后核对使用。
// 写法说明：KubeJS 用的 Rhino 对回调里的 const 会报“redeclaration”，所以这里只用 var 和具名函数。
// 导出失败只记警告；哪些导出是必须的，由 tools/ci/verify_boot.py 判断。

// 测试输入始终读同一路径。三次启动的注册表各写一份，专家档不能覆盖普通档证据。
var EVERLIT_CI_IN = 'kubejs/exported/everlit/'
var EVERLIT_CI_OUT = JsonIO.read(EVERLIT_CI_IN + 'expert_round.json') != null ? 'kubejs/exported/everlit-expert/' :
  JsonIO.read(EVERLIT_CI_IN + 'second_round.json') != null ? 'kubejs/exported/everlit-second/' : EVERLIT_CI_IN

function everlitCiDumpRegistry(name, registry) {
  var ids = []
  registry.getKeys().forEach(function (key) {
    ids.push(String(key))
  })
  ids.sort()
  JsonIO.write(EVERLIT_CI_OUT + name + '.json', { count: ids.length, ids: ids })
  console.info('[everlit-ci] dumped ' + name + ': ' + ids.length)
}

function everlitCiDumpMods() {
  var mods = {}
  var count = 0
  Platform.getMods().forEach(function (id, info) {
    mods[String(id)] = { name: String(info.getName()), version: String(info.getVersion()) }
    count++
  })
  JsonIO.write(EVERLIT_CI_OUT + 'mods.json', mods)
  console.info('[everlit-ci] dumped mods: ' + count)
}

var everlitCiOres = {}
var everlitCiMachines = {}

// 用 Create 本身查找配方并打磨，记录全部匹配项，避免多出一条同效果配方也当作通过。
function everlitCiPolishOne(level, input) {
  var Polish = Java.loadClass('com.simibubi.create.content.equipment.sandPaper.SandPaperPolishingRecipe')
  var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3')
  var stack = Item.of(input)
  var matches = Polish.getMatchingRecipes(level, stack)
  var ids = []
  for (var i = 0; i < matches.size(); i++) ids.push(String(matches.get(i).getId()))
  var output = Polish.applyPolish(level, new Vec3(0, 0, 0), stack, Item.of('create:sand_paper'))
  return {input: String(stack.id), matches: ids, output: String(output.id), count: output.getCount()}
}

function everlitCiPolishCopper(server) {
  JsonIO.write(EVERLIT_CI_OUT + 'copper_polishing.json',
    everlitCiPolishOne(server.overworld(), 'create:waxed_copper_tiles'))
}

function everlitCiPolishBlocks(server) {
  var level = server.overworld()
  var inputs = Object.keys(JSON.parse(String(JsonIO.readString('kubejs/config/everlit_polishing.json'))))
  var rows = []
  for (var i = 0; i < inputs.length; i++) rows.push(everlitCiPolishOne(level, inputs[i]))
  // 此版 JsonIO.write 接收 JsonObject，直接传数组会丢失整份记录。
  JsonIO.write(EVERLIT_CI_OUT + 'block_polishing.json', { rows: rows })
}

function everlitCiDumpRecipes(server) {
  var own = []
  var oreIds = []
  var machineIds = []
  var byNamespace = {}
  var total = 0
  server.getRecipeManager().getRecipeIds().forEach(function (id) {
    var ns = String(id.getNamespace())
    if (everlitCiMachines[String(id)]) machineIds.push(String(id))
    if (everlitCiOres[String(id)]) oreIds.push(String(id))
    byNamespace[ns] = (byNamespace[ns] || 0) + 1
    total++
    if (ns == 'everlit') {
      own.push(String(id))
    }
  })
  JsonIO.write(EVERLIT_CI_OUT + 'machine_tiers.json', { ids: machineIds, rows: everlitCiMachines })
  JsonIO.write(EVERLIT_CI_OUT + 'ore_ids.json', { ids: oreIds })
  own.sort()
  JsonIO.write(EVERLIT_CI_OUT + 'recipes_everlit.json', { count: own.length, ids: own })
  JsonIO.write(EVERLIT_CI_OUT + 'recipe_counts.json', { total: total, by_namespace: byNamespace })
  console.info('[everlit-ci] dumped recipes: total ' + total + ', everlit ' + own.length)
}

// 要查哪些标签由 boot_test.sh 写在 tags_wanted.json 里。
// 不遍历标签注册表：Rhino 调不了 Java 流对象上的方法。
function everlitCiDumpItemTags() {
  var wanted = JsonIO.read(EVERLIT_CI_IN + 'tags_wanted.json')
  var out = {}
  var count = 0
  if (wanted == null) {
    console.warn('[everlit-ci] 没有 tags_wanted.json')
    return
  }
  var tags = wanted.get('tags')
  for (var i = 0; i < tags.size(); i++) {
    var tag = String(tags.get(i))
    var members = []
    Ingredient.of('#' + tag).getItemIds().forEach(function (id) {
      members.push(String(id))
    })
    members.sort()
    out[tag] = members
    count++
  }
  JsonIO.write(EVERLIT_CI_OUT + 'item_tags_everlit.json', out)
  console.info('[everlit-ci] dumped item tags: ' + count)
}

// 世界生成里的结构编号。任务书要告诉玩家去哪找首领，结构叫什么得以游戏里的为准。
function everlitCiDumpStructures(server) {
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries')
  var ids = []
  server.registryAccess().registryOrThrow(Registries.STRUCTURE).keySet().forEach(function (key) {
    ids.push(String(key))
  })
  ids.sort()
  JsonIO.write(EVERLIT_CI_OUT + 'structures.json', { count: ids.length, ids: ids })
  console.info('[everlit-ci] dumped structures: ' + ids.length)
}

// 维度编号。设维度门槛时要用。
function everlitCiDumpDimensions(server) {
  var ids = []
  server.getAllLevels().forEach(function (level) {
    ids.push(String(level.dimension))
  })
  ids.sort()
  JsonIO.write(EVERLIT_CI_OUT + 'dimensions.json', { count: ids.length, ids: ids })
  console.info('[everlit-ci] dumped dimensions: ' + ids.length)
}

// 生物和方块的掉落表。任务书写“谁掉什么”时拿它核对。要查哪些由 ci_inputs.py 写在 loot_wanted.json 里。
// 只是数据包里的掉落表；别的模组用代码额外加的掉落不在这里面。
// 输出里生物的键是它的编号，方块的键是 block: 加编号。
function everlitCiDumpLoot(server) {
  var wanted = JsonIO.read(EVERLIT_CI_IN + 'loot_wanted.json')
  if (wanted == null) {
    console.warn('[everlit-ci] 没有 loot_wanted.json')
    return
  }
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
  var Deserializers = Java.loadClass('net.minecraft.world.level.storage.loot.Deserializers')
  var gson = Deserializers.createLootTableSerializer().create()
  var out = {}
  var count = 0
  function everlitCiLootOne(label, registry, id, isBlock) {
    try {
      var key = new ResourceLocation(id)
      if (!registry.containsKey(key)) {
        out[label] = { error: '注册表里没有 ' + id }
        return
      }
      var thing = registry.getValue(key)
      var tableId = isBlock ? thing.getLootTable() : thing.getDefaultLootTable()
      var table = server.getLootData().getLootTable(tableId)
      out[label] = { table: String(tableId), json: String(gson.toJsonTree(table)) }
      count++
    } catch (error) {
      out[label] = { error: String(error) }
    }
  }
  var entities = wanted.get('entities')
  for (var i = 0; entities != null && i < entities.size(); i++) {
    var entityId = String(entities.get(i)).replace(/^"|"$/g, '')
    everlitCiLootOne(entityId, ForgeRegistries.ENTITY_TYPES, entityId, false)
  }
  var blocks = wanted.get('blocks')
  for (var j = 0; blocks != null && j < blocks.size(); j++) {
    var blockId = String(blocks.get(j)).replace(/^"|"$/g, '')
    everlitCiLootOne('block:' + blockId, ForgeRegistries.BLOCKS, blockId, true)
  }
  JsonIO.write(EVERLIT_CI_OUT + 'loot_tables.json', out)
  console.info('[everlit-ci] dumped loot tables: ' + count)
}

function everlitCiTry(label, action) {
  try {
    action()
  } catch (error) {
    console.warn('[everlit-ci] 导出 ' + label + ' 失败: ' + error)
  }
}


// ---------- 全量配方：供可达性校验（issue #16，DESIGN.md H-07） ----------

// 从配方 JSON 里拆出“产物”和“原料格子”。不认得具体模组的写法，只认通用的形状：
// 名字像 result/output 的键底下的都是产物；其余的叶子（带 item、tag、fluid 的对象）每个算一个原料格子。
// 一个原料格子里可以有几种可选的东西（例如原版的 ingredient 写成数组）。
// 写法：物品 i:编号，物品标签 #i:标签，流体 f:编号，流体标签 #f:标签。
var EVERLIT_CI_OUT_KEYS = { result: true, results: true, output: true, outputs: true, itemOutputs: true, fluidOutputs: true, fluid_output: true, item_output: true, outputFluid: true, outputItems: true, byproducts: true, secondary: true, secondaryOutput: true, mainOutput: true }
var EVERLIT_CI_SKIP_KEYS = { conditions: true, 'forge:conditions': true, type: true, tickInputs: true, tickOutputs: true, nbt: true, data: true }
var EVERLIT_CI_ONE_SLOT_KEYS = { ingredient: true, input: true, base: true, addition: true, template: true, catalyst: true }

function everlitCiEdgeToken(node, fluid) {
  if (typeof node.item === 'string') {
    return 'i:' + node.item
  }
  if (typeof node.fluid === 'string') {
    return 'f:' + node.fluid
  }
  if (typeof node.fluidTag === 'string') {
    return '#f:' + node.fluidTag
  }
  if (typeof node.tag === 'string') {
    // 气动工艺冷却架的 input 不带 fluid 字样，流体标签由原料类型声明。
    return (fluid || node.type === 'pneumaticcraft:fluid' ? '#f:' : '#i:') + node.tag
  }
  if (typeof node.id === 'string' && node.id.indexOf(':') > 0 && (node.Count !== undefined || node.count !== undefined)) {
    return 'i:' + node.id
  }
  return null
}

function everlitCiEdgeWalk(node, out, fluid, acc, depth, oneSlot) {
  if (node === null || node === undefined || depth > 10) {
    return
  }
  if (typeof node === 'string') {
    // 1.20 的切石机、锻造台等把产物直接写成字符串
    if (out && node.indexOf(':') > 0 && node.indexOf(' ') < 0) {
      acc.outs.push((fluid ? 'f:' : 'i:') + node)
    }
    return
  }
  if (typeof node !== 'object') {
    return
  }
  if (Array.isArray(node)) {
    if (!out && oneSlot) {
      // 同一个格子的几种可选
      var alts = []
      for (var a = 0; a < node.length; a++) {
        var t = node[a] !== null && typeof node[a] === 'object' ? everlitCiEdgeToken(node[a], fluid) : null
        if (t != null) {
          alts.push(t)
        }
      }
      if (alts.length == node.length && alts.length > 0) {
        acc.ins.push(alts)
        return
      }
    }
    for (var i = 0; i < node.length; i++) {
      everlitCiEdgeWalk(node[i], out, fluid, acc, depth + 1, false)
    }
    return
  }
  var token = everlitCiEdgeToken(node, fluid)
  if (token != null) {
    if (out) {
      acc.outs.push(token)
    } else {
      acc.ins.push([token])
    }
    return
  }
  for (var key in node) {
    if (EVERLIT_CI_SKIP_KEYS[key] === true) {
      continue
    }
    var isOut = out || EVERLIT_CI_OUT_KEYS[key] === true
    var isFluid = fluid || key.toLowerCase().indexOf('fluid') >= 0
    everlitCiEdgeWalk(node[key], isOut, isFluid, acc, depth + 1, EVERLIT_CI_ONE_SLOT_KEYS[key] === true)
  }
}

// 序列装配从 ingredient 开工。每一步第一格接着上一步做，transitionalItem 是周转中的在制品。
// 只有每一步都能核对到同一个在制品时才去掉这条内部依赖。其余字段（含额外材料）原样交给通用解析。
function everlitCiAssemblyInputs(recipe) {
  if (!recipe || recipe.type !== 'create:sequenced_assembly' || !recipe.ingredient ||
      !recipe.transitionalItem || typeof recipe.transitionalItem.item !== 'string' ||
      !Array.isArray(recipe.sequence) || !recipe.sequence.length) return recipe
  var id = recipe.transitionalItem.item
  var steps = []
  for (var i = 0; i < recipe.sequence.length; i++) {
    var step = recipe.sequence[i]
    if (!step || !Array.isArray(step.ingredients) || !step.ingredients[0] ||
        step.ingredients[0].item !== id || !Array.isArray(step.results) ||
        !step.results.some(function (result) { return result && result.item === id })) return recipe
    var next = {}
    for (var name in step) next[name] = step[name]
    next.ingredients = step.ingredients.slice(1)
    steps.push(next)
  }
  var copy = {}
  for (var field in recipe) {
    if (field !== 'transitionalItem') copy[field] = recipe[field]
  }
  copy.sequence = steps
  return copy
}

function everlitCiEdges(parsed) {
  var acc = { outs: [], ins: [] }
  everlitCiEdgeWalk(everlitCiAssemblyInputs(parsed), false, false, acc, 0, false)
  return acc
}

// 服务器加载完以后，用配方对象自己的接口再拆一遍（getIngredients / getResultItem）。
// 多数模组的配方这样拆得准（每个格子的可选项都对）；拆不出来的再用上面 JSON 的结果。
function everlitCiRecipeList(raw) {
  // Rhino can expose either a flat recipe collection or a map grouped by type.
  if (typeof raw.toArray == 'function') return raw.toArray()
  var groups = raw.values().toArray()
  var recipes = []
  for (var g = 0; g < groups.length; g++) {
    var group = groups[g]
    if (typeof group.getResultItem == 'function') {
      recipes.push(group)
      continue
    }
    var rows = group.values().toArray()
    for (var r = 0; r < rows.length; r++) recipes.push(rows[r])
  }
  return recipes
}

// 工业先锋溶解成型机不通过原版 getIngredients 返回物品。按模组 matches
// 同样的顺序读取 Ingredient.Value[]，保留重复格和每格的全部可选项。
function everlitCiDissolutionObject(recipe) {
  var slots = []
  for (var slot = 0; slot < recipe.input.length; slot++) {
    var items = recipe.input[slot].getItems().toArray()
    var choices = []
    for (var k = 0; k < items.length; k++) choices.push('i:' + String(items[k].id))
    if (!choices.length) throw Error('空的溶解成型机原料格 ' + slot)
    slots.push(choices)
  }
  var result = recipe.output
  return [['i:' + String(result.id)], slots, 'industrialforegoing:dissolution_chamber', result.getCount()]
}

function everlitCiDumpRecipeObjects(server) {
  var ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
  var access = server.registryAccess()
  var all = everlitCiRecipeList(server.getRecipeManager().getRecipes())
  var out = {}
  var ok = 0
  for (var i = 0; i < all.length; i++) {
    var recipe = all[i]
    try {
      var result = recipe.getResultItem(access)
      if (result == null || result.isEmpty()) {
        continue
      }
      var ings = recipe.getIngredients()
      var slots = []
      for (var j = 0; j < ings.size(); j++) {
        // 不用 getItems()：KubeJS 里调不到。用 KubeJS 给原料加的 getItemIds()
        var ids = ings.get(j).getItemIds().toArray()
        if (ids.length == 0) {
          continue
        }
        var alts = []
        for (var k = 0; k < ids.length && k < 64; k++) {
          alts.push('i:' + String(ids[k]))
        }
        slots.push(alts)
      }
      if (slots.length == 0) {
        continue
      }
      var rtype = ''
      try {
        rtype = String(ForgeRegistries.RECIPE_TYPES.getKey(recipe.getType()))
      } catch (error) {
        rtype = '?'
      }
      out[String(recipe.getId())] = [['i:' + String(result.id)], slots, rtype, result.getCount()]
      ok++
    } catch (error) {
      continue
    }
  }
  if (!ok) throw new Error('No readable recipe objects in ' + all.length + ' entries')
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  Object.keys(everlitCiMachines).forEach(function (id) {
    if (everlitCiMachines[id].type != 'industrialforegoing:dissolution_chamber') return
    var registered = server.getRecipeManager().byKey(new Resource(id))
    if (!registered.isPresent()) throw Error('归位配方未注册 ' + id)
    out[id] = everlitCiDissolutionObject(registered.get())
  })
  JsonIO.write(EVERLIT_CI_OUT + 'recipes_all_obj.json', out)
  console.info('[everlit-ci] recipe objects: ' + all.length + ' 条，拆得出的 ' + ok + ' 条')
}

// 全部物品标签和流体标签的成员
function everlitCiDumpAllTags() {
  var ForgeRegistries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
  var out = { items: {}, fluids: {} }
  var pairs = [['items', ForgeRegistries.ITEMS], ['fluids', ForgeRegistries.FLUIDS]]
  for (var p = 0; p < pairs.length; p++) {
    // 不用 getTagNames() 和 stream()：Rhino 调不了 Java 流对象上的方法。标签管理器和每个标签本身都能逐个遍历。
    var bucket = out[pairs[p][0]]
    var tagIter = pairs[p][1].tags().iterator()
    while (tagIter.hasNext()) {
      var tag = tagIter.next()
      var ids = []
      var memberIter = tag.iterator()
      while (memberIter.hasNext()) {
        ids.push(String(pairs[p][1].getKey(memberIter.next())))
      }
      bucket[String(tag.getKey().location())] = ids
    }
  }
  JsonIO.write(EVERLIT_CI_OUT + 'tags_all.json', out)
}

// 只导出任务引用的非作品进度。读取服务端已加载的判定，能看到数据包覆盖和实际生效的物品标签。
function everlitCiDumpInventoryGoals(server) {
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var ids = JsonIO.read(EVERLIT_CI_IN + 'quests_expected.json').get('other_advancements')
  var out = {}
  for (var i = 0; i < ids.size(); i++) {
    var id = String(ids.get(i))
    var entry = server.getAdvancements().getAdvancement(new Resource(id))
    if (!entry) continue
    var criteria = entry.getCriteria().values().iterator()
    var inventory = []
    while (criteria.hasNext()) {
      var criterion = criteria.next()
      if (String(criterion.getTrigger().getCriterion()) != 'minecraft:inventory_changed') continue
      var data = JSON.parse(String(criterion.serializeToJson()))
      inventory.push(data.conditions.items || [])
    }
    out[id] = inventory
  }
  JsonIO.write(EVERLIT_CI_OUT + 'quest_inventory_goals.json', out)
}

// 全部进度的编号。任务用进度做条件（例如殖民地建筑升级）之前先在这里查。
function everlitCiDumpAdvancements(server) {
  var ids = []
  server.getAdvancements().getAllAdvancements().forEach(function (adv) {
    ids.push(String(adv.getId()))
  })
  ids.sort()
  JsonIO.write(EVERLIT_CI_OUT + 'advancements.json', { count: ids.length, ids: ids })
  console.info('[everlit-ci] dumped advancements: ' + ids.length)
}

ServerEvents.loaded(function (event) {
  var registries = Java.loadClass('net.minecraftforge.registries.ForgeRegistries')
  var targets = [
    ['items', registries.ITEMS],
    ['blocks', registries.BLOCKS],
    ['fluids', registries.FLUIDS],
    ['entity_types', registries.ENTITY_TYPES],
    ['recipe_types', registries.RECIPE_TYPES],
    ['mob_effects', registries.MOB_EFFECTS],
    ['enchantments', registries.ENCHANTMENTS]
  ]
  targets.forEach(function (pair) {
    everlitCiTry(pair[0], function () { everlitCiDumpRegistry(pair[0], pair[1]) })
  })
  everlitCiTry('mods', function () { everlitCiDumpMods() })
  everlitCiTry('recipes', function () { everlitCiDumpRecipes(event.server) })
  everlitCiTry('copper polishing', function () { everlitCiPolishCopper(event.server) })
  everlitCiTry('block polishing', function () { everlitCiPolishBlocks(event.server) })
  everlitCiTry('item tags', function () { everlitCiDumpItemTags() })
  everlitCiTry('structures', function () { everlitCiDumpStructures(event.server) })
  everlitCiTry('dimensions', function () { everlitCiDumpDimensions(event.server) })
  everlitCiTry('advancements', function () { everlitCiDumpAdvancements(event.server) })
  everlitCiTry('quest inventory goals', function () { everlitCiDumpInventoryGoals(event.server) })
  everlitCiTry('loot tables', function () { everlitCiDumpLoot(event.server) })
  everlitCiTry('recipe objects', function () { everlitCiDumpRecipeObjects(event.server) })
  everlitCiTry('all tags', function () { everlitCiDumpAllTags() })
  console.info('[everlit-ci] dump finished')
})

// 任务书的文字里写了一些模组的做法（“石磨磨砂砾出燧石”之类）。这里把“谁能做出这些物品”的真实配方导出来，
// 由 verify_boot.py 拿去和 design/sheets/quests.json 里的 facts 逐条核对。
// 要查哪些物品由 boot_test.sh 写在 recipes_wanted.json 里。任务书做法必须查全。仅供参考的物品按类型各记前 6 条，脚本新增的另计。
var EVERLIT_CI_TRACE_KEYS = { result: true, results: true, output: true, outputs: true, itemOutputs: true }

// 产物可能不在最外层：有的模组把真正的配方包在里面一层（例如 Botania 的 gog_alternation 有 base 和 gog 两份）。
// 所以逐层找名字是 result、output 之类的键，看它里面有没有这个物品。
function everlitCiTraceProduces(node, quoted, depth) {
  if (node === null || typeof node !== 'object' || depth > 6) {
    return false
  }
  // Bakery 的炉灶把成品直接写在顶层 item。ingredients 数组里的 item 仍是原料。
  if (depth === 0 && node.type === 'bakery:stove') {
    return typeof node.item === 'string' && JSON.stringify(node.item) === quoted
  }
  for (var key in node) {
    var part = node[key]
    if (EVERLIT_CI_TRACE_KEYS[key] === true) {
      if (JSON.stringify(part).indexOf(quoted) >= 0) {
        return true
      }
    } else if (part !== null && typeof part === 'object') {
      if (everlitCiTraceProduces(part, quoted, depth + 1)) {
        return true
      }
    }
  }
  return false
}

// 配方的类型。KubeJS 自己的 kubejs:shaped 和 kubejs:shapeless 就是工作台配方，记成原版的类型名，方便核对。
function everlitCiTraceType(parsed, recipe) {
  var type = parsed.type === undefined ? 'unknown' : String(parsed.type)
  // 脚本新加的配方，JSON 里的 type 这时还是占位的 unknown，要问配方对象。
  // 不能读 recipe.type：那是一个函数对象，转成字符串会抛异常。
  if (type == 'unknown') {
    try {
      type = String(recipe.getType())
    } catch (error) {
      type = 'unknown'
    }
  }
  if (type == 'kubejs:shaped') {
    return 'minecraft:crafting_shaped'
  }
  if (type == 'kubejs:shapeless') {
    return 'minecraft:crafting_shapeless'
  }
  return type
}

ServerEvents.recipes(function (event) {
  var wanted = JsonIO.read(EVERLIT_CI_IN + 'recipes_wanted.json')
  if (wanted == null) {
    console.warn('[everlit-ci] 没有 recipes_wanted.json')
    return
  }
  var items = []
  var complete = {}
  var outputs = wanted.get('fact_outputs')
  if (outputs != null) {
    for (var o = 0; o < outputs.size(); o++) complete[String(outputs.get(o))] = true
  }
  var list = wanted.get('items')
  for (var i = 0; i < list.size(); i++) {
    items.push(String(list.get(i)))
  }
  var out = {}
  var perType = {}
  items.forEach(function (item) { out[item] = []; perType[item] = {} })
  // 另外，把指定模组的全部配方按命名空间各导出一份（design/sheets/recipe_dump.json 里列的）。
  // 做配方归位、写产线之前先看这些文件，不凭印象写别的模组的配方。
  var byNamespace = {}
  var namespaceList = wanted.get('namespaces')
  if (namespaceList != null) {
    for (var n = 0; n < namespaceList.size(); n++) {
      byNamespace[String(namespaceList.get(n))] = []
    }
  }
  var ours = {}
  var seen = 0
  var unreadable = 0
  var added = 0
  var cooking = {}
  var allEdges = {}
  var unparsed = 0
  // fresh 为 true 表示这条配方是脚本新加的：它的 JSON 要先让 KubeJS 写出来才读得到。
  function everlitCiTraceVisit(recipe, fresh) {
    seen++
    var text = null
    try {
      if (fresh) {
        recipe.serialize()
      }
      text = String(recipe.json)
    } catch (error) {
      unreadable++
      return
    }
    var parsed = null
    var recipeId = String(fresh ? recipe.getOrCreateId() : recipe.getId())
    if (recipeId.startsWith('everlit:')) {
      if (ours[recipeId]) throw Error('重复的长明配方 ' + recipeId)
      parsed = JSON.parse(text)
      ours[recipeId] = parsed
    }
    // 熔炉类配方另记一份索引：编号、类型、原料。GregTech 把它们也收进自己的查找表，
    // 原料相同的只收一条；总日志审计拿这份索引判断“收不进去”的是不是这一类。
    if (text.indexOf('"minecraft:smelting"') >= 0 || text.indexOf('"minecraft:blasting"') >= 0 || text.indexOf('"minecraft:smoking"') >= 0 || text.indexOf('"minecraft:campfire_cooking"') >= 0) {
      try {
        parsed = JSON.parse(text)
        var cookingType = String(parsed.type)
        if (cookingType == 'minecraft:smelting' || cookingType == 'minecraft:blasting' || cookingType == 'minecraft:smoking' || cookingType == 'minecraft:campfire_cooking') {
          cooking[recipeId] = { type: cookingType, input: JSON.stringify(parsed.ingredient) }
        }
      } catch (error) {
        parsed = null
      }
    }
    try {
      if (parsed == null) {
        parsed = JSON.parse(text)
      }
      // 对照矿物加工的完整输入和产量，包括标签、抽奖次数和机器门槛。
      if (/^(gtceu:(forge_hammer|macerator)\/.*_to_crushed_ore$|everlit:home_|occultism:ritual\/summon_.*_crusher$|mekanism:factory\/.+\/(injecting|purifying)$|mekanism:(crusher|purification_chamber|enrichment_chamber)$|enderio:sag_mill$|powah:crafting\/energizing_orb$|thermal:machine_(smelter|pulverizer)$)/.test(recipeId) ||
          (/^(thermal:(smelter|pulverizer)|mekanism:(enriching|purifying|crushing|injecting|dissolution|crystallizing)|immersiveengineering:(arc_furnace|crusher|hammer_crushing)|occultism:crushing|bloodmagic:arc|powah:energizing|create:crushing|enderio:sag_milling|tconstruct:ore_melting)$/.test(parsed.type))) {
        everlitCiOres[recipeId] = parsed
      }
      if (global.everlitMachineTiers[recipeId] || global.everlitCapabilities[recipeId] || recipeId.indexOf('everlit:home') === 0)
        everlitCiMachines[recipeId] = parsed
      var edge = everlitCiEdges(parsed)
      allEdges[recipeId] = [everlitCiTraceType(parsed, recipe), edge.outs, edge.ins]
    } catch (error) {
      unparsed++
    }
    var bucket = byNamespace[recipeId.split(':')[0]]
    if (bucket !== undefined && bucket.length < 8000) {
      try {
        parsed = JSON.parse(text)
        bucket.push({ id: recipeId, type: everlitCiTraceType(parsed, recipe), json: parsed })
      } catch (error) {
        unreadable++
        return
      }
    }
    for (var k = 0; k < items.length; k++) {
      var quoted = '"' + items[k] + '"'
      if (text.indexOf(quoted) < 0) {
        continue
      }
      if (parsed == null) {
        try {
          parsed = JSON.parse(text)
        } catch (error) {
          unreadable++
          return
        }
      }
      if (everlitCiTraceProduces(parsed, quoted, 0)) {
        var type = everlitCiTraceType(parsed, recipe)
        var count = perType[items[k]][type] || 0
        // 同类配方顺序会随模组变化。旧输入没有事实清单时也查全，避免把未采到误判为不存在。
        if (fresh || outputs == null || complete[items[k]] === true || count < 6) {
          perType[items[k]][type] = count + 1
          out[items[k]].push({ id: recipeId, type: type, json: parsed })
        }
      }
    }
  }
  // 原有的配方里，已经被别的脚本删掉的不会再被遍历到
  event.forEachRecipe({}, function (recipe) { everlitCiTraceVisit(recipe, false) })
  // 脚本新加的配方不在上面那一遍里，另外过一遍
  var fresh = event.addedRecipes.toArray()
  for (var f = 0; f < fresh.length; f++) {
    added++
    everlitCiTraceVisit(fresh[f], true)
  }
  console.info('[everlit-ci] recipe trace: 原有 ' + (seen - added) + ' 条，脚本新加 ' + added + ' 条')
  JsonIO.write(EVERLIT_CI_OUT + 'recipes_trace.json', { seen: seen, added: added, unreadable: unreadable, items: out })
  JsonIO.write(EVERLIT_CI_OUT + 'recipes_everlit_detail.json', ours)
  JsonIO.write(EVERLIT_CI_OUT + 'cooking_index.json', cooking)
  JsonIO.write(EVERLIT_CI_OUT + 'ore_yields.json', everlitCiOres)
  JsonIO.write(EVERLIT_CI_OUT + 'recipes_all_json.json', allEdges)
  console.info('[everlit-ci] recipe edges: 解析不了 ' + unparsed + ' 条')
  for (var namespace in byNamespace) {
    JsonIO.write(EVERLIT_CI_OUT + 'recipes_ns_' + namespace + '.json', { namespace: namespace, count: byNamespace[namespace].length, recipes: byNamespace[namespace] })
    console.info('[everlit-ci] recipe dump: ' + namespace + ' ' + byNamespace[namespace].length + ' 条')
  }
  console.info('[everlit-ci] recipe trace: 看了 ' + seen + ' 条配方，读不了 ' + unreadable + ' 条')
})
