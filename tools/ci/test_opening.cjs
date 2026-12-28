// From the repository root: node tools/ci/test_opening.cjs
// Exercise the shipped event handlers with a controlled clock. Forge checks actual rendering.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const source = fs.readFileSync('pack/kubejs/startup_scripts/everlit_opening.js', 'utf8')
const handlers = {}, marks = [], sounds = []
let now = 0
const mc = {
  level: {}, player: {isAlive: () => true, hurtTime: 0, playSound(sound) { sounds.push(sound) }},
  screen: {},
  getLanguageManager: () => ({getSelected: () => 'zh_cn'}),
  getResourceManager: () => ({getResource: () => ({isPresent: () => true})})
}
class Chat {}
const ctx = {
  Platform: {isClientEnvironment: () => true}, global: {}, Date: {now: () => now},
  Java: {loadClass: name => name.endsWith('.Minecraft') ? {getInstance: () => mc} :
    name.endsWith('.ChatScreen') ? Chat :
    name.endsWith('$SourceFactor') ? {SRC_ALPHA: 'src'} : name.endsWith('$DestFactor') ? {ONE: 'one'} :
    name.endsWith('.SoundEvents') ? {WOLF_HOWL: 'howl', AMETHYST_BLOCK_CHIME: 'chime', FIRECHARGE_USE: 'fire', BEACON_ACTIVATE: 'beacon'} :
    class {}},
  ForgeEvents: {onEvent: (name, fn) => {handlers[name.split('.').pop()] = fn}},
  console: {info: msg => marks.push(msg), error: msg => assert.fail(msg)}
}
vm.runInNewContext(source, ctx)
const seen = []
ctx.everlitDrawOpening = (g, atlas, w, h, ms, english, rs, mode) => seen.push({ms, mode})
const draw = () => handlers['RenderGuiEvent$Post']({getGuiGraphics: () => ({guiWidth: () => 480, guiHeight: () => 240})})
const phase = () => ctx.global.everlitOpeningPhase()
const step = ms => { now += ms; draw() }
// 一帧最多走 0.1 秒，长时间要一帧一帧地放。
const play = ms => { for (; ms > 0; ms -= 100) step(Math.min(100, ms)) }
const press = (name, action = 1) => handlers[name]({getAction: () => action})
assert.equal(phase(), 'none')
ctx.global.everlitRequestOpening()
assert.equal(phase(), 'play')
step(45000)
assert.deepEqual(marks, [])
mc.screen = null
draw()
play(9200)
assert.deepEqual(marks, ['[everlit-opening] start', '[everlit-opening] light', '[everlit-opening] end frames=92'])
assert.deepEqual(sounds, ['howl', 'chime', 'fire', 'beacon'])
assert.equal(phase(), 'none')

// 登出立刻清空。按键：头 0.7 秒不算，长按的重复不算，隔太久的两下不算，连按两下才跳过。
ctx.global.everlitRequestOpening()
draw()
handlers['ClientPlayerNetworkEvent$LoggingOut']()
assert.equal(phase(), 'none')
for (const key of ['InputEvent$Key', 'InputEvent$MouseButton$Pre']) {
  ctx.global.everlitRequestOpening()
  press(key)
  press(key)
  assert.equal(phase(), 'play', '首帧之前的按键不算')
  draw()
  play(300)
  press(key)
  press(key)
  assert.equal(phase(), 'play', '刚进世界时按着的键不算')
  play(700)
  press(key, 2)
  press(key, 0)
  press(key)
  assert.equal(phase(), 'play')
  draw()
  assert.equal(seen.at(-1).mode.again, true, '第一下以后提示再按一次')
  play(2700)
  assert.equal(seen.at(-1).mode.again, false)
  press(key)
  assert.equal(phase(), 'play', '隔太久的第二下重新算第一下')
  step(100)
  press(key)
  assert.equal(phase(), 'none', key)
}
marks.length = seen.length = 0
console.log('片头等首帧、误碰不跳过、连按两次跳过、登出清空通过')

