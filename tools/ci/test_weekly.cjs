// Isolated order and clock tests. Real FTB membership still requires a server.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const root = 'pack/kubejs/server_scripts/everlit_'
const lang = JSON.parse(fs.readFileSync('design/sheets/lang_extra.json'))
const makeList = a => ({get: i => a[i], size: () => a.length})
const fakeFile = {}
let party = null, team = null
const hooks = {
  'dev.ftb.mods.ftbquests.quest.ServerQuestFile': {INSTANCE: fakeFile},
  'dev.ftb.mods.ftbquests.quest.TeamData': {get: () => team}
}
function stack(id, amount = 1, tagged = false) {
  return {id, amount, getCount() { return this.amount }, isEmpty() { return !this.amount },
    shrink(n) { this.amount -= n; assert.ok(this.amount >= 0) },
    nbt: tagged ? {display: {}} : null, getHoverName: () => id}
}
function load() {
  const c = vm.createContext({ServerEvents: {commandRegistry() {}}, Java: {loadClass: k => hooks[k]},
    global: {everlitPerkPayment: p => p.bonus || 0, everlitAccountId: p => p.id, everlitParty: () => party}, Item: {of: stack},
    Text: {translate(k, ...args) {
      for (const l of ['zh_cn', 'en_us']) assert.equal(lang[l][k].split('%s').length - 1, args.length)
      return [k, ...args]
    }}})
  for (const f of ['generated_weekly', 'weekly']) vm.runInContext(fs.readFileSync(root + f + '.js', 'utf8'), c)
  return c
}
const c = load()
const book = c.global.everlitWeekly
fakeFile.getAllChapters = () => makeList(Object.entries(book.pages).map(([goal, page]) =>
  ({getCodeString: () => page, getQuests: () => makeList([{getCodeString: () => goal}])})))
function record(values = {}) {
  return {values, getInt: k => values[k] || 0, getLong: k => values[k] || 0,
    putInt: (k, n) => { values[k] = n }, putLong: (k, n) => { values[k] = n }}
}
let data = record()
const monday = Date.UTC(2026, 11, 21)
const delay = 20 * 60 * 60 * 1000
const keys = new Set()
for (const guild of book.guilds) {
  assert.equal(book.pools[guild].length, 7)
  for (let n = 1; n <= 7; n++) {
    for (const slot of ['a', 'b', 'pair']) {
      const offer = t => c.everlitOrderOffer('p', guild, n, slot, t, data)
      const row = offer(monday)
      if (slot === 'pair' && n % 2 === 0) { assert.equal(row, null); continue }
      assert.equal(row.amount, n * (slot === 'pair' ? 2 : 1))
      assert.equal(row.currency, 'everlit:guild_coin_' + guild)
      assert.equal(row.goals.length, slot === 'pair' ? 3 : 2)
      assert.ok(row.goals.every(k => book.pages[k]))
      assert.notDeepEqual(row.items, offer(monday - 1).items)
      assert.deepEqual(row.items, offer(monday + 604800000 - 1).items)
      for (const [completed, factor] of [[4, 1], [5, 2], [10, 3], [999, 3]]) {
        data.putInt(row.key, completed)
        const scaled = offer(monday)
        for (const id of Object.keys(row.items)) assert.equal(scaled.items[id], row.items[id] * factor)
        assert.equal(scaled.amount, row.amount * factor)
      }
      keys.add(row.key)
    }
  }
}
assert.equal(keys.size, 108)
data = record()
function player(id) {
  const inv = Array.from({length: 36}, () => stack('empty', 0))
  return {id, inv, paid: [], getInventory: () => ({getItem: i => inv[i], setChanged() {}}),
    server: {get persistentData() { return data }}, tell(msg) { this.msg = msg }, give(item) { this.paid.push(item) }}
}
const alice = player('a'), bob = player('b')
function account(id, allowed = true) {
  return {owner: id, team: {getTeamId: () => id, areRewardsBlocked: () => false, isCompleted: () => allowed}}
}
team = account('a').team
assert.equal(c.everlitOrderAccount(alice).owner, 'a')
assert.equal(c.everlitOrderAccount(bob), null)
party = {id: 'party'}
assert.equal(c.everlitOrderAccount(alice), null)
team = account('party').team
assert.equal(c.everlitOrderAccount(bob).owner, 'party')
const group = account('party')
const run = (p, deliver, time = monday, a = group) => c.everlitOrderRun(p, a, 'artisan', 3, 'pair', deliver, time)
assert.ok(!run(alice, false, monday, account('party', false)))
assert.ok(!run(alice, true))
assert.ok(run(alice, false, monday - 1))
assert.ok(!run(alice, true))
assert.ok(run(alice, false))
assert.ok(!run(alice, true, monday, account('other')))
assert.ok(run(bob, false))
const terms = c.everlitOrderOffer('party', 'artisan', 3, 'pair', monday, data)
const [[id, n], [id2, n2]] = Object.entries(terms.items)
alice.inv[0] = stack(id, n)
alice.inv[1] = stack(id2, n2, true)
assert.ok(!run(alice, true))
assert.equal(alice.inv[0].amount, n)
alice.inv[2] = stack(id2, n2)
alice.bonus = 3
assert.ok(!run(alice, true)) // an old quote cannot pay at a changed rank
assert.equal(alice.inv[0].amount, n)
alice.bonus = 0
assert.ok(run(alice, false))
assert.ok(run(alice, true))
assert.equal(alice.paid[0].amount, 6)
assert.equal(alice.inv[1].amount, n2)
assert.equal(alice.inv[2].amount, 0)
assert.ok(!run(bob, true))
data = record(JSON.parse(JSON.stringify(data.values)))
const restart = load()
const offer = t => restart.everlitOrderOffer('party', 'artisan', 3, 'pair', t, data)
assert.equal(offer(monday + delay - 1).wait, 1)
assert.equal(offer(monday + delay).wait, 0)
assert.equal(offer(monday + delay).done, 1)
assert.ok(!run(bob, true, monday + delay))
assert.equal(bob.msg[0], 'everlit.order.changed')
assert.equal(bob.paid.length, 0)
console.log('108 weekly slots, 20-hour window, rotation, batch scaling, tag protection and duplicate claims passed')
