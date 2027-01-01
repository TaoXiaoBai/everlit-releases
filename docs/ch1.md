# 序章与第一章规格

本文件按 2.0 的实际做法写（六选三，`docs/DECISIONS.md` D-54 到 D-58）。1.x 的写法（四个必修行会各交 16 个、上交猎获印记、工艺核心要四种火种）见本文件的提交历史。物品只写显示名的地方，ID 一律从 `registry-snapshot/` 里查；查不到就按 `docs/WORKFLOW.md` 停下来。数字全部是设计值，没有试玩过。

内容以源表为准：任务在 `design/sheets/quests.json`，配方在 `design/sheets/recipes.json`，物品在 `design/sheets/items.csv`，标签在 `design/sheets/tags.csv`。本文件和源表不一致时以源表为准，并回来改这里。

## 1. 第一章要回答的问题

0.1 起，序章和第一章的目的是把循环完整走通一遍并回答下面的问题。到 2.0 为止还没有人试玩过，这些问题都还没有答案（issue #6、#19、#20）。

| 问题 | 怎么判断 | 答案是否定时 |
| --- | --- | --- |
| “做火种、建塔、点灯”好玩吗 | 玩完第一章后想不想接着玩 | 停下后续章节，回到设计层面 |
| 第一章挑三家交差，会不会太重或太轻 | 记录每条线各花了多久、哪条线让人想放弃、有没有只挑最省事的三家 | 调那条线的步数或数量 |
| 火种的数量够不够让人想搭自动化 | 第几次终合成时开始觉得该自动化了 | 调终合成的产出数 |
| 两个首领的难度和距离对这个阶段合适吗 | 找到并击败各花了多久，当时的装备（issue #42：乌姆武提可能在 3000 格外） | 换目标或调结构密度 |
| 任务书能不能把人带到终点 | 有多少次卡住超过 20 分钟 | 重写那一段任务 |

## 2. 自定义物品（24 个）

| ID | 显示名 | 类型 |
| --- | --- | --- |
| `everlit:kindling_artisan_t1` | 一阶锅炉火种 | 物品 |
| `everlit:kindling_nexus_t1` | 一阶电弧火种 | 物品 |
| `everlit:kindling_arcane_t1` | 一阶符文火种 | 物品 |
| `everlit:kindling_expedition_t1` | 一阶狩猎火种 | 物品 |
| `everlit:kindling_harvest_t1` | 一阶灶台火种 | 物品 |
| `everlit:kindling_builder_t1` | 一阶窑炉火种 | 物品 |
| `everlit:kindling_blank_artisan_t1` | 一阶锅炉火种胚 | 物品 |
| `everlit:kindling_blank_nexus_t1` | 一阶电弧火种胚 | 物品 |
| `everlit:kindling_blank_arcane_t1` | 一阶符文火种胚 | 物品 |
| `everlit:kindling_blank_expedition_t1` | 一阶狩猎火种胚 | 物品 |
| `everlit:kindling_blank_harvest_t1` | 一阶灶台火种胚 | 物品 |
| `everlit:kindling_blank_builder_t1` | 一阶窑炉火种胚 | 物品 |
| `everlit:builder_panel_t1` | 一阶营造构件 | 物品 |
| `everlit:mark_wroughtnaut` | 猎获印记：钢铁守护者 | 物品 |
| `everlit:mark_umvuthi` | 猎获印记：乌姆武提 | 物品 |
| `everlit:hunt_license_ch1` | 一阶猎证 | 物品 |
| `everlit:permit_t1` | 一阶营造许可证 | 物品 |
| `everlit:beacon_shard_ch1` | 第一章灯塔碎片 | 物品 |
| `everlit:tech_core_ch1` | 第一章工艺核心 | 物品 |
| `everlit:wick_l1` | 一级灯芯 | 物品 |
| `everlit:beacon_casing_t1` | 一档灯塔外壳 | 方块 |
| `everlit:beacon_lens_t1` | 一档灯塔透镜 | 方块 |
| `everlit:beacon_brazier` | 灯塔火盆 | 方块 |
| `everlit:beacon_core` | 灯塔核心座 | 方块 |

物品标签：`everlit:kindling_t1` 包含六种一阶火种，灯塔部件和工艺核心都认它；`everlit:kindling_life_t1` 包含灶台、窑炉两种火种（“添燃料”任务用）；`everlit:fuel_harvest`、`everlit:fuel_builder` 分别是灯塔认的两类燃料。

## 3. 六条产线（一阶）

六个行会地位相同，点灯时挑任意三家交差（第 6 节）。每批胚最终得到 4 个火种。工匠、枢机一次处理一批，秘法、远征、丰饶、营造按单个胚加工。三家交差共 48 个，塔和灯芯共 17 个，第一个工艺核心 3 个，合计 68 个。可各做 6 批共 72 个，交差前先留足每家 16 个。其余火种可混用，不要求三家均摊。若材料紧，可做 6、6、5 批。各留 16 个后剩 8、8、4 个，刚够搭塔与合成第一枚核心，没有余量。

