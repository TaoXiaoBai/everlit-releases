// 从仓库根目录运行：node tools/ci/test_vigil.cjs
// 守夜的开始条件、来客、灭火、借宿的人、两堆火、各种作废和天亮以后的凭据。
// 方块、怪物和玩家是替身。刷出来的怪物装备、寻路和真的灭火由专服自测另跑。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const source = fs.readFileSync('pack/kubejs/server_scripts/everlit_vigil.js', 'utf8')
const lang = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json', 'utf8'))
const said = new Set()

function setup({ground = () => true, covers = () => false, danger = false, tier = 'open', dim = 'minecraft:overworld', time = 13000, difficulty = 'NORMAL'} = {}) {
  const hooks = {}, blocks = new Map(), entities = new Map(), stamps = [], boosted = [], calls = {finalize: 0, hiss: 0}
  let day = time, serial = 0
  const at = (x, y, z) => [x, y, z].join(',')
  const level = {dimension: dim, getDifficulty: () => difficulty, getDayTime: () => day, isLoaded: () => true,
    getCurrentDifficultyAt: () => 'local', levelEvent(id, pos, data) { assert.deepEqual([id, pos.y, data], [1009, 64, 0]); calls.hiss++ },
    getBlockState(pos) {
      const solid = blocks.has(at(pos.x, pos.y, pos.z)) ? blocks.get(at(pos.x, pos.y, pos.z)).solid : pos.y < 64 && ground(pos.x, pos.z)
      return {blocksMotion: () => !!solid, getFluidState: () => ({isEmpty: () => true})}
    },
    getBlock(x, y, z) {
      const key = at(x, y, z)
      return {x, y, z, get id() { return blocks.get(key)?.id || 'minecraft:air' }, get properties() { return blocks.get(key)?.props },
        hasTag: tag => tag === 'minecraft:campfires' && /campfire/.test(blocks.get(key)?.id || ''),
        set(id, props) { blocks.set(key, {id, props: new Map(Object.entries(props || {}))}) }}
    },
    getEntity: id => entities.get(String(id)) || null,
    createEntity(type) {
      const store = {}
      const mob = {type, uuid: 'mob-' + ++serial, x: 0, y: 0, z: 0, health: 20, live: true, moves: 0, target: null,
        persistentData: {putString: (k, v) => { store[k] = v }, getString: k => store[k] || ''},
        setPos(x, y, z) { Object.assign(mob, {x, y, z}) }, getX: () => mob.x, getY: () => mob.y, getZ: () => mob.z,
        isAlive: () => mob.live, discard() { mob.live = false; entities.delete(mob.uuid) }, getHealth: () => mob.health,
        finalizeSpawn(...args) { assert.equal(args.length, 5); assert.equal(args[2], 'EVENT'); calls.finalize++ },
        setPersistenceRequired() { mob.kept = true }, setNoAi(v) { mob.still = v }, setCustomName(t) { mob.named = t.key }, setCustomNameVisible() {},
        getTarget: () => mob.target, getNavigation: () => ({moveTo() { mob.moves++ }}), isPlayer: () => false}
      return mob
    },
    addFreshEntity(mob) { entities.set(mob.uuid, mob); return true }}
  const classes = {
    'net.minecraft.core.BlockPos': class { constructor(x, y, z) { Object.assign(this, {x, y, z}) } },
    'net.minecraft.world.entity.MobSpawnType': {EVENT: 'EVENT'}, 'java.util.UUID': {fromString: s => s}}
  const on = name => (...args) => { (hooks[name] ||= []).push(args.at(-1)) }
  const players = []
  players.size = () => players.length
  players.get = i => players[i]
  const server = {tickCount: 0, players, getLevel: d => d === dim ? level : null}
  const env = vm.createContext({console: {error: s => assert.fail(s)}, Date,
    Text: {translate(key, ...args) {
      said.add(key)
      assert(args.every(a => typeof a === 'string'), key)
      return {key: key.replace('everlit.vigil.', ''), args}
    }},
    Java: {loadClass: n => classes[n] || assert.fail(n)},
    global: {everlitBeacon: {covers: (s, d, x, z) => { assert.equal(d, dim); return covers(x, z) }},
      everlitTier: {traveler: () => tier === 'traveler'},
      everlitDanger: {spawn: (mob, s, d) => { assert.equal(d, dim); if (danger) boosted.push(mob.uuid) }}},
    ServerEvents: {tick: on('tick'), loaded: on('loaded')}, EntityEvents: {death: on('death')},
    BlockEvents: {placed: on('placed'), rightClicked: on('click')}})
  vm.runInContext(source, env)
  hooks.loaded[0]({})
  const api = env.global.everlitVigil
  api.stamp = (s, p, key) => { stamps.push([p.uuid, key]); return true }
  const fire = (x, z, lit = true, id = 'minecraft:campfire') => blocks.set(at(x, 64, z), {id, props: new Map(Object.entries({lit: String(lit), facing: 'north', signal_fire: 'false', waterlogged: 'false'}))})
  const lit = (x, z) => blocks.get(at(x, 64, z)).props.get('lit') === 'true'
  function join({x = 2, z = 0, stages = ['everlit_lit_ch1', 'everlit_lit_ch2', 'everlit_lit_ch3'], mode = {}} = {}) {
    const p = {uuid: 'p' + players.length, x, z, off: '', heard: [], bars: [], level, live: true, isAlive: () => p.live, isSpectator: () => !!mode.spectator,
      isCreative: () => !!mode.creative, isPlayer: () => true, getX: () => p.x, getY: () => 64, getZ: () => p.z, stages: {has: s => stages.includes(s)},
      isShiftKeyDown: () => true, getOffhandItem: () => ({isEmpty: () => !p.off, id: p.off}),
      tell: t => p.heard.push([t.key, ...t.args.filter(Boolean)]), displayClientMessage: (t, bar) => { assert(bar); p.bars.push([t.key, ...t.args]) }}
    players.push(p)
    return p
  }
  return {api, env, level, server, players, blocks, entities, stamps, boosted, calls, fire, lit, join, hooks,
    live: () => env.global.everlitVigilLive, day: t => { day = t },
    use(p, x = 0, z = 0) {
      let stopped = 0
      hooks.click[0]({player: p, server, level, hand: 'MAIN_HAND', item: {id: 'minecraft:clock'}, block: level.getBlock(x, 64, z), cancel() { stopped++ }})
      return stopped
    },
    run(seconds, each) { for (let i = 0; i < seconds; i++) { day += 20; server.tickCount += 20; hooks.tick[0]({server}); if (each) each(i) } },
    die(mob, killer) { mob.live = false; entities.delete(mob.uuid); hooks.death[0]({entity: mob, source: {getActual: () => killer}}) },
    mobs: () => [...entities.values()].filter(e => e.type !== 'minecraft:villager'),
    guest: () => [...entities.values()].find(e => e.type === 'minecraft:villager'),
    keys: p => stamps.filter(s => s[0] === p.uuid).map(s => s[1])}
}
const last = p => p.heard.at(-1)[0]

