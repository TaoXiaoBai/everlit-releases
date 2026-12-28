// 实际开关、指令与生成脚本。专服另用同一世界验证保存和机器出货。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const read = name => fs.readFileSync(path.resolve(__dirname, '../../' + name), 'utf8')
const source = read('pack/kubejs/server_scripts/everlit_expert.js')
const tierSource = read('pack/kubejs/server_scripts/everlit_tier.js')
const pack = 'everlit:artisan_expert'
const marker = 'everlit:expert_marker'
const key = 'everlit_expert_rule'
class List extends Array {
  static get [Symbol.species]() { return Array }
  constructor(values) { super(...values) }
  contains(x) { return this.includes(x) }
  add(x) { this.push(x) }
  remove(x) { if (this.includes(x)) this.splice(this.indexOf(x), 1) }
}
class Packs {
  constructor(yes, no) { this.getEnabled = () => yes; this.getDisabled = () => no }
}
class Config {
  constructor(packs, flags) { this.dataPacks = () => packs; this.enabledFeatures = () => flags }
}
// 使用和游戏同一套油耗计算，避免把预期值直接填给预览。
const rates = {global:{everlitCycle:{}}, JsonIO:{read:()=>null},
  BlockEvents:{placed(){},broken(){},rightClicked(){}}, ServerEvents:{tick(){}, commandRegistry(){}, loaded(){}, tags(){}}}
vm.runInNewContext(read('pack/kubejs/server_scripts/everlit_beacon.js'), rates)
vm.runInNewContext(source, rates)
function instance({owner = true, op = false, now = 0, towers = [], stage = '', data = new Map(),
  config = new Config(new Packs(new List(['vanilla','mod:keep']), new List([pack,'mod:off'])), {}),
  available = true} = {}) {
  let enabled = 0, loaded, active, tags
  const events = [], profile = {}, live = new List(config.dataPacks().getEnabled())
  const flags = config.enabledFeatures()
  const server = {
    persistentData: {getInt: k => data.get(k) || 0, putInt: (k, n) => data.set(k, n), contains: k => data.has(k)},
    isSingleplayerOwner(p) { assert.equal(p, profile); return owner },
    getPackRepository: () => ({isAvailable: id => available && id === pack, getSelectedIds: () => live}),
    getWorldData: () => ({getDataConfiguration: () => config, setDataConfiguration(c) { config = c }}),
    getRecipeManager: () => ({byKey: id => ({isPresent: () => String(id) ===
      (live.contains(pack) ? 'everlit:expert_kindling_t1' : 'everlit:kindling_artisan_t1')})}),
    getTickCount: () => 45
  }
  const classes = {
    'net.minecraft.resources.ResourceLocation': String, 'java.util.ArrayList': List,
    'net.minecraft.world.level.WorldDataConfiguration': Config, 'net.minecraft.world.level.DataPackConfig': Packs,
    'net.minecraftforge.server.ServerLifecycleHooks': {getCurrentServer: () => active}
  }
  const player = {server, getGameProfile: () => profile, stages: {has: k => k === stage}, tell: k => events.push(k)}
  const src = {getPlayerOrException: () => player, hasPermission(n) { assert.equal(n, 2); return op }}
  const global = {
    everlitBeacon: {now: s => { assert.equal(s, server); return now }, load: () => towers, fuelRate: rates.global.everlitBeacon.fuelRate,
      fuelMinutes: rates.global.everlitBeacon.fuelMinutes},
    everlitDanger: {set(s, on) { assert.equal(s, server); assert.equal(on, true); enabled++ }}
  }
  const command = {}
  const literal = name => ({
    executes(fn) { command[name] = () => fn({getSource: () => src}); return this },
    then() { return this }
  })
  // 时间窗口和互斥由总入口提供，两份脚本一起装。
  const none = () => {}
  const env = vm.createContext({global, Text: {translate: (k, ...args) => [k, ...args].join(' ')}, Java: {loadClass: k => classes[k]},
    ServerEvents: {loaded(fn) { loaded = fn },
      tags(kind, fn) { assert.equal(kind, 'item'); tags = fn },
      tick: none, commandRegistry(fn) { fn({commands: {literal}, register() {}}) }},
    PlayerEvents: {loggedIn: none}, NetworkEvents: {dataReceived: none}, FTBQuestsEvents: {completed: none}})
  vm.runInContext(tierSource, env)
  vm.runInContext(source, env)
  const api = global.everlitExpert
  loaded({server})
  return {data, events, command, start: () => api.start(src), on: () => api.on(server), count: () => enabled,
    pending: () => api.pending(server), config: () => config, live, flags,
    saveAfterReload(c) { config = c; assert.equal(api.save(server), true) },
    indexReset(tick) {
      active = tick === null ? null : {...server, getTickCount: () => tick}
      const reset = []
      tags({removeAll: id => reset.push(id)})
      return reset
    },
    recipes(selected, reload = false) {
      active = reload ? server : null
      let deletes = 0
      const result = api.recipes({
        forEachRecipe(query, fn) {
          assert.equal(query.id, marker)
          if (selected) fn({getId: () => marker})
        },
        remove(query) { assert.equal(query.id, marker); deletes++ }
      })
      assert.equal(deletes, Number(selected))
      return result
    }
  }
}
// 查询只读，能开时才给出锁定入口。重进前后的状态要对普通队员可见。
function preview(x, result, lines) {
  const before = x.config(), data = [...x.data], live = [...x.live], calls = x.count()
  const selected = [...before.dataPacks().getEnabled()], disabled = [...before.dataPacks().getDisabled()]
  const start = x.events.length
  assert.equal(x.command.everlit_expert(), result)
  assert.deepEqual(x.events.slice(start), lines.map(s => 'everlit.expert.' + s))
  assert.equal(x.config(), before)
  assert.deepEqual([...before.dataPacks().getEnabled()], selected)
  assert.deepEqual([...before.dataPacks().getDisabled()], disabled)
  assert.deepEqual([...x.data], data)
  assert.deepEqual([...x.live], live)
  assert.equal(x.count(), calls)
}
for (const [opts, reason] of [
  [{}, 'ready'], [{owner:false,op:true,now:23999}, 'ready'],
  [{owner:false}, 'owner'], [{now:24000}, 'late'], [{towers:[{lit:false}]}, 'late'],
  [{stage:'everlit_lit_ch1'}, 'late'], [{stage:'everlit_lit_final'}, 'late'], [{available:false}, 'unavailable']
]) {
  const x = instance(opts)
  for (let i = 0; i < 2; i++) preview(x, 0, ['off', 'line', 'threat', 'fuel 10 10', reason])
  assert.equal(x.config().dataPacks().getEnabled().contains(pack), false)
  assert.equal(x.data.size, 0)
  assert.equal(x.start(), reason === 'ready' ? 'started' : reason)
}
for (const [cycle, expected] of [[0,'10 10'], [1,'5 10'], [2,'10 5']]) {
  const x = instance({data:new Map([['everlit_cycle_rule',cycle]])})
  preview(x, 0, ['off', 'line', 'threat', 'fuel ' + expected, 'ready'])
  assert.equal(x.command.start(), 1)
  preview(x, 1, ['pending'])
  const guest = instance({owner:false,config:x.config(),data:new Map(x.data),now:24010})
  preview(guest, 1, ['on', 'fuel ' + expected])
  assert.equal(guest.start(), 'owner')
}

