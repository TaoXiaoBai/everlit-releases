// 由 tools/everlit_gen.py 生成，不要手改。来源：design/sheets/quests.json (inspection)
global.everlitInspections = {
  "redstonepen:track": {
    "key": "redstonepen_track",
    "sample": "redstonepen:pen",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:redstone_lamp"
      }
    ]
  },
  "redstonepen:basic_lever": {
    "key": "redstonepen_basic_lever",
    "state": {
      "powered": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "redstonepen:track"
      }
    ]
  },
  "redstonepen:basic_button": {
    "key": "redstonepen_basic_button",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:note_block"
      }
    ]
  },
  "redstonepen:basic_pulse_button": {
    "key": "redstonepen_basic_pulse_button",
    "fixtures": [
      {
        "at": "side",
        "block": "redstonepen:bistable_relay"
      }
    ]
  },
  "redstonepen:relay": {
    "key": "redstonepen_relay",
    "state": {
      "powered": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:redstone_lamp"
      }
    ]
  },
  "redstonepen:inverted_relay": {
    "key": "redstonepen_inverted_relay",
    "state": {
      "powered": "false"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:redstone_lamp"
      }
    ]
  },
  "redstonepen:bistable_relay": {
    "key": "redstonepen_bistable_relay",
    "state": {
      "state": "1"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "redstonepen:basic_button"
      }
    ]
  },
  "redstonepen:bridge_relay": {
    "key": "redstonepen_bridge_relay",
    "fixtures": [
      {
        "at": "side",
        "block": "redstonepen:track"
      },
      {
        "at": "side",
        "block": "minecraft:redstone_wire"
      }
    ]
  },
  "redstonepen:pulse_relay": {
    "key": "redstonepen_pulse_relay",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:lever"
      },
      {
        "at": "side",
        "block": "minecraft:dropper"
      }
    ]
  },
  "redstonepen:control_box": {
    "key": "redstonepen_control_box",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:lever"
      },
      {
        "at": "side",
        "block": "minecraft:redstone_lamp"
      }
    ]
  },
  "minecraft:redstone_lamp": {
    "key": "minecraft_redstone_lamp",
    "sample": "redstonepen:quill",
    "state": {
      "lit": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "redstonepen:track"
      }
    ]
  },
  "minecraft:redstone_wire": {
    "key": "minecraft_redstone_wire",
    "state": {
      "power": "15"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "redstonepen:relay"
      }
    ]
  },
  "minecraft:lever": {
    "key": "minecraft_lever",
    "state": {
      "face": "wall",
      "powered": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:iron_door"
      }
    ]
  },
  "minecraft:redstone_torch": {
    "key": "minecraft_redstone_torch",
    "state": {
      "lit": "false"
    },
    "fixtures": [
      {
        "at": "down",
        "block": "minecraft:redstone_block"
      }
    ]
  },
  "minecraft:repeater": {
    "key": "minecraft_repeater",
    "state": {
      "delay": "4",
      "locked": "true"
    }
  },
  "minecraft:comparator": {
    "key": "minecraft_comparator",
    "state": {
      "mode": "subtract",
      "powered": "true"
    }
  },
  "minecraft:daylight_detector": {
    "key": "minecraft_daylight_detector",
    "state": {
      "inverted": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:redstone_lamp"
      }
    ]
  },
  "minecraft:tripwire_hook": {
    "key": "minecraft_tripwire_hook",
    "sample": "minecraft:string",
    "state": {
      "attached": "true"
    }
  },
  "minecraft:light_weighted_pressure_plate": {
    "key": "minecraft_light_weighted_pressure_plate",
    "sample": "minecraft:gold_ingot",
    "state": {
      "power": "1"
    }
  },
  "minecraft:piston": {
    "key": "minecraft_piston",
    "state": {
      "extended": "true",
      "facing": "up"
    }
  },
  "minecraft:sticky_piston": {
    "key": "minecraft_sticky_piston",
    "state": {
      "extended": "false",
      "facing": "up"
    },
    "fixtures": [
      {
        "at": "up",
        "block": "minecraft:slime_block"
      }
    ]
  },
  "minecraft:iron_trapdoor": {
    "key": "minecraft_iron_trapdoor",
    "state": {
      "open": "true",
      "powered": "true"
    }
  },
  "minecraft:hopper": {
    "key": "minecraft_hopper",
    "state": {
      "enabled": "false",
      "facing": "down"
    },
    "fixtures": [
      {
        "at": "down",
        "block": "minecraft:barrel"
      }
    ]
  },
  "minecraft:note_block": {
    "key": "minecraft_note_block",
    "state": {
      "instrument": "bell",
      "powered": "true"
    },
    "fixtures": [
      {
        "at": "down",
        "block": "minecraft:gold_block"
      }
    ]
  },
  "minecraft:rail": {
    "key": "minecraft_rail",
    "sample": "minecraft:minecart",
    "state": {
      "shape": "south_east"
    }
  },
  "minecraft:powered_rail": {
    "key": "minecraft_powered_rail",
    "state": {
      "powered": "true"
    },
    "fixtures": [
      {
        "at": "down",
        "block": "minecraft:redstone_block"
      }
    ]
  },
  "minecraft:detector_rail": {
    "key": "minecraft_detector_rail",
    "state": {
      "powered": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:redstone_lamp"
      }
    ]
  },
  "minecraft:activator_rail": {
    "key": "minecraft_activator_rail",
    "sample": "minecraft:hopper_minecart",
    "state": {
      "powered": "true"
    }
  },
  "minecraft:dropper": {
    "key": "minecraft_dropper",
    "state": {
      "triggered": "true",
      "facing": "up"
    },
    "fixtures": [
      {
        "at": "up",
        "block": "minecraft:chest"
      }
    ]
  },
  "minecraft:dispenser": {
    "key": "minecraft_dispenser",
    "sample": "minecraft:minecart",
    "state": {
      "facing": "east"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:rail"
      }
    ]
  },
  "minecraft:trapped_chest": {
    "key": "minecraft_trapped_chest",
    "sample": "minecraft:tripwire_hook",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:redstone_lamp"
      }
    ]
  },
  "minecraft:barrel": {
    "key": "minecraft_barrel",
    "sample": "minecraft:chest_minecart",
    "fixtures": [
      {
        "at": "up",
        "block": "minecraft:hopper"
      },
      {
        "at": "side",
        "block": "minecraft:comparator"
      }
    ]
  },
  "create:cart_assembler": {
    "key": "create_cart_assembler",
    "sample": "minecraft:minecart",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:rail"
      }
    ]
  },
  "create:controller_rail": {
    "key": "create_controller_rail",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:powered_rail"
      }
    ]
  },
  "create:contraption_controls": {
    "key": "create_contraption_controls",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "near",
        "block": "create:linear_chassis"
      }
    ]
  },
  "create:portable_storage_interface": {
    "key": "create_portable_storage_interface",
    "sample": "create:super_glue",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:barrel"
      }
    ]
  },
  "minecraft:water_cauldron": {
    "key": "minecraft_water_cauldron",
    "state": {
      "level": "3"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:comparator"
      }
    ]
  },
  "minecraft:lava_cauldron": {
    "key": "minecraft_lava_cauldron",
    "sample": "minecraft:bucket",
    "fixtures": [
      {
        "at": "over",
        "block": "minecraft:pointed_dripstone"
      }
    ]
  },
  "minecraft:powder_snow_cauldron": {
    "key": "minecraft_powder_snow_cauldron",
    "sample": "minecraft:leather_boots",
    "state": {
      "level": "3"
    }
  },
  "minecraft:campfire": {
    "key": "minecraft_campfire",
    "state": {
      "signal_fire": "true",
      "lit": "true"
    },
    "fixtures": [
      {
        "at": "down",
        "block": "minecraft:hay_block"
      }
    ]
  },
  "minecraft:soul_campfire": {
    "key": "minecraft_soul_campfire",
    "sample": "minecraft:bucket",
    "state": {
      "lit": "false",
      "waterlogged": "true"
    }
  },
  "minecraft:sponge": {
    "key": "minecraft_sponge",
    "sample": "minecraft:water_bucket",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:wet_sponge"
      }
    ]
  },
  "minecraft:magma_block": {
    "key": "minecraft_magma_block",
    "sample": "minecraft:oak_boat",
    "fixtures": [
      {
        "at": "up",
        "block": "minecraft:bubble_column"
      }
    ]
  },
  "minecraft:soul_sand": {
    "key": "minecraft_soul_sand",
    "sample": "minecraft:kelp",
    "fixtures": [
      {
        "at": "up",
        "block": "minecraft:bubble_column"
      }
    ]
  },
  "minecraft:conduit": {
    "key": "minecraft_conduit",
    "sample": "minecraft:nautilus_shell",
    "state": {
      "waterlogged": "true"
    },
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:prismarine"
      }
    ]
  },
  "minecraft:furnace": {
    "key": "minecraft_furnace",
    "state": {
      "lit": "true"
    },
    "fixtures": [
      {
        "at": "up",
        "block": "minecraft:hopper"
      },
      {
        "at": "down",
        "block": "minecraft:hopper"
      }
    ]
  },
  "minecraft:blast_furnace": {
    "key": "minecraft_blast_furnace",
    "sample": "minecraft:iron_ingot",
    "state": {
      "lit": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:hopper"
      }
    ]
  },
  "minecraft:lightning_rod": {
    "key": "minecraft_lightning_rod",
    "state": {
      "facing": "up"
    },
    "fixtures": [
      {
        "at": "down",
        "block": "minecraft:copper_block"
      }
    ]
  },
  "minecraft:wheat": {
    "key": "minecraft_wheat",
    "sample": "minecraft:wheat_seeds",
    "state": {
      "age": "7"
    },
    "fixtures": [
      {
        "at": "down",
        "block": "minecraft:farmland"
      }
    ]
  },
  "minecraft:farmland": {
    "key": "minecraft_farmland",
    "sample": "minecraft:wooden_hoe",
    "state": {
      "moisture": "7"
    }
  },
  "minecraft:cocoa": {
    "key": "minecraft_cocoa",
    "state": {
      "age": "2"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:jungle_log"
      }
    ]
  },
  "minecraft:attached_pumpkin_stem": {
    "key": "minecraft_attached_pumpkin_stem",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:pumpkin"
      },
      {
        "at": "down",
        "block": "minecraft:farmland"
      }
    ]
  },
  "minecraft:sweet_berry_bush": {
    "key": "minecraft_sweet_berry_bush",
    "sample": "minecraft:sweet_berries",
    "state": {
      "age": "3"
    }
  },
  "minecraft:cave_vines": {
    "key": "minecraft_cave_vines",
    "sample": "minecraft:bone_meal",
    "state": {
      "berries": "true"
    }
  },
  "minecraft:nether_wart": {
    "key": "minecraft_nether_wart",
    "sample": "minecraft:glass_bottle",
    "state": {
      "age": "3"
    },
    "fixtures": [
      {
        "at": "down",
        "block": "minecraft:soul_sand"
      }
    ]
  },
  "minecraft:chorus_flower": {
    "key": "minecraft_chorus_flower",
    "sample": "minecraft:end_stone",
    "state": {
      "age": "5"
    }
  },
  "minecraft:composter": {
    "key": "minecraft_composter",
    "sample": "minecraft:bone_meal",
    "state": {
      "level": "8"
    }
  },
  "minecraft:beehive": {
    "key": "minecraft_beehive",
    "sample": "minecraft:shears",
    "state": {
      "honey_level": "5"
    },
    "fixtures": [
      {
        "at": "under",
        "block": "minecraft:campfire"
      }
    ]
  },
  "minecraft:bee_nest": {
    "key": "minecraft_bee_nest",
    "sample": "minecraft:honeycomb",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:oak_log"
      }
    ]
  },
  "minecraft:bamboo": {
    "key": "minecraft_bamboo",
    "sample": "minecraft:scaffolding",
    "state": {
      "leaves": "large"
    }
  },
  "farmersdelight:stove": {
    "key": "farmersdelight_stove",
    "state": {
      "lit": "true"
    },
    "fixtures": [
      {
        "at": "up",
        "block": "farmersdelight:skillet"
      }
    ]
  },
  "farmersdelight:cooking_pot": {
    "key": "farmersdelight_cooking_pot",
    "sample": "minecraft:bowl",
    "fixtures": [
      {
        "at": "down",
        "block": "farmersdelight:stove"
      }
    ]
  },
  "farmersdelight:cutting_board": {
    "key": "farmersdelight_cutting_board",
    "sample": "farmersdelight:iron_knife",
    "fixtures": [
      {
        "at": "side",
        "block": "farmersdelight:oak_cabinet"
      }
    ]
  },
  "minecraft:smoker": {
    "key": "minecraft_smoker",
    "sample": "minecraft:cooked_cod",
    "state": {
      "lit": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:barrel"
      }
    ]
  },
  "minecraft:cake": {
    "key": "minecraft_cake",
    "state": {
      "bites": "1"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:comparator"
      }
    ]
  },
  "bakery:brick_stove": {
    "key": "bakery_brick_stove",
    "sample": "minecraft:wheat",
    "fixtures": [
      {
        "at": "near",
        "block": "bakery:baker_station"
      }
    ]
  },
  "bakery:small_cooking_pot": {
    "key": "bakery_small_cooking_pot",
    "sample": "minecraft:sugar",
    "fixtures": [
      {
        "at": "near",
        "block": "bakery:brick_stove"
      }
    ]
  },
  "herbalbrews:tea_kettle": {
    "key": "herbalbrews_tea_kettle",
    "sample": "minecraft:glass_bottle",
    "fixtures": [
      {
        "at": "near",
        "block": "cookingforblockheads:sink"
      }
    ]
  },
  "cookingforblockheads:cooking_table": {
    "key": "cookingforblockheads_cooking_table",
    "fixtures": [
      {
        "at": "side",
        "block": "cookingforblockheads:fridge"
      },
      {
        "at": "side",
        "block": "cookingforblockheads:cabinet"
      }
    ]
  },
  "cookingforblockheads:oven": {
    "key": "cookingforblockheads_oven",
    "sample": "minecraft:coal",
    "fixtures": [
      {
        "at": "side",
        "block": "cookingforblockheads:cooking_table"
      }
    ]
  },
  "cookingforblockheads:sink": {
    "key": "cookingforblockheads_sink",
    "sample": "minecraft:bucket",
    "fixtures": [
      {
        "at": "side",
        "block": "cookingforblockheads:cabinet"
      }
    ]
  },
  "vinery:grapevine_pot": {
    "key": "vinery_grapevine_pot",
    "sample": "minecraft:glass_bottle",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:barrel"
      }
    ]
  },
  "exposure:lightroom": {
    "key": "exposure_lightroom",
    "sample": "exposure:camera",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:bookshelf"
      }
    ]
  },
  "minecraft:lectern": {
    "key": "minecraft_lectern",
    "state": {
      "has_book": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:comparator"
      }
    ]
  },
  "minecraft:chiseled_bookshelf": {
    "key": "minecraft_chiseled_bookshelf",
    "state": {
      "slot_5_occupied": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:comparator"
      }
    ]
  },
  "minecraft:jukebox": {
    "key": "minecraft_jukebox",
    "state": {
      "has_record": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:comparator"
      }
    ]
  },
  "minecraft:enchanting_table": {
    "key": "minecraft_enchanting_table",
    "sample": "minecraft:lapis_lazuli",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:bookshelf"
      }
    ]
  },
  "minecraft:grindstone": {
    "key": "minecraft_grindstone",
    "sample": "minecraft:book",
    "state": {
      "face": "wall"
    },
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:anvil"
      }
    ]
  },
  "minecraft:brewing_stand": {
    "key": "minecraft_brewing_stand",
    "sample": "minecraft:blaze_powder",
    "state": {
      "has_bottle_0": "true"
    },
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:water_cauldron"
      }
    ]
  },
  "minecraft:cartography_table": {
    "key": "minecraft_cartography_table",
    "sample": "minecraft:map",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:loom"
      }
    ]
  },
  "minecraft:lodestone": {
    "key": "minecraft_lodestone",
    "sample": "minecraft:compass",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:lantern"
      }
    ]
  },
  "minecraft:smithing_table": {
    "key": "minecraft_smithing_table",
    "sample": "minecraft:diamond_chestplate",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:anvil"
      }
    ]
  },
  "minecraft:stonecutter": {
    "key": "minecraft_stonecutter",
    "sample": "minecraft:stone_bricks",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:crafting_table"
      }
    ]
  },
  "create:schematic_table": {
    "key": "create_schematic_table",
    "sample": "create:empty_schematic",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:chest"
      }
    ]
  },
  "create:water_wheel": {
    "key": "create_water_wheel",
    "sample": "create:shaft",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:water"
      }
    ]
  },
  "create:windmill_bearing": {
    "key": "create_windmill_bearing",
    "sample": "create:super_glue",
    "fixtures": [
      {
        "at": "near",
        "block": "create:white_sail"
      }
    ]
  },
  "create:hand_crank": {
    "key": "create_hand_crank",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "side",
        "block": "create:shaft"
      }
    ]
  },
  "create:shaft": {
    "key": "create_shaft",
    "sample": "create:andesite_alloy",
    "fixtures": [
      {
        "at": "side",
        "block": "create:gearbox"
      }
    ]
  },
  "create:large_cogwheel": {
    "key": "create_large_cogwheel",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "near",
        "block": "create:cogwheel"
      }
    ]
  },
  "create:encased_chain_drive": {
    "key": "create_encased_chain_drive",
    "sample": "create:shaft",
    "fixtures": [
      {
        "at": "side",
        "block": "create:encased_chain_drive"
      }
    ]
  },
  "create:gearshift": {
    "key": "create_gearshift",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:lever"
      }
    ]
  },
  "create:clutch": {
    "key": "create_clutch",
    "state": {
      "powered": "true"
    },
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:lever"
      }
    ]
  },
  "create:rotation_speed_controller": {
    "key": "create_rotation_speed_controller",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "up",
        "block": "create:large_cogwheel"
      }
    ]
  },
  "create:speedometer": {
    "key": "create_speedometer",
    "sample": "create:goggles",
    "fixtures": [
      {
        "at": "side",
        "block": "create:shaft"
      }
    ]
  },
  "create:stressometer": {
    "key": "create_stressometer",
    "sample": "create:goggles",
    "fixtures": [
      {
        "at": "near",
        "block": "create:clutch"
      }
    ]
  },
  "create:sequenced_gearshift": {
    "key": "create_sequenced_gearshift",
    "sample": "create:shaft",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:lever"
      }
    ]
  },
  "create:mechanical_press": {
    "key": "create_mechanical_press",
    "sample": "minecraft:iron_ingot",
    "fixtures": [
      {
        "at": "under",
        "block": "create:depot"
      }
    ]
  },
  "create:mechanical_mixer": {
    "key": "create_mechanical_mixer",
    "sample": "create:whisk",
    "fixtures": [
      {
        "at": "under",
        "block": "create:basin"
      }
    ]
  },
  "create:basin": {
    "key": "create_basin",
    "sample": "minecraft:coal",
    "fixtures": [
      {
        "at": "down",
        "block": "create:blaze_burner"
      }
    ]
  },
  "create:millstone": {
    "key": "create_millstone",
    "sample": "minecraft:wheat",
    "fixtures": [
      {
        "at": "up",
        "block": "create:chute"
      }
    ]
  },
  "create:crushing_wheel": {
    "key": "create_crushing_wheel",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "near",
        "block": "create:crushing_wheel"
      }
    ]
  },
  "create:mechanical_saw": {
    "key": "create_mechanical_saw",
    "sample": "minecraft:oak_log",
    "fixtures": [
      {
        "at": "side",
        "block": "create:depot"
      }
    ]
  },
  "create:deployer": {
    "key": "create_deployer",
    "sample": "create:brass_hand",
    "fixtures": [
      {
        "at": "under",
        "block": "create:depot"
      }
    ]
  },
  "create:spout": {
    "key": "create_spout",
    "fixtures": [
      {
        "at": "under",
        "block": "create:depot"
      },
      {
        "at": "side",
        "block": "create:fluid_pipe"
      }
    ]
  },
  "create:item_drain": {
    "key": "create_item_drain",
    "sample": "minecraft:water_bucket",
    "fixtures": [
      {
        "at": "side",
        "block": "create:fluid_pipe"
      }
    ]
  },
  "create:mechanical_pump": {
    "key": "create_mechanical_pump",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "side",
        "block": "create:fluid_pipe"
      }
    ]
  },
  "create:smart_fluid_pipe": {
    "key": "create_smart_fluid_pipe",
    "sample": "minecraft:water_bucket",
    "fixtures": [
      {
        "at": "side",
        "block": "create:fluid_tank"
      }
    ]
  },
  "create:hose_pulley": {
    "key": "create_hose_pulley",
    "sample": "create:fluid_pipe",
    "fixtures": [
      {
        "at": "near",
        "block": "create:mechanical_pump"
      }
    ]
  },
  "create:item_vault": {
    "key": "create_item_vault",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "side",
        "block": "create:brass_funnel"
      }
    ]
  },
  "create:smart_chute": {
    "key": "create_smart_chute",
    "sample": "create:filter",
    "fixtures": [
      {
        "at": "up",
        "block": "minecraft:barrel"
      }
    ]
  },
  "create:weighted_ejector": {
    "key": "create_weighted_ejector",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "near",
        "block": "create:depot"
      }
    ]
  },
  "create:mechanical_arm": {
    "key": "create_mechanical_arm",
    "fixtures": [
      {
        "at": "near",
        "block": "create:depot"
      },
      {
        "at": "near",
        "block": "create:basin"
      }
    ]
  },
  "create:stockpile_switch": {
    "key": "create_stockpile_switch",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:barrel"
      }
    ]
  },
  "create:content_observer": {
    "key": "create_content_observer",
    "sample": "create:filter",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:chest"
      }
    ]
  },
  "create:packager": {
    "key": "create_packager",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:barrel"
      },
      {
        "at": "near",
        "block": "create:stock_link"
      }
    ]
  },
  "create:repackager": {
    "key": "create_repackager",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:chest"
      }
    ]
  },
  "create:chain_conveyor": {
    "key": "create_chain_conveyor",
    "sample": "minecraft:chain",
    "fixtures": [
      {
        "at": "near",
        "block": "create:package_frogport"
      }
    ]
  },
  "create:stock_ticker": {
    "key": "create_stock_ticker",
    "sample": "create:clipboard",
    "fixtures": [
      {
        "at": "near",
        "block": "create:stock_link"
      }
    ]
  },
  "create:track_station": {
    "key": "create_track_station",
    "sample": "create:schedule",
    "fixtures": [
      {
        "at": "near",
        "block": "create:track"
      }
    ]
  },
  "create:display_link": {
    "key": "create_display_link",
    "sample": "create:wrench",
    "fixtures": [
      {
        "at": "near",
        "block": "create:display_board"
      }
    ]
  },
  "immersiveengineering:cokebrick": {
    "key": "immersiveengineering_cokebrick",
    "sample": "immersiveengineering:hammer",
    "fixtures": [
      {
        "at": "side",
        "block": "immersiveengineering:cokebrick"
      }
    ]
  },
  "immersiveengineering:blastbrick_reinforced": {
    "key": "immersiveengineering_blastbrick_reinforced",
    "sample": "immersiveengineering:hammer",
    "fixtures": [
      {
        "at": "near",
        "block": "immersiveengineering:blastfurnace_preheater"
      }
    ]
  },
  "immersiveengineering:capacitor_lv": {
    "key": "immersiveengineering_capacitor_lv",
    "sample": "immersiveengineering:hammer",
    "fixtures": [
      {
        "at": "side",
        "block": "immersiveengineering:connector_lv"
      }
    ]
  },
  "immersiveengineering:connector_lv_relay": {
    "key": "immersiveengineering_connector_lv_relay",
    "sample": "immersiveengineering:wirecoil_copper",
    "fixtures": [
      {
        "at": "near",
        "block": "immersiveengineering:alu_post"
      }
    ]
  },
  "immersiveengineering:breaker_switch": {
    "key": "immersiveengineering_breaker_switch",
    "sample": "immersiveengineering:hammer",
    "fixtures": [
      {
        "at": "side",
        "block": "immersiveengineering:connector_lv_relay"
      }
    ]
  },
  "immersiveengineering:electric_lantern": {
    "key": "immersiveengineering_electric_lantern",
    "sample": "immersiveengineering:wirecoil_copper",
    "fixtures": [
      {
        "at": "near",
        "block": "immersiveengineering:connector_lv_relay"
      }
    ]
  },
  "immersiveengineering:conveyor_basic": {
    "key": "immersiveengineering_conveyor_basic",
    "sample": "immersiveengineering:hammer",
    "fixtures": [
      {
        "at": "side",
        "block": "immersiveengineering:crate"
      }
    ]
  },
  "immersiveengineering:conveyor_splitter": {
    "key": "immersiveengineering_conveyor_splitter",
    "fixtures": [
      {
        "at": "side",
        "block": "immersiveengineering:conveyor_basic"
      },
      {
        "at": "side",
        "block": "immersiveengineering:crate"
      }
    ]
  },
  "immersiveengineering:conveyor_vertical": {
    "key": "immersiveengineering_conveyor_vertical",
    "sample": "immersiveengineering:hammer",
    "fixtures": [
      {
        "at": "near",
        "block": "immersiveengineering:conveyor_basic"
      }
    ]
  },
  "immersiveengineering:conveyor_extract": {
    "key": "immersiveengineering_conveyor_extract",
    "sample": "immersiveengineering:hammer",
    "fixtures": [
      {
        "at": "side",
        "block": "immersiveengineering:crate"
      }
    ]
  },
  "immersiveengineering:fluid_pump": {
    "key": "immersiveengineering_fluid_pump",
    "sample": "minecraft:bucket",
    "fixtures": [
      {
        "at": "side",
        "block": "immersiveengineering:fluid_pipe"
      }
    ]
  },
  "immersiveengineering:metal_barrel": {
    "key": "immersiveengineering_metal_barrel",
    "sample": "immersiveengineering:hammer",
    "fixtures": [
      {
        "at": "side",
        "block": "immersiveengineering:fluid_pipe"
      }
    ]
  },
  "thermal:machine_pulverizer": {
    "key": "thermal_machine_pulverizer",
    "sample": "minecraft:gravel",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:chest"
      }
    ]
  },
  "thermal:machine_sawmill": {
    "key": "thermal_machine_sawmill",
    "sample": "minecraft:oak_log",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:barrel"
      }
    ]
  },
  "thermal:machine_smelter": {
    "key": "thermal_machine_smelter",
    "sample": "minecraft:sand",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:hopper"
      }
    ]
  },
  "thermal:machine_press": {
    "key": "thermal_machine_press",
    "sample": "minecraft:iron_ingot",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:chest"
      }
    ]
  },
  "thermal:machine_crucible": {
    "key": "thermal_machine_crucible",
    "sample": "minecraft:cobblestone",
    "fixtures": [
      {
        "at": "side",
        "block": "thermal:fluid_duct"
      }
    ]
  },
  "thermal:machine_chiller": {
    "key": "thermal_machine_chiller",
    "sample": "minecraft:water_bucket",
    "fixtures": [
      {
        "at": "side",
        "block": "thermal:fluid_duct"
      }
    ]
  },
  "mekanism:metallurgic_infuser": {
    "key": "mekanism_metallurgic_infuser",
    "sample": "minecraft:redstone",
    "fixtures": [
      {
        "at": "side",
        "block": "mekanism:basic_universal_cable"
      }
    ]
  },
  "mekanism:enrichment_chamber": {
    "key": "mekanism_enrichment_chamber",
    "sample": "minecraft:redstone",
    "fixtures": [
      {
        "at": "side",
        "block": "mekanism:basic_bin"
      }
    ]
  },
  "mekanism:electrolytic_separator": {
    "key": "mekanism_electrolytic_separator",
    "fixtures": [
      {
        "at": "side",
        "block": "mekanism:basic_mechanical_pipe"
      },
      {
        "at": "near",
        "block": "mekanism:basic_chemical_tank"
      }
    ]
  },
  "mekanism:chemical_infuser": {
    "key": "mekanism_chemical_infuser",
    "sample": "mekanism:configurator",
    "fixtures": [
      {
        "at": "side",
        "block": "mekanism:basic_pressurized_tube"
      }
    ]
  },
  "mekanism:rotary_condensentrator": {
    "key": "mekanism_rotary_condensentrator",
    "fixtures": [
      {
        "at": "side",
        "block": "mekanism:basic_mechanical_pipe"
      },
      {
        "at": "side",
        "block": "mekanism:basic_pressurized_tube"
      }
    ]
  },
  "mekanism:pressurized_reaction_chamber": {
    "key": "mekanism_pressurized_reaction_chamber",
    "fixtures": [
      {
        "at": "side",
        "block": "mekanism:basic_pressurized_tube"
      },
      {
        "at": "near",
        "block": "mekanism:basic_fluid_tank"
      }
    ]
  },
  "ae2:charger": {
    "key": "ae2_charger",
    "sample": "ae2:certus_quartz_crystal",
    "fixtures": [
      {
        "at": "near",
        "block": "ae2:crank"
      }
    ]
  },
  "ae2:inscriber": {
    "key": "ae2_inscriber",
    "sample": "ae2:logic_processor_press",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:chest"
      }
    ]
  },
  "ae2:energy_acceptor": {
    "key": "ae2_energy_acceptor",
    "sample": "ae2:fluix_crystal",
    "fixtures": [
      {
        "at": "side",
        "block": "ae2:energy_cell"
      }
    ]
  },
  "ae2:controller": {
    "key": "ae2_controller",
    "sample": "ae2:network_tool",
    "fixtures": [
      {
        "at": "side",
        "block": "ae2:energy_cell"
      }
    ]
  },
  "ae2:drive": {
    "key": "ae2_drive",
    "sample": "ae2:item_storage_cell_1k",
    "fixtures": [
      {
        "at": "near",
        "block": "ae2:cell_workbench"
      }
    ]
  },
  "ae2:io_port": {
    "key": "ae2_io_port",
    "sample": "ae2:item_storage_cell_4k",
    "fixtures": [
      {
        "at": "near",
        "block": "ae2:drive"
      }
    ]
  },
  "ae2:interface": {
    "key": "ae2_interface",
    "sample": "ae2:crafting_card",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:barrel"
      }
    ]
  },
  "ae2:pattern_provider": {
    "key": "ae2_pattern_provider",
    "sample": "ae2:blank_pattern",
    "fixtures": [
      {
        "at": "side",
        "block": "ae2:molecular_assembler"
      }
    ]
  },
  "ae2:crafting_accelerator": {
    "key": "ae2_crafting_accelerator",
    "sample": "ae2:calculation_processor",
    "fixtures": [
      {
        "at": "side",
        "block": "ae2:1k_crafting_storage"
      }
    ]
  },
  "ae2:wireless_access_point": {
    "key": "ae2_wireless_access_point",
    "sample": "ae2:wireless_booster",
    "fixtures": [
      {
        "at": "near",
        "block": "ae2:energy_cell"
      }
    ]
  },
  "ae2:growth_accelerator": {
    "key": "ae2_growth_accelerator",
    "sample": "ae2:certus_quartz_crystal",
    "fixtures": [
      {
        "at": "side",
        "block": "ae2:flawed_budding_quartz"
      }
    ]
  },
  "ae2:vibration_chamber": {
    "key": "ae2_vibration_chamber",
    "sample": "minecraft:charcoal",
    "fixtures": [
      {
        "at": "near",
        "block": "ae2:energy_cell"
      }
    ]
  },
  "pneumaticcraft:air_compressor": {
    "key": "pneumaticcraft_air_compressor",
    "sample": "pneumaticcraft:pressure_gauge",
    "fixtures": [
      {
        "at": "side",
        "block": "pneumaticcraft:pressure_tube"
      }
    ]
  },
  "pneumaticcraft:pressure_tube": {
    "key": "pneumaticcraft_pressure_tube",
    "sample": "pneumaticcraft:safety_tube_module",
    "fixtures": [
      {
        "at": "side",
        "block": "pneumaticcraft:charging_station"
      }
    ]
  },
  "pneumaticcraft:charging_station": {
    "key": "pneumaticcraft_charging_station",
    "sample": "pneumaticcraft:air_canister",
    "fixtures": [
      {
        "at": "near",
        "block": "pneumaticcraft:pressure_tube"
      }
    ]
  },
  "pneumaticcraft:pressure_chamber_valve": {
    "key": "pneumaticcraft_pressure_chamber_valve",
    "fixtures": [
      {
        "at": "side",
        "block": "pneumaticcraft:pressure_chamber_wall"
      },
      {
        "at": "near",
        "block": "pneumaticcraft:pressure_tube"
      }
    ]
  },
  "pneumaticcraft:pressure_chamber_interface": {
    "key": "pneumaticcraft_pressure_chamber_interface",
    "fixtures": [
      {
        "at": "side",
        "block": "pneumaticcraft:pressure_chamber_wall"
      },
      {
        "at": "near",
        "block": "minecraft:chest"
      }
    ]
  },
  "pneumaticcraft:heat_pipe": {
    "key": "pneumaticcraft_heat_pipe",
    "sample": "pneumaticcraft:compressed_iron_gear",
    "fixtures": [
      {
        "at": "side",
        "block": "pneumaticcraft:heat_sink"
      }
    ]
  },
  "pneumaticcraft:refinery": {
    "key": "pneumaticcraft_refinery",
    "sample": "minecraft:bucket",
    "fixtures": [
      {
        "at": "up",
        "block": "pneumaticcraft:refinery_output"
      }
    ]
  },
  "pneumaticcraft:etching_tank": {
    "key": "pneumaticcraft_etching_tank",
    "sample": "pneumaticcraft:empty_pcb",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:chest"
      }
    ]
  },
  "pneumaticcraft:assembly_controller": {
    "key": "pneumaticcraft_assembly_controller",
    "sample": "pneumaticcraft:assembly_program_drill",
    "fixtures": [
      {
        "at": "near",
        "block": "pneumaticcraft:assembly_platform"
      }
    ]
  },
  "pneumaticcraft:assembly_drill": {
    "key": "pneumaticcraft_assembly_drill",
    "fixtures": [
      {
        "at": "near",
        "block": "pneumaticcraft:assembly_platform"
      },
      {
        "at": "near",
        "block": "pneumaticcraft:assembly_io_unit_import"
      }
    ]
  },
  "pneumaticcraft:programmer": {
    "key": "pneumaticcraft_programmer",
    "sample": "pneumaticcraft:drone",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:chest"
      }
    ]
  },
  "pneumaticcraft:programmable_controller": {
    "key": "pneumaticcraft_programmable_controller",
    "sample": "pneumaticcraft:gps_tool",
    "fixtures": [
      {
        "at": "near",
        "block": "pneumaticcraft:pressure_tube"
      }
    ]
  },
  "ars_nouveau:imbuement_chamber": {
    "key": "ars_nouveau_imbuement_chamber",
    "sample": "minecraft:amethyst_shard",
    "fixtures": [
      {
        "at": "near",
        "block": "ars_nouveau:source_jar"
      }
    ]
  },
  "ars_nouveau:enchanting_apparatus": {
    "key": "ars_nouveau_enchanting_apparatus",
    "fixtures": [
      {
        "at": "down",
        "block": "ars_nouveau:arcane_core"
      },
      {
        "at": "near",
        "block": "ars_nouveau:arcane_pedestal"
      }
    ]
  },
  "ars_nouveau:arcane_pedestal": {
    "key": "ars_nouveau_arcane_pedestal",
    "sample": "ars_nouveau:source_gem",
    "fixtures": [
      {
        "at": "side",
        "block": "ars_nouveau:imbuement_chamber"
      }
    ]
  },
  "ars_nouveau:scribes_table": {
    "key": "ars_nouveau_scribes_table",
    "sample": "ars_nouveau:blank_parchment",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:bookshelf"
      }
    ]
  },
  "ars_nouveau:agronomic_sourcelink": {
    "key": "ars_nouveau_agronomic_sourcelink",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:wheat"
      },
      {
        "at": "near",
        "block": "ars_nouveau:source_jar"
      }
    ]
  },
  "ars_nouveau:volcanic_sourcelink": {
    "key": "ars_nouveau_volcanic_sourcelink",
    "sample": "minecraft:charcoal",
    "fixtures": [
      {
        "at": "near",
        "block": "ars_nouveau:source_jar"
      }
    ]
  },
  "ars_nouveau:mycelial_sourcelink": {
    "key": "ars_nouveau_mycelial_sourcelink",
    "sample": "minecraft:baked_potato",
    "fixtures": [
      {
        "at": "near",
        "block": "ars_nouveau:source_jar"
      }
    ]
  },
  "ars_nouveau:vitalic_sourcelink": {
    "key": "ars_nouveau_vitalic_sourcelink",
    "sample": "minecraft:wheat",
    "fixtures": [
      {
        "at": "near",
        "block": "ars_nouveau:source_jar"
      },
      {
        "at": "near",
        "block": "minecraft:oak_fence"
      }
    ]
  },
  "ars_nouveau:relay": {
    "key": "ars_nouveau_relay",
    "sample": "ars_nouveau:dominion_wand",
    "fixtures": [
      {
        "at": "near",
        "block": "ars_nouveau:source_jar"
      }
    ]
  },
  "ars_nouveau:ritual_brazier": {
    "key": "ars_nouveau_ritual_brazier",
    "sample": "ars_nouveau:ritual_cloudshaping",
    "fixtures": [
      {
        "at": "near",
        "block": "ars_nouveau:source_jar"
      }
    ]
  },
  "ars_nouveau:potion_jar": {
    "key": "ars_nouveau_potion_jar",
    "sample": "minecraft:glass_bottle",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:brewing_stand"
      }
    ]
  },
  "ars_nouveau:storage_lectern": {
    "key": "ars_nouveau_storage_lectern",
    "sample": "ars_nouveau:dominion_wand",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:chest"
      }
    ]
  },
  "botania:apothecary_default": {
    "key": "botania_apothecary_default",
    "sample": "minecraft:wheat_seeds",
    "fixtures": [
      {
        "at": "near",
        "block": "minecraft:water_cauldron"
      }
    ]
  },
  "botania:pure_daisy": {
    "key": "botania_pure_daisy",
    "sample": "minecraft:oak_log",
    "fixtures": [
      {
        "at": "side",
        "block": "botania:livingwood_log"
      }
    ]
  },
  "botania:mana_spreader": {
    "key": "botania_mana_spreader",
    "sample": "botania:twig_wand",
    "fixtures": [
      {
        "at": "near",
        "block": "botania:mana_pool"
      }
    ]
  },
  "botania:mana_pool": {
    "key": "botania_mana_pool",
    "sample": "botania:mana_pearl",
    "fixtures": [
      {
        "at": "down",
        "block": "botania:alchemy_catalyst"
      }
    ]
  },
  "botania:runic_altar": {
    "key": "botania_runic_altar",
    "sample": "botania:livingrock",
    "fixtures": [
      {
        "at": "near",
        "block": "botania:mana_spreader"
      }
    ]
  },
  "botania:mana_distributor": {
    "key": "botania_mana_distributor",
    "sample": "botania:twig_wand",
    "fixtures": [
      {
        "at": "side",
        "block": "botania:mana_pool"
      }
    ]
  },
  "botania:mana_detector": {
    "key": "botania_mana_detector",
    "fixtures": [
      {
        "at": "side",
        "block": "minecraft:redstone_lamp"
      },
      {
        "at": "near",
        "block": "botania:mana_spreader"
      }
    ]
  },
  "botania:open_crate": {
    "key": "botania_open_crate",
    "sample": "minecraft:wheat_seeds",
    "fixtures": [
      {
        "at": "under",
        "block": "minecraft:oak_pressure_plate"
      },
      {
        "at": "up",
        "block": "minecraft:hopper"
      }
    ]
  },
  "botania:terra_plate": {
    "key": "botania_terra_plate",
    "sample": "botania:spark",
    "fixtures": [
      {
        "at": "down",
        "block": "botania:livingrock"
      },
      {
        "at": "near",
        "block": "minecraft:lapis_block"
      }
    ]
  },
  "botania:brewery": {
    "key": "botania_brewery",
    "sample": "minecraft:glass_bottle",
    "fixtures": [
      {
        "at": "near",
        "block": "botania:mana_spreader"
      }
    ]
  },
  "botania:natura_pylon": {
    "key": "botania_natura_pylon",
    "sample": "botania:twig_wand",
    "fixtures": [
      {
        "at": "down",
        "block": "botania:mana_pool"
      }
    ]
  },
  "botania:alfheim_portal": {
    "key": "botania_alfheim_portal",
    "sample": "botania:twig_wand",
    "fixtures": [
      {
        "at": "side",
        "block": "botania:livingwood"
      }
    ]
  }
}
