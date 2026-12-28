// 难度选择界面。片头放完、世界加载好以后打开，底图就是片头停住的那一幕。
// 服务端发来通知才会打开，选了什么也由服务端核对，见 server_scripts/everlit_tier.js。
// 不自己写界面类：借原版的提示界面，换掉它的按钮，再接管绘制。Tab、方向键、回车、Esc 和旁白都照原版走。
if (Platform.isClientEnvironment()) {
  everlitInstallTier()
}

var EVERLIT_TIER_NAMES = ['traveler', 'standard', 'expert']

// 纯计算，离线测试直接调用。最小的界面是 320×240。lines 是确认页五行说明排好以后的总高。
function everlitTierLayout(width, height, page, lines) {
  var w = Math.min(width - 20, 372)
  var x = Math.floor((width - w) / 2)
  var row = 50
  var gap = 4
  var total = page == 'pick' ? 30 + 3 * row + 2 * gap + 28 : 50 + lines + 36
  var top = Math.max(6, Math.floor((height - total) / 2))
  var boxes = []
  if (page == 'pick') {
    for (var i = 0; i < 3; i++) {
      boxes.push({name: EVERLIT_TIER_NAMES[i], x: x, y: top + 30 + i * (row + gap), w: w, h: row})
    }
    boxes.push({name: 'later', x: Math.floor(width / 2) - 50, y: top + 30 + 3 * row + 2 * gap + 8, w: 100, h: 20})
  } else {
    var half = Math.floor((w - 32) / 2)
    boxes.push({name: 'go', x: x + 12, y: top + total - 30, w: half, h: 20})
    boxes.push({name: 'back', x: x + w - 12 - half, y: top + total - 30, w: half, h: 20})
  }
  return {x: x, w: w, top: top, total: total, boxes: boxes}
}

// 量字宽只能传普通字符串，写字只能用 drawWordWrap。Font.width 和 drawString 都有文本、组件、字符序列几套重载，
// KubeJS 又能把组件自动转成文本，传组件进去引擎分不清该用哪一套，直接报错。
function everlitTierWidth(font, what) {
  return font.width(String(what.getString()))
}

// 确认页每行说明的位置，量高和绘制用同一份，不会对不上。
function everlitTierLines(font, page, width) {
  var w = Math.min(width - 20, 372) - 38
  var rows = []
  var y = 0
  for (var i = 1; i <= 5; i++) {
    var line = Text.translate('everlit.tier.' + page + '.' + i)
    rows.push({text: line, y: y, w: w, last: i == 5})
    y += font.wordWrapHeight(String(line.getString()), w) + 6
  }
  return {rows: rows, height: y}
}

