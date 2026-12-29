// priority: -200
// 效果只看个人标记。本局一、二、四、五、七级灯塔依次放开五档。队伍和 FTB 任务状态不参与计算。
var EVERLIT_PERK_ATTR = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
var EVERLIT_PERK_FORGE = Java.loadClass('net.minecraftforge.common.ForgeMod')
var EVERLIT_PERK_MOD = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier')
var EVERLIT_PERK_OP = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation')
var EVERLIT_PERK_UUID = Java.loadClass('java.util.UUID')
var EVERLIT_PERK_LIGHTS = ['everlit_lit_ch1', 'everlit_lit_ch2', 'everlit_lit_ch4', 'everlit_lit_ch5', 'everlit_lit_final']
// Stable, distinct modifier IDs. Never replace another mod's modifier.
var EVERLIT_PERK_STATS = [
  ['reach', EVERLIT_PERK_FORGE.BLOCK_REACH.get(), 0.5, EVERLIT_PERK_OP.ADDITION,
    EVERLIT_PERK_UUID.fromString('98fd296c-c4a1-4c97-822b-45e132532ffe')],
  ['speed', EVERLIT_PERK_ATTR.MOVEMENT_SPEED, 0.02, EVERLIT_PERK_OP.MULTIPLY_BASE,
    EVERLIT_PERK_UUID.fromString('1fe779f0-62dc-40e0-8583-3f64a082bcf3')],
  ['entityreach', EVERLIT_PERK_FORGE.ENTITY_REACH.get(), 0.3, EVERLIT_PERK_OP.ADDITION,
    EVERLIT_PERK_UUID.fromString('8afdaad2-5faa-4770-a020-722b926a4833')],
  ['vitality', EVERLIT_PERK_ATTR.MAX_HEALTH, 2, EVERLIT_PERK_OP.ADDITION,
    EVERLIT_PERK_UUID.fromString('47c5e117-cdc6-403c-af52-ffc4fad87ee0')],
  ['fortune', EVERLIT_PERK_ATTR.LUCK, 0.3, EVERLIT_PERK_OP.ADDITION,
    EVERLIT_PERK_UUID.fromString('78452f41-6fc5-4da7-905b-d0ea8f866850')],
  ['might', EVERLIT_PERK_ATTR.ATTACK_DAMAGE, 0.03, EVERLIT_PERK_OP.MULTIPLY_BASE,
    EVERLIT_PERK_UUID.fromString('02852e2c-aba9-462b-ad1f-b88f38477fad')],
  ['guard', EVERLIT_PERK_ATTR.ARMOR, 1, EVERLIT_PERK_OP.ADDITION,
    EVERLIT_PERK_UUID.fromString('1d7cfaa3-8e4a-491e-920e-8ad20088b2d4')],
  ['steadfast', EVERLIT_PERK_ATTR.KNOCKBACK_RESISTANCE, 0.05, EVERLIT_PERK_OP.ADDITION,
    EVERLIT_PERK_UUID.fromString('02d8955d-dbda-4663-9d68-e4855bf2d515')],
  ['stride', EVERLIT_PERK_FORGE.STEP_HEIGHT_ADDITION.get(), 0.2, EVERLIT_PERK_OP.ADDITION,
    EVERLIT_PERK_UUID.fromString('9c158317-c5b6-4ab4-9d11-c47564b683d3')],
  ['swim', EVERLIT_PERK_FORGE.SWIM_SPEED.get(), 0.05, EVERLIT_PERK_OP.MULTIPLY_BASE,
    EVERLIT_PERK_UUID.fromString('4ac0e751-1320-4097-b2a3-d19fece46185')]
]

// 拿着能放的方块时才算的移速，和上面那项移速分开记。
var EVERLIT_PERK_CARRY = EVERLIT_PERK_UUID.fromString('5d0f2f0a-4a8e-4f0e-9a37-3c1b6f2f7d18')
var EVERLIT_PERK_BLOCK = Java.loadClass('net.minecraft.world.item.BlockItem')

function everlitPerkRank(player, key) {
  var nodes = global.everlitPerks[key]
  var rank = 0
  for (var i = 0; i < nodes.length; i++) {
    if (player.stages.has(nodes[i])) rank++
  }
  while (rank > 0 && !player.stages.has(EVERLIT_PERK_LIGHTS[rank - 1])) rank--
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
  for (var i = 0; i < EVERLIT_PERK_STATS.length; i++) {
    var row = EVERLIT_PERK_STATS[i]
    var rank = eligible ? everlitPerkRank(p, row[0]) : 0
    everlitPerkSet(p, row[1], row[4], rank * row[2], row[3])
  }
  everlitPerkCarry(p)
  if (p.getHealth() > p.getMaxHealth()) p.setHealth(p.getMaxHealth())
  if (eligible && repair) {
    var stack = p.getMainHandItem()
    if (!everlitPerkTool(stack) || !stack.isDamaged()) return
    var amount = everlitPerkRank(p, 'autorepair')
    if (amount) stack.setDamageValue(Math.max(0, stack.getDamageValue() - amount))
  }
}

