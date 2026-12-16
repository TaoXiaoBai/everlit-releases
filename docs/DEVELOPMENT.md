# 开发说明

给做这个整合包的人看。玩家看 [README](../README.md) 就够了。

## 当前状态

| 项目 | 状态 |
| --- | --- |
| 已发布 | `2.0.0`，在公开仓库 `everlit-releases` 的 Releases 页。说明见 [releases/2.0.0.md](releases/2.0.0.md) |
| `main` 上的开发内容 | 第一阶段指南和里程碑、第二至六章渡口工程、灯下人家和备航指引。这些都还没发版，`pack/pack.toml` 仍是 `2.0.0` |
| 主线做到哪 | 序章、第一到第六章、终章都已实现 |
| 有人完整玩过吗 | 没有可核对的完整生存试玩记录。数量、耗时、首领难度都是设计值，没有校准 |
| 现在在做 | [第一阶段验收](PHASE1.md)。版本顺序见 [ROADMAP.md](ROADMAP.md)，长期目标见 [LONGTERM.md](LONGTERM.md) |

## 内容统计

数字取自 `design/sheets/` 的源表和 `pack/`：

- 模组：清单上 104 个（`mods.csv`，含单列的前置库），打进包里 138 个文件（`pack/mods/`）。
- 自定义内容：133 个物品和方块（`items.csv`），151 条自定义配方（`recipes.json`），20 个首领的必定掉落（`loot.csv`，每次 2 个印记）。
- 配方归位：41 种锚点件只能用上一章的工艺核心做（`homing.csv`）。
- 维度门槛在 `pack/kubejs/startup_scripts/everlit_forge_hooks.js`，每个维度从第几章起能拿到东西列在 `design/sheets/reach_gates.csv`。
- 汉化补丁：`pack/kubejs/assets/` 下 20 个模组的 `lang/zh_cn.json`（D-66、D-67）。
- 矿石：新生成的区块停用热力的锡、铅、镍、银和沉浸工程的银、铀、铅散矿（D-68）。
- 开场：`pack/kubejs/server_scripts/everlit_welcome.js`（发书、`/everlit_intro`）和 `pack/kubejs/startup_scripts/everlit_opening.js`（动画）。

### 任务书

共 32 页、931 个任务。源表是 `design/sheets/quests.json`（英文在 `quests_en.json`）。

| 分组 | 页面（任务数） |
| --- | --- |
| 主线 | 序章：醒火（16）、第一章：拓荒（43）、第二章（39）、第三章（40）、第四章（41）、第五章（38）、第六章（28）、终章（15） |
| 行会 | 工匠会（48）、枢机会（53）、秘法会（52）、远征会（59）、丰饶会（34）、营造会（32） |
| 行会事务 | 委托板（41）、行会商店（26）、挑战（19）、里程碑：一阶产线（39） |
| 指南 | 拓荒时期（20）、机器进阶（35）、魔法入门（19）、生活与冒险（32）、远方的手艺（9）、图鉴：主世界（39）、渡口值夜簿（17） |
| 渡口工程 | 第二至五章各 11 个，第六章 12 个，共 56 个 |
| 灯塔生活 | 灯下人家（23）、备航与交接（18） |

### 渡口工程的交差前置

开发版按 [D-69](DECISIONS.md) 执行。第二至六章每行从上一章收尾开始，第三步是路线终点。`chN_project` 要求三个终点中的任意两个，玩家手动签收。六个 `chN_tribute_*` 均要求 `chN_ignite` 和 `chN_project`，两者不限顺序。达到本章交差家数后完成点灯任务，收尾再检查点灯和工艺核心任务。第三条路线、三路留念和灯塔生活都不参与交差判定。

#101 时为 30 页、890 个任务。#103 新增两页、41 个任务。测试批次见[接手进度](HANDOFF.md)，中途升级提醒见[待发布说明](releases/unreleased.md)。

### 灯塔生活的工作方式

每户有三个独立进度，分别记开张、首单和首次完成一轮。任务页用这 21 个进度展示记录。每名玩家的阶段标记 `everlit_harbor_next_N` 表示下一单轮到第二种。重复订单不会重复发任务奖励。两单都完成后用空副手查单可刷新增益。只需满足本章点灯任务的阶段标记，各户不互相设锁。旧档已点灯的章节也可登记。全户首次完成后有一段回信，任务书里还有一次性唱片奖励。

- 订单和设施数据在 `quests.json` 的 `harbor` 表。生成器输出柜台参数与隐藏进度文件。中英文提示在 `lang_extra.json`。改商品时同步核对任务书与提示中的数量。
- `everlit_harbor.js` 只在主手拿纸蹲下点柜台时运行。先检查同维度灯塔的实际覆盖，再查柜台水平各两格、上下各一格内的三种配套方块。跳过未加载区块。拆除后不再提供服务，修复后沿用进度。设施归属按现场可用性判断，玩家之间可共享。
- 副手有带额外标签的物品、货不对或不足时不收取。交货取副手指定数量，报酬直接给玩家。没有箱子扣料、自动代交或定时收税。角色通过订单和回信出现。
- 开新档和复制的开发版旧档各试一次。重点核对点灯后开张、首次查单不消耗、拒绝错货、首单后保存重进、拆除停业、补回续单、迁址、两人交替使用和背包满时的报酬。单人世界自动化检查只覆盖其中一部分。多人任务书的队伍记录和个人服务资格要分开看。