// 停顿多久都只往前走一小步，画面不会跳过去一截。一直很慢的机器放宽到四分之一秒一帧，不会拖得太久。
ctx.global.everlitRequestOpening()
draw()
for (let i = 0; i < 60; i++) step(16)
step(12000)
step(16)
assert.deepEqual(seen.slice(-3).map(row => row.ms), [960, 1060, 1076])
play(9000)
assert.equal(phase(), 'none')
// 中低帧率也会遇到单独的加载停顿。恢复的第一帧不能按这次停顿本身放宽限额。
for (const gap of [50, 100, 200, 500]) {
  marks.length = seen.length = sounds.length = 0
  ctx.global.everlitRequestOpening()
  draw()
  for (let i = 0; i < 12; i++) step(gap)
  const at = seen.at(-1).ms
  step(12000)
  step(16)
  assert.deepEqual(seen.slice(-2).map(row => row.ms), [at + 100, at + 116], gap + ' 毫秒一帧后出现停顿')
  play(9200)
  assert.equal(phase(), 'none')
  assert.deepEqual(sounds, ['howl', 'chime', 'fire', 'beacon'])
}
for (const gap of [200, 500]) {
  marks.length = seen.length = 0
  ctx.global.everlitRequestOpening()
  draw()
  for (let i = 0; i < 60; i++) step(gap)
  assert.deepEqual(marks.length, 3)
  assert(seen.length < 52, '慢机器放完用了 ' + seen.length + ' 帧')
  for (let i = 1; i < seen.length; i++) assert(seen[i].ms - seen[i - 1].ms <= 250.001)
}

// 后面要选难度：标题提前收起，停在灯塔上等界面接手，结束只记一次。
marks.length = seen.length = 0
let wait = true
ctx.global.everlitTierWaiting = () => wait
ctx.global.everlitRequestOpening()
draw()
play(7950)
assert.equal(phase(), 'hold')
assert.equal(seen.at(-1).mode.open, true)
assert.equal(seen.at(-1).mode.leave, 7500)
assert(seen.every(row => row.mode.glow[0] === 'src' && row.mode.glow[1] === 'one'))
play(4000)
assert.equal(phase(), 'hold', '界面没打开就一直停着')
press('InputEvent$Key')
press('InputEvent$Key')
assert.equal(phase(), 'hold', '停住以后按键不再跳过')
assert.equal(ctx.global.everlitOpeningTake(), 11950)
assert.equal(phase(), 'none')
assert.deepEqual(marks, ['[everlit-opening] start', '[everlit-opening] light', '[everlit-opening] end frames=79'])
// 没有片头直接打开时，底图从停住的那一刻画起。
assert.equal(ctx.global.everlitOpeningTake(), 7900)

// 聊天框开着时不接手，照常合幕。
marks.length = seen.length = 0
mc.screen = new Chat()
ctx.global.everlitRequestOpening()
draw()
play(8000)
assert.equal(phase(), 'play')
assert.equal(seen.at(-1).mode.leave, undefined)
play(1300)
assert.deepEqual([phase(), marks.at(-1)], ['none', '[everlit-opening] end frames=92'])

// 选完以后合幕：不再出标题，不记日志，灯束接着原来的角度转，按一下就跳过。
mc.screen = null
wait = false
marks.length = seen.length = 0
ctx.global.everlitOpeningClose(20000)
assert.equal(phase(), 'none')
draw()
step(100)
assert.deepEqual(seen.map(row => [row.ms, row.mode.clock, row.mode.bare, row.mode.open]),
  [[8230, 20000, true, false], [8330, 20100, true, false]])
play(1000)
assert.equal(seen.at(-1).ms, 9130)
assert.equal(phase(), 'none')
seen.length = 0
ctx.global.everlitOpeningClose(20000)
draw()
press('InputEvent$Key')
draw()
assert.deepEqual([seen.length, marks.length], [1, 0])
console.log('片头停住交给难度选择、聊天时不交、选完合幕通过')