function everlitInstallTier() {
  var Minecraft = Java.loadClass('net.minecraft.client.Minecraft')
  var Alert = Java.loadClass('net.minecraft.client.gui.screens.AlertScreen')
  var Button = Java.loadClass('net.minecraft.client.gui.components.Button')
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var RenderSystem = Java.loadClass('com.mojang.blaze3d.systems.RenderSystem')
  var List = Java.loadClass('java.util.ArrayList')
  var fx = new Resource('everlit', 'textures/gui/wake_fx.png')
  var waiting = null
  var view = null

  global.everlitTierNotice = function (info) {
    waiting = {left: info.left, single: info.single, calm: 0}
  }

  global.everlitTierWaiting = function () { return waiting != null }

  // 给自动测试看的只读状态。
  global.everlitTierView = function () {
    return view ? {page: view.page, screen: view.screen, buttons: view.buttons, frames: view.frames} : null
  }

  function clear() {
    waiting = null
    view = null
  }

  function show(mc, page) {
    var title = page == 'pick' ? 'title' : page + '.ask'
    view.page = page
    view.since = Date.now()
    view.buttons = {}
    view.screen = new Alert(function () { later() }, Text.translate('everlit.tier.' + title), Text.empty())
    mc.setScreen(view.screen)
  }

  // 先收界面，单人世界才会继续走，服务端才能处理这次选择。
  function finish(pick) {
    var mc = Minecraft.getInstance()
    var clock = view.base + Date.now() - view.opened
    var single = view.single
    clear()
    mc.setScreen(null)
    global.everlitOpeningClose(clock)
    global.everlitTierReenter = pick == 'expert' && single
    if (mc.player != null) mc.player.sendData('everlit_tier', {pick: pick})
  }

  function later() {
    if (view) finish('later')
  }

  function press(name) {
    if (!view) return
    var mc = Minecraft.getInstance()
    if (name == 'later' || name == 'standard') finish(name)
    else if (name == 'traveler' || name == 'expert') show(mc, name)
    else if (name == 'back') show(mc, 'pick')
    else if (name == 'go') finish(view.page)
  }

  function label(name) {
    if (name == 'later') return Text.translate('everlit.tier.button.later')
    if (name == 'back') return Text.translate('everlit.tier.back')
    if (name == 'go') return Text.translate('everlit.tier.' + view.page + (view.page == 'expert' && !view.single ? '.go_server' : '.go'))
    return Text.translate('everlit.tier.' + name)
  }

  function mine(event) {
    return view != null && event.getScreen().equals(view.screen)
  }

  function build(event) {
    if (!mine(event)) return
    try {
      var old = new List(event.getListenersList())
      for (var i = 0; i < old.size(); i++) event.removeListener(old.get(i))
      var width = view.screen.width
      view.lines = view.page == 'pick' ? null : everlitTierLines(Minecraft.getInstance().font, view.page, width)
      var plan = everlitTierLayout(width, view.screen.height, view.page, view.lines ? view.lines.height : 0)
      view.plan = plan
      view.buttons = {}
      plan.boxes.forEach(function (box) {
        var button = Button.builder(label(box.name), function () { press(box.name) }).bounds(box.x, box.y, box.w, box.h).build()
        view.buttons[box.name] = button
        event.addListener(button)
      })
    } catch (error) {
      fail(error)
    }
  }

  // 画不出来就放人进世界，不能把玩家关在一个空界面里。
  function fail(error) {
    console.error('[everlit-tier] error ' + error + ' ' + error.stack)
    clear()
    var mc = Minecraft.getInstance()
    if (mc.player != null) mc.setScreen(null)
  }

  function render(event) {
    if (!mine(event) || !view.plan) return
    event.setCanceled(true)
    try {
      var g = event.getGuiGraphics()
      var mc = Minecraft.getInstance()
      var now = Date.now()
      global.everlitOpeningScene(g, g.guiWidth(), g.guiHeight(), view.base + now - view.opened)
      var pose = g.pose()
      pose.pushPose()
      try {
        // 片头那一层画在 600，这里要盖在它上面。
        pose.translate(0, 0, 660)
        everlitDrawTier(g, mc.font, fx, view, label, event.getMouseX(), event.getMouseY(), now - view.since, RenderSystem)
        g.flush()
      } finally {
        pose.popPose()
      }
      view.frames++
      if (view.frames == 1) console.info('[everlit-tier] shown')
    } catch (error) {
      fail(error)
    }
  }

  // 第二页按 Esc 回到第一页。第一页的 Esc 走原版的关闭，由下面的 tick 当作“以后再说”。
  function key(event) {
    if (!mine(event) || event.getKeyCode() != 256 || view.page == 'pick') return
    event.setCanceled(true)
    press('back')
  }

  function tick(event) {
    if (String(event.phase) != 'END') return
    var mc = Minecraft.getInstance()
    if (view) {
      if (mc.player == null) return clear()
      if (mc.screen == null) return later()
      // 被别的界面顶掉时不抢。死亡界面、断线界面都算。
      if (!mc.screen.equals(view.screen)) clear()
      return
    }
    if (!waiting) return
    var phase = global.everlitOpeningPhase()
    if (mc.player == null || mc.level == null || mc.screen != null || !mc.player.isAlive() || phase == 'play') {
      waiting.calm = 0
      return
    }
    // 没有片头时等画面稳一秒再出现。
    if (phase != 'hold' && ++waiting.calm < 20) return
    var info = waiting
    waiting = null
    view = {left: info.left, single: info.single, base: global.everlitOpeningTake(),
      opened: Date.now(), frames: 0, page: 'pick'}
    show(mc, 'pick')
  }

  ForgeEvents.onEvent('net.minecraftforge.client.event.ScreenEvent$Init$Post', build)
  ForgeEvents.onEvent('net.minecraftforge.client.event.ScreenEvent$Render$Pre', render)
  ForgeEvents.onEvent('net.minecraftforge.client.event.ScreenEvent$KeyPressed$Pre', key)
  ForgeEvents.onEvent('net.minecraftforge.event.TickEvent$ClientTickEvent', tick)
  ForgeEvents.onEvent('net.minecraftforge.client.event.ClientPlayerNetworkEvent$LoggingOut', clear)
}

