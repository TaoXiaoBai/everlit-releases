// 序章「醒火」手写片头。Forge 事件只在客户端注册，专服不解析游戏客户端类。
if (Platform.isClientEnvironment()) {
  everlitInstallOpening()
}

function everlitInstallOpening() {
  var Minecraft = Java.loadClass('net.minecraft.client.Minecraft')
  var Chat = Java.loadClass('net.minecraft.client.gui.screens.ChatScreen')
  var Resource = Java.loadClass('net.minecraft.resources.ResourceLocation')
  var Sounds = Java.loadClass('net.minecraft.sounds.SoundEvents')
  var RenderSystem = Java.loadClass('com.mojang.blaze3d.systems.RenderSystem')
  var atlas = new Resource('everlit', 'textures/gui/wake.png')
  var fx = new Resource('everlit', 'textures/gui/wake_fx.png')
  var scene = new Resource('everlit', 'textures/gui/wake_scene.png')
  // 暖光的叠加混合。这个方法有枚举和整数两套重载，传数字会被引擎当成枚举序号，直接让游戏崩溃，
  // 而且脚本里的 try 接不住。所以只传枚举本身。
  var glow = [Java.loadClass('com.mojang.blaze3d.platform.GlStateManager$SourceFactor').SRC_ALPHA,
    Java.loadClass('com.mojang.blaze3d.platform.GlStateManager$DestFactor').ONE]
  var state = null
  var duration = 9200
  // 后面要接难度选择时，标题在这时收起，画面停在亮着的灯塔上。
  var leave = 7500
  var hold = 7900

  global.everlitRequestOpening = function () {
    // 慢机器在接收地形时可能停留超过 30 秒。首帧之前不计时，退出世界和手动跳过仍会清空请求。
    state = { last: 0, elapsed: 0, lit: false, frames: 0, howl: false, again: 0, slow: 0, lastGap: 0 }
  }

  // none 没在放，play 正在放，hold 放完停在灯塔上等难度选择接手。
  global.everlitOpeningPhase = function () {
    return state == null || state.closing ? 'none' : state.hold ? 'hold' : 'play'
  }

  // 放到第几毫秒，没在放是 -1。只给自动测试截图用。
  global.everlitOpeningTime = function () {
    return state && state.frames ? state.elapsed : -1
  }

  // 难度选择借同一幅画作底。取走以后片头自己不再画。
  global.everlitOpeningTake = function () {
    var at = state && state.hold ? state.elapsed : hold
    state = null
    return at
  }

  // 选完以后合上幕，再回到世界。
  global.everlitOpeningClose = function (clock) {
    state = { last: 0, elapsed: 8230, lit: true, frames: 0, closing: true, clock: clock || 8230, slow: 0, lastGap: 0 }
  }

  // 界面里画停住的那一幕。
  global.everlitOpeningScene = function (g, width, height, clock) {
    everlitDrawOpening(g, atlas, width, height, Math.max(hold, clock), false, RenderSystem,
      { fx: fx, scene: scene, glow: glow, bare: true, open: true })
  }

  function end() {
    state = null
  }

  // 刚进世界时手常常还按在键上，头 0.7 秒不算。之后按两次才跳过，误碰一下不会错过片头。
  function input(event) {
    if (!state || event.getAction() != 1) return
    if (state.closing) return end()
    if (!state.frames || state.elapsed < 700 || state.hold) return
    if (state.again && state.elapsed - state.again < 2600) end()
    else state.again = state.elapsed
  }

  function render(event) {
    if (!state) return
    try {
      var mc = Minecraft.getInstance()
      var now = Date.now()
      // 等加载界面退出再计时。聊天框可以叠加，背包、死亡界面、受伤立即让出画面。
      if (mc.player == null || mc.level == null || (mc.screen != null && !(mc.screen instanceof Chat))) {
        if (state.frames || state.closing) end()
        return
      }
      if (!mc.player.isAlive() || mc.player.hurtTime > 0) return end()
      if (!state.frames) {
        state.english = String(mc.getLanguageManager().getSelected()) != 'zh_cn'
        if (!mc.getResourceManager().getResource(atlas).isPresent()) throw Error('wake.png')
        if (!mc.getResourceManager().getResource(fx).isPresent()) throw Error('wake_fx.png')
        if (!mc.getResourceManager().getResource(scene).isPresent()) throw Error('wake_scene.png')
      } else {
        // 只有上一帧也慢、这帧没有突然变长时，才按近期帧间隔放宽到最多 250 毫秒。
        // 单次加载停顿最多推进 100 毫秒，不能让这次停顿抬高自己的限额。
        var gap = Math.max(0, now - state.last)
        var steady = state.lastGap > 100 && gap <= 1.25 * state.lastGap
        state.lastGap = gap
        state.slow = 0.8 * state.slow + 0.2 * Math.min(gap, 250)
        var limit = steady ? Math.min(250, Math.max(100, 1.25 * state.slow)) : 100
        state.elapsed += Math.min(gap, limit)
      }
      state.last = now
      // 聊天框开着时不接手，照常放完。
      var next = !state.closing && mc.screen == null && global.everlitTierWaiting && global.everlitTierWaiting()
      if (next && !state.hold && state.elapsed >= hold && state.elapsed < 8230) {
        state.hold = true
        console.info('[everlit-opening] end frames=' + state.frames)
      }
      if (state.hold && !next) return end()
      if (state.elapsed >= duration && !state.hold) {
        if (!state.closing) console.info('[everlit-opening] end frames=' + state.frames)
        return end()
      }
      var g = event.getGuiGraphics()
      var mode = { fx: fx, scene: scene, glow: glow, bare: !!state.closing, open: !!state.hold,
        again: state.again > 0 && state.elapsed - state.again < 2600 }
      if (next) mode.leave = leave
      if (state.closing) mode.clock = state.clock + state.elapsed - 8230
      everlitDrawOpening(g, atlas, g.guiWidth(), g.guiHeight(), state.elapsed, state.english, RenderSystem, mode)
      state.frames++
      if (state.closing) return
      if (state.frames == 1) console.info('[everlit-opening] start')
      if (!state.howl && state.elapsed >= 1700) {
        state.howl = true
        if (state.elapsed < 3500) mc.player.playSound(Sounds.WOLF_HOWL, 0.16, 0.7)
      }
      if (!state.lit && state.elapsed >= 4850) {
        state.lit = true
        console.info('[everlit-opening] light')
        mc.player.playSound(Sounds.AMETHYST_BLOCK_CHIME, 0.85, 0.85)
        mc.player.playSound(Sounds.FIRECHARGE_USE, 0.36, 0.72)
        mc.player.playSound(Sounds.BEACON_ACTIVATE, 0.4, 0.8)
      }
    } catch (error) {
      end()
      console.error('[everlit-opening] error ' + error + ' ' + error.stack)
    }
  }

  // 刚进世界时“解锁了新配方”“达成进度”会一张张盖在画面右上角。先收着，回到世界两秒后再放出来。
  // 配方提示每解锁一次就新建一张，只留最后一张，其余的最多留四张。
  var held = []
  var hush = false
  var calm = 0
  var shown = 0

  // 给自动测试看的只读计数。
  global.everlitToasts = function () { return {held: held.length, shown: shown} }

  function busy() {
    return state != null || (global.everlitTierWaiting && (global.everlitTierWaiting() || global.everlitTierView() != null))
  }

  function toast(event) {
    if (!hush && !busy()) return
    event.setCanceled(true)
    var recipe = String(event.getToast()).indexOf('RecipeToast') >= 0
    if (recipe) held = held.filter(function (row) { return !row.recipe })
    held.push({recipe: recipe, toast: event.getToast()})
    if (held.length > 4) held.shift()
  }

  function release(event) {
    if (String(event.phase) != 'END' || (!hush && !held.length)) return
    var mc = Minecraft.getInstance()
    if (mc.player == null || mc.screen != null || busy()) {
      calm = 0
      return
    }
    if (++calm < 40) return
    var rows = held
    held = []
    hush = false
    calm = 0
    rows.forEach(function (row) { mc.getToasts().addToast(row.toast) })
    shown += rows.length
  }

  ForgeEvents.onEvent('net.minecraftforge.client.event.ToastAddEvent', toast)
  ForgeEvents.onEvent('net.minecraftforge.event.TickEvent$ClientTickEvent', release)
  ForgeEvents.onEvent('net.minecraftforge.client.event.ClientPlayerNetworkEvent$LoggingIn', function () {
    held = []
    hush = true
    calm = 0
  })
  ForgeEvents.onEvent('net.minecraftforge.client.event.RenderGuiEvent$Post', render)
  ForgeEvents.onEvent('net.minecraftforge.client.event.InputEvent$Key', input)
  ForgeEvents.onEvent('net.minecraftforge.client.event.InputEvent$MouseButton$Pre', input)
  ForgeEvents.onEvent('net.minecraftforge.client.event.ClientPlayerNetworkEvent$LoggingOut', function () {
    held = []
    end()
  })
}

