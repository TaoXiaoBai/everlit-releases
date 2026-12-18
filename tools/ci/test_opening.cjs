// From the repository root: node tools/ci/test_opening.cjs
// Exercise the shipped event handlers with a controlled clock. Forge checks actual rendering.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const handlers = {}, marks = []
let now = 0
const mc = {
  level: {}, player: { isAlive: () => true, hurtTime: 0, playSound() {} },
  screen: {},
  getLanguageManager: () => ({getSelected: () => 'zh_cn'}),
  getResourceManager: () => ({getResource: () => ({isPresent: () => true})})
}
const ctx = {
  Platform: {isClientEnvironment: () => true}, global: {}, Date: {now: () => now},
  Java: {loadClass: name => name.endsWith('.Minecraft') ? {getInstance: () => mc} : class {}},
  ForgeEvents: {onEvent: (name, fn) => {handlers[name.split('.').pop()] = fn}},
  console: {info: msg => marks.push(msg), error: msg => assert.fail(msg)}
}
vm.runInNewContext(fs.readFileSync('pack/kubejs/startup_scripts/everlit_opening.js', 'utf8'), ctx)
ctx.everlitDrawOpening = () => {}
const draw = () => handlers['RenderGuiEvent$Post']({getGuiGraphics: () => ({guiWidth: () => 480, guiHeight: () => 240})})
ctx.global.everlitRequestOpening()
now += 45000
draw()
assert.deepEqual(marks, [])
mc.screen = null
draw()
now += 5000
draw()
now += 4500
draw()
assert.deepEqual(marks, ['[everlit-opening] start', '[everlit-opening] light', '[everlit-opening] end frames=2'])
for (const cancel of ['ClientPlayerNetworkEvent$LoggingOut', 'InputEvent$Key', 'InputEvent$MouseButton$Pre']) {
  ctx.global.everlitRequestOpening()
  handlers[cancel]({getAction: () => 1})
  draw()
  assert.equal(marks.length, 3, cancel)
}
console.log('Opening waits for first drawable frame and respects logout, key and mouse cancellation')

const elapsed = []
ctx.everlitDrawOpening = (g, atlas, w, h, ms) => elapsed.push(ms)
ctx.global.everlitRequestOpening()
draw()
now += 12000
draw()
now += 3100
draw()
assert.deepEqual(elapsed, [0, 6250])
assert.deepEqual(marks.slice(3), ['[everlit-opening] start', '[everlit-opening] light', '[everlit-opening] end frames=2'])

// Keep the real drawing function separate from the clock stub above.
const drawCtx = {Platform: {isClientEnvironment: () => false}}
vm.runInNewContext(fs.readFileSync('pack/kubejs/startup_scripts/everlit_opening.js', 'utf8'), drawCtx)
let depth = 0, active = false, blend = false, halo = 0
const pose = {
  pushPose() {assert.equal(depth, 0); depth++},
  translate(x, y, z) {assert.equal(depth, 1); assert(z > 200); active = true},
  popPose() {depth--; active = false}
}
const renderer = {
  enableBlend() {blend = true},
  defaultBlendFunc() {assert(blend)},
  disableBlend() {blend = false}
}
const gui = {
  pose: () => pose, flush() {},
  fill() {assert(active); blend = false},
  blit(atlas, x, y, w, h, u, v) {
    assert(active && blend)
    if (u === 0 && v === 480) halo++
  }
}
function frame(g, t, english) {
  drawCtx.everlitDrawOpening(g, {}, 550, 340, t, english, renderer)
}
for (const t of [0, 2500, 5500, 8000, 9100]) {
  frame(gui, t, false)
  frame(gui, t, true)
}
assert.equal(halo, 4)
assert.throws(() => frame({...gui, blit() {throw Error('test failure')}}, 6000, false), /test failure/)
assert.deepEqual([depth, active, blend], [0, false, false])
console.log('Opening draws above the HUD, blends atlas layers and restores state after errors')