| 行会 | 用到的模组和设备 | 步骤 | 火种胚和终合成 | 副产物 |
| --- | --- | --- | --- | --- |
| 工匠会（7 步） | Create：水车、石磨、动力冲压机、鼓风机、工作盆和动力搅拌器 | ①工作台合安山合金 ②石磨磨圆石出砂砾 ③石磨磨砂砾出燧石 ④冲压机压铁板 ⑤冲压机在工作盆上压火种胚 ⑥鼓风机隔岩浆把原木烧成木炭 ⑦搅拌器终合成 | 火种胚：工作盆压缩，铁板 ×2、燧石 ×2、安山合金 ×1，出 4 个；火种：工作盆搅拌（不加热），火种胚 ×4、木炭 ×2，出 4 个 | 搅拌出灰烬 ×1，不取走工作盆会堵 |
| 枢机会（7 步） | GregTech 蒸汽阶段：研钵、低压蒸汽固体燃料锅炉、低压蒸汽锻造锤、低压蒸汽合金炉、焦炉 | ①研钵磨铜粉、锡粉，混成青铜粉 ②熔炉烧青铜锭 ③锻造锤打青铜板 ④合金炉炼红色合金 ⑤合金炉合火种胚 ⑥焦炉把煤炼成焦煤 ⑦合金炉终合成 | 火种胚：低压蒸汽合金炉，青铜板 ×2、红色合金锭 ×1，出 4 个；火种：低压蒸汽合金炉，火种胚 ×4、焦煤 ×1，出 4 个 | 焦炉出杂酚油，存在焦炉自己的液体槽里，满了焦炉会停 |
| 秘法会（6 步） | Botania：白雏菊、产能花、魔力池；Ars Nouveau：魔源罐、灌注室 | ①白雏菊转化出活石 ②魔力池灌注出魔力钢 ③魔力池灌注出魔力尘 ④灌注室做魔源宝石 ⑤工作台做火种胚 ⑥魔力池灌注火种胚 | 火种胚：工作台，魔力钢锭 ×1、魔源宝石 ×1、活石 ×2、魔力尘 ×1，出 4 个；火种：每个火种胚在魔力池里灌注成 1 个（耗魔力 1000） | 合成火种胚时格子里留下魔钢粒 ×1 |
| 远征会（7 步） | 主世界的敌对生物（可以用刷怪设施）；烟熏炉；Farmer's Delight：砧板、刀 | ①取得骨头、腐肉、蛛眼、火药 ②打两个首领拿印记 ③合一阶猎证 ④烟熏炉把腐肉熏成皮革（六张备两块煤） ⑤工作台合发酵蛛眼 ⑥工作台合火种胚 ⑦砧板切火种 | 火种胚：工作台，皮革 ×1、发酵蛛眼 ×1、骨头 ×2、火药 ×1，加一阶猎证（不消耗），出 4 个；火种：砧板用刀切，每个火种胚出 1 个 | 每切一次出骨粉 ×1 |
| 丰饶会（6 步） | Farmer's Delight：厨锅、砧板、刀；营火或炉灶 | ①砧板切稻穗出稻米和草秆 ②厨锅熬番茄酱 ③四道料理 ④草秆合粗布 ⑤厨锅合火种胚 ⑥营火烤火种 | 火种胚：厨锅，牛肉炖、蔬菜汤、炒饭、鱼肉炖各 1 份加粗布 ×1，出 4 个；火种：营火或炉灶烤，每个火种胚出 1 个 | 切稻穗出草秆（拿去合粗布）；四个碗由厨锅退出来 |
| 营造会（7 步） | Create：动力锯、工作盆和动力冲压机；熔炉 | 先领一阶营造许可证（持有床、箱子、熔炉、工作台各 1 个）。①动力锯锯木板 ②烧石头合石砖 ③烧玻璃 ④烧红砖合红砖块 ⑤工作盆压营造构件 ⑥工作台合火种胚 ⑦熔炉烧火种 | 构件：工作盆压缩，石砖类 ×4、木板类 ×4、玻璃类 ×4、红砖块 ×1，出 2 个；火种胚：工作台，构件 ×4 加许可证（不消耗），出 4 个；火种：熔炉烧，每个火种胚出 1 个 | 压构件出沙砾 ×1，不取走工作盆会堵 |

- 铁板写 GregTech 的铁板（`gtceu:iron_plate`）：材料统一（D-46）以后冲压机压出来的就是它。
- 秘法会选“魔力池灌注”做最后一步，是因为它消耗魔力，量一大就逼着玩家认真做产魔力的花；而且往池子里丢物品很容易自动化。
- 枢机会的火种胚和终合成是新增的 GregTech 配方，耗电 8，蒸汽合金炉能做；其余步骤用 GregTech 自带的配方。蒸汽合金炉只有一个输出格，带副产物的配方不开工（D-59），所以枢机会的副产物放在焦炉这一步。
- 步数和副产物是 D-62 定的（仓库所有者 2026-12-15）。各步每次出几个、要几份料都没有试玩过。
- 营造会的建材按类计，用现成的标签：`minecraft:stone_bricks`、`minecraft:planks`、`forge:glass`。许可证是营造会任务的奖励，丢了可以补领。
- 第一章各条线互不供料，用来上手（DESIGN 第 4.1 节）。
- 物品的中文名以各模组自己的语言文件为准。启动测试会把任务书用到的物品在游戏里的中文名导出到 `names_zh.json`，写任务文字时照着它写。