// 开始之前逐项查，查不过不留下任何东西。
for (const [opts, player, prepare, want] of [
  [{}, {mode: {creative: true}}, null, 'mode'], [{}, {stages: []}, null, 'locked_first'],
  [{difficulty: 'PEACEFUL'}, {}, null, 'peaceful'], [{covers: () => true}, {}, null, 'covered'],
  [{}, {}, w => w.fire(0, 0, false), 'unlit'], [{ground: (x, z) => x * x + z * z < 200}, {}, null, 'cramped'],
  [{time: 6000}, {}, null, 'site'], [{time: 12400}, {}, null, 'site'], [{time: 15600}, {}, null, 'site'],
  [{}, {stages: ['everlit_lit_ch1']}, (w, p) => { p.off = 'minecraft:bread' }, 'locked_guest'],
  [{}, {stages: ['everlit_lit_ch1', 'everlit_lit_ch2']}, (w, p) => { p.off = 'minecraft:shield' }, 'locked_long'],
  [{}, {}, (w, p) => { p.off = 'minecraft:dirt' }, 'hands'], [{}, {}, (w, p) => { p.off = 'minecraft:lantern' }, 'twin_missing']]) {
  const w = setup(opts)
  w.fire(0, 0)
  const p = w.join(player)
  if (prepare) prepare(w, p)
  assert.equal(w.use(p), 1)
  assert.equal(last(p), want)
  assert.deepEqual([w.live().length, w.entities.size], [0, 0])
  assert.deepEqual(w.stamps, ['site', 'twin_missing'].includes(want) ? [['p0', 'site']] : [])
}
// 不是蹲着、不是时钟、不是营火、旁观者，都不碰。
{
  const w = setup(), p = w.join()
  w.fire(0, 0)
  const click = extra => { let n = 0; w.hooks.click[0]({player: p, server: w.server, level: w.level, hand: 'MAIN_HAND', item: {id: 'minecraft:clock'}, block: w.level.getBlock(0, 64, 0), cancel() { n++ }, ...extra}); return n }
  for (const extra of [{hand: 'OFF_HAND'}, {item: {id: 'minecraft:stick'}}, {block: w.level.getBlock(5, 64, 0)}, {player: {...p, isShiftKeyDown: () => false}}]) assert.equal(click(extra), 0)
  assert.equal(w.live().length, 0)
}
console.log('守夜的开始条件、时间、场地和误触通过')

