// 在同一个 KubeJS 回调上轮流隐藏每条配方，确认只会补本次缺的编号。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const file = 'kubejs/config/everlit_polishing.json'
const text = fs.readFileSync('pack/' + file, 'utf8')
const table = JSON.parse(text)
const inputs = Object.keys(table)
assert.equal(inputs.length, 206)
const id = item => 'create_dragons_plus:sandpaper_polishing/' + item.replace(':', '/')
const type = 'create:sandpaper_polishing'
const rose = 'create:sandpaper_polishing/rose_quartz'
let run, off, unavailable
const available = feature => ({get: () => feature !== off})
const features = {
  generateSandPaperPolishingRecipeForPolishedBlocks: available('stone'),
  generateSandPaperPolishingRecipeForOxidizedBlocks: available('oxide'),
  generateSandPaperPolishingRecipeForWaxedBlocks: available('wax')
}
const context = {
  ServerEvents: {recipes: f => { run = f }},
  JsonIO: {readString: path => { assert.equal(path, file); return text }},
  Java: {loadClass: name => {
    if (name === 'net.minecraft.resources.ResourceLocation') return class { constructor(key) { this.key = key } }
    assert.equal(name, 'plus.dragons.createdragonsplus.config.CDPConfig')
    return {features: () => features}
  }},
  Item: {of: item => ({isEmpty: () => item === unavailable})},
  console: {info() {}}
}
vm.runInNewContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_polishing.js', 'utf8'), context)
function replay(missing, options = {}) {
  off = options.off
  unavailable = options.unavailable
  // 同编号的非砂纸配方和已经主动移除的条目也占位，不能用本表覆盖。
  const originals = new Set([rose, ...inputs.filter(item => !missing.includes(item)).map(id)])
  const pending = new Set((options.pending || []).map(id))
  const created = []
  const event = {
    originalRecipes: {containsKey: key => originals.has(key.key)},
    addedRecipes: {toArray: () => [...pending].map(key => ({getId: () => key}))},
    containsRecipe: filter => {
      assert.equal(filter.type, type)
      return options.anotherId === filter.input
    },
    custom(data) {
      const input = data.ingredients[0].item
      assert.ok(missing.includes(input))
      assert.deepEqual(JSON.parse(JSON.stringify(data)), {
        type, ingredients: [{item: input}], results: [{item: table[input]}]
      })
      return {id(key) {
        assert.equal(key, id(input))
        assert.ok(!originals.has(key) && !pending.has(key))
        pending.add(key)
        created.push(input)
      }}
    }
  }
  run(event)
  const once = created.slice()
  run(event)
  assert.deepEqual(created, once)
  return created.sort()
}
const wall = 'create:cut_deepslate_wall', rock = 'minecraft:andesite', tile = 'create:waxed_copper_tiles'
const copper = 'minecraft:exposed_copper'
assert.deepEqual(replay([]), [])
for (const input of inputs) assert.deepEqual(replay([input]), [input])
assert.deepEqual(replay([wall, rock, tile]), [wall, rock, tile].sort())
assert.deepEqual(replay(inputs), inputs.slice().sort())
assert.deepEqual(replay([wall, rock], {pending: [wall]}), [rock])
assert.deepEqual(replay([wall, rock], {anotherId: wall}), [rock])
assert.deepEqual(replay([wall, rock], {unavailable: wall}), [rock])
assert.deepEqual(replay([wall, rock], {unavailable: table[wall]}), [rock])
for (const [off, item] of [['stone', rock], ['oxide', copper], ['wax', tile]]) {
  const three = [rock, copper, tile]
  assert.deepEqual(replay(three, {off}), three.filter(x => x !== item).sort())
}
assert.deepEqual(replay([]), [])
console.log('206 个编号逐一补缺，完整、同时缺失、重复加载、占位、缺物品与三类开关通过')

// 锁定版 KubeJS 的 JsonIO.write(Path, JsonObject) 不接受顶层数组。
// 执行真实导出函数，检查它交给写入器的格式以及逐条写出的内容。
let record
const dump = {
  ServerEvents: {loaded() {}, recipes() {}},
  JsonIO: {
    ...context.JsonIO, read: () => null,
    write(path, data) {
      assert.equal(path, 'kubejs/exported/everlit/block_polishing.json')
      assert.ok(data && typeof data === 'object' && !Array.isArray(data))
      record = JSON.parse(JSON.stringify(data))
    }
  }
}
vm.runInNewContext(fs.readFileSync('tools/ci/everlit_ci_dump.js', 'utf8'), dump)
dump.everlitCiPolishOne = (_, input) => ({input, output: table[input], matches: [id(input)], count: 1})
dump.everlitCiPolishBlocks({overworld() {}})
assert.deepEqual(record, {rows: inputs.map(input => ({input, output: table[input], matches: [id(input)], count: 1}))})
