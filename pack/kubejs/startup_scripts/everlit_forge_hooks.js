// 第一章起：直接监听 Forge 原生事件的入口。手写脚本。
// Forge 原生事件只能在启动脚本里监听，而启动脚本不能热重载，
// 所以这里只做转发，真正的逻辑挂在 global 上，服务端重载脚本时能更新。

// ---------- 维度门槛（docs/DESIGN.md 第 5 节） ----------
// 玩家没有对应的阶段标记时，取消跨维度传送并提示。

// 维度编号以 registry-snapshot/dimensions.json 为准。
global.everlitDimensionGates = {
  'minecraft:the_nether': 'everlit_lit_ch1',
  'twilightforest:twilight_forest': 'everlit_lit_ch2',
  'aether:the_aether': 'everlit_lit_ch2',
  'undergarden:undergarden': 'everlit_lit_ch3',
  'deeperdarker:otherside': 'everlit_lit_ch3',
  'minecraft:the_end': 'everlit_lit_ch4',
  'lostcities:lostcity': 'everlit_lit_ch4',
  'ad_astra:moon': 'everlit_lit_ch5',
  'ad_astra:moon_orbit': 'everlit_lit_ch5',
  'ad_astra:mars': 'everlit_lit_ch5',
  'ad_astra:mars_orbit': 'everlit_lit_ch5',
  'ad_astra:venus': 'everlit_lit_ch5',
  'ad_astra:venus_orbit': 'everlit_lit_ch5',
  'ad_astra:mercury': 'everlit_lit_ch5',
  'ad_astra:mercury_orbit': 'everlit_lit_ch5',
  'ad_astra:glacio': 'everlit_lit_ch5',
  'ad_astra:glacio_orbit': 'everlit_lit_ch5',
  'ad_astra:earth_orbit': 'everlit_lit_ch5'
}

global.everlitOnTravel = function (event) {
  var entity = event.getEntity()
  if (!entity.isPlayer()) {
    return
  }
  var target = String(event.getDimension().location())
  // 蜂巢从开局开放。离开时照常检查目的地，不能借蜂巢绕过下界或末地门槛。
  if (target == 'the_bumblezone:the_bumblezone') return
  var need = global.everlitDimensionGates[target]
  if (need && !entity.stages.has(need)) {
    event.setCanceled(true)
    entity.tell('要先点亮灯塔，才能前往这个维度。')
  }
}

// 这里的处理函数是直接挂在 Forge 事件上的，抛出的异常不会被 KubeJS 接住，会让整个世界崩溃。
// 所以每个入口都包一层：出错时记一条日志，然后当作什么都没发生。同一个入口最多记 5 条，免得刷屏。
global.everlitHookErrors = {}

function everlitGuard(name, action, event) {
  try {
    action(event)
  } catch (error) {
    var count = (global.everlitHookErrors[name] || 0) + 1
    global.everlitHookErrors[name] = count
    if (count <= 5 && !global.everlitHookQuiet) {
      console.error('[everlit] ' + name + ' 出错（第 ' + count + ' 次）: ' + error)
    }
  }
}

ForgeEvents.onEvent('net.minecraftforge.event.entity.EntityTravelToDimensionEvent', function (event) {
  everlitGuard('维度门槛', global.everlitOnTravel, event)
  if (global.everlitWayLeave) everlitGuard('回家的路出发', global.everlitWayLeave, event)
})

// ---------- 灯塔半径内不刷敌对生物（docs/DESIGN.md 第 6 节） ----------
// 处理函数 global.everlitSpawnHook 定义在服务端脚本 everlit_beacon.js 里。

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.MobSpawnEvent$FinalizeSpawn', function (event) {
  // 每次从 global 读取当前回调，支持脚本重载。直接传事件，避免每次生成都创建闭包。
  var hook = global.everlitSpawnHook
  if (hook) everlitGuard('不刷怪', hook, event)
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.EntityJoinLevelEvent', function (event) {
  if (global.everlitDangerReload) everlitGuard('塔外威胁重载', global.everlitDangerReload, event)
  if (global.everlitVigilReload) everlitGuard('守夜旧来客', global.everlitVigilReload, event)
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingHurtEvent', function (event) {
  if (global.everlitDangerIndirect) everlitGuard('塔外威胁伤害', global.everlitDangerIndirect, event)
  if (global.everlitTierHurt) everlitGuard('旅人减伤', global.everlitTierHurt, event)
  if (global.everlitPerkHurt) everlitGuard('精通减伤', global.everlitPerkHurt, event)
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingExperienceDropEvent', function (event) {
  if (global.everlitPerkXp) everlitGuard('击杀经验', global.everlitPerkXp, event)
})