function everlitPerkCarry(p) {
  var stack = p.getMainHandItem()
  var held = !p.isCreative() && !p.isSpectator() && stack && !stack.isEmpty() && stack.getItem() instanceof EVERLIT_PERK_BLOCK
  everlitPerkSet(p, EVERLIT_PERK_ATTR.MOVEMENT_SPEED, EVERLIT_PERK_CARRY,
    held ? everlitPerkRank(p, 'placesave') * 0.02 : 0, EVERLIT_PERK_OP.MULTIPLY_BASE)
}

// 登录、复活、切换模式和任务领奖后按同一 UUID 重建，不重复叠加。
PlayerEvents.loggedIn(function (event) {
  everlitPerkRefresh(event.player, false)
  everlitPerkRefunds(event.player)
})
ServerEvents.tick(function (event) {
  var server = event.server
  if (server.tickCount % 10 != 0) return
  var players = server.players
  // 手里的东西随时在换，半秒看一次。其余的五秒一次。
  var full = server.tickCount % 100 == 0
  for (var i = 0; i < players.size(); i++) {
    if (full) everlitPerkRefresh(players.get(i), server.tickCount % 1200 == 0)
    else everlitPerkCarry(players.get(i))
  }
})

function everlitPerkEligible(p) {
  return p && p.isPlayer() && !p.level.isClientSide() && !p.isSpectator() && !p.isCreative() &&
    p.server.players.contains(p)
}

global.everlitPerkHurt = function (event) {
  var type = String(event.getSource().getType())
  var p = event.getEntity()
  if (!everlitPerkEligible(p) || event.getAmount() <= 0) return
  if (type == 'fall') event.setAmount(event.getAmount() * (1 - 0.15 * everlitPerkRank(p, 'fallguard')))
  if (type == 'magic' || type == 'indirectMagic')
    event.setAmount(event.getAmount() * (1 - 0.06 * everlitPerkRank(p, 'ward')))
}

function everlitPerkXpBonus(p, points, key, percent) {
  var extra = points * percent * everlitPerkRank(p, key) / 100
  return extra > 0 ? Math.floor(extra + Math.random()) : 0
}

// The killer changes the drop. Orb pickup is a separate event for the collector.
global.everlitPerkXp = function (event) {
  var p = event.getAttackingPlayer()
  if (!everlitPerkEligible(p) || event.getEntity().isPlayer()) return
  var xp = event.getDroppedExperience()
  var extra = everlitPerkXpBonus(p, xp, 'killxp', 10)
  if (extra) event.setDroppedExperience(Math.min(2147483647, xp + extra))
}

global.everlitPerkPickup = function (event) {
  var p = event.getEntity()
  if (!everlitPerkEligible(p) || event.isCanceled()) return
  var extra = everlitPerkXpBonus(p, event.getOrb().getValue(), 'xpgain', 6)
  if (extra) p.giveExperiencePoints(extra)
}

// 和村民、流浪商人每成交一次多得几点经验。不多给货，也不动价钱。
global.everlitPerkDeal = function (event) {
  var p = event.getEntity()
  if (!everlitPerkEligible(p)) return
  var rank = everlitPerkRank(p, 'merchant')
  if (rank) p.giveExperiencePoints(rank)
}

global.everlitExtraMark = function (event) {
  var p = event.getSource().getActual()
  return everlitPerkEligible(p) && Math.random() < 0.10 * everlitPerkRank(p, 'trophyhunter') ? 1 : 0
}

global.everlitPerkMeal = function (event) {
  var p = event.getEntity()
  if (!everlitPerkEligible(p) || !event.getItem().isEdible()) return
  var rank = everlitPerkRank(p, 'nourish')
  if (!rank) return
  var food = p.getFoodData()
  food.setSaturation(Math.min(food.getFoodLevel(), food.getSaturationLevel() + 0.5 * rank))
}

// ItemFishedEvent exposes a copy. Add the catch to the loot table result
// that FishingHook actually iterates, before Forge can cancel the whole catch.
function everlitPerkFish(context) {
  var p = context.getPlayer()
  if (!everlitPerkEligible(p)) return
  var hook = context.getEntity()
  if (!hook || String(hook.type) != 'minecraft:fishing_bobber' || hook.getOwner() != p) return
  var rank = everlitPerkRank(p, 'angler')
  if (!rank) return
  var drops = context.getLoot()
  for (var i = 0; i < drops.size(); i++) {
    var fish = drops.get(i)
    if (!fish.isEmpty() && /^minecraft:(salmon|cod|pufferfish|tropical_fish)$/.test(String(fish.id))) {
      if (context.getRandom().nextFloat() < 0.05 * rank) context.addLoot(String(fish.id))
      return
    }
  }
}