## 构建和检查

需要 Python 3（只用标准库，CI 用 3.12）和 [packwiz](https://packwiz.infra.link/)。

```
python3 tools/run.py gen     # 从 design/sheets 生成 KubeJS 脚本、任务书和语言文件
python3 tools/run.py check   # 校验源表和仓库结构，失败时退出码为 1
```

改内容先改 `design/sheets/` 的源表，再跑 `gen` 和 `check`，不要手改生成出来的文件。新增或替换文件后在 `pack/` 下运行 `packwiz refresh`。写物品 ID 时从 `registry-snapshot/` 查。完整流程见 [WORKFLOW.md](WORKFLOW.md)。

### 从源码导出

使用仓库的 `pack` 工作流可以取得经过检查的 `Everlit-curseforge.zip`。下列 Bash 命令只生成本地测试包，可能包含其他模组的 JAR，不能直接发布。需要 [packwiz](https://packwiz.infra.link/) 和 Python 3.11 或以上版本。在仓库根目录运行，检查通过后再导入。

```bash
mkdir -p build/export
(cd pack && packwiz curseforge export -o ../build/export/Everlit-dev.zip) > build/export/export.log 2>&1 &&
python3 tools/ci/inspect_export.py build/export/Everlit-dev.zip build/export/export.log
```

单独运行 `packwiz curseforge export` 得到的原始 ZIP 仍含画面配置。最后一步会从上述构建文件中排除这两项。

### 开发版的画面设置

从 #97 开始，CurseForge 开发包不再附带 `config/embeddium-options.json` 和 `config/entityculling.json`。新实例由模组生成设置，旧实例沿用本地文件。packwiz 安装时只补缺失的文件，已有文件受 `preserve = true` 保护。若启动器升级时另建实例，请将旧实例中这两个文件复制到新实例的 `config` 目录。已被旧包覆盖的个人设置只能从备份恢复或重新调整。

想试用 packwiz 新实例的参数，可在 Embeddium 视频设置里把天气质量设为快速、CPU 预渲染上限设为 2。退出游戏后可单独把 Entity Culling 配置中的 `sleepDelay` 改为 15。保留文件中的其他字段和版本号。

## 两个仓库

开发、交接和讨论在私有仓库 `everlit`。公开仓库 `everlit-releases` 用来跑自动测试（`dev` 分支）和发行。文档里的 issue 和合并请求编号都指私有仓库。

## 自动测试

| 工作流 | 在哪跑 | 做什么 |
| --- | --- | --- |
| `check` | 私有仓库 | 源表校验：物品、配方、标签、掉落、归位表、任务书互相对得上，用到的 ID 都在注册表快照里 |
| `pack` | 公开仓库 `dev` | 解析模组；装全部服务端模组启动并跑脚本自测；导出整合包并检查内容 |
| `client` | 公开仓库 `dev` | 无界面启动客户端进一次单人世界，用真玩家测发书、进度、维度门槛、七级点灯、开场、柜台实地交货和回访 |
| `release` | 公开仓库 | 发版，见 [WORKFLOW.md](WORKFLOW.md) |

每次测试的结果记在 [PHASE1.md](PHASE1.md) 和 [HANDOFF.md](HANDOFF.md)。自动测试看不了的：画面和任务书排版、产线耗时和数量、首领难度、从零走通 GregTech、不同种子的采矿用时（#44）、多人游戏。这些都还没有人进游戏看过。

需要仓库所有者动手的事都带 `需要所有者` 标签。

## 文档

| 文件 | 内容 |
| --- | --- |
| [DESIGN.md](DESIGN.md) | 设计总纲，当前唯一有效的设计 |
| [DECISIONS.md](DECISIONS.md) | 锁定的决策（D-编号）和变更记录 |
| [PHASE1.md](PHASE1.md) | 第一阶段验收：怎么走一遍、测试结果 |
| [ch1.md](ch1.md) | 序章与第一章规格，按 2.0 的六选三写 |
| [ch2.md](ch2.md) | 第二章规格（0.2 起，开头注明 2.0 的改动） |
| [ch3.md](ch3.md) | 第三章规格（0.3 起） |
| [ch4.md](ch4.md) | 第四章规格（0.4 起） |
| [ch5.md](ch5.md) | 第五章规格（1.1 起） |
| [ch6.md](ch6.md) | 第六章规格（2.1 起） |
| [final.md](final.md) | 终章规格（2.2 起） |
| [ROADMAP.md](ROADMAP.md) | 版本顺序、各阶段、谁做什么 |
| [LONGTERM.md](LONGTERM.md) | 长期规划：做完是什么样、现在差多少 |
| [WORKFLOW.md](WORKFLOW.md) | 分支、合并请求、issue、CI、任务书、发布的约定 |
| [HANDOFF.md](HANDOFF.md) | 施工交接进度 |
| [releases/](releases/) | 每个版本的发布说明 |

## 目录

| 目录 | 内容 |
| --- | --- |
| `pack/` | 整合包本体（packwiz）：模组元数据、KubeJS 脚本、任务书、配置 |
| `design/sheets/` | 源表：模组清单、物品、配方、标签、掉落、配方归位、维度门槛、任务书 |
| `tools/` | 生成、校验、解析模组和各项测试的脚本 |
| `registry-snapshot/` | 启动测试导出的注册表，写 ID 时从这里查 |
| `.github/workflows/` | `check`、`pack`、`client`、`release` 四个工作流 |