// 刚进世界的提示先收着：片头和难度选择都结束、没有界面、稳两秒以后再放，配方提示只留一张。
{
  const shown = []
  mc.getToasts = () => ({addToast(t) { if (!toast(t)) shown.push(t.name) }})
  const toast = t => { let stop = false; handlers.ToastAddEvent({getToast: () => t, setCanceled(v) { stop = v }}); return stop }
  const make = (kind, name) => ({name, toString: () => `net.minecraft.client.gui.components.toasts.${kind}@1f`})
  const tick = n => { for (let i = 0; i < n; i++) handlers['TickEvent$ClientTickEvent']({phase: 'END'}) }
  let view = null
  ctx.global.everlitTierView = () => view
  assert.equal(toast(make('AdvancementToast', '平时')), false)
  handlers['ClientPlayerNetworkEvent$LoggingIn']()
  mc.screen = {}
  assert.equal(toast(make('RecipeToast', '配方一')), true)
  assert.equal(toast(make('RecipeToast', '配方二')), true)
  for (const n of [1, 2, 3, 4]) assert.equal(toast(make('AdvancementToast', '进度' + n)), true)
  tick(100)
  mc.screen = null
  ctx.global.everlitRequestOpening()
  tick(100)
  handlers['ClientPlayerNetworkEvent$LoggingOut']()
  assert.deepEqual(shown, [])
  tick(100)
  assert.deepEqual(shown, [], '退出世界时丢掉没放的')
  handlers['ClientPlayerNetworkEvent$LoggingIn']()
  toast(make('RecipeToast', '配方一'))
  toast(make('AdvancementToast', '进度'))
  toast(make('RecipeToast', '配方二'))
  view = {}
  tick(100)
  wait = true
  view = null
  tick(100)
  wait = false
  tick(39)
  assert.deepEqual(shown, [])
  tick(1)
  assert.deepEqual(shown, ['进度', '配方二'])
  assert.equal(toast(make('AdvancementToast', '之后')), false)
}
console.log('进世界时的提示不盖住片头和选择界面')