// 以 480×240 为画幅，在任意 GUI 缩放下保持比例，不改变玩家镜头。
// atlas 是原画，只用里面的标题、字幕和跳过提示。mode.scene 是拆好层的背景，由 tools/everlit_opening_art.py 画出。
// mode 其余几项：fx 是第二句跳过提示那张图，glow 是暖光的混合方式；bare 不画标题、字幕和跳过提示；
// open 不合幕；leave 是标题提前收起的时刻；clock 是镜头、灯束和水光用的时间；again 表示已经按过一次跳过。
//
// 坐标以六十四分之一格为单位取整，再由 pose 缩到屏幕上。按界面的整数格取整会让慢慢移动的东西一跳一跳。
var EVERLIT_OPENING_UNIT = 64

function everlitDrawOpening(g, atlas, width, height, ms, english, renderSystem, mode) {
  // 快捷栏物品和聊天框已写入深度，片头要整体画在它们前面。
  var pose = g.pose()
  var s = Math.min(width / 480, height / 240)
  var ox = (width - 480 * s) / 2
  var oy = (height - 240 * s) / 2
  g.flush()
  pose.pushPose()
  try {
    pose.translate(ox, oy, 600)
    pose.scale(s / EVERLIT_OPENING_UNIT, s / EVERLIT_OPENING_UNIT, 1)
    everlitDrawOpeningFrame(g, atlas, ox / s, oy / s, ms, english, renderSystem, mode)
    g.flush()
  } finally {
    pose.popPose()
  }
}

