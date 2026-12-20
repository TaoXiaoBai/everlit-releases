// 用完整的归位脚本确认超过物理上限时不会把坏配方写回。
const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const src = fs.readFileSync('pack/kubejs/server_scripts/everlit_machines.js', 'utf8')
function append(type, field, size) {
  const id = 'test:make'
  const data = {type, result: {item:'test:machine'}, [field]:Array(size).fill({item:'test:base'})}
  const json = {toString: () => JSON.stringify(data), add: (key, value) => {data[key] = value}}
  let saved = false
  const event = {forEachRecipe(filter, visit) {
    visit({json, getId: () => id, save: () => { saved = true }})
  }}
  const env = {
    global: {everlitMachineTiers:{[id]:['test:machine', 'hv', 'add', type]}},
    JsonIO: {parseRaw:JSON.parse},
    ServerEvents: {recipes: fn => fn(event)}
  }
  vm.runInNewContext(src, env)
  assert.ok(saved)
  return data[field]
}
for (const [type, key, max] of [
  ['minecraft:crafting_shapeless', 'ingredients', 9],
  ['industrialforegoing:dissolution_chamber', 'input', 8]
]) {
  const result = append(type, key, max - 2)
  assert.equal(result.length, max)
  assert.deepEqual(result.slice(-2), [{item:'gtceu:hv_machine_hull'}, {tag:'gtceu:circuits/hv'}])
  assert.throws(() => append(type, key, max - 1), /超过输入槽上限 test:make/)
}
assert.throws(() => append('test:unknown', 'input', 2), /超过输入槽上限/)
console.log('工作台九格、溶解室八格、两种超限与未知追加类型均通过')
