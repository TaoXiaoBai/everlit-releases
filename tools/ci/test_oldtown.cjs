// 从仓库根目录运行：node tools/ci/test_oldtown.cjs
// 旧城月台的进出、选址、通电、字条、三个人和末班车。城市、方块、玩家都是替身，真的城由客户端试装另跑。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const {bank} = require('./save_double.cjs')
const script = name => fs.readFileSync('pack/kubejs/server_scripts/' + name, 'utf8')
const source = script('everlit_store.js') + script('everlit_oldtown.js')
const lang = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json', 'utf8'))
const said = new Set()
const DIM = 'lostcities:lostcity', OVER = 'minecraft:overworld'

// 城：每隔三十二个区块一片，半径十。偶数格是楼，奇数行列是街。
function town(cx, cz) {
  const m = v => ((v + 16) % 32 + 32) % 32 - 16
  const x = m(cx), z = m(cz)
  if (Math.max(Math.abs(x), Math.abs(z)) > 10) return {isCity: () => false}
  const house = cx % 2 === 0 && cz % 2 === 0
  const kinds = ['library00', 'town01', 'shopping10', 'building3']
  return {isCity: () => true, getBuildingId: () => house ? 'lostcities:' + kinds[Math.abs(cx / 2 + cz) % 4] : null,
    getNumFloors: () => 5, getNumCellars: () => 1, getMaxHighwayLevel: () => -1, getCityLevel: () => 0}
}

// 方块的碰撞盒。竖着的活板门只有薄薄一片贴在边上，水、火、藤蔓没有碰撞。
class AABB { constructor(...v) { [this.x1, this.y1, this.z1, this.x2, this.y2, this.z2] = v } }
const flat = top => [[0, 0, 0, 1, top, 1]]
const T = 3 / 16
const SHAPES = {north: [[0, 0, 1 - T, 1, 1, 1]], south: [[0, 0, 0, 1, 1, T]], west: [[1 - T, 0, 0, 1, 1, 1]], east: [[0, 0, 0, T, 1, 1]], shut: flat(T)}
function shape(id) {
  const name = id.split(':')[1], door = /^oak_trapdoor_(.+)$/.exec(name)
  if (door) return SHAPES[door[1]]
  if (/^(air|water|lava|grass|fire|wither_rose|cobweb|powder_snow|nether_portal|sweet_berry_bush)$/.test(name)) return []
  if (/(fence|wall)$/.test(name)) return [[0.375, 0, 0.375, 0.625, 1.5, 0.625]]
  return flat(/slab$/.test(name) ? 0.5 : /carpet$/.test(name) ? 0.0625 : /path$/.test(name) ? 0.9375 : /campfire$/.test(name) ? 0.4375 : 1)
}

function world(dim) {
  const blocks = new Map(), entities = new Map()
  let serial = 0
  const key = (x, y, z) => [x, y, z].join(',')
  const base = (x, y, z) => {
    if (dim === OVER) return y < 64 ? 'minecraft:stone' : 'minecraft:air'
    if (y <= 71) return 'minecraft:stone_bricks'
    const house = town(x >> 4, z >> 4)
    if (house.isCity() && house.getBuildingId() && (y - 71) % 6 === 0 && y <= 71 + 30) return 'minecraft:stone_bricks'
    return 'minecraft:air'
  }
  const level = {dimension: dim, blocks, entities, loaded: () => true, dark: 0,
    getChunk() {}, ready: true, tickets: [],
    getChunkSource: () => ({getChunkNow: (x, z) => level.ready && level.loaded({x: x << 4, z: z << 4}) ? {} : null, addRegionTicket: (type, chunk, distance, pos) => { assert.equal(type, 'portal'); level.tickets.push([chunk.x, chunk.z, distance]); assert.equal(chunk.x, pos.x >> 4) }}),
    getSharedSpawnPos: () => ({getX: () => 0, getZ: () => 0}), getHeight: () => dim === OVER ? 64 : 102,
    canSeeSky: pos => pos.y > 101 || !(town(pos.x >> 4, pos.z >> 4).getBuildingId?.()),
    getBrightness: () => level.dark,
    getBlock(x, y, z) {
      assert(level.ready, '区块没生成好就去读方块，真服务器会停下来等')
      const k = key(x, y, z)
      const id = () => blocks.get(k)?.id || base(x, y, z)
      return {x, y, z, get id() { return id() }, get properties() { return blocks.get(k)?.props || new Map([['lit', 'false']]) },
        hasTag: tag => ({'forge:glass': /glass$/, 'minecraft:replaceable': /:(air|water|lava|grass|snow)$/, 'minecraft:fire': /:(soul_)?fire$/, 'minecraft:campfires': /campfire$/})[tag].test(id()),
        set(id, props) { blocks.set(k, {id, props: new Map(Object.entries(props || {lit: 'false'}))}) }}
    },
    getBlockState(pos) {
      const id = level.getBlock(pos.x, pos.y, pos.z).id
      return {blocksMotion: () => shape(id).length > 0 && !/carpet$/.test(id), getFluidState: () => ({isEmpty: () => !/:(water|lava)$/.test(id)})}
    },
    // 身子碰到的方块。下面一格也要看：栅栏高出自己的格子半格
    solids(box) {
      const out = []
      for (let x = Math.floor(box.x1); x <= Math.floor(box.x2); x++) for (let z = Math.floor(box.z1); z <= Math.floor(box.z2); z++) {
        for (let y = Math.floor(box.y1) - 1; y <= Math.floor(box.y2); y++) for (const [a, b, c, d, e, f] of shape(level.getBlock(x, y, z).id)) out.push([x + a, y + b, z + c, x + d, y + e, z + f])
      }
      return out.filter(([a,, c, d,, f]) => a < box.x2 - 1e-7 && d > box.x1 + 1e-7 && c < box.z2 - 1e-7 && f > box.z1 + 1e-7)
    },
    noCollision: box => { assert(box instanceof AABB); return !level.solids(box).some(([, b,,, e]) => b < box.y2 - 1e-7 && e > box.y1 + 1e-7) },
    getBlockEntity: pos => level.cells?.get(key(pos.x, pos.y, pos.z)) || null,
    getEntity: id => entities.get(String(id)) || null,
    createEntity(type) {
      const store = {}
      const mob = {type, uuid: `00000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`, live: true, level,
        persistentData: {putString: (k, v) => { store[k] = v }, getString: k => store[k] || ''},
        setPos(x, y, z) { Object.assign(mob, {x, y, z}) }, setNoAi(v) { mob.still = v }, setInvulnerable(v) { mob.safe = v },
        setPersistenceRequired() { mob.kept = true }, setCustomName(t) { mob.named = t.key }, setCustomNameVisible() {},
        isAlive: () => mob.live, discard() { mob.live = false; entities.delete(mob.uuid) }, blockPosition: () => ({x: mob.x, y: mob.y, z: mob.z})}
      return mob
    },
    refuse: 0, nudge: null,
    addFreshEntity(mob) { if (level.refuse && entities.size >= level.refuse - 1) return false; entities.set(mob.uuid, mob); level.nudge?.(mob); return true }}
  return level
}

class Pair { constructor(a, b) { this.halves = [a, b] } contains(box) { return this.halves.includes(box) } }

