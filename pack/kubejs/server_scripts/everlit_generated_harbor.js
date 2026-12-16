// 由 tools/everlit_gen.py 生成，不要手改。来源：design/sheets/quests.json (harbor)
global.everlitHarborSites = [
  {
    "id": 1,
    "stage": "everlit_lit_ch1",
    "block": "minecraft:smoker",
    "fixtures": [
      "minecraft:barrel",
      "minecraft:crafting_table",
      "minecraft:hay_block"
    ],
    "effect": "minecraft:regeneration",
    "seconds": 12,
    "orders": [
      [
        "minecraft:wheat",
        12,
        "minecraft:bread",
        5
      ],
      [
        "minecraft:cod",
        4,
        "minecraft:cooked_cod",
        6
      ]
    ]
  },
  {
    "id": 2,
    "stage": "everlit_lit_ch2",
    "block": "minecraft:loom",
    "fixtures": [
      "minecraft:white_wool",
      "minecraft:chest",
      "minecraft:spruce_planks"
    ],
    "effect": "minecraft:speed",
    "seconds": 120,
    "orders": [
      [
        "minecraft:string",
        12,
        "minecraft:lead",
        2
      ],
      [
        "minecraft:leather",
        6,
        "minecraft:saddle",
        1
      ]
    ]
  },
  {
    "id": 3,
    "stage": "everlit_lit_ch3",
    "block": "minecraft:cartography_table",
    "fixtures": [
      "minecraft:bookshelf",
      "minecraft:glass",
      "minecraft:barrel"
    ],
    "effect": "minecraft:slow_falling",
    "seconds": 120,
    "orders": [
      [
        "aether:holystone",
        32,
        "minecraft:scaffolding",
        24
      ],
      [
        "twilightforest:ironwood_ingot",
        4,
        "minecraft:ender_pearl",
        4
      ]
    ]
  },
  {
    "id": 4,
    "stage": "everlit_lit_ch4",
    "block": "minecraft:stonecutter",
    "fixtures": [
      "minecraft:blast_furnace",
      "minecraft:iron_block",
      "minecraft:copper_block"
    ],
    "effect": "minecraft:night_vision",
    "seconds": 180,
    "orders": [
      [
        "undergarden:cloggrum_ingot",
        8,
        "minecraft:rail",
        48
      ],
      [
        "deeperdarker:cobbled_sculk_stone",
        32,
        "minecraft:powered_rail",
        8
      ]
    ]
  },
  {
    "id": 5,
    "stage": "everlit_lit_ch5",
    "block": "minecraft:ender_chest",
    "fixtures": [
      "minecraft:purpur_block",
      "minecraft:end_stone_bricks",
      "minecraft:obsidian"
    ],
    "effect": "minecraft:jump_boost",
    "seconds": 120,
    "orders": [
      [
        "minecraft:chorus_fruit",
        24,
        "minecraft:gunpowder",
        12
      ],
      [
        "minecraft:popped_chorus_fruit",
        16,
        "minecraft:phantom_membrane",
        2
      ]
    ]
  },
  {
    "id": 6,
    "stage": "everlit_lit_ch6",
    "block": "minecraft:smithing_table",
    "fixtures": [
      "minecraft:redstone_lamp",
      "minecraft:redstone_block",
      "minecraft:quartz_block"
    ],
    "effect": "minecraft:fire_resistance",
    "seconds": 180,
    "orders": [
      [
        "ad_astra:desh_plate",
        8,
        "minecraft:golden_carrot",
        16
      ],
      [
        "ad_astra:calorite_plate",
        4,
        "minecraft:experience_bottle",
        12
      ]
    ]
  },
  {
    "id": 7,
    "stage": "everlit_lit_final",
    "block": "minecraft:bell",
    "fixtures": [
      "minecraft:jukebox",
      "minecraft:lectern",
      "minecraft:gold_block"
    ],
    "effect": "minecraft:resistance",
    "seconds": 180,
    "orders": [
      [
        "minecraft:golden_carrot",
        16,
        "minecraft:emerald",
        8
      ],
      [
        "ad_astra:cheese",
        16,
        "minecraft:golden_apple",
        3
      ]
    ]
  }
]