### 第一台固体燃料锅炉

主世界既有格雷科技矿脉，也保留了通用机械的散锡矿。粗锡石和粗锡都能在熔炉里炼成格雷科技锡锭。把锭和研钵放进工作台磨成粉。三份铜粉加一份锡粉，工作台实测选中格雷科技配方，产三份青铜粉。四批用十二份铜粉和四份锡粉，烧成十二个锭。

「青铜」任务只查持有 8 个锭。第一台锅炉的配方要 5 块青铜板、一把扳手、两个红砖块和一个熔炉。手敲 5 块板共需 10 个锭，工具和管道另计。低压蒸汽锻造锤要先有蒸汽才能用，不能用它的三锭出两板折算首台锅炉。

### 首领与猎证

| 目标 | 来源模组 | 所在 | 掉落 |
| --- | --- | --- | --- |
| 钢铁守护者 | Mowzie's Mobs | 主世界地下的石室 | `everlit:mark_wroughtnaut` ×2，必定掉落 |
| 乌姆武提 | Mowzie's Mobs | 主世界热带草原的部落 | `everlit:mark_umvuthi` ×2，必定掉落 |

- 两种印记各一个加一张纸，工作台合成一阶猎证（D-56）。做狩猎火种时放上猎证，不消耗。印记不再上交点灯；不选远征会可以不打首领。
- 多出的印记留作备用（再做一张猎证）。

## 4. 灯塔燃料

一级灯塔点亮后，可以往核心座下面的箱子里放灶台火种或窑炉火种换增益（DESIGN 第 6 节）。“添燃料”是可选任务，持有任意 3 个一阶生活火种即可。

## 5. 一级灯塔

结构：占地 3×3，总高 5。用料合计：外壳 33、透镜 8、火盆 1、核心座 1。燃料箱放在核心座正下方一格。

| 产物 | 配方（工作台） | 一次产出 |
| --- | --- | --- |
| 火盆 | 营火 ×1 在中间，四边铁锭 ×4，四角石砖 ×4 | 1 |
| 一档外壳 | 石砖 ×8 围一圈，中间任意一阶火种 ×1 | 8 |
| 一档透镜 | 玻璃 ×4、任意一阶火种 ×1，无序合成 | 2 |
| 核心座 | 铁块 ×1 在中间，四边任意一阶火种 ×4，四角石砖 ×4 | 1 |
| 一级灯芯 | 四角线 ×4，四边任意一阶火种 ×4，中间木炭 ×1 | 1 |
| 第一章工艺核心 | 第一章碎片（不消耗）加任意三个一阶火种，无序合成 | 1 |

第一座一级灯塔一共消耗 17 个一阶火种：外壳 5、透镜 4、核心座 4、灯芯 4，哪家的都行（D-55）。

灯芯是工具，点灯不消耗，可以拿去点别的塔。所以从第二座塔起只要 13 个火种。另外留了一个给以后困难版用的开关：开关在 `pack/kubejs/config/everlit.json` 的 `beaconConsumesWick`，默认关；打开以后，每座塔第一次点亮扣一根手里的灯芯（创造模式不扣），已经亮着的塔再点、升级都不扣。二级起的灯芯是由上一级升级来的，开关打开后升级配方要不要跟着调，留到做困难版时再定（issue #38）。

## 6. 点灯

点灯分两部分：

- 六个“交差”任务，每家上交本家一阶火种 16 个。前置是“点火”。
- “点灯”任务：交差完成任意三个以后才能开始（`min_required_dependencies` 为 3，linear 模式），条件是玩家拥有进度 `everlit:beacon/lit_l1`。

奖励：第一章灯塔碎片 ×1；阶段标记 `everlit_lit_ch1`（自动发放）；经验 10 级。有了这个标记才能进下界。碎片要玩家自己点领取，丢了可以在“补领碎片”任务里再领（这个任务要点灯完成后才能开始）。

## 7. 任务骨架

用词：“持有”指背包里有就算、不拿走；“上交”指被任务消耗；“勾选”指读完手动点完成；“进度”指达成游戏进度后自动完成。下表由源表整理，前置一列写的是任务标识符。

### 序章「醒火」（26 个）

首次发书时服务端只通知当事玩家播放片头，复用 `everlit_welcomed` 标记。六点火种汇入灯塔只作叙事，不在世界里建塔，不给进度或增益。受伤、按键、点击、打开背包或退出世界会结束播放。旧档可用 `/everlit_intro` 重看，不重复发书。

片头脚本在 `pack/kubejs/startup_scripts/everlit_opening.js` 注册客户端事件，`client_scripts/everlit_opening.js` 收到通知后触发。图集 `assets/everlit/textures/gui/wake.png` 包含远景、近景、灯火和中英字幕。若调整「醒来」首句或序章名称，同步核对两种字幕。改启动脚本后需重启客户端。