// 普通一夜：四拨共 16 只，自己杀和陷阱杀分开记，天亮收干净。
{
  const w = setup({danger: true}), p = w.join()
  w.fire(0, 0)
  w.use(p)
  assert.equal(last(p), 'start_first')
  assert.equal(w.live().length, 1)
  w.use(p)
  assert.equal(last(p), 'status')
  assert.equal(w.live().length, 1, '同一堆火不能开两次')
  let most = 0
  w.run(420, i => {
    most = Math.max(most, w.mobs().length)
    if (i === 200) for (const mob of w.mobs()) w.die(mob, null)
  })
  assert.deepEqual([most, w.calls.finalize, w.boosted.length], [11, 16, 16])
  assert.deepEqual([w.live().length, w.entities.size], [0, 0])
  assert.deepEqual(w.keys(p), ['site', 'first', 'clean', 'quiet', 'open', 'alone'])
  assert.deepEqual(p.heard.at(-1), ['dawn', '11', '0'])
  assert.equal(p.heard.filter(h => h[0] === 'wave').length, 3)
  assert.deepEqual(p.heard.filter(h => h[0] === 'wave_last'), [['wave_last', '4', '4']])
  assert.deepEqual(p.bars[0], ['bar', '6', '59', '0'])
  assert.equal(p.bars.length, 419)
}
// 来客站到火边两秒把火弄灭，重新点着继续守；杀过一只、放过方块就少两条。
{
  const w = setup(), p = w.join()
  w.fire(0, 0, true, 'minecraft:soul_campfire')
  w.use(p)
  w.run(12)
  const [mob, other] = w.mobs()
  assert(mob.kept && mob.moves > 0 && other.moves > 0)
  other.target = p
  const before = other.moves
  mob.setPos(1.2, 64, 0.5)
  w.run(1)
  assert.equal(other.moves, before, '盯上人的那几只由它自己打')
  assert.equal(w.lit(0, 0), true)
  w.run(1)
  assert.equal(w.lit(0, 0), false)
  assert.equal(last(p), 'out')
  assert.equal(w.blocks.get('0,64,0').id, 'minecraft:soul_campfire')
  assert.equal(w.calls.hiss, 1)
  assert.equal(p.bars.at(-1)[0], 'bar_cold')
  w.die(mob, p)
  w.run(28)
  w.fire(0, 0)
  w.run(1)
  assert.equal(last(p), 'relit')
  w.hooks.placed[0]({level: w.level, block: {x: 3, y: 64, z: 3, hasTag: () => false}})
  w.run(400)
  assert.deepEqual(w.keys(p), ['site', 'first', 'relight', 'alone'])
}
// 灭满三十秒、火被挖走、走开、睡过去、关掉灯塔外的区块都作废，不留怪物。
for (const [why, act] of [
  ['fail_cold', (w, p) => { w.fire(0, 0, false); w.run(31) }], ['fail_cold', w => { w.blocks.delete('0,64,0'); w.run(31) }],
  ['fail_away', (w, p) => { p.x = 60; w.run(21) }], ['fail_away', (w, p) => { p.live = false; w.run(21) }],
  ['fail_slept', w => { w.day(24000); w.run(1) }], ['fail_slept', w => { w.day(1000); w.run(1) }]]) {
  const w = setup(), p = w.join()
  w.fire(0, 0)
  w.use(p)
  w.run(20)
  assert.equal(w.mobs().length, 3)
  act(w, p)
  assert.equal(last(p), why)
  assert.deepEqual([w.live().length, w.entities.size, w.keys(p)], [0, 0, ['site']])
}
// 走开二十秒以内回来还算。
{
  const w = setup(), p = w.join()
  w.fire(0, 0)
  w.use(p)
  p.x = 60
  w.run(19)
  p.x = 1
  w.run(1)
  assert.equal(w.live().length, 1)
}
console.log('普通一夜、灭火重点、各种作废和收场通过')

