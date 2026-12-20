const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const assert = require('node:assert/strict')
const read = name => fs.readFileSync(path.join(__dirname, '../..', name), 'utf8')
const recipes = JSON.parse(read('design/sheets/collections.json')).cooking
const book = JSON.parse(read('design/sheets/quests.json')).chapters.find(c => c.key === 'cookbook')
const effects = {MOVEMENT_SPEED:'speed', NIGHT_VISION:'night', FIRE_RESISTANCE:'fire'}
class Instance {
  constructor(effect, time, amp) { Object.assign(this, {effect, time, amp}) }
  getAmplifier() { return this.amp }
  getDuration() { return this.time }
}
const ctx = {global:{}, Java:{loadClass: name => name.endsWith('.MobEffects') ? effects : Instance}}
vm.runInNewContext(read('pack/kubejs/server_scripts/everlit_meals.js'), ctx)
const tiers = Object.fromEntries(Object.values(recipes).map(v => [v.output, Math.min(5, v.ingredients.length)]))
for (const id of ['roast_chicken', 'honey_glazed_ham', 'stuffed_pumpkin', 'shepherds_pie']) {
  tiers['farmersdelight:' + id] = 5
}
tiers['farmersdelight:cabbage_rolls'] = 2
tiers['farmersdelight:mushroom_rice'] = 4
assert.deepEqual({...ctx.EVERLIT_MEALS}, tiers)
for (const row of book.quests) assert.ok(row.text[1].includes('料理 ' + tiers[row.tasks[0].have] + ' 档'))
const buffs = new Map()
function eat(id, options = {}) {
  const player = {level:{isClientSide:() => !!options.client}, isPlayer:() => !options.mob,
    isSpectator:() => !!options.spectator, getEffect:id => buffs.get(id), addEffect:v => buffs.set(v.effect,v)}
  ctx.global.everlitMeal({getEntity:() => player, getItem:() => ({id})})
}
const feast = 'farmersdelight:roast_chicken'
for (const skip of [{client:true}, {spectator:true}, {mob:true}]) eat(feast, skip)
eat('minecraft:bread')
eat(feast + '_block')
assert.equal(buffs.size, 0)
for (const [id,tier] of Object.entries(tiers)) {
  buffs.clear()
  eat(id)
  assert.equal(buffs.size, tier < 4 ? 1 : tier - 2)
  assert.equal(buffs.has('night'),tier >= 4)
  assert.equal(buffs.has('fire'),tier === 5)
  for (const buff of buffs.values()) {
    assert.equal(buff.amp,0)
    assert.equal(buff.time,[0,600,1200,2400,6000,12000][tier])
  }
}
buffs.clear()
buffs.set('speed', new Instance('speed', 100, 1))
eat(feast)
eat('farmersdelight:baked_cod_stew')
eat('farmersdelight:cooked_rice')
assert.equal(buffs.get('speed').amp,1)
assert.equal(buffs.get('night').time,12000)
assert.equal(buffs.get('fire').time,12000)
console.log('料理档位、分餐和强效保护通过', Object.keys(tiers).length)