function setup(data = bank()) {
  const hooks = {}, levels = {[OVER]: world(OVER), [DIM]: world(DIM)}, stamps = {}, players = [], errors = [], claims = {}
  players.size = () => players.length
  players.get = i => players[i]
  const server = {tickCount: 0, players, getLevel: d => levels[d],
    persistentData: data, sight: 10, getPlayerList: () => ({getViewDistance: () => server.sight}),
    deny: () => false, drift: (who, dim, at) => at,
    getAdvancements: () => ({getAdvancement: id => id}),
    runCommandSilent(line) {
      const m = /^execute in (\S+) run tp (\S+) (\S+) (\S+) (\S+)$/.exec(line)
      assert(m, line)
      const p = players.find(q => q.uuid === m[2])
      if (server.deny(p, m[1])) return 0
      p.level = levels[m[1]]
      const [x, y, z] = server.drift(p, m[1], [+m[3], +m[4], +m[5]])
      Object.assign(p, {x, y, z})
    }}
  const info = {getChunkInfo: town, getRealHeight: n => 71 + n * 6, dimensionInfo: () => null}
  const classes = {
    'net.minecraft.core.BlockPos': class { constructor(x, y, z) { Object.assign(this, {x, y, z}) } },
    'net.minecraft.world.level.ChunkPos': class { constructor(x, z) { Object.assign(this, {x, z}) } },
    'net.minecraft.server.level.TicketType': {PORTAL: 'portal'},
    'net.minecraft.resources.ResourceLocation': class { constructor(ns, path) { this.path = path } },
    'net.minecraft.core.Direction$Axis': {Y: 'y'},
    'net.minecraft.world.phys.AABB': AABB, 'java.util.ArrayList': class {}, 'net.minecraft.world.CompoundContainer': Pair,
    'net.minecraft.world.phys.Vec3': class { constructor(x, y, z) { Object.assign(this, {x, y, z}) } },
    'net.minecraft.world.entity.Entity': {collideBoundingBox(who, move, box, level) {
      assert(who === null && move.x === 0 && move.z === 0 && move.y < 0)
      const y = level.solids(new AABB(box.x1, box.y1 + move.y, box.z1, box.x2, box.y2, box.z2)).reduce((d, [, , , , top]) => top <= box.y1 + 1e-7 ? Math.max(d, top - box.y1) : d, move.y)
      return {get: axis => { assert.equal(axis, 'y'); return y }}
    }},
    'dev.ftb.mods.ftblibrary.math.ChunkDimPos': class { constructor(level, pos) { this.key = level.dimension + ' ' + (pos.x >> 4) + ' ' + (pos.z >> 4) } },
    'dev.ftb.mods.ftbchunks.api.FTBChunksAPI': {api: () => ({getManager: () => ({getChunk: at => claims[at.key] ? {getTeamData: () => ({isTeamMember: id => claims[at.key].includes(id)})} : null})})},
    'net.minecraft.core.Direction': {values: () => ['down', 'up', 'north', 'south', 'west', 'east']},
    'net.minecraftforge.common.capabilities.ForgeCapabilities': {ENERGY: 'energy'},
    'net.minecraft.world.level.levelgen.Heightmap$Types': {MOTION_BLOCKING_NO_LEAVES: 'top'},
    'net.minecraft.world.level.LightLayer': {BLOCK: 'block'}, 'java.util.UUID': {fromString: s => s},
    'mcjty.lostcities.LostCities': {lostCitiesImp: {getLostInfo: level => { assert.equal(level, levels[DIM]); return info }}}}
  const on = name => (...args) => { (hooks[name] ||= []).push(args.at(-1)) }
  const teams = {}
  const env = vm.createContext({console: {error: s => errors.push(s)},
    Text: {translate(key, ...args) {
      said.add(key)
      assert(args.every(a => typeof a === 'string'), key)
      const words = (lang.zh_cn[key] || '').split('%s').length - 1
      if (key.startsWith('everlit.oldtown.') && !key.includes('.name.')) assert(args.length >= words, key + ' 少参数')
      return {key: key.replace('everlit.oldtown.', ''), args}
    }},
    Java: {loadClass: n => classes[n] || assert.fail(n)},
    global: {everlitParty: p => teams[p.uuid] ? {id: teams[p.uuid]} : null, everlitAccountId: p => p.uuid},
    ServerEvents: {tick: on('tick'), loaded: on('loaded')}, ItemEvents: {entityInteracted: on('talk')}, PlayerEvents: {inventoryOpened: on('opened')},
    BlockEvents: {placed: on('placed'), broken: on('broken'), rightClicked: on('click')}})
  vm.runInContext(source, env)
  function player(n) {
    const data = {}
    const p = {uuid: `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`, level: levels[OVER], x: 100, y: 64, z: 100, server, heard: [], tags: new Set(['everlit_lit_ch4']),
      alive: true, creative: false, sneaking: true, hand: null,
      get blockX() { return Math.floor(p.x) }, get blockZ() { return Math.floor(p.z) }, blockPosition: () => ({x: p.blockX, y: Math.floor(p.y), z: p.blockZ}),
      isAlive: () => p.alive, isSpectator: () => false, isCreative: () => p.creative, isShiftKeyDown: () => p.sneaking,
      stages: {has: s => p.tags.has(s)}, tell: t => p.heard.push(t), getMainHandItem: () => p.hand,
      persistentData: {getString: k => data[k] || '', putString: (k, v) => { data[k] = v }, getInt: k => data[k] || 0, putInt: (k, v) => { data[k] = v }},
      getAdvancements: () => ({getOrStartProgress: id => ({isDone: () => !!stamps[p.uuid]?.has(id.path)}),
        award(id, name) { assert.equal(name, 'record'); (stamps[p.uuid] ||= new Set()).add(id.path); return true }})}
    players.push(p)
    return p
  }
  const old = env.global.everlitOldtown
  const has = (p, k) => !!stamps[p.uuid]?.has('oldtown/' + k)
  const fire = (name, event) => hooks[name].forEach(run => run(event))
  fire('loaded', {server})
  return {hooks, fire, levels, server, env, old, player, teams, has, errors, claims, data, city: levels[DIM], over: levels[OVER],
    site: p => plain(old.find(server, old.scope(p))), lit: p => old.lit(old.scope(p)),
    ride0: p => JSON.parse(data.getString('everlit_oldtown_ride_' + p.uuid) || 'null'),
    // 储电方块。每放一次都是一个新的方块实体
    plug(s, cell, side) {
      const code = ++plugs
      levels[DIM].cells ||= new Map()
      levels[DIM].cells.set([s.x, s.y + 1, s.z - 2].join(','), {hashCode: () => code, saveWithoutMetadata: () => ({contains: () => false}),
        getCapability: (cap, at) => ({orElse: none => cap === 'energy' && (side == null || at === side) ? cell : none})})
    },
    unplug(s) { levels[DIM].cells.delete([s.x, s.y + 1, s.z - 2].join(',')) },
    beat(n = 1) { for (let i = 0; i < n; i++) old.beat(server) },
    call(p, x = 102, z = 100) { levels[OVER].getBlock(x, 64, z).set('minecraft:bell'); return old.bell(server, p, levels[OVER], {x, y: 64, z}) },
    ride(p, x, z) {
      const said = this.call(p, x, z)
      if (said !== 'wait') return said
      for (let i = 0; i < 60 && p.level === levels[OVER]; i++) { old.hunt(server, 50); old.queue(server) }
      return p.level === levels[DIM] ? 'arrive' : 'lost'
    },
    back(p) { const s = this.site(p); return old.bell(server, p, levels[DIM], {x: s.x, y: s.y + 1, z: s.z}) }}
}
const plain = v => v && JSON.parse(JSON.stringify(v))
let plugs = 0
const food = (id, nutrition, count = 1) => ({id, count, isEmpty: () => false, shrink(n) { this.count -= n }, isEdible: () => nutrition > 0, getFoodProperties: who => { assert(who.uuid); return {getNutrition: () => nutrition} }})
const nothing = {isEmpty: () => true}
const last = p => p.heard.at(-1).key

// 进出：没点第四座灯不让上，创造不算，别的维度没有轨道
{
  const t = setup(), p = t.player(1)
  p.tags.clear()
  assert.equal(t.ride(p), 'locked')
  p.tags.add('everlit_lit_ch4')
  p.creative = true
  assert.equal(t.ride(p), 'mode')
  p.creative = false
  assert.equal(t.old.bell(t.server, p, {dimension: 'minecraft:the_nether'}, {x: 0, y: 0, z: 0}), 'wrong')
  assert.equal(t.ride(p), 'arrive')
  const s = t.site(p)
  assert.equal(p.level, t.city)
  assert.deepEqual([p.x, p.y, p.z], [s.x + 0.5, s.y + 1, s.z + 1.5])
  assert.equal(town(s.x >> 4, s.z >> 4).getBuildingId(), null)
  assert.equal(t.city.getBlock(s.x, s.y + 1, s.z).id, 'minecraft:bell')
  assert.equal(t.city.getBlock(s.x, s.y, s.z - 2).id, 'minecraft:waxed_copper_block')
  assert(t.has(p, 'arrive') && !t.has(p, 'home'))
  assert.equal(t.back(p), 'back')
  assert.equal(p.level, t.over)
  assert.deepEqual([p.x, p.y, p.z], [102.5, 64, 101.5])
  assert.equal(t.ride0(p), null, '到家就收票')
  assert(!t.has(p, 'home'), '没有字条不算带回消息')
  // 出发的钟没了就回出生点
  t.ride(p)
  t.over.getBlock(102, 64, 100).set('minecraft:air')
  t.back(p)
  assert.equal(last(p), 'lost_bell')
  assert.equal(p.level, t.over)
}

// 街区没生成好先等车：留临时票，好了自动上车；走开、超时都不等
{
  const t = setup(), p = t.player(1)
  const queue = n => { for (let i = 0; i < n; i++) t.old.queue(t.server) }
  t.city.ready = false
  assert.equal(t.call(p), 'wait')
  assert(!t.site(p), '找城分摊到后面几刻')
  assert.equal(t.city.tickets.length, 0)
  // 一刻只看几毫秒：零预算什么都不看，但会记住找到哪了
  assert.equal(t.old.hunt(t.server, 0), true)
  assert(!t.site(p))
  while (!t.site(p)) t.old.hunt(t.server, 50)
  assert.equal(t.old.hunt(t.server, 50), false)
  queue(1)
  assert.equal(t.city.tickets.length, 1)
  assert.equal(t.city.blocks.size, 0, '没生成好不动方块')
  queue(5)
  assert.equal(p.level, t.over)
  t.city.ready = true
  queue(1)
  assert.equal(p.level, t.city)
  assert.equal(last(p), 'arrive')
  queue(3)
  assert.equal(p.heard.filter(m => m.key === 'arrive').length, 1)
  t.back(p)
  t.city.ready = false
  t.call(p)
  p.x += 20
  queue(1)
  assert.equal(last(p), 'missed')
  p.x -= 20
  t.call(p)
  t.teams[p.uuid] = 'blue'
  queue(1)
  assert.equal(last(p), 'missed', '换了队要重新叫车')
  delete t.teams[p.uuid]
  t.call(p)
  queue(59)
  assert.equal(last(p), 'wait')
  assert(t.city.tickets.length >= 7)
  queue(1)
  assert.equal(last(p), 'late')
  queue(3)
  assert.equal(p.level, t.over)
}

// 每队一座月台，按实际落点相隔至少四百五十格。换队就换站。
{
  const t = setup(), a = t.player(1), b = t.player(2), c = t.player(3)
  t.teams[a.uuid] = t.teams[b.uuid] = 'red'
  ;[a, b, c].forEach(p => assert.equal(t.ride(p), 'arrive'))
  assert.deepEqual(t.site(a), t.site(b))
  const s = t.site(a), r = t.site(c)
  assert(Math.max(Math.abs(s.x - r.x), Math.abs(s.z - r.z)) >= 450)
  assert(t.ride0(a) && t.ride0(b) && !('homes' in s))
}

// 候选中心离旧站 28 个区块，实际街道还可能朝旧站偏四个区块。
{
  const t = setup()
  for (const sign of [-1, 1]) {
    const old = {x: sign * 2 * 16 + 8, z: 8}
    const streets = new Set([26])
    const info = {getRealHeight: () => 71, getChunkInfo: (x, z) => ({
      isCity: () => true, getBuildingId: () => z === 0 && streets.has(sign * x) ? null : 'tower',
      getNumFloors: () => 5, getNumCellars: () => 1, getMaxHighwayLevel: () => -1, getCityLevel: () => 0
    })}
    const pick = () => t.env.everlitOldTry(info, [old], sign * 30, 0)
    assert.equal(pick(), null, '向内偏四个区块只剩 384 格')
    streets.add(30)
    assert.equal(pick(), null, '中心本身也只有 448 格')
    streets.add(31)
    assert.equal(Math.abs(pick().x - old.x), 464, '拒绝过近的街道后继续找')
  }
}

