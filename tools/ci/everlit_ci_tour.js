// 只在 tools/ci/client_profile.txt 写着 tour 时装进客户端测试的临时目录，顶替 everlit_ci_screens.js。
// 这一档不跑自测，也不判对错：逐个打开界面、截图，交给人看。结论写进 #396。
// 截图放在 run/screenshots，inspect_client.py 收进产物。

var EVERLIT_TOUR = { step: -1, steps: null, since: 0, frames: 0, opened: false, start: 0, shot: 0, failed: 0, done: false }
var EVERLIT_TOUR_CONFIRM = ''
var EVERLIT_TOUR_PRESSED = false

function everlitTourMc() { return Java.loadClass('net.minecraft.client.Minecraft').getInstance() }

ForgeEvents.onEvent('net.minecraftforge.client.event.ScreenEvent$Opening', function (event) {
  var to = event.getNewScreen()
  if (to != null && String(to.getClass().getName()) == 'net.minecraft.client.gui.screens.ConfirmScreen') {
    var from = event.getCurrentScreen()
    EVERLIT_TOUR_CONFIRM = from == null ? '' : String(from.getClass().getName())
  }
})

function everlitTourConfirm(mc) {
  if (EVERLIT_TOUR_PRESSED || EVERLIT_TOUR_CONFIRM.indexOf('CreateWorldScreen') < 0 || mc.screen == null ||
      String(mc.screen.getClass().getName()) != 'net.minecraft.client.gui.screens.ConfirmScreen') return
  var Button = Java.loadClass('net.minecraft.client.gui.components.Button')
  var children = mc.screen.children()
  for (var i = 0; i < children.size(); i++) {
    if (children.get(i) instanceof Button) {
      EVERLIT_TOUR_PRESSED = true
      children.get(i).onPress()
      return
    }
  }
}

// 窗口大小变了以后，游戏要到下一帧才重算缩放，所以缩放另起一步再设。
function everlitTourSize(mc, w, h) {
  if (Number(mc.getWindow().getScreenWidth()) != w || Number(mc.getWindow().getScreenHeight()) != h) mc.getWindow().setWindowed(w, h)
}

// 和选语言界面点“完成”走同一条路，只是不重载贴图和模型。
function everlitTourLang(mc, code) {
  mc.options.languageCode = code
  mc.getLanguageManager().setSelected(code)
  mc.getLanguageManager().onResourceManagerReload(mc.getResourceManager())
  var file = Java.loadClass('dev.ftb.mods.ftbquests.client.ClientQuestFile').INSTANCE
  if (file != null) file.clearCachedData()
}

// 每次重新打开都会回到上次那一页，所以开一次以后就接着用。
function everlitTourBook() {
  var gui = Java.loadClass('dev.ftb.mods.ftbquests.client.ClientQuestFile').INSTANCE.getQuestScreen().orElse(null)
  if (gui == null) throw Error('任务书没有开着')
  return gui
}

// 缩到整页放得下。页面大到缩到底也放不下时照样截，名字后面加 cut。
function everlitTourChapter(chapter) {
  var gui = everlitTourBook()
  gui.closeQuest()
  gui.selectChapter(chapter)
  gui.addZoom(3)
  gui.addZoom(-1)
  var quests = chapter.getQuests()
  var box = [1e9, 1e9, -1e9, -1e9]
  for (var i = 0; i < quests.size(); i++) {
    var q = quests.get(i)
    box = [Math.min(box[0], q.getX()), Math.min(box[1], q.getY()), Math.max(box[2], q.getX()), Math.max(box[3], q.getY())]
  }
  var fits = function () {
    var unit = gui.getQuestButtonSize() + gui.getQuestButtonSpacing()
    return (box[2] - box[0] + 2) * unit <= gui.questPanel.width && (box[3] - box[1] + 2) * unit <= gui.questPanel.height
  }
  for (var n = 0; n < 8 && !fits(); n++) gui.addZoom(-1)
  gui.questPanel.resetScroll()
  return fits()
}

