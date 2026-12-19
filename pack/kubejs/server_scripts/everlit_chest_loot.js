// priority: -200
// 只在随机箱内容首次结算时运行。按实际开箱维度判断，同一张表跨维复用也不会串档。
function everlitChestChapter(dimension) {
  if (dimension === 'minecraft:overworld' || dimension === 'the_bumblezone:the_bumblezone') return 1
  var gate = global.everlitDimensionGates[dimension]
  if (!gate) return 0
  return Number(gate.substring('everlit_lit_ch'.length)) + 1
}

function everlitChestRequired(id) {
  var limits = global.everlitLootLimits
  return Math.max(limits[id] || 1, limits[id.split(':')[0] + ':*'] || 1)
}

LootJS.modifiers(function (event) {
  event.addLootTypeModifier(LootType.CHEST).apply(function (context) {
    var chapter = everlitChestChapter(String(context.getLevel().dimension))
    if (!chapter) return
    var late = {}
    context.forEachLoot(function (stack) {
      var id = String(stack.id)
      if (everlitChestRequired(id) > chapter) late[id] = true
    })
    var removed = Object.keys(late)
    removed.forEach(function (id) { context.removeLoot(id) })
    // 机械师村屋的原表全部来自气动工艺。保留散页和杂物，不给本来就空的箱子加物品。
    if (removed.length && context.lootSize() === 0) context.addLoot('minecraft:iron_ingot')
  })
})
