// 同一进程里，按首次生成、切档、再开普通档的顺序跑正式脚本。输入结构取自锁定版 GT 的粉碎机。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const read = name => fs.readFileSync('pack/kubejs/server_scripts/everlit_' + name + '.js', 'utf8')
const src = read('generated_ore') + '\n' + read('ore')
const clone = data => JSON.parse(JSON.stringify(data))
let onRecipes
const context = vm.createContext({
  global: {},
  JsonIO: {parseRaw: JSON.parse},
  ServerEvents: {recipes: fn => { onRecipes = fn }}
})
vm.runInContext(src, context)
const rules = context.global.everlitOreAdjustments
const entries = Object.entries(rules).filter(([, row]) => row[0] === 'gtceu:macerator')
assert.equal(entries.length, 176)
function apply(id, data) {
  const output = clone(data)
  let saved = 0
  onRecipes({forEachRecipe(_, visit) {
    visit({
      getId: () => id,
      json: {toString: () => JSON.stringify(output), add: (field, value) => { output[field] = value }},
      save: () => { saved++ }
    })
  }})
  assert.equal(saved, 1)
  return output
}
function sample(id, bonus) {
  const [, ore, mineral] = /^gtceu:macerator\/macerate_((?:\w+_)?([a-z]+))_ore_to_crushed_ore$/.exec(id)
  const raw = ore.startsWith('raw_')
  const input = raw ? {tag: 'forge:raw_materials/' + mineral} : {item: 'gtceu:' + ore + '_ore'}
  const whole = {content: {type: 'gtceu:sized', count: 1, ingredient: input}}
  // 放一个固定数量和一格异矿作哨兵，确认删同矿副产时它们原样保留。
  const crushed = {content: {type: 'gtceu:sized', count: 4, ingredient: {item: 'gtceu:crushed_' + mineral + '_ore'}}}
  const item = [crushed, {content: {item: bonus}, chance: 1400}]
  if (!raw) item.push({content: {item: 'gtceu:netherrack_dust'}, chance: 6700})
  return {type: 'gtceu:macerator', duration: 400, category: 'gtceu:ore_crushing',
    tickInputs: {eu: [{content: 2}]}, inputs: {item: [whole]}, outputs: {item}}
}
const bonus = 'thermal:sulfur'
let sulfur = 0
let negatives = 0
for (const [id, [, edits]] of entries) {
  const [, first] = edits['outputs.item.1']
  const ordinary = sample(id, first)
  const target = clone(ordinary)
  target.outputs.item.splice(1, 1)
  assert.deepEqual(apply(id, ordinary), target)
  const next = sample(id, bonus)
  function reject(data) {
    assert.throws(() => apply(id, data), /矿物副产格变化|矿物配方类型变化/)
    negatives++
  }
  if (first === 'gtceu:sulfur_dust') {
    sulfur++
    assert.deepEqual(apply(id, next), target)
    for (const damage of [
      r => { r.type = 'gtceu:sifter' },
      r => { r.outputs.item[1].content.item = 'thermal:niter' },
      r => { r.outputs.item[1].content.item = 'other:sulfur' },
      r => { r.outputs.item[1].chance = 0 },
      r => { r.outputs.item[1].chance = 1401 },
      r => { r.outputs.item[1].item = 'minecraft:gravel' },
      r => { r.outputs.item[1].content.count = 2 },
      r => { r.outputs.item.splice(1, 1) },
      r => { r.outputs.item.reverse() },
      r => { r.outputs.item[0].content.ingredient.item = 'gtceu:crushed_saltpeter_ore' },
      r => { r.inputs.item[0].content.ingredient = {item: 'gtceu:coal_ore'} }
    ]) {
      const broken = clone(next)
      damage(broken)
      reject(broken)
    }
  } else {
    reject(next)
  }
  assert.deepEqual(apply(id, ordinary), target)
}
assert.equal(sulfur, 16)
assert.equal(negatives, 336)
console.log('GT 粉碎机 176 条首读与重读、16 条热力硫副产对照、336 个错误变体通过')
