const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const dir = 'pack/kubejs/'
const read = file => fs.readFileSync(dir + file, 'utf8')
const json = file => JSON.parse(read(file))
const tags = json('data/everlit/tags/entity_types/spawn_elites.json').values
const entities = JSON.parse(fs.readFileSync('registry-snapshot/entity_types.json')).ids
assert.ok(tags.includes('#everlit:danger_exempt'))
for (const key of tags.filter(x => x[0] !== '#')) assert.ok(entities.includes(key), key)
const calls = {}
const ctx = vm.createContext({
  global: {},
  Java: {loadClass(cls) {
    if (cls.endsWith('ResourceLocation')) return class { constructor(id) { this.id = id } }
    const tag = {createTagKey() {}, getTag: () => ({contains: key => key === 'boss'})}
    return {ENTITY_TYPES: {tags: () => tag, getValue: rl => rl.id}}
  }},
  ForgeEvents: {onEvent(name, fn) { calls[name] = fn }},
  StartupEvents: {registry() {}}
})
vm.runInContext(read('startup_scripts/everlit_spawn_zone.js'), ctx)
vm.runInContext(read('server_scripts/everlit_spawn_elites.js'), ctx)
for (const [sx, sz] of [[0,0], [-785,1132], [3004,-2776]]) {
  for (const [dx,dz,cancel] of [[300,400,true],[-500,0,true],[0,-500,true],[300,401,false],[501,0,false]]) {
    const x = sx+dx, z = sz+dz
    if (cancel) assert.ok(ctx.everlitNearSpawn(Math.floor(x/16),Math.floor(z/16),sx,sz,false))
    function invoke(type, key, dimension) {
      const level = {dimension, getLevelData: () => ({getXSpawn: () => sx, getZSpawn: () => sz})}
      let skipped = false
      ctx.global.everlitSpawnElite({
        getLevel: () => ({getLevel: () => level}),
        getEntity: () => ({type: key}),
        getSpawnType: () => type, getX: () => x, getZ: () => z,
        setSpawnCancelled(value) { skipped = value }
      })
      return skipped
    }
    for (const origin of ['NATURAL','STRUCTURE','CHUNK_GENERATION','PATROL']) {
      assert.equal(invoke(origin,'boss','minecraft:overworld'), cancel)
      assert.equal(invoke(origin,'boss','minecraft:the_nether'), false)
      assert.equal(invoke(origin,'cow','minecraft:overworld'), false)
    }
    for (const origin of ['COMMAND','SPAWNER','BREEDING','EVENT','SPAWN_EGG']) {
      assert.equal(invoke(origin,'boss','minecraft:overworld'), false)
    }
  }
  assert.ok(!ctx.everlitNearSpawn(Math.floor((sx+900)/16),Math.floor(sz/16),sx,sz,false))
}
const sets = []
for (const namespace of fs.readdirSync(dir + 'data')) {
  const path = 'data/' + namespace + '/worldgen/structure_set/'
  if (!fs.existsSync(dir+path)) continue
  for (const filename of fs.readdirSync(dir+path)) {
    const obj = json(path + filename)
    if (obj.placement.type !== 'everlit:spawn_zone') continue
    assert.ok(obj.placement.original.spacing > obj.placement.original.separation)
    sets.push(obj)
  }
}
assert.equal(sets.length, 51)
const structures = new Set(sets.flatMap(s => s.structures.map(row => row.structure)))
let n = 0
for (const line of fs.readFileSync('design/sheets/loot.csv','utf8').trim().split(/\r?\n/).slice(1)) {
  const [, , , key, world] = line.split(',')
  if (world !== 'minecraft:overworld' || !key) continue
  assert.ok(structures.has(key), key)
  n++
}
assert.ok(n >= 12)
console.log(n + ' overworld residences, 51 sets, 255 spawn event cases')
