// 由 tools/everlit_gen.py 生成，不要手改。来源：design/sheets/homing.csv

global.everlitMachineTiers = {
  // homing.csv 第 32 行
  "enderio:alloy_smelter": ["enderio:alloy_smelter", "mv", [0, 1], "IFI/FVF/GCG"],
  // homing.csv 第 33 行
  "thermal:machine_smelter": ["thermal:machine_smelter", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 43 行
  "mekanism:enrichment_chamber": ["mekanism:enrichment_chamber", "hv", [3, 0], "ACA/IXI/ACA"],
  // homing.csv 第 45 行
  "industrialforegoing:dissolution_chamber": ["industrialforegoing:dissolution_chamber", "hv", [6, 0], "PCP/BMB/GDG"],
  // homing.csv 第 81 行
  "ad_astra:coal_generator": ["ad_astra:coal_generator", "luv", [0, 1], "###/CFC/###"],
  // homing.csv 第 82 行
  "ad_astra:compressor": ["ad_astra:compressor", "luv", [4, 0], "#P#/# #/#P#"],
  // homing.csv 第 83 行
  "ad_astra:cryo_freezer": ["ad_astra:cryo_freezer", "luv", [0, 1], "###/IGI/###"],
  // homing.csv 第 84 行
  "ad_astra:energizer": ["ad_astra:energizer", "luv", [0, 2], "#E#/BDB/#E#"],
  // homing.csv 第 85 行
  "ad_astra:etrionic_blast_furnace": ["ad_astra:etrionic_blast_furnace", "luv", [0, 1], "###/RBR/###"],
  // homing.csv 第 86 行
  "ad_astra:fuel_refinery": ["ad_astra:fuel_refinery", "luv", [0, 1], "###/BFB/###"],
  // homing.csv 第 87 行
  "ad_astra:gravity_normalizer": ["ad_astra:gravity_normalizer", "luv", [3, 4], "EDE/###"],
  // homing.csv 第 88 行
  "ad_astra:oxygen_distributor": ["ad_astra:oxygen_distributor", "luv", [6, 0], "FGF/FLF/#O#"],
  // homing.csv 第 89 行
  "ad_astra:oxygen_loader": ["ad_astra:oxygen_loader", "luv", [0, 2], "#F#/G|G/#R#"],
  // homing.csv 第 90 行
  "ad_astra:solar_panel": ["ad_astra:solar_panel", "luv", [4, 6], "PPP/S#S/###"],
  // homing.csv 第 91 行
  "ad_astra:water_pump": ["ad_astra:water_pump", "luv", [0, 2], "S#S/SGS/#H#"],
  // homing.csv 第 92 行
  "advanced_ae:quantumcore": ["advanced_ae:quantum_core", "iv", [0, 2], "SES/AUT/SES"],
  // homing.csv 第 93 行
  "advanced_ae:quantumcrafter": ["advanced_ae:quantum_crafter", "iv", [0, 2], "SAS/KUK/SAS"],
  // homing.csv 第 94 行
  "advanced_ae:quantumunit": ["advanced_ae:quantum_unit", "iv", "add", "minecraft:crafting_shapeless"],
  // homing.csv 第 95 行
  "ae2:network/blocks/crystal_processing_charger": ["ae2:charger", "mv", [4, 5], "aba/a  /aba"],
  // homing.csv 第 96 行
  "ae2:network/blocks/io_condenser": ["ae2:condenser", "hv", [0, 2], "aba/bcb/aba"],
  // homing.csv 第 97 行
  "ae2:network/crafting/cpu_crafting_accelerator": ["ae2:crafting_accelerator", "hv", "add", "minecraft:crafting_shapeless"],
  // homing.csv 第 98 行
  "ae2:network/crystal_resonance_generator": ["ae2:crystal_resonance_generator", "mv", [0, 2], "cfc/cqc/iii"],
  // homing.csv 第 99 行
  "ae2:network/blocks/crystal_processing_growth_accelerator": ["ae2:growth_accelerator", "mv", [0, 2], "aba/cdc/aba"],
  // homing.csv 第 100 行
  "ae2:network/blocks/io_port": ["ae2:io_port", "hv", [6, 0], "aaa/bcb/ded"],
  // homing.csv 第 101 行
  "ae2:network/blocks/spatial_anchor": ["ae2:spatial_anchor", "iv", [6, 0], "aaa/bcb/ded"],
  // homing.csv 第 102 行
  "ae2:network/blocks/spatial_io_port": ["ae2:spatial_io_port", "iv", [6, 0], "aaa/bcb/ded"],
  // homing.csv 第 103 行
  "ae2:network/blocks/energy_vibration_chamber": ["ae2:vibration_chamber", "mv", [3, 5], "ded/aba/aca"],
  // homing.csv 第 104 行
  "bigreactors:turbine/basic/controller": ["bigreactors:basic_turbinecontroller", "ev", [3, 0], "CXC/YDY/CRC"],
  // homing.csv 第 105 行
  "bigreactors:turbine/reinforced/controller": ["bigreactors:reinforced_turbinecontroller", "ev", [3, 0], "CXC/YDY/CRC"],
  // homing.csv 第 106 行
  "create_new_age:shaped/advanced_energiser": ["create_new_age:advanced_energiser", "hv", [3, 5], "GEG/ R / R "],
  // homing.csv 第 107 行
  "create_new_age:shaped/advanced_motor": ["create_new_age:advanced_motor", "hv", [0, 1], "NNN/ICS/NNN"],
  // homing.csv 第 108 行
  "create_new_age:shapeless/basic_energiser": ["create_new_age:basic_energiser", "mv", "add", "minecraft:crafting_shapeless"],
  // homing.csv 第 109 行
  "create_new_age:shaped/basic_motor": ["create_new_age:basic_motor", "mv", [0, 1], "NNN/MCS/NNN"],
  // homing.csv 第 110 行
  "create_new_age:shaped/carbon_brushes": ["create_new_age:carbon_brushes", "mv", [3, 0], "AAA/CSC/AAA"],
  // homing.csv 第 111 行
  "create_new_age:shaped/heat_pump": ["create_new_age:heat_pump", "mv", "extend", "PTP"],
  // homing.csv 第 112 行
  "create_new_age:shaped/heater": ["create_new_age:heater", "mv", [1, 0], "N N/NBN/PIP"],
  // homing.csv 第 113 行
  "create_new_age:shaped/reactor_fuel_acceptor": ["create_new_age:reactor_fuel_acceptor", "hv", [0, 2], "CAC/CBC"],
  // homing.csv 第 114 行
  "create_new_age:shaped/reinforced_energiser": ["create_new_age:reinforced_energiser", "ev", [6, 8], "DED/dcd/ C "],
  // homing.csv 第 115 行
  "create_new_age:mechanical_crafting/reinforced_motor": ["create_new_age:reinforced_motor", "ev", [0, 2], "dDPPd/DCRSS/dDPPd"],
  // homing.csv 第 116 行
  "createaddition:mechanical_crafting/alternator": ["createaddition:alternator", "lv", [0, 1], "  A  / ISI /ISRSI/ ICI "],
  // homing.csv 第 117 行
  "createaddition:mechanical_crafting/electric_motor": ["createaddition:electric_motor", "lv", [0, 1], "  A  / BSB /BSRSB/ BCB "],
  // homing.csv 第 118 行
  "createaddition:mechanical_crafting/tesla_coil": ["createaddition:tesla_coil", "lv", [3, 5], "SSS/ A /CBC/PEP"],
  // homing.csv 第 119 行
  "draconicevolution:machines/basic_crafting_injector": ["draconicevolution:basic_crafting_injector", "luv", [3, 5], "ABA/CDC/CCC"],
  // homing.csv 第 120 行
  "draconicevolution:disenchanter": ["draconicevolution:disenchanter", "luv", [6, 7], "ABA/CDC/EEE"],
  // homing.csv 第 121 行
  "draconicevolution:machines/energy_transfuser": ["draconicevolution:energy_transfuser", "luv", [0, 2], "ABA/CDC/ACA"],
  // homing.csv 第 122 行
  "draconicevolution:machines/generator": ["draconicevolution:generator", "luv", [0, 2], "ABA/BCB/ADA"],
  // homing.csv 第 123 行
  "draconicevolution:machines/grinder": ["draconicevolution:grinder", "luv", [0, 2], "ABA/CDC/AEA"],
  // homing.csv 第 124 行
  "draconicevolution:machines/reactor_core": ["draconicevolution:reactor_core", "zpm", [0, 2], "draconicevolution:fusion_crafting"],
  // homing.csv 第 125 行
  "enderio:aversion_obelisk": ["enderio:aversion_obelisk", "hv", [0, 2], " H /EIE/ICI"],
  // homing.csv 第 126 行
  "enderio:crafter": ["enderio:crafter", "mv", [3, 0], "SSS/ICI/GTG"],
  // homing.csv 第 127 行
  "enderio:enchanter": ["enderio:enchanter", "hv", [6, 8], "DBD/III/ I "],
  // homing.csv 第 128 行
  "enderio:energetic_photovoltaic_module": ["enderio:energetic_photovoltaic_module", "mv", [0, 3], "EFE/PPP/CDC"],
  // homing.csv 第 129 行
  "enderio:impulse_hopper": ["enderio:impulse_hopper", "mv", [0, 2], "IHI/GCG/IRI"],
  // homing.csv 第 130 行
  "enderio:painting_machine": ["enderio:painting_machine", "mv", [3, 6], "RGB/ICI/MAM"],
  // homing.csv 第 131 行
  "enderio:powered_spawner": ["enderio:powered_spawner", "iv", [0, 2], "IBI/ICI/VZV"],
  // homing.csv 第 132 行
  "enderio:primitive_alloy_smelter": ["enderio:primitive_alloy_smelter", "mv", [3, 5], "FFF/DGD/DDD"],
  // homing.csv 第 133 行
  "enderio:pulsating_photovoltaic_module": ["enderio:pulsating_photovoltaic_module", "mv", [0, 3], "IFI/PDP/CSC"],
  // homing.csv 第 134 行
  "enderio:sag_mill": ["enderio:sag_mill", "mv", [3, 0], "FFF/IVI/GPG"],
  // homing.csv 第 135 行
  "enderio:slice_and_splice": ["enderio:slice_and_splice", "hv", [0, 2], "IHI/ICI/GBG"],
  // homing.csv 第 136 行
  "enderio:soul_binder": ["enderio:soul_binder", "hv", [0, 2], "IVI/GCG/IZI"],
  // homing.csv 第 137 行
  "enderio:soul_engine": ["enderio:soul_engine", "hv", [0, 2], "IGI/BCB/IZI"],
  // homing.csv 第 138 行
  "enderio:stirling_generator": ["enderio:stirling_generator", "mv", [0, 3], "BFB/IVI/GPG"],
  // homing.csv 第 139 行
  "enderio:travel_anchor": ["enderio:travel_anchor", "iv", [0, 2], "IBI/BCB/IBI"],
  // homing.csv 第 140 行
  "enderio:vacuum_chest": ["enderio:vacuum_chest", "mv", [0, 1], "III/ICI/IPI"],
  // homing.csv 第 141 行
  "enderio:vibrant_photovoltaic_module": ["enderio:vibrant_photovoltaic_module", "hv", [0, 3], "IFI/PGP/CSC"],
  // homing.csv 第 142 行
  "enderio:wired_charger": ["enderio:wired_charger", "mv", [0, 1], "CCC/CVC/CCC"],
  // homing.csv 第 143 行
  "enderio:xp_vacuum": ["enderio:xp_vacuum", "mv", [0, 1], "III/IRI/IPI"],
  // homing.csv 第 144 行
  "immersiveengineering:crafting/blastfurnace_preheater": ["immersiveengineering:blastfurnace_preheater", "lv", [0, 1], "ss/ss/ph"],
  // homing.csv 第 145 行
  "immersiveengineering:crafting/charging_station": ["immersiveengineering:charging_station", "lv", [3, 4], "gig/ttt/wlw"],
  // homing.csv 第 146 行
  "immersiveengineering:crafting/circuit_table": ["immersiveengineering:circuit_table", "lv", [4, 0], "sst/c e"],
  // homing.csv 第 147 行
  "immersiveengineering:crafting/cloche": ["immersiveengineering:cloche", "lv", [4, 0], "geg/g g/wcw"],
  // homing.csv 第 148 行
  "immersiveengineering:crafting/dynamo": ["immersiveengineering:dynamo", "lv", [0, 3], "rcr/ili"],
  // homing.csv 第 149 行
  "immersiveengineering:crafting/fluid_pump": ["immersiveengineering:fluid_pump", "lv", [0, 2], " i /ici/ppp"],
  // homing.csv 第 150 行
  "immersiveengineering:crafting/furnace_heater": ["immersiveengineering:furnace_heater", "lv", [0, 2], "pwp/wsw/prp"],
  // homing.csv 第 151 行
  "immersiveengineering:crafting/sample_drill": ["immersiveengineering:sample_drill", "lv", [0, 2], "sfs/sfs/efe"],
  // homing.csv 第 152 行
  "immersiveengineering:crafting/tesla_coil": ["immersiveengineering:tesla_coil", "mv", [3, 5], "iii/ l /ehc"],
  // homing.csv 第 153 行
  "immersiveengineering:crafting/thermoelectric_generator": ["immersiveengineering:thermoelectric_generator", "lv", [3, 5], "iii/ele/eee"],
  // homing.csv 第 154 行
  "industrialforegoing:animal_baby_separator": ["industrialforegoing:animal_baby_separator", "hv", [0, 3], "PAP/CMC/DGD"],
  // homing.csv 第 155 行
  "industrialforegoing:animal_feeder": ["industrialforegoing:animal_feeder", "hv", [0, 3], "PAP/CMC/DGD"],
  // homing.csv 第 156 行
  "industrialforegoing:animal_rancher": ["industrialforegoing:animal_rancher", "hv", [0, 1], "PPP/SBS/GMG"],
  // homing.csv 第 157 行
  "industrialforegoing:biofuel_generator": ["industrialforegoing:biofuel_generator", "hv", [3, 5], "PDP/SMS/ASA"],
  // homing.csv 第 158 行
  "industrialforegoing:bioreactor": ["industrialforegoing:bioreactor", "hv", [0, 3], "PDP/SMS/ARA"],
  // homing.csv 第 159 行
  "industrialforegoing:block_breaker": ["industrialforegoing:block_breaker", "hv", [0, 6], "PGP/IMD/SRS"],
  // homing.csv 第 160 行
  "industrialforegoing:block_placer": ["industrialforegoing:block_placer", "hv", [0, 2], "PDP/DMD/PRP"],
  // homing.csv 第 161 行
  "industrialforegoing:dye_mixer": ["industrialforegoing:dye_mixer", "hv", [0, 2], "PDP/DMD/PRP"],
  // homing.csv 第 162 行
  "industrialforegoing:enchantment_applicator": ["industrialforegoing:enchantment_applicator", "hv", [0, 1], "PPP/BMB/GBG"],
  // homing.csv 第 163 行
  "industrialforegoing:enchantment_extractor": ["industrialforegoing:enchantment_extractor", "hv", [6, 0], "PSP/BMB/DGD"],
  // homing.csv 第 164 行
  "industrialforegoing:enchantment_factory": ["industrialforegoing:enchantment_factory", "hv", [3, 6], "PBP/DMD/OOO"],
  // homing.csv 第 165 行
  "industrialforegoing:enchantment_sorter": ["industrialforegoing:enchantment_sorter", "hv", [0, 2], "PSP/BME/PGP"],
  // homing.csv 第 166 行
  "industrialforegoing:fermentation_station": ["industrialforegoing:fermentation_station", "hv", [0, 2], "pwp/wgw/pbp"],
  // homing.csv 第 167 行
  "industrialforegoing:fluid_collector": ["industrialforegoing:fluid_collector", "hv", [1, 3], "PBP/BMB/SRS"],
  // homing.csv 第 168 行
  "industrialforegoing:fluid_extractor": ["industrialforegoing:fluid_extractor", "hv", [0, 2], "IGI/CMC/IPI"],
  // homing.csv 第 169 行
  "industrialforegoing:fluid_laser_base": ["industrialforegoing:fluid_laser_base", "iv", [6, 0], "pfp/bmb/grg"],
  // homing.csv 第 170 行
  "industrialforegoing:fluid_placer": ["industrialforegoing:fluid_placer", "hv", [1, 3], "PBP/BMB/SRS"],
  // homing.csv 第 171 行
  "industrialforegoing:fluid_sieving_machine": ["industrialforegoing:fluid_sieving_machine", "hv", [3, 4], "pcp/ggg/aba"],
  // homing.csv 第 172 行
  "industrialforegoing:hydroponic_bed": ["industrialforegoing:hydroponic_bed", "hv", [0, 3], "PDP/SBS/GMG"],
  // homing.csv 第 173 行
  "industrialforegoing:infinity_charger": ["industrialforegoing:infinity_charger", "iv", [6, 0], "ppp/rcr/omo"],
  // homing.csv 第 174 行
  "industrialforegoing:laser_drill": ["industrialforegoing:laser_drill", "iv", [0, 3], "pfp/bmb/grg"],
  // homing.csv 第 175 行
  "industrialforegoing:latex_processing_unit": ["industrialforegoing:latex_processing_unit", "hv", [0, 2], "IGI/BMB/IFI"],
  // homing.csv 第 176 行
  "industrialforegoing:marine_fisher": ["industrialforegoing:marine_fisher", "hv", [0, 3], "pfp/bmb/grg"],
  // homing.csv 第 177 行
  "industrialforegoing:material_stonework_factory": ["industrialforegoing:material_stonework_factory", "hv", [0, 6], "pcp/gmf/aba"],
  // homing.csv 第 178 行
  "industrialforegoing:dissolution_chamber/mechanical_dirt": ["industrialforegoing:mechanical_dirt", "hv", "add", "industrialforegoing:dissolution_chamber"],
  // homing.csv 第 179 行
  "industrialforegoing:mob_crusher": ["industrialforegoing:mob_crusher", "hv", [0, 3], "PSP/BMB/GRG"],
  // homing.csv 第 180 行
  "industrialforegoing:mob_duplicator": ["industrialforegoing:mob_duplicator", "iv", [0, 3], "PWP/CMC/ERE"],
  // homing.csv 第 181 行
  "industrialforegoing:mob_slaughter_factory": ["industrialforegoing:mob_slaughter_factory", "hv", [0, 3], "PDP/SMS/ARA"],
  // homing.csv 第 182 行
  "industrialforegoing:mycelial_crimed": ["industrialforegoing:mycelial_crimed", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 183 行
  "industrialforegoing:mycelial_culinary": ["industrialforegoing:mycelial_culinary", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 184 行
  "industrialforegoing:mycelial_death": ["industrialforegoing:mycelial_death", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 185 行
  "industrialforegoing:mycelial_disenchantment": ["industrialforegoing:mycelial_disenchantment", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 186 行
  "industrialforegoing:mycelial_ender": ["industrialforegoing:mycelial_ender", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 187 行
  "industrialforegoing:mycelial_explosive": ["industrialforegoing:mycelial_explosive", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 188 行
  "industrialforegoing:mycelial_frosty": ["industrialforegoing:mycelial_frosty", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 189 行
  "industrialforegoing:mycelial_furnace": ["industrialforegoing:mycelial_furnace", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 190 行
  "industrialforegoing:mycelial_halitosis": ["industrialforegoing:mycelial_halitosis", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 191 行
  "industrialforegoing:mycelial_magma": ["industrialforegoing:mycelial_magma", "iv", [0, 1], "BBB/BCB/RMR"],
  // homing.csv 第 192 行
  "industrialforegoing:mycelial_meatallurgic": ["industrialforegoing:mycelial_meatallurgic", "iv", [0, 1], "BBB/BCB/RMR"],
  // homing.csv 第 193 行
  "industrialforegoing:mycelial_netherstar": ["industrialforegoing:mycelial_netherstar", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 194 行
  "industrialforegoing:mycelial_pink": ["industrialforegoing:mycelial_pink", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 195 行
  "industrialforegoing:mycelial_potion": ["industrialforegoing:mycelial_potion", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 196 行
  "industrialforegoing:dissolution_chamber/mycelial_reactor": ["industrialforegoing:mycelial_reactor", "uv", [0, 3], "industrialforegoing:dissolution_chamber"],
  // homing.csv 第 197 行
  "industrialforegoing:mycelial_rocket": ["industrialforegoing:mycelial_rocket", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 198 行
  "industrialforegoing:mycelial_slimey": ["industrialforegoing:mycelial_slimey", "iv", [6, 0], "BBB/BCB/RMR"],
  // homing.csv 第 199 行
  "industrialforegoing:ore_laser_base": ["industrialforegoing:ore_laser_base", "iv", [6, 0], "pfp/bmb/grg"],
  // homing.csv 第 200 行
  "industrialforegoing:pitiful_generator": ["industrialforegoing:pitiful_generator", "lv", [0, 2], "pdp/gmg/pfp"],
  // homing.csv 第 201 行
  "industrialforegoing:plant_fertilizer": ["industrialforegoing:plant_fertilizer", "hv", [0, 3], "PBP/LML/GRG"],
  // homing.csv 第 202 行
  "industrialforegoing:plant_gatherer": ["industrialforegoing:plant_gatherer", "hv", [0, 3], "PHP/AMA/GRG"],
  // homing.csv 第 203 行
  "industrialforegoing:plant_sower": ["industrialforegoing:plant_sower", "hv", [0, 3], "PBP/LML/GRG"],
  // homing.csv 第 204 行
  "industrialforegoing:potion_brewer": ["industrialforegoing:potion_brewer", "hv", [3, 5], "PSP/BMB/GBG"],
  // homing.csv 第 205 行
  "industrialforegoing:resourceful_furnace": ["industrialforegoing:resourceful_furnace", "hv", [0, 2], "PBP/LML/PRP"],
  // homing.csv 第 206 行
  "industrialforegoing:sewage_composter": ["industrialforegoing:sewage_composter", "hv", [0, 3], "PFP/DMD/BGB"],
  // homing.csv 第 207 行
  "industrialforegoing:sewer": ["industrialforegoing:sewer", "hv", [3, 5], "PEP/BMB/BGB"],
  // homing.csv 第 208 行
  "industrialforegoing:simulated_hydroponic_bed": ["industrialforegoing:simulated_hydroponic_bed", "iv", [0, 3], "PDP/SBS/GMG"],
  // homing.csv 第 209 行
  "industrialforegoing:sludge_refiner": ["industrialforegoing:sludge_refiner", "hv", [0, 3], "PBP/LML/GRG"],
  // homing.csv 第 210 行
  "industrialforegoing:spores_recreator": ["industrialforegoing:spores_recreator", "hv", [0, 2], "PSP/IMI/PSP"],
  // homing.csv 第 211 行
  "industrialforegoing:stasis_chamber": ["industrialforegoing:stasis_chamber", "iv", [0, 1], "sss/gmg/ipi"],
  // homing.csv 第 212 行
  "industrialforegoing:washing_factory": ["industrialforegoing:washing_factory", "hv", [6, 0], "pcp/gmg/aba"],
  // homing.csv 第 213 行
  "industrialforegoing:water_condensator": ["industrialforegoing:water_condensator", "hv", [0, 3], "PBP/LML/GRG"],
  // homing.csv 第 214 行
  "industrialforegoing:wither_builder": ["industrialforegoing:wither_builder", "iv", [6, 7], "PNP/WCW/SSS"],
  // homing.csv 第 215 行
  "mekanism:factory/advanced/combining": ["mekanism:advanced_combining_factory", "ev", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 216 行
  "mekanism:factory/advanced/compressing": ["mekanism:advanced_compressing_factory", "ev", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 217 行
  "mekanism:factory/advanced/crushing": ["mekanism:advanced_crushing_factory", "ev", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 218 行
  "mekanism:factory/advanced/enriching": ["mekanism:advanced_enriching_factory", "ev", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 219 行
  "mekanism:factory/advanced/infusing": ["mekanism:advanced_infusing_factory", "ev", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 220 行
  "mekanism:factory/advanced/injecting": ["mekanism:advanced_injecting_factory", "iv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 221 行
  "mekanism:factory/advanced/purifying": ["mekanism:advanced_purifying_factory", "ev", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 222 行
  "mekanism:factory/advanced/sawing": ["mekanism:advanced_sawing_factory", "ev", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 223 行
  "mekanism:factory/advanced/smelting": ["mekanism:advanced_smelting_factory", "ev", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 224 行
  "mekanism:factory/basic/combining": ["mekanism:basic_combining_factory", "hv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 225 行
  "mekanism:factory/basic/compressing": ["mekanism:basic_compressing_factory", "hv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 226 行
  "mekanism:factory/basic/crushing": ["mekanism:basic_crushing_factory", "hv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 227 行
  "mekanism:factory/basic/enriching": ["mekanism:basic_enriching_factory", "hv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 228 行
  "mekanism:factory/basic/infusing": ["mekanism:basic_infusing_factory", "hv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 229 行
  "mekanism:factory/basic/injecting": ["mekanism:basic_injecting_factory", "iv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 230 行
  "mekanism:factory/basic/purifying": ["mekanism:basic_purifying_factory", "hv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 231 行
  "mekanism:factory/basic/sawing": ["mekanism:basic_sawing_factory", "hv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 232 行
  "mekanism:factory/basic/smelting": ["mekanism:basic_smelting_factory", "hv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 233 行
  "mekanism:chargepad": ["mekanism:chargepad", "hv", [0, 1], "###/SES"],
  // homing.csv 第 234 行
  "mekanism:chemical_crystallizer": ["mekanism:chemical_crystallizer", "luv", [0, 2], "IAI/CXC/IAI"],
  // homing.csv 第 235 行
  "mekanism:chemical_infuser": ["mekanism:chemical_infuser", "hv", [3, 0], "ACA/TXT/ACA"],
  // homing.csv 第 236 行
  "mekanism:chemical_oxidizer": ["mekanism:chemical_oxidizer", "hv", [0, 2], "ACA/P#T/ACA"],
  // homing.csv 第 237 行
  "mekanism:chemical_washer": ["mekanism:chemical_washer", "luv", [0, 2], "IBI/CXC/ITI"],
  // homing.csv 第 238 行
  "mekanism:combiner": ["mekanism:combiner", "hv", [3, 0], "ACA/_X_/ACA"],
  // homing.csv 第 239 行
  "mekanism:crusher": ["mekanism:crusher", "hv", [0, 2], "RCR/BXB/RCR"],
  // homing.csv 第 240 行
  "mekanism:digital_miner": ["mekanism:digital_miner", "ev", [3, 0], "ACA/SRS/TXT"],
  // homing.csv 第 241 行
  "mekanism:dimensional_stabilizer": ["mekanism:dimensional_stabilizer", "iv", [0, 2], "ICI/ADA/ICI"],
  // homing.csv 第 242 行
  "mekanism:electric_pump": ["mekanism:electric_pump", "hv", [0, 2], " B /AXA/OOO"],
  // homing.csv 第 243 行
  "mekanism:electrolytic_separator": ["mekanism:electrolytic_separator", "hv", [0, 2], "IRI/A#A/IRI"],
  // homing.csv 第 244 行
  "mekanism:factory/elite/combining": ["mekanism:elite_combining_factory", "iv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 245 行
  "mekanism:factory/elite/compressing": ["mekanism:elite_compressing_factory", "iv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 246 行
  "mekanism:factory/elite/crushing": ["mekanism:elite_crushing_factory", "iv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 247 行
  "mekanism:factory/elite/enriching": ["mekanism:elite_enriching_factory", "iv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 248 行
  "mekanism:factory/elite/infusing": ["mekanism:elite_infusing_factory", "iv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 249 行
  "mekanism:factory/elite/injecting": ["mekanism:elite_injecting_factory", "iv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 250 行
  "mekanism:factory/elite/purifying": ["mekanism:elite_purifying_factory", "iv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 251 行
  "mekanism:factory/elite/sawing": ["mekanism:elite_sawing_factory", "iv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 252 行
  "mekanism:factory/elite/smelting": ["mekanism:elite_smelting_factory", "iv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 253 行
  "mekanism:energized_smelter": ["mekanism:energized_smelter", "hv", [3, 0], "ACA/GXG/ACA"],
  // homing.csv 第 254 行
  "mekanism:fluidic_plenisher": ["mekanism:fluidic_plenisher", "hv", [0, 1], "III/CPC/III"],
  // homing.csv 第 255 行
  "mekanism:formulaic_assemblicator": ["mekanism:formulaic_assemblicator", "hv", [0, 2], "SPS/CXC/S#S"],
  // homing.csv 第 256 行
  "mekanism:isotopic_centrifuge": ["mekanism:isotopic_centrifuge", "ev", [0, 1], "III/CTC/III"],
  // homing.csv 第 257 行
  "mekanism:laser": ["mekanism:laser", "hv", [2, 8], "AE /AX#/AE "],
  // homing.csv 第 258 行
  "mekanism:modification_station": ["mekanism:modification_station", "iv", [0, 2], "PWP/CXC/PAP"],
  // homing.csv 第 259 行
  "mekanism:nutritional_liquifier": ["mekanism:nutritional_liquifier", "hv", [0, 2], "RCR/#X#/RCR"],
  // homing.csv 第 260 行
  "mekanism:oredictionificator": ["mekanism:oredictionificator", "hv", [0, 2], "SGS/CPC/S#S"],
  // homing.csv 第 261 行
  "mekanism:osmium_compressor": ["mekanism:osmium_compressor", "hv", [3, 0], "ACA/BXB/ACA"],
  // homing.csv 第 262 行
  "mekanism:painting_machine": ["mekanism:painting_machine", "hv", [3, 0], "ACA/#X#/ACA"],
  // homing.csv 第 263 行
  "mekanism:pigment_extractor": ["mekanism:pigment_extractor", "hv", [0, 2], "RCR/#X#/RCR"],
  // homing.csv 第 264 行
  "mekanism:pigment_mixer": ["mekanism:pigment_mixer", "hv", [3, 0], "ACA/#X#/ACA"],
  // homing.csv 第 265 行
  "mekanism:precision_sawmill": ["mekanism:precision_sawmill", "hv", [0, 2], "ICI/AXA/ICI"],
  // homing.csv 第 266 行
  "mekanism:pressurized_reaction_chamber": ["mekanism:pressurized_reaction_chamber", "hv", [0, 6], "SAS/CPC/T#T"],
  // homing.csv 第 267 行
  "mekanism:purification_chamber": ["mekanism:purification_chamber", "hv", [3, 0], "ACA/OPO/ACA"],
  // homing.csv 第 268 行
  "mekanism:quantum_entangloporter": ["mekanism:quantum_entangloporter", "luv", [0, 2], "ICI/ATA/ICI"],
  // homing.csv 第 269 行
  "mekanism:resistive_heater": ["mekanism:resistive_heater", "hv", [0, 2], "IRI/RXR/IEI"],
  // homing.csv 第 270 行
  "mekanism:rotary_condensentrator": ["mekanism:rotary_condensentrator", "hv", [0, 2], "GCG/TE#/GCG"],
  // homing.csv 第 271 行
  "mekanism:seismic_vibrator": ["mekanism:seismic_vibrator", "hv", [0, 2], "I#I/CXC/III"],
  // homing.csv 第 272 行
  "mekanism:solar_neutron_activator": ["mekanism:solar_neutron_activator", "ev", [6, 7], "A#A/CXC/III"],
  // homing.csv 第 273 行
  "mekanism:thermal_evaporation/controller": ["mekanism:thermal_evaporation_controller", "hv", [3, 5], "CGC/#B#/###"],
  // homing.csv 第 274 行
  "mekanism:factory/ultimate/combining": ["mekanism:ultimate_combining_factory", "luv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 275 行
  "mekanism:factory/ultimate/compressing": ["mekanism:ultimate_compressing_factory", "luv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 276 行
  "mekanism:factory/ultimate/crushing": ["mekanism:ultimate_crushing_factory", "luv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 277 行
  "mekanism:factory/ultimate/enriching": ["mekanism:ultimate_enriching_factory", "luv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 278 行
  "mekanism:factory/ultimate/infusing": ["mekanism:ultimate_infusing_factory", "luv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 279 行
  "mekanism:factory/ultimate/injecting": ["mekanism:ultimate_injecting_factory", "luv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 280 行
  "mekanism:factory/ultimate/purifying": ["mekanism:ultimate_purifying_factory", "luv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 281 行
  "mekanism:factory/ultimate/sawing": ["mekanism:ultimate_sawing_factory", "luv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 282 行
  "mekanism:factory/ultimate/smelting": ["mekanism:ultimate_smelting_factory", "luv", [3, 0], "ACA/IPI/ACA"],
  // homing.csv 第 283 行
  "mekanismgenerators:generator/advanced_solar": ["mekanismgenerators:advanced_solar_generator", "hv", [6, 7], "PAP/PAP/III"],
  // homing.csv 第 284 行
  "mekanismgenerators:generator/bio": ["mekanismgenerators:bio_generator", "hv", [0, 6], "RAR/BCB/IAI"],
  // homing.csv 第 285 行
  "mekanismgenerators:fission_reactor/fuel_assembly": ["mekanismgenerators:fission_fuel_assembly", "ev", [0, 2], "ISI/ITI/ISI"],
  // homing.csv 第 286 行
  "mekanismgenerators:reactor/controller": ["mekanismgenerators:fusion_reactor_controller", "luv", [3, 5], "CGC/FTF/FFF"],
  // homing.csv 第 287 行
  "mekanismgenerators:generator/gas_burning": ["mekanismgenerators:gas_burning_generator", "hv", [0, 2], "OAO/XCX/OAO"],
  // homing.csv 第 288 行
  "mekanismgenerators:generator/heat": ["mekanismgenerators:heat_generator", "hv", [0, 1], "III/WOW/CFC"],
  // homing.csv 第 289 行
  "mekanismgenerators:rotational_complex": ["mekanismgenerators:rotational_complex", "ev", [0, 2], "SAS/CAC/SAS"],
  // homing.csv 第 290 行
  "mekanismgenerators:generator/solar": ["mekanismgenerators:solar_generator", "hv", [6, 0], "###/AIA/OEO"],
  // homing.csv 第 291 行
  "mekanismgenerators:generator/wind": ["mekanismgenerators:wind_generator", "hv", [0, 2], " O /OAO/ECE"],
  // homing.csv 第 292 行
  "pneumaticcraft:advanced_air_compressor": ["pneumaticcraft:advanced_air_compressor", "hv", [4, 0], "III/I T/ICI"],
  // homing.csv 第 293 行
  "pneumaticcraft:advanced_liquid_compressor": ["pneumaticcraft:advanced_liquid_compressor", "hv", [0, 1], "III/ITT/ICI"],
  // homing.csv 第 294 行
  "pneumaticcraft:air_compressor": ["pneumaticcraft:air_compressor", "mv", [4, 0], "III/I T/IFI"],
  // homing.csv 第 295 行
  "pneumaticcraft:assembly_controller": ["pneumaticcraft:assembly_controller", "hv", [0, 2], " B /TBB/III"],
  // homing.csv 第 296 行
  "pneumaticcraft:assembly_drill": ["pneumaticcraft:assembly_drill", "hv", [3, 4], "DCC/  C/IBI"],
  // homing.csv 第 297 行
  "pneumaticcraft:assembly_laser": ["pneumaticcraft:assembly_laser", "hv", [3, 4], "DCC/  C/IBI"],
  // homing.csv 第 298 行
  "pneumaticcraft:electrostatic_compressor": ["pneumaticcraft:electrostatic_compressor", "hv", [0, 2], "BPB/PRP/BCB"],
  // homing.csv 第 299 行
  "pneumaticcraft:flux_compressor": ["pneumaticcraft:flux_compressor", "mv", [0, 2], "GCP/FRT/GQP"],
  // homing.csv 第 300 行
  "pneumaticcraft:gas_lift": ["pneumaticcraft:gas_lift", "hv", [0, 2], " T /TGT/SSS"],
  // homing.csv 第 301 行
  "pneumaticcraft:liquid_compressor": ["pneumaticcraft:liquid_compressor", "mv", [0, 3], "PBP/LCL"],
  // homing.csv 第 302 行
  "pneumaticcraft:pneumatic_dynamo": ["pneumaticcraft:pneumatic_dynamo", "mv", [0, 2], " T /GIG/IPI"],
  // homing.csv 第 303 行
  "pneumaticcraft:refinery": ["pneumaticcraft:refinery", "hv", [0, 1], "SSS/RTR/SSS"],
  // homing.csv 第 304 行
  "pneumaticcraft:thermal_compressor": ["pneumaticcraft:thermal_compressor", "hv", [0, 2], "ITI/PAP/ITI"],
  // homing.csv 第 305 行
  "pneumaticcraft:thermopneumatic_processing_plant": ["pneumaticcraft:thermopneumatic_processing_plant", "hv", [0, 1], "SSS/TPT/SSS"],
  // homing.csv 第 306 行
  "pneumaticcraft:vacuum_pump": ["pneumaticcraft:vacuum_pump", "mv", [6, 7], "GRG/TRT/SSS"],
  // homing.csv 第 307 行
  "pneumaticcraft:vortex_tube": ["pneumaticcraft:vortex_tube", "mv", [0, 2], "ITI/GTG/III"],
  // homing.csv 第 308 行
  "powah:crafting/energizing_orb": ["powah:energizing_orb", "mv", [0, 1], "ggg/gcg/rrr"],
  // homing.csv 第 309 行
  "powah:crafting/energizing_rod_basic": ["powah:energizing_rod_basic", "mv", [0, 2], " q /bcb/ h "],
  // homing.csv 第 310 行
  "powah:crafting/energizing_rod_blazing": ["powah:energizing_rod_blazing", "hv", [0, 2], " q /bcb/ h "],
  // homing.csv 第 311 行
  "powah:crafting/energizing_rod_hardened": ["powah:energizing_rod_hardened", "mv", [0, 2], " q /hch/ e "],
  // homing.csv 第 312 行
  "powah:crafting/energizing_rod_niotic": ["powah:energizing_rod_niotic", "hv", [0, 2], " q /bcb/ h "],
  // homing.csv 第 313 行
  "powah:crafting/energizing_rod_nitro": ["powah:energizing_rod_nitro", "iv", [0, 2], " q /bcb/ h "],
  // homing.csv 第 314 行
  "powah:crafting/energizing_rod_spirited": ["powah:energizing_rod_spirited", "ev", [0, 2], " q /bcb/ h "],
  // homing.csv 第 315 行
  "powah:crafting/energizing_rod_starter": ["powah:energizing_rod_starter", "mv", [0, 2], " q /bcb/ h "],
  // homing.csv 第 316 行
  "powah:crafting/furnator_basic": ["powah:furnator_basic", "mv", [0, 1], "iii/cdc/ifi"],
  // homing.csv 第 317 行
  "powah:crafting/furnator_blazing": ["powah:furnator_blazing", "hv", [0, 1], "bbb/cdc/bfb"],
  // homing.csv 第 318 行
  "powah:crafting/furnator_hardened": ["powah:furnator_hardened", "mv", [0, 1], "ggg/cdc/gfg"],
  // homing.csv 第 319 行
  "powah:crafting/furnator_niotic": ["powah:furnator_niotic", "hv", [0, 1], "ggg/cdc/gfg"],
  // homing.csv 第 320 行
  "powah:crafting/furnator_nitro": ["powah:furnator_nitro", "iv", [0, 1], "ggg/cdc/gfg"],
  // homing.csv 第 321 行
  "powah:crafting/furnator_spirited": ["powah:furnator_spirited", "ev", [0, 1], "ggg/cdc/gfg"],
  // homing.csv 第 322 行
  "powah:crafting/furnator_starter": ["powah:furnator_starter", "mv", [0, 1], "ggg/cdc/gfg"],
  // homing.csv 第 323 行
  "powah:crafting/magmator_basic": ["powah:magmator_basic", "mv", [0, 1], "iii/cdc/ifi"],
  // homing.csv 第 324 行
  "powah:crafting/magmator_blazing": ["powah:magmator_blazing", "hv", [0, 1], "bbb/cdc/bfb"],
  // homing.csv 第 325 行
  "powah:crafting/magmator_hardened": ["powah:magmator_hardened", "mv", [0, 1], "ggg/cdc/gfg"],
  // homing.csv 第 326 行
  "powah:crafting/magmator_niotic": ["powah:magmator_niotic", "hv", [0, 1], "ggg/cdc/gfg"],
  // homing.csv 第 327 行
  "powah:crafting/magmator_nitro": ["powah:magmator_nitro", "iv", [0, 1], "ggg/cdc/gfg"],
  // homing.csv 第 328 行
  "powah:crafting/magmator_spirited": ["powah:magmator_spirited", "ev", [0, 1], "ggg/cdc/gfg"],
  // homing.csv 第 329 行
  "powah:crafting/magmator_starter": ["powah:magmator_starter", "mv", [0, 1], "ggg/cdc/gfg"],
  // homing.csv 第 330 行
  "powah:crafting/player_tranmitter_basic": ["powah:player_transmitter_basic", "mv", [0, 2], " p /ici/ r "],
  // homing.csv 第 331 行
  "powah:crafting/player_tranmitter_blazing": ["powah:player_transmitter_blazing", "hv", [0, 2], " p /ici/ r "],
  // homing.csv 第 332 行
  "powah:crafting/player_tranmitter_hardened": ["powah:player_transmitter_hardened", "mv", [0, 2], " p /ici/ r "],
  // homing.csv 第 333 行
  "powah:crafting/player_tranmitter_niotic": ["powah:player_transmitter_niotic", "hv", [0, 2], " p /ici/ r "],
  // homing.csv 第 334 行
  "powah:crafting/player_tranmitter_nitro": ["powah:player_transmitter_nitro", "iv", [0, 2], " p /ici/ r "],
  // homing.csv 第 335 行
  "powah:crafting/player_tranmitter_spirited": ["powah:player_transmitter_spirited", "ev", [0, 2], " p /ici/ r "],
  // homing.csv 第 336 行
  "powah:crafting/player_tranmitter_starter": ["powah:player_transmitter_starter", "mv", [0, 2], " p /ici/ r "],
  // homing.csv 第 337 行
  "powah:crafting/reactor_basic": ["powah:reactor_basic", "hv", [0, 2], "rlr/lul/rlr"],
  // homing.csv 第 338 行
  "powah:crafting/reactor_blazing": ["powah:reactor_blazing", "iv", [0, 2], "rlr/lul/rlr"],
  // homing.csv 第 339 行
  "powah:crafting/reactor_hardened": ["powah:reactor_hardened", "ev", [0, 2], "rlr/lul/rlr"],
  // homing.csv 第 340 行
  "powah:crafting/reactor_niotic": ["powah:reactor_niotic", "iv", [0, 2], "rlr/lul/rlr"],
  // homing.csv 第 341 行
  "powah:crafting/reactor_nitro": ["powah:reactor_nitro", "zpm", [0, 2], "rlr/lul/rlr"],
  // homing.csv 第 342 行
  "powah:crafting/reactor_spirited": ["powah:reactor_spirited", "luv", [0, 2], "rlr/lul/rlr"],
  // homing.csv 第 343 行
  "powah:crafting/reactor_starter": ["powah:reactor_starter", "mv", [0, 2], "ulu/lcl/ulu"],
  // homing.csv 第 344 行
  "powah:crafting/solar_panel_basic": ["powah:solar_panel_basic", "mv", [6, 7], "ppp/cdc/iii"],
  // homing.csv 第 345 行
  "powah:crafting/solar_panel_blazing": ["powah:solar_panel_blazing", "hv", [0, 1], "ppp/cdc/bbb"],
  // homing.csv 第 346 行
  "powah:crafting/solar_panel_hardened": ["powah:solar_panel_hardened", "mv", [6, 7], "ppp/cdc/ggg"],
  // homing.csv 第 347 行
  "powah:crafting/solar_panel_niotic": ["powah:solar_panel_niotic", "hv", [0, 1], "ppp/cdc/bbb"],
  // homing.csv 第 348 行
  "powah:crafting/solar_panel_nitro": ["powah:solar_panel_nitro", "iv", [0, 1], "ppp/cdc/eee"],
  // homing.csv 第 349 行
  "powah:crafting/solar_panel_spirited": ["powah:solar_panel_spirited", "ev", [0, 1], "ppp/cdc/eee"],
  // homing.csv 第 350 行
  "powah:crafting/solar_panel_starter": ["powah:solar_panel_starter", "mv", [0, 1], "ppp/cdc/eee"],
  // homing.csv 第 351 行
  "powah:crafting/thermo_generator_basic": ["powah:thermo_generator_basic", "mv", [0, 6], "eie/cdc/ptp"],
  // homing.csv 第 352 行
  "powah:crafting/thermo_generator_blazing": ["powah:thermo_generator_blazing", "hv", [0, 6], "igi/cdc/ptp"],
  // homing.csv 第 353 行
  "powah:crafting/thermo_generator_hardened": ["powah:thermo_generator_hardened", "mv", [0, 6], "igi/cdc/ptp"],
  // homing.csv 第 354 行
  "powah:crafting/thermo_generator_niotic": ["powah:thermo_generator_niotic", "hv", [0, 6], "igi/cdc/ptp"],
  // homing.csv 第 355 行
  "powah:crafting/thermo_generator_nitro": ["powah:thermo_generator_nitro", "iv", [0, 6], "igi/cdc/ptp"],
  // homing.csv 第 356 行
  "powah:crafting/thermo_generator_spirited": ["powah:thermo_generator_spirited", "ev", [0, 6], "igi/cdc/ptp"],
  // homing.csv 第 357 行
  "powah:crafting/thermo_generator_starter": ["powah:thermo_generator_starter", "mv", [0, 1], "iii/cdc/ppp"],
  // homing.csv 第 358 行
  "thermal:charge_bench": ["thermal:charge_bench", "mv", [0, 1], "III/PCP/XPX"],
  // homing.csv 第 359 行
  "thermal:dynamo_compression": ["thermal:dynamo_compression", "mv", [0, 2], " C /IGI/YXY"],
  // homing.csv 第 360 行
  "thermal:dynamo_disenchantment": ["thermal:dynamo_disenchantment", "mv", [0, 2], " C /IGI/YXY"],
  // homing.csv 第 361 行
  "thermal:dynamo_gourmand": ["thermal:dynamo_gourmand", "mv", [0, 2], " C /IGI/YXY"],
  // homing.csv 第 362 行
  "thermal:dynamo_lapidary": ["thermal:dynamo_lapidary", "mv", [0, 2], " C /IGI/YXY"],
  // homing.csv 第 363 行
  "thermal:dynamo_magmatic": ["thermal:dynamo_magmatic", "mv", [0, 2], " C /IGI/YXY"],
  // homing.csv 第 364 行
  "thermal:dynamo_numismatic": ["thermal:dynamo_numismatic", "mv", [0, 2], " C /IGI/YXY"],
  // homing.csv 第 365 行
  "thermal:dynamo_stirling": ["thermal:dynamo_stirling", "mv", [0, 2], " C /IGI/YXY"],
  // homing.csv 第 366 行
  "thermal:machine_bottler": ["thermal:machine_bottler", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 367 行
  "thermal:machine_brewer": ["thermal:machine_brewer", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 368 行
  "thermal:machine_centrifuge": ["thermal:machine_centrifuge", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 369 行
  "thermal:machine_chiller": ["thermal:machine_chiller", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 370 行
  "thermal:machine_crafter": ["thermal:machine_crafter", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 371 行
  "thermal:machine_crucible": ["thermal:machine_crucible", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 372 行
  "thermal:machine_crystallizer": ["thermal:machine_crystallizer", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 373 行
  "thermal:machine_furnace": ["thermal:machine_furnace", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 374 行
  "thermal:machine_insolator": ["thermal:machine_insolator", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 375 行
  "thermal:machine_press": ["thermal:machine_press", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 376 行
  "thermal:machine_pulverizer": ["thermal:machine_pulverizer", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 377 行
  "thermal:machine_pyrolyzer": ["thermal:machine_pyrolyzer", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 378 行
  "thermal:machine_refinery": ["thermal:machine_refinery", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 379 行
  "thermal:machine_sawmill": ["thermal:machine_sawmill", "mv", [0, 2], " X /YCY/IPI"],
  // homing.csv 第 380 行
  "thermal:tinker_bench": ["thermal:tinker_bench", "mv", [0, 1], "III/GCG/XPX"],
  // homing.csv 第 381 行
  "productivebees:honey_generator": ["productivebees:honey_generator", "mv", [0, 2], "IHI/IFI/III"],
  // homing.csv 第 382 行
  "productivebees:powered_centrifuge/thermal": ["productivebees:powered_centrifuge", "mv", [0, 2], "RIR/ICI/RBR"],
  // homing.csv 第 383 行
  "productivebees:powered_centrifuge/mekanism": ["productivebees:powered_centrifuge", "mv", [0, 2], "RBR/ICI/RBR"],
  // homing.csv 第 384 行
  "productivebees:heated_centrifuge": ["productivebees:heated_centrifuge", "hv", [0, 1], "III/UDU/CGC"],
  // homing.csv 第 385 行
  "mekanism:fuelwood_heater": ["mekanism:fuelwood_heater", "hv", [0, 2], "SCS/#X#/SSS"],
  // homing.csv 第 386 行
  "mekanism:laser_amplifier": ["mekanism:laser_amplifier", "ev", [0, 1], "SSS/SE#/SSS"],
  // homing.csv 第 387 行
  "mekanism:laser_tractor_beam": ["mekanism:laser_tractor_beam", "ev", "widen", "P/#"],
  // homing.csv 第 388 行
  "draconicevolution:machines/wyvern_crafting_injector": ["draconicevolution:wyvern_crafting_injector", "luv", [1, 3], "draconicevolution:fusion_crafting"],
  // homing.csv 第 389 行
  "draconicevolution:machines/awakened_crafting_injector": ["draconicevolution:awakened_crafting_injector", "zpm", [0, 1], "draconicevolution:fusion_crafting"],
  // homing.csv 第 390 行
  "draconicevolution:celestial_manipulator": ["draconicevolution:celestial_manipulator", "zpm", [0, 3], "ABA/CDC/EFE"],
  // homing.csv 第 391 行
  "draconicevolution:machines/chaotic_crafting_injector": ["draconicevolution:chaotic_crafting_injector", "uv", [0, 1], "draconicevolution:fusion_crafting"],
  // homing.csv 第 392 行
  "pneumaticcraft:charging_station": ["pneumaticcraft:charging_station", "mv", [0, 1], "  T/PPP/SSS"],
  // homing.csv 第 393 行
  "pneumaticcraft:uv_light_box": ["pneumaticcraft:uv_light_box", "mv", [3, 6], "LLL/IBT/III"],
  // homing.csv 第 394 行
  "pneumaticcraft:solar_compressor": ["pneumaticcraft:solar_compressor", "hv", [0, 1], "WWW/PGP/TBT"],
  // homing.csv 第 395 行
  "pneumaticcraft:fluid_mixer": ["pneumaticcraft:fluid_mixer", "hv", [0, 2], " T /WRW/TPT"],
  // homing.csv 第 396 行
  "pneumaticcraft:programmable_controller": ["pneumaticcraft:programmable_controller", "hv", [0, 2], "IRI/CDP/INI"],
  // homing.csv 第 397 行
  "pneumaticcraft:pressurized_spawner": ["pneumaticcraft:pressurized_spawner", "iv", [0, 2], "ITI/TET/ITI"],
  // homing.csv 第 398 行
  "enderio:xp_obelisk": ["enderio:xp_obelisk", "hv", [0, 2], " R / I /ICI"],
  // homing.csv 第 399 行
  "botania:mana_fluxfield": ["botania:mana_fluxfield", "hv", [0, 1], "SRS/RMR/SRS"],
}