// 通电：每秒 400，不够就一点也不抽，断了就灭，亮满五分钟
const battery = (stored, gain = 0) => ({stored, gain, extractEnergy(n, sim) { const got = Math.min(n, this.stored); if (!sim) this.stored += this.gain - got; return got }, getEnergyStored() { return this.stored }})
{
  const t = setup(), p = t.player(1)
  t.ride(p)
  const s = t.site(p), cell = battery(1000)
  t.plug(s, cell, 'up') // 只有朝上的面肯放电
  t.beat(2)
  assert.equal(cell.stored, 200)
  assert(t.has(p, 'power') && t.lit(p))
  assert.equal(t.city.getBlock(s.x + 2, s.y + 3, s.z + 2).properties.get('lit'), 'true')
  const shelter = t.env.global.everlitOldtownShelter
  assert(shelter(DIM, s.x + 40, s.z) && !shelter(DIM, s.x + 60, s.z) && !shelter(OVER, s.x, s.z))
  t.beat()
  assert(!t.lit(p))
  assert.equal(cell.stored, 200, '不够点亮就不白抽')
  assert.equal(last(p), 'lamp_off')
  assert.equal(t.city.getBlock(s.x + 2, s.y + 3, s.z + 2).properties.get('lit'), 'false')
  assert(!shelter(DIM, s.x, s.z))
  cell.stored = 400 * 299
  t.beat(300)
  assert(!t.has(p, 'steady'))
  cell.stored = 400 * 301
  t.beat(299)
  assert(!t.has(p, 'steady'))
  t.beat()
  assert(t.has(p, 'steady') && !t.has(p, 'charge'), '光耗电不算自己发电')
  // 城里没人就不耗电
  Object.assign(cell, {stored: 5000, gain: 400})
  const before = cell.stored
  t.back(p)
  t.beat(5)
  assert.equal(cell.stored, before)
}

// 两支队伍各算各的。一队走了、走远了、断了电，那五分钟和庇护都作废，别的队还在城里也一样
{
  const t = setup(), a = t.player(1), b = t.player(2)
  t.ride(a)
  b.x += 10
  t.ride(b, 112)
  const s = t.site(a), shelter = t.env.global.everlitOldtownShelter
  t.plug(s, battery(1e9))
  t.beat(299)
  assert(t.lit(a) && shelter(DIM, s.x, s.z) && !t.has(a, 'steady'))
  t.back(a)
  t.unplug(s)
  t.beat(300)
  assert(!shelter(DIM, s.x, s.z), '人走了，灯也撤了，庇护不能还在')
  t.plug(s, battery(1e9))
  t.ride(a)
  t.beat(1)
  assert(t.lit(a) && !t.has(a, 'steady'))
  // 走远到月台没载入：不强加载，当作看不见
  t.beat(200)
  t.city.loaded = pos => Math.abs(pos.x - s.x) > 32
  t.beat(1)
  assert(!t.lit(a) && !shelter(DIM, s.x, s.z))
  t.city.loaded = () => true
  t.beat(299)
  assert(!t.has(a, 'steady'), '重新看见以后从头数')
  t.beat(1)
  assert(t.has(a, 'steady') && !t.has(b, 'power'))
  // 重登：换世界或重启以后什么都不算亮
  t.fire('loaded', {server: t.server})
  assert(!t.lit(a) && !shelter(DIM, s.x, s.z))
}

// 自己发电：同一只储电方块，电一直有进账，一分钟后不少于开头
{
  const run = change => {
    const t = setup(), p = t.player(1)
    t.ride(p)
    const s = t.site(p), cell = battery(1e6)
    t.plug(s, cell)
    change(t, s, cell)
    return t.has(p, 'charge')
  }
  assert(run((t, s, cell) => { cell.gain = 400; t.beat(61) }), '进多少出多少')
  assert(run((t, s, cell) => { for (let i = 0; i < 61; i++) { cell.gain = i % 2 ? 0 : 900; t.beat() } }), '隔一秒发一次也行')
  assert(!run((t, s, cell) => { cell.gain = 400; t.beat(60) }), '还差一秒')
  assert(!run((t, s, cell) => { cell.gain = 390; t.beat(200) }), '入不敷出')
  assert(!run((t, s) => { t.beat(59); t.plug(s, battery(9e6)); t.beat(58) }), '最后一秒换一只满的')
  assert(!run((t, s, cell) => { t.beat(59); cell.stored = 9e6; t.beat(200) }), '一口气灌满也不算')
  assert(!run((t, s, cell) => { cell.gain = 390; t.beat(59); const big = battery(9e6, 390); t.plug(s, big); t.beat(58) }), '发电不够，换一只满的来凑')
  assert(!run((t, s, cell) => { cell.gain = 400; t.beat(40); t.unplug(s); t.beat(); t.plug(s, cell); t.beat(40) }), '中间断过')
}

// 字条在第一、三、六只箱子里，人在不同的楼里，走近才出现
function rescue(t, p, runs) {
  const got = []
  for (let i = 0; i < 6; i++) got.push(t.old.opened(t.server, p, t.city))
  assert.deepEqual(got.map(k => k !== 'nothing'), [true, false, true, false, false, true])
  assert.equal(t.old.opened(t.server, p, t.city), 'nothing')
  const s = t.site(p)
  assert.equal(new Set(s.leads.map(l => l.x + ',' + l.z)).size, 3)
  for (const l of s.leads) {
    assert(town(l.x >> 4, l.z >> 4).getBuildingId())
    const away = Math.max(Math.abs(l.x - s.x), Math.abs(l.z - s.z))
    assert(away >= 64 && away <= 152)
    assert.equal(l.id, '')
  }
  assert.deepEqual(got.filter(k => k !== 'nothing'), [0, 1, 2].map(i => ['meal', 'stairs', 'call'][(i + runs) % 3]))
  return s
}
{
  const t = setup(), p = t.player(1), q = t.player(2), far = t.player(3)
  t.teams[p.uuid] = t.teams[q.uuid] = 'red'
  ;[p, q, far].forEach((who, i) => { who.x += 10 * i; assert.equal(t.ride(who, 102 + 10 * i), 'arrive') })
  let s = rescue(t, p, 0)
  assert(t.has(p, 'note') && t.has(q, 'three') && !t.has(far, 'note'))
  t.beat()
  assert.equal(t.city.entities.size, 0)
  const find = kind => t.city.getEntity(t.site(p).leads.find(l => l.k === kind).id)
  const go = kind => {
    const l = t.site(p).leads.find(row => row.k === kind)
    Object.assign(p, {x: l.x, y: l.y, z: l.z})
    t.beat()
    const v = find(kind)
    assert(v.still && v.safe && v.kept && v.named === 'name.' + kind)
    assert(!t.city.canSeeSky(v.blockPosition()))
    return v
  }
  const cook = go('meal')
  p.hand = nothing
  assert.equal(t.old.talk(t.server, p, cook), 'ask')
  p.hand = food('minecraft:bread', 5)
  assert.equal(t.old.talk(t.server, p, cook), 'ask')
  assert.equal(p.hand.count, 1)
  assert.equal(t.old.talk(t.server, far, cook), 'stranger')
  for (const [id, want, left] of [['a:steak', 'ask', 4], ['a:steak', 'ask', 5], ['a:pie', 'ask', 4], ['a:stew', 'saved', 4]]) {
    p.hand = food(id, 8, 5)
    assert.equal(t.old.talk(t.server, p, cook), want)
    assert.equal(p.hand.count, left)
  }
  assert(!cook.live && t.has(p, 'meal') && t.has(q, 'meal'))
  Object.assign(p, {x: s.x, y: s.y + 1, z: s.z})
  t.beat()
  assert.equal(t.old.talk(t.server, p, [...t.city.entities.values()][0]), 'seat')
  assert.equal(last(p), 'seat')
  const keeper = go('stairs')
  t.city.dark = 11
  assert.equal(t.old.talk(t.server, p, keeper), 'ask')
  t.city.dark = 12
  assert.equal(t.old.talk(t.server, p, keeper), 'saved')
  const ear = go('call')
  assert.equal(t.old.talk(t.server, p, ear), 'ask')
  assert.equal(last(p), 'ask_lamp')
  // 人不见了，隔几秒才补，不会一直多出来
  ear.discard()
  t.beat(4)
  assert.equal(find('call'), null)
  t.beat(2)
  assert(find('call'))
  const cell = battery(1e9)
  t.plug(s, cell)
  // 走到她身边时月台没载入，灯亮不亮看不见，不能放行
  t.city.loaded = pos => Math.abs(pos.x - s.x) > 32 || Math.abs(pos.z - s.z) > 32
  t.beat()
  assert.equal(t.old.talk(t.server, p, find('call')), 'ask')
  assert.equal(last(p), 'ask_far')
  t.city.loaded = () => true
  t.beat()
  assert.equal(t.old.talk(t.server, p, find('call')), 'ask')
  assert.equal(last(p), 'ask_bell')
  const l = t.site(p).leads.find(row => row.k === 'call')
  t.city.getBlock(l.px + 4, l.py, l.pz).set('minecraft:bell')
  // 刚拔掉电，存过的灯不作数
  t.unplug(s)
  t.beat()
  assert.equal(t.old.talk(t.server, p, find('call')), 'ask')
  assert.equal(last(p), 'ask_lamp')
  t.plug(s, cell)
  t.beat()
  assert.equal(t.old.talk(t.server, p, find('call')), 'saved')
  // 三个人坐到月台上
  Object.assign(p, {x: s.x, y: s.y + 1, z: s.z})
  Object.assign(q, {x: s.x + 3, y: s.y + 1, z: s.z})
  t.beat()
  assert.equal([...t.city.entities.values()].length, 3)
  assert.equal(t.old.talk(t.server, p, [...t.city.entities.values()][0]), 'seat')
  t.unplug(s)
  t.beat()
  assert.equal(t.back(p), 'back', '没有灯只能自己回去')
  assert(t.has(p, 'home') && !t.has(p, 'last'))
  t.ride(p)
  t.plug(s, cell)
  t.beat()
  assert.equal(t.back(p), 'last')
  assert(p.level === t.over && q.level === t.over && far.level === t.city)
  assert(t.has(p, 'last') && t.has(q, 'last') && !t.has(p, 'again'))
  const homed = [...t.over.entities.values()]
  assert.deepEqual(homed.map(v => v.named).sort(), ['name.call', 'name.meal', 'name.stairs'])
  assert(homed.every(v => v.kept && !v.still && !v.safe))
  assert.equal(t.city.entities.size, 0)
  assert.equal(t.site(p).leads.length, 0)
  // 第二趟：要的东西换着来
  t.ride(p)
  rescue(t, p, 1)
}

