// Run from the repository root. Exercise the generated handlers including a duplicate
// callback for each death. Forge tests separately check actual damage and ground items.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const handlers = new Map()
const script = 'pack/kubejs/server_scripts/everlit_generated_loot.js'
vm.runInNewContext(fs.readFileSync(script, 'utf8'), {
  global:{everlitExtraMark: e => e.extra || 0},
  EntityEvents: {death(type, handler) {
    assert.ok(!handlers.has(type), type)
    handlers.set(type, handler)
  }},
  Item: {of: (item, count) => ({item, count})}
}, {filename: script})

const marks = new Set()
for (const [type, handler] of handlers) {
  const dragon = /^iceandfire:(fire|ice|lightning)_dragon$/.test(type)
  for (const tame of dragon ? [false, true] : [false]) {
    const values = new Map()
    const drops = []
    const entity = {
      persistentData: {
        getBoolean: key => values.get(key) || false,
        putBoolean: (key, value) => values.set(key, value)
      },
      block: {popItem: item => drops.push(item)}
    }
    if (dragon) entity.isTame = () => tame
    handler({entity})
    handler({entity,extra:1})
    assert.equal(drops.length, tame ? 0 : 1, type)
    if (tame) {
      assert.equal(values.size, 0)
      continue
    }
    assert.equal(drops[0].count, 2, type)
    assert.match(drops[0].item, /^everlit:mark_/)
    assert.equal(values.get('everlit_drop_done'), true)
    marks.add(drops[0].item)
    values.clear()
    handler({entity,extra:1})
    handler({entity,extra:1})
    assert.equal(drops.length,2)
    assert.equal(drops[1].count,3)
  }
}
assert.equal(handlers.size, 28)
assert.equal(marks.size, 28)
console.log('28 distinct drops, duplicate events and three tamed dragon exclusions passed')

// Simulate event ordering and saved entity data. The real structure lookup and
// the staged player menu are exercised separately by the two Forge checks.
const volcanic = 'alexscaves:luxtructosaurus'
const qualified = 'everlit_volcano_hunt'
const lit = 'everlit_lit_ch3'
const volcanoPath = 'pack/kubejs/server_scripts/everlit_volcano.js'
let onDeath
const parties = {
  everlitAccountId: p => p.uuid,
  everlitParty: p => p.team && {id: p.team, has: id => p.roster.some(m => m.uuid === id && m.team === p.team)}
}
const loc = class { constructor(ns, path) { this.id = ns + ':' + path } }
vm.runInNewContext(fs.readFileSync(volcanoPath, 'utf8'), {
  global: parties,
  Java: {loadClass: name => name.endsWith('Registries') ? {STRUCTURE: 'structure'} : loc},
  EntityEvents: {death(type, callback) { assert.equal(type, volcanic); onDeath = callback }}
}, {filename: volcanoPath})
function encounter () {
  const roster = []
  const level = {
    dimension: 'minecraft:overworld', isClientSide: () => false,
    structureManager: () => ({getStructureAt: (pos, type) => {
      assert.equal(type, 'alexscaves:volcano')
      return {isValid: () => pos.volcano}
    }})
  }
  const players = {size: () => roster.length, get: i => roster[i], contains: p => roster.includes(p)}
  const server = {
    players,
    registryAccess: () => ({registryOrThrow: () => ({get: key => key.id})}),
    getAdvancements: () => ({getAdvancement: key => key.id})
  }
  function join (uuid, team) {
    const p = {uuid, team, roster, level, x: 0, y: 0, z: 0, stages: new Set([lit]), awards: 0,
      isPlayer: () => true, isAlive: () => !p.dead, isCreative: () => !!p.creative,
      isSpectator: () => !!p.spectator, getAdvancements: () => ({award: (stamp, key) => {
        assert.equal(stamp, 'everlit:expedition/volcano')
        assert.equal(key, 'record')
        p.awards++
      }})}
    roster.push(p)
    return p
  }
  level.registryAccess = server.registryAccess
  const bank = new Map()
  const boss = {type: volcanic, level, server, x: 0, y: 0, z: 0, volcano: true, blockPosition: () => boss,
    persistentData: {getBoolean: key => bank.get(key) || false, putBoolean: (k,v) => bank.set(k,v),
      getString: key => bank.get(key) || '', putString: (k,v) => bank.set(k,v)}}
  return {boss, join, roster,
    hit: (p, amount = 1) => parties.everlitVolcanoDamage({
      getEntity: () => boss, getSource: () => ({getActual: () => p}), getAmount: () => amount
    }),
    end: () => onDeath({entity: boss})}
}
function credit (p, expected) {
  assert.equal(p.stages.has(qualified), expected, p.uuid)
  assert.equal(p.awards, Number(expected), p.uuid)
}
for (const reason of ['no hit', 'blocked', 'early', 'outside', 'other world', 'creative',
  'dead', 'spectator', 'too far', 'offline', 'no player', 'unlit at death']) {
  const {join, hit, end, boss, roster} = encounter()
  const p = join(reason)
  if (reason === 'early') p.stages.delete(lit)
  if (reason === 'other world') boss.level.dimension = 'minecraft:the_nether'
  if (reason !== 'no hit') hit(reason === 'no player' ? null : p, reason === 'blocked' ? 0 : 1)
  if (reason === 'early') p.stages.add(lit)
  if (reason === 'unlit at death') p.stages.delete(lit)
  if (reason === 'outside') boss.volcano = false
  if (reason === 'too far') p.x = 65
  if (reason === 'offline') roster.pop()
  p[reason] = true
  end()
  boss.volcano = true
  end()
  credit(p, false)
}
{
  const {join, hit, end, roster} = encounter()
  hit(join('solo'))
  roster.pop()
  const back = join('solo')
  end()
  end()
  credit(back, true)
}
{
  const {join, hit, end} = encounter()
  const lead = join('lead','A'), nearby = join('support','A'), left = join('left','A')
  const other = join('other','B'), unlit = join('unlit','A'), far = join('far','A')
  const spectator = join('spectator','A'), guest = join('guest')
  unlit.stages.delete(lit)
  spectator.spectator = true
  far.z = 65
  nearby.x = 64
  hit(lead)
  const late = join('late','A')
  left.team = 'B'
  far.z = 0
  unlit.stages.add(lit)
  spectator.spectator = false
  end()
  end()
  credit(lead, true)
  credit(nearby, true)
  for (const p of [left, other, unlit, far, spectator, guest, late]) credit(p, false)
}
{
  const {join, hit, end} = encounter()
  const lead = join('lead','A'), previous = join('previous','A'), next = join('next','B')
  hit(lead)
  lead.team = 'B'
  end()
  credit(lead, true)
  credit(previous, false)
  credit(next, false)
}
console.log('Volcano hunt passed: 12 exclusions, solo reconnect, party membership, team change and duplicate death')