// 背景分层，由远到近：图里的位置、大小、在画幅里的位置，和 tools/everlit_opening_art.py 的 LAYERS 是同一张表。
// 最后一项是远近，镜头推近和晃动时越近的动得越多。
var EVERLIT_OPENING_LAYERS = {
  sky: [0, 0, 480, 162, 0, 0, 0.12],
  cloud: [0, 164, 504, 70, -12, 80, 0.18],
  far: [0, 236, 480, 72, 0, 118, 0.26],
  near: [0, 310, 480, 56, 0, 134, 0.34],
  shore: [0, 368, 480, 90, 0, 150, 0.42],
  tower: [0, 460, 130, 152, 272, 44, 0.5],
  front: [0, 614, 480, 142, 0, 98, 1]
}

// 镜头。zoom 从 0 到 1 慢慢推近；clock 让画面推近以后还轻轻晃着，停在难度选择时也不是一张死图。
// 返回某一层里的一格落在画幅的哪里。晃动的幅度跟着 zoom 走，不会晃出边。
function everlitOpeningCamera(zoom, clock) {
  var panX = 5 * zoom * Math.sin(clock / 3900)
  var panY = 1.6 * zoom * Math.sin(clock / 2700 + 1)
  return function (name) {
    var depth = EVERLIT_OPENING_LAYERS[name][6]
    var k = 1 + 0.2 * depth * zoom
    var dx = 240 - 240 * k - panX * depth + (name == 'cloud' ? 9 * Math.sin(clock / 14000) : 0)
    var dy = 120 - 120 * k - panY * depth
    return {
      k: k,
      x: function (u) { return u * k + dx },
      y: function (v) { return v * k + dy }
    }
  }
}

