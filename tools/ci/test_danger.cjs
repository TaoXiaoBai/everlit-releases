// Script-level checks only. The dedicated server exercises Forge and saves the world switch.
const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const read = file => fs.readFileSync('pack/kubejs/' + file, 'utf8')
const tags = JSON.parse(read('data/everlit/tags/entity_types/danger_exempt.json')).values
const marks = fs.readFileSync('design/sheets/loot.csv', 'utf8').trim().split(/\r?\n/).slice(1)
for (const row of marks) assert.ok(tags.includes(row.split(',')[0]), row)
for (const tag of ['#forge:bosses', '#c:bosses', '#twilightforest:bosses', '#the_bumblezone:bosses']) {
  assert.ok(tags.some(v => v.id === tag && v.required === false))
}
const types = {
  ForgeRegistries: {ENTITY_TYPES: {
    getValue: key => key.value,
    tags: () => ({createTagKey: k => k.value, getTag: key => {
      assert.equal(key, 'everlit:danger_exempt')
      return {contains: v => tags.includes(v)}
    }})
  }},
  ResourceLocation: class {constructor(value) {this.value = value}},
  Attributes: {MAX_HEALTH: 'health', ATTACK_DAMAGE: 'attack'},
  AttributeModifier: class {constructor(id, name, amount, op) {
    assert.equal(op, 'multiply'); Object.assign(this, {id, amount})
  }},
  'AttributeModifier$Operation': {MULTIPLY_TOTAL: 'multiply'},
  UUID: {fromString: s => s}
}
const c = vm.createContext({global: {}, Java: {loadClass: name => types[name.split('.').pop()]},
  ForgeEvents: {onEvent() {}}, ServerEvents: {commandRegistry() {}}})
vm.runInContext(read('startup_scripts/everlit_forge_hooks.js'), c)
vm.runInContext(read('server_scripts/everlit_danger.js'), c)
const mode = c.global.everlitDanger
const source = (permission, player) => ({
  hasPermission: p => permission >= p, getPlayer: () => player && {getGameProfile: () => player},
  getServer: () => ({isSingleplayerOwner: p => p === 'owner'})
})
assert.ok(c.everlitDangerCanSet(source(2, null)))
assert.ok(c.everlitDangerCanSet(source(0, 'owner')))
assert.ok(!c.everlitDangerCanSet(source(1, 'guest')))
assert.ok(!c.everlitDangerCanSet(source(0, null)))
assert.equal(mode.chapter('minecraft:overworld'), 1)
assert.equal(mode.chapter('the_bumblezone:the_bumblezone'), 1)
assert.equal(mode.chapter('unknown:unknown'), 0)
for (const [dim, stage] of Object.entries(c.global.everlitDimensionGates)) {
  assert.equal(mode.chapter(dim), Number(stage.slice(-1)) + 1)
}
function data() {
  const saved = new Map()
  const get = k => saved.get(k) || 0
  const put = (k, v) => saved.set(k, v)
  return {getLong: get, getInt: get, putInt: put, putLong: put, remove: k => saved.delete(k)}
}
function attribute(base) {
  const values = new Map([['another-mod', {amount: 0.25}]])
  return {getModifier: id => values.get(id), removeModifier: id => values.delete(id),
    addPermanentModifier: mod => {assert.ok(!values.has(mod.id)); values.set(mod.id, mod)},
    value: () => [...values.values()].reduce((v, m) => v * (1 + m.amount), base)}
}
const loaded = []
const level = {getAllEntities: () => loaded, isClientSide: () => false, getServer: () => server}
const server = {persistentData: data(), getAllLevels: () => [level]}
function make(type) {
  const stats = {health: attribute(20), attack: attribute(4)}
  let health = 10
  return {type, isMonster: () => true, getAttribute: k => stats[k], persistentData: data(),
    getMaxHealth: stats.health.value, getHealth: () => health, setHealth: x => { health = x },
    getServer: () => server}
}
const spawn = (mob, dim = 'minecraft:the_nether') => mode.spawn(mob, server, dim)
const zombie = make('minecraft:zombie'), dormant = make('minecraft:zombie')
loaded.push(zombie)
spawn(zombie)
assert.equal(zombie.getMaxHealth(), 25)
mode.set(server, true)
const epoch = mode.epoch(server)
mode.set(server, true)
assert.equal(mode.epoch(server), epoch)
for (const type of tags.filter(t => typeof t === 'string')) {
  const boss = make(type)
  spawn(boss)
  assert.equal(boss.getMaxHealth(), 25)
}
spawn(zombie); spawn(zombie); spawn(dormant)
assert.equal(zombie.getMaxHealth(), 30)
assert.equal(zombie.getHealth(), 12)
assert.equal(zombie.getAttribute('attack').value(), 5.5)
function damage(direct, name, attacker = zombie) {
  let amount = 10
  c.global.everlitDangerIndirect({getSource: () => ({
    getActual: () => attacker, getImmediate: () => direct, getType: () => name
  }), getAmount: () => amount, setAmount: n => { amount = n }})
  return amount
}
for (const type of ['hotFloor', 'fall', 'drown']) assert.equal(damage(null, type, null), 10)
assert.equal(damage(zombie, 'mob'), 10)
assert.equal(damage({}, 'arrow'), 11)
assert.equal(damage(zombie, 'explosion.player'), 11)
mode.set(server, false)
assert.equal(zombie.getMaxHealth(), 25)
assert.equal(zombie.getHealth(), 10)
assert.equal(zombie.getAttribute('attack').value(), 5)
assert.equal(damage({}, 'arrow'), 10)
mode.set(server, true)
assert.notEqual(mode.epoch(server), epoch)
const restore = () => c.global.everlitDangerReload({getEntity: () => dormant, loadedFromDisk: () => true, getLevel: () => level})
restore(); restore()
assert.equal(dormant.getMaxHealth(), 25)
assert.equal(dormant.getHealth(), 10)
console.log('World difficulty, ownership, all gates, boss list, indirect damage, unload and other modifiers passed.')