// Forge 扣除护甲和吸收量后的伤害。完全格挡或吸收不记失误。
ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingDamageEvent', function (event) {
  if (global.everlitDuelDamage) everlitGuard('无伤首领', global.everlitDuelDamage, event)
  if (global.everlitVolcanoDamage) everlitGuard('火山讨伐', global.everlitVolcanoDamage, event)
})

// 只接玩家列表，不改名字、队伍或聊天签名。
ForgeEvents.onEvent('net.minecraftforge.event.entity.player.PlayerEvent$TabListNameFormat', function (event) {
  if (global.everlitTitleFormat) global.everlitTitleFormat(event)
})

// 指定坐标的跨维传送只在第五章点灯后开放。普通传送门仍由上面的目的地门槛管理。
global.everlitCheckWarp = function (event, player, target) {
  if (!target || !player || !player.isPlayer() || player.level.isClientSide()) return
  if (String(player.level.dimension) === target) return
  var need = global.everlitDimensionGates[target]
  if (!player.stages.has('everlit_lit_ch5') || (need && !player.stages.has(need))) {
    event.setCanceled(true)
    player.tell(Text.translate('everlit.travel.warp_locked'))
  }
}

global.everlitWaystoneTravel = function (event) {
  var context = event.getContext()
  var destination = context.getTargetWaystone()
  if (destination) global.everlitCheckWarp(event, context.getEntity(), String(destination.getDimension().location()))
}

ForgeEvents.onEvent('net.blay09.mods.waystones.api.WaystoneTeleportEvent$Pre', function (event) {
  everlitGuard('传送石跨维', global.everlitWaystoneTravel, event)
})

global.everlitWarpStoneTravel = function (event) {
  var item = event.getItemStack()
  var id = String(item.id)
  if (id === 'relics:magic_mirror') {
    var player = event.getEntity()
    if (!player.level.isClientSide() && player.getRespawnPosition())
      global.everlitCheckWarp(event, player, String(player.getRespawnDimension().location()))
    return
  }
  if (id !== 'l2complements:fragile_warp_stone' && id !== 'l2complements:reinforced_warp_stone') return
  var tag = item.nbt
  if (tag && tag.contains('pos')) global.everlitCheckWarp(event, event.getEntity(), String(tag.getCompound('pos').getString('dim')))
}

ForgeEvents.onEvent('net.minecraftforge.event.entity.player.PlayerInteractEvent$RightClickItem', function (event) {
  everlitGuard('回程石跨维', global.everlitWarpStoneTravel, event)
  if (global.everlitSurvey) everlitGuard('实地勘察', global.everlitSurvey, event)
})

// 仅在跨维成功后计站。传送申请可能被维度门槛取消。
ForgeEvents.onEvent('net.minecraftforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent', function (event) {
  if (global.everlitTrialTravel) everlitGuard('速通到站', global.everlitTrialTravel, event)
  if (global.everlitWayArrive) everlitGuard('回家的路到站', global.everlitWayArrive, event)
  if (global.everlitDangerNotice) everlitGuard('塔外威胁提示', global.everlitDangerNotice, event)
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.player.PlayerInteractEvent$EntityInteract', function (event) {
  if (global.everlitObserveBee) everlitGuard('蜂种图鉴', global.everlitObserveBee, event)
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.LivingEntityUseItemEvent$Finish', function (event) {
  if (global.everlitPerkMeal) everlitGuard('精通进食', global.everlitPerkMeal, event)
  if (global.everlitMeal) everlitGuard('远征口粮', global.everlitMeal, event)
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.player.TradeWithVillagerEvent', function (event) {
  if (global.everlitPerkDeal) everlitGuard('村民成交', global.everlitPerkDeal, event)
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.player.PlayerXpEvent$PickupXp', function (event) {
  if (global.everlitPerkPickup) everlitGuard('拾取经验', global.everlitPerkPickup, event)
})

ForgeEvents.onEvent('net.minecraftforge.event.entity.living.BabyEntitySpawnEvent', function (event) {
  if (global.everlitPerkTwins) everlitGuard('繁殖双生', global.everlitPerkTwins, event)
})