// 对岸村子和灯塔自己的窗。每项是图集里的位置和大小，按离灯塔由近到远排，灯亮以后照这个顺序复明。
var EVERLIT_OPENING_WINDOWS = [
  [337, 108, 3, 5], [337, 126, 3, 5], [409, 172, 1, 2], [263, 173, 1, 2], [413, 173, 1, 2], [432, 177, 1, 2],
  [434, 177, 2, 1], [186, 174, 1, 2], [162, 173, 2, 1], [160, 173, 1, 2], [154, 173, 1, 2], [117, 174, 2, 1],
  [115, 175, 1, 1], [113, 172, 2, 1], [111, 172, 1, 2], [106, 169, 1, 1], [103, 173, 2, 1], [101, 173, 1, 2],
  [101, 177, 1, 2], [98, 172, 1, 2], [75, 173, 1, 2], [68, 177, 1, 2], [56, 171, 1, 2], [31, 176, 1, 2]
]
// 林子里的眼睛，位置按前景树的图算。
var EVERLIT_OPENING_EYES = [[17, 201], [452, 206], [49, 217], [474, 190], [30, 222], [434, 222]]
var EVERLIT_OPENING_STARS = [[31, 34], [66, 41], [118, 22], [152, 52], [190, 14], [222, 57], [250, 79], [262, 36],
  [291, 22], [305, 55], [362, 15], [449, 58], [461, 28], [88, 66]]
// 六团火种用六家行会的颜色，顺序是工匠、枢机、秘法、远征、丰饶、营造。
var EVERLIT_OPENING_GUILDS = [0xe8843c, 0x58c0f0, 0xb184f0, 0xe4604f, 0x8fd06a, 0xdcb078]