| 标识符 | 标题 | 完成条件 | 前置 |
| --- | --- | --- | --- |
| ch0_wake | 醒来 | 勾选 | 无 |
| ch0_questbook | 任务书 | 勾选 | ch0_wake |
| ch0_emi | 查配方 | 勾选 | ch0_questbook |
| ch0_map | 地图（可选） | 勾选 | ch0_emi |
| ch0_guilds | 六个行会 | 勾选 | ch0_questbook |
| ch0_wood | 原木 | 持有 #minecraft:logs ×16 | ch0_wake |
| ch0_tools | 工具 | 持有 minecraft:stone_pickaxe ×1；持有 minecraft:stone_axe ×1 | ch0_wood |
| ch0_iron | 第一炉铁 | 持有 minecraft:iron_ingot ×8 | ch0_tools |
| ch0_food | 口粮 | 持有 minecraft:bread ×8 | ch0_wake |
| ch0_bed | 过夜 | 持有 #minecraft:beds ×1 | ch0_wood |
| ch0_campfire | 生火 | 持有 minecraft:campfire ×1 | ch0_wood |
| ch0_home | 安家 | 持有 minecraft:chest ×2；持有 minecraft:furnace ×1；持有 minecraft:crafting_table ×1 | ch0_tools |
| ch0_backpack | 背包（可选） | 持有 sophisticatedbackpacks:backpack ×1 | ch0_home |
| ch0_waystone | 传送石碑（可选） | 勾选 | ch0_home |
| ch0_brazier | 火盆 | 持有 everlit:beacon_brazier ×1 | ch0_campfire、ch0_iron |
| ch0_done | 醒火 | 勾选 | ch0_brazier、ch0_guilds、ch0_home |
| ch0_claim | 给家划一块地（可选） | 勾选 | ch0_home |
| ch0_tier | 三档难度（可选） | 勾选 | ch0_wake |
| ch0_sill_beam | 窗台比屋子先好（可选） | 在两根立柱之间横放一根橡木原木 | ch0_tools |
| ch0_sill_trim | 只刨朝里的那根（可选） | 用主手的斧头给中间的横木去皮 | ch0_sill_beam |
| ch0_sill_pot | 土先住进去（可选） | 亲手把空花盆放在去皮横木顶上 | ch0_sill_trim |
| ch0_sill_bloom | 有人住了（可选） | 主手拿虞美人或蒲公英，在这只盆里栽下花 | ch0_sill_pot |
| ch0_oar_lamp | 雾里的第一桨（可选） | 主手拿木棍蹲下右击水边直立的火把 | ch0_wood |
| ch0_oar_away | 让船头对准雾（可选） | 从岸灯六格内掌舵，划普通木船离灯至少十六格 | ch0_oar_lamp |
| ch0_oar_bank | 那头也要有光（可选） | 上岸后在原船六格内、离起点至少十六格的水边竖第二支火把 | ch0_oar_away |
| ch0_oar_home | 认得回家的路（可选） | 两盏灯都留着，驾原船回到第一支火把五格内 | ch0_oar_bank |

### 第一章「拓荒」（原有 43 项，另有 8 项可选驿站、4 项熔炉练习、4 项送种过渠、4 项牧羊立标、4 项驿站箭闩和 4 项洗旗）

