#!/usr/bin/env python3
"""可达性校验（DESIGN.md H-07，issue #16）。主线连通与两章非科技路线缺失会阻止通过，支线缺项仍作提示。

用法: python tools/ci/reach.py build/boot
专家档: python tools/ci/reach.py build/boot/expert --expert
读启动测试导出的全量配方（recipes_all_obj.json、recipes_all_json.json）、全部标签（tags_all.json）、
注册表（items.json、fluids.json），以及两张源表：
  design/sheets/reach_gates.csv    天然物品从第几章起才拿得到（按维度门槛）
  design/sheets/manual_edges.csv   导出的配方里看不到、但游戏里确实有的做法（机器写死在代码里的、首领掉落等）
对第一至六章及终章各算一遍：从“这一章拿得到的天然物品”出发，反复用配方，能做出哪些东西。
然后看任务书里这一章要求持有或上交的物品，有哪些做不出来。

本包物品只认明确的配方、掉落、任务和手工来源。外部模组的“天然物品”是近似值：
  一、游戏里没有任何配方能做出来的物品和流体；
  二、只能由“它自己压成的块”之类做回来的物品（两步成环：粗铁和粗铁块、钻石和钻石块）。
这两条以外，在世界里挖得到、但恰好也有配方的东西，要写进 manual_edges.csv，否则会被误报为做不出来。
"""
import argparse
import csv
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import ci_inputs

ROOT = Path(__file__).resolve().parents[2]
CHAPTERS = range(1, 8)
GUILDS = ("artisan", "nexus", "arcane", "expedition", "harvest", "builder")
TRIBUTES = {1: 3, 2: 3, 3: 4, 4: 4, 5: 5, 6: 5, 7: 6}


# 第二章跨行会供料。分别检查每个配方的材料，不能只看成品是否可得。
# D-58 要求营造构件在盆里压制，D-63 允许丰饶会在做火种时用草秆替代。
# 营造会可用面包顶替法棍，构件照样要压。
EARLY_SUPPLY = {
    "minecraft:blaze_powder": ("create:crushing/blaze_rod", "occultism:crushing/blaze_powder_from_rod"),
    "create:electron_tube": ("everlit:assembler/supply_electron_lv", "everlit:supply_electron_altar"),
    "gtceu:vacuum_tube": ("gtceu:assembler/vacuum_tube_plain", "everlit:supply_vacuum_altar"),
    "botania:rune_fire": ("everlit:assembler/supply_fire_lv", "botania:runic_altar/fire"),
    "bakery:baguette": ("bakery:stove/baguette", "everlit:supply_baguette_altar"),
    "everlit:press_artisan_t2": ("everlit:press_artisan_t2",),
    "everlit:kindling_blank_artisan_t2": ("everlit:kindling_blank_artisan_t2",),
    "everlit:kindling_artisan_t2": ("everlit:kindling_artisan_t2",),
    "everlit:press_nexus_t2": ("everlit:press_nexus_t2",),
    "everlit:kindling_blank_nexus_t2": ("everlit:assembler/kindling_blank_nexus_t2",),
    "everlit:kindling_nexus_t2": ("everlit:alloy_smelter/kindling_nexus_t2",),
    "everlit:builder_panel_t2": ("everlit:builder_panel_t2",),
    "everlit:kindling_blank_builder_t2": ("everlit:kindling_blank_builder_t2", "everlit:kindling_blank_builder_t2_bread"),
    "everlit:kindling_builder_t2": ("everlit:kindling_builder_t2",),
    "everlit:kindling_blank_harvest_t2": ("everlit:kindling_blank_harvest_t2", "everlit:kindling_blank_harvest_t2_straw"),
    "everlit:kindling_harvest_t2": ("everlit:kindling_harvest_t2",),
    "everlit:rune_socket_t2": ("everlit:rune_socket_t2",),
    "everlit:kindling_blank_arcane_t2": ("everlit:kindling_blank_arcane_t2", "everlit:kindling_blank_arcane_t2_rune"),
    "everlit:kindling_arcane_t2": ("everlit:kindling_arcane_t2",),
    "everlit:kindling_blank_expedition_t2": ("everlit:kindling_blank_expedition_t2",),
    "everlit:smoked_hunt_t2": ("everlit:smoked_hunt_t2",),
    "everlit:kindling_expedition_t2": ("everlit:kindling_expedition_t2",),
}