function everlitDrawOpeningFrame(g, atlas, sideX, sideY, ms, english, renderSystem, mode) {
  function ramp(a, b, time) {
    var v = Math.min(1, Math.max(0, ((time == null ? ms : time) - a) / (b - a)))
    return v * v * (3 - 2 * v)
  }
  // GuiGraphics.fill 收有符号的 ARGB。
  function tint(rgb, alpha) {
    return (Math.max(0, Math.min(255, Math.round(alpha))) << 24) | rgb
  }
  function unit(v) { return Math.round(v * EVERLIT_OPENING_UNIT) }
  function layer(tex, x, y, w, h, u, v, sw, sh, tw, th, add) {
    if (w <= 0 || h <= 0) return
    var left = unit(x)
    var top = unit(y)
    // fill 会重置混合状态，逐层开启，保留灯光渐变与半透明前景。
    renderSystem.enableBlend()
    try {
      renderSystem.defaultBlendFunc()
      // 暖光按叠加画，夜色只会被照亮，不会蒙上一层灰。
      if (add) renderSystem.blendFunc(mode.glow[0], mode.glow[1])
      g.blit(tex, left, top, unit(x + w) - left, unit(y + h) - top, u, v, sw, sh, tw, th)
    } finally {
      renderSystem.defaultBlendFunc()
      renderSystem.disableBlend()
    }
  }
  function light(x, y, w, h, u, v, sw, sh, alpha, add) {
    renderSystem.setShaderColor(1, 1, 1, Math.min(1, alpha))
    try {
      layer(mode.scene, x, y, w, h, u, v, sw, sh, 1536, 2304, add)
    } finally {
      renderSystem.setShaderColor(1, 1, 1, 1)
    }
  }
  // 太细的色块在小窗口里会漏画，至少留半格多一点。
  function box(x, y, w, h, color) {
    var left = unit(x)
    var top = unit(y)
    g.fill(left, top, left + Math.max(40, unit(w)), top + Math.max(40, unit(h)), color)
  }
  // 整个屏幕的一块，y 从画幅的 from 到 to。
  function veil(from, to, color) {
    g.fill(unit(-sideX - 1), unit(from), unit(481 + sideX), unit(to), color)
  }
  if (!mode.open && ms >= 8790) {
    veil(-sideY - 1, 241 + sideY, tint(0, 255 * (1 - ramp(8790, 9200))))
    return
  }
  var clock = mode.clock == null ? ms : mode.clock
  // 合幕固定从 8230 毫秒开始，镜头推近和晃动都要接着选档时的进度。
  var camera = everlitOpeningCamera(ramp(0, 8500, clock), clock)
  function plane(name) {
    var at = EVERLIT_OPENING_LAYERS[name]
    var seen = camera(name)
    layer(mode.scene, seen.x(at[4]), seen.y(at[5]), at[2] * seen.k, at[3] * seen.k,
      3 * at[0], 3 * at[1], 3 * at[2], 3 * at[3], 1536, 2304)
  }
  var tower = camera('tower')
  var lit = ramp(4770, 5060)
  var lampX = tower.x(338)
  var lampY = tower.y(84)
  veil(-sideY - 1, 241 + sideY, -16777216)
  plane('sky')
  plane('cloud')
  plane('far')
  plane('near')
  plane('shore')
  plane('tower')

  // 一整批色块合成一次提交，画面里的零碎再多也只占几次绘制。
  g.drawManaged(function () {
    everlitDrawOpeningNight(box, tint, ramp, camera, ms, clock)
  })
  g.drawManaged(function () {
    everlitDrawOpeningSparks(box, tint, ramp, lampX, lampY, ms)
  })
  if (lit > 0) {
    var swing = Math.cos((clock - 5060) / 1700)
    // 灯亮的一刻，暖光从塔顶一圈推开，压过夜色。之后随灯头转向微微起伏。
    var burst = ramp(4770, 4950) * (1 - ramp(4950, 5900))
    var toward = 1 - swing * swing
    var wave = 70 + 190 * ramp(4770, 5600) + 120 * burst + 14 * toward
    light(lampX - wave, lampY - wave, 2 * wave, 2 * wave, 786, 1380, 128, 128, lit * (0.4 + 0.5 * burst + 0.12 * toward), true)
    // 灯束。灯头转一圈，两道光一明一暗扫过水面，正对玩家时收拢。
    var power = ramp(5000, 5700) * (0.35 + 0.65 * Math.abs(swing)) * Math.min(1, 6 * Math.abs(swing))
    var reach = 270 * Math.abs(swing)
    for (var side = -1; side <= 1; side += 2) {
      var right = swing * side > 0
      light(right ? lampX + 6 : lampX - 6 - reach, lampY - 32, reach, 64, right ? 918 : 1174, 1380, right ? 256 : -256, 128,
        power * (side < 0 ? 0.8 : 1), true)
    }
    // 灯室里的光照着塔身的窗格画，跟塔一起动，只有明暗在跳。
    var r = 64 * tower.k
    light(lampX - r, lampY - r, 2 * r, 2 * r, 396, 1380, 384, 384, lit * (0.93 + 0.07 * Math.sin(clock / 135)))
    g.drawManaged(function () {
      everlitDrawOpeningGlow(box, tint, camera('shore'), lampX, lampY, lit, ms, clock)
    })
  }
  plane('front')
  g.drawManaged(function () {
    everlitDrawOpeningEyes(box, tint, camera('front'), ms)
  })
  // 各层都会画出画幅，上下左右的黑边最后盖。
  if (sideY > 0) {
    veil(-sideY - 1, 0, -16777216)
    veil(240, 241 + sideY, -16777216)
  }
  if (sideX > 0) {
    g.fill(unit(-sideX - 1), 0, 0, unit(240), -16777216)
    g.fill(unit(480), 0, unit(481 + sideX), unit(240), -16777216)
  }

  if (!mode.bare) {
    // 标题从中心展开，字幕与序章任务书对应。后面接难度选择时提前收起。
    var gone = mode.leave ? 1 - ramp(mode.leave, mode.leave + 360) : 1
    var reveal = Math.round(120 * ramp(5150, 6250) * gone)
    layer(atlas, 151 - reveal, 44, 2 * reveal, 100, (english ? 360 : 120) - reveal, 610, 2 * reveal, 100, 512, 1024)
    var line = ms < 2950 ? 0 : (ms < 5250 ? 2 : 4)
    var a0 = line == 0 ? 520 : (line == 2 ? 2950 : 5840)
    var a1 = line == 0 ? 2950 : (line == 2 ? 5250 : 8850)
    var h = Math.round(32 * ramp(a0, a0 + 360) * (1 - ramp(a1 - 220, a1)) * gone)
    layer(atlas, 20, 174 + 32 - h, 440, h, 0, 719 + (line + (english ? 1 : 0)) * 35, 440, h, 512, 1024)
    if (gone == 1) {
      if (mode.again) layer(mode.fx, 317, 210, 160, 22, 0, english ? 152 : 128, 160, 22, 256, 256)
      else layer(atlas, 317, 210, 160, 22, 0, 947 + (english ? 24 : 0), 160, 22, 512, 1024)
    }
  }
  // 黑场淡入、上下合幕，最后淡回玩家所在世界。
  var alpha = 255 * (1 - ramp(0, 560))
  if (alpha > 0.5) veil(-sideY - 1, 241 + sideY, tint(0, alpha))
  var shut = mode.open ? 0 : 120 * ramp(8230, 8790)
  if (shut > 0) {
    veil(-sideY - 1, shut, -16777216)
    veil(240 - shut, 241 + sideY, -16777216)
  }
}

