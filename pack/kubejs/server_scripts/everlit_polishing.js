// priority: 100
// Dragons Plus 在加载时生成配方，偶尔少一条。先查原表，再按锁定版本的实测清单只补缺口。
// 每次重载都从本次事件重新判断，不在世界里保存状态。
ServerEvents.recipes(function (event) {
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var features = Java.loadClass('plus.dragons.createdragonsplus.config.CDPConfig').features()
  var polished = String(features.generateSandPaperPolishingRecipeForPolishedBlocks.get()) == 'true'
  var oxidized = String(features.generateSandPaperPolishingRecipeForOxidizedBlocks.get()) == 'true'
  var waxed = String(features.generateSandPaperPolishingRecipeForWaxedBlocks.get()) == 'true'
  var table = JSON.parse(String(JsonIO.readString('kubejs/config/everlit_polishing.json')))
  var inputs = Object.keys(table)
  if (inputs.length != 206) throw Error('砂纸配方清单不全')
  // originalRecipes 保留主动删除的编号，脚本新增的则只在 addedRecipes 中。
  var added = event.addedRecipes.toArray()
  var reserved = {}
  for (var a = 0; a < added.length; a++) reserved[String(added[a].getId())] = true
  for (var i = 0; i < inputs.length; i++) {
    var input = inputs[i]
    var id = 'create_dragons_plus:sandpaper_polishing/' + input.replace(':', '/')
    if (event.originalRecipes.containsKey(new Resource(id)) || reserved[id]) continue
    var enabled = /:waxed_/.test(input) ? waxed :
      /:(exposed|weathered|oxidized)_/.test(input) ? oxidized : polished
    if (!enabled || Item.of(input).isEmpty() || Item.of(table[input]).isEmpty()) continue
    if (event.containsRecipe({type: 'create:sandpaper_polishing', input: input})) continue
    event.custom({
      type: 'create:sandpaper_polishing',
      ingredients: [{item: input}],
      results: [{item: table[input]}]
    }).id(id)
    console.info('[everlit] 补回砂纸配方 ' + id)
  }
})
