// node tools/coin_ledger.cjs [--write]。只生成工坊说明里的账表。金额从任务和实际报价函数读取。
const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const sheet = JSON.parse(fs.readFileSync('design/sheets/quests.json', 'utf8'))
const names = {artisan: '工匠', nexus: '枢机', arcane: '秘法', expedition: '远征', harvest: '丰饶', builder: '营造'}
const rules = vm.createContext({global: {}, ServerEvents: {commandRegistry() {}}, BlockEvents: {rightClicked() {}}})
for (const script of ['generated_dispatch', 'generated_weekly', 'weekly', 'quay', 'titles']) {
  const path = 'pack/kubejs/server_scripts/everlit_' + script + '.js'
  vm.runInContext(fs.readFileSync(path, 'utf8'), rules, {filename: path})
}

const orders = rules.global.everlitWeekly
assert.equal(JSON.stringify(orders.pools), JSON.stringify(sheet.weekly_orders.pools))
const cooldown = sheet.weekly_orders.cooldown_seconds
assert.equal(cooldown, orders.cooldown_seconds)
const sum = values => values.reduce((a, b) => a + b, 0)
const bonus = rules.global.everlitDispatchStock.map(row => row.bonus)
const budget = rules.global.everlitDispatchBudget(0, 0)
const seconds = budget.after / 20
const titles = sum(rules.EVERLIT_TITLE_COSTS)
const accounts = Object.fromEntries(Object.keys(names).map(g => [g, {
  guild: 0, goal: 0, freight: 0, challenge: 0, board: 0, shop: 0, exports: 0, desk: 0, tower: 0
}]))
for (const {key: page, quests} of sheet.chapters) {
  for (const q of quests) {
    for (const {item = '', count = 1} of q.rewards || []) {
      if (!item.startsWith('everlit:guild_coin_')) continue
      const g = item.slice('everlit:guild_coin_'.length)
      const kind = page === g ? 'guild' : page === 'auto1' ? 'goal' :
        q.key.includes('_freight_') ? 'freight' : page
      assert.ok(Object.hasOwn(accounts[g], kind), q.key)
      assert.equal(!!q.repeatable, kind === 'board')
      if (q.repeatable) assert.equal(q.repeat_cooldown, cooldown)
      accounts[g][kind] += count
    }
    for (const {submit = '', count = 1} of q.tasks) {
      if (!submit.startsWith('everlit:guild_coin_')) continue
      const g = submit.slice('everlit:guild_coin_'.length)
      const kind = page === 'dispatch' ? 'desk' : page === 'tower_' + g ? 'tower' :
        page === 'shop' ? q.key.startsWith('shop_export_') ? 'exports' : 'shop' : ''
      assert.ok(kind, q.key)
      assert.equal(!!q.repeatable, page === 'shop')
      accounts[g][kind] += count
    }
  }
}

const out = []
function table(title, rows) {
  out.push('| ' + title.join(' | ') + ' |', '|' + '---|'.repeat(title.length))
  for (const row of rows) out.push('| ' + row.join(' | ') + ' |')
  out.push('')
}