// 走进楼里：楼顶、地下室、三类大楼
{
  const t = setup(), p = t.player(1)
  t.ride(p)
  Object.assign(p, {x: 8, y: 71 + 30 + 1, z: 8})
  t.beat()
  assert(t.has(p, 'high') && !t.has(p, 'deep') && !t.has(p, 'sights'))
  Object.assign(p, {y: 66})
  t.beat()
  assert(t.has(p, 'deep'))
  Object.assign(p, {x: 40, y: 72})
  t.beat()
  Object.assign(p, {x: 72})
  t.beat()
  assert(t.has(p, 'sights'))
}

// 箱子：右击只是伸手，界面真的弹出来才算。替身照原版的顺序走：发右击事件，开得了就倒出战利品，再弹界面
{
  const t = setup(), p = t.player(1), q = t.player(2), far = t.player(3)
  t.teams[p.uuid] = t.teams[q.uuid] = 'red'
  ;[p, q, far].forEach((who, i) => { who.x += 10 * i; t.ride(who, 102 + 10 * i); who.sneaking = false })
  t.city.cells = new Map()
  const menu = (...boxes) => { const list = boxes.map(b => ({container: b})); return {slots: {size: () => list.length, get: i => list[i]}} }
  const body = state => { const be = {saveWithoutMetadata: () => ({contains: k => k === 'LootTable' && state.full}), getCapability: () => ({orElse: none => none}), equals: o => o === be}; return be }
  const show = (who, m) => t.fire('opened', {player: who, server: t.server, inventoryContainer: m})
  const chest = (x, state = {}) => {
    const box = {full: true, blocked: false, ...state}
    t.city.cells.set(x + ',72,5', box.be = body(box))
    box.touch = who => t.fire('click', {player: who, hand: 'MAIN_HAND', item: {id: 'minecraft:air'}, level: t.city, server: t.server, block: {id: 'minecraft:chest', x, y: 72, z: 5}, cancel: () => assert.fail('不拦开箱')})
    box.click = who => {
      box.touch(who)
      if (box.blocked) return
      box.full = false
      show(who, menu({}, box.half ? new Pair(body({}), box.be) : box.be, {}))
    }
    return box
  }
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { t.server.tickCount++; t.fire('tick', {server: t.server}) } }
  const opened = who => t.site(who).opened
  // 被压住的箱子点六下，一张字条也没有
  const jammed = chest(5, {blocked: true})
  for (let i = 0; i < 6; i++) { jammed.click(p); tick() }
  assert.equal(opened(p), 0)
  assert(!t.has(p, 'note'))
  // 点过以后被漏斗抽空、原地换成别的箱子、转头开了别处的界面，都不算
  const drained = chest(20, {blocked: true})
  drained.touch(p); drained.full = false; tick(3)
  const swapped = chest(21, {blocked: true})
  swapped.touch(p); chest(21, {full: false}); tick(3)
  // 同一人、同一格、同一刻，菜单来自另一只新箱子，不能沿用旧箱子的首次点击。
  const first = chest(26, {blocked: true})
  first.touch(p)
  const next = chest(26, {full: false})
  show(p, menu(next.be))
  assert.equal(opened(p), 0, '替换后的箱子不能沿用原箱子的点击')
  const left = chest(27, {blocked: true})
  left.touch(p)
  const replaced = chest(27, {full: false})
  show(p, menu(new Pair(body({}), replaced.be)))
  assert.equal(opened(p), 0, '替换后的大箱子不能沿用原箱子的点击')
  const other = chest(22, {blocked: true})
  other.touch(p); other.full = false; show(p, menu(body({})))
  const stale = chest(23, {blocked: true})
  stale.touch(p); tick(); stale.full = false; show(p, menu(stale.be))
  const still = chest(24, {blocked: true})
  still.touch(p); show(p, menu(still.be))
  const mine = chest(25, {blocked: true})
  mine.touch(p); mine.full = false; show(q, menu(mine.be))
  assert.equal(opened(p), 0)
  // 搬开以后真打开，算一次；再点已经空了的不算
  jammed.blocked = false
  jammed.click(p); tick()
  assert.deepEqual([opened(p), t.site(p).leads.length], [1, 1])
  jammed.click(p); tick(3)
  assert.equal(opened(p), 1)
  // 同一刻两个人点，只算一次；被拦下的人先点、别队的人真打开，算打开的那一队。大箱子点哪一半都算
  const pair = chest(6, {half: true})
  pair.click(p); pair.click(q); tick()
  assert.equal(opened(p), 2)
  const guarded = chest(7, {blocked: true})
  guarded.click(p)
  guarded.blocked = false
  guarded.click(far); tick()
  assert.deepEqual([opened(p), opened(far)], [2, 1])
  // 潜行空手也能开箱
  p.sneaking = true
  chest(10).click(p); tick()
  assert.deepEqual([t.site(p).opened, t.site(p).leads.length], [3, 2])
  // 视距小的服务器，字条不写到看不见月台灯的地方
  const s = t.site(p)
  const reach = sight => Math.max(...Array.from({length: 40}, (_, n) => t.env.everlitOldHouse(t.old.info(t.city), {...s, leads: []}, n, sight))
    .map(l => Math.max(Math.abs(l.x - s.x), Math.abs(l.z - s.z)) / 16))
  const near = reach(2)
  assert(near <= 5 && reach(4) === near && reach(12) > near && reach(12) <= 9, [near, reach(4), reach(12)].join())
  t.server.sight = 4
  const pick = t.env.everlitOldHouse, asked = []
  t.env.everlitOldHouse = (...args) => { asked.push(args[3]); return pick(...args) }
  ;[11, 12, 13].forEach(x => { chest(x).click(p); tick() })
  assert.deepEqual(asked, [4])
  const l = t.site(p).leads[2]
  assert(Math.max(Math.abs(l.x - s.x), Math.abs(l.z - s.z)) <= near * 16)
}

// 其余事件：栏杆三十二根，刷怪笼五个，顶棚二十五块玻璃，月台的钟拆不走
{
  const t = setup(), p = t.player(1)
  t.ride(p)
  const s = t.site(p), fire = t.fire
  let kept = 0
  const broke = (id, x = 0, y = 0, z = 0, who = p) => fire('broken', {player: who, level: t.city, server: t.server, block: {id, x, y, z}, cancel: () => kept++})
  // 钟和托着它的那一块，谁来拆都不行，队里有没有人在城里都一样
  const thief = t.player(2)
  thief.level = t.city
  for (const who of [p, thief]) {
    kept = 0
    broke('minecraft:bell', s.x, s.y + 1, s.z, who)
    broke('minecraft:polished_andesite', s.x, s.y, s.z, who)
    assert.deepEqual([kept, last(who)], [2, 'bell_fixed'])
    p.level = t.over
  }
  p.level = t.city
  kept = 0
  // 别处的钟、石台上别的格子、创造模式都不拦；钟没了以后，下面那块也就随便拆
  broke('minecraft:bell', s.x + 1, s.y + 1, s.z)
  broke('minecraft:bell', s.x, s.y + 2, s.z)
  broke('minecraft:polished_andesite', s.x + 1, s.y, s.z)
  broke('minecraft:bell', s.x + 160, s.y + 1, s.z)
  p.creative = true
  broke('minecraft:bell', s.x, s.y + 1, s.z)
  p.creative = false
  t.city.getBlock(s.x, s.y + 1, s.z).set('minecraft:air')
  broke('minecraft:polished_andesite', s.x, s.y, s.z)
  t.city.getBlock(s.x, s.y + 1, s.z).set('minecraft:bell')
  assert.equal(kept, 0)
  // 后来搭好的月台也认得
  thief.level = t.over
  assert.equal(t.ride(thief), 'arrive')
  const r = t.site(thief)
  broke('minecraft:bell', r.x, r.y + 1, r.z)
  assert.equal(kept, 1)
  // 分片和挪开的残片不算月台
  t.data.putString('everlit_oldtown_site_x_broken', JSON.stringify({...s, x: 5000}))
  t.data.putString('everlit_oldtown_site_x.1', JSON.stringify({...s, x: 6000}))
  assert.deepEqual(plain(t.env.everlitOldSites(t.server)).map(row => row.x).sort(), [s.x, r.x].sort())
  // 换世界以后名单重扫，不沿用上一个世界的
  t.data.remove('everlit_oldtown_site_' + t.old.scope(thief))
  t.fire('loaded', {server: t.server})
  broke('minecraft:bell', r.x, r.y + 1, r.z)
  assert.equal(kept, 1)
  broke('minecraft:bell', s.x, s.y + 1, s.z)
  assert.equal(kept, 2)
  for (let i = 0; i < 31; i++) broke('minecraft:iron_bars')
  assert(!t.has(p, 'scrap'))
  broke('minecraft:iron_bars')
  for (let i = 0; i < 5; i++) broke('minecraft:spawner')
  assert(t.has(p, 'scrap') && t.has(p, 'nest'))
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    assert(!t.has(p, 'roof'))
    const block = t.city.getBlock(s.x + dx, s.y + 4, s.z + dz)
    block.set('minecraft:blue_stained_glass')
    fire('placed', {player: p, level: t.city, server: t.server, block})
  }
  assert(t.has(p, 'roof'))
  let stopped = 0
  p.sneaking = true
  p.level = t.over
  fire('click', {player: p, hand: 'MAIN_HAND', item: {id: 'minecraft:compass'}, level: t.over, server: t.server, block: {id: 'minecraft:bell', x: 102, y: 64, z: 100}, cancel: () => stopped++})
  assert.equal(stopped, 1)
  assert.equal(p.level, t.city)
}

