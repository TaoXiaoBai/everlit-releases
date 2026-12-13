# GregTech 配置取值（pack/config/gtceu.yaml）

issue #12。整合包自带一份完整的 `config/gtceu.yaml`：内容是 GregTech CEu Modern 7.5.3 第一次启动生成的默认文件，只改了下面表里标“改”的四项。其余开关保持默认。

原则：四门手艺都是必修，不需要把 GregTech 调到感觉不到；只要求序章和第一章不被它卡住。判断依据是 CI 从游戏里导出的真实配方（启动测试日志里“开局物品在游戏里的做法”一节，清单在 `design/sheets/recipe_dump.json` 的 `show`）。

## 影响原版配方、工具、矿物生成的开关

| 开关 | 默认 | 本包 | 理由 |
|---|---|---|---|
| recipes.disableManualCompression | true | **改 false** | 默认时铁块等九合一只能用压缩机做。第一章核心座要一个铁块，玩家此时还没有压缩机。改回工作台九合一。 |
| recipes.harderCharcoalRecipe | true | **改 false** | 默认时熔炉不再把原木烧成木炭，木炭只能从木炭块拆、或者用热解炉。第一章灯芯和几种火种都要木炭。 |
| recipes.hardGlassRecipes | true | **改 false** | 默认时熔炉不再把沙子烧成玻璃。第一章透镜要十六块玻璃，很多模组的早期物品也要玻璃。 |
| recipes.flintAndSteelRequireSteel | true | **改 false** | 默认时打火石要钢齿轮和弹簧。第一章末尾“去下界”要一个打火石，那时钢还没做出来。 |
| recipes.hardIronRecipes | true | true | 桶、炼药锅、漏斗、铁栏杆要铁板和锻造锤。锻造锤在工作台就能做，属于 GregTech 的入门手感，保留。 |
| recipes.hardAdvancedIronRecipes | true | true | 铁门、铁砧等要铁板铁棒。序章和第一章用不到，保留。 |
| recipes.nerfPaperCrafting | true | true | 纸要先把甘蔗磨碎。任务不要求纸，保留。 |
| recipes.removeVanillaTNTRecipe | true | true | 不影响任务，保留。 |
| recipes.harderBrickRecipes / nerfWoodCrafting / hardWoodRecipes / hardRedstoneRecipes / hardToolArmorRecipes / hardMiscRecipes / hardDyeRecipes | false | false | 默认就是关的，不动。 |
| worldgen.oreVeins.removeVanillaOreGen | true | true | 原版零散矿石不生成，矿只在 GregTech 大矿脉里。这是 GregTech 的核心玩法，保留；序章“第一炉铁”的说明里已写明矿脉和地表岩石提示。 |
| worldgen.oreVeins.removeVanillaLargeOreVeins | true | true | 同上。 |
| worldgen.oreVeins.oreVeinGridSize | 3 | 3 | 每 3×3 区块一处矿脉，保留。 |
| worldgen.oreVeins.oreIndicators | true | true | 矿脉上方地表有小块岩石提示，序章说明依赖它，必须保持开。 |
| machines.requireGTToolsForBlocks | true | true | 拆机器、外壳、导线要扳手等工具。扳手是第一台锅炉的配方材料，玩家一定会有，保留。 |

## 怎么确认生效

启动测试会把游戏实际用的 `config/gtceu.yaml` 整份打进日志，并在“开局物品在游戏里的做法”一节列出木炭、玻璃、铁块、打火石、桶等的实际配方。改完以后应当看到：熔炉烧原木出木炭、熔炉烧沙子出玻璃、工作台九个铁锭合铁块、工作台燧石加铁锭出打火石。

## 还要试玩才能回答的

- 在本包地形里找到第一处铁矿脉要多久（矿脉间隔 3 区块）。
- 锡矿脉好不好找（青铜要锡）。
