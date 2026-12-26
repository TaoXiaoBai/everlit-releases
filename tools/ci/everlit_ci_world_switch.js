// clearLevel 要等单人服完全停止。不能在启动脚本的 Forge 回调内等，服务端每刻和停服还要进入同一个 Rhino 上下文。
// 客户端脚本有独立的上下文。只用字符串交接请求与结果，关服完成再创建下一档。
var EVERLIT_WORLD_NAME = 'EverlitProbe'
var EVERLIT_WORLD_PACK = 'everlit_test:optional_expert'
var EVERLIT_ARTISAN_PACK = 'everlit:artisan_expert'
var EVERLIT_INITIAL_CONFIG = null
var EVERLIT_WORLD_FLAT = 'everlit_test:optional_flat'

// 只改副本。普通、标记、普通三次都从 A 的配置开始，不能让 B 的选择污染 C。
function everlitWorldSelect(which, enabled, disabled) {
  if (which != 'B' && which != 'C') throw Error('unexpected new world')
  if (enabled.contains(EVERLIT_WORLD_PACK) || enabled.contains(EVERLIT_WORLD_FLAT) ||
      enabled.contains(EVERLIT_ARTISAN_PACK)) throw Error('fixture enabled in A')
  if (disabled.contains(EVERLIT_WORLD_FLAT)) disabled.remove(EVERLIT_WORLD_FLAT)
  enabled.add(EVERLIT_WORLD_FLAT)
  if (!enabled.contains(EVERLIT_WORLD_FLAT) || disabled.contains(EVERLIT_WORLD_FLAT)) throw Error('flat selection')
  if (which == 'B') {
    if (disabled.contains(EVERLIT_WORLD_PACK)) disabled.remove(EVERLIT_WORLD_PACK)
    enabled.add(EVERLIT_WORLD_PACK)
    if (disabled.contains(EVERLIT_ARTISAN_PACK)) disabled.remove(EVERLIT_ARTISAN_PACK)
    enabled.add(EVERLIT_ARTISAN_PACK)
  }
  if (enabled.contains(EVERLIT_WORLD_PACK) != (which == 'B') ||
      enabled.contains(EVERLIT_ARTISAN_PACK) != (which == 'B') ||
      (which == 'B' && (disabled.contains(EVERLIT_WORLD_PACK) || disabled.contains(EVERLIT_ARTISAN_PACK)))) {
    throw Error('pack selection')
  }
}

function everlitWorldCreate(mc, which, config) {
  var name = EVERLIT_WORLD_NAME + which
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
  var enabled = new List(config.dataPacks().getEnabled())
  var disabled = new List(config.dataPacks().getDisabled())
  everlitWorldSelect(which, enabled, disabled)
  var selected = new Packs(enabled, disabled)
  var level = new Settings(name, Modes.SURVIVAL, false, Difficulty.PEACEFUL, false,
    new Rules(), new Config(selected, config.enabledFeatures()))
  global.everlitCiExtraWorld = name
  console.info('[everlit-ci] world stage=' + which + ' loading')
  // 其余两次只看配方同步与渲染，选原版超平坦，免去额外两次常规地形预生成。
  mc.createWorldOpenFlows().createFreshLevel(name, level, new Options(318, false, false), function (access) {
    return access.registryOrThrow(Registries.WORLD_PRESET).getOrThrow(Presets.FLAT).createWorldDimensions()
  })
}

function everlitWorldSwitch(mc, next) {
  var server = mc.getSingleplayerServer()
  if (server == null || mc.level == null || mc.player == null || global.everlitCiPlayertestDone !== true) {
    throw Error('not ready to disconnect')
  }
  var previous = String(server.getWorldData().getLevelName())
  if (next == 'B' && EVERLIT_INITIAL_CONFIG == null && previous != 'EverlitProbeB' && previous != 'EverlitProbeC') {
    EVERLIT_INITIAL_CONFIG = server.getWorldData().getDataConfiguration()
  } else if (next != 'C' || previous != 'EverlitProbeB' || EVERLIT_INITIAL_CONFIG == null) {
    throw Error('unexpected previous world')
  }
  var Dirt = Java.loadClass('net.minecraft.client.gui.screens.GenericDirtMessageScreen')
  var Component = Java.loadClass('net.minecraft.network.chat.Component')
  mc.level.disconnect()
  mc.clearLevel(new Dirt(Component.literal('Everlit CI')))
  if (mc.player != null || mc.level != null || mc.getSingleplayerServer() != null) throw Error('world still active')
  console.info('[everlit-world] unloaded=' + (next == 'B' ? 'A' : 'B'))
  everlitWorldCreate(mc, next, EVERLIT_INITIAL_CONFIG)
}

ClientEvents.tick(function () {
  var next = global.everlitCiSwitchTarget
  if (!next) return
  global.everlitCiSwitchTarget = ''
  try {
    everlitWorldSwitch(Java.loadClass('net.minecraft.client.Minecraft').getInstance(), next)
    global.everlitCiSwitchResult = next
  } catch (error) {
    global.everlitCiSwitchResult = 'failed ' + error
  }
})
