// 只在客户端测试的临时目录安装。第一世界沿用全部原自测，原时限和放行条件不变。
// 单人服停止时清掉的只有 Minecraft 持有的引用。这里跨世界只留字符串、数字与普通配置。
var EVERLIT_WORLDS = { step: 'idle', which: 'A', since: 0, frames: 0, ready: 0, tier: '', shot: '', shots: 0 }
var EVERLIT_WORLD_NAME = 'EverlitProbe'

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

// 六家各阶逐条查客户端管理器，EMI 另实查固化胚，三档都不能留下另一种配方。
function everlitWorldArtisan(mc, state, manager, RL) {
  var b = state.which == 'B'
  var vanilla = mc.level.getRecipeManager()
  var long = ['expert_ring_t1', 'expert_cut_t1', 'expert_gear_t1', 'expert_blank_t1',
    'expert_paste_t1', 'expert_cured_t1', 'expert_kindling_t1']
  var short = ['kindling_blank_artisan_t1', 'kindling_artisan_t1']
  var costs = {arcane: ['botania:livingrock', 2, 4], expedition: ['minecraft:bone', 2, 3],
    harvest: ['farmersdelight:canvas', 1, 2], builder: ['everlit:builder_panel_t1', 4, 6]}
  Object.keys(costs).forEach(function (guild) {
    short.push('kindling_blank_' + guild + '_t1')
    long.push('expert_kindling_blank_' + guild + '_t1')
  })
  short.push('alloy_smelter/kindling_nexus_t1')
  long.push('alloy_smelter/expert_kindling_nexus_t1')
  // 核对表由隔离实例的 ci_inputs 写入，与游戏生成器分开维护。每档只读一次。
  if (!state.higher) {
    var rows = JsonIO.read('kubejs/exported/everlit/expert_expected.json').get('higher')
    if (!rows || !rows.size()) throw Error('missing expert tier cases')
    state.higher = []
    for (var h = 0; h < rows.size(); h++) {
      var row = rows.get(h)
      state.higher.push({base:String(row.get('ordinary')), active:String(row.get('expert')),
        station:String(row.get('station')), item:String(row.get('item')),
        normal:Number(row.get('normal')), target:Number(row.get('target'))})
    }
  }
  state.higher.forEach(function (pair) {
    short.push(pair.base)
    long.push(pair.active)
  })
  var seen = []
  long.concat(short, ['expert_marker']).forEach(function (id) {
    var loc = new RL('everlit:' + id)
    var expected = (b ? long : short).indexOf(id) != -1
    var item = manager.getRecipe(loc)
    if (vanilla.byKey(loc).isPresent() != expected || (item != null && !expected)) throw Error('artisan sync ' + id)
    if (item != null) seen.push(id)
  })
  // 检查客户端收到的实际原料格数。GT 合金炉堆叠数量在专服以真实进出料核对。
  if (!state.artisanChecked) {
    Object.keys(costs).forEach(function (guild) {
      var loc = new RL('everlit:' + (b ? 'expert_' : '') + 'kindling_blank_' + guild + '_t1')
      var slots = vanilla.byKey(loc).orElse(null).getIngredients()
      var sample = Item.of(costs[guild][0])
      var count = 0
      for (var i = 0; i < slots.size(); i++) if (slots.get(i).test(sample)) count++
      if (count != costs[guild][b ? 2 : 1]) throw Error('client batch inputs ' + guild + ' ' + count)
    })
  }
  if (!state.artisanChecked) {
    state.higher.forEach(function (pair) {
      if (pair.station != 'shapeless' && pair.station != 'farmersdelight:cooking') return
      var id = b ? pair.active : pair.base
      if (seen.indexOf(id) == -1) throw Error('EMI missing tier recipe ' + id)
      var recipe = vanilla.byKey(new RL('everlit:' + id)).orElse(null)
      if (pair.item == 'cookingtime') {
        if (Number(recipe.getCookTime()) != (b ? pair.target : pair.normal)) throw Error('client cook time ' + id)
      } else {
        var choices = recipe.getIngredients()
        var sample = Item.of(pair.item)
        var actual = 0
        for (var i = 0; i < choices.size(); i++) if (choices.get(i).test(sample)) actual++
        if (actual != (b ? pair.target : pair.normal)) throw Error('client batch inputs ' + id)
      }
    })
  }
  var cured = manager.getRecipe(new RL('everlit:expert_cured_t1'))
  if (b) {
    if (!cured || String(cured.getId()) != 'everlit:expert_cured_t1') throw Error('missing expert smelting')
    var out = new (Java.loadClass('java.util.ArrayList'))(cured.getOutputs())
    if (out.size() != 1 || out.get(0).getItemStack().getCount() != 1 ||
        String(out.get(0).getItemStack().id) != 'everlit:expert_cured_t1') throw Error('wrong cured output')
  }
  if (!state.artisanChecked) {
    // 配方页与右侧物品索引是两条路径。只在每个世界第一次确认页面时查一次。
    // Java 17 的 Stream.toList() 可能返回非公开实现，和上方配方输出一样先复制到 ArrayList。
    var stacks = Java.loadClass('dev.emi.emi.api.EmiApi').getIndexStacks()
    var index = new (Java.loadClass('java.util.ArrayList'))(stacks)
    // EmiStack.of 有物品、流体、物品堆三个同名入口，Rhino 分不清；这里直接按编号比对索引里的条目。
    var ids = {}
    for (var k = 0; k < index.size(); k++) ids[String(index.get(k).getId())] = true
    var listed = function (id) { return ids[id] === true }
    if (!listed('everlit:kindling_artisan_t1')) throw Error('EMI missing common kindling')
    var parts = ['ring', 'cut', 'gear', 'paste', 'cured']
    for (var n = 0; n < parts.length; n++) {
      var id = 'everlit:expert_' + parts[n] + '_t1'
      if (listed(id) != b) throw Error('EMI artisan index ' + state.which + ' ' + id)
    }
    var label = state.label || state.which
    console.info('[everlit-ci] artisan index ' + label + ' parts=' + (b ? 5 : 0))

    console.info('[everlit-ci] artisan ' + label + ' live=' + (b ? long : short).length + ' EMI=' + seen.join(','))
    state.artisanChecked = true
  }
  return cured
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
      vanilla.byKey(new RL('everlit_test:expert_marker')).isPresent() ||
      String(client.getResultItem(mc.level.registryAccess()).id) != wanted.output) {
    throw Error('client recipes ' + wanted.id)
  }
  var cured = everlitWorldArtisan(mc, state, manager, RL)
  return state.product ? cured : recipe
}

