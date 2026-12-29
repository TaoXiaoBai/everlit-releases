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
    // 碰撞高度按方块来：半砖半格，栅栏一格半，水、火、藤蔓没有碰撞
    getBlockState(pos) {
      const id = level.getBlock(pos.x, pos.y, pos.z).id
      const tall = /:(air|water|lava|grass|fire|wither_rose|cobweb|powder_snow|nether_portal|sweet_berry_bush)$/.test(id) ? 0 : /slab$/.test(id) ? 0.5 : /carpet$/.test(id) ? 0.0625 : /(fence|wall)$/.test(id) ? 1.5 : 1
      return {blocksMotion: () => tall > 0, getFluidState: () => ({isEmpty: () => !/:(water|lava)$/.test(id)}),
        getCollisionShape: (where, at) => { assert.equal(where, level); assert(at.x === pos.x && at.y === pos.y); return {isEmpty: () => !tall, max: axis => { assert.equal(axis, 'y'); return tall }} }}
    },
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
    refuse: 0,
    addFreshEntity(mob) { if (level.refuse && entities.size >= level.refuse - 1) return false; entities.set(mob.uuid, mob); return true }}
  return level
}

function setup(data = bank()) {
  const hooks = {}, levels = {[OVER]: world(OVER), [DIM]: world(DIM)}, stamps = {}, players = [], errors = [], claims = {}
  players.size = () => players.length
  players.get = i => players[i]
  const server = {tickCount: 0, players, getLevel: d => levels[d],
    persistentData: data, sight: 10, getPlayerList: () => ({getViewDistance: () => server.sight}),
    deny: () => false,
    getAdvancements: () => ({getAdvancement: id => id}),
    runCommandSilent(line) {
      const m = /^execute in (\S+) run tp (\S+) (\S+) (\S+) (\S+)$/.exec(line)
      assert(m, line)
      const p = players.find(q => q.uuid === m[2])
      if (server.deny(p, m[1])) return 0
      p.level = levels[m[1]]
      Object.assign(p, {x: +m[3], y: +m[4], z: +m[5]})
    }}
  const info = {getChunkInfo: town, getRealHeight: n => 71 + n * 6, dimensionInfo: () => null}
  const classes = {
    'net.minecraft.core.BlockPos': class { constructor(x, y, z) { Object.assign(this, {x, y, z}) } },
    'net.minecraft.world.level.ChunkPos': class { constructor(x, z) { Object.assign(this, {x, z}) } },
    'net.minecraft.server.level.TicketType': {PORTAL: 'portal'},
    'net.minecraft.resources.ResourceLocation': class { constructor(ns, path) { this.path = path } },
    'net.minecraft.core.Direction$Axis': {Y: 'y'},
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
    ServerEvents: {tick: on('tick'), loaded: on('loaded')}, ItemEvents: {entityInteracted: on('talk')},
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

// 箱子：右击只是伸手，战利品真的倒出来才算。替身照原版的顺序走：先发事件，再决定开不开得了
{
  const t = setup(), p = t.player(1), q = t.player(2), far = t.player(3)
  t.teams[p.uuid] = t.teams[q.uuid] = 'red'
  ;[p, q, far].forEach((who, i) => { who.x += 10 * i; t.ride(who, 102 + 10 * i); who.sneaking = false })
  t.city.cells = new Map()
  const chest = (x, state = {}) => {
    const box = {full: true, blocked: false, ...state}
    t.city.cells.set(x + ',72,5', box.be = {saveWithoutMetadata: () => ({contains: k => k === 'LootTable' && box.full}), getCapability: () => ({orElse: none => none})})
    box.click = who => {
      t.fire('click', {player: who, hand: 'MAIN_HAND', item: {id: 'minecraft:air'}, level: t.city, server: t.server, block: {id: 'minecraft:chest', x, y: 72, z: 5}, cancel: () => assert.fail('不拦开箱')})
      if (!box.blocked) box.full = false
    }
    return box
  }
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { t.server.tickCount = 1; t.fire('tick', {server: t.server}) } }
  // 被压住的箱子点六下，一张字条也没有
  const jammed = chest(5, {blocked: true})
  for (let i = 0; i < 6; i++) { jammed.click(p); tick() }
  tick(5)
  assert.equal(t.site(p).opened, 0)
  assert(!t.has(p, 'note'))
  // 搬开以后真打开，算一次；再点已经空了的不算
  jammed.blocked = false
  jammed.click(p); tick()
  assert.deepEqual([t.site(p).opened, t.site(p).leads.length], [1, 1])
  jammed.click(p); tick(3)
  assert.equal(t.site(p).opened, 1)
  // 同一刻两个人点，只算一次；被拦下的人先点、别队的人真打开，算打开的那一队
  const pair = chest(6)
  pair.click(p); pair.click(q); tick()
  assert.equal(t.site(p).opened, 2)
  const guarded = chest(7, {blocked: true})
  guarded.click(p)
  guarded.blocked = false
  guarded.click(far); tick()
  assert.deepEqual([t.site(p).opened, t.site(far).opened], [2, 1])
  // 点了以后被拆掉、人离开了，都不算
  const smashed = chest(8, {blocked: true})
  smashed.click(p)
  t.city.cells.delete('8,72,5'); tick()
  const gone = chest(9)
  gone.click(p)
  p.level = t.over; tick(); p.level = t.city
  assert.equal(t.site(p).opened, 2)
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
  const broke = (id, x = 0, y = 0, z = 0) => fire('broken', {player: p, level: t.city, server: t.server, block: {id, x, y, z}, cancel: () => kept++})
  broke('minecraft:bell', s.x, s.y + 1, s.z)
  assert.deepEqual([kept, last(p)], [1, 'bell_fixed'])
  broke('minecraft:bell', s.x + 1, s.y + 1, s.z)
  p.creative = true
  broke('minecraft:bell', s.x, s.y + 1, s.z)
  p.creative = false
  assert.equal(kept, 1, '自己带来的钟、创造模式不拦')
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

// 月台搭好以后归玩家：换掉的地板、立柱、箱子都不动，只补钟，半分钟后才补
{
  const t = setup(), p = t.player(1)
  t.ride(p)
  const s = t.site(p), at = (dx, dy, dz) => t.city.getBlock(s.x + dx, s.y + dy, s.z + dz)
  at(1, 0, 1).set('minecraft:barrel')
  at(2, 2, 2).set('minecraft:chest')
  at(1, 1, -1).set('minecraft:crafting_table')
  at(-1, 0, -1).set('minecraft:air')
  at(0, 1, 0).set('minecraft:air')
  t.beat(29)
  assert.equal(at(0, 1, 0).id, 'minecraft:air')
  t.beat()
  assert.equal(at(0, 1, 0).id, 'minecraft:bell')
  assert.deepEqual([at(1, 0, 1).id, at(2, 2, 2).id, at(1, 1, -1).id, at(-1, 0, -1).id], ['minecraft:barrel', 'minecraft:chest', 'minecraft:crafting_table', 'minecraft:air'])
  // 钟位被占：不顶掉，说一声，石台上哪一格都能当钟用
  at(0, 1, 0).set('minecraft:barrel')
  t.beat(200)
  assert.equal(at(0, 1, 0).id, 'minecraft:barrel')
  assert.equal(p.heard.filter(m => m.key === 'bell_jammed').length, 1)
  let stopped = 0
  const use = (x, y, z, id) => t.fire('click', {player: p, hand: 'MAIN_HAND', item: {id: 'minecraft:compass'}, level: p.level, server: t.server, block: {id, x, y, z}, cancel: () => stopped++})
  use(s.x + 3, s.y, s.z, 'minecraft:stone_bricks')
  assert.equal(stopped, 0, '石台外面不算')
  use(s.x + 1, s.y, s.z, 'minecraft:polished_andesite')
  assert.deepEqual([stopped, p.level], [1, t.over])
  // 钟在的时候，石台只是石台
  t.ride(p)
  at(0, 1, 0).set('minecraft:bell')
  use(s.x + 1, s.y, s.z, 'minecraft:polished_andesite')
  assert.deepEqual([stopped, p.level], [1, t.city])
  // 脚下空了先垫一块，别人认领了就不插手
  at(0, 1, 0).set('minecraft:air'); at(0, 0, 0).set('minecraft:air')
  t.claims[DIM + ' ' + (s.x >> 4) + ' ' + (s.z >> 4)] = ['someone']
  t.beat(60)
  assert.equal(at(0, 1, 0).id, 'minecraft:air')
  t.claims[DIM + ' ' + (s.x >> 4) + ' ' + (s.z >> 4)] = [p.uuid]
  t.beat()
  assert.deepEqual([at(0, 0, 0).id, at(0, 1, 0).id], ['minecraft:polished_andesite', 'minecraft:bell'])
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
  const t = setup(), p = t.player(1), stand = (level, x, y, z) => t.old.stand(level, x, y, z)
  const lab = (floor, feet, head) => { [floor, feet, head].forEach((id, i) => t.over.getBlock(500, 99 + i, 500).set('minecraft:' + id)); return stand(t.over, 500, 100, 500) }
  for (const row of [['stone', 'air', 'air'], ['stone_slab', 'air', 'air'], ['stone', 'grass', 'air'], ['stone', 'white_carpet', 'air']]) assert(lab(...row), row.join())
  for (const row of [['air', 'air', 'air'], ['stone', 'stone', 'air'], ['stone', 'air', 'stone'], ['oak_fence', 'air', 'air'], ['lava', 'air', 'air'], ['stone', 'lava', 'air'],
    ['stone', 'water', 'air'], ['stone', 'fire', 'air'], ['magma_block', 'air', 'air'], ['campfire', 'air', 'air'], ['stone', 'powder_snow', 'air'], ['stone', 'air', 'cobweb'], ['stone', 'stone_slab', 'air'], ['stone', 'air', 'white_carpet'], ['stone', 'nether_portal', 'air']]) assert(!lab(...row), row.join())
  t.ride(p)
  const s = t.site(p)
  t.back(p)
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