// 同高度的远处玻璃不应触碰月台，更不应等待月台区块加载。
{
  const t = setup(), p = t.player(1)
  t.ride(p)
  const s = t.site(p)
  function place(dx) {
    const block = {x: s.x + dx, y: s.y + 4, z: s.z, hasTag: () => true}
    t.hooks.placed.forEach(run => run({player: p, level: t.city, server: t.server, block}))
  }
  let reads = 0
  const get = t.city.getBlock
  t.city.getBlock = (...args) => { reads++; return get(...args) }
  place(3)
  assert.equal(reads, 0, '顶棚外一格也不应扫描月台')
  t.city.ready = false
  place(640)
  place(0)
  assert.equal(reads, 0, '未就绪的区块不能读取')
  t.city.ready = true
  p.creative = true
  place(0)
  assert.equal(reads, 0, '创造放置不授予凭据')
  assert(!t.has(p, 'roof'))
}

// 月台搭好以后归玩家：换掉的地板、立柱、箱子都不动。钟没了也不补，拆一口补一口就成了白送的金子
{
  const t = setup(), p = t.player(1)
  t.ride(p)
  const s = t.site(p), at = (dx, dy, dz) => t.city.getBlock(s.x + dx, s.y + dy, s.z + dz)
  at(1, 0, 1).set('minecraft:barrel')
  at(2, 2, 2).set('minecraft:chest')
  at(1, 1, -1).set('minecraft:crafting_table')
  at(-1, 0, -1).set('minecraft:air')
  at(0, 1, 0).set('minecraft:air')
  const now = JSON.stringify([...t.city.blocks])
  t.beat(600)
  assert.equal(JSON.stringify([...t.city.blocks]), now)
  const said = () => p.heard.filter(m => m.key === 'bell_gone').length
  assert.equal(said(), 1)
  // 钟没了、钟位摆了别的，石台上哪一格都能当钟用
  let stopped = 0
  const use = (x, y, z, id) => t.fire('click', {player: p, hand: 'MAIN_HAND', item: {id: 'minecraft:compass'}, level: p.level, server: t.server, block: {id, x, y, z}, cancel: () => stopped++})
  use(s.x + 3, s.y, s.z, 'minecraft:stone_bricks')
  assert.equal(stopped, 0, '石台外面不算')
  use(s.x + 1, s.y, s.z, 'minecraft:polished_andesite')
  assert.deepEqual([stopped, p.level], [1, t.over])
  t.ride(p)
  at(0, 1, 0).set('minecraft:barrel')
  use(s.x + 1, s.y, s.z, 'minecraft:polished_andesite')
  assert.deepEqual([stopped, p.level], [2, t.over])
  // 自己放一口回去：石台只是石台，再没了再说一声
  t.ride(p)
  at(0, 1, 0).set('minecraft:bell')
  t.beat(3)
  use(s.x + 1, s.y, s.z, 'minecraft:polished_andesite')
  assert.deepEqual([stopped, p.level], [2, t.city])
  const before = said()
  at(0, 1, 0).set('minecraft:air')
  t.beat(3)
  assert.equal(said(), before + 1)
}

// 搭好以后被别的队认领：不抽人家的电，不改灯，庇护和计时作废，字条照旧，车还能坐。认领撤了从头数
{
  const t = setup(), p = t.player(1)
  t.ride(p)
  const s = t.site(p), plot = DIM + ' ' + (s.x >> 4) + ' ' + (s.z >> 4), shelter = t.env.global.everlitOldtownShelter
  t.beat()
  t.claims[plot] = ['someone']
  const theirs = battery(40000), look = () => JSON.stringify([...t.city.blocks])
  t.plug(s, theirs)
  const now = look()
  t.beat(60)
  assert.deepEqual([theirs.stored, look(), t.lit(p), t.has(p, 'power'), shelter(DIM, s.x, s.z)], [40000, now, false, false, false])
  assert.equal(p.heard.filter(m => m.key === 'claimed').length, 1)
  assert.equal(t.back(p), 'back')
  assert.equal(t.ride(p), 'arrive')
  assert.equal(look(), now, '来回都不动人家的方块')
  // 自己队认领的照常
  t.claims[plot] = [p.uuid]
  theirs.stored = 1e6
  t.beat(200)
  assert(t.lit(p) && t.has(p, 'power'))
  t.claims[plot] = ['someone']
  const left = theirs.stored
  t.beat(5)
  assert(!t.lit(p) && theirs.stored === left)
  delete t.claims[plot]
  t.beat(299)
  assert(!t.has(p, 'steady'))
  t.beat()
  assert(t.has(p, 'steady'))
  // 办妥的人也不往人家地里放
  t.claims[plot] = ['someone']
  for (let i = 0; i < 6; i++) t.old.opened(t.server, p, t.city)
  const site = t.old.site(t.server, t.old.scope(p))
  site.leads.forEach(l => { l.done = true })
  t.old.keep(t.server, t.old.scope(p), site)
  t.beat(10)
  assert.equal(t.city.entities.size, 0)
  delete t.claims[plot]
  t.beat(3)
  assert.equal(t.city.entities.size, 3)
}

// 第一次选的地方已经有人认领，或摆着箱子：不搭，接着找下一处
for (const spoil of [(t, s) => { t.claims[DIM + ' ' + (s.x >> 4) + ' ' + (s.z >> 4)] = ['someone'] },
  (t, s) => { t.city.cells = new Map([[[s.x + 2, s.y, s.z - 2].join(','), {saveWithoutMetadata: () => ({contains: () => false})}]]) }]) {
  const t = setup(), p = t.player(1)
  t.call(p)
  while (!t.site(p)) t.old.hunt(t.server, 50)
  const first = t.site(p)
  spoil(t, first)
  t.old.queue(t.server)
  assert.equal(t.site(p), null)
  assert.equal(t.city.blocks.size, 0)
  for (let i = 0; i < 60 && p.level === t.over; i++) { t.old.hunt(t.server, 50); t.old.queue(t.server) }
  assert.equal(p.level, t.city)
  assert.notDeepEqual([t.site(p).x, t.site(p).z], [first.x, first.z])
}

// 落点：脚、头、脚下都要看。堵死了就不走，什么都不改，清开以后能再试
{
  const t = setup(), p = t.player(1), stand = (level, x, y, z) => t.old.stand(level, x, y, z) != null
  const lab = (floor, feet, head) => { [floor, feet, head].forEach((id, i) => t.over.getBlock(500, 99 + i, 500).set('minecraft:' + id)); return stand(t.over, 500, 100, 500) }
  // 站定以后脚的高度也要对
  for (const [foot, ...row] of [[100, 'stone', 'air', 'air'], [99.5, 'stone_slab', 'air', 'air'], [99.9375, 'dirt_path', 'air', 'air'], [100, 'stone', 'grass', 'air'],
    [100.0625, 'stone', 'white_carpet', 'air'], [100.1875, 'stone', 'oak_trapdoor_shut', 'air'], [100, 'stone', 'oak_trapdoor_north', 'air']]) {
    assert(lab(...row), row.join())
    assert.equal(t.old.stand(t.over, 500, 100, 500), foot, row.join())
  }
  // 竖着的活板门贴在边上，下面是空的，人会从中间漏下去
  t.over.getBlock(500, 98, 500).set('minecraft:air')
  for (const side of ['north', 'south', 'west', 'east']) assert(!lab('oak_trapdoor_' + side, 'air', 'air'), side)
  for (const row of [['air', 'air', 'air'], ['stone', 'stone', 'air'], ['stone', 'air', 'stone'], ['oak_fence', 'air', 'air'], ['lava', 'air', 'air'], ['stone', 'lava', 'air'],
    ['stone', 'water', 'air'], ['stone', 'fire', 'air'], ['magma_block', 'air', 'air'], ['campfire', 'air', 'air'], ['stone', 'powder_snow', 'air'], ['stone', 'air', 'cobweb'], ['stone', 'stone_slab', 'air'], ['stone', 'air', 'white_carpet'], ['stone', 'nether_portal', 'air']]) assert(!lab(...row), row.join())
  t.ride(p)
  const s = t.site(p)
  t.back(p)
  // 去和回两头：首选那格的地板换成竖着的活板门，下面掏空，换旁边一格
  for (const [level, x, y, z, go] of [[t.city, s.x, s.y, s.z + 1, () => t.ride(p)], [t.over, 102, 63, 101, () => t.back(p)]]) {
    const old = level.getBlock(x, y, z).id
    level.getBlock(x, y, z).set('minecraft:oak_trapdoor_east'); level.getBlock(x, y - 1, z).set('minecraft:air')
    go()
    assert(p.level === level && !(Math.floor(p.x) === x && Math.floor(p.z) === z), '没有落在活板门上')
    level.getBlock(x, y, z).set(old); level.getBlock(x, y - 1, z).set(old)
  }
  // 南边那格封上，换到旁边；四周全封上，不发车
  t.city.getBlock(s.x, s.y + 1, s.z + 1).set('minecraft:stone'); t.city.getBlock(s.x, s.y + 2, s.z + 1).set('minecraft:stone')
  assert.equal(t.ride(p), 'arrive')
  assert(stand(t.city, Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) && p.z !== s.z + 1.5)
  t.back(p)
  const wall = (level, b, reach, id) => { for (let x = -reach; x <= reach; x++) for (let z = -reach; z <= reach; z++) for (let y = -3; y <= 4; y++) if (x || y || z) level.getBlock(b[0] + x, b[1] + y, b[2] + z).set(id) }
  wall(t.city, [s.x, s.y + 1, s.z], 6, 'minecraft:stone')
  const kept = plain(t.data.keys())
  assert.equal(t.call(p), 'crowded')
  assert.deepEqual([p.level, last(p), plain(t.data.keys())], [t.over, 'crowded', kept])
  wall(t.city, [s.x, s.y + 1, s.z], 6, 'minecraft:air'); wall(t.city, [s.x, s.y + 1, s.z], 0, 'minecraft:air')
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) t.city.getBlock(s.x + x, s.y, s.z + z).set('minecraft:stone')
  assert.equal(t.ride(p), 'arrive')
  // 出发的钟四周和顶上都封死：改送出生点。出生点也站不下，就留在城里，票还在
  wall(t.over, [102, 64, 100], 4, 'minecraft:stone')
  const spawn = id => { for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) t.over.getBlock(x, 64, z).set(id) }
  spawn('minecraft:lava')
  assert.equal(t.back(p), 'stay')
  assert.deepEqual([p.level, last(p)], [t.city, 'nowhere'])
  assert.deepEqual(t.ride0(p), {x: 102, y: 64, z: 100, late: 0})
  spawn('minecraft:air')
  assert.equal(t.back(p), 'back')
  assert.deepEqual([p.level, last(p), p.x, p.z, t.ride0(p)], [t.over, 'walled_bell', 0.5, 0.5, null])
}

