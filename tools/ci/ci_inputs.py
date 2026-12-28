#!/usr/bin/env python3
"""启动测试的输入：把源表里要核对的东西写成 JSON，交给拷进游戏的导出脚本和自测脚本。

用法: python tools/ci/ci_inputs.py <输出目录>
写出：
  tags_wanted.json      要导出成员的物品标签（自定义标签 + 任务书用到的标签）
  recipes_wanted.json   要导出“谁能做出它”的物品（任务书文字依赖的，加上 recipe_dump.json 里点名的），
                        以及要整份导出配方的模组命名空间
  quests_expected.json  任务书应该有多少章、多少任务、多少条件和奖励，以及用到标签的条件
  crafts_expected.json  每条工作台配方的九格摆法、应得的产物和留下的物品，外加一个少一样原料的反例
  recipes_expected.json 每条配方在游戏里的编号和类型；被替换掉的旧配方的编号
  bosses_expected.json  首领、它的印记、它住的结构和维度
  loot_wanted.json      任务书写到“谁掉什么”的那些生物和方块，导出脚本据此导出它们的掉落表
"""
import json
import os
from itertools import combinations
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import everlit_gen  # noqa: E402
import everlit_quests  # noqa: E402
import status_counts  # noqa: E402


def _grid(recipe):
    """把一条工作台配方摆成九格。标签保留 # 开头，由自测脚本换成标签里的第一个物品。"""
    cells = [""] * 9
    if recipe["type"] == "shaped":
        for row, line in enumerate(recipe["pattern"]):
            for col, char in enumerate(line):
                if char != " ":
                    cells[row * 3 + col] = recipe["key"][char]
    else:
        for i, ref in enumerate(everlit_gen.expand(recipe["ingredients"])):
            cells[i] = ref
    return cells


# 专家二阶起，独立列出获准的差额。游戏只读 recipes.json，测试不能直接拿修改后的配方当答案。
# 键为未加机器前缀的普通编号，值为工位、耗材（或炉时）、普通和专家的每批总量。
HIGHER_COSTS = {
    "press_artisan_t2": ("create:compacting", "#forge:plates/brass", 1, 2),
    "kindling_blank_nexus_t2": ("assembler", "gtceu:steel_plate", 2, 3),
    "rune_socket_t2": ("shapeless", "botania:livingrock", 2, 3),
    "kindling_blank_expedition_t2": ("shapeless", "minecraft:bone", 2, 3),
    "kindling_blank_harvest_t2": ("farmersdelight:cooking", "cookingtime", 400, 500),
    "kindling_blank_harvest_t2_straw": ("farmersdelight:cooking", "cookingtime", 400, 500),
    "kindling_blank_builder_t2": ("shapeless", "everlit:builder_panel_t2", 4, 6),
    "kindling_blank_builder_t2_bread": ("shapeless", "everlit:builder_panel_t2", 4, 6),
    "kindling_artisan_t3": ("pneumaticcraft:pressure_chamber", "#forge:ingots/invar", 2, 3),
    "kindling_nexus_t3": ("assembler", "enderio:conductive_alloy_ingot", 2, 3),
    "kindling_blank_arcane_t3": ("shapeless", "occultism:otherstone", 2, 3),
    "press_expedition_t3": ("create:compacting", "aether:swet_ball", 2, 3),
    "kindling_harvest_t3": ("farmersdelight:cooking", "cookingtime", 400, 500),
    "kindling_builder_t3": ("shapeless", "everlit:builder_panel_t3", 4, 6),
    "kindling_artisan_t4": ("industrialforegoing:dissolution_chamber", "industrialforegoing:plastic", 2, 3),
    "nexus_part_contact_t4": ("assembler", "gtceu:fine_electrum_wire", 4, 6),
    "press_arcane_t4": ("create:compacting", "minecraft:quartz_block", 1, 2),
    "press_expedition_t4": ("create:compacting", "minecraft:bone_block", 1, 2),
    "kindling_harvest_t4": ("create:mixing", "productivebees:honeycomb_milky", 1, 2),
    "kiln_batch_t4": ("shapeless", "everlit:builder_panel_t4", 4, 6),
    "kindling_artisan_t5": ("pneumaticcraft:pressure_chamber", "pneumaticcraft:printed_circuit_board", 2, 3),
    "nexus_part_film_t5": ("assembler", "gtceu:polyethylene_plate", 2, 3),
    "press_arcane_t5": ("create:compacting", "minecraft:quartz_block", 1, 2),
    "kindling_expedition_t5": ("shapeless", "minecraft:popped_chorus_fruit", 2, 3),
    "kindling_harvest_t5": ("create:mixing", "mysticalagriculture:supremium_essence", 2, 3),
    "kindling_builder_t5": ("shapeless", "everlit:builder_panel_t5", 4, 6),
    "press_artisan_t6": ("create:compacting", "ad_astra:desh_plate", 2, 3),
    "nexus_part_cap_t6": ("assembler", "gtceu:hssg_plate", 2, 3),
    "press_arcane_t6": ("create:compacting", "minecraft:quartz_block", 1, 2),
    "press_expedition_t6": ("create:compacting", "minecraft:bone_block", 1, 2),
    "kindling_harvest_t6": ("create:mixing", "ad_astra:cheese", 2, 3),
    "kindling_builder_t6": ("shapeless", "everlit:builder_panel_t6", 4, 6),
    "press_artisan_t7": ("create:compacting", "everlit:kindling_artisan_t6", 2, 3),
    "press_nexus_t7": ("create:compacting", "everlit:kindling_nexus_t6", 2, 3),
    "press_arcane_t7": ("create:compacting", "everlit:kindling_arcane_t6", 2, 3),
    "press_expedition_t7": ("create:compacting", "everlit:kindling_expedition_t6", 2, 3),
    "hearth_batch_t7": ("create:mixing", "everlit:kindling_harvest_t6", 2, 3),
    "press_builder_t7": ("create:compacting", "everlit:kindling_builder_t6", 2, 3),
}