def early_supply(recipes, available, *, expert=False):
    # 档位由本轮启动指定，不能根据导出的配方猜，或在缺方时退回另一档。
    ordinary = {rid: "i:" + item for item, ids in EARLY_SUPPLY.items() for rid in ids}
    pairs = {"everlit:" + c["ordinary"]: "everlit:" + c["expert"] for c in ci_inputs.higher_cases()
             if "everlit:" + c["ordinary"] in ordinary}
    wanted = {pairs.get(rid, rid) if expert else rid: product for rid, product in ordinary.items()}
    forbidden = {alt: rid for rid, alt in pairs.items()} if expert else pairs
    relevant = wanted.keys() | forbidden.values()
    found = {rid: (outs, ins) for rid, _, outs, ins in recipes if rid in relevant}
    failed = {}
    for rid, product in wanted.items():
        if forbidden.get(rid) in found:
            failed[rid] = [f"不应有另一档配方 {forbidden[rid]}"]
            continue
        outs, ins = found.get(rid, ([], []))
        if product not in outs or not ins:
            failed[rid] = [f"缺配方、原料或目标产物 {product}"]
            continue
        missing = ["/".join(group) for group in ins
                   if not any(t != product and available(t) for t in group)]
        if missing:
            failed[rid] = missing
    return {"checked": len(wanted), "failed": failed}