function everlitWorldStep(state, step) {
  state.step = step
  state.since = Date.now()
  console.info('[everlit-ci] world stage=' + state.which + ' ' + step)
}

// 测试程序看到没有界面、玩家又满了 100 刻就收工。需要让界面空着的时候，把刻数按住。
// KubeJS 把实体的 tickCount 改名叫 age，用原名会报没有这个字段。
function everlitWorldHold(mc) {
  mc.player.age = 0
}

// 截下真正画出来的画面，由 inspect_client.py 收进产物。截不到只记一行，不影响判定。
function everlitWorldShoot(mc, state) {
  if (!state.shot) return
  var name = state.shot
  state.shot = ''
  try {
    Java.loadClass('net.minecraft.client.Screenshot').grab('.', name + '.png', mc.getMainRenderTarget(), function (text) {})
    console.info('[everlit-ci] shot ' + name)
  } catch (error) {
    console.info('[everlit-ci] shot failed ' + name + ' ' + error)
  }
}

// 当前是不是难度选择界面。是就返回它的状态。
function everlitWorldTier(mc) {
  var view = global.everlitTierView()
  return view && mc.screen != null && mc.screen.equals(view.screen) ? view : null
}

// C 世界照玩家的走法：不开聊天框，片头放完自己接到难度选择。先点“以后再说”。
var EVERLIT_WORLD_SHOTS = [1700, 4400, 5000, 5700, 7200]
function everlitWorldFirstTier(mc, state) {
  everlitWorldHold(mc)
  var time = global.everlitOpeningTime()
  if (state.shots < EVERLIT_WORLD_SHOTS.length && time >= EVERLIT_WORLD_SHOTS[state.shots]) {
    state.shots++
    state.shot = 'opening-' + state.shots
  }
  var view = everlitWorldTier(mc)
  if (!view) return
  if (view.page != 'pick' || view.frames < 6) return
  if (state.tier == '') {
    state.tier = 'shown'
    state.shot = 'tier-pick'
    return
  }
  if (state.shot) return
  console.info('[everlit-world] tier=auto ' + Object.keys(view.buttons).join(','))
  state.tier = 'later'
  view.buttons.later.onPress()
}