def higher_cases():
    """客户端和专服共用的核对清单。普通与专家分别核对 ID，不能只对数量。"""
    cases = []
    for key, (station, item, normal, expert) in HIGHER_COSTS.items():
        prefix = "assembler/" if station == "assembler" else ""
        crafts = 0
        if station == "shapeless":
            # 4 次正例、普通用量、少一件（若不同）、漏证件。
            permit = "expedition" in key or "builder" in key or key.startswith("kiln_batch_")
            crafts = 5 + (expert > normal + 1) + permit
        cases.append({"ordinary": prefix + key, "expert": prefix + "expert_" + key,
                      "station": station, "item": item, "normal": normal, "target": expert, "crafts": crafts})
    return cases


def expert_sizes():
    cases = higher_cases()
    return (9 + sum(not c["crafts"] for c in cases), 19 + sum(c["crafts"] for c in cases))


def expert_crafts(expert, ordinary):
    """每条无序方各做四批，逐批核对退还。旧用量、差一份和缺证件不能过。"""
    tests = []
    by_id = {r["id"]: r for r in ordinary}
    for r in expert:
        if r["type"] != "shapeless":
            continue
        base = by_id[r["id"].removeprefix("expert_")]
        normal, full = _grid(base), _grid(r)
        extra = next(x for x in full if x and full.count(x) > normal.count(x))
        def add(label, grid, negative=False):
            tests.append({"name": r["id"] + label, "grid": grid, "out": r["output"],
                          "count": 0 if negative else r.get("count", 1), "negative": negative, "stage": "",
                          "remains": [] if negative else r.get("test_remains", r.get("keep", []))})
        add("", full)
        add("（第二批）", full[::-1])
        add("（第三批）", full[3:] + full[:3])
        add("（第四批）", full[6:] + full[:6])
        add("（普通用量）", normal, True)
        if full.count(extra) > normal.count(extra) + 1:
            short = full.copy()
            short[short.index(extra)] = ""
            add("（少一份）", short, True)
        for kept in r.get("keep", []):
            add("（不放证件）", ["" if x == kept else x for x in full], True)
    return tests


