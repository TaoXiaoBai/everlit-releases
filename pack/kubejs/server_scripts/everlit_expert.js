// 工匠一阶的切换只发生在开服读配方时。0 普通，2 已锁定待重启，1 已生效。
// 所有玩家共用世界选择。倍率、灯芯和塔外威胁只读已生效的状态。
var EVERLIT_EXPERT_KEY = 'everlit_expert_rule'
var EVERLIT_EXPERT_PACK = 'everlit:artisan_expert'

function everlitExpertOn(server) {
  return server.persistentData.getInt(EVERLIT_EXPERT_KEY) == 1
}

function everlitExpertPending(server) {
  return server.persistentData.getInt(EVERLIT_EXPERT_KEY) == 2
}

// 只改下次开服读取的清单，保留其他数据包的顺序与功能开关。
// 不改当前的资源仓库、不热切配方，避免在制品沿用上一套配方。
function everlitExpertSaveChoice(server, enable) {
  var data = server.getWorldData()
  var config = data.getDataConfiguration()
  var packs = config.dataPacks()
  var id = EVERLIT_EXPERT_PACK
  if (enable && !server.getPackRepository().isAvailable(id)) return false
  if (packs.getEnabled().contains(id) == enable && (!enable || !packs.getDisabled().contains(id))) return true
  var List = Java.loadClass('java.util.ArrayList')
  var Packs = Java.loadClass('net.minecraft.world.level.DataPackConfig')
  var Config = Java.loadClass('net.minecraft.world.level.WorldDataConfiguration')
  var enabled = new List(packs.getEnabled())
  var disabled = new List(packs.getDisabled())
  if (enable) {
    if (disabled.contains(id)) disabled.remove(id)
    if (!enabled.contains(id)) enabled.add(id)
  } else {
    enabled.remove(id)
    if (!disabled.contains(id)) disabled.add(id)
  }
  data.setDataConfiguration(new Config(new Packs(enabled, disabled), config.enabledFeatures()))
  return true
}

function everlitExpertArm(server) {
  if (!everlitExpertSaveChoice(server, true)) return false
  server.persistentData.putInt(EVERLIT_EXPERT_KEY, 2)
  return true
}

function everlitExpertRecipes(event) {
  // 首次载入时还没有 server。只读本世界的标记，删除标记后再注册正式配方。
  var marker = 'everlit:expert_marker'
  var selected = false
  event.forEachRecipe({id: marker}, function (recipe) {
    if (String(recipe.getId()) == marker) selected = true
  })
  if (selected) event.remove({id: marker})
  var active = Java.loadClass('net.minecraftforge.server.ServerLifecycleHooks').getCurrentServer()
  // /reload 不能让待重启的选择提前生效，也不能把已开专家档的存档改回短配方。
  return active && active.getTickCount() > 0 ? everlitExpertOn(active) : selected
}

// 锁定后执行 /reload 会提前选中世界标记。和配方一样，查询清单在下次开服时才切换。
ServerEvents.tags('item', function (event) {
  var server = Java.loadClass('net.minecraftforge.server.ServerLifecycleHooks').getCurrentServer()
  if (server && server.getTickCount() > 0 && everlitExpertPending(server)) {
    event.removeAll('everlit:active_expert_parts')
  }
})

function everlitExpertLoad(server) {
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var recipes = server.getRecipeManager()
  var longLine = recipes.byKey(new RL('everlit:expert_kindling_t1')).isPresent()
  var shortLine = recipes.byKey(new RL('everlit:kindling_artisan_t1')).isPresent()
  if (longLine == shortLine || longLine != server.getPackRepository().getSelectedIds().contains(EVERLIT_EXPERT_PACK)) {
    throw Error('工匠一阶配方与世界选择不符')
  }
  if (longLine) {
    server.persistentData.putInt(EVERLIT_EXPERT_KEY, 1)
    global.everlitDanger.set(server, true)
  } else if (everlitExpertOn(server) || everlitExpertPending(server)) {
    // 旧版世界只存了规则，没有标记。补下次开服的选择，不在运行中切换。
    if (!everlitExpertArm(server)) throw Error('无法登记专家档标记')
  }
}

// 查询和锁定共享同一组资格条件。查询本身不改数据包、规则或进度。
function everlitExpertChoice(source) {
  var p = source.getPlayerOrException()
  var server = p.server
  if (!source.hasPermission(2) && !server.isSingleplayerOwner(p.getGameProfile())) return 'owner'
  if (everlitExpertOn(server)) return 'on'
  if (everlitExpertPending(server)) return 'pending'
  if (global.everlitBeacon.now(server) >= 24000 || global.everlitBeacon.load(server).length ||
      p.stages.has('everlit_lit_ch1') || p.stages.has('everlit_lit_final')) return 'late'
  return server.getPackRepository().isAvailable(EVERLIT_EXPERT_PACK) ? 'ready' : 'unavailable'
}

function everlitExpertStart(source) {
  var choice = everlitExpertChoice(source)
  if (choice != 'ready') return choice
  return everlitExpertArm(source.getPlayerOrException().server) ? 'started' : 'unavailable'
}

function everlitExpertRun(source, action) {
  var p = source.getPlayerOrException()
  var server = p.server
  var status = everlitExpertOn(server) ? 'on' : everlitExpertPending(server) ? 'pending' : 'off'
  var key = action == 'start' ? everlitExpertStart(source) : status
  p.tell(Text.translate('everlit.expert.' + key))
  if (action == 'show' && key == 'off') {
    p.tell(Text.translate('everlit.expert.line'))
    p.tell(Text.translate('everlit.expert.threat'))
  }
  if (action == 'show' && (key == 'off' || key == 'on')) {
    // 普通档预览时再减半。已生效时，实际时长已经包含专家档和新周目倍率。
    var api = global.everlitBeacon
    var scale = key == 'off' ? 2 : 1
    p.tell(Text.translate('everlit.expert.fuel', String(api.fuelMinutes(server, 'harvest') / scale),
      String(api.fuelMinutes(server, 'builder') / scale)))
    if (key == 'off') p.tell(Text.translate('everlit.expert.' + everlitExpertChoice(source)))
  }
  return key == 'started' || key == 'on' || key == 'pending' ? 1 : 0
}

ServerEvents.commandRegistry(function (event) {
  var c = event.commands
  event.register(c.literal('everlit_expert')
    .executes(function (ctx) { return everlitExpertRun(ctx.getSource(), 'show') })
    .then(c.literal('start').executes(function (ctx) { return everlitExpertRun(ctx.getSource(), 'start') })))
})

ServerEvents.loaded(function (event) { everlitExpertLoad(event.server) })

global.everlitExpert = {
  on: everlitExpertOn, pending: everlitExpertPending, start: everlitExpertStart, arm: everlitExpertArm,
  recipes: everlitExpertRecipes, key: EVERLIT_EXPERT_KEY, pack: EVERLIT_EXPERT_PACK,
  save: function (server) { return everlitExpertSaveChoice(server, everlitExpertOn(server) || everlitExpertPending(server)) }
}
