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
  },
  {
    "table": "minecraft:chests/simple_dungeon",
    "item": "everlit:leaf_7"
  },
  {
    "table": "minecraft:chests/village/village_cartographer",
    "item": "everlit:leaf_8"
  },
  {
    "table": "minecraft:chests/village/village_toolsmith",
    "item": "everlit:leaf_9"
  },
  {
    "table": "minecraft:chests/igloo_chest",
    "item": "everlit:leaf_10"
  },
  {
    "table": "minecraft:chests/shipwreck_supply",
    "item": "everlit:leaf_11"
  },
  {
    "table": "minecraft:chests/buried_treasure",
    "item": "everlit:leaf_12"
  },
  {
    "table": "minecraft:chests/pillager_outpost",
    "item": "everlit:leaf_13"
  },
  {
    "table": "minecraft:chests/woodland_mansion",
    "item": "everlit:leaf_14"
  },
  {
    "table": "minecraft:chests/stronghold_corridor",
    "item": "everlit:leaf_15"
  },
  {
    "table": "minecraft:chests/ruined_portal",
    "item": "everlit:leaf_16"
  },
  {
    "table": "minecraft:chests/bastion_bridge",
    "item": "everlit:leaf_17"
  },
  {
    "table": "minecraft:chests/bastion_treasure",
    "item": "everlit:leaf_18"
  }
]
LootJS.modifiers(function (event) {
  event.addLootTableModifier("minecraft:chests/abandoned_mineshaft").addLoot("everlit:leaf_1")
  event.addLootTableModifier("minecraft:chests/shipwreck_map").addLoot("everlit:leaf_2")
  event.addLootTableModifier("minecraft:chests/desert_pyramid").addLoot("everlit:leaf_3")
  event.addLootTableModifier("minecraft:chests/nether_bridge").addLoot("everlit:leaf_4")
  event.addLootTableModifier("minecraft:chests/stronghold_library").addLoot("everlit:leaf_5")
  event.addLootTableModifier("minecraft:chests/end_city_treasure").addLoot("everlit:leaf_6")
  event.addLootTableModifier("minecraft:chests/simple_dungeon").addLoot("everlit:leaf_7")
  event.addLootTableModifier("minecraft:chests/village/village_cartographer").addLoot("everlit:leaf_8")
  event.addLootTableModifier("minecraft:chests/village/village_toolsmith").addLoot("everlit:leaf_9")
  event.addLootTableModifier("minecraft:chests/igloo_chest").addLoot("everlit:leaf_10")
  event.addLootTableModifier("minecraft:chests/shipwreck_supply").addLoot("everlit:leaf_11")
  event.addLootTableModifier("minecraft:chests/buried_treasure").addLoot("everlit:leaf_12")
  event.addLootTableModifier("minecraft:chests/pillager_outpost").addLoot("everlit:leaf_13")
  event.addLootTableModifier("minecraft:chests/woodland_mansion").addLoot("everlit:leaf_14")
  event.addLootTableModifier("minecraft:chests/stronghold_corridor").addLoot("everlit:leaf_15")
  event.addLootTableModifier("minecraft:chests/ruined_portal").addLoot("everlit:leaf_16")
  event.addLootTableModifier("minecraft:chests/bastion_bridge").addLoot("everlit:leaf_17")
  event.addLootTableModifier("minecraft:chests/bastion_treasure").addLoot("everlit:leaf_18")
})