| 标识符 | 标题 | 完成条件 | 前置 |
| --- | --- | --- | --- |
| ch1_start | 拓荒 | 勾选 | ch0_done |
| ch1_blueprint | 图纸 | 勾选 | ch1_start |
| ch1_iron_stock | 备铁 | 持有 minecraft:iron_ingot ×32 | ch1_start |
| ch1_stone_bricks | 备石 | 持有 minecraft:stone_bricks ×64 | ch1_start |
| ch1_armor | 防身（可选） | 持有 minecraft:iron_chestplate ×1；持有 minecraft:shield ×1 | ch1_iron_stock |
| ch1_hunt_wroughtnaut | 钢铁守护者（可选） | 持有 everlit:mark_wroughtnaut ×1 | ch1_armor |
| ch1_hunt_umvuthi | 乌姆武提（可选） | 持有 everlit:mark_umvuthi ×1 | ch1_armor |
| ch1_artisan_door | 工匠会入门（可选） | 持有 create:basin ×1 | ch1_start |
| ch1_artisan_first | 第一批锅炉火种（可选） | 持有 everlit:kindling_artisan_t1 ×4 | ch1_artisan_door |
| ch1_artisan_stock | 备足锅炉火种（可选） | 持有 everlit:kindling_artisan_t1 ×16 | ch1_artisan_first |
| ch1_casing | 外壳 | 持有 everlit:beacon_casing_t1 ×33 | ch1_blueprint |
| ch1_nexus_door | 枢机会入门（可选） | 持有 gtceu:lp_steam_solid_boiler ×1 | ch1_start |
| ch1_nexus_first | 第一批电弧火种（可选） | 持有 everlit:kindling_nexus_t1 ×4 | ch1_nexus_door |
| ch1_nexus_stock | 备足电弧火种（可选） | 持有 everlit:kindling_nexus_t1 ×16 | ch1_nexus_first |
| ch1_core | 核心座 | 持有 everlit:beacon_core ×1 | ch1_blueprint |
| ch1_arcane_door | 秘法会入门（可选） | 持有 botania:mana_pool ×1 | ch1_start |
| ch1_arcane_first | 第一批符文火种（可选） | 持有 everlit:kindling_arcane_t1 ×4 | ch1_arcane_door |
| ch1_arcane_stock | 备足符文火种（可选） | 持有 everlit:kindling_arcane_t1 ×16 | ch1_arcane_first |
| ch1_lens | 透镜 | 持有 everlit:beacon_lens_t1 ×8 | ch1_blueprint |
| ch1_expedition_door | 远征会入门（可选） | 持有 minecraft:iron_sword ×1 | ch1_start |
| ch1_expedition_first | 第一批狩猎火种（可选） | 持有 everlit:kindling_expedition_t1 ×4 | ch1_expedition_door |
| ch1_expedition_stock | 备足狩猎火种（可选） | 持有 everlit:kindling_expedition_t1 ×16 | ch1_expedition_first |
| ch1_harvest_door | 丰饶会入门（可选） | 持有 farmersdelight:cooking_pot ×1 | ch1_start |
| ch1_harvest_first | 第一批灶台火种（可选） | 持有 everlit:kindling_harvest_t1 ×4 | ch1_harvest_door |
| ch1_harvest_stock | 备足灶台火种（可选） | 持有 everlit:kindling_harvest_t1 ×16 | ch1_harvest_first |
| ch1_builder_door | 营造会入门（可选） | 持有 everlit:permit_t1 ×1 | ch1_start |
| ch1_builder_first | 第一批窑炉火种（可选） | 持有 everlit:kindling_builder_t1 ×4 | ch1_builder_door |
| ch1_builder_stock | 备足窑炉火种（可选） | 持有 everlit:kindling_builder_t1 ×16 | ch1_builder_first |
| ch1_wick | 灯芯 | 持有 everlit:wick_l1 ×1 | ch1_blueprint |
| ch1_ignite | 点火 | 进度 everlit:beacon/lit_l1 | ch1_casing、ch1_lens、ch1_core、ch1_wick、ch0_brazier |
| ch1_fuel | 添燃料（可选） | 持有 #everlit:kindling_life_t1 ×3 | ch1_ignite |
| ch1_light | 点灯 | 进度 everlit:beacon/lit_l1 | 3 / 6：ch1_tribute_artisan、ch1_tribute_nexus、ch1_tribute_arcane、ch1_tribute_expedition、ch1_tribute_harvest、ch1_tribute_builder |
| ch1_shard | 碎片 | 持有 everlit:beacon_shard_ch1 ×1 | ch1_light |
| ch1_shard_reissue | 补领碎片（可选） | 勾选 | ch1_light |
| ch1_nether_prep | 下界准备 | 持有 minecraft:obsidian ×10；持有 minecraft:flint_and_steel ×1 | ch1_light |
| ch1_tech_core | 工艺核心 | 持有 everlit:tech_core_ch1 ×1 | ch1_shard |
| ch1_done | 第一章完 | 勾选 | ch1_tech_core、ch1_nether_prep、ch1_light |
| ch1_tribute_artisan | 交差：工匠会（可选） | 上交 everlit:kindling_artisan_t1 ×16 | ch1_ignite |
| ch1_tribute_nexus | 交差：枢机会（可选） | 上交 everlit:kindling_nexus_t1 ×16 | ch1_ignite |
| ch1_tribute_arcane | 交差：秘法会（可选） | 上交 everlit:kindling_arcane_t1 ×16 | ch1_ignite |
| ch1_tribute_expedition | 交差：远征会（可选） | 上交 everlit:kindling_expedition_t1 ×16 | ch1_ignite |
| ch1_tribute_harvest | 交差：丰饶会（可选） | 上交 everlit:kindling_harvest_t1 ×16 | ch1_ignite |
| ch1_tribute_builder | 交差：营造会（可选） | 上交 everlit:kindling_builder_t1 ×16 | ch1_ignite |
| ch1_post0 | 河口驿（可选） | 持有 minecraft:oak_boat ×1、minecraft:barrel ×1 | ch1_start |
| ch1_post1 | 工作台和熔炉（可选） | 持有 minecraft:crafting_table ×1、minecraft:furnace ×1 | ch1_post0 |
| ch1_post2 | 留一份面包（可选） | 持有 minecraft:bread ×2 | ch1_post1 |
| ch1_post3 | 盖印 · 河口驿（可选） | 进度 everlit:station/ch1_post | ch1_post2 |
| ch1_hall4 | 半块门牌（可选） | 持有 minecraft:oak_sign ×1、minecraft:barrel ×1 | ch1_post3 |
| ch1_hall5 | 烟熏炉和箱子（可选） | 持有 minecraft:smoker ×1、minecraft:chest ×1 | ch1_hall4 |
| ch1_hall6 | 留一份烤马铃薯（可选） | 持有 minecraft:baked_potato ×4 | ch1_hall5 |
| ch1_hall7 | 盖印 · 半块门牌（可选） | 进度 everlit:station/ch1_hall | ch1_hall6 |
| ch1_washflag_basin | 洗掉最上面那道浪（可选） | 蹲下，拿一面两层图案的旗点空炼药锅 | ch1_start |
| ch1_washflag_fill | 水要到锅沿（可选） | 用一桶水灌满刚才的锅 | ch1_washflag_basin |
| ch1_washflag_rinse | 只下一次水（可选） | 把登记过的图案洗到只剩底层 | ch1_washflag_fill |
| ch1_washflag_fly | 老船工认得这面（可选） | 在锅边六格内立起或挂好留着原底纹的旗 | ch1_washflag_rinse |
| ch1_latch_pulse | 看门人去吃饭了（可选） | 拿普通箭按木按钮，等红石开门后自动复位 | ch1_post0 |
| ch1_latch_hold | 留一把钥匙在墙上（可选） | 从正面三格外射中木按钮并保持开门 | ch1_latch_pulse |
| ch1_latch_pass | 空出两只手（可选） | 在箭压住木钮时从正面步行穿门 | ch1_latch_hold |
| ch1_latch_reset | 离开时请带走钥匙（可选） | 亲自收回箭，等红石和门自动复位 | ch1_latch_pass |
| ch1_wool_guide | 会走的路标（可选） | 拿木栅栏蹲下右击未剪毛的成年绵羊 | ch1_start |
| ch1_wool_walk | 倒着走的领路人（可选） | 手持小麦让同一只羊跟随，离开原地至少八格 | ch1_wool_guide |
| ch1_wool_clip | 借一小绺（可选） | 亲自给跟来的这只羊剪毛 | ch1_wool_walk |
| ch1_wool_flag | 下回看杆顶（可选） | 在剪毛处六格内把同色羊毛放到木栅栏上 | ch1_wool_clip |
| ch1_seed_channel | 送一粒麦种过渠（可选） | 用木棍蹲下右击六格直渠上游端壁的圆石 | ch1_start |
| ch1_seed_launch | 今天河水跑腿（可选） | 亲手投一粒小麦种子进头两格水 | ch1_seed_channel |
| ch1_seed_catch | 到菜园那头等（可选） | 在下游最后两格接回顺水漂来的原掉落物 | ch1_seed_launch |
| ch1_seed_sow | 明天的面包（可选） | 在末格水正旁边的耕地亲手种小麦 | ch1_seed_catch |
| ch1_kiln_cold | 师傅只留了一块煤（可选） | 进度 everlit:kilnshift/cold | ch1_start |
| ch1_kiln_glass | 先别拿玻璃（可选） | 进度 everlit:kilnshift/glass | ch1_kiln_cold |
| ch1_kiln_blocked | 明明还有火（可选） | 进度 everlit:kilnshift/blocked | ch1_kiln_glass |
| ch1_kiln_stone | 给石头腾个位置（可选） | 进度 everlit:kilnshift/stone | ch1_kiln_blocked |

