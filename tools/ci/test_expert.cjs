// 用实际注册的指令和开关函数核对权限、昼夜边界和幂等性。真正的关服重开由专服测。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const source = fs.readFileSync(path.resolve(__dirname, '../../pack/kubejs/server_scripts/everlit_expert.js'), 'utf8')
function instance({owner = true, op = false, now = 0, towers = [], stage = '', data = new Map()} = {}) {
  let enabled = 0
  const events = []
  const profile = {}
  const server = {
    persistentData: {getInt: k => data.get(k) || 0, putInt: (k, n) => data.set(k, n)},
    isSingleplayerOwner(p) { assert.equal(p, profile); return owner }
  }
  const player = {server, getGameProfile: () => profile, stages: {has: k => k === stage}, tell: k => events.push(k)}
  const src = {getPlayerOrException: () => player, hasPermission(n) { assert.equal(n, 2); return op }}
  const global = {
    everlitBeacon: {now: s => { assert.equal(s, server); return now }, load: () => towers},
    everlitDanger: {set(s, on) { assert.equal(s, server); assert.equal(on, true); enabled++ }}
  }
  const command = {}
  const literal = name => ({
    executes(fn) { command[name] = () => fn({getSource: () => src}); return this },
    then() { return this }
  })
  vm.runInNewContext(source, {
    global, Text: {translate: k => k},
    ServerEvents: {commandRegistry(fn) { fn({commands: {literal}, register() {}}) }}
  })
  const api = global.everlitExpert
  return {data, events, command, start: () => api.start(src), on: () => api.on(server), count: () => enabled}
}
for (const [config, reason] of [
  [{owner:false}, 'owner'], [{owner:false,now:24000}, 'owner'], [{now:24000}, 'late'],
  [{now:24001,op:true}, 'late'], [{towers:[{lit:false}]}, 'late'], [{stage:'everlit_lit_ch1'}, 'late'],
  [{stage:'everlit_lit_final'}, 'late']
]) {
  const x = instance(config)
  assert.equal(x.start(), reason)
  assert.equal(x.command.start(), 0)
  assert.deepEqual(x.events, ['everlit.expert.' + reason])
  assert.equal(x.on(), false)
  assert.equal(x.count(), 0)
  assert.equal(x.data.size, 0)
}
for (const config of [{now:23999}, {owner:false,op:true}]) {
  const x = instance(config)
  assert.equal(x.command.everlit_expert(), 0)
  assert.equal(x.start(), 'started')
  assert.equal(x.data.get('everlit_expert_rule'), 1)
  assert.equal(x.on(), true)
  assert.equal(x.start(), 'on')
  assert.equal(x.command.start(), 1)
  assert.equal(x.count(), 1)
  const restored = instance({data: new Map(x.data), now:24001, towers:[{}]})
  assert.equal(restored.on(), true)
  assert.equal(restored.start(), 'on')
  assert.equal(restored.count(), 0)
  assert.equal(instance().on(), false)
}
const fresh = instance()
assert.equal(fresh.command.start(), 1)
assert.equal(fresh.command.everlit_expert(), 1)
assert.deepEqual(fresh.events, ['everlit.expert.started', 'everlit.expert.on'])
assert.equal(fresh.count(), 1)
console.log('专家档开局权限、首日边界、灯塔和阶段拒收、重复开启与隔离通过')