// 夜色。灯亮以前越来越暗，对岸的窗一扇扇灭掉；灯亮以后由近到远重新亮起来。
function everlitDrawOpeningNight(box, tint, ramp, camera, ms, clock) {
  var sky = camera('sky')
  var shore = camera('shore')
  var tower = camera('tower')
  for (var i = 0; i < EVERLIT_OPENING_STARS.length; i++) {
    var star = EVERLIT_OPENING_STARS[i]
    var beat = Math.sin(clock / (310 + i * 41) + i * 2.1)
    if (beat < 0.35) continue
    var a = 150 * (beat - 0.35)
    box(sky.x(star[0] - 1), sky.y(star[1]), 3, 1, tint(0xdfe8ff, a))
    box(sky.x(star[0]), sky.y(star[1] - 1), 1, 3, tint(0xdfe8ff, a))
  }
  // 一颗流星，在第一句字幕的时候划过去。
  if (ms > 1750 && ms < 2450) {
    var fall = (ms - 1750) / 700
    for (var t = 0; t < 12; t++) {
      box(248 - 118 * fall + t * 2.4, 18 + 34 * fall - t * 0.7, 2.4, 1,
        tint(0xf4f1da, 210 * Math.sin(3.141592653589793 * fall) * (1 - t / 12)))
    }
  }
  var dark = ramp(700, 4300) * (1 - ramp(4800, 5900))
  if (dark > 0) box(-2, -2, 484, 244, tint(0x05081a, 118 * dark))
  for (var w = 0; w < EVERLIT_OPENING_WINDOWS.length; w++) {
    var win = EVERLIT_OPENING_WINDOWS[w]
    // 头两扇是灯塔自己的。
    var seen = w < 2 ? tower : shore
    // 远处先灭，灯塔自己的窗最后灭。
    var out = 3700 - w * 115
    var back = 5000 + w * 72
    if (ms < out || ms >= back) {
      if (ms < back) continue
      // 刚亮的窗多亮一下。
      var glow = 1 - Math.min(1, (ms - back) / 420)
      if (glow > 0) box(seen.x(win[0] - 1), seen.y(win[1] - 1), (win[2] + 2) * seen.k, (win[3] + 2) * seen.k, tint(0xffca77, 150 * glow))
      continue
    }
    box(seen.x(win[0]) - 0.2, seen.y(win[1]) - 0.2, win[2] * seen.k + 0.4, win[3] * seen.k + 0.4, tint(0x1d2338, 255))
  }
  // 水面上贴着几道薄雾。
  for (var f = 0; f < 5; f++) {
    var drift = Math.sin(clock / (2600 + f * 470) + f * 1.7) * 26
    box(shore.x(20 + f * 92 + drift), shore.y(184 + f * 9 % 30), 120, 2, tint(0x9fb0d8, 20))
  }
}

