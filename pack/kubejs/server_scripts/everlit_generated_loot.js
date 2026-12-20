// 由 tools/everlit_gen.py 生成，不要手改。来源：design/sheets/loot.csv

// docs/ch1.md 第 3 节：首领必定掉 2 个印记
EntityEvents.death("mowziesmobs:ferrous_wroughtnaut", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_wroughtnaut", 2 + extra))
})

// docs/ch1.md 第 3 节：首领必定掉 2 个印记
EntityEvents.death("mowziesmobs:umvuthi", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_umvuthi", 2 + extra))
})

// docs/ch2.md 第 4 节：首领必定掉 2 个印记。由玩家召唤，没有住处
EntityEvents.death("minecraft:wither", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_wither", 2 + extra))
})

// docs/ch2.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("minecraft:elder_guardian", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_elder_guardian", 2 + extra))
})

// docs/ch2.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("mowziesmobs:frostmaw", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_frostmaw", 2 + extra))
})

// docs/ch2.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("cataclysm:netherite_monstrosity", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_monstrosity", 2 + extra))
})

// docs/ch3.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("twilightforest:naga", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_naga", 2 + extra))
})

// docs/ch3.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("twilightforest:lich", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_lich", 2 + extra))
})

// docs/ch3.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("aether:slider", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_slider", 2 + extra))
})

// docs/ch3.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("aether:valkyrie_queen", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_valkyrie_queen", 2 + extra))
})

// docs/ch4.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("minecraft:warden", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_warden", 2 + extra))
})

// docs/ch4.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("undergarden:forgotten_guardian", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_forgotten_guardian", 2 + extra))
})

// docs/ch4.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("deeperdarker:stalker", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_stalker", 2 + extra))
})

// docs/ch4.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("cataclysm:ignis", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_ignis", 2 + extra))
})

// docs/ch5.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("cataclysm:ender_guardian", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_ender_guardian", 2 + extra))
})

// docs/ch5.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("cataclysm:the_harbinger", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_harbinger", 2 + extra))
})

// docs/ch5.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("cataclysm:the_leviathan", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_leviathan", 2 + extra))
})

// docs/ch6.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("cataclysm:ancient_remnant", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_ancient_remnant", 2 + extra))
})

// docs/ch6.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("cataclysm:maledictus", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_maledictus", 2 + extra))
})

// docs/ch6.md 第 4 节：首领必定掉 2 个印记
EntityEvents.death("cataclysm:scylla", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_scylla", 2 + extra))
})

// 远征扩展 · 蛇发女妖。同一实体只发一次
EntityEvents.death("iceandfire:gorgon", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_gorgon", 2 + extra))
})

// 远征扩展 · 独眼巨人。同一实体只发一次
EntityEvents.death("iceandfire:cyclops", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_cyclops", 2 + extra))
})

// 远征扩展 · 九头蛇。同一实体只发一次
EntityEvents.death("iceandfire:hydra", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_hydra", 2 + extra))
})

// 远征扩展 · 火龙。同一实体只发一次
EntityEvents.death("iceandfire:fire_dragon", function (event) {
  var entity = event.entity
  if (entity.isTame()) return
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_fire_dragon", 2 + extra))
})

// 远征扩展 · 冰龙。同一实体只发一次
EntityEvents.death("iceandfire:ice_dragon", function (event) {
  var entity = event.entity
  if (entity.isTame()) return
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_ice_dragon", 2 + extra))
})

// 远征扩展 · 电龙。同一实体只发一次
EntityEvents.death("iceandfire:lightning_dragon", function (event) {
  var entity = event.entity
  if (entity.isTame()) return
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_lightning_dragon", 2 + extra))
})

// 远征扩展 · 暝煌龙。同一实体只发一次
EntityEvents.death("alexscaves:luxtructosaurus", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_luxtructosaurus", 2 + extra))
})

// 远征扩展 · 船长科妮莉亚亡灵。同一实体只发一次
EntityEvents.death("aquamirae:captain_cornelia", function (event) {
  var entity = event.entity
  if (entity.persistentData.getBoolean('everlit_drop_done')) {
    return
  }
  entity.persistentData.putBoolean('everlit_drop_done', true)
  var extra = global.everlitExtraMark(event)
  entity.block.popItem(Item.of("everlit:mark_captain_cornelia", 2 + extra))
})