function everlitDrawTier(g, font, fx, view, label, mouseX, mouseY, age, renderSystem) {
  var plan = view.plan
  // 进场时上移八格并渐显。字的透明度太低会被字体当成不透明，留一个下限。
  var t = Math.min(1, age / 260)
  var ease = 1 - (1 - t) * (1 - t)
  var lift = Math.round((1 - ease) * 8)
  function tint(rgb, alpha) { return (Math.round(Math.max(0, Math.min(255, alpha * ease))) << 24) | rgb }
  function ink(rgb) { return (Math.max(8, Math.round(255 * ease)) << 24) | rgb }
  // 影子自己垫一层，比字暗，往右下错一格。
  function text(what, x, y, rgb) {
    var left = Math.round(x), top = Math.round(y + lift)
    g.drawWordWrap(font, what, left + 1, top + 1, 1000, ink(rgb >> 2 & 0x3f3f3f))
    g.drawWordWrap(font, what, left, top, 1000, ink(rgb))
  }
  function centered(what, y, rgb) { text(what, plan.x + plan.w / 2 - everlitTierWidth(font, what) / 2, y, rgb) }
  function frame(x, y, w, h, fill, edge) {
    y += lift
    g.fill(x, y, x + w, y + h, fill)
    g.fill(x, y, x + w, y + 1, edge)
    g.fill(x, y + h - 1, x + w, y + h, edge)
    g.fill(x, y + 1, x + 1, y + h - 1, edge)
    g.fill(x + w - 1, y + 1, x + w, y + h - 1, edge)
  }
  function hot(box) {
    var button = view.buttons[box.name]
    var over = mouseX >= box.x && mouseX < box.x + box.w && mouseY >= box.y && mouseY < box.y + box.h
    return over || (button && button.isFocused())
  }
  function icon(name, x, y) {
    renderSystem.enableBlend()
    renderSystem.defaultBlendFunc()
    renderSystem.setShaderColor(1, 1, 1, ease)
    try {
      g.blit(fx, x, y + lift, 32, 32, 128 + 32 * EVERLIT_TIER_NAMES.indexOf(name), 0, 32, 32, 256, 256)
    } finally {
      renderSystem.setShaderColor(1, 1, 1, 1)
      renderSystem.disableBlend()
    }
  }
  function button(box) {
    var on = hot(box)
    frame(box.x, box.y, box.w, box.h, tint(on ? 0x4a3320 : 0x10162a, on ? 236 : 214), tint(on ? 0xffca77 : 0x55608a, 255))
    var what = label(box.name)
    text(what, box.x + box.w / 2 - everlitTierWidth(font, what) / 2, box.y + 6, on ? 0xfff0cf : 0xd7dcec)
  }

  g.fill(0, 0, g.guiWidth(), g.guiHeight(), tint(0x05081a, 64))
  if (view.page == 'pick') {
    centered(Text.translate('everlit.tier.title'), plan.top + 2, 0xffdf9e)
    centered(Text.translate('everlit.tier.sub', String(view.left)), plan.top + 15, 0xb9c1da)
    plan.boxes.forEach(function (box) {
      if (box.name == 'later') return button(box)
      var on = hot(box)
      var edge = box.name == 'traveler' ? 0x8fd06a : box.name == 'expert' ? 0xe8843c : 0xffca77
      frame(box.x, box.y, box.w, box.h, tint(on ? 0x2a2438 : 0x0d1226, on ? 236 : 214), tint(on ? edge : 0x3d4668, 255))
      if (on) g.fill(box.x + 1, box.y + 1 + lift, box.x + 3, box.y + box.h - 1 + lift, tint(edge, 255))
      icon(box.name, box.x + 9, box.y + 9)
      var name = label(box.name)
      text(name, box.x + 50, box.y + 7, on ? edge : 0xf4ead2)
      text(Text.translate('everlit.tier.' + box.name + '.tag'), box.x + 50 + everlitTierWidth(font, name) + 8, box.y + 7, 0x8f9abc)
      g.drawWordWrap(font, Text.translate('everlit.tier.' + box.name + '.text'), box.x + 50, box.y + 20 + lift, box.w - 58, ink(0xc9cfe2))
    })
    return
  }
  frame(plan.x, plan.top, plan.w, plan.total, tint(0x0d1226, 226), tint(view.page == 'expert' ? 0xe8843c : 0x8fd06a, 255))
  icon(view.page, plan.x + 12, plan.top + 9)
  text(Text.translate('everlit.tier.' + view.page + '.ask'), plan.x + 54, plan.top + 20, 0xffdf9e)
  view.lines.rows.forEach(function (row) {
    var y = plan.top + 50 + row.y + lift
    g.fill(plan.x + 14, y + 3, plan.x + 17, y + 6, tint(row.last ? 0xe4604f : 0xffca77, 255))
    g.drawWordWrap(font, row.text, plan.x + 24, y, row.w, ink(row.last ? 0xf0a898 : 0xd7dcec))
  })
  plan.boxes.forEach(button)
}
