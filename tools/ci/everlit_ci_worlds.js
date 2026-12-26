// 只在客户端测试的临时目录安装。第一世界沿用全部原自测，原时限和放行条件不变。
// 单人服停止时清掉的只有 Minecraft 持有的引用。这里跨世界只留字符串、数字与普通配置。
var EVERLIT_WORLDS = { step: 'idle', which: 'A', since: 0, frames: 0, ready: 0 }
var EVERLIT_WORLD_NAME = 'EverlitProbe'
var EVERLIT_WORLD_PACK = 'everlit_test:optional_expert'

function everlitWorldExpect(which) {
  if (['A', 'B', 'C'].indexOf(which) < 0) throw Error('unexpected world ' + which)
  var prefix = 'everlit_test:world_probe_'
  var expert = which == 'B'
  return {
    id: prefix + (expert ? 'expert' : 'normal'),
    absent: prefix + (expert ? 'normal' : 'expert'),
    output: 'minecraft:' + (expert ? 'orange_dye' : 'lime_dye')
  }
}

function everlitWorldInspect(mc, state) {
  var Api = Java.loadClass('dev.emi.emi.api.EmiApi')
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var List = Java.loadClass('java.util.ArrayList')
  var manager = Api.getRecipeManager()
  var wanted = everlitWorldExpect(state.which)
  var recipe = manager.getRecipe(new RL(wanted.id))
  if (recipe == null || String(recipe.getId()) != wanted.id ||
      manager.getRecipe(new RL(wanted.absent)) != null ||
      manager.getRecipe(new RL('everlit_test:expert_marker')) != null) throw Error('EMI id ' + wanted.id)
  var out = new List(recipe.getOutputs())
  if (out.size() != 1) throw Error('EMI result count ' + out.size())
  var stack = out.get(0).getItemStack()
  if (stack == null || stack.getCount() != 1 || String(stack.id) != wanted.output) {
    throw Error('EMI result ' + stack)
  }
  // 同时查客户端的配方管理器。不能只检查服务端，也不能只检查上一轮留下的 EMI 缓存。
  var vanilla = mc.level.getRecipeManager()
  var client = vanilla.byKey(new RL(wanted.id)).orElse(null)
  if (client == null || vanilla.byKey(new RL(wanted.absent)).isPresent() ||
      String(client.getResultItem(mc.level.registryAccess()).id) != wanted.output) {
    throw Error('client recipes ' + wanted.id)
  }
  return recipe
}

function everlitWorldStep(state, step) {
  state.step = step
  state.since = Date.now()
  console.info('[everlit-ci] world stage=' + state.which + ' ' + step)
}

function everlitWorldFail(state, error) {
  console.error('[everlit-world] failure=' + state.which + ' ' + state.step + ' ' + error)
  state.step = 'failed'
  global.everlitCiExtraWorld = null
}

global.everlitCiWorldBegin = function () {
  var state = EVERLIT_WORLDS
  if (state.step != 'idle' || global.everlitCiPlayertestDone !== true) throw Error('world probe order')
  state.start = Date.now()
  state.ready = state.start
  everlitWorldStep(state, 'ready')
}

function everlitWorldLeave(mc, state) {
  var server = mc.getSingleplayerServer()
  if (server == null || mc.level == null) throw Error('not integrated')
  if (state.which == 'A') state.config = server.getWorldData().getDataConfiguration()
  var Dirt = Java.loadClass('net.minecraft.client.gui.screens.GenericDirtMessageScreen')
  var Component = Java.loadClass('net.minecraft.network.chat.Component')
  everlitWorldStep(state, 'closing')
  mc.level.disconnect()
  mc.clearLevel(new Dirt(Component.literal('Everlit CI')))
  state.which = state.which == 'A' ? 'B' : 'C'
  state.frames = 0
  state.ready = 0
  everlitWorldStep(state, 'create')
}

// 只改副本。普通、标记、普通三次都从 A 的配置开始，不能让 B 的选择污染 C。
function everlitWorldSelect(which, enabled, disabled) {
  if (which != 'B' && which != 'C') throw Error('unexpected new world')
  if (enabled.contains(EVERLIT_WORLD_PACK)) throw Error('marker enabled in A')
  if (which == 'B') {
    if (disabled.contains(EVERLIT_WORLD_PACK)) disabled.remove(EVERLIT_WORLD_PACK)
    enabled.add(EVERLIT_WORLD_PACK)
  }
  if (enabled.contains(EVERLIT_WORLD_PACK) != (which == 'B') ||
      (which == 'B' && disabled.contains(EVERLIT_WORLD_PACK))) throw Error('pack selection')
}