// 传送被拦下：去程不记票、不发凭据；回程不发“带回消息”
{
  const t = setup(), p = t.player(1)
  t.server.deny = (who, dim) => dim === DIM
  t.ride(p)
  assert.deepEqual([p.level, last(p), t.ride0(p), t.has(p, 'arrive')], [t.over, 'stuck', null, false])
  t.server.deny = () => false
  t.ride(p)
  t.old.opened(t.server, p, t.city)
  t.server.deny = (who, dim) => dim === OVER
  assert.equal(t.back(p), 'stay')
  assert(!t.has(p, 'home') && t.ride0(p))
  t.server.deny = () => false
  assert.equal(t.back(p), 'back')
  assert(t.has(p, 'home'))
}

// 传送被挪了地方：挪进墙里不算到，换出生点；出生点也被挪进墙里，就送回月台，票和进度原样。挪到能站的地方照样算
{
  const inside = at => [at[0] + 1, at[1] + 1, at[2]]
  for (const [drift, want] of [
    [(who, dim, at) => dim === OVER && at[0] > 50 ? inside(at) : at, 'spawn'],
    [(who, dim, at) => dim === OVER ? inside(at) : at, 'stay'],
    [(who, dim, at) => dim === OVER && at[0] > 50 ? [at[0] - 1, at[1], at[2]] : at, 'shifted']]) {
    const t = setup(), p = t.player(1), s = ready(t, p), before = t.site(p)
    // 钟和出生点东边各垒一堵墙，挪过去正好在石头里
    for (const [x, z] of [[103, 101], [1, 0]]) for (let y = 64; y < 68; y++) t.over.getBlock(x, y, z).set('minecraft:stone')
    const from = [p.x, p.y, p.z]
    t.server.drift = drift
    const said = t.back(p)
    if (want === 'stay') {
      assert.equal(said, 'stay')
      assert.deepEqual([p.level, p.x, p.y, p.z, last(p)], [t.city, ...from, 'stuck'])
      assert.deepEqual(t.site(p), before)
      assert(t.ride0(p) && !t.has(p, 'last') && t.over.entities.size === 0)
      t.server.drift = (who, dim, at) => at
      assert.equal(t.back(p), 'last')
    } else assert.equal(said, 'last')
    assert(p.level === t.over && t.old.foot(t.over, p.x, p.y, p.z) != null)
    assert.equal(p.x < 50, want === 'spawn')
    assert.deepEqual([t.over.entities.size, t.site(p).runs, t.ride0(p)], [3, 1, null])
  }
  // 去程也一样：挪进墙里就送回钟边，不记票
  const t = setup(), p = t.player(1)
  t.ride(p); t.back(p)
  const s = t.site(p), at = [p.x, p.y, p.z]
  for (let y = 1; y < 5; y++) t.city.getBlock(s.x + 1, s.y + y, s.z + 1).set('minecraft:stone')
  t.server.drift = (who, dim, to) => dim === DIM ? inside(to) : to
  assert.equal(t.call(p), 'stuck')
  assert.deepEqual([p.level, p.x, p.y, p.z, t.ride0(p)], [t.over, ...at, null])
}

