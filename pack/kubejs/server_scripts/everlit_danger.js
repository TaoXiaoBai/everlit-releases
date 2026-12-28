// 世界级选项。正数是本次开启的编号，负数表示已关闭，旧存档和新世界默认 0。
// 卸载区块里的旧怪物再次加载时用编号判断，即使中间关过又开也不会复活旧加成。
var EVERLIT_DANGER_KEY = 'everlit_wild_epoch'
var EVERLIT_DANGER_CH = 'everlit_wild_chapter'
var EVERLIT_DANGER_REG = Java.loadClass('net.minecraftforge.registries.ForgeRegistries').ENTITY_TYPES
var EVERLIT_DANGER_RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
var EVERLIT_DANGER_TAG = EVERLIT_DANGER_REG.tags().createTagKey(new EVERLIT_DANGER_RL('everlit:danger_exempt'))
var EVERLIT_DANGER_ATTR = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
var EVERLIT_DANGER_MOD = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier')
var EVERLIT_DANGER_OP = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation')
var EVERLIT_DANGER_UUID = Java.loadClass('java.util.UUID')
var EVERLIT_DANGER_HP = EVERLIT_DANGER_UUID.fromString('eea98fe8-7273-41b0-8e46-38ee95d6ff6e')
var EVERLIT_DANGER_HIT = EVERLIT_DANGER_UUID.fromString('c0375d73-5116-4823-818d-f0865739a205')

function everlitDangerEpoch(server) {
  return Number(server.persistentData.getLong(EVERLIT_DANGER_KEY))
}

function everlitDangerChapter(dim) {
  if (dim == 'minecraft:overworld' || dim == 'the_bumblezone:the_bumblezone') return 1
  var stage = global.everlitDimensionGates[dim]
  if (!stage || !/^everlit_lit_ch[1-6]$/.test(stage)) return 0
  return Number(stage.slice(-1)) + 1
}

function everlitDangerAttribute(mob, attribute, id, amount) {
  var stat = mob.getAttribute(attribute)
  if (stat == null) return
  if (stat.getModifier(id) != null) stat.removeModifier(id)
  if (amount > 0) {
    stat.addPermanentModifier(new EVERLIT_DANGER_MOD(id, 'everlit.wild', amount, EVERLIT_DANGER_OP.MULTIPLY_TOTAL))
  }
}

// 专家档下强度翻倍。专家档由 everlit_expert.js 提供，没有它时按一倍。
function everlitDangerScale(server) {
  return global.everlitExpert && server != null && global.everlitExpert.on(server) ? 2 : 1
}

function everlitDangerApply(mob, chapter, scale) {
  scale = scale || 1
  // 只动本包的两个修饰符。切换时保留血量比例，不能用开关给受伤的怪物回满血。
  var oldMax = mob.getMaxHealth()
  var oldHealth = mob.getHealth()
  everlitDangerAttribute(mob, EVERLIT_DANGER_ATTR.MAX_HEALTH, EVERLIT_DANGER_HP, 0.10 * chapter * scale)
  everlitDangerAttribute(mob, EVERLIT_DANGER_ATTR.ATTACK_DAMAGE, EVERLIT_DANGER_HIT, 0.05 * chapter * scale)
  if (oldMax > 0 && oldHealth > 0) mob.setHealth(mob.getMaxHealth() * oldHealth / oldMax)
}

// 首领名单。塔外威胁不加强它们，旅人档也不减它们的伤害。
function everlitDangerExempt(mob) {
  var type = EVERLIT_DANGER_REG.getValue(new EVERLIT_DANGER_RL(String(mob.type)))
  return type == null || EVERLIT_DANGER_REG.tags().getTag(EVERLIT_DANGER_TAG).contains(type)
}

function everlitDangerSpawn(mob, server, dim) {
  var epoch = everlitDangerEpoch(server)
  if (epoch <= 0) return
  var chapter = everlitDangerChapter(dim)
  if (!chapter) return
  if (everlitDangerExempt(mob)) return
  if (mob.persistentData.getLong(EVERLIT_DANGER_KEY) == epoch) return
  mob.persistentData.putLong(EVERLIT_DANGER_KEY, epoch)
  mob.persistentData.putInt(EVERLIT_DANGER_CH, chapter)
  everlitDangerApply(mob, chapter, everlitDangerScale(server))
}

function everlitDangerClean(mob, epoch) {
  if (!mob.isMonster()) return
  var data = mob.persistentData
  var old = Number(data.getLong(EVERLIT_DANGER_KEY))
  if (old == 0 || old == epoch) return
  everlitDangerApply(mob, 0)
  data.remove(EVERLIT_DANGER_KEY)
  data.remove(EVERLIT_DANGER_CH)
}

