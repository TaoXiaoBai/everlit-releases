#!/usr/bin/env python3
"""可达性校验（DESIGN.md H-07，issue #16）。现在只作警告，不让启动测试失败。

用法: python tools/ci/reach.py build/boot
读启动测试导出的全量配方（recipes_all_obj.json、recipes_all_json.json）、全部标签（tags_all.json）、
注册表（items.json、fluids.json），以及两张源表：
  design/sheets/reach_gates.csv    天然物品从第几章起才拿得到（按维度门槛）
  design/sheets/manual_edges.csv   导出的配方里看不到、但游戏里确实有的做法（机器写死在代码里的、首领掉落等）
对第 1 到第 5 章各算一遍：从“这一章拿得到的天然物品”出发，反复用配方，能做出哪些东西。
然后看任务书里这一章要求持有或上交的物品，有哪些做不出来。

本包物品只认明确的配方、掉落、任务和手工来源。外部模组的“天然物品”是近似值：
  一、游戏里没有任何配方能做出来的物品和流体；
  二、只能由“它自己压成的块”之类做回来的物品（两步成环：粗铁和粗铁块、钻石和钻石块）。
这两条以外，在世界里挖得到、但恰好也有配方的东西，要写进 manual_edges.csv，否则会被误报为做不出来。
"""
import csv
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CHAPTERS = [1, 2, 3, 4, 5]


def load(path: Path, default=None):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def read_csv(path: Path):
    if not path.exists():
        return []
    with path.open(encoding="utf-8", newline="") as fh:
        return [{k: (v or "").strip() for k, v in row.items()} for row in csv.DictReader(fh) if any((v or "").strip() for v in row.values())]


def quest_chapter(key: str) -> int | None:
    """任务属于第几章：主线 chN（序章算第 1 章）；行会页 名字+数字（没有数字是第 1 章）。委托板、商店、挑战不算。"""
    m = re.match(r"ch(\d)_", key)
    if m:
        return max(1, int(m.group(1)))
    m = re.match(r"(artisan|nexus|arcane|expedition|harvest|builder)(\d?)_", key)
    if m:
        return int(m.group(2) or 1)
    if key.startswith(("guide_", "auto1_", "watch_", "seeds_", "atlas_")):
        return 1  # 指南页现在都是第一章的内容
    return None