// Wait until the original child has actually spawned. Do not clone entity data.
global.everlitPerkTwins = function (event) {
  var p = event.getCausedByPlayer()
  var child = event.getChild()
  if (!everlitPerkEligible(p) || !child || event.isCanceled() ||
      !/^minecraft:(cow|pig|chicken|sheep)$/.test(String(child.type)) ||
      Math.random() >= 0.04 * everlitPerkRank(p, 'twins')) return
  p.server.scheduleInTicks(1, function () {
    if (!child.isAlive() || !child.isBaby() || child.level.getEntity(child.getId()) != child ||
        child.persistentData.getBoolean('everlit_twin_done')) return
    child.persistentData.putBoolean('everlit_twin_done', true)
    var twin = child.level.createEntity(String(child.type))
    twin.setAge(-24000)
    twin.setPos(child.getX(), child.getY(), child.getZ())
    child.level.addFreshEntity(twin)
  })
}

var EVERLIT_RIPE = {
  'minecraft:blocks/wheat': "minecraft:wheat",
  'minecraft:blocks/carrots': "minecraft:carrot",
  'minecraft:blocks/potatoes': "minecraft:potato",
  'minecraft:blocks/beetroots': "minecraft:beetroot"
}
// 工具副本是破坏前的状态。只退还本次实际损失的一点，不给空手、已损毁的工具或别的物品返还。
function everlitPerkDrops(p, context, roll) {
  var before = context.getTool()
  var held = p.getMainHandItem()
  if (everlitPerkTool(before) && String(before.id) == String(held.id) &&
      held.getDamageValue() > before.getDamageValue() && roll() < 0.04 * everlitPerkRank(p, 'toolsave')) {
    held.setDamageValue(held.getDamageValue() - 1)
  }
  var crop = EVERLIT_RIPE[String(context.getLootTableId())]
  if (crop && context.hasLoot(crop) && roll() < 0.05 * everlitPerkRank(p, 'bounty')) {
    var state = context.getVanillaContext().getParamOrNull(
      Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParams').BLOCK_STATE)
    if (state && state.getBlock().isMaxAge(state)) context.addLoot(crop)
  }
  var match = /^minecraft:blocks\/(deepslate_)?(iron|copper|gold)_ore$/.exec(String(context.getLootTableId()))
  if (!match || !before || before.isEmpty()) return
  var raw = 'minecraft:raw_' + match[2]
  if (context.hasLoot(raw) && roll() < 0.02 * everlitPerkRank(p, 'orebonus')) context.addLoot(raw)
}

LootJS.modifiers(function (event) {
  event.addLootTypeModifier(LootType.FISHING).apply(everlitPerkFish)
  event.addLootTypeModifier(LootType.BLOCK).apply(function (context) {
    var p = context.getPlayer()
    if (!everlitPerkEligible(p) || context.getEntity() != p) return
    everlitPerkDrops(p, context, Math.random)
  })
})

global.everlitPerkPayment = function (p, kind, guild, amount) {
  if (!everlitPerkEligible(p)) return 0
  var rank = everlitPerkRank(p, kind + '_' + guild)
  return Math.floor(amount * rank / (kind == 'commission' ? 10 : 20))
}

// ItemTask.insert 在写回被扣款的背包格之前触发完成事件。先按本人记账，
// 下一刻再返还同种币。若这期间退出，登录时只领取自己尚未结清的金额。
function everlitPerkRefunds(p) {
  var store = p.server.persistentData
  var guilds = ['artisan', 'nexus', 'arcane', 'expedition', 'harvest', 'builder']
  for (var i = 0; i < guilds.length; i++) {
    var key = 'everlit_perk_refund_' + p.uuid + '_' + guilds[i]
    var due = store.getInt(key)
    if (due > 0) {
      store.remove(key)
      p.give(Item.of('everlit:guild_coin_' + guilds[i], due))
    }
  }
}

// FTB supplies the submitter through withPlayerContext. Never guess from the list
// of team members, or replay a completed trade on login or on reward collection.
function everlitPerkTrade(e) {
  var id = String(e.getObject().getCodeString()).toUpperCase()
  var trade = global.everlitPerkTrades[id]
  if (!trade) return
  var p = e.getPlayer()
  if (!everlitPerkEligible(p)) return
  var data = e.event.getData()
  if (data.areRewardsBlocked() || data != Java.loadClass('dev.ftb.mods.ftbquests.quest.TeamData').get(p)) return
  var store = p.server.persistentData
  var key = 'everlit_perk_paid_' + data.getTeamId() + '_' + id
  var stamp = Number(e.event.getTime().getTime())
  if (!(stamp > Number(store.getLong(key)))) return
  var extra = global.everlitPerkPayment(p, trade[0], trade[1], trade[2])
  store.putLong(key, stamp)
  if (!extra) return
  if (trade[0] == 'refund') {
    var pending = 'everlit_perk_refund_' + p.uuid + '_' + trade[1]
    store.putInt(pending, store.getInt(pending) + extra)
    p.server.scheduleInTicks(1, function () {
      if (p.server.players.contains(p)) everlitPerkRefunds(p)
    })
  } else {
    p.give(Item.of('everlit:guild_coin_' + trade[1], extra))
  }
}
FTBQuestsEvents.completed(everlitPerkTrade)

global.everlitPerkTest = {refresh: everlitPerkRefresh, rank: everlitPerkRank, drops: everlitPerkDrops, trade: everlitPerkTrade}