def write_recipe_tests(out_dir: Path):
    """按 recipes.json 生成自测要用的清单：每条工作台配方实际合成一次；每条配方都要在游戏里；被替换的旧配方都不在了。"""
    all_recipes = everlit_gen.tiered_recipes(ROOT / "design" / "sheets")
    recipes = everlit_gen.world_recipes(all_recipes, "ordinary")
    expert = [r for r in everlit_gen.world_recipes(all_recipes, "expert") if r.get("world") == "expert"]
    ids = [everlit_gen.recipe_id(r) for r in expert]
    absent = ids + ["everlit:expert_marker"]
    exclusive = {"runs": machine_runs(expert, include_materials=False), "crafts": expert_crafts(expert, recipes),
                 "present": ids, "higher": higher_cases(),
                 "absent": [everlit_gen.recipe_id(r) for r in recipes if r.get("world") == "ordinary"] +
                           ["everlit:expert_marker"]}
    if (len(exclusive["runs"]), len(exclusive["crafts"])) != expert_sizes():
        raise ValueError("专家实跑清单与核对表不一致")
    (out_dir / "expert_expected.json").write_text(json.dumps(exclusive), encoding="utf-8")
    crafts, present = [], []
    for r in recipes:
        if r["type"] in ("shaped", "shapeless"):
            grid = _grid(r)
            remains = r.get("test_remains", r.get("keep", []))
            crafts.append({"name": r["id"], "grid": grid, "out": r["output"], "count": int(r.get("count", 1)), "remains": remains, "negative": False, "stage": r.get("stage", "")})
            if r["id"] in ("rune_socket_t2", "kindling_blank_expedition_t2", "kindling_blank_builder_t2",
                            "kindling_blank_builder_t2_bread",
                            "kiln_batch_t4", "kiln_batch_t7"):
                # 第二批换摆位，再检查一次无序合成的产物、余料和证件。
                crafts.append({**crafts[-1], "name": r["id"] + "（第二批）", "grid": grid[::-1]})
            # 反例：拿掉最后一样原料，就不该再做出这个东西
            last = max(i for i, cell in enumerate(grid) if cell)
            short = list(grid)
            short[last] = ""
            crafts.append({"name": r["id"] + "（少一样原料）", "grid": short, "out": r["output"], "count": 0, "remains": [], "negative": True})
            if r["id"] in ("kiln_batch_t4", "kiln_batch_t7"):
                bare = ["" if cell == "everlit:builder_mortar_t4" else cell for cell in grid]
                crafts.append({"name": r["id"] + "（不放灰浆）", "grid": bare, "out": r["output"],
                               "count": 0, "remains": [], "negative": True})
            # 反例：不消耗的那样东西（碎片、许可证）也必须在场
            for kept in r.get("keep", []):
                without = ["" if cell == kept else cell for cell in grid]
                crafts.append({"name": f"{r['id']}（不放 {kept}）", "grid": without, "out": r["output"], "count": 0, "remains": [], "negative": True})
            # 锚点件的反例：不放工艺核心和符文火种（也就是别的模组原来的摆法），不该再做得出来
            if r.get("replaces"):
                bare = ["" if cell.startswith(("everlit:tech_core_", "everlit:kindling_")) else cell for cell in grid]
                if bare != grid:
                    crafts.append({"name": r["id"] + "（不放工艺核心）", "grid": bare, "out": r["output"], "count": 0, "remains": [], "negative": True})
            present.append({"id": f"everlit:{r['id']}", "type": ""})
        elif r["type"] == "custom":
            present.append({"id": f"everlit:{r['id']}", "type": r["json"]["type"]})
        elif r["type"] == "gtceu":
            present.append({"id": f"everlit:{r['machine']}/{r['id']}", "type": f"gtceu:{r['machine']}"})
        absent += r.get("replaces", [])
    # 模组提供的入门配方也走实际工作台匹配，防止只查到同名产物或被另一配方抢先匹配。
    for fact in everlit_quests.load(ROOT).get("facts", []):
        if "craft_inputs" in fact:
            grid = fact["craft_inputs"] + [""] * (9 - len(fact["craft_inputs"]))
            crafts.append({"name": fact["claim"], "grid": grid, "out": fact["output"],
                           "count": fact["output_count"], "remains": [], "negative": False})
    rail = everlit_gen.read_json(ROOT / "design/sheets/rail_recipes.json", {})
    absent.extend(rail.get("disabled", []))
    for ore in rail.get("closed", []):
        absent.extend(f"createoreexcavation:{kind}/{ore}" for kind in ("ore_vein_type", "drilling"))
    bosses = []
    for row in everlit_gen.read_csv(ROOT / "design" / "sheets" / "loot.csv"):
        bosses.append({"entity": row["entity"], "item": row["item"], "count": int(row["count"]),
                       "structure": row.get("structure", ""), "dimension": row.get("dimension", "")})
    # 来自事实表的入门配方和缺料反例也要给出空字符串。缺字段经 JS 转字会变成非空的 "null"。
    for craft in crafts:
        craft.setdefault("stage", "")
    (out_dir / "crafts_expected.json").write_text(json.dumps({"crafts": crafts}, ensure_ascii=False), encoding="utf-8")
    (out_dir / "recipes_expected.json").write_text(json.dumps({"present": present, "absent": absent}, ensure_ascii=False), encoding="utf-8")
    (out_dir / "machines_expected.json").write_text(json.dumps({"runs": machine_runs(recipes)}, ensure_ascii=False), encoding="utf-8")
    (out_dir / "bosses_expected.json").write_text(json.dumps({"bosses": bosses}, ensure_ascii=False), encoding="utf-8")
    print(f"ci_inputs: 合成测试 {len(crafts)} 项，配方 {len(present)} 条，被替换的旧配方 {len(absent)} 条，首领 {len(bosses)} 个")