// Keep the real drawing function separate from the clock stub above.
const drawCtx = {Platform: {isClientEnvironment: () => false}, Math: Object.create(Math)}
// 包里这版 Rhino 的 Math 没有常数。
for (const name of ['E', 'PI', 'LN10', 'LN2', 'LOG2E', 'LOG10E', 'SQRT1_2', 'SQRT2']) {
  Object.defineProperty(drawCtx.Math, name, {value: undefined})
}
vm.runInNewContext(source, drawCtx)
const atlas = {name: 'wake'}, fx = {name: 'fx'}, scene = {name: 'scene'}, glow = [{name: 'SRC_ALPHA'}, {name: 'ONE'}]
let depth = 0, active = false, blend = false, batch = 0, halo = 0, title = 0, words = 0, again = 0, tint = 1
let area = [], quads = [], place = [0, 0, 1], additive = false
const pose = {
  pushPose() {assert.equal(depth, 0); depth++},
  translate(x, y, z) {assert.equal(depth, 1); assert(z > 200); active = true; place = [x, y, 1]},
  scale(x, y, z) {assert.equal(x, y); assert.equal(z, 1); place[2] = x},
  popPose() {depth--; active = false}
}
const renderer = {
  enableBlend() {blend = true},
  defaultBlendFunc() {additive = false},
  // 传数字会命中枚举那套重载，游戏当场崩溃。只收枚举对象。
  blendFunc(from, to) {assert.deepEqual([from, to], glow); additive = true},
  setShaderColor(r, g, b, a) {tint = a},
  disableBlend() {blend = false}
}
const gui = {
  pose: () => pose, flush() {},
  drawManaged(run) {assert.equal(batch, 0); batch++; run(); batch--},
  fill(a, b, c, d, color) {
    assert(active)
    for (const value of [a, b, c, d]) assert(Number.isInteger(value), '坐标不是整数')
    assert(c >= a && d >= b, '色块反了')
    assert.equal(color, color | 0, '颜色要是有符号整数')
    blend = false
    const at = (v, i) => Math.round((place[i % 2] + v * place[2]) * 1000) / 1000
    area.push([...[a, b, c, d].map(at), color])
  },
  blit(tex, x, y, w, h, u, v, sw, sh, tw, th) {
    assert(active && blend && batch === 0)
    assert.deepEqual([tw, th], tex === fx ? [256, 256] : tex === scene ? [1536, 2304] : [512, 1024])
    for (const value of [x, y, w, h, u, v, sw, sh]) assert(Number.isInteger(value), '坐标不是整数')
    assert(w > 0 && h > 0 && sh > 0)
    assert(Math.min(u, u + sw) >= 0 && v >= 0 && Math.max(u, u + sw) <= tw && v + sh <= th, '取图出界')
    if (tex === scene) quads.push({v, u, x: x / 64, y: y / 64, w: w / 64, h: h / 64, sw, sh, tint, additive})
    if (tex === scene && u === 396) halo++
    if (tex === atlas && v === 610 && sw > 0) title++
    if (tex === atlas && v >= 719) words++
    if (tex === fx && v >= 128) again++
  }
}
function frame(g, t, english, mode, w = 550, h = 340) {
  area = []
  quads = []
  drawCtx.everlitDrawOpening(g, atlas, w, h, t, english, renderer, {glow, fx, scene, ...mode})
  assert.deepEqual([depth, active, blend, batch, tint, additive], [0, false, false, 0, 1, false])
}
for (const t of [0, 2500, 5500, 8000, 9100]) for (const english of [false, true]) frame(gui, t, english)
assert.equal(halo, 4)
for (let t = 0; t <= 9200; t += 37) for (const [w, h] of [[320, 240], [480, 270], [960, 540]]) frame(gui, t, false, {}, w, h)
assert(title > 0 && words > 0 && again === 0)
frame(gui, 2000, false, {again: true})
frame(gui, 2000, true, {again: true})
assert.equal(again, 2)
title = words = halo = 0
for (let t = 7900; t < 60000; t += 977) frame(gui, t, false, {bare: true, open: true})
assert.deepEqual([title, words], [0, 0], '停住的画面不带标题、字幕和跳过提示')
assert(halo > 0)
// 上下黑边在 16:9 里始终是黑的，暖光不能溢出来。
const covers = (x0, y0, x1, y1) => area.slice(-3).some(row => row[0] <= x0 && row[1] <= y0 && row[2] >= x1 && row[3] >= y1 &&
  row[4] === -16777216)
frame(gui, 7000, false, {}, 480, 270)
assert(covers(0, 0, 480, 15) && covers(0, 255, 480, 270))
frame(gui, 7000, false, {}, 640, 240)
assert(covers(0, 0, 80, 240) && covers(560, 0, 640, 240))

// 正转和反转各取一帧。两道灯束取同一段渐变，方向相反，暖光和灯束均采用叠加混合。
for (const t of [6000, 10000]) {
  frame(gui, t, false, {bare: true, open: true})
  const rays = quads.filter(q => Math.abs(q.sw) === 256)
  const warm = quads.find(q => q.u === 786)
  assert.deepEqual(rays.map(q => q.sw).sort((a, b) => a - b), [-256, 256])
  for (const q of [warm, ...rays]) assert(q && q.tint > 0 && q.additive)
  for (const q of rays) assert.deepEqual([Math.min(q.u, q.u + q.sw), q.v, q.sh], [918, 1380, 128])
  assert(rays.find(q => q.sw < 0).x < rays.find(q => q.sw > 0).x)
}

// 点选前后，时钟相同就要画在同一处。既测刚弹出就选，也测推近结束后再选。
for (const clock of [7900, 8000, 8500, 20000]) {
  frame(gui, clock, false, {bare: true, open: true})
  const previous = quads
  frame(gui, 8230, false, {bare: true, clock})
  assert.deepEqual(quads, previous, '选档后合幕第一帧跳动，镜头时间 ' + clock)
}