// 借宿的人：坐在空位上不动，倒下就输，受伤只丢一条。
{
  const w = setup(), p = w.join()
  w.fire(0, 0)
  w.blocks.set('2,64,0', {id: 'minecraft:stone', solid: true})
  p.off = 'minecraft:bread'
  w.use(p)
  const guest = w.guest()
  assert.deepEqual([guest.x, guest.z, guest.still, guest.named], [-1.5, 0.5, true, 'guest_name'])
  w.run(30)
  guest.health = 14
  w.run(390)
  assert.deepEqual(w.keys(p), ['site', 'first', 'guest', 'clean', 'quiet', 'open', 'alone'])
  assert.equal(last(p), 'dawn_guest')
  assert.equal(w.entities.size, 0)
  const again = setup(), q = again.join()
  again.fire(0, 0)
  q.off = 'minecraft:bread'
  again.use(q)
  again.run(420)
  assert(again.keys(q).includes('unhurt'))
  const lost = setup(), r = lost.join()
  lost.fire(0, 0)
  r.off = 'minecraft:bread'
  lost.use(r)
  lost.run(5)
  lost.die(lost.guest(), null)
  assert.equal(lost.live()[0].kills, 0)
  lost.run(1)
  assert.equal(last(r), 'fail_guest')
  const full = setup(), s = full.join()
  full.fire(0, 0)
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (x || z) full.blocks.set([x, 64, z].join(','), {id: 'minecraft:stone', solid: true})
  s.off = 'minecraft:bread'
  full.use(s)
  assert.deepEqual([last(s), full.live().length, full.entities.size], ['guest_room', 0, 0])
}
// 两堆火：来客分头走，任何一堆灭太久都输。太近的不算第二堆。
{
  const w = setup(), p = w.join()
  w.fire(0, 0)
  w.fire(6, 0)
  p.off = 'minecraft:lantern'
  w.use(p)
  assert.equal(last(p), 'twin_missing')
  w.fire(14, 0)
  w.use(p)
  assert.equal(last(p), 'start_twin')
  w.run(12)
  assert.deepEqual([...new Set(w.live()[0].mobs.map(m => m.goal))], [0, 1])
  w.use(p, 14, 0)
  assert.equal(last(p), 'status', '第二堆火也认得是同一夜')
  w.fire(14, 0, false)
  w.run(31)
  assert.equal(last(p), 'fail_cold')
}
// 长夜第五拨领头的是劫掠兽。异乡没有天亮，随时能开，来客也换一批。
{
  const w = setup(), p = w.join()
  w.fire(0, 0)
  p.off = 'minecraft:shield'
  w.use(p)
  w.run(255)
  assert.equal(w.mobs().filter(m => m.type === 'minecraft:ravager').length, 0)
  w.run(10)
  assert.equal(w.mobs().filter(m => m.type === 'minecraft:ravager').length, 1)
  w.run(155)
  assert(w.keys(p).includes('long'))
  const n = setup({dim: 'minecraft:the_nether', time: 6000}), q = n.join()
  n.fire(0, 0)
  n.use(q)
  n.run(12)
  assert.deepEqual(n.mobs().map(m => m.type), ['minecraft:zombified_piglin', 'minecraft:wither_skeleton', 'minecraft:magma_cube'])
  n.run(408)
  assert(n.keys(q).includes('far'))
}
// 人多来得多，旅人档每拨少一只。中途来帮忙、没守满六成的不记，也算不上独自一人。
{
  const w = setup({tier: 'traveler'}), p = w.join()
  w.fire(0, 0)
  w.use(p)
  w.run(12)
  assert.equal(w.mobs().length, 2)
  const crowd = setup(), a = crowd.join(), b = crowd.join({x: -3})
  crowd.fire(0, 0)
  crowd.use(a)
  assert.equal(last(b), 'start_first')
  crowd.run(12)
  assert.equal(crowd.mobs().length, 5)
  const late = crowd.join({x: 90})
  crowd.run(300)
  late.x = 3
  crowd.run(108)
  assert.deepEqual([crowd.keys(late), crowd.keys(a).includes('alone'), crowd.keys(b).includes('first')], [[], false, true])
}
// 全服同时最多三处。换世界清空，旧来客再加载时拦下，正在守的不拦。
{
  const w = setup()
  for (const x of [0, 100, 200, 300]) w.fire(x, 0)
  const p = [0, 100, 200, 300].map(x => w.join({x}))
  p.forEach((q, i) => w.use(q, i * 100))
  assert.deepEqual([w.live().length, last(p[3])], [3, 'busy'])
  w.run(12)
  const mob = w.mobs()[0]
  const reload = (entity, disk = true) => {
    let stopped = false
    w.env.global.everlitVigilReload({loadedFromDisk: () => disk, getLevel: () => ({isClientSide: () => false}), getEntity: () => entity, setCanceled(v) { stopped = v }})
    return stopped
  }
  assert.equal(reload(mob), false)
  w.hooks.loaded[0]({})
  assert.equal(w.live().length, 0)
  assert.equal(reload(mob), true)
  assert.equal(reload(mob, false), false)
  assert.equal(reload({persistentData: {getString: () => ''}}), false)
}
// 出错的一夜单独作废，别处照常。
{
  const w = setup(), a = w.join(), b = w.join({x: 100})
  w.fire(0, 0)
  w.fire(100, 0)
  w.use(a)
  w.use(b, 100)
  const errors = []
  w.env.console.error = s => errors.push(s)
  w.live()[0].fires = null
  w.live()[0].crew[a.uuid] = {seen: 1}
  w.run(1)
  assert.deepEqual([errors.length, last(a), w.live().length], [1, 'fail_broken', 1])
}
// 任务页的每张凭据都发得出来，用到的每句话中英文都有。
const quests = JSON.parse(fs.readFileSync('design/sheets/quests.json', 'utf8'))
const page = quests.chapters.find(c => c.key === 'vigil')
const wanted = page.quests.map(q => q.tasks[0].advancement).filter(Boolean).map(a => a.replace('everlit:vigil/', ''))
const given = [...source.matchAll(/keys\.push\('(\w+)'\)|stamp\(server, p, '(\w+)'\)|Stamp\(server, p, '(\w+)'\)/g)].map(m => m[1] || m[2] || m[3])
assert.deepEqual([...wanted].sort(), [...new Set([...given, 'first', 'guest', 'twin', 'long'])].sort())
assert(page.quests.every(q => q.optional))
const texts = Object.keys(lang.zh_cn).filter(k => k.startsWith('everlit.vigil.'))
for (const key of said) assert(lang.zh_cn[key] && lang.en_us[key], key)
assert.deepEqual(texts.filter(k => !said.has(k)).sort(), ['everlit.vigil.locked_twin'], '有没说过的话')
console.log('借宿、两堆火、长夜、异乡、人数、旅人档、并行上限、残留和双语文字通过')
