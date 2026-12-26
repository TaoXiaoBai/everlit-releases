// 只在 CI 的客户端测试里拷进 kubejs/startup_scripts，不随整合包发布。
// 这个脚本引用了只有客户端才有的类，不能放到服务端。
// 做三件事：
//   1. 记录客户端每一次切换界面：从哪个界面到哪个界面。测试卡在“没进世界”时，靠这份记录看是哪个界面挡住了。
//   2. 创建世界时如果弹出确认界面（装了改地形的数据包会有“实验性设置”警告），替测试程序点“继续”。
//      测试程序自己不会点。正常情况下这个警告已经被整合包里的模组去掉，
//      所以记录里出现“自动点了”说明那个模组没起作用。
//   3. 进世界以后先别退出。测试程序进世界约 5 秒就退，这时 EMI 还没载入完，真玩家自测也可能没跑完。
//      办法是开着聊天界面：测试程序看到有界面开着就会等。等 EMI 载入完、真玩家自测结束，再关掉让它退出。
//      自测有进展时继续等。连续 4 分钟没有进展或累计 8 分钟就记录超时，外层看门狗仍然生效。

var EverlitCiMinecraft = Java.loadClass('net.minecraft.client.Minecraft')
var EverlitCiButton = Java.loadClass('net.minecraft.client.gui.components.Button')
var EverlitCiChatScreen = Java.loadClass('net.minecraft.client.gui.screens.ChatScreen')
var EVERLIT_CI_CONFIRM_FROM = ''
var EVERLIT_CI_CONFIRM_PRESSED = false
var EVERLIT_CI_HOLD = { start: null, progress: 0, count: 0 }
var EVERLIT_CI_HOLD_RELEASED = false
var EVERLIT_CI_HOLD_ANNOUNCED = false
// 按实际经过的毫秒计时，客户端刻数不代表集成服完成了多少工作。
function everlitCiWait(state, now, count, done, emi) {
  if (state.start == null) {
    state.start = now
    state.progress = now
  }
  var elapsed = now - state.start
  if (elapsed >= 480000 || now - state.progress >= 240000) return 'timeout'
  if (count > state.count) {
    state.count = count
    state.progress = now
  }
  return elapsed >= 5000 && done && emi !== false ? 'ready' : 'wait'
}

ForgeEvents.onEvent('net.minecraftforge.client.event.ScreenEvent$Opening', function (event) {
  var from = event.getCurrentScreen()
  var to = event.getNewScreen()
  var fromName = from == null ? '无' : String(from.getClass().getName())
  var toName = to == null ? '无' : String(to.getClass().getName())
  console.info('[everlit-ci] screen: ' + fromName + ' -> ' + toName)
  if (toName == 'net.minecraft.client.gui.screens.ConfirmScreen') {
    EVERLIT_CI_CONFIRM_FROM = fromName
  }
})

function everlitCiPressConfirm(mc) {
  if (EVERLIT_CI_CONFIRM_PRESSED || EVERLIT_CI_CONFIRM_FROM.indexOf('CreateWorldScreen') < 0) {
    return
  }
  var screen = mc.screen
  if (screen == null || String(screen.getClass().getName()) != 'net.minecraft.client.gui.screens.ConfirmScreen') {
    return
  }
  var children = screen.children()
  for (var i = 0; i < children.size(); i++) {
    var child = children.get(i)
    if (child instanceof EverlitCiButton) {
      EVERLIT_CI_CONFIRM_PRESSED = true
      console.info('[everlit-ci] screen: 自动点了确认界面的第一个按钮')
      child.onPress()
      return
    }
  }
}

// EMI 是否载入完。拿不到这个信息时返回 null。
var EverlitCiEmiManager = null
var EVERLIT_CI_EMI_MISSING = false

function everlitCiEmiLoaded() {
  if (EVERLIT_CI_EMI_MISSING) {
    return null
  }
  try {
    if (EverlitCiEmiManager == null) {
      EverlitCiEmiManager = Java.loadClass('dev.emi.emi.runtime.EmiReloadManager')
    }
    return EverlitCiEmiManager.isLoaded() ? true : false
  } catch (error) {
    EVERLIT_CI_EMI_MISSING = true
    console.info('[everlit-ci] hold: 查不到 EMI 的载入状态：' + error)
    return null
  }
}