const revenue = [], spend = []
for (const [guild, a] of Object.entries(accounts)) {
  function quotes(done, slots) {
    const data = {getInt: () => done, getLong: () => 0}
    return sum(orders.pools[guild].map((_, i) => sum(slots.map(slot => {
      const row = rules.everlitOrderOffer('team', guild, i + 1, slot, 345600000, data)
      if (row) assert.equal(row.currency, 'everlit:guild_coin_' + guild)
      return row ? row.amount : 0
    }))))
  }
  a.once = a.guild + a.goal + a.freight + a.challenge
  a.single = quotes(0, ['a', 'b'])
  a.joint = quotes(0, ['pair'])
  a.mastery = a.desk + a.tower
  a.gap = a.mastery + a.shop + a.exports - a.once
  revenue.push([names[guild], a.guild, a.goal, a.freight, a.challenge, a.once,
    a.board, a.single, a.joint, sum(bonus)])
  spend.push([names[guild], a.desk, a.tower, a.mastery, a.shop, a.exports, a.gap, titles])
  assert.equal(quotes(5, ['a', 'b', 'pair']), 2 * (a.single + a.joint))
  assert.equal(quotes(10, ['a', 'b', 'pair']), 3 * (a.single + a.joint))
}
table(['行会','行会页','里程碑','回程','挑战','一次性合计','固定单','轮换单','联单','个人备料加奖上限'], revenue)
table(['行会','柜台','塔内加工','全部精通','一般商店','出口件','精通和商店各买一次的缺口','可选称号另计'], spend)
out.push('同一张团队单冷却 ' + cooldown / 3600 + ' 小时，首轮可立即交。个人初始共 ' + budget.left +
  ' 单，每 ' + seconds + ' 秒恢复一单（20 TPS）。备料加奖依次为 ' + bonus.join('、') + ' 枚。', '')

// 各家分别开通，第一次交单后买熟手和领班。只求冷却时间下界，不模拟材料与任务工时。
function minWait(trio, generous, rounds = 1) {
  let deliveries = 0
  for (const g of trio) {
    const a = accounts[g]
    const desk = sheet.dispatch.find(d => d.guild === g)
    const receipts = (generous ? a.once : a.guild) + rounds * (a.board + a.single + (generous ? a.joint : 0))
    assert.ok(receipts >= a.desk)
    let i = 0, balance = receipts
    while (balance < a.mastery || i === 0) {
      const player = {stages: {has: id => i > 0 && (id.endsWith('_pay') || id.endsWith('_lead'))}}
      const quote = rules.everlitDispatchOffer(player, desk, i, i)
      assert.ok(quote.pay > 0)
      balance += quote.pay + (bonus[i] || 0)
      i++
    }
    deliveries += i
  }
  // 允许只用一轮，或到第二轮刚解锁时交第二轮。前两轮还没有五次递增。
  const wait = Math.max(0, deliveries - budget.left) * seconds
  if (rounds === 1 && wait >= cooldown) return minWait(trio, generous, 2)
  assert.ok(wait < 2 * cooldown, '需要考虑更多轮')
  return {trio, deliveries, rounds, wait: Math.max(wait, (rounds - 1) * cooldown)}
}
const choices = Object.keys(accounts)
const trios = []
for (const [i, a] of choices.entries()) {
  for (const [j, b] of choices.entries()) {
    if (i < j) for (const c of choices.slice(j + 1)) trios.push([a, b, c])
  }
}
assert.equal(trios.length, 20)
const scenarios = []
for (const generous of [true, false]) {
  const fastest = trios.map(t => minWait(t, generous)).sort((a,b) => a.wait - b.wait)[0]
  for (const result of [fastest, ...[choices.filter((_,i) => [0,1,5].includes(i)), choices.slice(2,5)].map(t => minWait(t, generous))]) {
    const t = result.wait
    scenarios.push([generous ? '全额入账上界' : '仅三家常规收入', result.trio.map(g => names[g]).join('、'),
      result.deliveries, Math.floor(t/3600) + ' 时 ' + Math.floor(t/60)%60 + ' 分 ' + t%60 + ' 秒',
      result.rounds])
  }
  if (generous) assert.ok(fastest.wait < cooldown)
}
table(['假设','三家组合','个人交单数','最短等待','团队单轮数'], scenarios)
const path = 'docs/WORKSHOPS.md'
const text = fs.readFileSync(path, 'utf8')
const start = '<!-- COIN_TABLE -->', end = '<!-- /COIN_TABLE -->'
const before = text.indexOf(start), after = text.indexOf(end)
assert.ok(before >= 0 && after > before)
const updated = text.slice(0, before + start.length) + '\n' + out.join('\n') + text.slice(after)
if (process.argv.includes('--write')) fs.writeFileSync(path, updated)
else assert.equal(text, updated, '收支表过期，运行 node tools/coin_ledger.cjs --write')
console.log(out.join('\n'))