function everlitWorldCreate(mc, state) {
  var name = EVERLIT_WORLD_NAME + state.which
  var List = Java.loadClass('java.util.ArrayList')
  var Packs = Java.loadClass('net.minecraft.world.level.DataPackConfig')
  var Config = Java.loadClass('net.minecraft.world.level.WorldDataConfiguration')
  var Settings = Java.loadClass('net.minecraft.world.level.LevelSettings')
  var Options = Java.loadClass('net.minecraft.world.level.levelgen.WorldOptions')
  var Modes = Java.loadClass('net.minecraft.world.level.GameType')
  var Difficulty = Java.loadClass('net.minecraft.world.Difficulty')
  var Rules = Java.loadClass('net.minecraft.world.level.GameRules')
  var Presets = Java.loadClass('net.minecraft.world.level.levelgen.presets.WorldPresets')
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries')
  var config = state.config
  var enabled = new List(config.dataPacks().getEnabled())
  var disabled = new List(config.dataPacks().getDisabled())
  everlitWorldSelect(state.which, enabled, disabled)
  var selected = new Packs(enabled, disabled)
  var level = new Settings(name, Modes.SURVIVAL, false, Difficulty.PEACEFUL, false,
    new Rules(), new Config(selected, config.enabledFeatures()))
  global.everlitCiExtraWorld = name
  everlitWorldStep(state, 'loading')
  // 其余两次只看配方同步与渲染，选原版超平坦，免去额外两次常规地形预生成。
  mc.createWorldOpenFlows().createFreshLevel(name, level, new Options(318, false, false), function (access) {
    return access.registryOrThrow(Registries.WORLD_PRESET).getOrThrow(Presets.FLAT).createWorldDimensions()
  })
  everlitWorldStep(state, 'ready')
}

function everlitWorldPulse(mc) {
  var state = EVERLIT_WORLDS
  if (state.step == 'idle' || state.step == 'done' || state.step == 'loading' || state.step == 'closing') return
  if (state.step == 'failed') {
    if (mc.player != null && mc.screen != null) mc.setScreen(null)
    return
  }
  if (Date.now() - state.start > 260000 || Date.now() - state.since > 125000) throw Error('world probe timeout')
  if (state.step == 'create') {
    if (mc.player == null && mc.level == null && mc.getSingleplayerServer() == null) everlitWorldCreate(mc, state)
    return
  }
  if (state.step == 'rendered') {
    if (state.which == 'C') {
      global.everlitCiExtraWorld = null
      console.info('[everlit-world] complete ms=' + (Date.now() - state.start))
      everlitWorldStep(state, 'done')
      mc.setScreen(null)
    } else {
      everlitWorldLeave(mc, state)
    }
    return
  }
  if (state.step != 'ready' || mc.player == null || mc.level == null) return
  var Chat = Java.loadClass('net.minecraft.client.gui.screens.ChatScreen')
  if (mc.screen == null) mc.setScreen(new Chat(''))
  if (!(mc.screen instanceof Chat)) return
  if (state.ready == 0) state.ready = Date.now()
  if (state.which != 'A' && Date.now() - state.ready < 13500) return
  var Reload = Java.loadClass('dev.emi.emi.runtime.EmiReloadManager')
  if (!Reload.isLoaded()) return
  var server = mc.getSingleplayerServer()
  if (server == null || (state.which != 'A' &&
      String(server.getWorldData().getLevelName()) != EVERLIT_WORLD_NAME + state.which)) throw Error('unexpected level')
  var recipe = everlitWorldInspect(mc, state)
  var Inventory = Java.loadClass('net.minecraft.client.gui.screens.inventory.InventoryScreen')
  mc.setScreen(new Inventory(mc.player))
  var Api = Java.loadClass('dev.emi.emi.api.EmiApi')
  Api.displayRecipe(recipe)
  everlitWorldStep(state, 'page')
}

ForgeEvents.onEvent('net.minecraftforge.event.TickEvent$ClientTickEvent', function (event) {
  if (String(event.phase) != 'END') return
  try {
    everlitWorldPulse(Java.loadClass('net.minecraft.client.Minecraft').getInstance())
  } catch (error) {
    everlitWorldFail(EVERLIT_WORLDS, error)
  }
})

ForgeEvents.onEvent('net.minecraftforge.client.event.ScreenEvent$Render$Post', function (event) {
  var state = EVERLIT_WORLDS
  if (state.step != 'page') return
  try {
    var screen = event.getScreen()
    if (String(screen.getClass().getName()) != 'dev.emi.emi.screen.RecipeScreen') return
    var mc = Java.loadClass('net.minecraft.client.Minecraft').getInstance()
    var recipe = everlitWorldInspect(mc, state)
    if (!screen.getFocusedCategory().equals(recipe.getCategory())) throw Error('wrong EMI page')
    if (++state.frames < 2) return
    console.info('[everlit-world] render=' + state.which + ' frames=' + state.frames + ' ' +
      recipe.getId() + ' ' + everlitWorldExpect(state.which).output + ' category=' + recipe.getCategory().getId())
    everlitWorldStep(state, 'rendered')
  } catch (error) {
    everlitWorldFail(state, error)
  }
})
