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
  var state = null
  var duration = 9200

  global.everlitRequestOpening = function () {
    // 慢机器在接收地形时可能停留超过 30 秒。首帧之前不计时，退出世界和手动跳过仍会清空请求。
    state = { last: 0, elapsed: 0, lit: false, frames: 0 }
  }

  function end() {
    state = null
  }

  function input(event) {
    if (state && event.getAction() == 1) end()
  }

  function render(event) {
    if (!state) return
    try {
      var mc = Minecraft.getInstance()
      var now = Date.now()
      // 等加载界面退出再计时。聊天框可以叠加，背包、死亡界面、受伤立即让出画面。
      if (mc.player == null || mc.level == null || (mc.screen != null && !(mc.screen instanceof Chat))) {
        if (state.frames) end()
        return
      }
      if (!mc.player.isAlive() || mc.player.hurtTime > 0) return end()
      if (!state.frames) {
        state.english = String(mc.getLanguageManager().getSelected()) != 'zh_cn'
        if (!mc.getResourceManager().getResource(atlas).isPresent()) throw Error('wake.png')
      } else {
        state.elapsed += Math.max(0, now - state.last)
      }
      state.last = now
      // 卡顿跨过整个亮灯段时，至少画一帧完整标题和灯光，再继续合幕。
      // 已显示过亮灯的正常播放不延时，按键或登出仍立即取消。
      if (!state.lit && state.elapsed >= 8230) state.elapsed = 6250
      if (state.elapsed >= duration) {
        console.info('[everlit-opening] end frames=' + state.frames)
        return end()
      }
      var g = event.getGuiGraphics()
      everlitDrawOpening(g, atlas, g.guiWidth(), g.guiHeight(), state.elapsed, state.english, RenderSystem)
      state.frames++
      if (state.frames == 1) console.info('[everlit-opening] start')
      if (!state.lit && state.elapsed >= 4850) {
        state.lit = true
        console.info('[everlit-opening] light')
        mc.player.playSound(Sounds.AMETHYST_BLOCK_CHIME, 0.85, 0.85)
        mc.player.playSound(Sounds.FIRECHARGE_USE, 0.36, 0.72)
      }
    } catch (error) {
      end()
      console.error('[everlit-opening] error ' + error + ' ' + error.stack)
    }
  }

  ForgeEvents.onEvent('net.minecraftforge.client.event.RenderGuiEvent$Post', render)
  ForgeEvents.onEvent('net.minecraftforge.client.event.InputEvent$Key', input)
  ForgeEvents.onEvent('net.minecraftforge.client.event.InputEvent$MouseButton$Pre', input)
  ForgeEvents.onEvent('net.minecraftforge.client.event.ClientPlayerNetworkEvent$LoggingOut', end)
}

// 图集 512×1024。以 480×240 为画幅，在任意 GUI 缩放下保持比例，不改变玩家镜头。
function everlitDrawOpening(g, atlas, width, height, ms, english, renderSystem) {
  // 快捷栏物品和聊天框已写入深度，片头要整体画在它们前面。
  var pose = g.pose()
  g.flush()
  pose.pushPose()
  try {
    pose.translate(0, 0, 600)
    everlitDrawOpeningFrame(g, atlas, width, height, ms, english, renderSystem)
    g.flush()
  } finally {
    pose.popPose()
  }
}