def main(out_dir: Path) -> int:
    reg = out_dir / "registry"
    obj = load(reg / "recipes_all_obj.json")
    js = load(reg / "recipes_all_json.json")
    tags = load(reg / "tags_all.json")
    items = load(reg / "items.json")
    fluids = load(reg / "fluids.json", {"ids": []})
    print("## 可达性校验（警告，不影响结果）\n")
    if obj is None or js is None or tags is None or items is None:
        missing = [n for n, v in (("recipes_all_obj.json", obj), ("recipes_all_json.json", js), ("tags_all.json", tags), ("items.json", items)) if v is None]
        print(f"缺导出文件，没有算：{missing}")
        return 0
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

    def only_from(x, y):
        return all(any(y in alts or x in alts for alts in ins) for ins in makers.get(x, []))

    cyclic = set()
    for x, lists in makers.items():
        partners = set()
        for ins in lists:
            for alts in ins:
                for a in alts:
                    if not a.startswith("#"):
                        partners.add(a)
        # 只给外部材料保留原有的成环近似。火种、胚等缺配方时必须报缺。
        if not x.startswith("i:everlit:") and any(
                only_from(x, y) and only_from(y, x) for y in partners if y != x):
            cyclic.add(x)
    natural = {t for t in universe - produced if not t.startswith("i:everlit:")} | cyclic
    for row in read_csv(ROOT / "design" / "sheets" / "loot.csv"):
        manual.append((row["entity"], "loot", [token(row["item"])], [], int(row["chapter"])))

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

    def can_light(have, n, guilds):
        if n > 1 and f"i:everlit:beacon_shard_ch{n - 1}" not in have:
            return False
        return (n in shard_rewards and all("i:everlit:" + part in have for part in beacon_parts[n])
                and sum(g in have for g in guilds) >= 3)

    # 任务书要求的东西
    sheet = load(ROOT / "design" / "sheets" / "quests.json", {"chapters": []})
    required = defaultdict(set)
    shard_rewards = set()
    for chapter in sheet.get("chapters", []):
        for quest in chapter["quests"]:
            n = quest_chapter(quest["key"])
            if n is None:
                continue
            # 补领不能充当第一张凭证的来源。进度类任务只校验奖励存在，
            # 具体进度由游戏测试覆盖。前两章碎片延迟到能做出部件和至少三家火种时。
            for reward in quest.get("rewards", []):
                item = reward.get("item", "")
                if quest["key"] == f"ch{n}_light" and item == f"everlit:beacon_shard_ch{n}":
                    shard_rewards.add(n)
                if re.fullmatch(r"builder[2-7]?_permit", quest["key"]) and item == f"everlit:permit_t{n}":
                    needs = [[token(t["have"]) if not t["have"].startswith("#") else "#i:" + t["have"][1:]]
                             for t in quest["tasks"] if t.get("have")]
                    manual.append((quest["key"], "quest", [token(item)], needs, n))
            for task in quest["tasks"]:
                ref = task.get("have") or task.get("submit")
                if not ref:
                    continue
                required[n].add(("#i:" + ref[1:]) if ref.startswith("#") else ("i:" + ref))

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
    for n in CHAPTERS:
        have = {t for t in natural if gate_of(t) <= n}
        for _, _, outs, ins, ch in manual:
            if ch <= n and not ins:
                have.update(outs)
        have.update(f"i:everlit:beacon_shard_ch{i}" for i in shard_rewards if 2 < i <= n)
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
            # 不可把点灯奖励当作造塔或首次交差的原料。另三家先交则可解锁。
            for stage in range(1, min(n, 2) + 1):
                shard = f"i:everlit:beacon_shard_ch{stage}"
                guilds = (f"i:everlit:kindling_{g}_t{stage}" for g in
                          ("artisan", "nexus", "arcane", "expedition", "harvest", "builder"))
                if shard not in have and can_light(have, stage, guilds):
                    have.add(shard)
                    changed = True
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
        print(f"| {n} | {report[n]['natural']} | {len(have)} | {len(need)} | {len(bad)} |")
    for n in CHAPTERS:
        if details[n]:
            print(f"\n第 {n} 章做不出来的（{len(details[n])} 种）：\n")
            print("| 物品 | 能产出它的配方，以及缺的格子 |\n| --- | --- |")
            for t, reasons in details[n][:60]:
                print(f"| `{t}` | {'；'.join(reasons)} |")
    # 六选三（2.0）：不搭科技机器也要能点亮前两座灯塔。
    # 去掉科技模组自己的机器配方（按配方类型的命名空间），工作台、熔炉、魔法和料理的配方照用，
    # 看秘法、远征、丰饶、营造四家的火种、灯塔部件、工艺核心能不能做出来。
    print("\n### 不搭科技机器能不能点亮第一、二座灯塔（2.0 六选三）\n")
    tech_ns = {"gtceu", "create", "immersiveengineering", "pneumaticcraft", "thermal", "enderio", "ae2", "mekanism", "industrialforegoing", "tconstruct"}
    non_tech_recipes = [(rid, outs, ins) for rid, rtype, outs, ins in recipes
                        if str(rtype).split(":")[0] not in tech_ns]
    print("| 章 | 要的 | 做不出来的 | 够不够点灯 |\n| --- | --- | --- | --- |")
    no_tech_report = {}
    no_tech_trace = []
    for n in (1, 2):
        have = {t for t in natural if gate_of(t) <= n}
        for _, _, outs, ins, ch in manual:
            if ch <= n and not ins:
                have.update(outs)
        no_tech_r = non_tech_recipes + [
            (rid, outs, ins) for rid, source_kind, outs, ins, ch in manual
            if ins and ch <= n and (source_kind == "quest" or outs[0].split(":")[1] not in tech_ns)]
        previous_ok = n == 1 or no_tech_report[n - 1]["enough"]
        if n == 2 and previous_ok:
            have.add("i:everlit:beacon_shard_ch1")
        pending = [(o, i) for _, o, i in no_tech_r]
        parts = ["i:everlit:" + x for x in beacon_parts[n]]
        guilds = [f"i:everlit:kindling_{g}_t{n}" for g in ("arcane", "expedition", "harvest", "builder")]
        shard = f"i:everlit:beacon_shard_ch{n}"
        changed = True
        while changed:
            changed = False
            rest = []
            for outs, ins in pending:
                if all(any((a in have) if not a.startswith("#") else any(m in have for m in tag_members.get(a, [])) for a in alts) for alts in ins):
                    new_items = [o for o in outs if o not in have]
                    if new_items:
                        have.update(new_items)
                        changed = True
                else:
                    rest.append((outs, ins))
            pending = rest
            if shard not in have and previous_ok and can_light(have, n, guilds):
                have.add(shard)
                changed = True
        parts.extend([shard, f"i:everlit:tech_core_ch{n}"])
        bad_parts = [w for w in parts if w not in have]
        bad_guilds = [w for w in guilds if w not in have]
        # 点灯交任意三家（D-54）：部件和核心都要做得出，四家火种里至少三家做得出
        enough = not bad_parts and len(guilds) - len(bad_guilds) >= 3
        bad = bad_parts + bad_guilds
        no_tech_report[n] = {"enough": enough, "missing": bad}
        print(f"| {n} | 部件、碎片和核心 {len(parts)} 样、四家火种至少三家 | {'、'.join('`' + b[2:] + '`' for b in bad) if bad else '没有'} | {'够' if enough else '**不够**'} |")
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
    return 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1] if len(sys.argv) > 1 else "build/boot")))