- 「明明还有火」从拓荒页上方进入。主世界副手拿木棍，关上只装一个沙子的冷熔炉。用一块煤炭烧出玻璃，留在右格，再让一块圆石等满一秒。看到提示后只取玻璃，等原炉用余火烧出石头。三分钟内留在同一台熔炉八格内。练习不改炉内物品，没有额外奖励。

- 六家的“入门、第一批、备足”都可选，只是给各家一条带路的线；真正卡点灯的是“交差”。
- 外壳、透镜、核心座、灯芯只要求“图纸”，不再要求某一家的第一批火种（D-55）。

### 行会页（一阶部分）

每家先看一阶。六个行会各分七页，按阶选页。新增的备料任务可以跳过，不会挡住火种或交差。

| 页 | 一阶任务数 | 走向 |
| --- | --- | --- |
| 工匠会 | 17 | 说明 → 安山合金 → 水车 → 石磨 → 砂砾 → 燧石 → 冲压机 → 铁板 → 工作盆 → 火种胚 → 鼓风机烧木炭 → 火种 → 收尾。另有搅拌头、扇叶、齿轮三项选做和一张专家档选读卡 |
| 枢机会 | 18 | 说明 → 青铜粉 → 青铜 → 锅炉 → 锻造锤 → 青铜板 → 合金炉 → 红色合金 → 火种胚 → 焦炉 → 焦煤 → 火种 → 收尾。另有研钵、铜粉、锡粉、焦炉砖块、焦炉仓五项选做 |
| 秘法会 | 18 | 说明 → 白雏菊 → 活石 → 魔力池 → 产能花和发射器 → 魔力钢 → 魔力尘 → 魔源罐 → 灌注室 → 魔源宝石 → 火种胚 → 火种 → 收尾。另有花药台、白花瓣、活木、活木枝和火红莲备料五项 |
| 远征会 | 18 | 说明 → 装备 → 战利品 → 熏皮革 → 发酵蛛眼 → 火种胚 → 火种 → 收尾；从“装备”分出：两个罗盘（可选）、钢铁守护者、乌姆武提 → 一阶猎证 → 火种胚。另有纸、棕蘑菇、双骨、砧板、燧石刀和骨粉六项 |
| 丰饶会 | 18 | 说明 → 厨具 → 切稻穗、番茄酱 → 粗布、四道菜 → 火种胚 → 火种 → 喂给灯塔。另有厨锅、稻穗、生米、米饭、碗和四胚六项 |
| 营造会 | 15 | 说明 → 许可证（另有补领）→ 动力锯 → 烧窑 → 营造构件 → 火种胚 → 火种 → 喂给灯塔。另有动力锯备料、工作盆、冲压机、玻璃、沙砾和四胚六项 |

