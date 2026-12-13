# 注册表快照

由启动测试导出，写 ID 之前先在这里查。不要手改这些文件。

| 文件 | 内容 |
| --- | --- |
| `items.json`、`blocks.json`、`fluids.json` | 物品、方块、流体的全部 ID |
| `entity_types.json` | 实体类型 ID |
| `recipe_types.json` | 配方类型 ID |
| `mob_effects.json`、`enchantments.json` | 状态效果、附魔 ID |
| `mods.json` | 已加载的模组及版本 |
| `recipe_counts.json` | 游戏内配方总数，以及按命名空间的条数 |
| `advancements.json` | 全部进度编号。任务用进度做条件之前先在这里查 |
| `structures.json` | 世界生成里的结构编号。写“去哪找”之前先在这里查 |
| `dimensions.json` | 维度编号。设维度门槛之前先在这里查 |

更新方法：从 `pack` 工作流产物 `boot-result` 的 `registry/` 目录拷过来提交。