// 六团带拖尾的火种从林间飞到塔顶，各带自己行会的颜色。
function everlitDrawOpeningSparks(box, tint, ramp, lampX, lampY, ms) {
  for (var i = 0; i < 6; i++) {
    var originX = 42 + i * 78
    var start = 600 + i * 250
    if (ms < start || ms > 5000) continue
    var rgb = EVERLIT_OPENING_GUILDS[i]
    for (var j = 8; j >= 0; j--) {
      var t = ramp(start + 38 * j, 4800 + 38 * j)
      var x = originX + (lampX - originX) * t + 18 * Math.sin(6 * t + i) * (1 - t)
      var y = 218 + (lampY - 218) * t - (26 + i % 3 * 18) * Math.sin(3.141592653589793 * t) + 7 * Math.sin(i + 11 * t) * (1 - t)
      if (j == 0) {
        box(x - 4, y - 4, 10, 10, tint(rgb, 34))
        box(x - 2, y - 2, 6, 6, tint(rgb, 90))
        box(x, y, 2.4, 2.4, tint(0xfff0cf, 255))
      } else {
        box(x, y, 1.7, 1.7, tint(rgb, 190 - 20 * j))
      }
    }
  }
}

// 灯室冒出的火星，和塔脚下水面映着的灯。
function everlitDrawOpeningGlow(box, tint, shore, lampX, lampY, light, ms, clock) {
  for (var k = 0; k < 22; k++) {
    var life = (clock - 4770) / 1600
    var age = (life + k * 0.618) % 1
    var rise = Math.min(age, (ms - 4770) / 1600)
    box(lampX + Math.sin(k * 37 + age * 2) * rise * 54, lampY - rise * (45 + k % 6 * 5), 2 - age, 2 - age,
      tint(k % 3 ? 0xffb84f : 0xffe3a0, 200 * (1 - age)))
  }
  // 塔脚下的水面映着灯，越往下越碎。
  for (var a = 0; a < 15; a++) {
    var wide = (22 - a) * (0.75 + 0.25 * Math.sin(clock / 210 + a * 1.9)) * light
    var xx = lampX - wide / 2 + Math.sin(a * 12 + clock / 600) * (2 + a * 0.6)
    box(xx, shore.y(192.5 + a * 2.6), wide, 1, tint(a % 3 ? 0xffb765 : 0xffdf9e, (150 - 8 * a) * light))
  }
}

// 天黑以后，林子里有东西看着。灯一亮就都闭上了。
function everlitDrawOpeningEyes(box, tint, front, ms) {
  if (ms < 1300 || ms > 5200) return
  for (var i = 0; i < EVERLIT_OPENING_EYES.length; i++) {
    var born = 1350 + i * 420
    var shut = 4860 + i * 45
    if (ms < born || ms > shut + 120) continue
    var phase = (ms + i * 631) % 2100
    if (phase < 130) continue
    var eye = EVERLIT_OPENING_EYES[i]
    var x = front.x(eye[0])
    var y = front.y(eye[1])
    var open = Math.min(1, (ms - born) / 260) * (ms > shut ? 0.4 : 1)
    var rgb = i % 2 ? 0xe2604a : 0xf0d06a
    var gaze = Math.sin(ms / 900 + i) > 0.4 ? 0.8 : 0
    for (var n = 0; n < 2; n++) {
      box(x + n * 5 + gaze, y, 2, 1.6 * open, tint(rgb, 235 * open))
      box(x + n * 5 - 1 + gaze, y - 1, 4, 3.6, tint(rgb, 34 * open))
    }
  }
}