// 再用指令打开，点专家、确认，等它自己存档并重进同一个世界。
function everlitWorldChoose(mc, state) {
  if (mc.player == null) return
  everlitWorldHold(mc)
  if (state.tier == 'later') {
    state.tier = 'asked'
    mc.setScreen(null)
    mc.player.connection.sendCommand('everlit_tier')
    return
  }
  var view = everlitWorldTier(mc)
  if (!view) return
  if (view.page == 'pick' && state.tier == 'asked') {
    if (view.frames < 3) return
    state.tier = 'confirm'
    view.buttons.expert.onPress()
    state.frames = 0
    return
  }
  if (view.page != 'expert' || ++state.frames < 12) return
  if (state.frames == 12) {
    state.shot = 'tier-expert'
    return
  }
  if (state.shot) return
  console.info('[everlit-world] tier=confirm ' + Object.keys(view.buttons).join(','))
  global.everlitCiReopen = true
  state.gone = false
  everlitWorldStep(state, 'reopen')
  view.buttons.go.onPress()
}

// 重进以后还是那个世界，规则和配方都换成专家档，也不会再问一次难度。
function everlitWorldReopened(mc, state) {
  if (mc.player == null || mc.level == null) {
    state.gone = true
    return
  }
  if (!state.gone) return everlitWorldHold(mc)
  var Chat = Java.loadClass('net.minecraft.client.gui.screens.ChatScreen')
  var toasts = global.everlitToasts()
  if (state.ready == 0) {
    state.ready = Date.now()
    // 刚进世界时的提示要先收着，等界面空出来再放。塞一张原版提示走一遍。
    var Toast = Java.loadClass('net.minecraft.client.gui.components.toasts.SystemToast')
    var Kind = Java.loadClass('net.minecraft.client.gui.components.toasts.SystemToast$SystemToastIds')
    state.toasts = toasts
    Toast.add(mc.getToasts(), Kind.PERIODIC_NOTIFICATION, Text.of('everlit'), Text.of('everlit'))
    toasts = global.everlitToasts()
    if (toasts.held < 1 || toasts.shown != state.toasts.shown) throw Error('toast not held')
  }
  // 先让界面空着两秒，确认没有第二次弹出选择，收着的提示也放出来了。
  var waited = Date.now() - state.ready
  var freed = toasts.held == 0 && toasts.shown > state.toasts.shown
  if (!freed && waited > 40000) throw Error('toast not shown')
  if (!freed || waited < 2500) {
    everlitWorldHold(mc)
    if (everlitWorldTier(mc)) throw Error('tier asked twice')
    return
  }
  if (mc.screen == null) mc.setScreen(new Chat(''))
  if (!(mc.screen instanceof Chat)) return
  if (!Java.loadClass('dev.emi.emi.runtime.EmiReloadManager').isLoaded()) return
  var server = mc.getSingleplayerServer()
  if (server == null || String(server.getWorldData().getLevelName()) != EVERLIT_WORLD_NAME + 'C') throw Error('reopened wrong level')
  if (!global.everlitExpert.on(server) || global.everlitTier.now(server) != 'expert') throw Error('expert not active')
  everlitWorldArtisan(mc, {which: 'B', label: 'D', higher: state.higher}, Java.loadClass('dev.emi.emi.api.EmiApi').getRecipeManager(),
    Java.loadClass('net.minecraft.resources.ResourceLocation'))
  global.everlitCiExtraWorld = ''
  console.info('[everlit-world] toast=held,shown')
  console.info('[everlit-world] reopened=C tier=expert')
  console.info('[everlit-world] complete ms=' + (Date.now() - state.start))
  everlitWorldStep(state, 'done')
  mc.setScreen(null)
}

