// priority: -500
// 只复制到临时客户端。先按标记选配方，再按世界名独立核对，避免把预期写成实际结果。
function everlitCiWorldOres(event) {
  // 首档在配方事件和第 0 刻之间会重建服务端脚本作用域。只传已核对编号的字符串。
  if (global.everlitCiOreReceipt) throw Error('stale ore inputs')
  var expected = JSON.parse(String(global.everlitCiWorldOres))
  var ids = []
  if (Object.keys(expected).length !== 176) throw Error('stale ore inputs')
  event.forEachRecipe({}, function (recipe) {
    var id = String(recipe.getId())
    if (!expected[id]) return
    var actual = JSON.parse(String(recipe.json))
    if (JSON.stringify(actual) !== JSON.stringify(expected[id])) throw Error('ore output changed ' + id)
    ids.push(id)
    delete expected[id]
  })
  if (ids.length !== 176 || Object.keys(expected).length) throw Error('missing ore outputs')
  global.everlitCiOreReceipt = JSON.stringify(ids)
  global.everlitCiWorldOres = ''
}

ServerEvents.recipes(function (event) {
  everlitCiWorldOres(event)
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
  // D 是 C 在界面里锁定专家档以后自动重进的同一个世界：假配方不变，正式的专家数据包已经启用。
  var which = name == 'EverlitProbeB' ? 'B' : name == 'EverlitProbeC' ? (global.everlitCiReopen === true ? 'D' : 'C') : 'A'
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
  var artisan = global.everlitExpert
  var expert = isB || which == 'D'
  if (!packs.isAvailable(artisan.pack) || packs.getSelectedIds().contains(artisan.pack) != expert ||
      artisan.on(server) != expert || artisan.pending(server) || global.everlitDanger.scale(server) != (expert ? 2 : 1)) {
    throw Error('artisan rules ' + which)
  }
  var flat = 'everlit_test:optional_flat'
  var Generator = Java.loadClass('net.minecraft.world.level.levelgen.FlatLevelSource')
  var generator = server.overworld().getChunkSource().getGenerator()
  console.info('[everlit-ci] world generator=' + which + ' ' + generator.getClass().getName())
  if (!packs.isAvailable(flat) || packs.getSelectedIds().contains(flat) != (which != 'A') ||
      server.getWorldData().getDataConfiguration().dataPacks().getEnabled().contains(flat) != (which != 'A') ||
      (which != 'A' && !(generator instanceof Generator))) throw Error('world probe terrain ' + which)
  var ids = JSON.parse(String(global.everlitCiOreReceipt || '[]'))
  global.everlitCiOreReceipt = ''
  if (!Array.isArray(ids) || ids.length !== 176) throw Error('missing ore records')
  var seen = {}
  ids.forEach(function (key) {
    var rule = global.everlitOreAdjustments[key]
    if (!rule || rule[0] !== 'gtceu:macerator' || seen[key]) throw Error('unexpected ore record ' + key)
    if (!manager.byKey(new RL(key)).isPresent()) throw Error('missing recipe ' + key)
    seen[key] = true
  })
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
  console.info('[everlit-world] loaded=' + which + ' tick=0 ' + recipe.getId() + ' ' + item.id + ' ores=' + ids.length)
})
