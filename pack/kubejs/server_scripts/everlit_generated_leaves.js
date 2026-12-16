// 由 tools/everlit_gen.py 生成，不要手改。来源：design/sheets/quests.json (leaves)

global.everlitLeaves = [
  {
    "table": "minecraft:chests/abandoned_mineshaft",
    "item": "everlit:leaf_1"
  },
  {
    "table": "minecraft:chests/shipwreck_map",
    "item": "everlit:leaf_2"
  },
  {
    "table": "minecraft:chests/desert_pyramid",
    "item": "everlit:leaf_3"
  },
  {
    "table": "minecraft:chests/nether_bridge",
    "item": "everlit:leaf_4"
  },
  {
    "table": "minecraft:chests/stronghold_library",
    "item": "everlit:leaf_5"
  },
  {
    "table": "minecraft:chests/end_city_treasure",
    "item": "everlit:leaf_6"
  }
]
LootJS.modifiers(function (event) {
  event.addLootTableModifier("minecraft:chests/abandoned_mineshaft").addLoot("everlit:leaf_1")
  event.addLootTableModifier("minecraft:chests/shipwreck_map").addLoot("everlit:leaf_2")
  event.addLootTableModifier("minecraft:chests/desert_pyramid").addLoot("everlit:leaf_3")
  event.addLootTableModifier("minecraft:chests/nether_bridge").addLoot("everlit:leaf_4")
  event.addLootTableModifier("minecraft:chests/stronghold_library").addLoot("everlit:leaf_5")
  event.addLootTableModifier("minecraft:chests/end_city_treasure").addLoot("everlit:leaf_6")
})