# ---------- 机器配方实跑 ----------

GT_TIERS = [("lv", 32), ("mv", 128), ("hv", 512), ("ev", 2048), ("iv", 8192), ("luv", 32768), ("zpm", 131072), ("uv", 524288)]


def _ing(obj, count=1):
    """配方 JSON 里的一个原料 -> [物品或 #标签, 数量]。"""
    count = int(obj.get("count", count))
    if obj.get("tag"):
        return ["#" + obj["tag"], count]
    return [obj["item"], count]


def _counted(spec):
    """'2x gtceu:steel_plate' -> ['gtceu:steel_plate', 2]。"""
    if "x " in spec and spec.split("x ", 1)[0].isdigit():
        return [spec.split("x ", 1)[1], int(spec.split("x ", 1)[0])]
    return [spec, 1]


def machine_runs(recipes, *, include_materials=True):
    """每条机器配方整理成自测能直接用的样子：放进机器的东西、要等出来的东西、机器要的条件。"""
    runs = []
    for r in recipes:
        rid = r["id"]
        cost = HIGHER_COSTS.get(rid[7:]) if rid.startswith("expert_") else None
        if r["type"] == "gtceu":
            eut = int(r["eut"])
            if r["machine"] == "alloy_smelter" and eut <= 8:
                block, steam = "gtceu:lp_steam_alloy_smelter", True
            else:
                tier = next(t for t, v in GT_TIERS if eut <= v)
                block, steam = f"gtceu:{tier}_{r['machine']}", False
            fluids = []
            for spec in r.get("fluid_inputs", []):
                fid, amount = spec.rsplit(" ", 1)
                fluids.append([fid, int(amount)])
            outputs = [_counted(x) for x in r["outputs"]]
            for spec in r.get("fluid_outputs", []):
                fid, amount = spec.rsplit(" ", 1)
                outputs.append(["fluid/" + fid, int(amount)])
            run = {"id": rid, "kind": "gtceu", "block": block, "steam": steam, "eut": eut,
                   "inputs": [_counted(x) for x in r["inputs"]], "fluids": fluids,
                   "outputs": outputs, "ticks": int(r["duration"])}
            if cost or r.get("not_consumable") or r.get("fluid_outputs") or rid.startswith("nexus_part_") or rid in (
                    "expert_kindling_nexus_t1", "kindling_nexus_t4", "kindling_nexus_t5", "kindling_nexus_t6"):
                run["verify_recipe"] = f"everlit:{r['machine']}/{rid}"
                run["reusable"] = r.get("not_consumable", [])
            if cost:
                run.update(changed=cost[1], normal=cost[2], target=cost[3])
            runs.append(run)
            continue
        if r["type"] != "custom":
            continue
        j = r["json"]
        kind = j["type"]
        run = {"id": rid, "kind": kind, "inputs": [], "fluids": [], "outputs": []}
        if cost:
            run.update(changed=cost[1], normal=cost[2], target=cost[3])
        if rid == "expert_kindling_harvest_t4":
            run["bowls"] = 4
        early = rid.endswith(("_t1", "_t2"))
        if kind == "minecraft:smoking" or (early and kind in ("minecraft:smelting", "minecraft:campfire_cooking")):
            run["inputs"] = [_ing(j["ingredient"])]
            run["outputs"] = [[j["result"], 1]]
            run["ticks"] = int(j["cookingtime"])
        elif kind == "minecraft:stonecutting":
            run["inputs"] = [_ing(j["ingredient"])]
            run["outputs"] = [[j["result"], int(j["count"])]]
        elif kind == "farmersdelight:cutting":
            run["inputs"] = [_ing(x) for x in j["ingredients"]]
            run["outputs"] = [_ing(x) for x in j["result"]]
        elif (cost or early or rid in ("kindling_blank_harvest_t2_straw", "kindling_harvest_t3")) and kind == "farmersdelight:cooking":
            if cost:
                run["ticks"] = int(j["cookingtime"])
                run["bowls"] = 3 if "_t2" in rid else 2
            run["inputs"] = [_ing(x) for x in j["ingredients"]]
            run["outputs"] = [_ing(j["result"])]
        elif kind in ("create:mixing", "create:compacting", "create:pressing", "create:cutting", "create:splashing"):
            run["inputs"] = [_ing(x) for x in j["ingredients"]]
            run["outputs"] = [_ing(x) for x in j["results"]]
            run["heat"] = j.get("heatRequirement", "")
        elif kind == "create:mechanical_crafting":
            # 三乘三和五乘五动力合成器，从上到下、从左到右
            grid = []
            for row in j["pattern"]:
                for ch in row.ljust(len(j["pattern"])):
                    grid.append(_ing(j["key"][ch])[0] if ch != " " else "")
            run["grid"] = grid
            run["outputs"] = [_ing(j["result"])]
        elif kind == "botania:mana_infusion":
            run["inputs"] = [_ing(j["input"])]
            run["outputs"] = [_ing(j["output"])]
            run["mana"] = int(j.get("mana", 0))
        elif kind == "botania:runic_altar":
            run["inputs"] = [_ing(x) for x in j["ingredients"]]
            run["outputs"] = [_ing(j["output"])]
            # 符文祭坛在生存下逐枚退回作为材料的符文，不能当成净消耗。
            if rid in ("kindling_blank_arcane_t2", "kindling_blank_arcane_t2_rune"):
                run["outputs"].append(["botania:rune_fire", 2 if rid.endswith("_rune") else 1])
            run["mana"] = int(j.get("mana", 0))
        elif kind == "bloodmagic:altar":
            run["inputs"] = [_ing(j["input"])]
            run["outputs"] = [_ing(j["output"])]
            run["level"] = int(j.get("upgradeLevel", 0))
            run["lp"] = int(j.get("altarSyphon", 0))
        elif kind == "pneumaticcraft:pressure_chamber":
            run["inputs"] = [_ing(x) for x in j["inputs"]]
            run["outputs"] = [_ing(x) for x in j["results"]]
            run["pressure"] = float(j["pressure"])
        elif kind == "industrialforegoing:dissolution_chamber":
            run["inputs"] = [_ing(x) for x in j["input"]]
            fluid = j["inputFluid"]
            name = fluid.split('FluidName:"', 1)[1].split('"', 1)[0]
            amount = int(fluid.split("Amount:", 1)[1].split(",", 1)[0])
            run["fluids"] = [[name, amount]]
            run["outputs"] = [_ing(j["output"])]
        else:
            continue
        runs.append(run)
    if not include_materials:
        return runs
    runs.extend(json.loads((ROOT / "tools/ci/material_runs.json").read_text(encoding="utf-8")))
    # 标签有多种石英，必须验证任务书指定的普通石英块能在真实熔炉里烧成平滑石英块。
    runs.append({"id": "minecraft:smooth_quartz", "kind": "minecraft:smelting", "ticks": 200,
                 "inputs": [["minecraft:quartz_block", 1]], "fluids": [], "outputs": [["minecraft:smooth_quartz", 1]]})
    return runs