function everlitDrawOpeningFrame(g, atlas, width, height, ms, english, renderSystem) {
  function ramp(a, b) {
    var v = Math.min(1, Math.max(0, (ms - a) / (b - a)))
    return v * v * (3 - 2 * v)
  }
  var s = Math.min(width / 480, height / 240)
  var ox = (width - 480 * s) / 2
  var oy = (height - 240 * s) / 2
  function px(x) { return Math.round(ox + s * x) }
  function py(y) { return Math.round(oy + s * y) }
  function layer(x, y, w, h, u, v, sw, sh) {
    if (sw <= 0 || sh <= 0) return
    // fill 会重置混合状态，逐层开启，保留灯光渐变与半透明前景。
    renderSystem.enableBlend()
    try {
      renderSystem.defaultBlendFunc()
      g.blit(atlas, px(x), py(y), px(x+w)-px(x), py(y+h)-py(y), u, v, sw, sh, 512, 1024)
    } finally {
      renderSystem.disableBlend()
    }
  }
  // Rhino 向 GuiGraphics.fill 传有符号十进制 ARGB，明确区分坐标和颜色。
  function spark(x, y, r, color) {
    var size = Math.max(1, Math.round(s*r))
    var left = px(x)
    var top = py(y)
    if (!(left >= 0 && top >= 0 && size > 0 && color != 0)) {
      throw Error('spark ' + [x, y, r, color, size, left, top].join(','))
    }
    g.fill(left, top, left+size, top+size, color)
  }
  var zoom = ramp(0, 8500)
  var crop = Math.round(8*zoom)
  var light = ramp(4770, 5060)
  var lampX = (338-2*crop)*240/(240-2*crop)
  var lampY = (84-crop)*240/(240-2*crop)
  if (ms >= 8790) {
    g.fill(0,0,width,height,Math.round(255*(1-ramp(8790,9200)))<<24)
    return
  }
  g.fill(0, 0, width, height, -16777216)
  layer(0, 0, 480, 240, 2*crop, crop, 480-4*crop, 240-2*crop)
  // 六团带拖尾的火种从林间飞到塔顶。
  for (var i = 0; i < 6; i++) {
    var originX = 42 + i*78
    var start = 600 + i*250
    if (ms < start || ms > 5000) continue
    for (var j = 4; j >= 0; j--) {
      var t = ramp(start+45*j, 4800+45*j)
      var x = originX + (lampX-originX)*t + 18*Math.sin(6*t+i)*(1-t)
      var y = 218 + (lampY-218)*t - (26+i%3*18)*Math.sin(3.141592653589793*t) + 7*Math.sin(i+11*t)*(1-t)
      if (j == 0) spark(x-2,y-2,7,1442809890)
      spark(x,y,j ? 1.6 : 3,j ? 2063576389 : -7019)
    }
  }
  if (light > 0) {
    var r = (64 + 2*Math.sin(ms/135))*light
    layer(lampX-r,lampY-r,2*r,2*r,0,480,128,128)
    for (var k=0; k<22; k++) {
      var age = ((ms-4770)/1600 + k*0.618) % 1
      var rise = Math.min(age, (ms-4770)/1600)
      spark(lampX+Math.sin(k*37+age*2)*rise*54,lampY-rise*(45+k%6*5),2-age,2046806888)
    }
    for (var a=0; a<8; a++) {
      var xx = px(lampX + Math.sin(a*12+ms/600)*(3+a))
      var yy = py(196+a*2)
      g.fill(xx,yy,xx+Math.max(1,Math.round((14-a)*s*light)),yy+1,1912585576)
    }
  }
  var margin = Math.round(16*zoom)
  layer(0,0,480,240,2*margin,240+margin,480-4*margin,240-2*margin)
  // 标题从中心展开，字幕与序章任务书对应。
  var reveal = Math.round(120*ramp(5150,6250))
  layer(151-reveal,44,2*reveal,100,(english ? 360 : 120)-reveal,610,2*reveal,100)
  var line = ms < 2950 ? 0 : (ms < 5250 ? 2 : 4)
  var a0 = line == 0 ? 520 : (line == 2 ? 2950 : 5840)
  var a1 = line == 0 ? 2950 : (line == 2 ? 5250 : 8850)
  var h = Math.round(32*ramp(a0,a0+360)*(1-ramp(a1-220,a1)))
  layer(20,174+32-h,440,h,0,719+(line+(english ? 1 : 0))*35,440,h)
  layer(317,210,160,22,0,947+(english ? 24 : 0),160,22)
  // 黑场淡入、上下合幕，最后淡回玩家所在世界。
  var shut = Math.round(120*ramp(8230,8790))
  var alpha = Math.round(255*(1-ramp(0,560)))
  if (alpha>0) g.fill(0,0,width,height,alpha<<24)
  if (shut) {
    g.fill(0,0,width,py(shut),-16777216)
    g.fill(0,py(240-shut),width,height,-16777216)
  }
}