function everlitTourSteps(mc) {
  var steps = []
  var Quests = Java.loadClass('dev.ftb.mods.ftbquests.client.ClientQuestFile')
  function add(name, wait, open, close) { steps.push({name: name, wait: wait, open: open, close: close}) }
  function look(w, h, scale, lang) {
    add('', 900, function (m) {
      m.setScreen(null)
      everlitTourSize(m, w, h)
      if (lang) everlitTourLang(m, lang)
    })
    add('', 300, function (m) { m.getWindow().setGuiScale(scale) })
  }
  function book() { add('', 2500, function () { Quests.openGui() }) }
  function tier(tag) {
    // 没接片头时要等 20 个客户端刻才弹窗。切语言或改窗口时，不能用固定延时猜按钮是否可点。
    function page(name, open, close) {
      var screen = null, first = 0, since = 0
      steps.push({name: 'tier-' + name + '-' + tag, open: open, close: close, until: function (m) {
        var view = global.everlitTierView()
        if (!view || view.page != name || !view.screen.equals(m.screen)) {
          screen = null
          return false
        }
        if (!screen || !view.screen.equals(screen)) {
          screen = view.screen
          first = view.frames
          since = Date.now()
        }
        // 只数这一页的渲染帧，等按钮的 260 毫秒渐显结束。
        return view.frames >= first + 3 && Date.now() - since >= 300
      }})
    }
    page('pick', function () { global.everlitTierNotice({left: 20, single: true}) })
    page('traveler', function () { global.everlitTierView().buttons.traveler.onPress() })
    page('expert', function () {
      global.everlitTierView().buttons.back.onPress()
      global.everlitTierView().buttons.expert.onPress()
    }, function (m) { m.setScreen(null) })
  }
  // 片头在各个时刻的样子。按片头自己的钟截。
  function opening(tag) {
    add('', 200, function (m) { m.setScreen(null); global.everlitRequestOpening() })
    ;[2600, 4300, 6300, 7300].forEach(function (time) {
      steps.push({name: 'opening-' + time + '-' + tag, wait: 0, until: function () { return global.everlitOpeningTime() >= time }})
    })
    add('', 2600, function () {})
  }

  look(1280, 720, 3, '')
  tier('zh-s3')
  look(1280, 720, 2, '')
  tier('zh-s2')
  look(1280, 720, 1, '')
  tier('zh-s1')
  look(1280, 720, 3, 'en_us')
  tier('en-s3')
  opening('en')
  look(854, 480, 2, '')
  tier('en-small')

  // 任务全部做完再看书，藏着的页也看得到。
  look(1280, 720, 2, 'zh_cn')
  add('', 25000, function () { global.everlitTourCommand = 'ftbquests change_progress @a complete 1' })
  add('', 3000, function (m) { m.setScreen(null) })
  book()
  var chapters = new (Java.loadClass('java.util.ArrayList'))(Quests.INSTANCE.getAllChapters())
  var all = []
  for (var i = 0; i < chapters.size(); i++) {
    (function (chapter, at) {
      add('book-' + ('00' + at).slice(-3) + '-' + String(chapter.getFilename()), 350, function () { everlitTourChapter(chapter) })
      var quests = chapter.getQuests()
      for (var j = 0; j < quests.size(); j++) {
        var quest = quests.get(j)
        var lines = new (Java.loadClass('java.util.ArrayList'))(quest.getDescription())
        var size = 0
        for (var k = 0; k < lines.size(); k++) size += String(lines.get(k).getString()).length
        all.push({quest: quest, chapter: chapter, size: size, title: String(quest.getTitle().getString()), at: all.length})
      }
    })(chapters.get(i), i)
  }
  // 单个任务：字最多的二十四个、所有图纸，再隔一段抽一个。
  var picked = all.slice().sort(function (a, b) { return b.size - a.size }).slice(0, 24)
  all.forEach(function (row) {
    if ((row.title.indexOf('图纸') >= 0 || row.at % 170 == 7) && picked.indexOf(row) < 0 && picked.length < 60) picked.push(row)
  })
  function details(tag) {
    picked.forEach(function (row) {
      add('quest-' + String(row.quest.getCodeString()).toLowerCase() + '-' + tag, 450, function () {
        var gui = everlitTourBook()
        gui.closeQuest()
        gui.selectChapter(row.chapter)
        gui.viewQuest(row.quest)
      })
    })
  }
  look(1280, 720, 3, '')
  book()
  details('zh')
  look(1280, 720, 3, 'en_us')
  book()
  details('en')

  // 自己的物品和方块在 EMI 里的样子。
  function items(tag, text) {
    add('items-' + tag, 4000, function (m) {
      Java.loadClass('dev.emi.emi.api.EmiApi').setSearchText(text || '@everlit')
      m.setScreen(new (Java.loadClass('net.minecraft.client.gui.screens.inventory.InventoryScreen'))(m.player))
    })
  }
  look(1280, 720, 3, 'zh_cn')
  items('s3')
  look(1280, 720, 2, '')
  ;['二阶', '三阶', '四阶', '五阶', '六阶', '七阶', '灯塔', '声望币', '专家'].forEach(function (word, i) { items('s2-' + i, '@everlit ' + word) })
  look(1280, 720, 1, '')
  items('s1')

  // 九级灯塔的外形，搭塔和站位由服务端脚本做。
  look(1280, 720, 3, '')
  for (var n = 1; n <= 9; n++) {
    (function (tier) {
      add('tower-' + tier, 9000, function (m) {
        m.options.hideGui = true
        global.everlitTourCommand = 'tower ' + tier
      }, function (m) { m.options.hideGui = false })
    })(n)
  }

  // 主菜单。离开世界要交给客户端脚本做。
  add('', 6000, function () { global.everlitTourLeave = true })
  function menu(tag) {
    add('menu-' + tag, 1500, function (m) { m.setScreen(new (Java.loadClass('net.minecraft.client.gui.screens.TitleScreen'))()) })
  }
  menu('zh')
  add('menu-zh-later', 9000, function () {})
  add('', 800, function (m) { everlitTourSize(m, 854, 480) })
  menu('zh-small')
  add('', 800, function (m) { everlitTourSize(m, 1280, 720); everlitTourLang(m, 'en_us') })
  menu('en')
  return steps
}