function everlitWorldFail(state, error) {
  console.error('[everlit-world] failure=' + state.which + ' ' + state.step + ' ' + error)
  state.step = 'failed'
  global.everlitCiExtraWorld = ''
  global.everlitCiSwitchTarget = ''
}

global.everlitCiWorldBegin = function () {
  var state = EVERLIT_WORLDS
  if (state.step != 'idle' || global.everlitCiPlayertestDone !== true) throw Error('world probe order')
  state.start = Date.now()
  state.ready = state.start
  everlitWorldStep(state, 'ready')
}

function everlitWorldLeave(state) {
  if (state.which != 'A' && state.which != 'B') throw Error('unexpected departure')
  if (global.everlitCiSwitchTarget || global.everlitCiSwitchResult) throw Error('duplicate request')
  everlitWorldStep(state, 'closing')
  global.everlitCiSwitchTarget = state.which == 'A' ? 'B' : 'C'
}

function everlitWorldPulse(mc) {
  var state = EVERLIT_WORLDS
  if (state.step == 'idle' || state.step == 'done') return
  if (state.step == 'failed') {
    if (mc.player != null && mc.screen != null) mc.setScreen(null)
    return
  }
  if (Date.now() - state.start > 360000 || Date.now() - state.since > 125000) throw Error('world probe timeout')
  if (state.step == 'choose') return everlitWorldChoose(mc, state)
  if (state.step == 'reopen') return everlitWorldReopened(mc, state)
  if (state.step == 'closing') {
    var result = global.everlitCiSwitchResult
    if (!result) return
    if (result != (state.which == 'A' ? 'B' : 'C')) throw Error('switch result: ' + result)
    global.everlitCiSwitchResult = ''
    state.which = result
    state.frames = 0
    state.ready = 0
    state.artisanChecked = false
    state.product = false
    everlitWorldStep(state, 'ready')
    return
  }
  if (state.step == 'cured') {
    state.product = true
    state.frames = 0
    // 对照卡和固化胚同属熔炼，必须真的换页，不能把上一张卡的两帧重复计数。
    var previous = mc.screen
    Java.loadClass('dev.emi.emi.api.EmiApi').displayRecipe(everlitWorldInspect(mc, state))
    if (!previous || !mc.screen || previous.equals(mc.screen)) throw Error('unchanged smelting page')
    everlitWorldStep(state, 'page')
    return
  }
  if (state.step == 'rendered') {
    if (state.which == 'C') {
      state.ready = 0
      everlitWorldStep(state, 'choose')
    } else {
      everlitWorldLeave(state)
    }
    return
  }
  if (state.step != 'ready' || mc.player == null || mc.level == null) return
  if (state.which == 'C' && state.tier != 'later') return everlitWorldFirstTier(mc, state)
  var Chat = Java.loadClass('net.minecraft.client.gui.screens.ChatScreen')
  if (mc.screen == null) mc.setScreen(new Chat(''))
  if (!(mc.screen instanceof Chat)) return
  if (state.ready == 0) state.ready = Date.now()
  if (state.which == 'B' && Date.now() - state.ready < 13500) return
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

ForgeEvents.onEvent('net.minecraftforge.event.TickEvent$RenderTickEvent', function (event) {
  if (String(event.phase) == 'END') everlitWorldShoot(Java.loadClass('net.minecraft.client.Minecraft').getInstance(), EVERLIT_WORLDS)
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
      recipe.getId() + ' ' + (state.product ? 'everlit:expert_cured_t1' : everlitWorldExpect(state.which).output) +
      ' category=' + recipe.getCategory().getId())
    everlitWorldStep(state, state.which == 'B' && !state.product ? 'cured' : 'rendered')
  } catch (error) {
    everlitWorldFail(state, error)
  }
})