# 抽几个要被前置拦住的任务（打勾补发、殖民地许可证补发、商店、挑战总奖励），测前置真的拦得住
EARLY_CHECK = ("ch6_start", "final_start", "final_tribute_artisan", "ch5_dock_0", "ch5_dock_8", "ch5_done", "ch6_dock_0", "ch6_dock_8", "ch6_done", "ch0_done", "ch1_done", "ch1_tribute_artisan", "ch1_tribute_harvest", "ch1_tribute_builder", "ch1_shard_reissue", "builder2_permit_reissue", "shop_elytra", "shop_export_nexus_t3", "shop_export_builder_t7", "challenge_all_bosses")
# 再抽两个故意不拦的（委托板、单项挑战），测它们前置没完成也能做
FREE_CHECK = ("board_artisan_t1", "challenge_remnant")


TICK_SAMPLES = 200
TICK_WARMUP = 100
TICK_AFTER = 20


def main(out_dir: Path) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "tick_cost_config.json").write_text(json.dumps(
        {"samples": TICK_SAMPLES, "warmup": TICK_WARMUP, "after": TICK_AFTER}), encoding="utf-8")
    tags = [r["tag"] for r in everlit_gen.read_csv(ROOT / "design" / "sheets" / "tags.csv") if r["kind"] == "item"]
    sheet = everlit_quests.load(ROOT)
    items = []
    expected = {"chapters": 0, "quests": 0, "tasks": 0, "rewards": 0, "tag_tasks": [], "ids": {}}
    if sheet:
        tags = sorted(set(tags) | set(everlit_quests.tags_used(sheet)) | {d["via_tag"] for d in sheet.get("drops", []) if d.get("via_tag")})
        items = everlit_quests.trace_items(sheet)
        print("ci_inputs: " + status_counts.summary(status_counts.counts(ROOT, sheet)))
        counts = everlit_quests.counts(sheet)
        expected["chapters"] = counts["chapters"]
        expected["quests"] = counts["quests"]
        expected["other_advancements"] = sorted({
            task["advancement"] for page, q in everlit_quests.all_quests(sheet)
            if page["group"] != "bench" for task in q["tasks"] if "advancement" in task
        })
        for _, quest in everlit_quests.all_quests(sheet):
            if "pasture" in quest:
                expected.setdefault("pasture", []).append({
                    **quest["pasture"], "adv": quest["tasks"][0]["advancement"],
                })
            if "tasting" in quest:
                expected.setdefault("tasting", []).append({
                    "adv": quest["tasks"][0]["advancement"], "food": quest["icon"],
                })
            if "bench" in quest:
                product = quest["bench"]
                for rid, amount in product["recipes"].items():
                    expected.setdefault("bench", []).append({
                        "id": rid, "adv": quest["tasks"][0]["advancement"],
                        "out": product["output"], "count": amount,
                    })
            expected["tasks"] += len(quest["tasks"])
            expected["rewards"] += len(quest.get("rewards", []))
            expected["ids"][quest["key"]] = everlit_quests.object_id("quest", quest["key"])
            # 各章的“点灯”任务：真玩家测试要照实上交一次，所以把要交的东西、要达成的进度、前置都列出来
            if quest["key"].endswith("_light"):
                spec = {
                    "submit": [[t["submit"], int(t.get("count", 1))] for t in quest["tasks"] if t.get("submit")],
                    "advancement": [t["advancement"] for t in quest["tasks"] if t.get("advancement")],
                    "deps": [everlit_quests.object_id("quest", d) for d in quest.get("deps", [])],
                }
                by_key = dict((q["key"], q) for _, q in everlit_quests.all_quests(sheet))
                tribute_deps = [d for d in quest.get("deps", []) if any(t.get("submit") for t in by_key[d]["tasks"])]
                if quest.get("min_deps") or tribute_deps:
                    # 第一章穷举 20 种交法，其他章节保留一次真实上交。
                    n = quest.get("min_deps", len(tribute_deps))
                    groups = combinations(tribute_deps, n) if quest["key"] == "ch1_light" else [tribute_deps[:n]]
                    cases = []
                    for group in groups:
                        picked = [by_key[d] for d in group]
                        cases.append({
                            **spec,
                            "deps": sorted({everlit_quests.object_id("quest", d) for t in picked for d in t["deps"]}),
                            "tributes": [[everlit_quests.object_id("quest", t["key"]), t["tasks"][0]["submit"],
                                          int(t["tasks"][0].get("count", 1))] for t in picked],
                            "route": " + ".join(d.split("_")[-1] for d in group),
                        })
                    if quest["key"] == "ch1_light" and (n != 3 or len(cases) != 20):
                        raise ValueError("第一章应有六选三共 20 种交差组合")
                else:
                    cases = [dict(spec, route="")]
                expected.setdefault("light", {})[quest["key"]] = cases
            if quest["key"] in FREE_CHECK and quest.get("deps"):
                expected.setdefault("ungated", []).append([
                    quest["key"],
                    everlit_quests.object_id("quest", quest["key"]),
                    [everlit_quests.object_id("quest", d) for d in quest["deps"]],
                ])
            # 要被前置拦住的任务（linear）：真玩家测试看前置没完成时它确实不能开始，完成后才能开始
            if quest["key"] in EARLY_CHECK and quest.get("deps"):
                expected.setdefault("gated", []).append([
                    quest["key"],
                    everlit_quests.object_id("quest", quest["key"]),
                    [everlit_quests.object_id("quest", d) for d in quest["deps"]],
                ])
            for index, task in enumerate(quest["tasks"]):
                ref = task.get("have", "")
                if ref.startswith("#"):
                    expected["tag_tasks"].append({
                        "quest": quest["key"],
                        "task_id": everlit_quests.object_id("task", f"{quest['key']}#{index}"),
                        "tag": ref[1:],
                    })
    (out_dir / "tags_wanted.json").write_text(json.dumps({"tags": tags}), encoding="utf-8")
    drops = (sheet or {}).get("drops", [])
    drop_entities = {d["entity"] for d in drops if d.get("entity")}
    # 另外：recipe_dump.json 的 loot_namespaces 里点名的模组，把它们全部生物的掉落表也导出来，写掉落之前先看
    dump_cfg = ROOT / "design" / "sheets" / "recipe_dump.json"
    snapshot = ROOT / "registry-snapshot" / "entity_types.json"
    if dump_cfg.exists() and snapshot.exists():
        wanted_ns = set(json.loads(dump_cfg.read_text(encoding="utf-8")).get("loot_namespaces", []))
        drop_entities |= {e for e in json.loads(snapshot.read_text(encoding="utf-8")).get("ids", []) if e.split(":")[0] in wanted_ns}
    drop_entities = sorted(drop_entities)
    drop_blocks = sorted({d["block"] for d in drops if d.get("block")})
    (out_dir / "loot_wanted.json").write_text(json.dumps({"entities": drop_entities, "blocks": drop_blocks}), encoding="utf-8")
    write_recipe_tests(out_dir)
    namespaces = []
    dump_file = ROOT / "design" / "sheets" / "recipe_dump.json"
    if dump_file.exists():
        dump = json.loads(dump_file.read_text(encoding="utf-8"))
        namespaces = dump.get("namespaces", [])
        items = sorted(set(items) | set(dump.get("items", [])))
    # 归位表里的锚点件也要追：核对除了本包改过的配方，再没有别的办法能做出它
    homing = ROOT / "design" / "sheets" / "homing.csv"
    if homing.exists():
        items = sorted(set(items) | {row["item"] for row in everlit_gen.read_csv(homing) if row["category"] == "锚点件"})
    wanted = {"items": items, "namespaces": namespaces,
              "fact_outputs": sorted({fact["output"] for fact in (sheet or {}).get("facts", [])})}
    (out_dir / "recipes_wanted.json").write_text(json.dumps(wanted), encoding="utf-8")
    (out_dir / "quests_expected.json").write_text(json.dumps(expected, ensure_ascii=False), encoding="utf-8")
    print(f"ci_inputs: 标签 {len(tags)} 个，要追配方的物品 {len(items)} 个，任务 {expected['quests']} 个")
    return 0