合计：序章 26 个（含初航和窗台各 4 个选做），拓荒页 71 个（含可选驿站 8 个、熔炉练习 4 个、送种过渠 4 个、牧羊立标 4 个、驿站箭闩 4 个、洗旗 4 个），六个行会页的一阶部分 104 个，共 201 个。加上五页指南 115 个、图鉴 39 个、里程碑 39 个、值夜簿 17 个，合计 411 个。

### 指南页「拓荒时期」（20 个，全部可选）

“指南”分组下的一页，讲第一章用到的模组怎么上手，不拦主线、不发奖励，不改难度（LONGTERM 1.2 的“每章补模组指南页”，先做第一章）。

| 行 | 内容 |
| --- | --- |
| 匠魂 | 砖泥 → 焦黑砖 → 《入门熔炼术》、第一次熔炼（熔化炉、加热器、浇注口、铸件台）；模具 → 《材料与你》、部件制造台和第一个部件 → 工匠站和第一把工具 → 冶炼炉。后几步用匠魂自带的进度判定 |
| 机械动力 | 看演示（按住 W）、工程师护目镜、扳手 |
| GregTech | 蒸汽机器的排气口不能挡 |
| 生活小技巧 | 搬箱子、抽屉、料理的增益 |

匠魂这一行写到的配方都登记在源表的 `facts` 里，启动测试会核对；部件制造台、工匠站、冶炼炉控制器的做法没有写进文字，只让玩家去 EMI 和指南书里查。

### 另外三页指南（86 个，全部可选）

和“拓荒时期”一样不拦主线、不发奖励，下表的任务数含每组开头那个说明任务。只用第一章就有的模组（mods.csv 里 0.1 版加的）；2.0 加的葡萄酒、烘焙、蜜蜂、季节、神秘农业、殖民地、货币这几个模组按设计是第二章以后的内容，这三页里没有写，只在下面的“远方的手艺”里打个招呼。会用到第二章才有的东西（黄铜、机械动力的动力合成器和粉碎轮、符文祭坛、钢）的也没写。

| 页 | 任务数 | 内容 |
| --- | --- | --- |
| 指南：机器进阶 | 35 | 机械动力 18 个：手摇曲柄、安山机壳、大齿轮、十字齿轮箱、转速表和应力表、动力钻头、风车；传送带、漏斗、置物台、隧道、溜槽；铜机壳、管道和泵、储罐、注液器、分液池。匠魂 8 个：工作站、沙子铸模、金质铸模、锭铸模、铸造盆、玫瑰金、强化、修工具。GregTech 9 个：工具、研钵、矿脉、锡石、黄铜矿、粉碎矿石、蒸汽研磨机、蒸汽熔炉、锅炉别烧干 |
| 指南：魔法入门 | 19 | 植物魔法 10 个：辞典、神秘花和花瓣、花药台、产能花、功能花、魔力珍珠、魔力石板、魔力钢工具自修、小土豆。新生魔艺 9 个：破旧的笔记本、初学者法术书、施法、至高木、星宝石兽、火山和农艺魔源通道、法师之花 |
| 指南：生活与冒险 | 32 | 农夫乐事和自然主义者 9 个：有机堆肥、沃土、种稻、番茄爬绳、炉灶、大份料理、滋养、捕虫网。收纳 9 个：空白升级、拾取和喂食升级、背包换材质、压缩抽屉、抽屉管理器、精致木桶、地图和路径点。装修 7 个：Chipped 工作台、椅子、睡袋和吊床、麻布袋、玻璃罐、肥皂。冒险 7 个：墓碑、食人花、钻石怪、神器、宝箱怪、简单剑 |

文字里写到的配方（机械动力 20 条、GregTech 2 条、植物魔法 4 条、农夫乐事 3 条）都登记在 `facts` 里，启动测试会核对；其余只说用法，做法让玩家查 EMI 和各模组的指南书。用进度判定的任务，进度编号由新加的规则 Q-08 对着注册表快照核对。

### 指南：远方的手艺（9 个，全部可选）

所有者 2026-12-15 定生活模组第一章只做铺垫（D-65）。这一页排在“生活与冒险”后面，只让玩家认识第二章以后才用到的生活模组：不进第一章产线、不当前置、不发奖励，点灯和第一章任务都不看它。

| 任务 | 完成条件 | 讲什么 |
| --- | --- | --- |
| 远方的手艺 | 打勾 | 开头的说明：哪几样模组、第几章才用 |
| 四季 | 持有季节日历 | Serene Seasons 一开始就在跑，冬天作物会停长；日历是八张纸围一个钟 |
| 野葡萄 | 打勾 | 野外葡萄灌木，丰饶会第二章拿红葡萄酿酒 |
| 野生作物 | 进度：找到面包坊的野生作物 | 燕麦、草莓；第二章丰饶会、营造会用法棍 |
| 蜂笼 | 持有蜂笼 | 木板夹一瓶蜂蜜，一次四个 |
| 抓一只蜜蜂 | 进度：用蜂笼抓一只蜜蜂 | 第三章丰饶会、营造会要蜂蜜零食 |
| 下级精华 | 持有下级精华 | 下级矿挖出来的；神秘农业第五章才用 |
| 殖民地 | 打勾 | 营造会第二章住满五人、第四章十人，不用提前开 |
| 钱币 | 打勾 | 营造会第二章用铁币、第四章用金币；和行会声望币不是一回事 |