// 任务书的文字现在写的是翻译键。这里在真的客户端里把每个章节、每个任务的标题和说明取出来，
// 看 FTB Quests 有没有把键换成文字：还留着 everlit. 开头的键、或者出现 Format error，都算没换成。
function everlitCiProbeQuestText() {
  try {
    var ClientQuestFile = Java.loadClass('dev.ftb.mods.ftbquests.client.ClientQuestFile')
    var ArrayList = Java.loadClass('java.util.ArrayList')
    var file = ClientQuestFile.INSTANCE
    if (file == null) {
      console.info('[everlit-ci] questtext: 客户端还没有任务书')
      return
    }
    var total = 0
    var bad = 0
    var blank = 0
    var firstBad = ''
    var sample = ''
    var chapters = file.getAllChapters()
    for (var i = 0; i < chapters.size(); i++) {
      var chapter = chapters.get(i)
      var texts = [String(chapter.getTitle().getString())]
      var quests = chapter.getQuests()
      for (var j = 0; j < quests.size(); j++) {
        var quest = quests.get(j)
        texts.push(String(quest.getTitle().getString()))
        // 说明是一个不可变列表，Rhino 不能直接调它的方法（会报 IllegalAccessException），先倒进一个普通列表
        var lines = new ArrayList(quest.getDescription())
        for (var k = 0; k < lines.size(); k++) {
          texts.push(String(lines.get(k).getString()))
        }
      }
      for (var t = 0; t < texts.length; t++) {
        // 说明里用来分段的空行本来就是空的，不算
        if (texts[t].length == 0) {
          blank++
          continue
        }
        total++
        if (texts[t].indexOf('everlit.') >= 0 || texts[t].indexOf('Format error') >= 0) {
          bad++
          if (firstBad == '') {
            firstBad = texts[t]
          }
        } else if (sample == '' && t == 1) {
          sample = texts[t]
        }
      }
    }
    console.info('[everlit-ci] questtext: 章节 ' + chapters.size() + '；文字 ' + total + ' 条（另有空行 ' + blank + ' 行）；没换成文字的 ' + bad + ' 条；例子：' + sample + (firstBad == '' ? '' : '；第一条有问题的：' + firstBad))
  } catch (error) {
    console.info('[everlit-ci] questtext: 取不到任务书的文字：' + error)
  }
}

// 仅在测试实例记录进世界后的帧间隔与集成服刻内耗时。两个线程各自收集、汇总，避免跨线程读写数组。
var EVERLIT_CI_PREV_FRAME = 0
var EVERLIT_CI_FRAMES = []
var EVERLIT_CI_TICK_START = 0
var EVERLIT_CI_TICKS = []
function everlitCiTimes(label, values) {
  if (values.length == 0) return
  var ordered = values.slice().sort(function (a, b) { return a - b })
  console.info('[everlit-ci] sample ' + label + ' n=' + ordered.length +
    ' p50=' + ordered[Math.ceil(ordered.length * 0.50) - 1] +
    ' p95=' + ordered[Math.ceil(ordered.length * 0.95) - 1] + ' ms')
}
ForgeEvents.onEvent('net.minecraftforge.client.event.RenderGuiEvent$Post', function (event) {
  if (!EVERLIT_CI_HOLD_ANNOUNCED || EVERLIT_CI_HOLD_RELEASED || EVERLIT_CI_FRAMES.length >= 4096) return
  var now = Date.now()
  if (EVERLIT_CI_PREV_FRAME > 0 && now >= EVERLIT_CI_PREV_FRAME) EVERLIT_CI_FRAMES.push(now - EVERLIT_CI_PREV_FRAME)
  EVERLIT_CI_PREV_FRAME = now
})
ForgeEvents.onEvent('net.minecraftforge.event.TickEvent$ServerTickEvent', function (event) {
  if (!EVERLIT_CI_HOLD_ANNOUNCED || EVERLIT_CI_TICKS.length >= 1200) return
  if (String(event.phase) == 'START') {
    EVERLIT_CI_TICK_START = Date.now()
  } else if (EVERLIT_CI_TICK_START > 0) {
    EVERLIT_CI_TICKS.push(Math.max(0, Date.now() - EVERLIT_CI_TICK_START))
    EVERLIT_CI_TICK_START = 0
    if (EVERLIT_CI_TICKS.length == 1200) everlitCiTimes('server', EVERLIT_CI_TICKS)
  }
})