function everlitDangerSet(server, enabled) {
  var epoch = everlitDangerEpoch(server)
  if ((epoch > 0) == enabled) return
  // 专家档不能关。
  if (!enabled && everlitDangerScale(server) > 1) return
  if (enabled) {
    server.persistentData.putLong(EVERLIT_DANGER_KEY, 1 - epoch)
    return
  }
  server.persistentData.putLong(EVERLIT_DANGER_KEY, -epoch)
  // 只在关闭的瞬间遍历已加载实体，不加载区块，也不在每刻扫描。
  server.getAllLevels().forEach(function (level) {
    level.getAllEntities().forEach(function (mob) { everlitDangerClean(mob, -epoch) })
  })
}

// 给玩家看的倍率，和 everlitDangerApply 用同一套数。没开威胁或该维度不加强时返回 null。
function everlitDangerFactors(server, dim) {
  var chapter = everlitDangerEpoch(server) > 0 ? everlitDangerChapter(dim) : 0
  if (!chapter) return null
  var scale = everlitDangerScale(server)
  return [(1 + 0.10 * chapter * scale).toFixed(2), (1 + 0.05 * chapter * scale).toFixed(2)]
}

// 换维度时在快捷栏上方提示一行，不进聊天栏。
global.everlitDangerNotice = function (event) {
  var p = event.getEntity()
  var factors = everlitDangerFactors(p.getServer(), String(p.level.dimension))
  if (factors) p.displayClientMessage(Text.translate('everlit.danger.here', factors[0], factors[1]), true)
}

global.everlitDanger = {
  exempt: everlitDangerExempt,
  factors: everlitDangerFactors,
  epoch: everlitDangerEpoch,
  set: everlitDangerSet,
  spawn: everlitDangerSpawn,
  clean: everlitDangerClean,
  chapter: everlitDangerChapter,
  scale: everlitDangerScale
}

global.everlitDangerReload = function (event) {
  if (!event.loadedFromDisk() || event.getLevel().isClientSide()) return
  var epoch = everlitDangerEpoch(event.getLevel().getServer())
  if (epoch != 0) everlitDangerClean(event.getEntity(), epoch)
}

// 箭矢、间接法术和爆炸不读近战攻击属性。只在来源是已加强的怪物时另算一次。
global.everlitDangerIndirect = function (event) {
  var source = event.getSource()
  var attacker = source.getActual()
  if (!attacker || !attacker.isMonster()) return
  if (attacker == source.getImmediate() && String(source.getType()).indexOf('explosion') != 0 &&
      attacker.getAttribute(EVERLIT_DANGER_ATTR.ATTACK_DAMAGE) != null) return
  var epoch = everlitDangerEpoch(attacker.getServer())
  if (epoch <= 0 || Number(attacker.persistentData.getLong(EVERLIT_DANGER_KEY)) != epoch) return
  event.setAmount(event.getAmount() * (1 + 0.05 * attacker.persistentData.getInt(EVERLIT_DANGER_CH) * everlitDangerScale(attacker.getServer())))
}

function everlitDangerCanSet(source) {
  if (source.hasPermission(2)) return true
  var player = source.getPlayer()
  return player != null && source.getServer().isSingleplayerOwner(player.getGameProfile())
}

function everlitDangerCommand(ctx, enabled) {
  var source = ctx.getSource()
  var server = source.getServer()
  if (enabled != null) everlitDangerSet(server, enabled)
  if (enabled === false && everlitDangerEpoch(server) > 0) {
    source.sendSystemMessage(Text.translate('everlit.expert.danger_locked'))
    return 0
  }
  source.sendSystemMessage(Text.translate('everlit.danger.' + (everlitDangerEpoch(server) > 0 ? 'on' : 'off')))
  var player = source.getPlayer()
  var factors = player ? everlitDangerFactors(server, String(player.level.dimension)) : null
  if (factors) source.sendSystemMessage(Text.translate('everlit.danger.here', factors[0], factors[1]))
  return 1
}

ServerEvents.commandRegistry(function (event) {
  var c = event.commands
  event.register(c.literal('everlit_danger')
    .executes(function (ctx) { return everlitDangerCommand(ctx, null) })
    .then(c.literal('on').requires(everlitDangerCanSet).executes(function (ctx) { return everlitDangerCommand(ctx, true) }))
    .then(c.literal('off').requires(everlitDangerCanSet).executes(function (ctx) { return everlitDangerCommand(ctx, false) })))
})