def load(path: Path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def read_csv(path: Path):
    if not path.exists():
        return []
    with path.open(encoding="utf-8", newline="") as fh:
        return [{k: (v or "").strip() for k, v in row.items()} for row in csv.DictReader(fh) if any((v or "").strip() for v in row.values())]


def quest_chapter(key: str) -> int | None:
    """任务属于第几章：主线 chN（序章算第 1 章）；行会页 名字+数字（没有数字是第 1 章）。委托板、商店、挑战不算。"""
    for prefix, chapter in (("worksite_", 2), ("netherkitchen_", 2), ("apiary_", 3),
                            ("powerhouse_", 4), ("endkitchen_", 5), ("freight_", 5)):
        if key.startswith(prefix):
            return chapter
    if key.startswith(("final_", "relay_")):
        return 7
    m = re.match(r"(?:ch|shift)(\d)_", key)
    if m:
        return max(1, int(m.group(1)))
    m = re.match(r"(artisan|nexus|arcane|expedition|harvest|builder)(\d?)_", key)
    if m:
        return int(m.group(2) or 1)
    if key.startswith(("guide_", "auto1_", "watch_", "seeds_", "atlas_")):
        return 1  # 指南页现在都是第一章的内容
    return None


def infusion_recipes(recipes, dump):
    """冶金灌注的化学输入不是物品标签。只连接有对应转换配方的同名灌注类型。"""
    raw = {r["id"]: r["json"] for r in dump.get("recipes", [])
           if r.get("type") in ("mekanism:infusion_conversion", "mekanism:metallurgic_infusing")
           and isinstance(r.get("json"), dict)}
    types = set()
    for rid, kind, outs, ins in recipes:
        if kind == "mekanism:infusion_conversion" and ins:
            name = raw.get(rid, {}).get("output", {}).get("infuse_type")
            if name and outs == ["i:" + name]:
                types.add(name)
    for rid, kind, outs, ins in recipes:
        data = raw.get(rid, {})
        if kind == "mekanism:infusion_conversion":
            name = data.get("output", {}).get("infuse_type")
            if name in types and outs == ["i:" + name]:
                outs = ["infusion:" + name]
        elif kind == "mekanism:metallurgic_infusing":
            name = data.get("chemicalInput", {}).get("tag")
            if name in types and len(ins) == 2 and ins[0] == ["#i:" + name]:
                ins = [["infusion:" + name], ins[1]]
        yield rid, kind, outs, ins


def shop_export(quest, desk, tier, lit, have):
    """Return one renewable source, only after this exact tier has been lit.

    A player can earn the supplying guild's tokens even without making its kindling.
    Require a book, the desk and every rotating order item. This models sources,
    not a free balance, a rate of earning or the time needed to refill the quota.
    """
    guild = desk["guild"]
    light = f"ch{tier}_light" if tier < 7 else "final_light"
    if (not lit or quest.get("deps") != ["shop_intro", light] or quest.get("min_deps")
            or not quest.get("repeatable")
            or quest["tasks"] != [{"submit": "everlit:guild_coin_" + guild, "count": 3 * tier}]):
        return None
    needs = {"i:minecraft:book", "i:" + desk["block"]}
    needs.update("i:" + item for item, _ in desk["orders"])
    if not needs <= have:
        return None
    return "i:" + quest["rewards"][0]["item"]


def reversible_sources(makers):
    """找互相依赖的两种外部材料。配方之间取交集，单个配方的不同格子都要满足。"""
    required = {}
    for product, recipes in makers.items():
        if product.startswith(("i:everlit:", "infusion:")):
            continue
        common = None
        for inputs in recipes:
            # 做第一件时没有成品。必填成品的配方不能开局，也不能证明另一种材料可逆。
            slots = [set(options) for options in inputs if options]
            if {product} in slots:
                continue
            needed = set()
            for slot in slots:
                slot.discard(product)
                if len(slot) == 1:
                    token = next(iter(slot))
                    if not token.startswith("#"):
                        needed.add(token)
            common = needed if common is None else common & needed
            if not common:
                break
        if common:
            required[product] = common
    return {x for x, partners in required.items() if any(x in required.get(y, ()) for y in partners)}


def main(out_dir: Path, *, expert=False) -> int:
    reg = out_dir / "registry"
    obj = load(reg / "recipes_all_obj.json")
    js = load(reg / "recipes_all_json.json")
    tags = load(reg / "tags_all.json")
    items = load(reg / "items.json")
    fluids = load(reg / "fluids.json", {"ids": []})
    print("## 可达性校验（主线与两章非科技路线必须连通）\n")
    if obj is None or js is None or tags is None or items is None:
        missing = [n for n, v in (("recipes_all_obj.json", obj), ("recipes_all_json.json", js), ("tags_all.json", tags), ("items.json", items)) if v is None]
        print(f"缺导出文件，没有算：{missing}")
        return 1
    item_tags = {"#i:" + k: ["i:" + x for x in v] for k, v in tags.get("items", {}).items()}
    fluid_tags = {"#f:" + k: ["f:" + x for x in v] for k, v in tags.get("fluids", {}).items()}
    tag_members = {**item_tags, **fluid_tags}

    # 合并两种拆法：配方对象拆得出的用它，拆不出的用 JSON 的
    recipes = []
    source = Counter()
    unusable = Counter()
    for rid, (rtype, outs, ins) in js.items():
        if rid in obj:
            outs2, ins2 = obj[rid][0], obj[rid][1]
            recipes.append((rid, rtype, outs2, ins2))
            source["配方对象"] += 1
        elif outs and ins:
            recipes.append((rid, rtype, outs, ins))
            source["配方 JSON"] += 1
        else:
            unusable[rtype] += 1
    for rid, entry in obj.items():
        if rid not in js:
            recipes.append((rid, entry[2] if len(entry) > 2 else "?", entry[0], entry[1]))
            source["配方对象（JSON 里没有）"] += 1

    recipes = list(infusion_recipes(recipes, load(reg / "recipes_ns_mekanism.json", {})))

    # 手工补的做法
    def token(text):
        # 表里写物品编号就行；流体写 f:编号，标签写 #i:标签
        text = text.strip()
        return text if text.startswith(("i:", "f:", "#i:", "#f:")) else "i:" + text

    manual = []
    for row in read_csv(ROOT / "design" / "sheets" / "manual_edges.csv"):
        ins = [[token(t)] for t in row["inputs"].split(";") if t.strip()]
        manual.append((f"manual:{row['output']}", "manual", [token(row["output"])], ins, int(row.get("chapter") or 1)))

    produced = {t for _, _, outs, _ in recipes for t in outs}
    universe = {"i:" + x for x in items.get("ids", [])} | {"f:" + x for x in fluids.get("ids", [])}

    # 两步成环的：X 的每条配方都要用某个 Y，而 Y 的每条配方又都要用 X
    makers = defaultdict(list)
    for _, _, outs, ins in recipes:
        for o in outs:
            makers[o].append(ins)

    cyclic = reversible_sources(makers)
    natural = {t for t in universe - produced if not t.startswith("i:everlit:")} | cyclic
    for row in read_csv(ROOT / "design" / "sheets" / "loot.csv"):
        needs = []
        if row["entity"] == "alexscaves:luxtructosaurus":
            # 四阶按获准制证的最早章节计算。五阶印记维持原章，不能把碎片当作地面采集物。
            needs = [[token("alexscaves:ominous_catalyst")]]
            shard = token("alexscaves:tectonic_shard")
            natural.discard(shard)
            manual.append((row["entity"], "loot", [shard], needs, 4))
        if row["entity"] == "minecraft:wither":
            # 凋灵的下界之星是实体掉落，不能只看 GT 的星粉往返配方。
            # 和猎获印记共用章节、召唤物品条件。这里不估算击杀次数。
            needs = [[token("minecraft:soul_sand"), token("minecraft:soul_soil")],
                     [token("minecraft:wither_skeleton_skull")]]
            manual.append((row["entity"], "loot", [token("minecraft:nether_star")], needs, int(row["chapter"])))
        manual.append((row["entity"], "loot", [token(row["item"])], needs, int(row["chapter"])))

    gates = []
    for row in read_csv(ROOT / "design" / "sheets" / "reach_gates.csv"):
        gates.append((row["pattern"], int(row["chapter"])))

    def gate_of(token):
        name = token.split(":", 1)[1]
        chapter = 1
        for pattern, ch in gates:
            if pattern.endswith(":*") and name.startswith(pattern[:-1]):
                chapter = max(chapter, ch)
            elif pattern == name:
                chapter = max(chapter, ch)
        return chapter

    beacon_parts = {1: ["beacon_brazier", "beacon_casing_t1", "beacon_lens_t1", "beacon_core", "wick_l1"],
                    2: ["beacon_brazier_t2", "beacon_coil_t2", "beacon_lens_t2", "wick_l2"]}

    for tier in range(3, 7):
        beacon_parts[tier] = [f"beacon_brazier_t{tier}", f"beacon_coil_t{tier}",
                              f"beacon_lens_t{tier}", f"wick_l{tier}"]
    beacon_parts[4].append("beacon_casing_t2")
    # 七级沿用六级的线圈、透镜和二档外壳，长明灯替换火盆。
    beacon_parts[7] = ["everlit_lamp", "wick_l7"]

    # 在发本章碎片之前计算。进度触发另测，这里只核对每条路线的物品。
    projects = defaultdict(lambda: defaultdict(set))

    def ready_routes(have, n):
        return sorted(row for row, needs in projects[n].items()
                      if all(t in have or any(x in have for x in tag_members.get(t, [])) for t in needs))

    def can_light(have, n, guilds, rows):
        if n > 1 and f"i:everlit:beacon_shard_ch{n - 1}" not in have:
            return False
        if 2 <= n <= 6 and len(rows) < 2:
            return False
        return ((n in shard_rewards if n < 7 else final_reward)
                and all("i:everlit:" + part in have for part in beacon_parts[n])
                and sum(g in have for g in guilds) >= TRIBUTES[n])

    # 任务书要求的东西
    sheet = load(ROOT / "design" / "sheets" / "quests.json", {"chapters": []})
    sites = {s["key"]: s for s in sheet.get("inspections", [])}
    required = defaultdict(set)
    shard_rewards = set()
    final_reward = False
    nether_prep = set()
    commissioning = defaultdict(set)
    for chapter in sheet.get("chapters", []):
        for quest in chapter["quests"]:
            n = quest_chapter(quest["key"])
            if n is None:
                continue
            # 补领不能充当第一张凭证的来源。进度类任务只校验奖励存在，
            # 具体进度由游戏测试覆盖。许可证只检查物品和上级许可证，不模拟殖民地建设。
            for reward in quest.get("rewards", []):
                item = reward.get("item", "")
                if quest["key"] == "final_light" and reward.get("stage") == "everlit_lit_final":
                    final_reward = True
                if quest["key"] == f"ch{n}_light" and item == f"everlit:beacon_shard_ch{n}":
                    shard_rewards.add(n)
                if re.fullmatch(r"builder[2-7]?_permit", quest["key"]) and item == f"everlit:permit_t{n}":
                    needs = [[token(t["have"]) if not t["have"].startswith("#") else "#i:" + t["have"][1:]]
                             for t in quest["tasks"] if t.get("have")]
                    for dep in quest.get("deps", []):
                        match = re.fullmatch(r"builder([2-7]?)_permit", dep)
                        if match:
                            needs.append([token("everlit:permit_t" + (match[1] or "1"))])
                    manual.append((quest["key"], "quest", [token(item)], needs, n))
            route = re.fullmatch(r"ch[2-6]_route_([a-d])[1-3]", quest["key"])
            if route:
                needs = projects[n][route[1]]
                for t in quest["tasks"]:
                    if t.get("advancement", "").startswith("everlit:quay/"):
                        site = sites[t["advancement"].split("/")[1]]
                        for item in [*site["fixtures"], site["cargo"], "minecraft:stick", "minecraft:hopper", "minecraft:barrel"]:
                            needs.add(token(item))
                            required[n].add(token(item))
                        # 要在现场搭出来的方块按标签计，同名物品标签里有一样做得出就算备得齐。
                        for tag, _ in site.get("build", []):
                            needs.add("#i:" + tag)
                            required[n].add("#i:" + tag)
            for task in quest["tasks"]:
                ref = task.get("have") or task.get("submit")
                if not ref:
                    continue
                dep = "#i:" + ref[1:] if ref.startswith("#") else token(ref)
                required[n].add(dep)
                if route:
                    needs.add(dep)
                if quest["key"].startswith(f"ch{n}_dock_"):
                    commissioning[n].add(dep)
                if quest["key"] == "ch1_nether_prep":
                    nether_prep.add(dep)

    print(f"配方共 {len(js)} 条（脚本删掉的不算）。拆法：" + "，".join(f"{k} {v}" for k, v in source.items()) + f"；手工补的 {len(manual)} 条。")
    print(f"天然物品 {len(natural)} 种（其中两步成环的 {len(cyclic)} 种）。\n")
    if unusable:
        print("拆不出原料或产物的配方类型（前 15 种；这些做法在计算里看不到，必要时登记到 design/sheets/manual_edges.csv）：\n")
        print("| 配方类型 | 条数 |\n| --- | --- |")
        for t, c in unusable.most_common(15):
            print(f"| `{t}` | {c} |")
        print()

    print("| 章 | 这一章拿得到的天然物品 | 能做出的 | 任务要求的 | 做不出来的 |\n| --- | --- | --- | --- | --- |")
    details = {}
    report = {}
    # 上章缺关键物品时，不能用本章解锁的新维度倒推补齐上章。
    earned = set()
    previous_complete = True
    for n in CHAPTERS:
        have = {t for t in natural if gate_of(t) <= n}
        for _, _, outs, ins, ch in manual:
            if ch <= n and not ins:
                have.update(outs)
        have.update(earned)
        guilds = [f"i:everlit:kindling_{g}_t{n}" for g in GUILDS]
        lit = False
        usable = [(outs, ins) for _, _, outs, ins in recipes] + [(outs, ins) for _, _, outs, ins, ch in manual if ch <= n and ins]
        tag_ok = set()

        def ok(alt):
            if alt.startswith("#"):
                if alt in tag_ok:
                    return True
                if any(m in have for m in tag_members.get(alt, [])):
                    tag_ok.add(alt)
                    return True
                return False
            return alt in have

        pending = list(usable)
        changed = True
        while changed:
            changed = False
            rest = []
            for outs, ins in pending:
                if all(any(ok(a) for a in alts) for alts in ins):
                    new = [o for o in outs if o not in have]
                    if new:
                        have.update(new)
                        changed = True
                else:
                    rest.append((outs, ins))
            pending = rest
            # 只发本章挣到的首枚碎片。终章只授予阶段标记，不产生第七枚碎片。
            if not lit:
                rows = ready_routes(have, n)
            if not changed and not lit and previous_complete and can_light(have, n, guilds, rows):
                lit = True
                if n < 7:
                    shard = f"i:everlit:beacon_shard_ch{n}"
                    earned.add(shard)
                    have.add(shard)
                    changed = True
        complete = lit and (n == 7 or f"i:everlit:tech_core_ch{n}" in have)
        # 持有条件既可以是具体物品，也可以接受同一标签内的多种部件。
        complete = complete and all(ok(part) for part in commissioning[n])
        if n == 1:
            complete = complete and all(item in have for item in nether_prep)
        need = sorted(required.get(n, set()))
        bad = [t for t in need if not ok(t)]
        # 每个做不出来的东西：列出能产出它的配方，和每条配方里第一个凑不齐的格子
        why = {}
        for t in bad:
            targets = tag_members.get(t, [])[:3] if t.startswith("#") else [t]
            reasons = []
            for target in targets:
                for rid, rtype, outs, ins in recipes:
                    if target in outs:
                        missing = next((alts for alts in ins if not any(ok(a) for a in alts)), None)
                        reasons.append(f"{rid}（{rtype}）缺 {'/'.join(missing[:3]) if missing else '?'}")
                        if len(reasons) >= 3:
                            break
                if len(reasons) >= 3:
                    break
            why[t] = reasons or ["没有任何配方产出它，也不算天然物品"]
            # 顺着“第一个凑不齐的格子”往下追，直到追到一个根本没有配方的东西：那里才是该补的地方
            chain = []
            cur = targets[0] if targets else t
            seen = set()
            while cur and cur not in seen and len(chain) < 8:
                seen.add(cur)
                nxt = None
                for rid, rtype, outs, ins in recipes:
                    if cur in outs:
                        m = next((alts for alts in ins if not any(ok(a) for a in alts)), None)
                        if m:
                            nxt = m[0]
                            if nxt.startswith("#"):
                                members = tag_members.get(nxt, [])
                                nxt = members[0] if members else nxt
                            break
                if nxt is None:
                    break
                chain.append(nxt)
                cur = nxt
            if chain:
                why[t].append("追到底：" + " ← ".join(chain))
        details[n] = [(t, why[t]) for t in bad]
        report[n] = {"natural": len([t for t in natural if gate_of(t) <= n]), "reachable": len(have), "required": len(need), "unreachable": details[n]}
        report[n].update(project_routes=rows, previous_complete=previous_complete, lit=lit, complete=complete)
        previous_complete = complete
        if n == 2:
            supply = report[n]["supply"] = early_supply(recipes, ok, expert=expert)
            print(f"第二章交叉供料 {supply['checked']} 条，未通过 {len(supply['failed'])} 条")
            for rid, reasons in supply["failed"].items():
                print(f"- {rid}：{'、'.join(reasons)}")
        if n == 7:
            have_after_final = have
        print(f"| {n} | {report[n]['natural']} | {len(have)} | {len(need)} | {len(bad)} |")
    print("\n按物品推算的主线（不模拟数量、进度触发、能源或实地探索）：\n")
    for n in CHAPTERS:
        row = report[n]
        status = ("满足" if row["complete"] else "上章未通过" if not row["previous_complete"]
                  else "缺工艺核心或下界准备" if row["lit"] else "未满足点灯条件")
        if 2 <= n <= 6:
            status += "，签收前有物品来源的工程路线 " + ("、".join(row["project_routes"]) or "无")
        print(f"- {'终章' if n == 7 else f'第 {n} 章'}（交 {TRIBUTES[n]} 家）：{status}")
    for n in CHAPTERS:
        if details[n]:
            print(f"\n第 {n} 章做不出来的（{len(details[n])} 种）：\n")
            print("| 物品 | 能产出它的配方，以及缺的格子 |\n| --- | --- |")
            for t, reasons in details[n][:60]:
                print(f"| `{t}` | {'；'.join(reasons)} |")
    # 六选三（2.0）：不搭科技机器也要能点亮前两座灯塔。
    # 去掉科技模组自己的机器配方（按配方类型的命名空间），工作台、熔炉、魔法和料理的配方照用，
    # 看秘法、远征、丰饶、营造四家的火种、灯塔部件、工艺核心能不能做出来。
    tech_ns = {"gtceu", "create", "immersiveengineering", "pneumaticcraft", "thermal", "enderio", "ae2", "mekanism", "industrialforegoing", "tconstruct"}
    non_tech_recipes = [(rid, outs, ins) for rid, rtype, outs, ins in recipes
                        if str(rtype).split(":")[0] not in tech_ns]

    def route_items(n, guilds, previous_ok, *, no_tech=False, no_boss=False, exclusive=False,
                    skipped=None, carried=()):
        # 单独推导各档能拿到的物品。未选行会的火种不能借来造塔或解锁碎片。
        blocked = set()
        if exclusive:
            blocked.update(f"i:everlit:kindling_{g}_t{n}" for g in GUILDS)
            blocked.difference_update(guilds)
        if skipped:
            blocked.update(f"i:everlit:kindling_{skipped}_t{t}" for t in CHAPTERS)
        if no_boss:
            blocked.update(o for _, kind, outs, _, _ in manual if kind == "loot" for o in outs)
        have = {t for t in natural if gate_of(t) <= n and t not in blocked}
        have.update(set(carried) - blocked)
        edges = non_tech_recipes.copy() if no_tech else [(rid, outs, ins) for rid, _, outs, ins in recipes]
        for rid, kind, outs, ins, ch in manual:
            if ch > n or (no_boss and kind == "loot"):
                continue
            if not ins:
                have.update(o for o in outs if o not in blocked)
            elif not no_tech or kind == "quest" or outs[0].split(":")[1] not in tech_ns:
                edges.append((rid, outs, ins))
        if n == 2 and previous_ok:
            have.add("i:everlit:beacon_shard_ch1")
        pending = [(o, i) for _, o, i in edges]
        shard = f"i:everlit:beacon_shard_ch{n}"
        rows = []
        changed = True
        while changed:
            changed = False
            rest = []
            for outs, ins in pending:
                if all(any((a in have) if not a.startswith("#") else any(m in have for m in tag_members.get(a, [])) for a in alts) for alts in ins):
                    new_items = [o for o in outs if o not in have and o not in blocked]
                    if new_items:
                        have.update(new_items)
                        changed = True
                else:
                    rest.append((outs, ins))
            pending = rest
            if shard not in have:
                rows = ready_routes(have, n)
            if not changed and shard not in have and previous_ok and can_light(have, n, guilds, rows):
                have.add(shard)
                changed = True
        return have, rows, edges

    print("\n### 第一章两个指定组合（仅推算物品来源，含下界准备）\n")
    report["phase1"] = {}
    for key, label, selected in (
        ("no_boss", "工匠、枢机、营造（去掉首领掉落）", ("artisan", "nexus", "builder")),
        ("no_tech", "秘法、远征、丰饶（去掉科技机器）", ("arcane", "expedition", "harvest")),
    ):
        guilds = [f"i:everlit:kindling_{g}_t1" for g in selected]
        have, _, _ = route_items(1, guilds, True, no_tech=key == "no_tech", no_boss=key == "no_boss", exclusive=True)
        needed = {"i:everlit:" + x for x in beacon_parts[1]} | set(guilds) | nether_prep
        needed.update(("i:everlit:beacon_shard_ch1", "i:everlit:tech_core_ch1"))
        missing = sorted(needed - have)
        report["phase1"][key] = {"complete": not missing, "missing": missing}
        print(f"- {label}：" + ("缺 " + "、".join(missing) if missing else "齐备"))

    print("\n### 不搭科技机器能不能点亮第一、二座灯塔（2.0 六选三）\n")
    print("| 章 | 要的 | 做不出来的 | 够不够点灯 |\n| --- | --- | --- | --- |")
    no_tech_report = {}
    no_tech_trace = []
    for n in (1, 2):
        previous_ok = n == 1 or no_tech_report[n - 1]["enough"]
        parts = ["i:everlit:" + x for x in beacon_parts[n]]
        guilds = [f"i:everlit:kindling_{g}_t{n}" for g in ("arcane", "expedition", "harvest", "builder")]
        have, rows, no_tech_r = route_items(n, guilds, previous_ok, no_tech=True)
        shard = f"i:everlit:beacon_shard_ch{n}"
        parts.extend([shard, f"i:everlit:tech_core_ch{n}"])
        bad_parts = [w for w in parts if w not in have]
        bad_guilds = [w for w in guilds if w not in have]
        # 点灯交任意三家（D-54）：部件和核心都要做得出，四家火种里至少三家做得出
        enough = not bad_parts and len(guilds) - len(bad_guilds) >= 3
        bad = bad_parts + bad_guilds
        no_tech_report[n] = {"enough": enough, "missing": bad, "project_routes": rows}
        print(f"| {n} | 部件、碎片和核心 {len(parts)} 样、四家火种至少三家 | {'、'.join('`' + b[2:] + '`' for b in bad) if bad else '没有'} | {'够' if enough else '**不够**'} |")
        if n == 2:
            print("\n第二章不搭科技机器可备齐物品的工程路线：" + ("、".join(rows) or "无"))
        # 顺着“第一个凑不齐的格子”往下追（只看非科技配方），找到卡住的那样东西
        def ok_nt(a, have=have):
            return any(m in have for m in tag_members.get(a, [])) if a.startswith("#") else a in have
        for b in bad:
            chain, cur, seen = [], b, set()
            while cur and cur not in seen and len(chain) < 10:
                seen.add(cur)
                # 产出它的配方里挑缺得最少的一条，跟它第一个缺的格子
                best = None
                for rid, outs, ins in no_tech_r:
                    if cur in outs:
                        miss = [alts for alts in ins if not any(ok_nt(a) for a in alts)]
                        if miss and (best is None or len(miss) < len(best[1])):
                            best = (rid, miss)
                if best is None:
                    break
                nxt = best[1][0][0]
                if nxt.startswith("#"):
                    members = tag_members.get(nxt, [])
                    nxt = members[0] if members else nxt
                chain.append(f"{nxt}（{best[0]}，缺 {len(best[1])} 格）")
                cur = nxt
            no_tech_trace.append(f"第 {n} 章 `{b[2:]}`：" + (" ← ".join(chain) if chain else "没有非科技配方产出它"))
    if no_tech_trace:
        print("\n不搭科技机器做不出来的，顺着第一个凑不齐的格子追（括号里是卡住的那条配方）：\n")
        for line in no_tech_trace:
            print(f"- {line}")
    report["no_tech"] = no_tech_report
    # 从首塔开始，每次去掉一家全部火种。先点灯，才允许该档商店的货进入后续可达集。
    # 终章需六家全交，七阶货只在终章完成后检验，不能反过来证明七级塔可点亮。
    exports = {q["key"]: q for page in sheet["chapters"] for q in page["quests"]
               if q["key"].startswith("shop_export_")}
    desks = {d["guild"]: d for d in sheet.get("dispatch", [])}
    report["without_guild"] = {}
    print("\n### 缺一行会的点灯与出口件（只核对物品来源，不计备料工时）\n")
    for skipped in GUILDS:
        carried = set()
        stages = []
        purchases = []
        for n in range(1, 7):
            selected = [f"i:everlit:kindling_{g}_t{n}" for g in GUILDS if g != skipped]
            have, _, _ = route_items(n, selected, True, skipped=skipped, carried=carried)
            if any(f"i:everlit:kindling_{skipped}_t{t}" in have for t in CHAPTERS):
                break
            shard = f"i:everlit:beacon_shard_ch{n}"
            if shard not in have or f"i:everlit:tech_core_ch{n}" not in have:
                break
            if n == 1 and not nether_prep <= have:
                break
            if not all((t in have or any(x in have for x in tag_members.get(t, []))) for t in commissioning[n]):
                break
            stages.append(n)
            if n >= 3:
                offer = exports.get(f"shop_export_{skipped}_t{n}")
                item = shop_export(offer, desks[skipped], n, shard in have, have) if offer else None
                if not item:
                    break
                purchases.append(item)
                have.add(item)
            carried = have
        last = exports.get(f"shop_export_{skipped}_t7")
        item = shop_export(last, desks[skipped], 7, report[7]["complete"], have_after_final) if last else None
        complete = len(stages) == 6 and len(purchases) == 4 and bool(item)
        report["without_guild"][skipped] = dict(lit=stages, purchases=purchases, postgame=item, complete=complete)
        print(f"- {skipped}：前六章点亮 {len(stages)}，三至六阶可购 {len(purchases)}，终章全交后可购 {item or '无'}")
    # 点名的几样开局物品：服务器加载完以后，游戏里到底有哪些做法
    # 从配方查询里藏起来的物品（tags.csv 的 c:hidden_from_recipe_viewers）：确认它们确实没有任何配方能做出来
    hidden = []
    for row in read_csv(ROOT / "design" / "sheets" / "tags.csv"):
        if row.get("tag") == "c:hidden_from_recipe_viewers":
            hidden += [m.strip() for m in row.get("members", "").split(";") if m.strip()]
    if hidden:
        print("\n### 藏起来的物品有没有配方（应当都没有）\n")
        print("| 物品 | 能产出它的配方 |\n| --- | --- |")
        for h in hidden:
            makers = [rid for rid, _, outs, _ in recipes if "i:" + h in outs][:3]
            print(f"| `{h}` | {'、'.join(makers) if makers else '没有'} |")
    show = load(ROOT / "design" / "sheets" / "recipe_dump.json", {}).get("show", [])
    if show:
        print("\n### 开局物品在游戏里的做法（服务器加载完以后的配方）\n")
        print("| 物品 | 做法 |\n| --- | --- |")
        for item in show:
            ways = []
            for rid, entry in obj.items():
                if "i:" + item in entry[0]:
                    rtype = entry[2] if len(entry) > 2 else "?"
                    ins = " + ".join(alts[0][2:] + (f" 等 {len(alts)} 种" if len(alts) > 1 else "") for alts in entry[1])
                    ways.append(f"`{rid}`（{rtype}）：{ins}")
            for rid, (rtype, outs, ins) in js.items():
                if rid not in obj and "i:" + item in outs:
                    ways.append(f"`{rid}`（{rtype}，JSON）：" + " + ".join(alts[0][2:] for alts in ins))
            print(f"| `{item}` | {'<br>'.join(ways[:12]) if ways else '**没有任何做法**'}{'<br>……共 ' + str(len(ways)) + ' 种' if len(ways) > 12 else ''} |")
    (out_dir / "reach.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    if (report[2]["supply"]["failed"]
            or not all(report[i]["complete"] for i in CHAPTERS)
            or not all(no_tech_report[n]["enough"] for n in (1, 2))
            or not all(route["complete"] for route in report["phase1"].values())
            or not all(route["complete"] for route in report["without_guild"].values())):
        print("主线、第二章交叉供料、前两章非科技路线或缺一行会的出口路线中断。")
        return 1
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("out_dir", type=Path, nargs="?", default=Path("build/boot"))
    parser.add_argument("--expert", action="store_true", help="核对专家档的第二章交叉供料")
    args = parser.parse_args()
    sys.exit(main(args.out_dir, expert=args.expert))