def configure_client_fixture(out_dir: Path):
    """Only the disposable client.yml instance. Never edit an existing player profile."""
    run = ROOT / "run"
    if os.environ.get("GITHUB_ACTIONS") != "true" or out_dir.resolve() != run / "kubejs/exported/everlit":
        return
    screens = run / "kubejs/startup_scripts/zz_everlit_ci_screens.js"
    options = run / "options.txt"
    if not screens.is_file() or not options.is_file() or options.is_symlink():
        return
    if options.read_bytes() != b"lang:zh_cn\n":
        return
    # tools/ci/client_profile.txt 写着 player 时，这一轮按玩家拿到手的样子跑：
    # 不缩视距，不替整合包补任何设置，用来量默认设置下要多少内存（issue #194）。
    # 没有这个文件，或者写的是别的，就照下面的办法只测功能。
    profile = ROOT / "tools/ci/client_profile.txt"
    if profile.is_file() and profile.read_text(encoding="ascii", errors="replace").strip() == "player":
        print("ci_inputs: 按玩家默认设置跑，不改视距，不补 ModernFix 设置")
        return
    # The 4608 MiB integrated test also loads all railway models, recipes and quests.
    # Keep the tested area local. Leave the heap, watchdog, game files and assertions intact.
    options.write_bytes(b"lang:zh_cn\nrenderDistance:3\nsimulationDistance:5\nmaxFps:30\nmipmapLevels:0\n")
    print("ci_inputs: 临时单人客户端视距 3，模拟距离 5，帧率上限 30，mipmap 0")
    # Leave enough heap for the full EMI suffix arrays. ModernFix resolves models on demand.
    # Never change a supplied pack setting or an existing client configuration.
    config = run / "config"
    if config.is_symlink():
        return
    config.mkdir(exist_ok=True)
    try:
        with (config / "modernfix-mixins.properties").open("x", encoding="ascii") as fh:
            fh.write("mixin.perf.dynamic_resources=true\n")
    except FileExistsError:
        return
    print("ci_inputs: 仅临时实例使用 ModernFix 按需加载模型")


