// priority: -200
// 效果只看个人标记。本局每点亮一章放开一级，最多五级。队伍和 FTB 任务状态不参与计算。
var EVERLIT_PERK_ATTR = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
var EVERLIT_PERK_FORGE = Java.loadClass('net.minecraftforge.common.ForgeMod')
var EVERLIT_PERK_MOD = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier')
var EVERLIT_PERK_OP = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation')
var EVERLIT_PERK_UUID = Java.loadClass('java.util.UUID')
var EVERLIT_REACH = EVERLIT_PERK_UUID.fromString('98fd296c-c4a1-4c97-822b-45e132532ffe')
var EVERLIT_STRIDE = EVERLIT_PERK_UUID.fromString('1fe779f0-62dc-40e0-8583-3f64a082bcf3')

function everlitPerkRank(player, key) {
  var nodes = global.everlitPerks[key]
  var rank = 0
  for (var i = 0; i < nodes.length; i++) {
    if (player.stages.has(nodes[i])) rank++
  }
  while (rank > 0 && !player.stages.has('everlit_lit_ch' + rank)) rank--
  return rank
}

function everlitPerkSet(player, attr, id, amount, op) {
  var stat = player.getAttribute(attr)
  if (stat == null) return
  var active = stat.getModifier(id)
  if (active && active.getAmount() == amount) return
  if (active) stat.removeModifier(id)
  if (amount > 0) stat.addTransientModifier(new EVERLIT_PERK_MOD(id, 'everlit.mastery', amount, op))
}

function everlitPerkTool(stack) {
  return stack && !stack.isEmpty() && /^minecraft:(wooden|stone|iron|golden|diamond|netherite)_(axe|hoe|pickaxe|shovel)$/.test(String(stack.id))
}

function everlitPerkRefresh(p, repair) {
  if (p.level.isClientSide()) return
  var eligible = !p.isCreative() && !p.isSpectator()
  everlitPerkSet(p, EVERLIT_PERK_FORGE.BLOCK_REACH.get(), EVERLIT_REACH,
    eligible ? everlitPerkRank(p, 'reach') * 0.25 : 0, EVERLIT_PERK_OP.ADDITION)
  everlitPerkSet(p, EVERLIT_PERK_ATTR.MOVEMENT_SPEED, EVERLIT_STRIDE,
    eligible ? everlitPerkRank(p, 'stride') * 0.01 : 0, EVERLIT_PERK_OP.MULTIPLY_BASE)
  if (eligible && repair) {
    var stack = p.getMainHandItem()
    if (!everlitPerkTool(stack) || !stack.isDamaged()) return
    var amount = everlitPerkRank(p, 'repair')
    if (amount) stack.setDamageValue(Math.max(0, stack.getDamageValue() - amount))
  }
}

// 登录、复活、切换模式和任务领奖后按同一 UUID 重建，不重复叠加。
PlayerEvents.loggedIn(function (event) { everlitPerkRefresh(event.player, false) })
ServerEvents.tick(function (event) {
  var server = event.server
  if (server.tickCount % 100 != 0) return
  var players = server.players
  for (var i = 0; i < players.size(); i++) everlitPerkRefresh(players.get(i), server.tickCount % 1200 == 0)
})

function everlitPerkEligible(p) {
  return p && p.isPlayer() && !p.level.isClientSide() && !p.isSpectator() && !p.isCreative() &&
    p.server.players.contains(p)
}

global.everlitPerkFall = function (event) {
  if (String(event.getSource().getType()) != 'fall') return
  var p = event.getEntity()
  if (!everlitPerkEligible(p) || event.getAmount() <= 0) return
  var rank = everlitPerkRank(p, 'fall')
  if (rank) event.setAmount(event.getAmount() * (1 - 0.03 * rank))
}

global.everlitPerkXp = function (event) {
  var p = event.getAttackingPlayer()
  if (!everlitPerkEligible(p) || !event.getEntity().isMonster()) return
  var xp = event.getDroppedExperience()
  if (xp <= 0) return
  var extra = xp * 0.04 * everlitPerkRank(p, 'xp')
  if (extra > 0) event.setDroppedExperience(Math.min(2147483647, xp + Math.floor(extra + Math.random())))
}

// 工具副本是破坏前的状态。只退还本次实际损失的一点，不给空手、已损毁的工具或别的物品返还。
function everlitPerkDrops(p, context, roll) {
  var before = context.getTool()
  var held = p.getMainHandItem()
  if (everlitPerkTool(before) && String(before.id) == String(held.id) &&
      held.getDamageValue() > before.getDamageValue() && roll() < 0.04 * everlitPerkRank(p, 'wear')) {
    held.setDamageValue(held.getDamageValue() - 1)
  }
  var match = /^minecraft:blocks\/(deepslate_)?(iron|copper|gold)_ore$/.exec(String(context.getLootTableId()))
  if (!match || !before || before.isEmpty()) return
  var raw = 'minecraft:raw_' + match[2]
  if (context.hasLoot(raw) && roll() < 0.02 * everlitPerkRank(p, 'ore')) context.addLoot(raw)
}

LootJS.modifiers(function (event) {
  event.addLootTypeModifier(LootType.BLOCK).apply(function (context) {
    var p = context.getPlayer()
    if (!everlitPerkEligible(p) || context.getEntity() != p) return
    everlitPerkDrops(p, context, Math.random)
  })
})

global.everlitPerkTest = {refresh: everlitPerkRefresh, rank: everlitPerkRank, drops: everlitPerkDrops}
