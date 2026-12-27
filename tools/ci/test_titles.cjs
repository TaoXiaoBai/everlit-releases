// Traces the registered command tree with inventory and NBT doubles. No game connection.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const langs = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json'))
const commands = {}
const store = {}
const data = {
  getBoolean: k => store[k] === true,
  putBoolean: (k, v) => { store[k] = v },
  getString: k => store[k] || '',
  putString: (k, v) => { store[k] = v }
}
function literal(name) {
  return {
    name,
    children: [],
    then(child) { this.children.push(child); return this },
    executes(action) { this.action = action; return this }
  }
}
function register(node, prefix = '') {
  const key = prefix + node.name
  if (node.action) commands[key] = node.action
  for (const child of node.children) register(child, key + ' ')
}
const c = vm.createContext({
  ServerEvents: {commandRegistry: fn => fn({commands: {literal}, register})},
  global: {everlitAccountId: p => p.uuid},
  Item: {of: id => ({getHoverName: () => id})},
  Text: {translate(key, ...args) {
    for (const lang of ['zh_cn', 'en_us']) {
      const text = langs[lang][key]
      assert.ok(text, key)
      assert.equal(text.split('%s').length - 1, args.length)
    }
    return [key, ...args]
  }}
})
vm.runInContext(fs.readFileSync('pack/kubejs/server_scripts/everlit_titles.js', 'utf8'), c)
const coin = g => 'everlit:guild_coin_' + g
function stack(id, n) {
  return {id, n, isEmpty() { return !this.n }, getCount() { return this.n },
    shrink(count) { this.n -= count; assert.ok(this.n >= 0) }}
}
function player(uuid) {
  const inventory = Array.from({length: 41}, () => stack('minecraft:air', 0))
  return {
    uuid, inventory, server: {persistentData: data}, stages: {has: () => false},
    getInventory: () => ({getItem: i => inventory[i], setChanged() {}}),
    tell(msg) { this.message = msg },
    refreshTabListName() {
      this.tab = null
      c.global.everlitTitleFormat({getEntity: () => this, getDisplayName: () => 'prior name',
        setDisplayName: name => { this.tab = name }})
    }
  }
}
function run(p, sub) {
  return commands[('everlit_title ' + sub).trim()]({getSource: () => ({getPlayerOrException: () => p})})
}
assert.equal(Object.keys(commands).length, 22)
const guilds = ['artisan', 'nexus', 'arcane', 'expedition', 'harvest', 'builder']
for (const guild of guilds) {
  for (const price of [100, 300, 500]) {
    const id = guild + '_' + price
    const p = player(id)
    const action = 'buy ' + guild + ' ' + price
    let rest = price - 1
    for (let i = 0; rest > 0; i++, rest -= 64) p.inventory[i] = stack(coin(guild), Math.min(64, rest))
    p.inventory[33] = stack(coin(guild === 'artisan' ? 'builder' : 'artisan'), 64)
    p.inventory[40] = stack(coin(guild), 64)
    const before = p.inventory.map(s => s.n)
    assert.equal(run(p, action), 0)
    assert.deepEqual(p.inventory.map(s => s.n), before)
    p.inventory[35] = stack(coin(guild), 16)
    assert.equal(run(p, action), 1)
    assert.equal(p.inventory.slice(0, 33).reduce((a, s) => a + s.n, 0), 0)
    assert.equal(p.inventory[35].n, 15)
    assert.equal(p.inventory[33].n, 64)
    assert.equal(p.inventory[40].n, 64)
    assert.equal(p.tab[1][0], 'everlit.title.' + id)
    assert.equal(p.tab[2], 'prior name')
    assert.equal(run(p, action), 1)
    assert.equal(p.inventory[35].n, 15)
    const login = player(id)
    assert.equal(run(login, ''), 1)
    assert.equal(login.message[1][0], 'everlit.title.' + id)
    assert.equal(run(login, 'off'), 1)
    assert.equal(login.tab, null)
    assert.equal(run(login, action), 1)
    assert.equal(run(player('someone-else'), action), 0)
  }
}
const collector = player('collector')
assert.equal(run(collector, 'archive'), 0)
collector.stages.has = k => k === 'everlit_title_archive'
assert.equal(run(collector, 'archive'), 1)
assert.equal(collector.tab[1][0], 'everlit.title.archive')
assert.equal(run(player('collector'), 'archive'), 1)
assert.equal(run(player('someone-else'), 'archive'), 0)
// 专家档称号：要本人点亮长明，而且这个世界是专家档。两个条件缺一个都不给；拿到以后不再重查。
const veteran = player('veteran')
assert.equal(run(veteran, 'expert'), 0)
assert.equal(veteran.message[0], 'everlit.title.expert_locked')
veteran.stages.has = k => k === 'everlit_lit_final'
assert.equal(run(veteran, 'expert'), 0)
let expertWorld = false
c.global.everlitExpert = {on: () => expertWorld}
assert.equal(run(veteran, 'expert'), 0)
expertWorld = true
const early = player('early')
early.stages.has = k => k === 'everlit_lit_ch1'
assert.equal(run(early, 'expert'), 0)
assert.equal(run(veteran, 'expert'), 1)
assert.equal(veteran.tab[1][0], 'everlit.title.expert')
expertWorld = false
assert.equal(run(player('veteran'), 'expert'), 1)
assert.equal(run(player('someone-else'), 'expert'), 0)
console.log('Titles: 18 prices, 22 actions, payment, re-selection, account isolation, archive gate and expert gate passed')