季节日历和蜂笼的做法登记在 `facts` 里，启动测试会核对。葡萄、殖民地、钱币只用打勾：葡萄分红白两种长在不同地方，殖民地和铸币机都是第二章营造会的正式内容，这一页不想让玩家提前去做。切片机（Slice and Dice）第四章才出现，又要机械动力的东西，这一页没有写。

### 图鉴：主世界（39 个，全部可选）

分组“指南”里的第六页，记主世界的模组结构，走进去由进度自动完成（进度编号由 Q-08 核对）。和指南页一样不拦主线、不发奖励；找不到的结构可以用远征会页的探险家罗盘搜。

| 来源模组 | 任务数 | 结构 |
| --- | --- | --- |
| YUNG's Better Dungeons | 4 | 小地牢、僵尸地牢、骷髅地牢、蜘蛛地牢 |
| YUNG's Better Desert Temples | 2 | 沙漠神殿、清空神殿 |
| Dungeons and Taverns | 6 | 酒馆、沼泽村庄、女巫别墅、矿工哨所、灾厄村民藏身处、灾厄村民庄园 |
| When Dungeons Arise | 23 | 许愿井、渔屋、草原小屋、商人营地、林中酒馆、灯塔、蘑菇屋、蘑菇村、灾厄风车、灾厄营地、强盗村、强盗塔、灾厄要塞、废弃神殿、虫蚀神殿、矿道系统、修道院、浴场、斗兽场、亡灵海盗船、灾厄战船、小飞艇、鸟舍 |
| 匠魂 | 3 | 大地史莱姆岛、天空史莱姆岛、黏土岛 |

只收主世界的结构：下界要点完第一章的灯才进得去，别的维度的结构也没有写。外加开头的说明任务，共 39 个。

### 渡口值夜簿（17 个，全部可选）

“指南”里的第七页。岸边的留言从第一夜写到点灯后的回程，主线也能读到船上的回应。上排 7 个任务讲灯笼、出发补给、分箱留料、排堵、巡夜和回家。下排六间工坊各有一张交班条，提醒处理灰烬、杂酚油、魔钢粒、猎证、碗和许可证。这 13 项只看持有或打勾，挂灯、分箱、巡夜都是建议。

备齐行囊后可做「岔路的炊烟」和「替渡口捎个信」，依次认放置营火和村民交易。回程后可做「灯下的第一畦」和「再留一盏灯」，依次认播种和动物繁育。四项都用游戏或农夫乐事已有的进度，不要求在特定坐标操作。整页不交物品、没有奖励，主线也不依赖这一页。

远征会出发前先做结构罗盘，记下据点位置。优先找近的目标，路远可带船走水路或换一家先点灯。选择远征会交差时仍然要两份不同的首领印记来做猎证。

### 里程碑：一阶产线（39 个，全部可选）

分组“行会事务”里挑战页后面的一页。每家六个：8 个和 24 个火种（无奖励）、一组火种胚、一组火种、四组、十六组（1024 个），都是“手里有就算”，不收走；最后两个打勾任务是“六家各一组”和“一阶满仓”。每家的火种胚任务里写了一条把这家产线做大时要注意的事（工作盆要取走副产物、焦炉的杂酚油、魔力消耗、刷怪设施、农场、建材批量）。

奖励是行会声望币（D-64）：火种胚一组 2 枚、火种一组 2 枚、四组 4 枚、十六组 16 枚，每家 24 枚；“六家各一组”4 枚，“一阶满仓”16 枚。整页做满 164 枚，只挑三家的话最多 72 枚。数量没有试玩过。

### 任务书的实现

- 任务的全部内容（标题、文字、条件、奖励、位置、前置）写在 `design/sheets/quests.json`，由 `python tools/run.py gen` 生成 `pack/config/ftbquests/quests/` 下的文件。
- 整本书是 flexible 模式：前置只决定显示和连线，不拦任务。要真的拦住的任务单独生成 linear：序章和第一章收尾、第一章交差（要求点火）、点灯（要求交差）、带数量前置的任务、勾选即领奖的任务、商店。
- “任意原木”“任意床”“任意生活火种”这类按标签算的条件，靠 Item Filters 模组的标签过滤器实现。
- “点灯”的阶段标记奖励自动发放；灯塔碎片要玩家自己点领取。
- 第一次进入世界时，脚本发一本任务书并提示从“醒来”开始。
- 任务文字里写到的模组做法（例如“石磨磨砂砾出燧石”）都登记在源表的 `facts` 里，启动测试拿游戏里的真实配方逐条核对。

## 8. 用到的模组

以 `design/sheets/mods.csv` 里 `since` 为 0.1 的行为准，2.0 加的丰饶会、营造会模组见 D-58。分十组：框架、性能、界面与存储、工匠会、枢机会、秘法会、远征会、丰饶会、营造会、世界生成。