// 背景分层：脚本里的表和画图工具里的是同一张，图的大小和线性采样的开关都在。
const layers = drawCtx.EVERLIT_OPENING_LAYERS
{
  const art = fs.readFileSync('tools/everlit_opening_art.py', 'utf8')
  const table = [...art.matchAll(/^    "(\w+)": \(\((\d+), (\d+)\), \((\d+), (\d+)\), \((-?\d+), (-?\d+)\)\),$/gm)]
  assert.deepEqual(table.map(row => [row[1], ...row.slice(2).map(Number)]),
    Object.entries(layers).map(([name, row]) => [name, ...Array.from(row).slice(0, 6)]))
  const file = 'pack/kubejs/assets/everlit/textures/gui/wake_scene.png'
  const head = fs.readFileSync(file).subarray(16, 24)
  assert.deepEqual([head.readUInt32BE(0), head.readUInt32BE(4)], [1536, 2304])
  assert.deepEqual(JSON.parse(fs.readFileSync(file + '.mcmeta', 'utf8')), {texture: {blur: true, clamp: true}})
}

// 镜头要一直在动，不能停几十帧再跳一格。按 60 帧量每一层两边的位置，再看有没有露出画幅外的空白。
{
  const last = {}, still = {}, most = {}
  const look = (t, mode) => {
    frame(gui, t, false, mode, 480, 270)
    const planes = {}
    for (const [name, row] of Object.entries(layers)) {
      const q = quads.find(o => o.u === 3 * row[0] && o.v === 3 * row[1])
      assert(q, name)
      planes[name] = q
      if (t === 0) assert.deepEqual([q.x, q.y, q.w, q.h], [row[4], row[5], row[2], row[3]], name)
      if (name !== 'tower') assert(q.x <= 0 && q.x + q.w >= 480, `${name} 在 ${t} 毫秒露出左右的空白`)
      if (name === 'sky') assert(q.y <= 0)
      if (name === 'shore' || name === 'front') assert(q.y + q.h >= 240, `${name} 在 ${t} 毫秒露出底下的空白`)
      if (last[name]) {
        const moved = Math.max(Math.abs(q.x - last[name].x), Math.abs(q.x + q.w - last[name].x - last[name].w))
        const vertical = Math.max(Math.abs(q.y - last[name].y), Math.abs(q.y + q.h - last[name].y - last[name].h))
        most[name] = Math.max(most[name] || 0, moved, vertical)
        still[name] = moved > 0 ? 0 : (still[name] || 0) + 1
        // 开头和转向的一瞬间会慢到看不出来，其余时候不能连着停。
        if (t > 1500 && t < 7900) assert(still[name] <= 12, `${name} 在 ${t} 毫秒停住不动`)
      }
      last[name] = q
    }
    // 原画中远山从第 149 行、对岸从第 178 行起整行不透明。只核对外框会漏掉层间的空隙。
    const {sky, far, shore} = planes
    assert(sky.y + sky.h >= far.y + (149 - layers.far[5]) * far.h / layers.far[3], '天空和远山之间露边')
    assert(far.y + far.h >= shore.y + (178 - layers.shore[5]) * shore.h / layers.shore[3], '远山和对岸之间露边')
  }
  for (let i = 0; i * 1000 / 60 < 8790; i++) look(i * 1000 / 60, {})
  for (const [name, value] of Object.entries(most)) assert(value < 0.25, `${name} 一帧跳了 ${value} 格`)
  assert(most.front > 2 * most.sky, '近处要比远处动得多')
  // 停在难度选择时还在轻轻晃，晃多久都不露边。
  for (let t = 7900; t < 200000; t += 211) look(t, {bare: true, open: true})
}
console.log('背景分层连续移动，每帧不到四分之一格，任何时候都不露边')
assert.throws(() => frame({...gui, blit() {throw Error('test failure')}}, 6000, false), /test failure/)
assert.deepEqual([depth, active, blend], [0, false, false])
batch = 0
console.log('Opening draws above the HUD, blends atlas layers and restores state after errors')
