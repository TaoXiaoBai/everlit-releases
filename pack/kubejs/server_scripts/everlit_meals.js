// 档位取自锁定的厨锅配方。四种宴席按分餐后实际食用的物品登记。
var EVERLIT_MEALS = {
  "farmersdelight:apple_cider": 3,
  "farmersdelight:baked_cod_stew": 4,
  "farmersdelight:beef_stew": 3,
  "farmersdelight:bone_broth": 2,
  "farmersdelight:cabbage_rolls": 2,
  "farmersdelight:chicken_soup": 4,
  "farmersdelight:cooked_rice": 1,
  "farmersdelight:dumplings": 4,
  "farmersdelight:fish_stew": 3,
  "farmersdelight:fried_rice": 4,
  "farmersdelight:glow_berry_custard": 4,
  "farmersdelight:honey_glazed_ham": 5,
  "farmersdelight:hot_cocoa": 4,
  "farmersdelight:mushroom_rice": 4,
  "farmersdelight:noodle_soup": 4,
  "farmersdelight:onion_soup": 4,
  "farmersdelight:pasta_with_meatballs": 3,
  "farmersdelight:pasta_with_mutton_chop": 3,
  "farmersdelight:pumpkin_soup": 4,
  "farmersdelight:ratatouille": 4,
  "farmersdelight:roast_chicken": 5,
  "farmersdelight:shepherds_pie": 5,
  "farmersdelight:squid_ink_pasta": 4,
  "farmersdelight:stuffed_pumpkin": 5,
  "farmersdelight:tomato_sauce": 2,
  "farmersdelight:vegetable_noodles": 5,
  "farmersdelight:vegetable_soup": 4,
  "minecraft:beetroot_soup": 3,
  "minecraft:mushroom_stew": 2,
  "minecraft:rabbit_stew": 4
}

global.everlitMeal = function (event) {
  var player = event.getEntity()
  if (player.level.isClientSide() || !player.isPlayer() || player.isSpectator()) return
  var grade = EVERLIT_MEALS[String(event.getItem().id)]
  if (!grade) return
  var Effects = Java.loadClass('net.minecraft.world.effect.MobEffects')
  var Instance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance')
  var duration = [0, 30, 60, 120, 300, 600][grade] * 20
  var grant = function (effect) {
    var active = player.getEffect(effect)
    if (active && (active.getAmplifier() > 0 || active.getDuration() >= duration)) return
    player.addEffect(new Instance(effect, duration, 0))
  }
  grant(Effects.MOVEMENT_SPEED)
  if (grade >= 4) grant(Effects.NIGHT_VISION)
  if (grade >= 5) grant(Effects.FIRE_RESISTANCE)
}