// 末班车：发车人到家、三个人落地，才销掉这一趟。谁没走成谁再试，不丢人也不多发
function ready(t, ...crew) {
  const p = crew[0]
  crew.forEach(who => { t.teams[who.uuid] = 'red'; t.ride(who) })
  for (let i = 0; i < 6; i++) t.old.opened(t.server, p, t.city)
  const s = t.old.site(t.server, 'red')
  s.leads.forEach(l => { l.done = true; l.id = '' })
  t.old.keep(t.server, 'red', s)
  t.plug(s, battery(1e9))
  crew.forEach(who => Object.assign(who, {x: s.x + 1, y: s.y + 1, z: s.z}))
  t.beat(2)
  assert.equal(t.city.entities.size, 3)
  return s
}
{
  const t = setup(), p = t.player(1), q = t.player(2)
  const s = ready(t, p, q), before = t.site(p)
  const same = () => { assert.deepEqual(t.site(p), before); assert.equal(t.city.entities.size, 3); assert.equal(t.over.entities.size, 0); assert(!t.has(p, 'last') && !t.has(q, 'last')) }
  // 发车人被拦下
  t.server.deny = () => true
  assert.equal(t.back(p), 'stay')
  assert.equal(p.level, t.city)
  same()
  // 发车人到了，村民只落下两个：收回来，人还在月台等
  t.server.deny = () => false
  t.over.refuse = 3
  assert.equal(t.back(p), 'back')
  assert.deepEqual([p.level, q.level, last(p)], [t.over, t.city, 'folk_lost'])
  same()
  t.over.refuse = 0
  // 再坐一趟。这次同行的人被拦下，发车人成功
  t.ride(p)
  Object.assign(p, {x: s.x + 1, y: s.y + 1, z: s.z})
  t.beat()
  t.server.deny = who => who === q
  assert.equal(t.back(p), 'last')
  assert.deepEqual([p.level, q.level], [t.over, t.city])
  assert(t.has(p, 'last') && !t.has(q, 'last'))
  assert.equal(t.over.entities.size, 3)
  assert.deepEqual([t.site(p).runs, t.site(p).leads.length, t.city.entities.size], [1, 0, 0])
  // 落下的人存着这一趟，重启、重登以后自己回来时补上，三个人不会再多出来
  t.data.restart()
  assert.equal(t.ride0(q).late, 1)
  t.server.deny = () => false
  assert.equal(t.back(q), 'back')
  assert(t.has(q, 'last') && !t.has(q, 'again'))
  assert.deepEqual([q.level, t.ride0(q), t.over.entities.size], [t.over, null, 3])
}
// 三位乘客比玩家高，落地以后按他们自己的身子量，不能照抄发车人的落点。
const tall = level => mob => {
  const box = new AABB(mob.x - 0.3, mob.y, mob.z - 0.3, mob.x + 0.3, mob.y + 1.95, mob.z + 0.3)
  const wet = []
  for (let x = Math.floor(box.x1 + 1e-7); x <= Math.floor(box.x2 - 1e-7); x++) for (let z = Math.floor(box.z1 + 1e-7); z <= Math.floor(box.z2 - 1e-7); z++) for (let y = Math.floor(mob.y); y <= Math.floor(mob.y + 1.94); y++) wet.push(level.getBlock(x, y, z).id)
  return level.noCollision(box) && !wet.some(id => /:(water|lava|fire)$/.test(id))
}
{
  const cell = [102, 64, 101]
  const low = feet => t => { t.over.getBlock(...cell).set('minecraft:' + feet); t.over.getBlock(102, 66, 101).set('minecraft:stone') }
  // 地毯或关着的活板门加两格高的顶：人站得下，村民差一点。人照样落在这一格，三位换到旁边
  for (const feet of ['white_carpet', 'oak_trapdoor_shut']) {
    const t = setup(), p = t.player(1)
    ready(t, p)
    low(feet)(t)
    assert.equal(t.back(p), 'last')
    assert.deepEqual([Math.floor(p.x), Math.floor(p.z)], [102, 101], feet)
    const folk = [...t.over.entities.values()]
    assert(folk.length === 3 && folk.every(tall(t.over)), feet + ' 三位都不能卡进石头')
    assert(folk.every(v => Math.abs(v.x - p.x) <= 4 && Math.abs(v.z - p.z) <= 4 && v.y === 64))
    assert.deepEqual([t.site(p).runs, t.site(p).leads.length, t.has(p, 'last')], [1, 0, true])
  }
  // 紧挨着的一圈也这么低，就去再外面一圈。站在半砖上回来，脚边那格够高，三位就在脚边
  {
    const t = setup(), p = t.player(1)
    ready(t, p)
    for (let x = 101; x <= 103; x++) for (let z = 100; z <= 102; z++) if (x !== 102 || z !== 100) { t.over.getBlock(x, 64, z).set('minecraft:white_carpet'); t.over.getBlock(x, 66, z).set('minecraft:stone') }
    assert.equal(t.back(p), 'last')
    assert([...t.over.entities.values()].every(v => tall(t.over)(v) && Math.max(Math.abs(v.x - 102.5), Math.abs(v.z - 101.5)) === 2))
    const h = setup(), q = h.player(1)
    ready(h, q)
    h.over.getBlock(102, 63, 101).set('minecraft:stone_slab')
    assert.equal(h.back(q), 'last')
    assert.equal(q.y, 63.5)
    assert([...h.over.entities.values()].every(v => v.x === 102.5 && v.y === 63.5 && v.z === 101.5))
  }
  // 月台上的三个座位也按村民的身高排
  {
    const t = setup(), p = t.player(1), s = ready(t, p)
    ;[...t.city.entities.values()].forEach(v => v.discard())
    for (let x = -2; x <= 2; x++) for (let z = -1; z <= 2; z++) if (x || z) { t.city.getBlock(s.x + x, s.y + 1, s.z + z).set('minecraft:white_carpet'); t.city.getBlock(s.x + x, s.y + 3, s.z + z).set('minecraft:stone') }
    t.beat(6)
    assert(t.city.entities.size === 3 && [...t.city.entities.values()].every(tall(t.city)))
  }
  // 候车时也要用实际脚面高度。头顶够高时，三位各站回原位。
  {
    const t = setup(), p = t.player(1), s = ready(t, p)
    for (const v of t.city.entities.values()) v.discard()
    t.city.getBlock(s.x - 1, s.y + 1, s.z + 2).set('minecraft:white_carpet')
    t.city.getBlock(s.x + 1, s.y + 1, s.z + 2).set('minecraft:oak_trapdoor_shut')
    t.city.getBlock(s.x + 1, s.y, s.z - 1).set('minecraft:stone_slab')
    t.beat(6)
    const waiting = [...t.city.entities.values()]
    assert.deepEqual(waiting.map(v => v.y - s.y).sort((a, b) => a - b), [0.5, 1 + 1 / 16, 1 + 3 / 16], '候车不能埋进地毯、活板门或悬在半砖上')
    assert(waiting.every(tall(t.city)))
    assert.equal(t.back(p), 'last')
  }
  // 楼里等着的人也按脚下实高放：地毯不埋脚，半砖不悬空；顶太矮、站不直的格子换一格。登记的格子仍是整数，找钟和补人都靠它
  for (const [id, up, roof, dy] of [['white_carpet', 0, 'air', 1 / 16], ['stone_slab', -1, 'air', -0.5], ['white_carpet', 0, 'stone', 0]]) {
    const t = setup(), p = t.player(1)
    t.ride(p)
    for (let i = 0; i < 6; i++) t.old.opened(t.server, p, t.city)
    const l = t.site(p).leads[0], spot = t.old.room(t.city, l)
    t.city.getBlock(spot.x, spot.y + up, spot.z).set('minecraft:' + id)
    t.city.getBlock(spot.x, spot.y + 2, spot.z).set('minecraft:' + roof)
    Object.assign(p, {x: l.x, y: l.y, z: l.z})
    t.beat()
    const now = t.site(p).leads[0], v = t.city.getEntity(now.id)
    assert(tall(t.city)(v), id + roof)
    assert.equal(v.y, spot.y + dy)
    assert.equal(now.py, spot.y)
    assert.equal(now.px === spot.x && now.pz === spot.z, roof === 'air')
    // 人没了，原来那格又被填上：在楼里另找，不塞回墙里；没填就回原位
    v.discard()
    if (dy > 0) for (let y = 0; y < 3; y++) t.city.getBlock(now.px, now.py + y, now.pz).set('minecraft:stone')
    t.beat(6)
    const again = t.site(p).leads[0], w = t.city.getEntity(again.id)
    assert(tall(t.city)(w))
    assert.equal(again.px === now.px && again.pz === now.pz, dy <= 0)
  }
  // 座位和附近都被堵住，先不把人放进墙。腾出一格后再等一拍，三条线索仍然在。
  {
    const t = setup(), p = t.player(1), s = ready(t, p)
    for (const v of t.city.entities.values()) v.discard()
    const block = (x, y, z) => t.city.getBlock(s.x + x, s.y + y, s.z + z)
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) {
      for (let y = 0; y <= 3; y++) if (x || z || y !== 1) block(x, y, z).set('minecraft:stone')
    }
    block(1, 1, 0).set('minecraft:white_carpet')
    block(1, 2, 0).set('minecraft:air')
    t.beat(6)
    assert.equal(t.city.entities.size, 0, '找不到候车位置时别用原来的堵死座位')
    assert.equal(t.site(p).leads.length, 3)
    // 三个人一轮只找一次，隔五秒再找
    const look = t.city.noCollision
    let tries = 0
    t.city.noCollision = box => { tries++; return look(box) }
    const spent = []
    for (let i = 0; i < 10; i++) { tries = 0; t.beat(); spent.push(tries) }
    assert.equal(spent.filter(n => n > 0).length, 2, spent.join())
    assert(Math.max(...spent) <= 2 * (3 + 168 * 4 + 1), '三个人合起来只找一遍：' + spent.join())
    block(1, 1, 0).set('minecraft:air')
    t.beat(5)
    assert(t.city.entities.size === 3 && [...t.city.entities.values()].every(tall(t.city)))
    assert.equal(t.site(p).runs, 0)
  }
  // 三人分头获救，同一座堵住的月台仍然只隔五秒找一次。认领交还时先看一眼空位。
  {
    const t = setup(), p = t.player(1)
    t.ride(p)
    for (let i = 0; i < 6; i++) t.old.opened(t.server, p, t.city)
    const s = t.site(p), plot = DIM + ' ' + (s.x >> 4) + ' ' + (s.z >> 4), power = battery(40000)
    t.plug(s, power)
    for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) {
      t.city.getBlock(s.x + x, s.y + 3, s.z + z).set('minecraft:stone')
      if (x || z) t.city.getBlock(s.x + x, s.y + 1, s.z + z).set('minecraft:white_carpet')
    }
    const scans = [], look = t.env.everlitOldBeside
    let second = 0
    t.env.everlitOldBeside = (...args) => {
      if (args[0] === t.city && args[2] === 6) scans.push(second)
      return look(...args)
    }
    for (second = 1; second <= 16; second++) {
      if (second <= 3) {
        const now = t.site(p)
        now.leads[second - 1].done = true
        t.old.keep(t.server, t.old.scope(p), now)
      }
      t.beat()
    }
    assert.deepEqual(scans, [1, 6, 11, 16], '错开获救时也只隔五秒找一次')
    const before = power.stored
    t.claims[plot] = ['someone']
    for (const [x, z] of [[-1, 2], [1, 2], [1, -1]]) t.city.getBlock(s.x + x, s.y + 1, s.z + z).set('minecraft:air')
    t.beat(8)
    assert.deepEqual([t.city.entities.size, power.stored, scans.length], [0, before, 4])
    delete t.claims[plot]
    t.beat()
    assert.equal(t.city.entities.size, 3, '收回月台的第一拍就放到已经腾出的座位')
    assert(t.lit(p) && [...t.city.entities.values()].every(tall(t.city)))
    assert.equal(t.back(p), 'last')
    assert.deepEqual([t.over.entities.size, t.city.entities.size, t.site(p).runs, t.site(p).leads.length], [3, 0, 1, 0])
  }
  // 月台堵着、三位没现身，灯亮着照样能一起走，到家的还是三位
  {
    const t = setup(), p = t.player(1), s = ready(t, p)
    for (const v of t.city.entities.values()) v.discard()
    for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) {
      t.city.getBlock(s.x + x, s.y + 3, s.z + z).set('minecraft:stone')
      if (x || z) t.city.getBlock(s.x + x, s.y + 1, s.z + z).set('minecraft:white_carpet')
    }
    t.beat(6)
    assert.equal(t.city.entities.size, 0)
    assert.equal(t.back(p), 'last')
    assert([...t.over.entities.values()].every(tall(t.over)))
    assert.deepEqual([t.over.entities.size, t.city.entities.size, t.site(p).runs, t.site(p).leads.length], [3, 0, 1, 0])
  }
  // 四周都压成这么低：人回得来，三位住不下，进度原样留着，清开以后再坐一趟，三位不多不少
  {
    const t = setup(), p = t.player(1), s = ready(t, p), before = t.site(p)
    const roof = (feet, head) => { for (let x = 90; x <= 115; x++) for (let z = 90; z <= 112; z++) { if (x !== 102 || z !== 100) t.over.getBlock(x, 64, z).set(feet); t.over.getBlock(x, 66, z).set(head) } }
    roof('minecraft:white_carpet', 'minecraft:stone')
    assert.equal(t.back(p), 'back')
    assert.deepEqual([p.level, last(p), t.over.entities.size, t.city.entities.size, t.has(p, 'last')], [t.over, 'folk_lost', 0, 3, false])
    assert.deepEqual(t.site(p), before)
    roof('minecraft:air', 'minecraft:stone')
    t.ride(p)
    Object.assign(p, {x: s.x + 1, y: s.y + 1, z: s.z})
    t.beat()
    assert.equal(t.back(p), 'last', '正好两格高的过道，三位站得下')
    assert([...t.over.entities.values()].every(tall(t.over)))
    assert.deepEqual([t.over.entities.size, t.city.entities.size, t.site(p).runs], [3, 0, 1])
  }
  // 发车人被挪到旁边一格，原来那一格同时被石头填上：三位跟着人走，不去原来那格
  {
    const t = setup(), p = t.player(1)
    ready(t, p)
    t.server.drift = (who, dim, at) => { if (dim === OVER) for (let y = 64; y < 67; y++) t.over.getBlock(...[102, y, 101]).set('minecraft:stone'); return dim === OVER ? [at[0] - 1, at[1], at[2]] : at }
    assert.equal(t.back(p), 'last')
    assert([...t.over.entities.values()].every(v => tall(t.over)(v) && Math.floor(v.x) === 101))
  }
  // 村民放下去以后又被别的东西挪进石头：收回来，一个不留，进度不动
  {
    const t = setup(), p = t.player(1)
    ready(t, p)
    const before = t.site(p)
    t.over.nudge = mob => { if (t.over.entities.size === 2) mob.y -= 1 }
    assert.equal(t.back(p), 'back')
    assert.deepEqual([last(p), t.over.entities.size, t.city.entities.size], ['folk_lost', 0, 3])
    assert.deepEqual(t.site(p), before)
  }
}
// 人被挪偏一点，身子会跨到隔壁那一格。那一格是岩浆、水、火或仙人掌都不算站稳，换出生点；是空地、没跨过去，照常
// 首选那一格是 (102, 64, 101)，正中 102.5。偏 0.2 刚好贴边，偏 0.35 跨进隔壁五厘米
for (const [id, at, dx, dz, safe, dy = 0] of [['lava', [103, 64, 101], 0.35, 0, false], ['lava', [103, 65, 101], 0.35, 0, false], ['lava', [101, 64, 101], -0.35, 0, false], ['lava', [103, 64, 102], 0.35, 0.35, false],
  ['water', [103, 64, 101], 0.35, 0, false], ['fire', [102, 64, 102], 0, 0.35, false], ['fire', [103, 64, 100], 1, -0.35, false], ['air', [103, 64, 100], 1, -0.35, true], ['water', [102, 66, 101], 0, 0, false, 1], ['air', [102, 66, 101], 0, 0, true, 1], ['magma_block', [103, 63, 101], 0.35, 0, false],
  ['air', [103, 64, 101], 0.35, 0, true], ['lava', [103, 64, 101], 0.15, 0, true], ['lava', [103, 64, 101], 0.2, 0, true], ['lava', [103, 64, 101], -0.35, 0, true]]) {
  const t = setup(), p = t.player(1)
  t.ride(p)
  t.over.getBlock(...at).set('minecraft:' + id)
  t.server.drift = (who, dim, to) => dim === OVER && to[0] > 50 ? [to[0] + dx, to[1] + dy, to[2] + dz] : to
  assert.equal(t.back(p), 'back')
  assert.equal(p.x > 50, safe, [id, at, dx, dz, dy].join())
}
// 同队也要符合乘车条件。旁观、创造和已死亡的队员不领字条，也不被末班车带走或补记车票。
for (const disable of [who => { who.isSpectator = () => true }, who => { who.creative = true }, who => { who.alive = false }]) {
  const t = setup(), p = t.player(1), q = t.player(2), r = t.player(3)
  ready(t, p, q, r)
  disable(q)
  const before = t.ride0(q)
  assert.equal(t.back(p), 'last')
  assert(q.level === t.city && !t.has(q, 'last'), '不符合条件的队员应当留在原地')
  assert.deepEqual(t.ride0(q), before)
  assert(r.level === t.over && t.has(r, 'last') && !t.ride0(r))

  const n = setup(), a = n.player(1), b = n.player(2)
  n.teams[a.uuid] = n.teams[b.uuid] = 'red'
  n.ride(a)
  n.ride(b)
  disable(b)
  for (let i = 0; i < 6; i++) n.old.opened(n.server, a, n.city)
  assert(n.has(a, 'note') && n.has(a, 'three'))
  assert(!n.has(b, 'note') && !n.has(b, 'three'))
}
// 没有钟也能发末班车：钟位被占的时候，点石台一样走
{
  const t = setup(), p = t.player(1), s = ready(t, p)
  t.city.getBlock(s.x, s.y + 1, s.z).set('minecraft:barrel')
  assert.equal(t.old.bell(t.server, p, t.city, {x: s.x - 1, y: s.y, z: s.z}), 'last')
}

