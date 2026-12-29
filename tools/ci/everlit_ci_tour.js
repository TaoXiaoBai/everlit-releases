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
    add('tier-pick-' + tag, 2600, function () { global.everlitTierNotice({left: 20, single: true}) })
    add('tier-traveler-' + tag, 900, function () { global.everlitTierView().buttons.traveler.onPress() })
    add('tier-expert-' + tag, 900, function () {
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

  function lc(name, wait, command, open, close) {
    add(name, wait, function (m) { if (open) open(m); global.everlitTourCommand = 'lc ' + command }, close)
  }
  look(1280, 720, 3, 'zh_cn')
  look(1280, 720, 3, 'en_us')
  tier('en-s3')
  look(854, 480, 2, '')
  tier('en-small')
  look(1280, 720, 3, 'zh_cn')
  book()
  var files = new (Java.loadClass('java.util.ArrayList'))(Quests.INSTANCE.getAllChapters())
  var stock = []
  for (var i = 0; i < files.size(); i++) {
    var qs = files.get(i).getQuests()
    for (var j = 0; j < qs.size(); j++) {
      var lines = new (Java.loadClass('java.util.ArrayList'))(qs.get(j).getDescription())
      var size = 0
      for (var k = 0; k < lines.size(); k++) size += String(lines.get(k).getString()).length
      stock.push({quest: qs.get(j), chapter: files.get(i), size: size})
    }
  }
  stock.sort(function (a, b) { return b.size - a.size })
  stock.slice(0, 40).forEach(function (row, n) {
    if (n % 4) return
    add('quest-wrap-' + n, 700, function () {
      var gui = everlitTourBook()
      gui.closeQuest()
      gui.selectChapter(row.chapter)
      gui.viewQuest(row.quest)
    })
  })
  for (var i2 = 0; i2 < files.size(); i2++) {
    if (String(files.get(i2).getFilename()) != 'affairs_challenge') continue
    ;(function (chapter) { add('book-challenge', 700, function () { everlitTourChapter(chapter) }) })(files.get(i2))
  }
  add('items-first', 4000, function (m) {
    Java.loadClass('dev.emi.emi.api.EmiApi').setSearchText('@everlit')
    m.setScreen(new (Java.loadClass('net.minecraft.client.gui.screens.inventory.InventoryScreen'))(m.player))
  }, function (m) { m.setScreen(null) })
  lc('', 40000, 'mark home-before')
  lc('', 4000, 'deny')
  lc('', 1000, 'where after-deny')
  lc('', 60000, 'scan')
  lc('tower-old-platform', 30000, 'ride')
  lc('', 1000, 'where after-ride')
  lc('', 30000, 'mark city')
  lc('', 6000, 'chests')
  lc('', 3000, 'leads')
  lc('', 5000, 'power')
  lc('tower-old-lit', 6000, 'where lit')
  for (var n = 0; n < 3; n++) {
    lc('', 14000, 'visit ' + n)
    lc('tower-old-person-' + n, 2500, 'face ' + n)
    lc('', 1500, 'help ' + n)
  }
  lc('tower-old-seats', 9000, 'platform')
  lc('', 9000, 'last')
  lc('tower-old-home', 1500, 'where after-last')
  lc('', 9000, 'ride')
  lc('', 1000, 'where second-ride')
  lc('', 45000, 'spawners')
  lc('tower-lc-mobs', 1500, 'mobs')
  lc('', 20000, 'pick')
  for (var v = 0; v < 12; v++) lc('tower-lc-view-' + v, 9000, 'view ' + v, function (m) { m.options.hideGui = true })
  for (var r = 0; r < 4; r++) lc('', 12000, 'run ' + r)
  lc('', 4000, 'die', function (m) { m.options.hideGui = false })
  add('', 8000, function (m) { m.player.respawn(); m.setScreen(null) })
  lc('', 1000, 'where after-death')
  lc('', 330000, 'mark home-after')
  lc('', 1000, 'mark end')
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
  var ready = step.until ? step.until() || waited > 30000 : waited >= step.wait && tour.frames >= 3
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