for (const [config, reason] of [
  [{owner:false}, 'owner'], [{owner:false,now:24000}, 'owner'], [{now:24000}, 'late'],
  [{now:24001,op:true}, 'late'], [{towers:[{lit:false}]}, 'late'], [{stage:'everlit_lit_ch1'}, 'late'],
  [{stage:'everlit_lit_final'}, 'late'], [{available:false}, 'unavailable']
]) {
  const x = instance(config)
  assert.equal(x.start(), reason)
  assert.equal(x.command.start(), 0)
  assert.deepEqual(x.events, ['everlit.expert.' + reason])
  assert.equal(x.on(), false)
  assert.equal(x.pending(), false)
  assert.equal(x.config().dataPacks().getEnabled().contains(pack), false)
  assert.equal(x.count(), 0)
  assert.equal(x.data.size, 0)
}
for (const config of [{now:23999}, {owner:false,op:true}]) {
  const x = instance(config)
  const old = x.config()
  assert.deepEqual(x.indexReset(50), [])
  assert.equal(x.command.everlit_expert(), 0)
  assert.equal(x.start(), 'started')
  assert.equal(x.data.get(key), 2)
  assert.equal(x.on(), false)
  assert.equal(x.pending(), true)
  assert.equal(x.start(), 'pending')
  assert.equal(x.command.start(), 1)
  assert.equal(x.count(), 0)
  assert.equal(x.live.contains(pack), false)
  assert.equal(old.dataPacks().getEnabled().contains(pack), false)
  assert.equal(old.dataPacks().getDisabled().contains(pack), true)
  assert.deepEqual(x.indexReset(50), ['everlit:active_expert_parts'])
  assert.deepEqual(x.indexReset(null), [])
  assert.deepEqual(x.indexReset(0), [])
  assert.equal(x.recipes(true, true), false)
  x.saveAfterReload(old)
  assert.deepEqual([...x.config().dataPacks().getEnabled()], ['vanilla', 'mod:keep', pack])
  assert.deepEqual([...x.config().dataPacks().getDisabled()], ['mod:off'])
  assert.equal(x.config().enabledFeatures(), x.flags)
  const restored = instance({config:x.config(), data: new Map(x.data), now:24001, towers:[{}]})
  assert.equal(restored.live.contains(pack), true)
  assert.deepEqual(restored.indexReset(50), [])
  assert.equal(restored.recipes(true), true)
  assert.equal(restored.recipes(false, true), true)
  assert.equal(restored.on(), true)
  assert.equal(restored.pending(), false)
  assert.equal(restored.start(), 'on')
  assert.equal(restored.command.start(), 1)
  assert.equal(restored.count(), 1)
  assert.equal(restored.data.get(key), 1)
  assert.equal(instance().on(), false)
}
const fresh = instance()
assert.equal(fresh.command.start(), 1)
assert.equal(fresh.command.everlit_expert(), 1)
assert.deepEqual(fresh.events, ['everlit.expert.started', 'everlit.expert.pending'])
assert.equal(fresh.count(), 0)
const restored = instance({data: new Map([[key, 1]])})
assert.equal(restored.pending(), true)
assert.equal(restored.config().dataPacks().getEnabled().contains(pack), true)
console.log('专家档开局权限、首日边界、灯塔、阶段、待重启、重载、重新入档和重复开启通过')
