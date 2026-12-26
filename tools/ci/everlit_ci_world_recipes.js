// priority: -500
// 只复制到临时客户端。先按标记选配方，再按世界名独立核对，避免把预期写成实际结果。
ServerEvents.recipes(function (event) {
  var marker = 'everlit_test:expert_marker'
  var expert = false
  event.forEachRecipe({id: marker}, function (recipe) {
    if (String(recipe.getId()) == marker) expert = true
  })
  if (expert) event.remove({id: marker})
  event.smelting(expert ? 'minecraft:orange_dye' : 'minecraft:lime_dye', 'minecraft:purple_concrete')
    .cookingTime(1).id('everlit_test:world_probe_' + (expert ? 'expert' : 'normal'))
  console.info('[everlit-world] marker=' + expert)
})

ServerEvents.loaded(function (event) {
  var server = event.server
  var name = String(server.getWorldData().getLevelName())
  var which = name == 'EverlitProbeB' ? 'B' : name == 'EverlitProbeC' ? 'C' : 'A'
  var manager = server.getRecipeManager()
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var id = 'everlit_test:world_probe_'
  var isB = which == 'B'
  var packs = server.getPackRepository()
  var opt = 'everlit_test:optional_expert'
  if (!packs.isAvailable(opt) || packs.getSelectedIds().contains(opt) != isB ||
      server.getWorldData().getDataConfiguration().dataPacks().getEnabled().contains(opt) != isB) {
    throw Error('world probe pack selection ' + which)
  }
  var flat = 'everlit_test:optional_flat'
  var Generator = Java.loadClass('net.minecraft.world.level.levelgen.FlatLevelSource')
  var generator = server.overworld().getChunkSource().getGenerator()
  console.info('[everlit-ci] world generator=' + which + ' ' + generator.getClass().getName())
  if (!packs.isAvailable(flat) || packs.getSelectedIds().contains(flat) != (which != 'A') ||
      server.getWorldData().getDataConfiguration().dataPacks().getEnabled().contains(flat) != (which != 'A') ||
      (which != 'A' && !(generator instanceof Generator))) throw Error('world probe terrain ' + which)
  var recipe = manager.byKey(new RL(id + (isB ? 'expert' : 'normal'))).orElse(null)
  if (server.getTickCount() != 0 || recipe == null ||
      manager.byKey(new RL(id + (isB ? 'normal' : 'expert'))).isPresent() ||
      manager.byKey(new RL('everlit_test:expert_marker')).isPresent()) {
    throw Error('world probe registry ' + which)
  }
  var item = recipe.getResultItem(server.registryAccess())
  if (item.getCount() != 1 || String(item.id) != (isB ? 'minecraft:orange_dye' : 'minecraft:lime_dye')) {
    throw Error('world probe result ' + which)
  }
  console.info('[everlit-world] loaded=' + which + ' tick=0 ' + recipe.getId() + ' ' + item.id)
})