function everlitCiHold(mc) {
  if (EVERLIT_CI_HOLD_RELEASED || mc.player == null || mc.level == null) {
    return
  }
  if (!EVERLIT_CI_HOLD_ANNOUNCED) {
    EVERLIT_CI_HOLD_ANNOUNCED = true
    console.info('[everlit-ci] hold: 进了世界，先不退出，等 EMI 载入和真玩家自测')
  }
  var emi = everlitCiEmiLoaded()
  var tested = global.everlitCiPlayertestDone === true
  var now = Date.now()
  var decision = everlitCiWait(EVERLIT_CI_HOLD, now, Number(global.everlitCiPlayerCount || 0), tested, emi)
  if (decision != 'wait') {
    var timedOut = decision == 'timeout'
    EVERLIT_CI_HOLD_RELEASED = true
    everlitCiTimes('frame', EVERLIT_CI_FRAMES)
    everlitCiProbeQuestText()
    try { everlitCiFieldNames() } catch (error) { console.info('[everlit-ci] field-name: ' + error) }
    try {
      var samples = [['pneumaticcraft:pressure_tube', '气压管道'], ['bloodmagic:altar', '血之祭坛'],
                     ['thermal:machine_smelter', '感应炉'], ['bloodmagic:blankslate', '空白石板'],
                     ['productivebees:bee_cage', '蜂笼'], ['nethersdelight:magma_gelatin', '熔岩冻'],
                     ['endersdelight:chicken_curry', '鸡肉咖喱'], ['constructionwand:stone_wand', '石制手杖'],
                     ['mekanismgenerators:wind_generator', '风力发电机'], ['megacells:accumulation_processor', '累加处理器']]
      var wrong = []
      for (var i = 0; i < samples.length; i++) {
        var actual = String(Item.of(samples[i][0]).getHoverName().getString())
        if (actual != samples[i][1]) wrong.push(samples[i][0] + '=' + actual)
      }
      console.info('[everlit-ci] modlang: ' + (wrong.length ? wrong.join(', ') : 'OK'))
    } catch (error) {
      console.info('[everlit-ci] modlang: ' + error)
    }
    console.info('[everlit-ci] hold: 放行。EMI 载入完=' + emi + '，真玩家自测结束=' + tested + '，超时=' + timedOut + '，等了约 ' + Math.round((now - EVERLIT_CI_HOLD.start) / 1000) + ' 秒，已写 ' + EVERLIT_CI_HOLD.count + ' 项')
    if (mc.screen != null && mc.screen instanceof EverlitCiChatScreen) {
      mc.setScreen(null)
    }
    return
  }
  // 没有界面开着时（刚进世界，或者死后重生），开聊天界面把测试程序拦住
  if (mc.screen == null) {
    mc.setScreen(new EverlitCiChatScreen(''))
  }
}

ForgeEvents.onEvent('net.minecraftforge.event.TickEvent$ClientTickEvent', function (event) {
  var mc = EverlitCiMinecraft.getInstance()
  everlitCiPressConfirm(mc)
  everlitCiHold(mc)
})

// 静态语言表查不到的第一阶段物品。用真实显示名区分动态名称和漏译。
function everlitCiFieldNames() {
  var ids = [
    'ars_nouveau:glyph_projectile',
    'chipped:carpenters_table',
    'chipped:mason_table',
    'gtceu:bronze_dust',
    'gtceu:bronze_ingot',
    'gtceu:bronze_plate',
    'gtceu:bronze_wrench',
    'gtceu:coke_gem',
    'gtceu:crushed_cassiterite_ore',
    'gtceu:flint_mortar',
    'gtceu:iron_file',
    'gtceu:iron_hammer',
    'gtceu:iron_plate',
    'gtceu:raw_cassiterite',
    'gtceu:raw_chalcopyrite',
    'gtceu:red_alloy_ingot',
    'naturalist:bug_net',
    'storagedrawers:oak_full_drawers_1'
  ]
  for (var i = 0; i < ids.length; i++) {
    var stack = Item.of(ids[i])
    console.info('[everlit-ci] field-name: ' + ids[i] + ' | ' + stack.getDescriptionId() + ' | ' + stack.getHoverName().getString())
  }
}

// 只用于云端临时实例。保留原日志，单独打印每一次空世界燃料查询的调用栈。
var EVERLIT_FUEL_TRACE = false
ForgeEvents.onEvent('net.minecraftforge.client.event.ScreenEvent$Opening', function (event) {
  if (EVERLIT_FUEL_TRACE) return
  EVERLIT_FUEL_TRACE = true
  var Log = Java.loadClass('org.apache.logging.log4j.LogManager')
  var Appender = Java.loadClass('org.apache.logging.log4j.core.appender.AbstractAppender')
  var L = Java.loadClass('org.apache.logging.log4j.Level')
  var cfg = Log.getContext(false).getConfiguration().getLoggerConfig('pneumaticcraft')
  var initial = cfg.getAppenders().size()
  var count = 0
  var app = new JavaAdapter(Appender, {
    append: function (event) {
      if (String(event.getLoggerName()) != 'pneumaticcraft') return
      var msg = String(event.getMessage().getFormattedMessage())
      if (msg.indexOf('PneumaticCraftRecipeType[pneumaticcraft:fuel_quality]') == -1 ||
          msg.indexOf('no world available') == -1 || count >= 48) return
      count++
      console.info('[everlit-pnc] fuel start ' + count)
      console.trace()
      console.info('[everlit-pnc] fuel end ' + count)
    }
  }, 'EverlitFuelTrace', null, null)
  app.start()
  cfg.addAppender(app, L.ERROR, null)
  console.info('[everlit-pnc] attached ' + initial + ' + 1 = ' + cfg.getAppenders().size())
})
