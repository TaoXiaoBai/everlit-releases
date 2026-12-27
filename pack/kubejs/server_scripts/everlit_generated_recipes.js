// 由 tools/everlit_gen.py 生成，不要手改。来源：design/sheets/recipes.json

ServerEvents.recipes(function (event) {
  var expert = global.everlitExpert.recipes(event)
  // beacon_brazier：docs/ch1.md 第 5 节
  event.shaped(Item.of("everlit:beacon_brazier", 1), ["SIS", "ICI", "SIS"], {"S": "minecraft:stone_bricks", "I": "minecraft:iron_ingot", "C": "minecraft:campfire"}).id("everlit:beacon_brazier")
  // beacon_casing_t1：docs/ch1.md 第 5 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:beacon_casing_t1", 8), ["SSS", "SKS", "SSS"], {"S": "minecraft:stone_bricks", "K": "#everlit:kindling_t1"}).id("everlit:beacon_casing_t1")
  // beacon_lens_t1：docs/ch1.md 第 5 节；2.0：火种改为任意行会的同阶火种
  event.shapeless(Item.of("everlit:beacon_lens_t1", 2), ["minecraft:glass", "minecraft:glass", "minecraft:glass", "minecraft:glass", "#everlit:kindling_t1"]).id("everlit:beacon_lens_t1")
  // beacon_core：docs/ch1.md 第 5 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:beacon_core", 1), ["SKS", "KBK", "SKS"], {"S": "minecraft:stone_bricks", "K": "#everlit:kindling_t1", "B": "minecraft:iron_block"}).id("everlit:beacon_core")
  // wick_l1：docs/ch1.md 第 5 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:wick_l1", 1), ["TKT", "KCK", "TKT"], {"T": "minecraft:string", "K": "#everlit:kindling_t1", "C": "minecraft:charcoal"}).id("everlit:wick_l1")
  // tech_core_ch1：docs/DESIGN.md 第 3 节（2.0 六选三）：碎片加任意三个一阶火种
  event.shapeless(Item.of("everlit:tech_core_ch1", 1), ["everlit:beacon_shard_ch1", "#everlit:kindling_t1", "#everlit:kindling_t1", "#everlit:kindling_t1"]).keepIngredient("everlit:beacon_shard_ch1").id("everlit:tech_core_ch1")
  // leather_from_flesh_t1：D-62，远征会第 4 步。烟熏炉把腐肉熏成皮革
  event.custom({"type": "minecraft:smoking", "ingredient": {"item": "minecraft:rotten_flesh"}, "result": "minecraft:leather", "experience": 0.1, "cookingtime": 200}).id("everlit:leather_from_flesh_t1")
  // kindling_blank_expedition_t1：D-62，远征会第 6 步。一阶猎证不消耗（D-56）
  if (!expert) event.shapeless(Item.of("everlit:kindling_blank_expedition_t1", 4), ["minecraft:leather", "minecraft:fermented_spider_eye", "minecraft:bone", "minecraft:bone", "minecraft:gunpowder", "everlit:hunt_license_ch1"]).keepIngredient("everlit:hunt_license_ch1").id("everlit:kindling_blank_expedition_t1")
  // expert_kindling_blank_expedition_t1：D-62，远征会第 6 步。一阶猎证不消耗（D-56）
  if (expert) event.shapeless(Item.of("everlit:kindling_blank_expedition_t1", 4), ["minecraft:leather", "minecraft:fermented_spider_eye", "minecraft:bone", "minecraft:bone", "minecraft:bone", "minecraft:gunpowder", "everlit:hunt_license_ch1"]).keepIngredient("everlit:hunt_license_ch1").id("everlit:expert_kindling_blank_expedition_t1")
  // kindling_expedition_t1：D-62，远征会第 7 步。砧板用刀切，每个火种胚出一个火种和一份骨粉（副产物）
  event.custom({"type": "farmersdelight:cutting", "ingredients": [{"item": "everlit:kindling_blank_expedition_t1"}], "tool": [{"type": "farmersdelight:tool_action", "action": "knife_dig"}, {"tag": "forge:tools/knives"}], "result": [{"item": "everlit:kindling_expedition_t1"}, {"item": "minecraft:bone_meal"}]}).id("everlit:kindling_expedition_t1")
  // kindling_blank_artisan_t1：D-62，工匠会第 6 步。动力冲压机压在工作盆上，不加热
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "gtceu:iron_plate"}, {"item": "gtceu:iron_plate"}, {"item": "minecraft:flint"}, {"item": "minecraft:flint"}, {"item": "create:andesite_alloy"}], "results": [{"item": "everlit:kindling_blank_artisan_t1", "count": 4}]}).id("everlit:kindling_blank_artisan_t1")
  // kindling_artisan_t1：D-62，工匠会第 7 步。搅拌盆不加热；副产物灰烬，不取走会占满工作盆的输出
  if (!expert) event.custom({"type": "create:mixing", "ingredients": [{"item": "everlit:kindling_blank_artisan_t1"}, {"item": "everlit:kindling_blank_artisan_t1"}, {"item": "everlit:kindling_blank_artisan_t1"}, {"item": "everlit:kindling_blank_artisan_t1"}, {"item": "minecraft:charcoal"}, {"item": "minecraft:charcoal"}], "results": [{"item": "everlit:kindling_artisan_t1", "count": 4}, {"item": "gtceu:ash_dust"}]}).id("everlit:kindling_artisan_t1")
  // expert_ring_t1：D-88，工匠一阶专家档。用齿轮和铁板压轮坯，避免铁板直接上锯时和模具争料
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "gtceu:iron_plate"}, {"item": "gtceu:iron_plate"}, {"item": "create:cogwheel"}], "results": [{"item": "everlit:expert_ring_t1"}]}).id("everlit:expert_ring_t1")
  // expert_cut_t1：D-88，工匠一阶专家档。动力锯加工轮坯
  if (expert) event.custom({"type": "create:cutting", "ingredients": [{"item": "everlit:expert_ring_t1"}], "results": [{"item": "everlit:expert_cut_t1"}], "processingTime": 50}).id("everlit:expert_cut_t1")
  // expert_gear_t1：D-88，工匠一阶专家档。鼓风机水洗，分出一粒铁
  if (expert) event.custom({"type": "create:splashing", "ingredients": [{"item": "everlit:expert_cut_t1"}], "results": [{"item": "everlit:expert_gear_t1"}, {"item": "minecraft:iron_nugget"}]}).id("everlit:expert_gear_t1")
  // expert_blank_t1：D-88，工匠一阶专家档。净齿轮组与燧石压成四个火种胚
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "everlit:expert_gear_t1"}, {"item": "minecraft:flint"}, {"item": "minecraft:flint"}], "results": [{"item": "everlit:kindling_blank_artisan_t1", "count": 4}]}).id("everlit:expert_blank_t1")
  // expert_paste_t1：D-88，工匠一阶专家档。研钵磨出的木炭粉加黏土球，不加热
  if (expert) event.custom({"type": "create:mixing", "ingredients": [{"item": "gtceu:charcoal_dust"}, {"item": "gtceu:charcoal_dust"}, {"item": "minecraft:clay_ball"}], "results": [{"item": "everlit:expert_paste_t1"}]}).id("everlit:expert_paste_t1")
  // expert_cured_t1：D-88，工匠一阶专家档。逐个烧制火种胚
  if (expert) event.custom({"type": "minecraft:smelting", "ingredient": {"item": "everlit:kindling_blank_artisan_t1"}, "result": "everlit:expert_cured_t1", "experience": 0.0, "cookingtime": 200}).id("everlit:expert_cured_t1")
  // expert_kindling_t1：D-88，工匠一阶专家档。四胚一泥搅拌收尾，灰烬分流
  if (expert) event.custom({"type": "create:mixing", "ingredients": [{"item": "everlit:expert_cured_t1"}, {"item": "everlit:expert_cured_t1"}, {"item": "everlit:expert_cured_t1"}, {"item": "everlit:expert_cured_t1"}, {"item": "everlit:expert_paste_t1"}], "results": [{"item": "everlit:kindling_artisan_t1", "count": 4}, {"item": "gtceu:ash_dust"}]}).id("everlit:expert_kindling_t1")
  // kindling_blank_nexus_t1：D-62，枢机会第 6 步。蒸汽合金炉能做
  event.recipes.gtceu.alloy_smelter("everlit:kindling_blank_nexus_t1").itemInputs("2x gtceu:bronze_plate", "gtceu:red_alloy_ingot").itemOutputs("4x everlit:kindling_blank_nexus_t1").duration(200).EUt(8)
  // kindling_nexus_t1：D-62，枢机会第 7 步。蒸汽合金炉能做；焦炭来自焦炉，焦炉同时出杂酚油（副产物，不抽走会占满焦炉的液体槽）
  if (!expert) event.recipes.gtceu.alloy_smelter("everlit:kindling_nexus_t1").itemInputs("4x everlit:kindling_blank_nexus_t1", "gtceu:coke_gem").itemOutputs("4x everlit:kindling_nexus_t1").duration(200).EUt(8)
  // expert_kindling_nexus_t1：D-62，枢机会第 7 步。蒸汽合金炉能做；焦炭来自焦炉，焦炉同时出杂酚油（副产物，不抽走会占满焦炉的液体槽）
  if (expert) event.recipes.gtceu.alloy_smelter("everlit:expert_kindling_nexus_t1").itemInputs("4x everlit:kindling_blank_nexus_t1", "2x gtceu:coke_gem").itemOutputs("4x everlit:kindling_nexus_t1").duration(200).EUt(8)
  // kindling_blank_arcane_t1：D-62，秘法会第 5 步。魔力钢锭合成后留下一个魔钢粒（副产物）
  if (!expert) event.shapeless(Item.of("everlit:kindling_blank_arcane_t1", 4), ["botania:manasteel_ingot", "ars_nouveau:source_gem", "botania:livingrock", "botania:livingrock", "botania:mana_powder"]).replaceIngredient("botania:manasteel_ingot", "botania:manasteel_nugget").id("everlit:kindling_blank_arcane_t1")
  // expert_kindling_blank_arcane_t1：D-62，秘法会第 5 步。魔力钢锭合成后留下一个魔钢粒（副产物）
  if (expert) event.shapeless(Item.of("everlit:kindling_blank_arcane_t1", 4), ["botania:manasteel_ingot", "ars_nouveau:source_gem", "botania:livingrock", "botania:livingrock", "botania:livingrock", "botania:livingrock", "botania:mana_powder"]).replaceIngredient("botania:manasteel_ingot", "botania:manasteel_nugget").id("everlit:expert_kindling_blank_arcane_t1")
  // kindling_arcane_t1：docs/ch1.md 第 3 节，秘法会。魔力池灌注，每个耗魔力 1000
  event.custom({"type": "botania:mana_infusion", "input": {"item": "everlit:kindling_blank_arcane_t1"}, "output": {"item": "everlit:kindling_arcane_t1"}, "mana": 1000}).id("everlit:kindling_arcane_t1")
  // kindling_blank_harvest_t1：D-62，丰饶会第 5 步。厨锅：四道菜加粗布，粗布每块占一格；四道菜的碗由厨锅退出来
  if (!expert) event.custom({"type": "farmersdelight:cooking", "recipe_book_tab": "meals", "ingredients": [{"item": "farmersdelight:beef_stew"}, {"item": "farmersdelight:vegetable_soup"}, {"item": "farmersdelight:fried_rice"}, {"item": "farmersdelight:fish_stew"}, {"item": "farmersdelight:canvas"}], "result": {"item": "everlit:kindling_blank_harvest_t1", "count": 4}, "experience": 0.5, "cookingtime": 200}).id("everlit:kindling_blank_harvest_t1")
  // expert_kindling_blank_harvest_t1：D-62，丰饶会第 5 步。厨锅：四道菜加粗布，粗布每块占一格；四道菜的碗由厨锅退出来
  if (expert) event.custom({"type": "farmersdelight:cooking", "recipe_book_tab": "meals", "ingredients": [{"item": "farmersdelight:beef_stew"}, {"item": "farmersdelight:vegetable_soup"}, {"item": "farmersdelight:fried_rice"}, {"item": "farmersdelight:fish_stew"}, {"item": "farmersdelight:canvas"}, {"item": "farmersdelight:canvas"}], "result": {"item": "everlit:kindling_blank_harvest_t1", "count": 4}, "experience": 0.5, "cookingtime": 200}).id("everlit:expert_kindling_blank_harvest_t1")
  // kindling_harvest_t1：D-62，丰饶会第 6 步。营火或者炉灶上烤，一个火种胚出一个火种
  event.custom({"type": "minecraft:campfire_cooking", "ingredient": {"item": "everlit:kindling_blank_harvest_t1"}, "result": "everlit:kindling_harvest_t1", "experience": 0.35, "cookingtime": 600}).id("everlit:kindling_harvest_t1")
  // builder_panel_t1：D-62，营造会第 5 步。工作盆压：石砖、木板、玻璃各四块，加一个红砖块；副产物沙砾，不取走会占满工作盆的输出
  event.custom({"type": "create:compacting", "ingredients": [{"tag": "minecraft:stone_bricks"}, {"tag": "minecraft:stone_bricks"}, {"tag": "minecraft:stone_bricks"}, {"tag": "minecraft:stone_bricks"}, {"tag": "minecraft:planks"}, {"tag": "minecraft:planks"}, {"tag": "minecraft:planks"}, {"tag": "minecraft:planks"}, {"tag": "forge:glass"}, {"tag": "forge:glass"}, {"tag": "forge:glass"}, {"tag": "forge:glass"}, {"item": "minecraft:bricks"}], "results": [{"item": "everlit:builder_panel_t1", "count": 2}, {"item": "minecraft:gravel"}]}).id("everlit:builder_panel_t1")
  // kindling_blank_builder_t1：D-62，营造会第 6 步。许可证不消耗
  if (!expert) event.shapeless(Item.of("everlit:kindling_blank_builder_t1", 4), ["everlit:builder_panel_t1", "everlit:builder_panel_t1", "everlit:builder_panel_t1", "everlit:builder_panel_t1", "everlit:permit_t1"]).keepIngredient("everlit:permit_t1").id("everlit:kindling_blank_builder_t1")
  // expert_kindling_blank_builder_t1：D-62，营造会第 6 步。许可证不消耗
  if (expert) event.shapeless(Item.of("everlit:kindling_blank_builder_t1", 4), ["everlit:builder_panel_t1", "everlit:builder_panel_t1", "everlit:builder_panel_t1", "everlit:builder_panel_t1", "everlit:builder_panel_t1", "everlit:builder_panel_t1", "everlit:permit_t1"]).keepIngredient("everlit:permit_t1").id("everlit:expert_kindling_blank_builder_t1")
  // kindling_builder_t1：D-62，营造会第 7 步。熔炉烧，一个火种胚出一个火种
  event.custom({"type": "minecraft:smelting", "ingredient": {"item": "everlit:kindling_blank_builder_t1"}, "result": "everlit:kindling_builder_t1", "experience": 0.35, "cookingtime": 200}).id("everlit:kindling_builder_t1")
  // supply_electron_lv：docs/ch2.md §3，电子管自动装配，保留手工配方
  event.recipes.gtceu.assembler("everlit:supply_electron_lv").itemInputs("create:polished_rose_quartz", "gtceu:iron_plate").itemOutputs("create:electron_tube").duration(80).EUt(30)
  // supply_electron_altar：docs/ch2.md §3，电子管用铁锭代替压好的铁板
  event.custom({"type": "botania:runic_altar", "ingredients": [{"item": "create:polished_rose_quartz"}, {"item": "minecraft:iron_ingot"}], "mana": 2000, "output": {"item": "create:electron_tube", "count": 1}}).id("everlit:supply_electron_altar")
  // supply_vacuum_altar：docs/ch2.md §3，保留真空管的六件原料，缺管材时仍走 D-63
  event.custom({"type": "botania:runic_altar", "ingredients": [{"item": "gtceu:steel_bolt"}, {"item": "gtceu:steel_bolt"}, {"item": "gtceu:glass_tube"}, {"item": "gtceu:copper_single_wire"}, {"item": "gtceu:copper_single_wire"}, {"item": "gtceu:copper_single_wire"}], "mana": 3000, "output": {"item": "gtceu:vacuum_tube", "count": 1}}).id("everlit:supply_vacuum_altar")
  // supply_fire_lv：docs/ch2.md §3，用原祭坛五件原料和封顶活石装配一对火之符文
  event.recipes.gtceu.assembler("everlit:supply_fire_lv").itemInputs("botania:mana_powder", "botania:manasteel_ingot", "minecraft:nether_brick", "minecraft:gunpowder", "minecraft:nether_wart", "botania:livingrock").itemOutputs("2x botania:rune_fire").duration(200).EUt(30)
  // supply_baguette_altar：docs/ch2.md §3，保留面包坊原料与每批三根法棍的产量
  event.custom({"type": "botania:runic_altar", "ingredients": [{"item": "bakery:sweet_dough"}, {"item": "bakery:dough"}, {"item": "bakery:yeast"}], "mana": 2000, "output": {"item": "bakery:baguette", "count": 3}}).id("everlit:supply_baguette_altar")
  // press_artisan_t2：二阶校准机芯。工作盆先分流金属粒。
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "create:precision_mechanism"}, {"tag": "forge:plates/brass"}], "results": [{"item": "everlit:press_artisan_t2"}, {"item": "gtceu:brass_nugget"}]}).id("everlit:press_artisan_t2")
  // expert_press_artisan_t2：二阶校准机芯。工作盆先分流金属粒。
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "create:precision_mechanism"}, {"tag": "forge:plates/brass"}, {"tag": "forge:plates/brass"}], "results": [{"item": "everlit:press_artisan_t2"}, {"item": "gtceu:brass_nugget"}]}).id("everlit:expert_press_artisan_t2")
  // kindling_blank_artisan_t2：二阶工匠。三乘三动力合成器用槽盖封住上下两行中格，四角黄铜板。
  event.custom({"type": "create:mechanical_crafting", "acceptMirrored": false, "key": {"B": {"tag": "forge:plates/brass"}, "T": {"item": "create:electron_tube"}, "M": {"item": "everlit:press_artisan_t2"}}, "pattern": ["B B", "TMT", "B B"], "result": {"item": "everlit:kindling_blank_artisan_t2", "count": 4}}).id("everlit:kindling_blank_artisan_t2")
  // kindling_artisan_t2：二阶工匠。烈焰粉在收尾时放，一次四个。
  event.custom({"type": "create:mixing", "ingredients": [{"item": "everlit:kindling_blank_artisan_t2"}, {"item": "everlit:kindling_blank_artisan_t2"}, {"item": "everlit:kindling_blank_artisan_t2"}, {"item": "everlit:kindling_blank_artisan_t2"}, {"item": "minecraft:blaze_powder"}, {"item": "minecraft:blaze_powder"}], "results": [{"item": "everlit:kindling_artisan_t2", "count": 4}], "heatRequirement": "heated"}).id("everlit:kindling_artisan_t2")
  // press_nexus_t2：二阶屏蔽电路。工作盆先分流金属粒。
  event.custom({"type": "create:compacting", "ingredients": [{"item": "gtceu:basic_electronic_circuit"}, {"item": "minecraft:iron_ingot"}], "results": [{"item": "everlit:press_nexus_t2"}, {"item": "minecraft:iron_nugget"}]}).id("everlit:press_nexus_t2")
  // kindling_blank_nexus_t2：二阶枢机。LV 组装机改用屏蔽电路，做四个胚。
  if (!expert) event.recipes.gtceu.assembler("everlit:kindling_blank_nexus_t2").itemInputs("everlit:press_nexus_t2", "2x create:electron_tube", "2x gtceu:steel_plate").itemOutputs("4x everlit:kindling_blank_nexus_t2").duration(300).EUt(30)
  // expert_kindling_blank_nexus_t2：二阶枢机。LV 组装机改用屏蔽电路，做四个胚。
  if (expert) event.recipes.gtceu.assembler("everlit:expert_kindling_blank_nexus_t2").itemInputs("everlit:press_nexus_t2", "2x create:electron_tube", "3x gtceu:steel_plate").itemOutputs("4x everlit:kindling_blank_nexus_t2").duration(300).EUt(30)
  // kindling_nexus_t2：二阶枢机。复用蒸汽合金炉，焦炉记得抽走杂酚油。
  event.recipes.gtceu.alloy_smelter("everlit:kindling_nexus_t2").itemInputs("4x everlit:kindling_blank_nexus_t2", "gtceu:coke_gem").itemOutputs("4x everlit:kindling_nexus_t2").duration(200).EUt(8)
  // rune_socket_t2：二阶秘法。每锭在原格留一粒魔钢。
  if (!expert) event.shapeless(Item.of("everlit:rune_socket_t2", 1), ["botania:livingrock", "botania:livingrock", "botania:manasteel_ingot", "botania:manasteel_ingot"]).replaceIngredient("botania:manasteel_ingot", "botania:manasteel_nugget").id("everlit:rune_socket_t2")
  // expert_rune_socket_t2：二阶秘法。每锭在原格留一粒魔钢。
  if (expert) event.shapeless(Item.of("everlit:rune_socket_t2", 1), ["botania:livingrock", "botania:livingrock", "botania:livingrock", "botania:manasteel_ingot", "botania:manasteel_ingot"]).replaceIngredient("botania:manasteel_ingot", "botania:manasteel_nugget").id("everlit:expert_rune_socket_t2")
  // kindling_blank_arcane_t2：二阶秘法。封顶另需活石一块，火之符文退回。真空管路线，得四个胚。
  event.custom({"type": "botania:runic_altar", "ingredients": [{"item": "botania:rune_fire"}, {"item": "ars_nouveau:fire_essence"}, {"item": "gtceu:vacuum_tube"}, {"item": "everlit:rune_socket_t2"}], "mana": 8000, "output": {"item": "everlit:kindling_blank_arcane_t2", "count": 4}}).id("everlit:kindling_blank_arcane_t2")
  // kindling_blank_arcane_t2_rune：二阶秘法。封顶另需活石一块，火之符文退回。双符文与魔力珍珠替代真空管，得两个胚。
  event.custom({"type": "botania:runic_altar", "ingredients": [{"item": "botania:rune_fire"}, {"item": "botania:rune_fire"}, {"item": "ars_nouveau:fire_essence"}, {"item": "botania:mana_pearl"}, {"item": "everlit:rune_socket_t2"}], "mana": 8000, "output": {"item": "everlit:kindling_blank_arcane_t2", "count": 2}}).id("everlit:kindling_blank_arcane_t2_rune")
  // kindling_arcane_t2：二阶符文火种每个耗 1000 魔力。
  event.custom({"type": "botania:mana_infusion", "input": {"item": "everlit:kindling_blank_arcane_t2"}, "output": {"item": "everlit:kindling_arcane_t2"}, "mana": 1000}).id("everlit:kindling_arcane_t2")
  // kindling_blank_expedition_t2：二阶猎证留在工作台，合四个狩猎火种胚。
  if (!expert) event.shapeless(Item.of("everlit:kindling_blank_expedition_t2", 4), ["minecraft:blaze_powder", "minecraft:blaze_powder", "minecraft:magma_cream", "minecraft:magma_cream", "minecraft:bone", "minecraft:bone", "botania:rune_fire", "everlit:hunt_license_ch2"]).keepIngredient("everlit:hunt_license_ch2").id("everlit:kindling_blank_expedition_t2")
  // expert_kindling_blank_expedition_t2：二阶猎证留在工作台，合四个狩猎火种胚。
  if (expert) event.shapeless(Item.of("everlit:kindling_blank_expedition_t2", 4), ["minecraft:blaze_powder", "minecraft:blaze_powder", "minecraft:magma_cream", "minecraft:magma_cream", "minecraft:bone", "minecraft:bone", "minecraft:bone", "botania:rune_fire", "everlit:hunt_license_ch2"]).keepIngredient("everlit:hunt_license_ch2").id("everlit:expert_kindling_blank_expedition_t2")
  // smoked_hunt_t2：烟熏炉每个 100 刻。
  event.custom({"type": "minecraft:smoking", "ingredient": {"item": "everlit:kindling_blank_expedition_t2"}, "result": "everlit:smoked_hunt_t2", "experience": 0.0, "cookingtime": 100}).id("everlit:smoked_hunt_t2")
  // kindling_expedition_t2：烟熏胚切成火种和骨粉。
  event.custom({"type": "farmersdelight:cutting", "ingredients": [{"item": "everlit:smoked_hunt_t2"}], "tool": [{"type": "farmersdelight:tool_action", "action": "knife_dig"}, {"tag": "forge:tools/knives"}], "result": [{"item": "everlit:kindling_expedition_t2"}, {"item": "minecraft:bone_meal"}]}).id("everlit:kindling_expedition_t2")
  // kindling_blank_harvest_t2：二阶丰饶。红葡萄酒、法棍、三道正餐，加一个二阶营造构件得四个胚。
  if (!expert) event.custom({"type": "farmersdelight:cooking", "recipe_book_tab": "meals", "ingredients": [{"item": "vinery:red_wine"}, {"item": "bakery:baguette"}, {"item": "farmersdelight:pasta_with_meatballs"}, {"item": "farmersdelight:ratatouille"}, {"item": "farmersdelight:steak_and_potatoes"}, {"item": "everlit:builder_panel_t2"}], "result": {"item": "everlit:kindling_blank_harvest_t2", "count": 4}, "experience": 1.0, "cookingtime": 400}).id("everlit:kindling_blank_harvest_t2")
  // expert_kindling_blank_harvest_t2：二阶丰饶。红葡萄酒、法棍、三道正餐，加一个二阶营造构件得四个胚。
  if (expert) event.custom({"type": "farmersdelight:cooking", "recipe_book_tab": "meals", "ingredients": [{"item": "vinery:red_wine"}, {"item": "bakery:baguette"}, {"item": "farmersdelight:pasta_with_meatballs"}, {"item": "farmersdelight:ratatouille"}, {"item": "farmersdelight:steak_and_potatoes"}, {"item": "everlit:builder_panel_t2"}], "result": {"item": "everlit:kindling_blank_harvest_t2", "count": 4}, "experience": 1.0, "cookingtime": 500}).id("everlit:expert_kindling_blank_harvest_t2")
  // kindling_blank_harvest_t2_straw：二阶丰饶。红葡萄酒、法棍、三道正餐，加一把草秆得两个胚。
  if (!expert) event.custom({"type": "farmersdelight:cooking", "recipe_book_tab": "meals", "ingredients": [{"item": "vinery:red_wine"}, {"item": "bakery:baguette"}, {"item": "farmersdelight:pasta_with_meatballs"}, {"item": "farmersdelight:ratatouille"}, {"item": "farmersdelight:steak_and_potatoes"}, {"item": "farmersdelight:straw"}], "result": {"item": "everlit:kindling_blank_harvest_t2", "count": 2}, "experience": 0.5, "cookingtime": 400}).id("everlit:kindling_blank_harvest_t2_straw")
  // expert_kindling_blank_harvest_t2_straw：二阶丰饶。红葡萄酒、法棍、三道正餐，加一把草秆得两个胚。
  if (expert) event.custom({"type": "farmersdelight:cooking", "recipe_book_tab": "meals", "ingredients": [{"item": "vinery:red_wine"}, {"item": "bakery:baguette"}, {"item": "farmersdelight:pasta_with_meatballs"}, {"item": "farmersdelight:ratatouille"}, {"item": "farmersdelight:steak_and_potatoes"}, {"item": "farmersdelight:straw"}], "result": {"item": "everlit:kindling_blank_harvest_t2", "count": 2}, "experience": 0.5, "cookingtime": 500}).id("everlit:expert_kindling_blank_harvest_t2_straw")
  // kindling_harvest_t2：二阶灶台火种胚逐个切分，草秆留给下一锅。
  event.custom({"type": "farmersdelight:cutting", "ingredients": [{"item": "everlit:kindling_blank_harvest_t2"}], "tool": [{"type": "farmersdelight:tool_action", "action": "knife_dig"}, {"tag": "forge:tools/knives"}], "result": [{"item": "everlit:kindling_harvest_t2"}, {"item": "farmersdelight:straw"}]}).id("everlit:kindling_harvest_t2")
  // builder_panel_t2：二阶营造。每压用两个平滑石英块和两枚铁币，分流一份沙砾。
  event.custom({"type": "create:compacting", "ingredients": [{"item": "minecraft:nether_bricks"}, {"item": "minecraft:nether_bricks"}, {"item": "minecraft:nether_bricks"}, {"tag": "minecraft:terracotta"}, {"tag": "minecraft:terracotta"}, {"tag": "minecraft:terracotta"}, {"item": "minecraft:smooth_quartz"}, {"item": "minecraft:smooth_quartz"}, {"item": "lightmanscurrency:coin_iron"}, {"item": "lightmanscurrency:coin_iron"}], "results": [{"item": "everlit:builder_panel_t2", "count": 2}, {"item": "minecraft:gravel"}]}).id("everlit:builder_panel_t2")
  // kindling_blank_builder_t2：二阶营造。法棍与四个构件合四个胚，许可证留下。
  if (!expert) event.shapeless(Item.of("everlit:kindling_blank_builder_t2", 4), ["everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "bakery:baguette", "everlit:permit_t2"]).keepIngredient("everlit:permit_t2").id("everlit:kindling_blank_builder_t2")
  // expert_kindling_blank_builder_t2：二阶营造。法棍与四个构件合四个胚，许可证留下。
  if (expert) event.shapeless(Item.of("everlit:kindling_blank_builder_t2", 4), ["everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "bakery:baguette", "everlit:permit_t2"]).keepIngredient("everlit:permit_t2").id("everlit:expert_kindling_blank_builder_t2")
  // kindling_blank_builder_t2_bread：二阶营造。没有烤炉时用一块面包顶替法棍，四个构件只合两个胚，每个胚的构件加倍，许可证留下。
  if (!expert) event.shapeless(Item.of("everlit:kindling_blank_builder_t2", 2), ["everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "minecraft:bread", "everlit:permit_t2"]).keepIngredient("everlit:permit_t2").id("everlit:kindling_blank_builder_t2_bread")
  // expert_kindling_blank_builder_t2_bread：二阶营造。没有烤炉时用一块面包顶替法棍，四个构件只合两个胚，每个胚的构件加倍，许可证留下。
  if (expert) event.shapeless(Item.of("everlit:kindling_blank_builder_t2", 2), ["everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "everlit:builder_panel_t2", "minecraft:bread", "everlit:permit_t2"]).keepIngredient("everlit:permit_t2").id("everlit:expert_kindling_blank_builder_t2_bread")
  // kindling_builder_t2：二阶营造。熔炉每个胚烧 200 刻。
  event.custom({"type": "minecraft:smelting", "ingredient": {"item": "everlit:kindling_blank_builder_t2"}, "result": "everlit:kindling_builder_t2", "experience": 0.0, "cookingtime": 200}).id("everlit:kindling_builder_t2")
  // beacon_brazier_t2：docs/ch2.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:beacon_brazier_t2", 1), ["SKS", "KBK", "SKS"], {"S": "gtceu:brass_plate", "K": "#everlit:kindling_t2", "B": "everlit:beacon_brazier"}).id("everlit:beacon_brazier_t2")
  // beacon_coil_t2：docs/ch2.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:beacon_coil_t2", 2), ["WWW", "WKW", "WWW"], {"W": "gtceu:copper_single_wire", "K": "#everlit:kindling_t2"}).id("everlit:beacon_coil_t2")
  // beacon_lens_t2：docs/ch2.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shapeless(Item.of("everlit:beacon_lens_t2", 2), ["minecraft:glass", "minecraft:glass", "minecraft:glass", "minecraft:glass", "minecraft:quartz", "#everlit:kindling_t2"]).id("everlit:beacon_lens_t2")
  // wick_l2：docs/ch2.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:wick_l2", 1), ["RKR", "KWK", "RKR"], {"R": "minecraft:blaze_rod", "K": "#everlit:kindling_t2", "W": "everlit:wick_l1"}).id("everlit:wick_l2")
  // tech_core_ch2：docs/DESIGN.md 第 3 节（2.0 六选三）：碎片加任意三个二阶火种
  event.shapeless(Item.of("everlit:tech_core_ch2", 1), ["everlit:beacon_shard_ch2", "#everlit:kindling_t2", "#everlit:kindling_t2", "#everlit:kindling_t2"]).keepIngredient("everlit:beacon_shard_ch2").id("everlit:tech_core_ch2")
  // home_lv_machine_hull：docs/ch2.md 第 2 节；homing.csv。原配方上面加一行放工艺核心
  event.remove({ id: "gtceu:shaped/lv_machine_hull" })
  event.shaped(Item.of("gtceu:lv_machine_hull", 1), [" X ", "PLP", "CHC"], {"X": "everlit:tech_core_ch1", "P": "#forge:plates/wrought_iron", "L": "#forge:plates/steel", "C": "gtceu:tin_single_cable", "H": "gtceu:lv_machine_casing"}).id("everlit:home_lv_machine_hull")
  // home_lv_machine_hull_assembler：docs/ch2.md 第 2 节；homing.csv。组装机做外壳的那条配方同样加工艺核心
  event.remove({ id: "gtceu:assembler/hull_lv" })
  event.recipes.gtceu.assembler("everlit:home_lv_machine_hull_assembler").itemInputs("gtceu:lv_machine_casing", "2x gtceu:tin_single_cable", "everlit:tech_core_ch1").inputFluids("gtceu:polyethylene 288").itemOutputs("gtceu:lv_machine_hull").duration(50).EUt(16)
  // home_brass_casing：docs/ch2.md 第 2 节；homing.csv。原来是拿黄铜锭右键去皮原木，改成工作台合成，一个核心出两个
  event.remove({ id: "create:item_application/brass_casing_from_log" })
  event.remove({ id: "create:item_application/brass_casing_from_wood" })
  event.shapeless(Item.of("create:brass_casing", 2), ["#forge:stripped_logs", "#forge:stripped_logs", "#forge:ingots/brass", "#forge:ingots/brass", "everlit:tech_core_ch1"]).id("everlit:home_brass_casing")
  // home_light_engineering：docs/ch2.md 第 2 节；homing.csv。中间的铜锭换成工艺核心
  event.remove({ id: "immersiveengineering:crafting/light_engineering" })
  event.shaped(Item.of("immersiveengineering:light_engineering", 4), ["igi", "gXg", "igi"], {"X": "everlit:tech_core_ch1", "g": "immersiveengineering:component_iron", "i": "#forge:sheetmetals/iron"}).id("everlit:home_light_engineering")
  // home_heavy_engineering：docs/ch2.md 第 2 节；homing.csv。中间的琥珀金锭换成工艺核心
  event.remove({ id: "immersiveengineering:crafting/heavy_engineering" })
  event.shaped(Item.of("immersiveengineering:heavy_engineering", 4), ["igi", "gXg", "igi"], {"X": "everlit:tech_core_ch1", "g": "immersiveengineering:component_steel", "i": "#forge:sheetmetals/steel"}).id("everlit:home_heavy_engineering")
  // home_rs_engineering：docs/ch2.md 第 2 节；homing.csv。中间的铜锭换成工艺核心
  event.remove({ id: "immersiveengineering:crafting/rs_engineering" })
  event.shaped(Item.of("immersiveengineering:rs_engineering", 4), ["iri", "rXr", "iri"], {"X": "everlit:tech_core_ch1", "r": "#forge:dusts/redstone", "i": "#forge:sheetmetals/iron"}).id("everlit:home_rs_engineering")
  // home_runic_altar：docs/ch2.md 第 2 节；homing.csv。下面加一行放符文火种和工艺核心；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "botania:runic_altar" })
  event.shaped(Item.of("botania:runic_altar", 1), ["SSS", "SPS", "KX "], {"X": "everlit:tech_core_ch1", "K": "#everlit:kindling_t1", "S": "botania:livingrock", "P": "botania:mana_pearl"}).id("everlit:home_runic_altar")
  // home_runic_altar_alt：docs/ch2.md 第 2 节；homing.csv。用魔力钻石的那条同样处理；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "botania:runic_altar_alt" })
  event.shaped(Item.of("botania:runic_altar", 1), ["SSS", "SPS", "KX "], {"X": "everlit:tech_core_ch1", "K": "#everlit:kindling_t1", "S": "botania:livingrock", "P": "#botania:mana_diamond_gems"}).id("everlit:home_runic_altar_alt")
  // home_enchanting_apparatus：docs/ch2.md 第 2 节；homing.csv。下面两角的金粒换成符文火种和工艺核心；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "ars_nouveau:enchanting_apparatus" })
  event.shaped(Item.of("ars_nouveau:enchanting_apparatus", 1), ["nsn", "gdg", "KsX"], {"X": "everlit:tech_core_ch1", "K": "#everlit:kindling_t1", "d": "#forge:gems/diamond", "g": "#forge:ingots/gold", "n": "#forge:nuggets/gold", "s": "ars_nouveau:sourcestone"}).id("everlit:home_enchanting_apparatus")
  // home_scribes_table：docs/ch2.md 第 2 节；homing.csv。中间两格放工艺核心和符文火种；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "ars_nouveau:scribes_table" })
  event.shaped(Item.of("ars_nouveau:scribes_table", 1), ["xxx", "yXy", "zKz"], {"X": "everlit:tech_core_ch1", "K": "#everlit:kindling_t1", "x": "ars_nouveau:archwood_slab", "y": "#forge:nuggets/gold", "z": "#forge:logs/archwood"}).id("everlit:home_scribes_table")
  // home_inscription_table：docs/ch2.md 第 2 节；homing.csv；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "irons_spellbooks:inscription_table" })
  event.shaped(Item.of("irons_spellbooks:inscription_table", 1), ["X B", "TTT", "LKL"], {"X": "everlit:tech_core_ch1", "K": "#everlit:kindling_t1", "B": "minecraft:book", "T": "#minecraft:wooden_slabs", "L": "#minecraft:wooden_fences"}).id("everlit:home_inscription_table")
  // home_scroll_forge：docs/ch2.md 第 2 节；homing.csv；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "irons_spellbooks:scroll_forge" })
  event.shaped(Item.of("irons_spellbooks:scroll_forge", 1), ["DDD", "XOK", "OOO"], {"X": "everlit:tech_core_ch1", "K": "#everlit:kindling_t1", "D": "minecraft:polished_deepslate", "O": "minecraft:crying_obsidian"}).id("everlit:home_scroll_forge")
  // home_arcane_anvil：docs/ch2.md 第 2 节；homing.csv；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "irons_spellbooks:arcane_anvil" })
  event.shaped(Item.of("irons_spellbooks:arcane_anvil", 1), ["AAA", "XDK", "SVS"], {"X": "everlit:tech_core_ch1", "K": "#everlit:kindling_t1", "D": "#forge:gems/diamond", "V": "minecraft:anvil", "S": "minecraft:polished_deepslate", "A": "minecraft:amethyst_block"}).id("everlit:home_arcane_anvil")
  // home_alchemist_cauldron：docs/ch2.md 第 2 节；homing.csv；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "irons_spellbooks:alchemist_cauldron" })
  event.shaped(Item.of("irons_spellbooks:alchemist_cauldron", 1), ["IXI", "KCI", "EFE"], {"X": "everlit:tech_core_ch1", "K": "#everlit:kindling_t1", "I": "#forge:ingots/iron", "E": "irons_spellbooks:arcane_essence", "F": "irons_spellbooks:cinder_essence", "C": "minecraft:cauldron"}).id("everlit:home_alchemist_cauldron")
  // kindling_artisan_t3：docs/ch3.md 第 3 节，工匠会。压力室，3 巴；铁木锭来自远征会，Blank Slate 来自秘法会。副产物：一份炉渣，去向：机械动力粉碎轮碾碎，或切石机切成炉渣砖
  if (!expert) event.custom({"type": "pneumaticcraft:pressure_chamber", "inputs": [{"item": "pneumaticcraft:turbine_rotor"}, {"type": "pneumaticcraft:stacked_item", "count": 2, "tag": "forge:ingots/invar"}, {"tag": "everlit:export_expedition_t3"}, {"tag": "everlit:export_arcane_t3"}], "pressure": 3.0, "results": [{"item": "everlit:kindling_artisan_t3", "count": 4}, {"item": "immersiveengineering:slag"}]}).id("everlit:kindling_artisan_t3")
  // expert_kindling_artisan_t3：docs/ch3.md 第 3 节，工匠会。压力室，3 巴；铁木锭来自远征会，Blank Slate 来自秘法会。副产物：一份炉渣，去向：机械动力粉碎轮碾碎，或切石机切成炉渣砖
  if (expert) event.custom({"type": "pneumaticcraft:pressure_chamber", "inputs": [{"item": "pneumaticcraft:turbine_rotor"}, {"type": "pneumaticcraft:stacked_item", "count": 3, "tag": "forge:ingots/invar"}, {"tag": "everlit:export_expedition_t3"}, {"tag": "everlit:export_arcane_t3"}], "pressure": 3.0, "results": [{"item": "everlit:kindling_artisan_t3", "count": 4}, {"item": "immersiveengineering:slag"}]}).id("everlit:expert_kindling_artisan_t3")
  // kindling_nexus_t3：docs/ch3.md 第 3 节，枢机会。MV 组装机，耗电 120；Turbine Blade 来自工匠会，铁木锭来自远征会
  if (!expert) event.recipes.gtceu.assembler("everlit:kindling_nexus_t3").itemInputs("everlit:press_nexus_t3", "2x enderio:conductive_alloy_ingot", "ae2:logic_processor", "#everlit:export_artisan_t3", "#everlit:export_expedition_t3").itemOutputs("4x everlit:kindling_nexus_t3").duration(400).EUt(120)
  // expert_kindling_nexus_t3：docs/ch3.md 第 3 节，枢机会。MV 组装机，耗电 120；Turbine Blade 来自工匠会，铁木锭来自远征会
  if (expert) event.recipes.gtceu.assembler("everlit:expert_kindling_nexus_t3").itemInputs("everlit:press_nexus_t3", "3x enderio:conductive_alloy_ingot", "ae2:logic_processor", "#everlit:export_artisan_t3", "#everlit:export_expedition_t3").itemOutputs("4x everlit:kindling_nexus_t3").duration(400).EUt(120)
  // kindling_blank_arcane_t3：docs/ch3.md 第 3 节，秘法会。逻辑处理器来自枢机会，Turbine Blade 来自工匠会
  if (!expert) event.shapeless(Item.of("everlit:kindling_blank_arcane_t3", 4), ["everlit:press_arcane_t3", "occultism:otherstone", "occultism:otherstone", "#everlit:export_nexus_t3", "#everlit:export_artisan_t3"]).id("everlit:kindling_blank_arcane_t3")
  // expert_kindling_blank_arcane_t3：docs/ch3.md 第 3 节，秘法会。逻辑处理器来自枢机会，Turbine Blade 来自工匠会
  if (expert) event.shapeless(Item.of("everlit:kindling_blank_arcane_t3", 4), ["everlit:press_arcane_t3", "occultism:otherstone", "occultism:otherstone", "occultism:otherstone", "#everlit:export_nexus_t3", "#everlit:export_artisan_t3"]).id("everlit:expert_kindling_blank_arcane_t3")
  // kindling_arcane_t3：docs/ch3.md 第 3 节，秘法会。二级血之祭坛，每个耗 1000 LP
  event.custom({"type": "bloodmagic:altar", "altarSyphon": 1000, "consumptionRate": 20, "drainRate": 10, "input": {"item": "everlit:kindling_blank_arcane_t3"}, "output": {"item": "everlit:kindling_arcane_t3"}, "upgradeLevel": 1}).id("everlit:kindling_arcane_t3")
  // kindling_expedition_t3：docs/ch3.md 第 3 节，远征会。Blank Slate 来自秘法会，逻辑处理器来自枢机会；2.0：加三阶猎证，不消耗
  event.shapeless(Item.of("everlit:kindling_expedition_t3", 4), ["everlit:press_expedition_t3", "twilightforest:raven_feather", "twilightforest:raven_feather", "aether:aechor_petal", "twilightforest:torchberries", "#everlit:export_arcane_t3", "#everlit:export_nexus_t3", "everlit:hunt_license_ch3"]).keepIngredient("everlit:hunt_license_ch3").id("everlit:kindling_expedition_t3")
  // kindling_harvest_t3：docs/ch3.md（2.0 产线加深），丰饶会：厨锅。蜂蜜酒、蜂蜜点心、蜂蜡（离心机）、两道菜，加一个营造构件
  if (!expert) event.custom({"type": "farmersdelight:cooking", "recipe_book_tab": "meals", "ingredients": [{"item": "vinery:mead"}, {"item": "everlit:rancher_treat"}, {"tag": "forge:wax"}, {"item": "farmersdelight:roasted_mutton_chops"}, {"item": "farmersdelight:mushroom_rice"}, {"tag": "everlit:export_builder_t3"}], "result": {"item": "everlit:kindling_harvest_t3", "count": 4}, "experience": 1.0, "cookingtime": 400}).id("everlit:kindling_harvest_t3")
  // expert_kindling_harvest_t3：docs/ch3.md（2.0 产线加深），丰饶会：厨锅。蜂蜜酒、蜂蜜点心、蜂蜡（离心机）、两道菜，加一个营造构件
  if (expert) event.custom({"type": "farmersdelight:cooking", "recipe_book_tab": "meals", "ingredients": [{"item": "vinery:mead"}, {"item": "everlit:rancher_treat"}, {"tag": "forge:wax"}, {"item": "farmersdelight:roasted_mutton_chops"}, {"item": "farmersdelight:mushroom_rice"}, {"tag": "everlit:export_builder_t3"}], "result": {"item": "everlit:kindling_harvest_t3", "count": 4}, "experience": 1.0, "cookingtime": 500}).id("everlit:expert_kindling_harvest_t3")
  // builder_panel_t3：docs/ch3.md（2.0 产线加深），营造会：两个新维度的建材加沉浸工程混凝土和机械动力列车机壳
  event.custom({"type": "create:compacting", "ingredients": [{"item": "aether:holystone_bricks"}, {"item": "aether:holystone_bricks"}, {"item": "twilightforest:twilight_oak_planks"}, {"item": "twilightforest:twilight_oak_planks"}, {"item": "aether:quicksoil_glass"}, {"item": "aether:quicksoil_glass"}, {"item": "immersiveengineering:concrete"}, {"item": "immersiveengineering:concrete"}, {"item": "create:railway_casing"}], "results": [{"item": "everlit:builder_panel_t3", "count": 2}, {"item": "minecraft:gravel"}]}).id("everlit:builder_panel_t3")
  // kindling_builder_t3：docs/ch3.md（2.0 产线加深），营造会：四个构件、一块蜂蜜点心（丰饶会供给）加许可证
  if (!expert) event.shapeless(Item.of("everlit:kindling_builder_t3", 4), ["everlit:builder_panel_t3", "everlit:builder_panel_t3", "everlit:builder_panel_t3", "everlit:builder_panel_t3", "#everlit:export_harvest_t3", "everlit:permit_t3"]).keepIngredient("everlit:permit_t3").id("everlit:kindling_builder_t3")
  // expert_kindling_builder_t3：docs/ch3.md（2.0 产线加深），营造会：四个构件、一块蜂蜜点心（丰饶会供给）加许可证
  if (expert) event.shapeless(Item.of("everlit:kindling_builder_t3", 4), ["everlit:builder_panel_t3", "everlit:builder_panel_t3", "everlit:builder_panel_t3", "everlit:builder_panel_t3", "everlit:builder_panel_t3", "everlit:builder_panel_t3", "#everlit:export_harvest_t3", "everlit:permit_t3"]).keepIngredient("everlit:permit_t3").id("everlit:expert_kindling_builder_t3")
  // beacon_brazier_t3：docs/ch3.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:beacon_brazier_t3", 1), ["SKS", "KBK", "SKS"], {"S": "#forge:ingots/compressed_iron", "K": "#everlit:kindling_t3", "B": "everlit:beacon_brazier_t2"}).id("everlit:beacon_brazier_t3")
  // beacon_coil_t3：docs/ch3.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:beacon_coil_t3", 2), ["WWW", "WKW", "WWW"], {"W": "gtceu:cupronickel_single_wire", "K": "#everlit:kindling_t3"}).id("everlit:beacon_coil_t3")
  // beacon_lens_t3：docs/ch3.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shapeless(Item.of("everlit:beacon_lens_t3", 2), ["ae2:quartz_glass", "ae2:quartz_glass", "ae2:quartz_glass", "ae2:quartz_glass", "aether:zanite_gemstone", "#everlit:kindling_t3"]).id("everlit:beacon_lens_t3")
  // wick_l3：docs/ch3.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:wick_l3", 1), ["RKR", "KWK", "RKR"], {"R": "aether:golden_amber", "K": "#everlit:kindling_t3", "W": "everlit:wick_l2"}).id("everlit:wick_l3")
  // tech_core_ch3：docs/DESIGN.md 第 3 节（2.0 六选三）：碎片加任意三个三阶火种
  event.shapeless(Item.of("everlit:tech_core_ch3", 1), ["everlit:beacon_shard_ch3", "#everlit:kindling_t3", "#everlit:kindling_t3", "#everlit:kindling_t3"]).keepIngredient("everlit:beacon_shard_ch3").id("everlit:tech_core_ch3")
  // home_mv_machine_hull：docs/ch3.md 第 2 节；homing.csv。原配方上面加一行放工艺核心
  event.remove({ id: "gtceu:shaped/mv_machine_hull" })
  event.shaped(Item.of("gtceu:mv_machine_hull", 1), [" X ", "PLP", "CHC"], {"X": "everlit:tech_core_ch2", "P": "#forge:plates/wrought_iron", "L": "#forge:plates/aluminium", "C": "gtceu:copper_single_cable", "H": "gtceu:mv_machine_casing"}).id("everlit:home_mv_machine_hull")
  // home_mv_machine_hull_assembler：docs/ch3.md 第 2 节；homing.csv。组装机的两条（铜线缆、退火铜线缆）并成一条，加工艺核心
  event.remove({ id: "gtceu:assembler/hull_mv" })
  event.remove({ id: "gtceu:assembler/hull_mv_annealed" })
  event.recipes.gtceu.assembler("everlit:home_mv_machine_hull_assembler").itemInputs("gtceu:mv_machine_casing", "2x gtceu:copper_single_cable", "everlit:tech_core_ch2").inputFluids("gtceu:polyethylene 288").itemOutputs("gtceu:mv_machine_hull").duration(50).EUt(16)
  // home_machine_frame：docs/ch3.md 第 2 节；homing.csv。中间的锡齿轮挪到下边，中间放工艺核心
  event.remove({ id: "thermal:machine_frame" })
  event.shaped(Item.of("thermal:machine_frame", 1), ["IGI", "GXG", "ITI"], {"X": "everlit:tech_core_ch2", "I": "#forge:ingots/iron", "G": "#forge:glass", "T": "#forge:gears/tin"}).id("everlit:home_machine_frame")
  // home_void_chassis：docs/ch3.md 第 2 节；homing.csv。中间的无限粉挪到下边，中间放工艺核心
  event.remove({ id: "enderio:void_chassis" })
  event.shaped(Item.of("enderio:void_chassis", 1), ["BIB", "IXI", "BGB"], {"X": "everlit:tech_core_ch2", "B": "minecraft:iron_bars", "I": "#forge:ingots/iron", "G": "#forge:dusts/grains_of_infinity"}).id("everlit:home_void_chassis")
  // home_pressure_tube：docs/ch3.md 第 2 节；homing.csv。下面加一格放工艺核心，一次仍出八根
  event.remove({ id: "pneumaticcraft:pressure_tube" })
  event.shaped(Item.of("pneumaticcraft:pressure_tube", 8), ["IGI", " X "], {"X": "everlit:tech_core_ch2", "I": "#forge:ingots/compressed_iron", "G": "#forge:glass"}).id("everlit:home_pressure_tube")
  // home_inscriber：docs/ch3.md 第 2 节；homing.csv。中间的空格放工艺核心；homing.csv 第 24 行，MV 外壳和电路
  event.remove({ id: "ae2:network/blocks/inscribers" })
  event.shaped(Item.of("ae2:inscriber", 1), ["@b%", "cXa", "aba"], {"X": "everlit:tech_core_ch2", "a": "#forge:ingots/iron", "b": "minecraft:sticky_piston", "c": "#forge:ingots/copper", "@": "gtceu:mv_machine_hull", "%": "#gtceu:circuits/mv"}).id("everlit:home_inscriber")
  // home_me_controller：docs/ch3.md 第 2 节；homing.csv。下边那颗福鲁伊克斯水晶换成工艺核心；homing.csv 第 25 行，MV 外壳和电路
  event.remove({ id: "ae2:network/blocks/controller" })
  event.shaped(Item.of("ae2:controller", 1), ["@b%", "bcb", "aXa"], {"X": "everlit:tech_core_ch2", "a": "ae2:smooth_sky_stone_block", "b": "ae2:fluix_crystal", "c": "ae2:engineering_processor", "@": "gtceu:mv_machine_hull", "%": "#gtceu:circuits/mv"}).id("everlit:home_me_controller")
  // home_me_drive：docs/ch3.md 第 2 节；homing.csv。中间的空格放工艺核心；homing.csv 第 26 行，MV 外壳和电路
  event.remove({ id: "ae2:network/blocks/storage_drive" })
  event.shaped(Item.of("ae2:drive", 1), ["@b%", "cXc", "aba"], {"X": "everlit:tech_core_ch2", "a": "#forge:ingots/iron", "b": "ae2:engineering_processor", "c": "ae2:fluix_glass_cable", "@": "gtceu:mv_machine_hull", "%": "#gtceu:circuits/mv"}).id("everlit:home_me_drive")
  // home_blood_altar：docs/ch3.md 第 2 节；homing.csv。上边的空格放工艺核心，下边中间的金锭换成符文火种；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "bloodmagic:blood_altar" })
  event.shaped(Item.of("bloodmagic:altar", 1), ["aXa", "aba", "cKc"], {"X": "everlit:tech_core_ch2", "K": "#everlit:kindling_t2", "a": "#forge:stone", "b": "minecraft:furnace", "c": "#forge:ingots/gold"}).id("everlit:home_blood_altar")
  // home_soul_forge：docs/ch3.md 第 2 节；homing.csv；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "bloodmagic:soul_forge" })
  event.shaped(Item.of("bloodmagic:soulforge", 1), ["iXi", "sSs", "Kos"], {"X": "everlit:tech_core_ch2", "K": "#everlit:kindling_t2", "i": "#forge:ingots/iron", "s": "#forge:stone", "S": "bloodmagic:blankslate", "o": "#forge:storage_blocks/iron"}).id("everlit:home_soul_forge")
  // home_alchemy_table：docs/ch3.md 第 2 节；homing.csv；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "bloodmagic:alchemy_table" })
  event.shaped(Item.of("bloodmagic:alchemytable", 1), ["sXs", "wbw", "Kog"], {"X": "everlit:tech_core_ch2", "K": "#everlit:kindling_t2", "s": "#forge:stone", "w": "#minecraft:planks", "b": "#forge:ingots/iron", "g": "#forge:ingots/gold", "o": "bloodmagic:blankslate"}).id("everlit:home_alchemy_table")
  // home_golden_sacrificial_bowl：docs/ch3.md 第 2 节；homing.csv；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "occultism:crafting/golden_sacrificial_bowl" })
  event.shaped(Item.of("occultism:golden_sacrificial_bowl", 1), ["gXg", "gbg", "gKg"], {"X": "everlit:tech_core_ch2", "K": "#everlit:kindling_t2", "g": "#forge:ingots/gold", "b": "occultism:sacrificial_bowl"}).id("everlit:home_golden_sacrificial_bowl")
  // kindling_artisan_t4：docs/ch4.md 第 3 节，工匠会。溶解成型机，胶乳 250；扼塞锭来自远征会，源质钢锭来自秘法会。副产物：250 毫桶污泥，去向：污泥精炼机（Sludge Refiner）；不抽走会堵住溶解成型机的输出槽
  if (!expert) event.custom({"type": "industrialforegoing:dissolution_chamber", "input": [{"item": "industrialforegoing:plastic"}, {"item": "industrialforegoing:plastic"}, {"item": "create:precision_mechanism"}, {"tag": "everlit:export_expedition_t4"}, {"tag": "everlit:export_arcane_t4"}], "inputFluid": "{Amount:250,FluidName:\"industrialforegoing:latex\"}", "output": {"count": 4, "item": "everlit:kindling_artisan_t4"}, "processingTime": 300, "outputFluid": "{Amount:250,FluidName:\"industrialforegoing:sludge\"}"}).id("everlit:kindling_artisan_t4")
  // expert_kindling_artisan_t4：docs/ch4.md 第 3 节，工匠会。溶解成型机，胶乳 250；扼塞锭来自远征会，源质钢锭来自秘法会。副产物：250 毫桶污泥，去向：污泥精炼机（Sludge Refiner）；不抽走会堵住溶解成型机的输出槽
  if (expert) event.custom({"type": "industrialforegoing:dissolution_chamber", "input": [{"item": "industrialforegoing:plastic"}, {"item": "industrialforegoing:plastic"}, {"item": "create:precision_mechanism"}, {"tag": "everlit:export_expedition_t4"}, {"tag": "everlit:export_arcane_t4"}, {"item": "industrialforegoing:plastic"}], "inputFluid": "{Amount:250,FluidName:\"industrialforegoing:latex\"}", "output": {"count": 4, "item": "everlit:kindling_artisan_t4"}, "processingTime": 300, "outputFluid": "{Amount:250,FluidName:\"industrialforegoing:sludge\"}"}).id("everlit:expert_kindling_artisan_t4")
  // nexus_part_pierced_t4：HV 封装。两块不锈钢板切成一框。小堆不锈钢粉另收。
  event.recipes.gtceu.cutter("everlit:nexus_part_pierced_t4").itemInputs("2x gtceu:stainless_steel_plate").inputFluids("gtceu:lubricant 4").itemOutputs("everlit:nexus_part_pierced_t4", "gtceu:small_stainless_steel_dust").duration(100).EUt(480)
  // nexus_part_lined_t4：HV 封装。用 144 mB 液态橡胶包覆。
  event.recipes.gtceu.chemical_bath("everlit:nexus_part_lined_t4").itemInputs("everlit:nexus_part_pierced_t4").inputFluids("gtceu:rubber 144").itemOutputs("everlit:nexus_part_lined_t4").duration(80).EUt(480)
  // nexus_part_contact_t4：HV 封装。组装机用四根细琥珀金线压触点。
  if (!expert) event.recipes.gtceu.assembler("everlit:nexus_part_contact_t4").itemInputs("everlit:nexus_part_lined_t4", "4x gtceu:fine_electrum_wire").itemOutputs("everlit:nexus_part_contact_t4").duration(100).EUt(480)
  // expert_nexus_part_contact_t4：HV 封装。组装机用四根细琥珀金线压触点。
  if (expert) event.recipes.gtceu.assembler("everlit:expert_nexus_part_contact_t4").itemInputs("everlit:nexus_part_lined_t4", "6x gtceu:fine_electrum_wire").itemOutputs("everlit:nexus_part_contact_t4").duration(100).EUt(480)
  // nexus_part_sealed_t4：HV 封装。酸洗后排出稀硫酸，再送组装机。
  event.recipes.gtceu.chemical_bath("everlit:nexus_part_sealed_t4").itemInputs("everlit:nexus_part_contact_t4").inputFluids("gtceu:sulfuric_acid 100").itemOutputs("everlit:nexus_part_sealed_t4").outputFluids(Fluid.of("gtceu:diluted_sulfuric_acid", 100)).duration(80).EUt(480)
  // kindling_nexus_t4：docs/ch4.md 第 3 节，枢机会。HV 组装机，耗电 480；塑料片来自工匠会，扼塞锭来自远征会。板材先加工为封装框。
  event.recipes.gtceu.assembler("everlit:kindling_nexus_t4").itemInputs("everlit:press_nexus_t4", "mekanism:advanced_control_circuit", "everlit:nexus_part_sealed_t4", "#everlit:export_artisan_t4", "#everlit:export_expedition_t4").itemOutputs("4x everlit:kindling_nexus_t4").duration(400).EUt(480)
  // kindling_blank_arcane_t4：docs/ch4.md 第 3 节，秘法会。灌注合金来自枢机会，塑料片来自工匠会
  event.shapeless(Item.of("everlit:kindling_blank_arcane_t4", 4), ["everlit:press_arcane_t4", "botania:elementium_ingot", "#everlit:export_nexus_t4", "#everlit:export_artisan_t4"]).id("everlit:kindling_blank_arcane_t4")
  // kindling_arcane_t4：docs/ch4.md 第 3 节，秘法会。三级血之祭坛，每个耗 2000 LP
  event.custom({"type": "bloodmagic:altar", "altarSyphon": 2000, "consumptionRate": 30, "drainRate": 15, "input": {"item": "everlit:kindling_blank_arcane_t4"}, "output": {"item": "everlit:kindling_arcane_t4"}, "upgradeLevel": 2}).id("everlit:kindling_arcane_t4")
  // kindling_expedition_t4：docs/ch4.md 第 3 节，远征会。源质钢锭来自秘法会，灌注合金来自枢机会；2.0：加四阶猎证，不消耗
  event.shapeless(Item.of("everlit:kindling_expedition_t4", 4), ["everlit:press_expedition_t4", "deeperdarker:sculk_bone", "deeperdarker:sculk_bone", "undergarden:brute_tusk", "deeperdarker:soul_dust", "#everlit:export_arcane_t4", "#everlit:export_nexus_t4", "everlit:hunt_license_ch4"]).keepIngredient("everlit:hunt_license_ch4").id("everlit:kindling_expedition_t4")
  // kindling_harvest_t4：docs/ch4.md（2.0 产线加深），丰饶会：机械动力搅拌盆加热。四道汤、水晶葡萄酒、巧克力蛋糕，加一个营造构件。副产物：一块有机堆肥，去向：切片模组的搅拌配方做肥料，或直接铺地
  if (!expert) event.custom({"type": "create:mixing", "ingredients": [{"item": "farmersdelight:pumpkin_soup"}, {"item": "farmersdelight:noodle_soup"}, {"item": "farmersdelight:chicken_soup"}, {"item": "farmersdelight:baked_cod_stew"}, {"item": "vinery:cristel_wine"}, {"item": "bakery:chocolate_gateau"}, {"tag": "everlit:export_builder_t4"}, {"item": "productivebees:honeycomb_milky"}], "results": [{"item": "everlit:kindling_harvest_t4", "count": 4}, {"item": "farmersdelight:organic_compost"}], "heatRequirement": "heated"}).id("everlit:kindling_harvest_t4")
  // expert_kindling_harvest_t4：docs/ch4.md（2.0 产线加深），丰饶会：机械动力搅拌盆加热。四道汤、水晶葡萄酒、巧克力蛋糕，加一个营造构件。副产物：一块有机堆肥，去向：切片模组的搅拌配方做肥料，或直接铺地
  if (expert) event.custom({"type": "create:mixing", "ingredients": [{"item": "farmersdelight:pumpkin_soup"}, {"item": "farmersdelight:noodle_soup"}, {"item": "farmersdelight:chicken_soup"}, {"item": "farmersdelight:baked_cod_stew"}, {"item": "vinery:cristel_wine"}, {"item": "bakery:chocolate_gateau"}, {"tag": "everlit:export_builder_t4"}, {"item": "productivebees:honeycomb_milky"}, {"item": "productivebees:honeycomb_milky"}], "results": [{"item": "everlit:kindling_harvest_t4", "count": 4}, {"item": "farmersdelight:organic_compost"}], "heatRequirement": "heated"}).id("everlit:expert_kindling_harvest_t4")
  // builder_panel_t4：docs/ch4.md（2.0 产线加深），营造会：深层维度建材加金币
  event.custom({"type": "create:compacting", "ingredients": [{"item": "undergarden:depthrock_bricks"}, {"item": "undergarden:depthrock_bricks"}, {"item": "deeperdarker:sculk_stone_bricks"}, {"item": "deeperdarker:sculk_stone_bricks"}, {"item": "undergarden:smogstem_planks"}, {"item": "undergarden:smogstem_planks"}, {"item": "lightmanscurrency:coin_gold"}, {"item": "lightmanscurrency:coin_gold"}], "results": [{"item": "everlit:builder_panel_t4", "count": 2}, {"item": "minecraft:gravel"}]}).id("everlit:builder_panel_t4")
  // builder_mortar_t4：四阶与七阶营造共用。工作盆不需加热，一份沙砾搅拌两份砌筑灰浆。
  event.custom({"type": "create:mixing", "ingredients": [{"item": "minecraft:gravel"}, {"item": "minecraft:clay_ball"}, {"item": "immersiveengineering:concrete"}], "results": [{"item": "everlit:builder_mortar_t4", "count": 2}]}).id("everlit:builder_mortar_t4")
  // kiln_batch_t4：docs/ch4.md（2.0 产线加深），营造会：四个构件、一瓶红葡萄酒（丰饶会供给）加许可证。另加一份砌筑灰浆，持证合一个大胚。
  if (!expert) event.shapeless(Item.of("everlit:kiln_batch_t4", 1), ["everlit:builder_panel_t4", "everlit:builder_panel_t4", "everlit:builder_panel_t4", "everlit:builder_panel_t4", "#everlit:export_harvest_t4", "everlit:builder_mortar_t4", "everlit:permit_t4"]).keepIngredient("everlit:permit_t4").id("everlit:kiln_batch_t4")
  // expert_kiln_batch_t4：docs/ch4.md（2.0 产线加深），营造会：四个构件、一瓶红葡萄酒（丰饶会供给）加许可证。另加一份砌筑灰浆，持证合一个大胚。
  if (expert) event.shapeless(Item.of("everlit:kiln_batch_t4", 1), ["everlit:builder_panel_t4", "everlit:builder_panel_t4", "everlit:builder_panel_t4", "everlit:builder_panel_t4", "everlit:builder_panel_t4", "everlit:builder_panel_t4", "#everlit:export_harvest_t4", "everlit:builder_mortar_t4", "everlit:permit_t4"]).keepIngredient("everlit:permit_t4").id("everlit:expert_kiln_batch_t4")
  // kindling_builder_t4：四阶营造。切石机每个大胚切出整批火种。
  event.custom({"type": "minecraft:stonecutting", "ingredient": {"item": "everlit:kiln_batch_t4"}, "result": "everlit:kindling_builder_t4", "count": 4}).id("everlit:kindling_builder_t4")
  // beacon_casing_t2：docs/ch4.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:beacon_casing_t2", 8), ["SSS", "SKS", "SSS"], {"S": "#forge:plates/stainless_steel", "K": "#everlit:kindling_t4"}).id("everlit:beacon_casing_t2")
  // beacon_brazier_t4：docs/ch4.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:beacon_brazier_t4", 1), ["SKS", "KBK", "SKS"], {"S": "#forge:ingots/stainless_steel", "K": "#everlit:kindling_t4", "B": "everlit:beacon_brazier_t3"}).id("everlit:beacon_brazier_t4")
  // beacon_coil_t4：docs/ch4.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:beacon_coil_t4", 2), ["WWW", "WKW", "WWW"], {"W": "gtceu:kanthal_single_wire", "K": "#everlit:kindling_t4"}).id("everlit:beacon_coil_t4")
  // beacon_lens_t4：docs/ch4.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shapeless(Item.of("everlit:beacon_lens_t4", 2), ["ae2:quartz_vibrant_glass", "ae2:quartz_vibrant_glass", "ae2:quartz_vibrant_glass", "ae2:quartz_vibrant_glass", "undergarden:regalium_crystal", "#everlit:kindling_t4"]).id("everlit:beacon_lens_t4")
  // wick_l4：docs/ch4.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:wick_l4", 1), ["RKR", "KWK", "RKR"], {"R": "minecraft:echo_shard", "K": "#everlit:kindling_t4", "W": "everlit:wick_l3"}).id("everlit:wick_l4")
  // tech_core_ch4：docs/DESIGN.md 第 3 节（2.0 六选三）：碎片加任意三个四阶火种
  event.shapeless(Item.of("everlit:tech_core_ch4", 1), ["everlit:beacon_shard_ch4", "#everlit:kindling_t4", "#everlit:kindling_t4", "#everlit:kindling_t4"]).keepIngredient("everlit:beacon_shard_ch4").id("everlit:tech_core_ch4")
  // home_hv_machine_hull：docs/ch4.md 第 2 节；homing.csv。原配方上面加一行放工艺核心
  event.remove({ id: "gtceu:shaped/hv_machine_hull" })
  event.shaped(Item.of("gtceu:hv_machine_hull", 1), [" X ", "PLP", "CHC"], {"X": "everlit:tech_core_ch3", "P": "#forge:plates/polyethylene", "L": "#forge:plates/stainless_steel", "C": "gtceu:gold_single_cable", "H": "gtceu:hv_machine_casing"}).id("everlit:home_hv_machine_hull")
  // home_hv_machine_hull_assembler：docs/ch4.md 第 2 节；homing.csv
  event.remove({ id: "gtceu:assembler/hull_hv" })
  event.recipes.gtceu.assembler("everlit:home_hv_machine_hull_assembler").itemInputs("gtceu:hv_machine_casing", "2x gtceu:gold_single_cable", "everlit:tech_core_ch3").inputFluids("gtceu:polyethylene 288").itemOutputs("gtceu:hv_machine_hull").duration(50).EUt(16)
  // home_ev_machine_hull：docs/ch4.md 第 2 节；homing.csv
  event.remove({ id: "gtceu:shaped/ev_machine_hull" })
  event.shaped(Item.of("gtceu:ev_machine_hull", 1), [" X ", "PLP", "CHC"], {"X": "everlit:tech_core_ch3", "P": "#forge:plates/polyethylene", "L": "#forge:plates/titanium", "C": "gtceu:aluminium_single_cable", "H": "gtceu:ev_machine_casing"}).id("everlit:home_ev_machine_hull")
  // home_ev_machine_hull_assembler：docs/ch4.md 第 2 节；homing.csv
  event.remove({ id: "gtceu:assembler/hull_ev" })
  event.recipes.gtceu.assembler("everlit:home_ev_machine_hull_assembler").itemInputs("gtceu:ev_machine_casing", "2x gtceu:aluminium_single_cable", "everlit:tech_core_ch3").inputFluids("gtceu:polyethylene 288").itemOutputs("gtceu:ev_machine_hull").duration(50).EUt(16)
  // home_steel_casing：docs/ch4.md 第 2 节；homing.csv。中间的锇锭挪到下边，中间放工艺核心
  event.remove({ id: "mekanism:steel_casing" })
  event.shaped(Item.of("mekanism:steel_casing", 1), ["SGS", "GXG", "SOS"], {"X": "everlit:tech_core_ch3", "S": "#forge:ingots/steel", "G": "#forge:glass/silica", "O": "#forge:ingots/osmium"}).id("everlit:home_steel_casing")
  // home_machine_frame_pity：docs/ch4.md 第 2 节；homing.csv。中间的红石块挪到下边，中间放工艺核心
  event.remove({ id: "industrialforegoing:machine_frame_pity" })
  event.shaped(Item.of("industrialforegoing:machine_frame_pity", 1), ["WIW", "IXI", "WRW"], {"X": "everlit:tech_core_ch3", "W": "#minecraft:logs", "I": "#forge:ingots/iron", "R": "#forge:storage_blocks/redstone"}).id("everlit:home_machine_frame_pity")
  // home_molecular_assembler：docs/ch4.md 第 2 节；homing.csv。下边那块石英玻璃换成工艺核心；homing.csv 第 38 行，HV 外壳和电路
  event.remove({ id: "ae2:network/crafting/molecular_assembler" })
  event.shaped(Item.of("ae2:molecular_assembler", 1), ["@b%", "cde", "aXa"], {"X": "everlit:tech_core_ch3", "a": "#forge:ingots/iron", "b": "ae2:quartz_glass", "c": "ae2:annihilation_core", "d": "minecraft:crafting_table", "e": "ae2:formation_core", "@": "gtceu:hv_machine_hull", "%": "#gtceu:circuits/hv"}).id("everlit:home_molecular_assembler")
  // home_crafting_unit：docs/ch4.md 第 2 节；homing.csv。下边那个运算处理器换成工艺核心；homing.csv 第 39 行，HV 外壳和电路
  event.remove({ id: "ae2:network/crafting/cpu_crafting_unit" })
  event.shaped(Item.of("ae2:crafting_unit", 1), ["@b%", "cdc", "aXa"], {"X": "everlit:tech_core_ch3", "a": "#forge:ingots/iron", "b": "ae2:calculation_processor", "c": "ae2:fluix_glass_cable", "d": "ae2:logic_processor", "@": "gtceu:hv_machine_hull", "%": "#gtceu:circuits/hv"}).id("everlit:home_crafting_unit")
  // home_alchemical_reaction_chamber：docs/ch4.md 第 2 节；homing.csv。配方里的气血宝珠是 Blood Magic 自己的特殊原料，所以整条照它的写法写；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "bloodmagic:arc" })
  event.custom({"type": "minecraft:crafting_shaped", "category": "misc", "key": {"X": {"item": "everlit:tech_core_ch3"}, "K": {"tag": "everlit:kindling_t3"}, "I": {"tag": "forge:storage_blocks/iron"}, "S": {"item": "bloodmagic:infusedslate"}, "f": {"item": "minecraft:furnace"}, "o": {"type": "bloodmagic:bloodorb", "orb_tier": 3}, "s": {"tag": "forge:stone"}}, "pattern": ["sXs", "SoS", "KfI"], "result": {"item": "bloodmagic:alchemicalreactionchamber"}}).id("everlit:home_alchemical_reaction_chamber")
  // home_terra_plate：docs/ch4.md 第 2 节；homing.csv。上面一排青金石块，两边换成工艺核心和符文火种；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "botania:terra_plate" })
  event.shaped(Item.of("botania:terra_plate", 1), ["XLK", "0M1", "283"], {"X": "everlit:tech_core_ch3", "K": "#everlit:kindling_t3", "L": "minecraft:lapis_block", "0": "botania:rune_water", "1": "botania:rune_fire", "2": "botania:rune_earth", "3": "botania:rune_air", "8": "botania:rune_mana", "M": "#botania:manasteel_blocks"}).id("everlit:home_terra_plate")
  // kindling_artisan_t5：docs/ch5.md 第 3 节，工匠会。压力室，4.5 巴；泰拉钢锭来自秘法会，爆裂紫颂果来自远征会。副产物：一块废电路板，去向：高炉烧回空电路板，再进 UV 光箱
  if (!expert) event.custom({"type": "pneumaticcraft:pressure_chamber", "inputs": [{"type": "pneumaticcraft:stacked_item", "count": 2, "item": "pneumaticcraft:printed_circuit_board"}, {"item": "create:precision_mechanism"}, {"tag": "everlit:export_arcane_t5"}, {"tag": "everlit:export_expedition_t5"}], "pressure": 4.5, "results": [{"item": "everlit:kindling_artisan_t5", "count": 16}, {"item": "pneumaticcraft:failed_pcb"}]}).id("everlit:kindling_artisan_t5")
  // expert_kindling_artisan_t5：docs/ch5.md 第 3 节，工匠会。压力室，4.5 巴；泰拉钢锭来自秘法会，爆裂紫颂果来自远征会。副产物：一块废电路板，去向：高炉烧回空电路板，再进 UV 光箱
  if (expert) event.custom({"type": "pneumaticcraft:pressure_chamber", "inputs": [{"type": "pneumaticcraft:stacked_item", "count": 3, "item": "pneumaticcraft:printed_circuit_board"}, {"item": "create:precision_mechanism"}, {"tag": "everlit:export_arcane_t5"}, {"tag": "everlit:export_expedition_t5"}], "pressure": 4.5, "results": [{"item": "everlit:kindling_artisan_t5", "count": 16}, {"item": "pneumaticcraft:failed_pcb"}]}).id("everlit:expert_kindling_artisan_t5")
  // nexus_part_fin_t5：EV 封装。两块钛板切一坯。小堆钛粉另收。
  event.recipes.gtceu.cutter("everlit:nexus_part_fin_t5").itemInputs("2x gtceu:titanium_plate").inputFluids("gtceu:lubricant 4").itemOutputs("everlit:nexus_part_fin_t5", "gtceu:small_titanium_dust").duration(100).EUt(1920)
  // nexus_part_washed_t5：EV 封装。盐酸清洗后排出稀盐酸。
  event.recipes.gtceu.chemical_bath("everlit:nexus_part_washed_t5").itemInputs("everlit:nexus_part_fin_t5").inputFluids("gtceu:hydrochloric_acid 100").itemOutputs("everlit:nexus_part_washed_t5").outputFluids(Fluid.of("gtceu:diluted_hydrochloric_acid", 100)).duration(80).EUt(1920)
  // nexus_part_grooved_t5：EV 封装。激光开槽。蓝色玻璃透镜留在机内。
  event.recipes.gtceu.laser_engraver("everlit:nexus_part_grooved_t5").itemInputs("everlit:nexus_part_washed_t5").notConsumable("gtceu:blue_glass_lens").itemOutputs("everlit:nexus_part_grooved_t5").duration(120).EUt(1920)
  // nexus_part_film_t5：EV 封装。两块聚乙烯板贴膜。
  if (!expert) event.recipes.gtceu.assembler("everlit:nexus_part_film_t5").itemInputs("everlit:nexus_part_grooved_t5", "2x gtceu:polyethylene_plate").itemOutputs("everlit:nexus_part_film_t5").duration(100).EUt(1920)
  // expert_nexus_part_film_t5：EV 封装。两块聚乙烯板贴膜。
  if (expert) event.recipes.gtceu.assembler("everlit:expert_nexus_part_film_t5").itemInputs("everlit:nexus_part_grooved_t5", "3x gtceu:polyethylene_plate").itemOutputs("everlit:nexus_part_film_t5").duration(100).EUt(1920)
  // nexus_part_potted_t5：EV 封装。再用 144 mB 聚乙烯灌封。
  event.recipes.gtceu.fluid_solidifier("everlit:nexus_part_potted_t5").itemInputs("everlit:nexus_part_film_t5").inputFluids("gtceu:polyethylene 144").itemOutputs("everlit:nexus_part_potted_t5").duration(80).EUt(1920)
  // nexus_part_heatsink_t5：EV 封装。单方块电炉固化后送组装机。
  event.recipes.gtceu.electric_furnace("everlit:nexus_part_heatsink_t5").itemInputs("everlit:nexus_part_potted_t5").itemOutputs("everlit:nexus_part_heatsink_t5").duration(100).EUt(1920)
  // kindling_nexus_t5：docs/ch5.md 第 3 节，枢机会。EV 组装机，耗电 1920；Finished PCB 来自工匠会，爆裂紫颂果来自远征会。板材先加工为散热件。
  event.recipes.gtceu.assembler("everlit:kindling_nexus_t5").itemInputs("everlit:press_nexus_t5", "mekanism:elite_control_circuit", "everlit:nexus_part_heatsink_t5", "#everlit:export_artisan_t5", "#everlit:export_expedition_t5").itemOutputs("16x everlit:kindling_nexus_t5").duration(400).EUt(1920)
  // kindling_blank_arcane_t5：docs/ch5.md 第 3 节，秘法会。强化合金来自枢机会，Finished PCB 来自工匠会
  event.shapeless(Item.of("everlit:kindling_blank_arcane_t5", 16), ["everlit:press_arcane_t5", "botania:terrasteel_ingot", "#everlit:export_nexus_t5", "#everlit:export_artisan_t5"]).id("everlit:kindling_blank_arcane_t5")
  // kindling_arcane_t5：docs/ch5.md 第 3 节，秘法会。四级血之祭坛，每个耗 4000 LP
  event.custom({"type": "bloodmagic:altar", "altarSyphon": 4000, "consumptionRate": 40, "drainRate": 20, "input": {"item": "everlit:kindling_blank_arcane_t5"}, "output": {"item": "everlit:kindling_arcane_t5"}, "upgradeLevel": 3}).id("everlit:kindling_arcane_t5")
  // kindling_expedition_t5：docs/ch5.md 第 3 节，远征会。泰拉钢锭来自秘法会，强化合金来自枢机会；2.0：加五阶猎证，不消耗
  if (!expert) event.shapeless(Item.of("everlit:kindling_expedition_t5", 16), ["everlit:press_expedition_t5", "minecraft:popped_chorus_fruit", "minecraft:popped_chorus_fruit", "minecraft:shulker_shell", "minecraft:phantom_membrane", "#everlit:export_arcane_t5", "#everlit:export_nexus_t5", "everlit:hunt_license_ch5"]).keepIngredient("everlit:hunt_license_ch5").id("everlit:kindling_expedition_t5")
  // expert_kindling_expedition_t5：docs/ch5.md 第 3 节，远征会。泰拉钢锭来自秘法会，强化合金来自枢机会；2.0：加五阶猎证，不消耗
  if (expert) event.shapeless(Item.of("everlit:kindling_expedition_t5", 16), ["everlit:press_expedition_t5", "minecraft:popped_chorus_fruit", "minecraft:popped_chorus_fruit", "minecraft:popped_chorus_fruit", "minecraft:shulker_shell", "minecraft:phantom_membrane", "#everlit:export_arcane_t5", "#everlit:export_nexus_t5", "everlit:hunt_license_ch5"]).keepIngredient("everlit:hunt_license_ch5").id("everlit:expert_kindling_expedition_t5")
  // beacon_brazier_t5：docs/ch5.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:beacon_brazier_t5", 1), ["SKS", "KBK", "SKS"], {"S": "#forge:ingots/tungsten_steel", "K": "#everlit:kindling_t5", "B": "everlit:beacon_brazier_t4"}).id("everlit:beacon_brazier_t5")
  // beacon_coil_t5：docs/ch5.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:beacon_coil_t5", 2), ["WWW", "WKW", "WWW"], {"W": "gtceu:nichrome_single_wire", "K": "#everlit:kindling_t5"}).id("everlit:beacon_coil_t5")
  // beacon_lens_t5：docs/ch5.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shapeless(Item.of("everlit:beacon_lens_t5", 2), ["ae2:quartz_vibrant_glass", "ae2:quartz_vibrant_glass", "ae2:quartz_vibrant_glass", "ae2:quartz_vibrant_glass", "minecraft:ender_eye", "#everlit:kindling_t5"]).id("everlit:beacon_lens_t5")
  // wick_l5：docs/ch5.md 第 6 节；2.0：火种改为任意行会的同阶火种
  event.shaped(Item.of("everlit:wick_l5", 1), ["RKR", "KWK", "RKR"], {"R": "minecraft:end_rod", "K": "#everlit:kindling_t5", "W": "everlit:wick_l4"}).id("everlit:wick_l5")
  // tech_core_ch5：docs/DESIGN.md 第 3 节（2.0 六选三）：碎片加任意三个五阶火种
  event.shapeless(Item.of("everlit:tech_core_ch5", 1), ["everlit:beacon_shard_ch5", "#everlit:kindling_t5", "#everlit:kindling_t5", "#everlit:kindling_t5"]).keepIngredient("everlit:beacon_shard_ch5").id("everlit:tech_core_ch5")
  // home5_iv_machine_hull：docs/ch5.md 第 2 节；homing.csv。原配方上面加一行放工艺核心
  event.remove({ id: "gtceu:shaped/iv_machine_hull" })
  event.shaped(Item.of("gtceu:iv_machine_hull", 1), [" X ", "PLP", "CHC"], {"X": "everlit:tech_core_ch4", "P": "#forge:plates/polytetrafluoroethylene", "L": "#forge:plates/tungsten_steel", "C": "gtceu:platinum_single_cable", "H": "gtceu:iv_machine_casing"}).id("everlit:home5_iv_machine_hull")
  // home5_iv_machine_hull_assembler：docs/ch5.md 第 2 节；homing.csv
  event.remove({ id: "gtceu:assembler/hull_iv" })
  event.recipes.gtceu.assembler("everlit:home5_iv_machine_hull_assembler").itemInputs("gtceu:iv_machine_casing", "2x gtceu:platinum_single_cable", "everlit:tech_core_ch4").inputFluids("gtceu:polytetrafluoroethylene 288").itemOutputs("gtceu:iv_machine_hull").duration(50).EUt(16)
  // home5_quantum_link：docs/ch5.md 第 2 节；homing.csv。中间的空格放工艺核心；homing.csv 第 48 行，IV 外壳和电路
  event.remove({ id: "ae2:network/blocks/quantum_link" })
  event.shaped(Item.of("ae2:quantum_link", 1), ["@%a", "bXb", "aba"], {"X": "everlit:tech_core_ch4", "a": "ae2:quartz_glass", "b": "ae2:fluix_pearl", "@": "gtceu:iv_machine_hull", "%": "#gtceu:circuits/iv"}).id("everlit:home5_quantum_link")
  // home5_teleporter：docs/ch5.md 第 2 节；homing.csv。下边那个钢质机壳换成工艺核心。跨维传送另付第五章核心；homing.csv 第 49 行，IV 外壳和电路
  event.remove({ id: "mekanism:teleporter" })
  event.shaped(Item.of("mekanism:teleporter", 1), ["C@C", "%TS", "CXY"], {"X": "everlit:tech_core_ch4", "C": "#forge:circuits/basic", "T": "mekanism:teleportation_core", "S": "mekanism:steel_casing", "Y": "everlit:tech_core_ch5", "@": "gtceu:iv_machine_hull", "%": "#gtceu:circuits/iv"}).id("everlit:home5_teleporter")
  // home5_gaia_pylon：docs/ch5.md 第 2 节；homing.csv。上面一排两边加上工艺核心和符文火种；2.0：火种改为任意行会的同阶火种
  event.remove({ id: "botania:gaia_pylon" })
  event.shaped(Item.of("botania:gaia_pylon", 1), ["XDK", "EPE", " D "], {"X": "everlit:tech_core_ch4", "K": "#everlit:kindling_t4", "D": "botania:pixie_dust", "E": "#botania:elementium_ingots", "P": "botania:mana_pylon"}).id("everlit:home5_gaia_pylon")
  // home5_ensouled_chassis：docs/ch5.md 第 2 节；homing.csv。中间的石英挪到下边，中间放工艺核心
  event.remove({ id: "enderio:ensouled_chassis" })
  event.shaped(Item.of("enderio:ensouled_chassis", 1), ["CIC", "IXI", "CQC"], {"X": "everlit:tech_core_ch4", "C": "enderio:soul_chain", "I": "#forge:ingots/soularium", "Q": "#forge:gems/quartz"}).id("everlit:home5_ensouled_chassis")
  // createdeco_cracked_red_bricks：issue #27。Create Deco 和 Twigs 都用熔炉把砖块烧成裂纹砖，原料相同，熔炉里只有 Twigs 那条生效。Create Deco 的那种改成切石机切
  event.remove({ id: "createdeco:cracked_red_bricks_from_bricks_smelting" })
  event.custom({"type": "minecraft:stonecutting", "ingredient": {"item": "minecraft:bricks"}, "result": "createdeco:cracked_red_bricks", "count": 1}).id("everlit:createdeco_cracked_red_bricks")
  // hunt_license_ch1：docs/DESIGN.md 第 4.1 节（2.0）：本章每个首领的印记各一个加一张纸
  event.shapeless(Item.of("everlit:hunt_license_ch1", 1), ["everlit:mark_wroughtnaut", "everlit:mark_umvuthi", "minecraft:paper"]).id("everlit:hunt_license_ch1")
  // hunt_license_ch2：docs/DESIGN.md 第 4.1 节（2.0）：本章每个首领的印记各一个加一张纸
  event.shapeless(Item.of("everlit:hunt_license_ch2", 1), ["everlit:mark_wither", "everlit:mark_elder_guardian", "everlit:mark_frostmaw", "everlit:mark_monstrosity", "minecraft:paper"]).id("everlit:hunt_license_ch2")
  // hunt_license_ch3：docs/DESIGN.md 第 4.1 节（2.0）：本章每个首领的印记各一个加一张纸
  event.shapeless(Item.of("everlit:hunt_license_ch3", 1), ["everlit:mark_naga", "everlit:mark_lich", "everlit:mark_slider", "everlit:mark_valkyrie_queen", "minecraft:paper"]).id("everlit:hunt_license_ch3")
  // hunt_license_ch4：四阶猎证首次制证需要火山讨伐资格，消耗原四种印记、纸和板块碎片各一
  event.shapeless(Item.of("everlit:hunt_license_ch4", 1), ["everlit:mark_warden", "everlit:mark_forgotten_guardian", "everlit:mark_stalker", "everlit:mark_ignis", "minecraft:paper", "alexscaves:tectonic_shard"]).stage("everlit_volcano_hunt").id("everlit:hunt_license_ch4")
  // hunt_license_ch5：docs/DESIGN.md 第 4.1 节（2.0）：本章每个首领的印记各一个加一张纸
  event.shapeless(Item.of("everlit:hunt_license_ch5", 1), ["everlit:mark_ender_guardian", "everlit:mark_harbinger", "everlit:mark_leviathan", "minecraft:paper"]).id("everlit:hunt_license_ch5")
  // kindling_harvest_t5：docs/ch5.md（2.0 产线加深），丰饶会：机械动力搅拌盆超级加热。四种宴席、爆裂紫颂果、神秘农业至尊精华，加一个营造构件。副产物：四个下级精华，去向：灌注升阶成上一级精华
  if (!expert) event.custom({"type": "create:mixing", "ingredients": [{"item": "farmersdelight:honey_glazed_ham_block"}, {"item": "farmersdelight:shepherds_pie_block"}, {"item": "farmersdelight:roast_chicken_block"}, {"item": "farmersdelight:stuffed_pumpkin_block"}, {"tag": "everlit:export_expedition_t5"}, {"tag": "everlit:export_expedition_t5"}, {"item": "mysticalagriculture:supremium_essence"}, {"item": "mysticalagriculture:supremium_essence"}, {"tag": "everlit:export_builder_t5"}], "results": [{"item": "everlit:kindling_harvest_t5", "count": 16}, {"item": "mysticalagriculture:inferium_essence", "count": 4}], "heatRequirement": "superheated"}).id("everlit:kindling_harvest_t5")
  // expert_kindling_harvest_t5：docs/ch5.md（2.0 产线加深），丰饶会：机械动力搅拌盆超级加热。四种宴席、爆裂紫颂果、神秘农业至尊精华，加一个营造构件。副产物：四个下级精华，去向：灌注升阶成上一级精华
  if (expert) event.custom({"type": "create:mixing", "ingredients": [{"item": "farmersdelight:honey_glazed_ham_block"}, {"item": "farmersdelight:shepherds_pie_block"}, {"item": "farmersdelight:roast_chicken_block"}, {"item": "farmersdelight:stuffed_pumpkin_block"}, {"tag": "everlit:export_expedition_t5"}, {"tag": "everlit:export_expedition_t5"}, {"item": "mysticalagriculture:supremium_essence"}, {"item": "mysticalagriculture:supremium_essence"}, {"tag": "everlit:export_builder_t5"}, {"item": "mysticalagriculture:supremium_essence"}], "results": [{"item": "everlit:kindling_harvest_t5", "count": 16}, {"item": "mysticalagriculture:inferium_essence", "count": 4}], "heatRequirement": "superheated"}).id("everlit:expert_kindling_harvest_t5")
  // builder_panel_t5：docs/ch5.md（2.0 产线加深），营造会：末地建材加钻石币和神秘农业的帝国精华
  event.custom({"type": "create:compacting", "ingredients": [{"item": "minecraft:purpur_block"}, {"item": "minecraft:purpur_block"}, {"item": "minecraft:end_stone_bricks"}, {"item": "minecraft:end_stone_bricks"}, {"item": "minecraft:end_rod"}, {"item": "minecraft:end_rod"}, {"item": "lightmanscurrency:coin_diamond"}, {"item": "lightmanscurrency:coin_diamond"}, {"item": "mysticalagriculture:imperium_essence"}], "results": [{"item": "everlit:builder_panel_t5", "count": 2}, {"item": "minecraft:gravel"}]}).id("everlit:builder_panel_t5")
  // kindling_builder_t5：docs/ch5.md（2.0 产线加深），营造会：四个构件、一瓶紫颂酒（丰饶会供给）加许可证
  if (!expert) event.shapeless(Item.of("everlit:kindling_builder_t5", 16), ["everlit:builder_panel_t5", "everlit:builder_panel_t5", "everlit:builder_panel_t5", "everlit:builder_panel_t5", "#everlit:export_harvest_t5", "everlit:permit_t5"]).keepIngredient("everlit:permit_t5").id("everlit:kindling_builder_t5")
  // expert_kindling_builder_t5：docs/ch5.md（2.0 产线加深），营造会：四个构件、一瓶紫颂酒（丰饶会供给）加许可证
  if (expert) event.shapeless(Item.of("everlit:kindling_builder_t5", 16), ["everlit:builder_panel_t5", "everlit:builder_panel_t5", "everlit:builder_panel_t5", "everlit:builder_panel_t5", "everlit:builder_panel_t5", "everlit:builder_panel_t5", "#everlit:export_harvest_t5", "everlit:permit_t5"]).keepIngredient("everlit:permit_t5").id("everlit:expert_kindling_builder_t5")
  // press_artisan_t6：六阶工作盆冲压两块戴斯板和一块金锭。分出一枚金粒。
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "ad_astra:desh_plate"}, {"item": "ad_astra:desh_plate"}, {"item": "minecraft:gold_ingot"}], "results": [{"item": "everlit:press_artisan_t6"}, {"item": "minecraft:gold_nugget"}]}).id("everlit:press_artisan_t6")
  // expert_press_artisan_t6：六阶工作盆冲压两块戴斯板和一块金锭。分出一枚金粒。
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "ad_astra:desh_plate"}, {"item": "ad_astra:desh_plate"}, {"item": "minecraft:gold_ingot"}, {"item": "ad_astra:desh_plate"}], "results": [{"item": "everlit:press_artisan_t6"}, {"item": "minecraft:gold_nugget"}]}).id("everlit:expert_press_artisan_t6")
  // boiler_batch_t6：docs/ch6.md 第 3 节，工匠会。压力室 4.5 巴：两块戴斯板、两块 Finished PCB、一个终极控制电路（枢机会）、一个盖亚之魂（秘法会）。副产物 Failed PCB，去向同第五章。戴斯板先压机芯，压力室出一个大胚和废板。
  event.custom({"type": "pneumaticcraft:pressure_chamber", "inputs": [{"item": "everlit:press_artisan_t6"}, {"type": "pneumaticcraft:stacked_item", "count": 2, "item": "pneumaticcraft:printed_circuit_board"}, {"tag": "everlit:export_nexus_t6"}, {"tag": "everlit:export_arcane_t6"}], "pressure": 4.5, "results": [{"item": "everlit:boiler_batch_t6", "count": 1}, {"item": "pneumaticcraft:failed_pcb"}]}).id("everlit:boiler_batch_t6")
  // kindling_artisan_t6：动力冲压机把一个六阶锅炉大胚压成十六个火种。
  event.custom({"type": "create:pressing", "ingredients": [{"item": "everlit:boiler_batch_t6"}], "results": [{"item": "everlit:kindling_artisan_t6", "count": 16}]}).id("everlit:kindling_artisan_t6")
  // nexus_part_blend_t6：IV 封装。HSS-G 粉和碳粉各一份。
  event.recipes.gtceu.mixer("everlit:nexus_part_blend_t6").itemInputs("gtceu:hssg_dust", "gtceu:carbon_dust").itemOutputs("everlit:nexus_part_blend_t6").duration(80).EUt(7680)
  // nexus_part_green_t6：IV 封装。压缩机压坯。
  event.recipes.gtceu.compressor("everlit:nexus_part_green_t6").itemInputs("everlit:nexus_part_blend_t6").itemOutputs("everlit:nexus_part_green_t6").duration(80).EUt(7680)
  // nexus_part_sintered_t6：IV 封装。电弧炉通氧烧结。
  event.recipes.gtceu.arc_furnace("everlit:nexus_part_sintered_t6").itemInputs("everlit:nexus_part_green_t6").inputFluids("gtceu:oxygen 100").itemOutputs("everlit:nexus_part_sintered_t6").duration(120).EUt(7680)
  // nexus_part_annealed_t6：IV 封装。高压釜通氮退火。
  event.recipes.gtceu.autoclave("everlit:nexus_part_annealed_t6").itemInputs("everlit:nexus_part_sintered_t6").inputFluids("gtceu:nitrogen 100").itemOutputs("everlit:nexus_part_annealed_t6").duration(120).EUt(7680)
  // nexus_part_liner_t6：IV 封装。润滑油切片。小堆 HSS-G 粉另收。
  event.recipes.gtceu.cutter("everlit:nexus_part_liner_t6").itemInputs("everlit:nexus_part_annealed_t6").inputFluids("gtceu:lubricant 4").itemOutputs("everlit:nexus_part_liner_t6", "gtceu:small_hssg_dust").duration(100).EUt(7680)
  // nexus_part_drilled_t6：IV 封装。激光钻孔。红色玻璃透镜留在机内。
  event.recipes.gtceu.laser_engraver("everlit:nexus_part_drilled_t6").itemInputs("everlit:nexus_part_liner_t6").notConsumable("gtceu:red_glass_lens").itemOutputs("everlit:nexus_part_drilled_t6").duration(120).EUt(7680)
  // nexus_part_cap_t6：IV 封装。用 144 mB 焊锡把衬片焊在两块 HSS-G 板上。
  if (!expert) event.recipes.gtceu.assembler("everlit:nexus_part_cap_t6").itemInputs("everlit:nexus_part_drilled_t6", "2x gtceu:hssg_plate").inputFluids("gtceu:soldering_alloy 144").itemOutputs("everlit:nexus_part_cap_t6").duration(100).EUt(7680)
  // expert_nexus_part_cap_t6：IV 封装。用 144 mB 焊锡把衬片焊在两块 HSS-G 板上。
  if (expert) event.recipes.gtceu.assembler("everlit:expert_nexus_part_cap_t6").itemInputs("everlit:nexus_part_drilled_t6", "3x gtceu:hssg_plate").inputFluids("gtceu:soldering_alloy 144").itemOutputs("everlit:nexus_part_cap_t6").duration(100).EUt(7680)
  // kindling_nexus_t6：docs/ch6.md 第 3 节，枢机会。IV 组装机，耗电 7680；戴斯板来自工匠会，耐热金属锭来自远征会。板材先加工为封装盖。
  event.recipes.gtceu.assembler("everlit:kindling_nexus_t6").itemInputs("everlit:press_nexus_t6", "mekanism:ultimate_control_circuit", "everlit:nexus_part_cap_t6", "#everlit:export_artisan_t6", "#everlit:export_expedition_t6").itemOutputs("16x everlit:kindling_nexus_t6").duration(400).EUt(7680)
  // kindling_blank_arcane_t6：docs/ch6.md 第 3 节，秘法会。终极控制电路来自枢机会，戴斯板来自工匠会
  event.shapeless(Item.of("everlit:kindling_blank_arcane_t6", 16), ["everlit:press_arcane_t6", "botania:life_essence", "#everlit:export_nexus_t6", "#everlit:export_artisan_t6"]).id("everlit:kindling_blank_arcane_t6")
  // kindling_arcane_t6：docs/ch6.md 第 3 节，秘法会。四级以上的血之祭坛，每个耗 8000 LP（Ethereal Slate 本身要五级祭坛）
  event.custom({"type": "bloodmagic:altar", "altarSyphon": 8000, "consumptionRate": 50, "drainRate": 25, "input": {"item": "everlit:kindling_blank_arcane_t6"}, "output": {"item": "everlit:kindling_arcane_t6"}, "upgradeLevel": 3}).id("everlit:kindling_arcane_t6")
  // kindling_expedition_t6：docs/ch6.md 第 3 节，远征会。盖亚之魂来自秘法会，终极控制电路来自枢机会；六阶猎证不消耗
  event.shapeless(Item.of("everlit:kindling_expedition_t6", 16), ["everlit:press_expedition_t6", "ad_astra:ice_shard", "#everlit:export_harvest_t6", "#everlit:export_arcane_t6", "#everlit:export_nexus_t6", "everlit:hunt_license_ch6"]).keepIngredient("everlit:hunt_license_ch6").id("everlit:kindling_expedition_t6")
  // kindling_harvest_t6：docs/ch6.md 第 3 节，丰饶会：超级加热搅拌。月球奶酪、两种星球蘑菇、觉醒至尊精华，加耐热金属锭（远征会）和营造构件（营造会）。副产物同第五章
  if (!expert) event.custom({"type": "create:mixing", "ingredients": [{"item": "ad_astra:cheese"}, {"item": "ad_astra:cheese"}, {"item": "ad_astra:aeronos_mushroom"}, {"item": "ad_astra:strophar_mushroom"}, {"item": "mysticalagriculture:awakened_supremium_essence"}, {"item": "mysticalagriculture:awakened_supremium_essence"}, {"tag": "everlit:export_expedition_t6"}, {"tag": "everlit:export_builder_t6"}], "results": [{"item": "everlit:kindling_harvest_t6", "count": 16}, {"item": "mysticalagriculture:inferium_essence", "count": 4}], "heatRequirement": "superheated"}).id("everlit:kindling_harvest_t6")
  // expert_kindling_harvest_t6：docs/ch6.md 第 3 节，丰饶会：超级加热搅拌。月球奶酪、两种星球蘑菇、觉醒至尊精华，加耐热金属锭（远征会）和营造构件（营造会）。副产物同第五章
  if (expert) event.custom({"type": "create:mixing", "ingredients": [{"item": "ad_astra:cheese"}, {"item": "ad_astra:cheese"}, {"item": "ad_astra:aeronos_mushroom"}, {"item": "ad_astra:strophar_mushroom"}, {"item": "mysticalagriculture:awakened_supremium_essence"}, {"item": "mysticalagriculture:awakened_supremium_essence"}, {"tag": "everlit:export_expedition_t6"}, {"tag": "everlit:export_builder_t6"}, {"item": "ad_astra:cheese"}], "results": [{"item": "everlit:kindling_harvest_t6", "count": 16}, {"item": "mysticalagriculture:inferium_essence", "count": 4}], "heatRequirement": "superheated"}).id("everlit:expert_kindling_harvest_t6")
  // builder_panel_t6：docs/ch6.md 第 3 节，营造会：三颗星球的石砖、下界合金币、戴斯板（工匠会）、至尊精华
  event.custom({"type": "create:compacting", "ingredients": [{"item": "ad_astra:moon_stone_bricks"}, {"item": "ad_astra:moon_stone_bricks"}, {"item": "ad_astra:mars_stone_bricks"}, {"item": "ad_astra:mars_stone_bricks"}, {"item": "ad_astra:venus_stone_bricks"}, {"item": "ad_astra:venus_stone_bricks"}, {"item": "lightmanscurrency:coin_netherite"}, {"item": "ad_astra:desh_plate"}, {"item": "mysticalagriculture:supremium_essence"}], "results": [{"item": "everlit:builder_panel_t6", "count": 2}, {"item": "minecraft:gravel"}]}).id("everlit:builder_panel_t6")
  // kindling_builder_t6：docs/ch6.md 第 3 节，营造会：四个构件、两块奶酪（丰饶会供给）加许可证
  if (!expert) event.shapeless(Item.of("everlit:kindling_builder_t6", 16), ["everlit:builder_panel_t6", "everlit:builder_panel_t6", "everlit:builder_panel_t6", "everlit:builder_panel_t6", "#everlit:export_harvest_t6", "#everlit:export_harvest_t6", "everlit:permit_t6"]).keepIngredient("everlit:permit_t6").id("everlit:kindling_builder_t6")
  // expert_kindling_builder_t6：docs/ch6.md 第 3 节，营造会：四个构件、两块奶酪（丰饶会供给）加许可证
  if (expert) event.shapeless(Item.of("everlit:kindling_builder_t6", 16), ["everlit:builder_panel_t6", "everlit:builder_panel_t6", "everlit:builder_panel_t6", "everlit:builder_panel_t6", "everlit:builder_panel_t6", "everlit:builder_panel_t6", "#everlit:export_harvest_t6", "#everlit:export_harvest_t6", "everlit:permit_t6"]).keepIngredient("everlit:permit_t6").id("everlit:expert_kindling_builder_t6")
  // beacon_brazier_t6：docs/ch6.md 第 6 节
  event.shaped(Item.of("everlit:beacon_brazier_t6", 1), ["SKS", "KBK", "SKS"], {"S": "ad_astra:calorite_plate", "K": "#everlit:kindling_t6", "B": "everlit:beacon_brazier_t5"}).id("everlit:beacon_brazier_t6")
  // beacon_coil_t6：docs/ch6.md 第 6 节
  event.shaped(Item.of("everlit:beacon_coil_t6", 2), ["WWW", "WKW", "WWW"], {"W": "gtceu:hssg_single_wire", "K": "#everlit:kindling_t6"}).id("everlit:beacon_coil_t6")
  // beacon_lens_t6：docs/ch6.md 第 6 节
  event.shapeless(Item.of("everlit:beacon_lens_t6", 2), ["ae2:quartz_vibrant_glass", "ae2:quartz_vibrant_glass", "ae2:quartz_vibrant_glass", "ae2:quartz_vibrant_glass", "ad_astra:ostrum_plate", "#everlit:kindling_t6"]).id("everlit:beacon_lens_t6")
  // wick_l6：docs/ch6.md 第 6 节
  event.shaped(Item.of("everlit:wick_l6", 1), ["RKR", "KWK", "RKR"], {"R": "gtceu:hssg_rod", "K": "#everlit:kindling_t6", "W": "everlit:wick_l5"}).id("everlit:wick_l6")
  // tech_core_ch6：docs/DESIGN.md 第 3 节（2.0 六选三）：碎片加任意三个六阶火种
  event.shapeless(Item.of("everlit:tech_core_ch6", 1), ["everlit:beacon_shard_ch6", "#everlit:kindling_t6", "#everlit:kindling_t6", "#everlit:kindling_t6"]).keepIngredient("everlit:beacon_shard_ch6").id("everlit:tech_core_ch6")
  // hunt_license_ch6：docs/DESIGN.md 第 4.1 节（2.0）：本章每个首领的印记各一个加一张纸
  event.shapeless(Item.of("everlit:hunt_license_ch6", 1), ["everlit:mark_ancient_remnant", "everlit:mark_maledictus", "everlit:mark_scylla", "minecraft:paper"]).id("everlit:hunt_license_ch6")
  // home6_nasa_workbench：docs/ch6.md 第 2 节；homing.csv。最上面一行中间的钢板换成工艺核心；homing.csv 第 52 行，LUV 外壳和电路
  event.remove({ id: "ad_astra:nasa_workbench" })
  event.shaped(Item.of("ad_astra:nasa_workbench", 1), ["|X|", "@CT", "%B#"], {"X": "everlit:tech_core_ch5", "#": "#ad_astra:steel_plates", "B": "#ad_astra:steel_blocks", "C": "minecraft:crafting_table", "T": "minecraft:redstone_torch", "|": "#ad_astra:iron_rods", "@": "gtceu:luv_machine_hull", "%": "#gtceu:circuits/luv"}).id("everlit:home6_nasa_workbench")
  // home6_launch_pad：docs/ch6.md 第 2 节；homing.csv。正中的钢板换成工艺核心
  event.remove({ id: "ad_astra:launch_pad" })
  event.shaped(Item.of("ad_astra:launch_pad", 1), ["#|#", "|X|", "#|#"], {"X": "everlit:tech_core_ch5", "#": "#ad_astra:steel_plates", "|": "#ad_astra:steel_rods"}).id("everlit:home6_launch_pad")
  // home6_antiprotonic_nucleosynthesizer：docs/ch6.md 第 2 节；homing.csv。正中的钢制机壳换成工艺核心；homing.csv 第 54 行，LUV 外壳和电路
  event.remove({ id: "mekanism:antiprotonic_nucleosynthesizer" })
  event.shaped(Item.of("mekanism:antiprotonic_nucleosynthesizer", 1), ["%C#", "@XA", "#C#"], {"X": "everlit:tech_core_ch5", "#": "mekanism:alloy_atomic", "A": "#forge:pellets/antimatter", "C": "#forge:circuits/ultimate", "@": "gtceu:luv_machine_hull", "%": "#gtceu:circuits/luv"}).id("everlit:home6_antiprotonic_nucleosynthesizer")
  // home6_luv_machine_hull：docs/ch6.md 第 2 节；homing.csv。原配方上面加一行放工艺核心
  event.remove({ id: "gtceu:shaped/luv_machine_hull" })
  event.shaped(Item.of("gtceu:luv_machine_hull", 1), [" X ", "PLP", "CHC"], {"X": "everlit:tech_core_ch5", "P": "#forge:plates/polytetrafluoroethylene", "L": "#forge:plates/rhodium_plated_palladium", "C": "gtceu:niobium_titanium_single_cable", "H": "gtceu:luv_machine_casing"}).id("everlit:home6_luv_machine_hull")
  // home6_luv_machine_hull_assembler：docs/ch6.md 第 2 节；homing.csv
  event.remove({ id: "gtceu:assembler/hull_luv" })
  event.recipes.gtceu.assembler("everlit:home6_luv_machine_hull_assembler").itemInputs("gtceu:luv_machine_casing", "2x gtceu:niobium_titanium_single_cable", "everlit:tech_core_ch5").inputFluids("gtceu:polytetrafluoroethylene 288").itemOutputs("gtceu:luv_machine_hull").duration(50).EUt(16)
  // ostrum_sleeve_t7：七阶压力室先把冲压分出的金粒和两块紫金板压成衬套。
  event.custom({"type": "pneumaticcraft:pressure_chamber", "inputs": [{"type": "pneumaticcraft:stacked_item", "count": 2, "tag": "everlit:export_nexus_t7"}, {"item": "minecraft:gold_nugget"}], "pressure": 4.5, "results": [{"item": "everlit:ostrum_sleeve_t7"}]}).id("everlit:ostrum_sleeve_t7")
  // boiler_batch_t7：docs/final.md 第 2 节，工匠会：压力室 4.5 巴，自家六阶火种 ×2、枢机会和秘法会的六阶火种各一、紫金板 ×2。紫金板先压衬套，压力室再出一个大胚。
  event.custom({"type": "pneumaticcraft:pressure_chamber", "inputs": [{"item": "everlit:press_artisan_t7"}, {"item": "everlit:kindling_nexus_t6"}, {"item": "everlit:kindling_arcane_t6"}, {"item": "everlit:ostrum_sleeve_t7"}], "pressure": 4.5, "results": [{"item": "everlit:boiler_batch_t7", "count": 1}]}).id("everlit:boiler_batch_t7")
  // kindling_artisan_t7：动力冲压机把一个七阶锅炉大胚压成十六个火种。
  event.custom({"type": "create:pressing", "ingredients": [{"item": "everlit:boiler_batch_t7"}], "results": [{"item": "everlit:kindling_artisan_t7", "count": 16}]}).id("everlit:kindling_artisan_t7")
  // kindling_nexus_t7：docs/final.md 第 2 节，枢机会：IV 组装机，自家六阶火种 ×2、工匠会和远征会的六阶火种各一、IV 力场发生器、耐热金属板
  event.recipes.gtceu.assembler("everlit:kindling_nexus_t7").itemInputs("everlit:press_nexus_t7", "everlit:kindling_artisan_t6", "everlit:kindling_expedition_t6", "gtceu:iv_field_generator", "#everlit:export_builder_t7").itemOutputs("16x everlit:kindling_nexus_t7").duration(600).EUt(7680)
  // kindling_blank_arcane_t7：docs/final.md 第 2 节，秘法会：自家六阶火种 ×2、枢机会和丰饶会的六阶火种各一、盖亚魂锭
  event.shapeless(Item.of("everlit:kindling_blank_arcane_t7", 16), ["everlit:press_arcane_t7", "everlit:kindling_nexus_t6", "everlit:kindling_harvest_t6", "#everlit:export_expedition_t7"]).id("everlit:kindling_blank_arcane_t7")
  // kindling_arcane_t7：docs/final.md 第 2 节，秘法会：四级以上的血之祭坛，每个耗 12000 LP
  event.custom({"type": "bloodmagic:altar", "altarSyphon": 12000, "consumptionRate": 50, "drainRate": 25, "input": {"item": "everlit:kindling_blank_arcane_t7"}, "output": {"item": "everlit:kindling_arcane_t7"}, "upgradeLevel": 3}).id("everlit:kindling_arcane_t7")
  // kindling_expedition_t7：docs/final.md 第 2 节，远征会：自家六阶火种 ×2、秘法会和营造会的六阶火种各一、下界之星、冰原羊的毛；六阶猎证不消耗
  event.shapeless(Item.of("everlit:kindling_expedition_t7", 16), ["everlit:press_expedition_t7", "everlit:kindling_arcane_t6", "everlit:kindling_builder_t6", "minecraft:nether_star", "#everlit:export_harvest_t7", "everlit:hunt_license_ch6"]).keepIngredient("everlit:hunt_license_ch6").id("everlit:kindling_expedition_t7")
  // smoked_cheese_t7：整块奶酪在烟熏炉里熏五秒。
  event.custom({"type": "minecraft:smoking", "ingredient": {"item": "ad_astra:cheese_block"}, "result": "everlit:smoked_cheese_t7", "experience": 0.0, "cookingtime": 100}).id("everlit:smoked_cheese_t7")
  // hearth_batch_t7：docs/final.md 第 2 节，丰饶会：超级加热搅拌，自家六阶火种 ×2、远征会和营造会的六阶火种各一、奶酪块、觉醒精华 ×2。副产物同第五章。奶酪块先烟熏，搅拌出一个大胚和四份下级精华。
  if (!expert) event.custom({"type": "create:mixing", "ingredients": [{"item": "everlit:kindling_harvest_t6"}, {"item": "everlit:kindling_harvest_t6"}, {"item": "everlit:kindling_expedition_t6"}, {"item": "everlit:kindling_builder_t6"}, {"item": "everlit:smoked_cheese_t7"}, {"tag": "everlit:export_arcane_t7"}, {"tag": "everlit:export_arcane_t7"}], "results": [{"item": "everlit:hearth_batch_t7", "count": 1}, {"item": "mysticalagriculture:inferium_essence", "count": 4}], "heatRequirement": "superheated"}).id("everlit:hearth_batch_t7")
  // expert_hearth_batch_t7：docs/final.md 第 2 节，丰饶会：超级加热搅拌，自家六阶火种 ×2、远征会和营造会的六阶火种各一、奶酪块、觉醒精华 ×2。副产物同第五章。奶酪块先烟熏，搅拌出一个大胚和四份下级精华。
  if (expert) event.custom({"type": "create:mixing", "ingredients": [{"item": "everlit:kindling_harvest_t6"}, {"item": "everlit:kindling_harvest_t6"}, {"item": "everlit:kindling_expedition_t6"}, {"item": "everlit:kindling_builder_t6"}, {"item": "everlit:smoked_cheese_t7"}, {"tag": "everlit:export_arcane_t7"}, {"tag": "everlit:export_arcane_t7"}, {"item": "everlit:kindling_harvest_t6"}], "results": [{"item": "everlit:hearth_batch_t7", "count": 1}, {"item": "mysticalagriculture:inferium_essence", "count": 4}], "heatRequirement": "superheated"}).id("everlit:expert_hearth_batch_t7")
  // kindling_harvest_t7：砧板用刀把一个七阶灶台大胚分成十六个火种。
  event.custom({"type": "farmersdelight:cutting", "ingredients": [{"item": "everlit:hearth_batch_t7"}], "tool": [{"type": "farmersdelight:tool_action", "action": "knife_dig"}, {"tag": "forge:tools/knives"}], "result": [{"item": "everlit:kindling_harvest_t7", "count": 16}]}).id("everlit:kindling_harvest_t7")
  // kiln_batch_t7：docs/final.md 第 2 节，营造会：自家六阶火种 ×2、工匠会和丰饶会的六阶火种各一、霜原星石砖 ×2，七阶许可证不消耗。另加一份砌筑灰浆，持证合一个大胚。
  event.shapeless(Item.of("everlit:kiln_batch_t7", 1), ["everlit:press_builder_t7", "everlit:kindling_artisan_t6", "everlit:kindling_harvest_t6", "#everlit:export_artisan_t7", "#everlit:export_artisan_t7", "everlit:builder_mortar_t4", "everlit:permit_t7"]).keepIngredient("everlit:permit_t7").id("everlit:kiln_batch_t7")
  // kindling_builder_t7：七阶营造。切石机每个大胚切出整批火种。
  event.custom({"type": "minecraft:stonecutting", "ingredient": {"item": "everlit:kiln_batch_t7"}, "result": "everlit:kindling_builder_t7", "count": 16}).id("everlit:kindling_builder_t7")
  // everlit_lamp：docs/final.md 第 3 节：一到六章的工艺核心各一个、六档火盆、一个七阶火种、一颗下界之星
  event.shaped(Item.of("everlit:everlit_lamp", 1), ["ABC", "DLE", "FKN"], {"A": "everlit:tech_core_ch1", "B": "everlit:tech_core_ch2", "C": "everlit:tech_core_ch3", "D": "everlit:tech_core_ch4", "E": "everlit:tech_core_ch5", "F": "everlit:tech_core_ch6", "L": "everlit:beacon_brazier_t6", "K": "#everlit:kindling_t7", "N": "minecraft:nether_star"}).id("everlit:everlit_lamp")
  // wick_l7：docs/final.md 第 3 节
  event.shaped(Item.of("everlit:wick_l7", 1), ["RKR", "KWK", "RKR"], {"R": "ad_astra:calorite_plate", "K": "#everlit:kindling_t7", "W": "everlit:wick_l6"}).id("everlit:wick_l7")
  // home7_sps_port：docs/final.md 第 4 节；homing.csv。左上角的空格放工艺核心
  event.remove({ id: "mekanism:sps_port" })
  event.shaped(Item.of("mekanism:sps_port", 1), ["X# ", "#C#", " # "], {"X": "everlit:tech_core_ch6", "#": "mekanism:sps_casing", "C": "#forge:circuits/ultimate"}).id("everlit:home7_sps_port")
  // relay_seal：长明后的灯油网络，元素印坯
  event.shaped(Item.of("everlit:relay_seal", 1), [" A ", "WME", " F "], {"A": "ars_nouveau:air_essence", "W": "ars_nouveau:water_essence", "E": "ars_nouveau:earth_essence", "F": "ars_nouveau:fire_essence", "M": "botania:elementium_ingot"}).id("everlit:relay_seal")
  // relay_matrix：长明后的灯油网络，魔力灌注
  event.custom({"type": "botania:mana_infusion", "input": {"item": "everlit:relay_seal"}, "output": {"item": "everlit:relay_matrix"}, "mana": 24000}).id("everlit:relay_matrix")
  // relay_film：长明后的灯油网络，光路与供油
  event.recipes.gtceu.assembler("everlit:relay_film").itemInputs("2x gtceu:epoxy_plate", "gtceu:silicon_wafer", "gtceu:hssg_plate").inputFluids("gtceu:polyethylene 288").itemOutputs("everlit:relay_film").duration(200).EUt(7680)
  // relay_chip：长明后的灯油网络，光路与供油
  event.recipes.gtceu.assembler("everlit:relay_chip").itemInputs("everlit:relay_film", "everlit:relay_matrix", "gtceu:nano_cpu_chip", "everlit:tech_core_ch6").inputFluids("gtceu:soldering_alloy 144").itemOutputs("everlit:relay_chip").duration(200).EUt(30720)
  // relay_eight：长明后的灯油网络，光路与供油
  event.recipes.gtceu.assembler("everlit:relay_eight").itemInputs("everlit:relay_chip", "gtceu:zpm_electric_motor", "gtceu:zpm_machine_hull", "everlit:kindling_builder_t7").inputFluids("gtceu:soldering_alloy 288").itemOutputs("everlit:relay_eight").duration(200).EUt(122880)
  // relay_nine：长明后的灯油网络，光路与供油
  event.recipes.gtceu.assembler("everlit:relay_nine").itemInputs("everlit:relay_eight", "2x everlit:relay_chip", "gtceu:uv_electric_pump", "gtceu:uv_machine_hull", "everlit:kindling_harvest_t7").inputFluids("gtceu:soldering_alloy 576").itemOutputs("everlit:relay_nine").duration(200).EUt(491520)
  // dock_ceramic：外港投产
  event.recipes.gtceu.assembler("everlit:dock_ceramic").itemInputs("2x minecraft:purpur_block", "2x gtceu:epoxy_plate", "gtceu:silicon_wafer", "ae2:engineering_processor").inputFluids("gtceu:polyethylene 288").itemOutputs("everlit:dock_ceramic").duration(200).EUt(7680)
  // dock_pier：外港投产
  event.recipes.gtceu.assembler("everlit:dock_pier").itemInputs("everlit:dock_ceramic", "ae2:pattern_provider", "mekanismgenerators:fission_reactor_port", "everlit:tech_core_ch5").inputFluids("gtceu:soldering_alloy 288").itemOutputs("everlit:dock_pier").duration(200).EUt(30720)
  // dock_orbit：外港投产
  event.recipes.gtceu.assembler("everlit:dock_orbit").itemInputs("everlit:dock_pier", "ae2:quantum_ring", "2x ad_astra:desh_plate", "gtceu:nano_cpu_chip").inputFluids("gtceu:soldering_alloy 432").itemOutputs("everlit:dock_orbit").duration(200).EUt(122880)
  // dock_star：外港投产
  event.recipes.gtceu.assembler("everlit:dock_star").itemInputs("everlit:dock_orbit", "mekanismgenerators:fusion_reactor_frame", "mekanism:quantum_entangloporter", "everlit:tech_core_ch6").inputFluids("gtceu:soldering_alloy 576").itemOutputs("everlit:dock_star").duration(200).EUt(491520)
  // home_runic_altar_emerald：第二章的魔力绿宝石替代做法，同样需要工艺核心与一阶火种。
  event.remove({ id: "botanicalmachinery:runic_altar" })
  event.shaped(Item.of("botania:runic_altar", 1), ["SSS", "SPS", "KX "], {"X": "everlit:tech_core_ch1", "K": "#everlit:kindling_t1", "S": "botania:livingrock", "P": "botanicalmachinery:mana_emerald"}).id("everlit:home_runic_altar_emerald")
  // home_computercraft_computer_normal：homing.csv · CC: Tweaked · 普通电脑带核心，高级电脑只允许从普通电脑升级；homing.csv 第 57 行，LV 外壳和电路
  event.remove({ id: "computercraft:computer_normal" })
  event.remove({ id: "computercraft:computer_advanced" })
  event.shaped(Item.of("computercraft:computer_normal", 1), ["@X%", "SRS", "SGS"], {"S": "#forge:stone", "G": "#forge:glass_panes", "R": "#forge:dusts/redstone", "X": "everlit:tech_core_ch1", "@": "gtceu:lv_machine_hull", "%": "#gtceu:circuits/lv"}).id("everlit:home_computercraft_computer_normal")
  // home_powah_dielectric_casing：homing.csv · Powah! · 供电设备的介电机壳
  event.remove({ id: "powah:crafting/dielectric_casing" })
  event.shaped(Item.of("powah:dielectric_casing", 1), ["ihi", "vXv", "ihi"], {"v": "powah:dielectric_rod", "h": "powah:dielectric_rod_horizontal", "i": "minecraft:iron_ingot", "X": "everlit:tech_core_ch2"}).id("everlit:home_powah_dielectric_casing")
  // home_thermal_energy_duct：homing.csv · Thermal Dynamics · 每批四根能量管道
  event.remove({ id: "thermal:energy_duct_4" })
  event.shaped(Item.of("thermal:energy_duct", 4), ["RXR", "LGL", "RRR"], {"G": "#forge:glass", "L": "#forge:ingots/lead", "R": "#forge:dusts/redstone", "X": "everlit:tech_core_ch2"}).id("everlit:home_thermal_energy_duct")
  // home_thermal_fluid_duct：homing.csv · Thermal Dynamics · 每批四根普通流体管道
  event.remove({ id: "thermal:fluid_duct_4" })
  event.shaped(Item.of("thermal:fluid_duct", 4), [" X ", "CLC"], {"C": "#forge:ingots/bronze", "L": "#forge:ingots/lead", "X": "everlit:tech_core_ch2"}).id("everlit:home_thermal_fluid_duct")
  // home_thermal_fluid_duct_windowed：homing.csv · Thermal Dynamics · 每批四根透明流体管道
  event.remove({ id: "thermal:fluid_duct_windowed_4" })
  event.shaped(Item.of("thermal:fluid_duct_windowed", 4), [" X ", "CGC"], {"C": "#forge:ingots/bronze", "G": "#thermal:glass/hardened", "X": "everlit:tech_core_ch2"}).id("everlit:home_thermal_fluid_duct_windowed")
  // home_bigreactors_basic_reactorcontroller：homing.csv · Extreme Reactors · 基础反应堆控制器，每座一个；homing.csv 第 63 行，EV 外壳和电路
  event.remove({ id: "bigreactors:reactor/basic/controller_ingots_uranium" })
  event.remove({ id: "bigreactors:reactor/basic/controller_ingots_yellorium" })
  event.shaped(Item.of("bigreactors:basic_reactorcontroller", 1), ["XK%", "@DY", "CRC"], {"C": "bigreactors:basic_reactorcasing", "D": "#forge:gems/diamond", "R": "#forge:dusts/redstone", "K": "minecraft:comparator", "Y": "#forge:ingots/uranium", "X": "everlit:tech_core_ch3", "@": "gtceu:ev_machine_hull", "%": "#gtceu:circuits/ev"}).id("everlit:home_bigreactors_basic_reactorcontroller")
  // home_bigreactors_reinforced_reactorcontroller：homing.csv · Extreme Reactors · 强化反应堆控制器，每座一个；homing.csv 第 64 行，EV 外壳和电路
  event.remove({ id: "bigreactors:reactor/reinforced/controller_ingots_uranium" })
  event.remove({ id: "bigreactors:reactor/reinforced/controller_ingots_yellorium" })
  event.shaped(Item.of("bigreactors:reinforced_reactorcontroller", 1), ["XK%", "@DY", "CRC"], {"C": "bigreactors:reinforced_reactorcasing", "D": "#forge:storage_blocks/diamond", "R": "#forge:dusts/redstone", "K": "minecraft:comparator", "Y": "#forge:ingots/uranium", "X": "everlit:tech_core_ch3", "@": "gtceu:ev_machine_hull", "%": "#gtceu:circuits/ev"}).id("everlit:home_bigreactors_reinforced_reactorcontroller")
  // home_appmek_chemical_cell_housing：homing.csv · Applied Mekanistics · ME 化学品元件外壳
  event.remove({ id: "appmek:chemical_cell_housing" })
  event.shaped(Item.of("appmek:chemical_cell_housing", 1), ["QRQ", "RXR", "OOO"], {"O": "#forge:ingots/osmium", "Q": "ae2:quartz_glass", "R": "#forge:dusts/redstone", "X": "everlit:tech_core_ch3"}).id("everlit:home_appmek_chemical_cell_housing")
  // home_advanced_ae_reaction_chamber：homing.csv · AdvancedAE · 量子部件加工用反应室；homing.csv 第 66 行，IV 外壳和电路
  event.remove({ id: "advanced_ae:reactionchamber" })
  event.shaped(Item.of("advanced_ae:reaction_chamber", 1), ["XME", "%VF", "@BG"], {"B": "minecraft:bucket", "E": "ae2:fluix_dust", "F": "ae2:fluix_dust", "G": "minecraft:glowstone_dust", "M": "ae2:condenser", "V": "ae2:vibration_chamber", "X": "everlit:tech_core_ch4", "@": "gtceu:iv_machine_hull", "%": "#gtceu:circuits/iv"}).id("everlit:home_advanced_ae_reaction_chamber")
  // home_draconicevolution_crafting_core：homing.csv · Draconic Evolution · 聚合装置的合成核心；homing.csv 第 67 行，LUV 外壳和电路
  event.remove({ id: "draconicevolution:machines/crafting_core" })
  event.shaped(Item.of("draconicevolution:crafting_core", 1), ["X@A", "%CB", "ABA"], {"A": "#forge:storage_blocks/lapis", "B": "#forge:gems/diamond", "C": "draconicevolution:draconium_core", "X": "everlit:tech_core_ch5", "@": "gtceu:luv_machine_hull", "%": "#gtceu:circuits/luv"}).id("everlit:home_draconicevolution_crafting_core")
  // home_rail_semaphore：货场 2 阶，一批四个臂板信号机
  event.remove({ id: "railways:crafting/semaphore" })
  event.shaped(Item.of("railways:semaphore", 4), [" S ", "FCT", "XS "], {"C": "create:andesite_casing", "F": "#minecraft:fences", "S": "#railways:internal/plates/iron_plates", "T": "create:electron_tube", "X": "everlit:tech_core_ch1"}).id("everlit:home_rail_semaphore")
  // home_rail_track_coupler：货场 2 阶，列车连接器
  event.remove({ id: "railways:crafting/track_coupler" })
  event.shaped(Item.of("railways:track_coupler", 1), [" = ", "X# ", " T "], {"#": "minecraft:redstone", "=": "#railways:internal/plates/iron_plates", "T": "create:railway_casing", "X": "everlit:tech_core_ch1"}).id("everlit:home_rail_track_coupler")
  // home_rail_vein_finder：货场 3 阶，探矿器
  event.remove({ id: "createoreexcavation:vein_finder" })
  event.shaped(Item.of("createoreexcavation:vein_finder", 1), ["eaX", "rs ", "  s"], {"a": "#forge:gems/amethyst", "e": "minecraft:ender_eye", "r": "#forge:ores/redstone", "s": "#forge:rods/wooden", "X": "everlit:tech_core_ch2"}).id("everlit:home_rail_vein_finder")
  // home_rail_vein_atlas：货场 3 阶，矿脉图册
  event.remove({ id: "createoreexcavation:vein_atlas" })
  event.shaped(Item.of("createoreexcavation:vein_atlas", 1), ["caX", "mb "], {"a": "#forge:gems/amethyst", "b": "minecraft:writable_book", "c": "#forge:chests", "m": "minecraft:map", "X": "everlit:tech_core_ch2"}).id("everlit:home_rail_vein_atlas")
  // home_rail_sample_drill：货场 3 阶，取样钻机；homing.csv 第 72 行，MV 外壳和电路
  event.remove({ id: "createoreexcavation:sample_drill" })
  event.custom({"type": "create:mechanical_crafting", "acceptMirrored": true, "key": {"C": {"item": "create:brass_casing"}, "D": {"item": "create:mechanical_drill"}, "b": {"tag": "forge:plates/brass"}, "e": {"item": "create:electron_tube"}, "m": {"item": "create:precision_mechanism"}, "s": {"item": "create:sturdy_sheet"}, "X": {"item": "everlit:tech_core_ch2"}, "@": {"item": "gtceu:mv_machine_hull"}, "%": {"tag": "gtceu:circuits/mv"}}, "pattern": ["@eb", "mCX", "%Ds"], "result": {"item": "createoreexcavation:sample_drill"}}).id("everlit:home_rail_sample_drill")
  // home_rail_drilling_machine：货场 3 阶，五乘五钻机；homing.csv 第 73 行，MV 外壳和电路
  event.remove({ id: "createoreexcavation:drilling_machine" })
  event.custom({"type": "create:mechanical_crafting", "acceptMirrored": true, "key": {"B": {"tag": "forge:storage_blocks/brass"}, "C": {"item": "create:brass_casing"}, "D": {"item": "create:mechanical_drill"}, "F": {"item": "create:brass_tunnel"}, "S": {"item": "create:spout"}, "b": {"tag": "forge:plates/brass"}, "e": {"item": "create:electron_tube"}, "m": {"item": "create:precision_mechanism"}, "s": {"item": "create:sturdy_sheet"}, "t": {"item": "create:copper_casing"}, "X": {"item": "everlit:tech_core_ch2"}, "@": {"item": "gtceu:mv_machine_hull"}, "%": {"tag": "gtceu:circuits/mv"}}, "pattern": ["B@t%B", "beSeb", "CmDmF", "bsssb", "BbXbB"], "result": {"item": "createoreexcavation:drilling_machine"}}).id("everlit:home_rail_drilling_machine")
  // home_rail_extractor：货场 3 阶，五乘五流体抽取机；homing.csv 第 74 行，MV 外壳和电路
  event.remove({ id: "createoreexcavation:extractor" })
  event.custom({"type": "create:mechanical_crafting", "acceptMirrored": true, "key": {"B": {"tag": "forge:storage_blocks/brass"}, "C": {"item": "create:brass_casing"}, "D": {"item": "create:mechanical_drill"}, "H": {"item": "create:hose_pulley"}, "P": {"item": "create:mechanical_pump"}, "b": {"tag": "forge:plates/brass"}, "e": {"item": "create:electron_tube"}, "m": {"item": "create:precision_mechanism"}, "s": {"item": "create:sturdy_sheet"}, "X": {"item": "everlit:tech_core_ch2"}, "@": {"item": "gtceu:mv_machine_hull"}, "%": {"tag": "gtceu:circuits/mv"}}, "pattern": ["B@P%B", "beHeb", "CmDmb", "bsssb", "BbXbB"], "result": {"item": "createoreexcavation:extractor"}}).id("everlit:home_rail_extractor")
  // home_rail_generator_coil：货场 3 阶，货场发电线圈；homing.csv 第 75 行，MV 外壳和电路
  event.remove({ id: "create_new_age:shaped/generator_coil" })
  event.shaped(Item.of("create_new_age:generator_coil", 1), ["@%C", "CAC", "CXC"], {"A": "create:andesite_alloy_block", "C": "#forge:ingots/copper", "X": "everlit:tech_core_ch2", "@": "gtceu:mv_machine_hull", "%": "#gtceu:circuits/mv"}).id("everlit:home_rail_generator_coil")
  // home_rail_diesel_engine：货场 4 阶，柴油引擎；homing.csv 第 76 行，HV 外壳和电路
  event.remove({ id: "createdieselgenerators:crafting/diesel_engine" })
  event.shaped(Item.of("createdieselgenerators:diesel_engine", 1), ["XQ@", "PBP", "%FS"], {"P": "createdieselgenerators:engine_piston", "Q": "minecraft:flint_and_steel", "B": "#forge:storage_blocks/brass", "S": "minecraft:polished_blackstone_slab", "F": "create:fluid_tank", "X": "everlit:tech_core_ch3", "@": "gtceu:hv_machine_hull", "%": "#gtceu:circuits/hv"}).id("everlit:home_rail_diesel_engine")
  // home_rail_huge_diesel_engine：货场 4 阶，巨型柴油引擎；homing.csv 第 77 行，HV 外壳和电路
  event.remove({ id: "createdieselgenerators:crafting/huge_diesel_engine" })
  event.shaped(Item.of("createdieselgenerators:huge_diesel_engine", 1), ["%FA", "@ES", "PBX"], {"E": "create:steam_engine", "B": "#forge:storage_blocks/brass", "S": "#forge:plates/brass", "F": "minecraft:flint_and_steel", "A": "create:andesite_alloy", "P": "create:fluid_pipe", "X": "everlit:tech_core_ch3", "@": "gtceu:hv_machine_hull", "%": "#gtceu:circuits/hv"}).id("everlit:home_rail_huge_diesel_engine")
  // home_rail_cannon_mount：货场 4 阶，运输用炮架
  event.remove({ id: "createbigcannons:cannon_mount" })
  event.shaped(Item.of("createbigcannons:cannon_mount", 1), ["ISI", "SCS", "GXG"], {"C": "create:andesite_casing", "G": "#createbigcannons:gunpowder", "I": "#forge:plates/iron", "S": "create:shaft", "X": "everlit:tech_core_ch3"}).id("everlit:home_rail_cannon_mount")
  // press_nexus_t3：docs/PRODUCTION.md 第 3 阶，冲压后分流铁粒
  event.custom({"type": "create:compacting", "ingredients": [{"item": "gtceu:good_electronic_circuit"}, {"item": "minecraft:iron_ingot"}], "results": [{"item": "everlit:press_nexus_t3"}, {"item": "minecraft:iron_nugget"}]}).id("everlit:press_nexus_t3")
  // press_nexus_t4：docs/PRODUCTION.md 第 4 阶，冲压后分流铁粒
  event.custom({"type": "create:compacting", "ingredients": [{"item": "gtceu:advanced_integrated_circuit"}, {"item": "minecraft:iron_ingot"}], "results": [{"item": "everlit:press_nexus_t4"}, {"item": "minecraft:iron_nugget"}]}).id("everlit:press_nexus_t4")
  // press_nexus_t5：docs/PRODUCTION.md 第 5 阶，冲压后分流铁粒
  event.custom({"type": "create:compacting", "ingredients": [{"item": "gtceu:micro_processor_computer"}, {"item": "minecraft:iron_ingot"}], "results": [{"item": "everlit:press_nexus_t5"}, {"item": "minecraft:iron_nugget"}]}).id("everlit:press_nexus_t5")
  // press_nexus_t6：docs/PRODUCTION.md 第 6 阶，冲压后分流铁粒
  event.custom({"type": "create:compacting", "ingredients": [{"item": "gtceu:nano_processor_computer"}, {"item": "minecraft:iron_ingot"}], "results": [{"item": "everlit:press_nexus_t6"}, {"item": "minecraft:iron_nugget"}]}).id("everlit:press_nexus_t6")
  // press_nexus_t7：docs/PRODUCTION.md 第 7 阶，冲压后分流铁粒
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "everlit:kindling_nexus_t6"}, {"item": "everlit:kindling_nexus_t6"}, {"item": "minecraft:iron_ingot"}], "results": [{"item": "everlit:press_nexus_t7"}, {"item": "minecraft:iron_nugget"}]}).id("everlit:press_nexus_t7")
  // expert_press_nexus_t7：docs/PRODUCTION.md 第 7 阶，冲压后分流铁粒
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "everlit:kindling_nexus_t6"}, {"item": "everlit:kindling_nexus_t6"}, {"item": "minecraft:iron_ingot"}, {"item": "everlit:kindling_nexus_t6"}], "results": [{"item": "everlit:press_nexus_t7"}, {"item": "minecraft:iron_nugget"}]}).id("everlit:expert_press_nexus_t7")
  // press_arcane_t3：docs/PRODUCTION.md 第 3 阶，冲压后分流下界石英
  event.custom({"type": "create:compacting", "ingredients": [{"item": "bloodmagic:reinforcedslate"}, {"item": "minecraft:quartz_block"}], "results": [{"item": "everlit:press_arcane_t3"}, {"item": "minecraft:quartz"}]}).id("everlit:press_arcane_t3")
  // press_arcane_t4：docs/PRODUCTION.md 第 4 阶，冲压后分流下界石英
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "bloodmagic:infusedslate"}, {"item": "minecraft:quartz_block"}], "results": [{"item": "everlit:press_arcane_t4"}, {"item": "minecraft:quartz"}]}).id("everlit:press_arcane_t4")
  // expert_press_arcane_t4：docs/PRODUCTION.md 第 4 阶，冲压后分流下界石英
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "bloodmagic:infusedslate"}, {"item": "minecraft:quartz_block"}, {"item": "minecraft:quartz_block"}], "results": [{"item": "everlit:press_arcane_t4"}, {"item": "minecraft:quartz"}]}).id("everlit:expert_press_arcane_t4")
  // press_arcane_t5：docs/PRODUCTION.md 第 5 阶，冲压后分流下界石英
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "bloodmagic:demonslate"}, {"item": "minecraft:quartz_block"}], "results": [{"item": "everlit:press_arcane_t5"}, {"item": "minecraft:quartz"}]}).id("everlit:press_arcane_t5")
  // expert_press_arcane_t5：docs/PRODUCTION.md 第 5 阶，冲压后分流下界石英
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "bloodmagic:demonslate"}, {"item": "minecraft:quartz_block"}, {"item": "minecraft:quartz_block"}], "results": [{"item": "everlit:press_arcane_t5"}, {"item": "minecraft:quartz"}]}).id("everlit:expert_press_arcane_t5")
  // press_arcane_t6：docs/PRODUCTION.md 第 6 阶，冲压后分流下界石英
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "bloodmagic:etherealslate"}, {"item": "minecraft:quartz_block"}], "results": [{"item": "everlit:press_arcane_t6"}, {"item": "minecraft:quartz"}]}).id("everlit:press_arcane_t6")
  // expert_press_arcane_t6：docs/PRODUCTION.md 第 6 阶，冲压后分流下界石英
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "bloodmagic:etherealslate"}, {"item": "minecraft:quartz_block"}, {"item": "minecraft:quartz_block"}], "results": [{"item": "everlit:press_arcane_t6"}, {"item": "minecraft:quartz"}]}).id("everlit:expert_press_arcane_t6")
  // press_arcane_t7：docs/PRODUCTION.md 第 7 阶，冲压后分流下界石英
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "everlit:kindling_arcane_t6"}, {"item": "everlit:kindling_arcane_t6"}, {"item": "minecraft:quartz_block"}], "results": [{"item": "everlit:press_arcane_t7"}, {"item": "minecraft:quartz"}]}).id("everlit:press_arcane_t7")
  // expert_press_arcane_t7：docs/PRODUCTION.md 第 7 阶，冲压后分流下界石英
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "everlit:kindling_arcane_t6"}, {"item": "everlit:kindling_arcane_t6"}, {"item": "minecraft:quartz_block"}, {"item": "everlit:kindling_arcane_t6"}], "results": [{"item": "everlit:press_arcane_t7"}, {"item": "minecraft:quartz"}]}).id("everlit:expert_press_arcane_t7")
  // press_expedition_t3：docs/PRODUCTION.md 第 3 阶，冲压后分流骨粉
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "aether:swet_ball"}, {"item": "aether:swet_ball"}, {"item": "minecraft:bone_block"}], "results": [{"item": "everlit:press_expedition_t3"}, {"item": "minecraft:bone_meal"}]}).id("everlit:press_expedition_t3")
  // expert_press_expedition_t3：docs/PRODUCTION.md 第 3 阶，冲压后分流骨粉
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "aether:swet_ball"}, {"item": "aether:swet_ball"}, {"item": "minecraft:bone_block"}, {"item": "aether:swet_ball"}], "results": [{"item": "everlit:press_expedition_t3"}, {"item": "minecraft:bone_meal"}]}).id("everlit:expert_press_expedition_t3")
  // press_expedition_t4：docs/PRODUCTION.md 第 4 阶，冲压后分流骨粉
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "undergarden:utheric_shard"}, {"item": "undergarden:utheric_shard"}, {"item": "minecraft:bone_block"}], "results": [{"item": "everlit:press_expedition_t4"}, {"item": "minecraft:bone_meal"}]}).id("everlit:press_expedition_t4")
  // expert_press_expedition_t4：docs/PRODUCTION.md 第 4 阶，冲压后分流骨粉
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "undergarden:utheric_shard"}, {"item": "undergarden:utheric_shard"}, {"item": "minecraft:bone_block"}, {"item": "minecraft:bone_block"}], "results": [{"item": "everlit:press_expedition_t4"}, {"item": "minecraft:bone_meal"}]}).id("everlit:expert_press_expedition_t4")
  // press_expedition_t5：docs/PRODUCTION.md 第 5 阶，冲压后分流骨粉
  event.custom({"type": "create:compacting", "ingredients": [{"item": "minecraft:ender_pearl"}, {"item": "minecraft:ender_pearl"}, {"item": "minecraft:bone_block"}], "results": [{"item": "everlit:press_expedition_t5"}, {"item": "minecraft:bone_meal"}]}).id("everlit:press_expedition_t5")
  // press_expedition_t6：docs/PRODUCTION.md 第 6 阶，冲压后分流骨粉
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "ad_astra:calorite_ingot"}, {"item": "ad_astra:calorite_ingot"}, {"item": "minecraft:bone_block"}], "results": [{"item": "everlit:press_expedition_t6"}, {"item": "minecraft:bone_meal"}]}).id("everlit:press_expedition_t6")
  // expert_press_expedition_t6：docs/PRODUCTION.md 第 6 阶，冲压后分流骨粉
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "ad_astra:calorite_ingot"}, {"item": "ad_astra:calorite_ingot"}, {"item": "minecraft:bone_block"}, {"item": "minecraft:bone_block"}], "results": [{"item": "everlit:press_expedition_t6"}, {"item": "minecraft:bone_meal"}]}).id("everlit:expert_press_expedition_t6")
  // press_expedition_t7：docs/PRODUCTION.md 第 7 阶，冲压后分流骨粉
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "everlit:kindling_expedition_t6"}, {"item": "everlit:kindling_expedition_t6"}, {"item": "minecraft:bone_block"}], "results": [{"item": "everlit:press_expedition_t7"}, {"item": "minecraft:bone_meal"}]}).id("everlit:press_expedition_t7")
  // expert_press_expedition_t7：docs/PRODUCTION.md 第 7 阶，冲压后分流骨粉
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "everlit:kindling_expedition_t6"}, {"item": "everlit:kindling_expedition_t6"}, {"item": "minecraft:bone_block"}, {"item": "everlit:kindling_expedition_t6"}], "results": [{"item": "everlit:press_expedition_t7"}, {"item": "minecraft:bone_meal"}]}).id("everlit:expert_press_expedition_t7")
  // press_artisan_t7：docs/PRODUCTION.md 第 7 阶，冲压后分流金粒
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "everlit:kindling_artisan_t6"}, {"item": "everlit:kindling_artisan_t6"}, {"item": "minecraft:gold_ingot"}], "results": [{"item": "everlit:press_artisan_t7"}, {"item": "minecraft:gold_nugget"}]}).id("everlit:press_artisan_t7")
  // expert_press_artisan_t7：docs/PRODUCTION.md 第 7 阶，冲压后分流金粒
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "everlit:kindling_artisan_t6"}, {"item": "everlit:kindling_artisan_t6"}, {"item": "minecraft:gold_ingot"}, {"item": "everlit:kindling_artisan_t6"}], "results": [{"item": "everlit:press_artisan_t7"}, {"item": "minecraft:gold_nugget"}]}).id("everlit:expert_press_artisan_t7")
  // press_builder_t7：docs/PRODUCTION.md 第 7 阶，冲压后分流沙砾
  if (!expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "everlit:kindling_builder_t6"}, {"item": "everlit:kindling_builder_t6"}, {"item": "minecraft:stone_bricks"}], "results": [{"item": "everlit:press_builder_t7"}, {"item": "minecraft:gravel"}]}).id("everlit:press_builder_t7")
  // expert_press_builder_t7：docs/PRODUCTION.md 第 7 阶，冲压后分流沙砾
  if (expert) event.custom({"type": "create:compacting", "ingredients": [{"item": "everlit:kindling_builder_t6"}, {"item": "everlit:kindling_builder_t6"}, {"item": "minecraft:stone_bricks"}, {"item": "everlit:kindling_builder_t6"}], "results": [{"item": "everlit:press_builder_t7"}, {"item": "minecraft:gravel"}]}).id("everlit:expert_press_builder_t7")
  // hunt_copy_ch3：三至五阶猎证副本。须有原证，保留原证，消耗纸和各一枚新增印记。
  event.shapeless(Item.of("everlit:hunt_license_ch3", 1), ["everlit:hunt_license_ch3", "minecraft:paper", "everlit:mark_gorgon", "everlit:mark_cyclops"]).keepIngredient("everlit:hunt_license_ch3").id("everlit:hunt_copy_ch3")
  // hunt_copy_ch4：三至五阶猎证副本。须有原证，保留原证，消耗纸和各一枚新增印记。
  event.shapeless(Item.of("everlit:hunt_license_ch4", 1), ["everlit:hunt_license_ch4", "minecraft:paper", "everlit:mark_hydra", "everlit:mark_fire_dragon", "everlit:mark_ice_dragon", "everlit:mark_lightning_dragon"]).keepIngredient("everlit:hunt_license_ch4").id("everlit:hunt_copy_ch4")
  // hunt_copy_ch5：三至五阶猎证副本。须有原证，保留原证，消耗纸和各一枚新增印记。
  event.shapeless(Item.of("everlit:hunt_license_ch5", 1), ["everlit:hunt_license_ch5", "minecraft:paper", "everlit:mark_luxtructosaurus", "everlit:mark_captain_cornelia"]).keepIngredient("everlit:hunt_license_ch5").id("everlit:hunt_copy_ch5")
  // home_chemical_dissolution_chamber：第6章矿物增产上限5倍。保留原机数据转移，左上角换工艺核心；homing.csv 第 79 行，LUV 外壳和电路
  event.remove({ id: "mekanism:chemical_dissolution_chamber" })
  event.custom({"type": "mekanism:mek_data", "key": {"C": {"tag": "forge:circuits/ultimate"}, "I": {"tag": "forge:ingots/refined_obsidian"}, "T": {"item": "mekanism:basic_chemical_tank"}, "X": {"item": "mekanism:steel_casing"}, "Y": {"item": "everlit:tech_core_ch5"}, "@": {"item": "gtceu:luv_machine_hull"}, "%": {"tag": "gtceu:circuits/luv"}}, "pattern": ["YT@", "CXC", "%TI"], "result": {"item": "mekanism:chemical_dissolution_chamber"}}).id("everlit:home_chemical_dissolution_chamber")
  // home_chemical_injection_chamber：第5章矿物增产上限4倍。保留原机数据转移，左上角换工艺核心；homing.csv 第 80 行，IV 外壳和电路
  event.remove({ id: "mekanism:chemical_injection_chamber" })
  event.custom({"type": "mekanism:mek_data", "key": {"#": {"item": "mekanism:purification_chamber"}, "A": {"tag": "mekanism:alloys/reinforced"}, "C": {"tag": "forge:circuits/elite"}, "I": {"tag": "forge:ingots/gold"}, "X": {"item": "everlit:tech_core_ch4"}, "@": {"item": "gtceu:iv_machine_hull"}, "%": {"tag": "gtceu:circuits/iv"}}, "pattern": ["XC%", "@#I", "ACA"], "result": {"item": "mekanism:chemical_injection_chamber"}}).id("everlit:home_chemical_injection_chamber")
  // home_summon_afrit_crusher：第5章矿物增产上限4倍。粉碎灵仪式另需上一阶工艺核心与任意火种
  event.remove({ id: "occultism:ritual/summon_afrit_crusher" })
  event.custom({"type": "occultism:ritual", "ritual_type": "occultism:summon_spirit_with_job", "activation_item": {"item": "occultism:book_of_binding_bound_afrit"}, "pentacle_id": "occultism:summon_afrit", "duration": 120, "spirit_max_age": -1, "spirit_job_type": "occultism:crush_tier3", "entity_to_summon": "occultism:afrit", "ritual_dummy": {"item": "occultism:ritual_dummy/summon_afrit_crusher"}, "ingredients": [{"tag": "forge:gems/diamond"}, {"tag": "forge:dusts/iesnium"}, {"tag": "forge:dusts/iesnium"}, {"tag": "forge:gems/emerald"}, {"item": "everlit:tech_core_ch4"}, {"tag": "everlit:kindling_t4"}], "result": {"item": "occultism:jei_dummy/none"}}).id("everlit:home_summon_afrit_crusher")
  // home_summon_djinni_crusher：第4章矿物增产上限3倍。粉碎灵仪式另需上一阶工艺核心与任意火种
  event.remove({ id: "occultism:ritual/summon_djinni_crusher" })
  event.custom({"type": "occultism:ritual", "ritual_type": "occultism:summon_spirit_with_job", "activation_item": {"item": "occultism:book_of_binding_bound_djinni"}, "pentacle_id": "occultism:summon_djinni", "duration": 90, "spirit_max_age": -1, "spirit_job_type": "occultism:crush_tier2", "entity_to_summon": "occultism:djinni", "ritual_dummy": {"item": "occultism:ritual_dummy/summon_djinni_crusher"}, "ingredients": [{"tag": "forge:dusts/iron"}, {"tag": "forge:dusts/gold"}, {"tag": "forge:dusts/copper"}, {"tag": "forge:dusts/silver"}, {"item": "everlit:tech_core_ch3"}, {"tag": "everlit:kindling_t3"}], "result": {"item": "occultism:jei_dummy/none"}}).id("everlit:home_summon_djinni_crusher")
  // home_summon_marid_crusher：第6章矿物增产上限5倍。粉碎灵仪式另需上一阶工艺核心与任意火种
  event.remove({ id: "occultism:ritual/summon_marid_crusher" })
  event.custom({"type": "occultism:ritual", "ritual_type": "occultism:summon_spirit_with_job", "activation_item": {"item": "occultism:book_of_binding_bound_marid"}, "pentacle_id": "occultism:summon_marid", "duration": 150, "spirit_max_age": -1, "spirit_job_type": "occultism:crush_tier4", "entity_to_summon": "occultism:marid", "ritual_dummy": {"item": "occultism:ritual_dummy/summon_marid_crusher"}, "ingredients": [{"tag": "forge:storage_blocks/diamond"}, {"item": "minecraft:ghast_tear"}, {"tag": "forge:storage_blocks/iesnium"}, {"tag": "forge:storage_blocks/emerald"}, {"item": "everlit:tech_core_ch5"}, {"tag": "everlit:kindling_t5"}], "result": {"item": "occultism:jei_dummy/none"}}).id("everlit:home_summon_marid_crusher")
  // rancher_treat：丰饶会三阶。牧场蜂的牛奶蜜脾包住蜂蜜点心。
  event.shapeless(Item.of("everlit:rancher_treat", 1), ["productivebees:honeycomb_milky", "productivebees:honey_treat"]).id("everlit:rancher_treat")
})
