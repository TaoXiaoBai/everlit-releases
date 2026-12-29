// 从仓库根目录运行：node tools/ci/test_oldtown.cjs
// 旧城月台的进出、选址、通电、字条、三个人和末班车。城市、方块、玩家都是替身，真的城由客户端试装另跑。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const source = fs.readFileSync('pack/kubejs/server_scripts/everlit_oldtown.js', 'utf8')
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
      return {x, y, z, get id() { return blocks.get(k)?.id || base(x, y, z) }, get properties() { return blocks.get(k)?.props || new Map([['lit', 'false']]) },
        hasTag: tag => tag === 'forge:glass' && /glass$/.test(blocks.get(k)?.id || ''),
        set(id, props) { blocks.set(k, {id, props: new Map(Object.entries(props || {lit: 'false'}))}) }}
    },
    getBlockState(pos) {
      const id = level.getBlock(pos.x, pos.y, pos.z).id
      return {blocksMotion: () => id !== 'minecraft:air', getFluidState: () => ({isEmpty: () => true})}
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
    addFreshEntity(mob) { entities.set(mob.uuid, mob); return true }}
  return level
}

function setup() {
  const hooks = {}, levels = {[OVER]: world(OVER), [DIM]: world(DIM)}, stamps = {}, players = [], store = {}
  players.size = () => players.length
  players.get = i => players[i]
  const server = {tickCount: 0, players, getLevel: d => levels[d],
    persistentData: {getString: k => store[k] || '', putString: (k, v) => { store[k] = v }},
    getAdvancements: () => ({getAdvancement: id => id}),
    runCommandSilent(line) {
      const m = /^execute in (\S+) run tp (\S+) (\S+) (\S+) (\S+)$/.exec(line)
      assert(m, line)
      const p = players.find(q => q.uuid === m[2])
      p.level = levels[m[1]]
      Object.assign(p, {x: +m[3], y: +m[4], z: +m[5]})
    }}
  const info = {getChunkInfo: town, getRealHeight: n => 71 + n * 6, dimensionInfo: () => null}
  const classes = {
    'net.minecraft.core.BlockPos': class { constructor(x, y, z) { Object.assign(this, {x, y, z}) } },
    'net.minecraft.world.level.ChunkPos': class { constructor(x, z) { Object.assign(this, {x, z}) } },
    'net.minecraft.server.level.TicketType': {PORTAL: 'portal'},
    'net.minecraft.resources.ResourceLocation': class { constructor(ns, path) { this.path = path } },
    'net.minecraft.core.Direction': {values: () => ['down', 'up', 'north', 'south', 'west', 'east']},
    'net.minecraftforge.common.capabilities.ForgeCapabilities': {ENERGY: 'energy'},
    'net.minecraft.world.level.levelgen.Heightmap$Types': {MOTION_BLOCKING_NO_LEAVES: 'top'},
    'net.minecraft.world.level.LightLayer': {BLOCK: 'block'}, 'java.util.UUID': {fromString: s => s},
    'mcjty.lostcities.LostCities': {lostCitiesImp: {getLostInfo: level => { assert.equal(level, levels[DIM]); return info }}}}
  const on = name => (...args) => { (hooks[name] ||= []).push(args.at(-1)) }
  const teams = {}
  const env = vm.createContext({console: {error: s => assert.fail(s)},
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
  return {hooks, levels, server, env, old, player, teams, has, city: levels[DIM], over: levels[OVER], site: p => old.read(server).sites[old.scope(p)],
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
  // 钟被敲掉以后自己补回来，已经放好的东西不动
  t.city.getBlock(s.x + 1, s.y + 1, s.z - 1).set('minecraft:crafting_table')
  t.city.getBlock(s.x, s.y + 1, s.z).set('minecraft:air')
  t.beat()
  assert.equal(t.city.getBlock(s.x, s.y + 1, s.z).id, 'minecraft:bell')
  assert.equal(t.city.getBlock(s.x + 1, s.y + 1, s.z - 1).id, 'minecraft:crafting_table')
  assert.equal(t.back(p), 'back')
  assert.equal(p.level, t.over)
  assert.deepEqual([p.x, p.y, p.z], [102.5, 64, 101.5])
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

// 每队一座月台，隔开至少二十八个区块。换队就换站。
{
  const t = setup(), a = t.player(1), b = t.player(2), c = t.player(3)
  t.teams[a.uuid] = t.teams[b.uuid] = 'red'
  ;[a, b, c].forEach(p => assert.equal(t.ride(p), 'arrive'))
  assert.deepEqual(t.site(a), t.site(b))
  const s = t.site(a), r = t.site(c)
  assert(Math.max(Math.abs(s.x - r.x), Math.abs(s.z - r.z)) >= 28 * 16)
  assert.equal(Object.keys(s.homes).length, 2)
}

// 通电：每秒 400，断了就灭，亮满五分钟，自己发电
{
  const t = setup(), p = t.player(1)
  t.ride(p)
  const s = t.site(p)
  const cell = {stored: 1000, gain: 0, extractEnergy(n, sim) { const got = Math.min(n, this.stored); if (!sim) this.stored += this.gain - got; return got }, getEnergyStored() { return this.stored }}
  // 只有朝上的面肯放电
  t.city.cells = new Map([[[s.x, s.y + 1, s.z - 2].join(','), {getCapability: (cap, side) => ({orElse: none => cap === 'energy' && side === 'up' ? cell : none})}]])
  t.beat(2)
  assert.equal(cell.stored, 200)
  assert(t.has(p, 'power') && t.site(p).lit)
  assert.equal(t.city.getBlock(s.x + 2, s.y + 3, s.z + 2).properties.get('lit'), 'true')
  assert(t.env.global.everlitOldtownShelter(DIM, s.x + 40, s.z) && !t.env.global.everlitOldtownShelter(DIM, s.x + 60, s.z) && !t.env.global.everlitOldtownShelter(OVER, s.x, s.z))
  t.beat()
  assert(!t.site(p).lit)
  assert.equal(last(p), 'lamp_off')
  assert.equal(t.city.getBlock(s.x + 2, s.y + 3, s.z + 2).properties.get('lit'), 'false')
  assert(!t.env.global.everlitOldtownShelter(DIM, s.x, s.z))
  cell.stored = 400 * 299
  t.beat(300)
  assert(!t.has(p, 'steady') && !t.has(p, 'charge'))
  cell.stored = 400 * 301
  t.beat(300)
  assert(t.has(p, 'steady') && !t.has(p, 'charge'), '光耗电不算自己发电')
  Object.assign(cell, {stored: 5000, gain: 400})
  t.beat(70)
  assert(t.has(p, 'charge'))
  // 城里没人就不耗电
  const before = cell.stored
  t.back(p)
  t.beat(5)
  assert.equal(cell.stored, before)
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
  const cell = {stored: 1e9, extractEnergy: n => n, getEnergyStored: () => 1e9}
  t.city.cells = new Map([[[s.x, s.y + 1, s.z - 2].join(','), {getCapability: () => ({orElse: () => cell})}]])
  t.beat()
  assert.equal(t.old.talk(t.server, p, find('call')), 'ask')
  assert.equal(last(p), 'ask_bell')
  const l = t.site(p).leads.find(row => row.k === 'call')
  t.city.getBlock(l.px + 4, l.py, l.pz).set('minecraft:bell')
  assert.equal(t.old.talk(t.server, p, find('call')), 'saved')
  // 三个人坐到月台上
  Object.assign(p, {x: s.x, y: s.y + 1, z: s.z})
  Object.assign(q, {x: s.x + 3, y: s.y + 1, z: s.z})
  t.beat()
  assert.equal([...t.city.entities.values()].length, 3)
  assert.equal(t.old.talk(t.server, p, [...t.city.entities.values()][0]), 'seat')
  t.city.cells.clear()
  t.beat()
  assert.equal(t.back(p), 'back', '没有灯只能自己回去')
  assert(t.has(p, 'home') && !t.has(p, 'last'))
  t.ride(p)
  t.city.cells.set([s.x, s.y + 1, s.z - 2].join(','), {getCapability: () => ({orElse: () => cell})})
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

// 事件接线：箱子只认没开过的，栏杆三十二根，刷怪笼五个，顶棚二十五块玻璃
{
  const t = setup(), p = t.player(1)
  t.ride(p)
  const s = t.site(p), fire = (name, event) => t.hooks[name].forEach(run => run(event))
  let fresh = true
  t.city.cells = new Map([['5,72,5', {saveWithoutMetadata: () => ({contains: k => k === 'LootTable' && fresh}), getCapability: () => ({orElse: none => none})}]])
  const open = () => fire('click', {player: p, hand: 'MAIN_HAND', item: {id: 'minecraft:air'}, level: t.city, server: t.server, block: {id: 'minecraft:chest', x: 5, y: 72, z: 5}, cancel: () => assert.fail('不拦开箱')})
  p.sneaking = false
  open()
  assert.equal(t.site(p).opened, 1)
  fresh = false
  open()
  assert.equal(t.site(p).opened, 1)
  const broke = id => fire('broken', {player: p, level: t.city, server: t.server, block: {id}})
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

// 每一句提示都有中英文，参数个数一致，没有用不到的
const keys = Object.keys(lang.zh_cn).filter(k => k.startsWith('everlit.oldtown.'))
assert.deepEqual([...said].sort(), keys.sort())
for (const k of keys) assert.equal((lang.zh_cn[k].match(/%s/g) || []).length, (lang.en_us[k].match(/%s/g) || []).length, k)
console.log('Old town: boarding, platforms, power, notes, three rescues and the last train passed.')