def install_tour(root, out_dir):
    """tools/ci/client_profile.txt 写着 tour 时，这一轮只逐个打开界面截图，不跑自测，也不作验收。"""
    profile, run = root / "tools/ci/client_profile.txt", root / "run"
    if not profile.is_file() or profile.read_text(encoding="ascii", errors="replace").strip() != "tour":
        return False
    if os.environ.get("GITHUB_ACTIONS") != "true" or out_dir.resolve() != run / "kubejs/exported/everlit":
        return False
    scripts = run / "kubejs"
    screens = scripts / "startup_scripts/zz_everlit_ci_screens.js"
    if not screens.is_file():
        return False  # 专服
    screens.unlink()
    (scripts / "server_scripts/zz_everlit_ci_playertest.js").unlink()
    (scripts / "client_scripts").mkdir(exist_ok=True)
    for kind, name in (("startup", "everlit_ci_tour.js"), ("client", "everlit_ci_tour_client.js"),
                       ("server", "everlit_ci_tour_server.js")):
        (scripts / (kind + "_scripts") / ("zz_" + name)).write_bytes((root / "tools/ci" / name).read_bytes())
    return True


if __name__ == "__main__":
    output = Path(sys.argv[1])
    configure_client_fixture(output)
    import world_probe
    if install_tour(ROOT, output):
        print("ci_inputs: 只逐个打开界面截图，不跑自测")
    elif world_probe.install(ROOT, output):
        print("ci_inputs: A 原地形，B/C 用独立超平坦地形。A/C 普通，B 启用隔离的配方标记")
    sys.exit(main(output))
