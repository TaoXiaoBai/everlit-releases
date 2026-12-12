// priority: -1000
// 上面这一行让这个脚本排在最后加载：导出配方时，别的脚本对配方的增删都已经做完了。
// 只在 CI 启动测试时由 boot_test.sh 拷进服务端，不随整合包发布。
// 服务器加载完成后导出注册表、模组列表、本包的配方编号和标签，供 registry-snapshot/ 和启动后核对使用。
// 写法说明：KubeJS 用的 Rhino 对回调里的 const 会报“redeclaration”，所以这里只用 var 和具名函数。
// 导出失败只记警告；哪些导出是必须的，由 tools/ci/verify_boot.py 判断。

var EVERLIT_CI_OUT = 'kubejs/exported/everlit/'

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

function everlitCiDumpRecipes(server) {
  var own = []
  var byNamespace = {}
  var total = 0
  server.getRecipeManager().getRecipeIds().forEach(function (id) {
    var ns = String(id.getNamespace())
    byNamespace[ns] = (byNamespace[ns] || 0) + 1
    total++
    if (ns == 'everlit') {
      own.push(String(id))
    }
  })
  own.sort()
  JsonIO.write(EVERLIT_CI_OUT + 'recipes_everlit.json', { count: own.length, ids: own })
  JsonIO.write(EVERLIT_CI_OUT + 'recipe_counts.json', { total: total, by_namespace: byNamespace })
  console.info('[everlit-ci] dumped recipes: total ' + total + ', everlit ' + own.length)
}

// 要查哪些标签由 boot_test.sh 写在 tags_wanted.json 里。
// 不遍历标签注册表：Rhino 调不了 Java 流对象上的方法。
function everlitCiDumpItemTags() {
  var wanted = JsonIO.read(EVERLIT_CI_OUT + 'tags_wanted.json')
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
  var wanted = JsonIO.read(EVERLIT_CI_OUT + 'loot_wanted.json')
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
  everlitCiTry('item tags', function () { everlitCiDumpItemTags() })
  everlitCiTry('structures', function () { everlitCiDumpStructures(event.server) })
  everlitCiTry('dimensions', function () { everlitCiDumpDimensions(event.server) })
  everlitCiTry('loot tables', function () { everlitCiDumpLoot(event.server) })
  console.info('[everlit-ci] dump finished')
})

// 任务书的文字里写了一些模组的做法（“石磨磨砂砾出燧石”之类）。这里把“谁能做出这些物品”的真实配方导出来，
// 由 verify_boot.py 拿去和 design/sheets/quests.json 里的 facts 逐条核对。
// 要查哪些物品由 boot_test.sh 写在 recipes_wanted.json 里。每个物品、每种配方类型最多记 6 条。
var EVERLIT_CI_TRACE_KEYS = { result: true, results: true, output: true, outputs: true, itemOutputs: true }

// 产物可能不在最外层：有的模组把真正的配方包在里面一层（例如 Botania 的 gog_alternation 有 base 和 gog 两份）。
// 所以逐层找名字是 result、output 之类的键，看它里面有没有这个物品。
function everlitCiTraceProduces(node, quoted, depth) {
  if (node === null || typeof node !== 'object' || depth > 6) {
    return false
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
  var wanted = JsonIO.read(EVERLIT_CI_OUT + 'recipes_wanted.json')
  if (wanted == null) {
    console.warn('[everlit-ci] 没有 recipes_wanted.json')
    return
  }
  var items = []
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
  var seen = 0
  var unreadable = 0
  var added = 0
  var cooking = {}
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
        if (count < 6) {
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
  JsonIO.write(EVERLIT_CI_OUT + 'cooking_index.json', cooking)
  for (var namespace in byNamespace) {
    JsonIO.write(EVERLIT_CI_OUT + 'recipes_ns_' + namespace + '.json', { namespace: namespace, count: byNamespace[namespace].length, recipes: byNamespace[namespace] })
    console.info('[everlit-ci] recipe dump: ' + namespace + ' ' + byNamespace[namespace].length + ' 条')
  }
  console.info('[everlit-ci] recipe trace: 看了 ' + seen + ' 条配方，读不了 ' + unreadable + ' 条')
})