// 存档：队伍再多也不会一起丢。写盘按 65,535 字节的真规矩走，重启两次逐项比对
{
  const data = bank(), t = setup(data)
  const team = Array.from({length: 130}, (_, i) => t.player(i + 1))
  const book = {}
  team.forEach((p, i) => {
    const scope = t.old.scope(p)
    const lead = k => ({k: ['meal', 'stairs', 'call'][k], x: i * 480 + k, y: 71, z: k * 99, floor: 2, done: k === 0, fed: ['a:steak', 'a:pie'], id: p.uuid, seat: p.uuid, px: i, py: 72, pz: k})
    book[scope] = {x: i * 480 + 8, y: 71, z: 8, opened: 6, leads: [0, 1, 2].map(lead), runs: i, built: true}
    t.old.keep(t.server, scope, book[scope])
    data.putString('everlit_oldtown_ride_' + p.uuid, JSON.stringify({x: i, y: 64, z: -i, late: 0}))
  })
  assert(JSON.stringify(book).length > 65535)
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(data.restart(), [])
    const again = setup(data)
    for (const scope in book) assert.deepEqual(plain(again.old.site(again.server, scope)), book[scope])
    team.forEach((p, n) => assert.equal(JSON.parse(data.getString('everlit_oldtown_ride_' + p.uuid)).x, n))
    assert.deepEqual(again.errors, [])
  }
  // 早先的一整条拆成一队一条，回程票跟着账号走，第二次开服不再动
  const homes = Object.fromEntries(Array.from({length: 300}, (_, i) => ['acc-' + i, [i, 64, -i]]))
  const old = {r: 7, sites: {red: {...book['solo-' + team[4].uuid], homes, lit: true}, blue: {...book['solo-' + team[5].uuid], homes: {}, lit: false}}}
  const legacy = bank({everlit_oldtown_v1: JSON.stringify(old)})
  const moved = setup(legacy)
  assert.deepEqual(plain(moved.old.site(moved.server, 'red')), book['solo-' + team[4].uuid])
  assert.deepEqual(plain(moved.old.site(moved.server, 'blue')), book['solo-' + team[5].uuid])
  assert.deepEqual(JSON.parse(legacy.getString('everlit_oldtown_ride_acc-299')), {x: 299, y: 64, z: -299})
  assert.equal(legacy.getInt('everlit_oldtown_ring'), 7)
  assert(!legacy.contains('everlit_oldtown_v1'))
  assert.deepEqual([legacy.restart(), moved.errors], [[], []])
  const keys = legacy.keys()
  setup(legacy)
  assert.deepEqual(legacy.keys(), keys)
  // 换过队的人在几支队伍的旧记录里都留着钟。迁移时都留下，等他真的坐车回去，再看他在哪座月台附近、现在是哪一队
  const bells = {red: [102, 64, 100], blue: [502, 64, 500]}
  for (const order of [['red', 'blue'], ['blue', 'red']]) for (const [now, at, want] of [
    ['blue', 'blue', 'blue'], ['red', 'red', 'red'], ['blue', 'red', 'red'], ['blue', null, 'blue'], ['green', 'blue', 'blue'], ['green', null, null], [null, 'red', 'red'], [null, null, null]]) {
    const id = '10000000-0000-4000-8000-000000000001', sites = {}
    order.forEach(name => { sites[name] = {x: name === 'red' ? 8 : 968, y: 71, z: 8, opened: 0, leads: [], runs: 0, built: true, lit: false, homes: {[id]: bells[name], other: bells.red}} })
    const save = bank({everlit_oldtown_v1: JSON.stringify({r: 3, sites})})
    setup(save)
    for (let i = 0; i < 2; i++) { save.restart(); setup(save) }
    const t = setup(save), p = t.player(1), why = [order, now, at].join()
    if (now) t.teams[p.uuid] = now
    assert.equal(p.uuid, id)
    assert.deepEqual(JSON.parse(save.getString('everlit_oldtown_ride_other')), {x: 102, y: 64, z: 100}, '几处一样就不算有歧义')
    Object.values(bells).forEach(b => t.over.getBlock(...b).set('minecraft:bell'))
    const s = at ? sites[at] : {x: 4000, y: 71, z: 4000}
    Object.assign(p, {level: t.city, x: s.x + 60, y: 72, z: s.z})
    assert.equal(t.old.bell(t.server, p, t.city, {x: 0, y: 0, z: 0}), 'back', why)
    assert.deepEqual([p.x, p.z], want ? [bells[want][0] + 0.5, bells[want][2] + 1.5] : [0.5, 0.5], why)
    if (!want) assert.equal(last(p), 'old_ticket')
    assert.equal(t.ride0(p), null)
    assert.deepEqual(t.errors, [])
  }
  // 已经有新票的，不被旧记录改掉
  {
    const id = 'acc', save = bank({everlit_oldtown_ride_acc: '{"x":1,"y":2,"z":3,"late":1}', everlit_oldtown_v1: JSON.stringify({r: 0, sites: {red: {x: 8, y: 71, z: 8, leads: [], homes: {[id]: [9, 9, 9]}}}})})
    setup(save)
    assert.equal(save.getString('everlit_oldtown_ride_acc'), '{"x":1,"y":2,"z":3,"late":1}')
  }
  // 已经被清空或写坏的旧记录要报出来
  for (const raw of ['', '{"r":']) {
    const lost = setup(bank({everlit_oldtown_v1: raw}))
    assert.equal(lost.errors.length, 1)
    assert(lost.data.contains('everlit_oldtown_v1_broken'))
  }
  // 一队的记录坏了：不悄悄重建，说清楚，别的队照常，票还在所以回得来
  const hurt = setup(), a = hurt.player(1), b = hurt.player(2)
  hurt.ride(a)
  const key = 'everlit_oldtown_site_' + hurt.old.scope(a)
  hurt.data.putString(key, '')
  assert.equal(hurt.old.bell(hurt.server, a, hurt.city, {x: 0, y: 72, z: 0}), 'back')
  assert.equal(a.level, hurt.over)
  assert.equal(hurt.call(a), 'broken')
  for (let i = 0; i < 5; i++) hurt.old.hunt(hurt.server, 50)
  assert.equal(hurt.data.getString(key), '', '坏记录留着给人查')
  assert.equal(hurt.errors.length, 1)
  assert.equal(hurt.ride(b), 'arrive')
}

// 每一句提示都有中英文，参数个数一致，没有用不到的
const keys = Object.keys(lang.zh_cn).filter(k => k.startsWith('everlit.oldtown.'))
assert.deepEqual([...said].sort(), keys.sort())
for (const k of keys) assert.equal((lang.zh_cn[k].match(/%s/g) || []).length, (lang.en_us[k].match(/%s/g) || []).length, k)
console.log('Old town: boarding, platforms, power, notes, three rescues and the last train passed.')