function everlitTourTick(mc) {
  var tour = EVERLIT_TOUR
  if (tour.done) return
  if (mc.player != null) mc.player.age = 0
  if (tour.steps == null) {
    if (mc.player == null || mc.level == null) return
    if (mc.screen == null) mc.setScreen(new (Java.loadClass('net.minecraft.client.gui.screens.ChatScreen'))(''))
    if (!Java.loadClass('dev.emi.emi.runtime.EmiReloadManager').isLoaded()) return
    if (tour.since == 0) tour.since = Date.now()
    if (Date.now() - tour.since < 12000) return
    tour.steps = everlitTourSteps(mc)
    tour.start = Date.now()
    tour.step = 0
    console.info('[everlit-tour] steps=' + tour.steps.length)
  }
  if (tour.step >= tour.steps.length) {
    tour.done = true
    console.info('[everlit-tour] complete shots=' + tour.shot + ' failed=' + tour.failed + ' ms=' + (Date.now() - tour.start))
    mc.stop()
    return
  }
  var step = tour.steps[tour.step]
  if (!tour.opened) {
    tour.opened = true
    tour.since = Date.now()
    tour.frames = 0
    if (step.open) step.open(mc)
    return
  }
  var waited = Date.now() - tour.since
  var ready = step.until ? step.until(mc) : waited >= step.wait && tour.frames >= 3
  if (!ready && step.until && waited > 30000) throw Error('巡检等待超时 ' + step.name)
  if (!ready) return
  if (step.name) {
    Java.loadClass('net.minecraft.client.Screenshot').grab('.', step.name + '.png', mc.getMainRenderTarget(), function (text) {})
    tour.shot++
  }
  if (step.close) step.close(mc)
  tour.step++
  tour.opened = false
}

ForgeEvents.onEvent('net.minecraftforge.event.TickEvent$RenderTickEvent', function (event) {
  if (String(event.phase) != 'END') return
  EVERLIT_TOUR.frames++
  var mc = everlitTourMc()
  try {
    everlitTourTick(mc)
  } catch (error) {
    // 一个界面打不开不影响后面的，记下来接着走。
    EVERLIT_TOUR.failed++
    var step = EVERLIT_TOUR.steps && EVERLIT_TOUR.steps[EVERLIT_TOUR.step]
    console.info('[everlit-tour] failed ' + (step ? step.name || EVERLIT_TOUR.step : 'setup') + ' ' + error)
    EVERLIT_TOUR.step++
    EVERLIT_TOUR.opened = false
  }
})

ForgeEvents.onEvent('net.minecraftforge.event.TickEvent$ClientTickEvent', function (event) {
  if (String(event.phase) == 'END') everlitTourConfirm(everlitTourMc())
})
