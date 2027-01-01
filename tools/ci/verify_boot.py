#!/usr/bin/env python3
"""启动测试之后的核对：源表里声明的东西，游戏里是不是真的有。

用法: python tools/ci/verify_boot.py build/boot
输出 Markdown 到标准输出；有任何一项不符时退出码为 1。
"""
import json
import re
import zipfile
import sys
from collections import Counter
from pathlib import Path

import ci_inputs
import compat_errors
import ore_yields
import power_limits

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import everlit_gen  # noqa: E402
import everlit_quests  # noqa: E402

NS = everlit_gen.NAMESPACE


OUTPUT_KEYS = ("result", "results", "output", "outputs", "itemOutputs")


def recipe_eut(recipe_json):
    """GregTech 配方每刻耗电。读不出来返回 None。"""
    try:
        return int(recipe_json["tickInputs"]["eu"][0]["content"])
    except (KeyError, IndexError, TypeError, ValueError):
        return None


def recipe_type_id(name):
    """原版命名空间可以省略，例如季节日历的配方只写 crafting_shaped。"""
    return f"minecraft:{name}" if name and ":" not in name else name


def gt_item_count(recipe, side, names):
    """只统计指定物品或标签的确定产量，避免把有概率的副产物算进来。"""
    total = 0
    for slot in recipe.get(side, {}).get("item", []):
        if slot.get("chance", 10000) != 10000:
            continue
        content = slot.get("content", {})
        ingredient = content.get("ingredient", content)
        if isinstance(ingredient, dict) and (ingredient.get("item") in names or ingredient.get("tag") in names):
            total += content.get("count", 1)
    return total


def batch_matches(raw, fact):
    """同一配方上查确定产量。Thermal 的同槽候选原料只计一次。"""
    target = fact["output"]
    results = raw.get("results", raw.get("result", raw.get("output")))
    if not isinstance(results, list):
        results = [results]
    amount = 0
    for part in results:
        if part == target:
            amount += raw.get("count", 1)
        elif isinstance(part, dict) and part.get("item") == target and part.get("chance", 1) == 1:
            amount += part.get("count", 1)
    if amount != fact["batch_count"]:
        return False
    tags = fact.get("batch_tags")
    if tags:
        ingredients = raw.get("ingredients", [])
        if len(tags) != len(ingredients):
            return False
        for slot in ingredients:
            candidates = slot.get("value", [slot])
            found = {x["tag"] for x in candidates if x.get("tag") in tags}
            if len(found) != 1:
                return False
            name = found.pop()
            if tags[name] != slot.get("count", 1):
                return False
            tags = {k: v for k, v in tags.items() if k != name}
    return True


def smelting_matches(raw, output, wanted, item_tags):
    """熔炉只认实际的原料格，标签成员以本次运行导出的物品标签为准。"""
    result = raw.get("result")
    if (result.get("item") if isinstance(result, dict) else result) != output:
        return False
    slot = raw.get("ingredient")
    for part in slot if isinstance(slot, list) else [slot]:
        if not isinstance(part, dict):
            continue
        if set(part) == {"item"} and part["item"] in wanted:
            return True
        if set(part) == {"tag"} and isinstance(part["tag"], str):
            tag = part["tag"]
            members = (item_tags or {}).get(tag)
            if isinstance(members, list) and members and (tag in wanted or any(item in members for item in wanted)):
                return True
    return False


def check_fact(fact, trace_items, item_tags=None):
    """返回 (是否成立, 说明)。"""
    recipes = trace_items.get(fact["output"], [])
    expected_type = recipe_type_id(fact["type"])
    same_type = [r for r in recipes if recipe_type_id(r.get("type")) == expected_type]
    if not same_type:
        seen = sorted({r.get("type", "?") for r in recipes})
        return False, f"没有 {fact['type']} 类型的配方能做出 {fact['output']}；游戏里做它的配方类型：{seen or '无'}"
    reasons = []
    for recipe in same_type:
        body = json.dumps({k: v for k, v in recipe["json"].items() if k not in OUTPUT_KEYS}, ensure_ascii=False)
        wanted = fact.get("input_any") or []
        if wanted and expected_type == "minecraft:smelting":
            if not smelting_matches(recipe["json"], fact["output"], wanted, item_tags):
                reasons.append(f"{recipe['id']} 的熔炉原料或产物不符，要求原料 {wanted}")
                continue
        elif wanted and not any(f'"{x}"' in body for x in wanted):
            reasons.append(f"{recipe['id']} 的原料里没有 {wanted}")
            continue
        if "batch_count" in fact and not batch_matches(recipe["json"], fact):
            reasons.append(f"{recipe['id']} 的批量或原料数量不合，预期 {fact['batch_count']}")
            continue
        if "craft_inputs" in fact:
            # 同样的铜锡粉格子可列出两种不同产量。这里核对声明的产量，
            # 最终以专服工作台用物品堆实配选中的配方为准。
            result = recipe["json"].get("result")
            if (not isinstance(result, dict) or result.get("item") != fact["output"]
                    or result.get("count", 1) != fact["output_count"]):
                reasons.append(f"{recipe['id']} 实际产出 {result}")
                continue
        if "pattern_counts" in fact:
            raw = recipe["json"]
            counts = Counter()
            for char in "".join(raw.get("pattern", [])).replace(" ", ""):
                cell = raw.get("key", {}).get(char)
                if isinstance(cell, dict) and "tag" in cell:
                    counts["#" + cell["tag"]] += 1
                elif isinstance(cell, dict) and "item" in cell:
                    counts[cell["item"]] += 1
                else:
                    counts["?"] += 1
            result = raw.get("result")
            if (counts != fact["pattern_counts"] or not isinstance(result, dict)
                    or result.get("item") != fact["output"] or result.get("count", 1) != 1):
                reasons.append(f"{recipe['id']} 实际占格 {dict(counts)}，产出 {result}")
                continue
        if "input_count" in fact:
            actual = (gt_item_count(recipe["json"], "inputs", wanted),
                      gt_item_count(recipe["json"], "outputs", [fact["output"]]))
            if actual != (fact["input_count"], fact["output_count"]):
                reasons.append(f"{recipe['id']} 实际用 {actual[0]} 个原料，产出 {actual[1]} 个")
                continue
        if fact.get("max_eut") is not None:
            eut = recipe_eut(recipe["json"])
            if eut is None:
                reasons.append(f"{recipe['id']} 读不出耗电")
                continue
            if eut > fact["max_eut"]:
                reasons.append(f"{recipe['id']} 耗电 {eut}，超过 {fact['max_eut']}")
                continue
            return True, f"{recipe['id']}，耗电 {eut}"
        return True, recipe["id"]
    return False, "；".join(reasons[:3])


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None



def verify_copper_polishing(out_dir):
    # 三次启动各自查验。不能用重启时出现的配方补首启的空缺，也不能靠另一条同产物配方顶替。
    expected = {
        "input": "create:waxed_copper_tiles",
        "matches": ["create_dragons_plus:sandpaper_polishing/create/waxed_copper_tiles"],
        "output": "create:copper_tiles",
        "count": 1,
    }
    bad = []
    for phase, folder in (("普通首启", ""), ("重启", "second"), ("专家", "expert")):
        row = load(out_dir / folder / "registry/copper_polishing.json")
        if row != expected or type(row["count"]) is not int:
            bad.append(f"{phase} {row if row is not None else '缺少实跑结果'}")
    return not bad, "；".join(bad) or "普通首启、重启、专家档各只匹配一次，1 块涂蜡铜瓦磨出 1 块铜瓦"


POLISHING_PREFIX = "create_dragons_plus:sandpaper_polishing/"
POLISHING_TABLE = ROOT / "pack/kubejs/config/everlit_polishing.json"


def verify_block_polishing(out_dir):
    """三次各自比对原配方、注册后的配方和实际加工，其他砂纸配方不能抵数。"""
    def subset(path):
        recipes = load(path) or {}
        return {k: v for k, v in recipes.items() if k.startswith(POLISHING_PREFIX)}

    table = load(POLISHING_TABLE)
    if not isinstance(table, dict) or len(table) != 206:
        return False, "砂纸配方清单应有 206 条"
    expected = {POLISHING_PREFIX + item.replace(":", "/", 1): item for item in table}
    bad = []
    for phase, folder in (("普通首启", ""), ("重启", "second"), ("专家", "expert")):
        reg = out_dir / folder / "registry"
        result = load(reg / "block_polishing.json")
        rows = result.get("rows") if isinstance(result, dict) else None
        if not isinstance(rows, list) or len(rows) != len(table):
            bad.append(f"{phase} 缺少 206 项完整加工结果")
            continue
        results = {row["input"]: row for row in rows if isinstance(row, dict) and isinstance(row.get("input"), str)}
        if results.keys() != table.keys():
            bad.append(f"{phase} 加工原料有重复或遗漏")
            continue
        raw = subset(reg / "recipes_all_json.json")
        actual = subset(reg / "recipes_all_obj.json")
        for kind, data in (("原表", raw), ("注册表", actual)):
            if data.keys() != expected.keys():
                diff = sorted(data.keys() ^ expected.keys())
                bad.append(f"{phase} {kind}编号不符 " + "、".join(diff[:3]))
        for rid, item in expected.items():
            product = table[item]
            row = results[item]
            edges = [["i:" + product], [["i:" + item]]]
            obj = actual.get(rid)
            if raw.get(rid) != ["create:sandpaper_polishing", *edges]:
                bad.append(f"{phase} 配方类型或用料不符 {rid}")
            if not (isinstance(obj, list) and len(obj) == 4 and obj[:2] == edges
                    and type(obj[3]) is int and obj[3] == 1):
                bad.append(f"{phase} 注册的输入或产量不符 {rid}")
            if row != {"input": item, "matches": [rid], "output": product, "count": 1} or type(row["count"]) is not int:
                bad.append(f"{phase} 实际打磨不符 {rid} {row}")
    return not bad, "；".join(bad[:5]) or "普通首启、重启、专家档各 206/206，每种原料只匹配原编号，打磨 1 块得到 1 块"


def verify_capabilities(reg, sheets):
    gates = everlit_gen.capability_gates(sheets)
    table = load(reg / 'machine_tiers.json') or {}
    loaded = set(table.get("ids", []))
    recipes = table.get("rows", {})
    if not gates or not loaded:
        return False, "缺少能力门槛或实际配方"
    expected = {}
    bad = []
    for rid, (_, item, core, field, slot, layout) in gates.items():
        expected.setdefault("i:" + item, set()).add(rid)
        entry = recipes.get(rid, {})
        result = entry.get("output", entry.get("result", {}))
        if rid not in loaded or result.get("item") != item:
            bad.append(rid + " 无实际产物")
            continue
        if field == "pattern":
            grid = "".join(entry.get("pattern", []))
            present = (grid.count("!") == 1 and grid[slot:slot+1] == "!" and
                       entry.get("key", {}).get("!") == {"item": core})
        else:
            present = entry.get(field, []).count({"item": core}) == 1
        if not present:
            bad.append(rid + " 缺少 " + core)
    anchor = recipes.get("everlit:home5_teleporter", {})
    used = [anchor["key"][k] for row in anchor.get("pattern", []) for k in row if k != " "]
    if not all({"item": "everlit:tech_core_ch" + ch} in used for ch in ("4", "5")):
        bad.append("传送机需要第四和第五章核心")
    edges = load(reg / "recipes_all_json.json") or {}
    obj = load(reg / "recipes_all_obj.json") or {}
    if not obj or not edges:
        return False, "缺少可查替代做法的配方图"
    for rid in edges.keys() | obj.keys():
        _, outs, ins = edges.get(rid, ("", [], []))
        if rid in obj:
            outs, ins = obj[rid][:2]
        for product in set(outs) & expected.keys():
            if rid in expected[product]:
                continue
            # 重置稳定卷轴坐标的原料就是已制作的稳定卷轴。
            if rid == "ars_nouveau:reset_stable_warp_scroll" and [product] in ins:
                continue
            bad.append(f"{product} 可从 {rid} 绕过")
    return not bad, "、".join(sorted(bad)[:10]) if bad else f"{len(gates)} 条能力配方及传送机双核心"


def tasting_recipe_ok(quest, objects):
    """核对成品与每个物品格的样例。液体、工具和出锅容器不都在 getIngredients 里。"""
    spec = quest["tasting"]
    recipe = objects.get(spec["recipe"])
    if not recipe:
        return False
    outputs, slots, _, count = recipe
    sample = spec["ingredients"]
    return (outputs == ["i:" + quest["icon"]] and count > 0 and len(slots) == len(sample) > 0
            and all("i:" + item in slot for item, slot in zip(sample, slots)))


def machine_slot_error(recipe, slots, inputs):
    """按输入格计数。标签里的多个候选只占一格，溶解室的流体另计。"""
    kind = recipe.get("type")
    pattern = recipe.get("pattern")
    if pattern is not None:
        if not pattern or not pattern[0] or any(len(row) != len(pattern[0]) for row in pattern):
            return "归位图案行宽不一致或为空"
        # 动力合成器按拼接的实际图案摆放，没有普通工作台的三格边长限制。
        if kind != "create:mechanical_crafting" and (len(pattern) > 3 or len(pattern[0]) > 3):
            return "有序配方超过 3×3"
        capacity = len(pattern) * len(pattern[0])
    elif kind == "industrialforegoing:dissolution_chamber":
        capacity = 8
    elif kind == "minecraft:crafting_shapeless":
        capacity = 9
    elif kind == "draconicevolution:fusion_crafting":
        # 聚合每种输入对应一个注入器。保留原槽位，不按普通工作台限格。
        capacity = len(slots)
    else:
        return f"缺少输入格规则 {kind}"
    if max(len(slots), len(inputs)) > capacity:
        return f"超过输入槽上限 {capacity}，配方 {len(slots)} 格，对象 {len(inputs)} 格"
    if len(slots) != len(inputs):
        return f"原料数不一致，配方 {len(slots)} 格，对象 {len(inputs)} 格"
    return None


def verify_machine_tiers(reg, sheets):
    """配方对象与序列化输入交叉核对。只有用原机重新绑定灵魂才是允许的同物品产出。"""
    tiers = everlit_gen.machine_tiers(sheets)
    data = load(reg / "machine_tiers.json") or {}
    recipes = data.get("rows", {})
    loaded = set(data.get("ids", []))
    tags = (load(reg / "tags_all.json") or {}).get("items", {})
    items = set((load(reg / "items.json") or {}).get("ids", []))
    edges = load(reg / "recipes_all_json.json") or {}
    objects = load(reg / "recipes_all_obj.json") or {}
    if not tiers or not loaded or not edges or not objects:
        return False, "缺少机器归位表或服务端配方"
    targets = {}
    bad = []
    inspected = 0
    for rid, (_, item, tier, _, _) in tiers.items():
        targets.setdefault("i:" + item, set()).add(rid)
        recipe = recipes.get(rid, {})
        output = recipe.get("result", recipe.get("output", {}))
        if rid not in loaded or item not in items or output.get("item") != item:
            bad.append(rid + " 未注册或产物不符")
            continue
        if "pattern" in recipe:
            slots = [recipe["key"][key] for line in recipe["pattern"] for key in line if key != ' ']
        else:
            slots = recipe.get("input", recipe.get("ingredients", []))
        hull = f"gtceu:{tier}_machine_hull"
        circuit = f"gtceu:circuits/{tier}"
        if hull not in items or not tags.get(circuit) or {"item": hull} not in slots or {"tag": circuit} not in slots:
            bad.append(rid + " 缺少实际可用的外壳或电路")
            continue
        if rid not in objects or objects[rid][0] != ["i:" + item]:
            bad.append(rid + " 配方对象缺失或产物不符")
            continue
        inspected += 1
        inputs = objects[rid][1]
        error = machine_slot_error(recipe, slots, inputs)
        if error:
            bad.append(f"{rid} {error}")
        choices = {"i:" + member for member in tags[circuit]}
        if ["i:" + hull] not in inputs or not any(group and set(group) <= choices for group in inputs):
            bad.append(rid + " 配方对象未要求外壳或电路")
    for rid in edges.keys() | objects.keys():
        kind, outs, ins = edges.get(rid, ("", [], []))
        if rid in objects:
            outs, ins = objects[rid][:2]
        for target in set(outs) & targets.keys():
            if rid in targets[target]:
                continue
            if kind == "enderio:soul_binding" and [target] in ins:
                continue
            bad.append(f"{target} 可从 {rid} 绕过")
    detail = f"{len(tiers)} 条归位配方，{inspected} 条同时核对了配方对象"
    if bad:
        detail += f"，发现 {len(bad)} 处问题。"+ "、".join(sorted(bad)[:10])
    return not bad, detail


def verify_rancher(reg):
    rows = (load(reg / "recipes_ns_productivebees.json") or {}).get("recipes", [])
    recipes = {r["id"]: r["json"] for r in rows}
    breed = recipes.get("productivebees:bee_breeding/rancher_bee", {})
    parents = {breed.get("parent1"), breed.get("parent2")}
    if (breed.get("type") != "productivebees:bee_breeding"
            or parents != {"productivebees:lumber_bee", "productivebees:sweat_bee"}
            or breed.get("offspring") != ["productivebees:rancher_bee"]):
        return False, "没有核实伐木蜂和汗蜂杂交出牧场蜂"
    hive = recipes.get("productivebees:bee_produce/rancher_bee", {})
    if (hive.get("type") != "productivebees:advanced_beehive"
            or hive.get("ingredient") != "productivebees:rancher_bee"
            or not any(r.get("item", {}).get("item") == "productivebees:honeycomb_milky"
                       and r.get("chance", 100) > 0 for r in hive.get("results", []))):
        return False, "没有核实牧场蜂的高级蜂箱产物"
    return True, "伐木蜂和汗蜂杂交、牧场蜂高级蜂箱牛奶蜜脾"


def verify_collection(reg, sheets, mods):
    spec = load(sheets / "collections.json")
    items = set((load(reg / "items.json") or {}).get("ids", []))
    missing = []
    # 只查实装的钓鱼模组。逐条核对原池和条件，不能用鱼片加工配方倒推整鱼来源。
    jars = list(mods.glob("Aquaculture-*.jar"))
    if len(jars) != 1:
        return False, f"Aquaculture 文件数 {len(jars)}"
    with zipfile.ZipFile(jars[0]) as jar:
        table = json.loads(jar.read("data/aquaculture/loot_tables/gameplay/fishing/fish.json"))
    catches = {r["name"]: r["conditions"] for pool in table["pools"] for r in pool["entries"]
               if r["type"] == "minecraft:item" and r.get("weight", 1) > 0}
    for item, conditions in spec["fish"].items():
        if item not in items or catches.get(item) != conditions:
            missing.append(item)
    for group, namespace, kind in (("bees", "productivebees", "bee_breeding"),
                                   ("cooking", "farmersdelight", "cooking")):
        rows = (load(reg / f"recipes_ns_{namespace}.json") or {}).get("recipes", [])
        recipes = {r["id"]: r["json"] for r in rows if r["type"] == f"{namespace}:{kind}"}
        for key, expected in spec[group].items():
            actual = recipes.get(key, {})
            if group == "bees":
                ok = all(actual.get(k) == v for k, v in expected.items())
            else:
                ingredients = [v[0] if isinstance(v, list) else v for v in actual.get("ingredients", [])]
                seen = [v.get("item") or v.get("tag") for v in ingredients]
                ok = (Counter(seen) == Counter(expected["ingredients"]) and expected["output"] in items
                      and actual.get("result", {}).get("item") == expected["output"])
            if not ok:
                missing.append(key)
    n = sum(map(len, spec.values()))
    return n == 77 and not missing, f"{n - len(missing)}/{n}" + (" " + ", ".join(missing) if missing else "")


def verify_fuels(reg):
    """加载早期有模组在没有世界时请求燃料，另在进世界后核实每条燃料配方。"""
    recipes = (load(reg / "recipes_ns_pneumaticcraft.json") or {}).get("recipes", [])
    fluids = set((load(reg / "fluids.json") or {}).get("ids", []))
    tags = (load(reg / "tags_all.json") or {}).get("fluids", {})
    expected = {"hydrogen", "lpg", "kerosene", "ethanol", "ethylene", "biodiesel",
                "gasoline", "crude_oil", "diesel", "cofh_refined_fuel", "cofh_tree_oil", "cofh_creosote"}
    valid, bad = set(), []
    for recipe in recipes:
        if recipe.get("type") != "pneumaticcraft:fuel_quality":
            continue
        data = recipe["json"]
        input_fluid = data.get("fluid", {})
        members = tags.get(input_fluid["tag"], []) if "tag" in input_fluid else [input_fluid.get("fluid")]
        if (fluids.intersection(members) and data.get("air_per_bucket", 0) > 0
                and data.get("burn_rate", 0) > 0 and input_fluid.get("amount", 0) > 0):
            valid.add(recipe["id"])
        else:
            bad.append(recipe["id"])
    missing = sorted(k for k in expected if f"pneumaticcraft:pneumaticcraft_fuels/{k}" not in valid)
    detail = f"{len(valid)} 条配方的流体与参数有效"
    if missing or bad:
        detail += f"，缺少 {missing}，无效 {bad}"
    return not missing and not bad, detail


def tick_costs(data):
    """三组原始样本都必须存在。平均值包含所有慢刻，不裁掉长尾。"""
    for key, label in (("idle", "空载"), ("towers", "九塔双油"), ("danger", "九塔双油、危险及生成")):
        samples = data.get(key) if isinstance(data, dict) else None
        if (not isinstance(samples, list) or len(samples) != ci_inputs.TICK_SAMPLES or
                any(type(ms) not in (int, float) or not 0 <= ms <= 86400000 or ms != int(ms) for ms in samples)):
            yield label, False, f"需要 {ci_inputs.TICK_SAMPLES} 个非负整数毫秒样本"
            continue
        mean = sum(samples) / len(samples)
        yield label, mean <= 50, (f"{len(samples)} 刻，平均 {mean:.3f} ms，最慢 {int(max(samples))} ms，"
                                  "平均上限 50 ms。零玩家专服，仅供比较")


def check_bench_overlap(sheet, inventory_goals, tags):
    """保守排除所有能直接满足其他持有或交付条件的作品。物品列表是并列候选，标签按实装展开。"""
    products, referenced, items, groups = set(), set(), set(), set()
    for page, q in everlit_quests.all_quests(sheet):
        if page["group"] == "bench":
            products.add(q["bench"]["output"])
            continue
        for task in q["tasks"]:
            if "advancement" in task:
                referenced.add(task["advancement"])
            item = task.get("have") or task.get("submit")
            if item and item.startswith("#"):
                groups.add(item[1:])
            elif item:
                items.add(item)
    missing = sorted(referenced.difference(inventory_goals))
    if missing:
        return False, f"未核对进度 {missing[:8]}"
    criteria = 0
    for key in referenced:
        for slots in inventory_goals[key]:
            criteria += 1
            for predicate in slots:
                if not predicate:
                    continue
                items.update(predicate.get("items") or [])
                if predicate.get("tag"):
                    groups.add(predicate["tag"])
    for tag in groups:
        if not tags.get(tag):
            return False, f"物品标签缺失或为空 {tag}"
        items.update(tags[tag])
    common = sorted(products & items)
    return bool(products and criteria) and not common, (
        f"{len(products)} 件作品，核对其他进度 {len(referenced)} 项，背包条件 {criteria} 条，"
        f"物品标签 {len(groups)} 个，重叠 {len(common)} 件 {common[:8]}")


def expert_index_tags(ordinary, first, restart):
    """物品注册不切换。只允许工匠五件中间品随世界进出 EMI 隐藏清单。"""
    parts = {f"everlit:expert_{name}_t1" for name in ("ring", "cut", "gear", "paste", "cured")}
    key = "c:hidden_from_recipe_viewers"
    if not all(tags.get(key) for tags in (ordinary, first, restart)):
        return False, "缺少 EMI 原有隐藏标签"
    base, active, again = (set(tags[key]) for tags in (ordinary, first, restart))
    if active != again:
        return False, f"重启后隐藏项变化 {sorted(active ^ again)[:6]}"
    if parts & active:
        return False, f"专家档仍隐藏中间品 {sorted(parts & active)}"
    if base != (active | parts):
        return False, f"普通档隐藏清单差异 {sorted(base ^ (active | parts))[:6]}"
    if "everlit:kindling_artisan_t1" in base:
        return False, "共用锅炉火种被隐藏"
    return True, f"普通 {len(base)}、专家 {len(active)}、重启 {len(again)}，仅五件中间品随世界切换"


def expert_switch(rows, ordinary, first, restart):
    """用注册表核对整份 JSON，不能只比数量或产物。跨重启忽略对象键顺序，数组顺序仍检查。"""
    variants = everlit_gen.recipe_variants(rows)
    short, long = [{everlit_gen.recipe_id(r) for r in variants if r.get("world") == world}
                   for world in ("ordinary", "expert")]
    cases = ci_inputs.higher_cases()
    if (len(short) != 7 + len(cases) or len(long) != 12 + len(cases) or short & long
            or any("everlit:" + c["ordinary"] not in short or "everlit:" + c["expert"] not in long for c in cases)):
        return False, "专家档配方与分阶核对表不符"
    for label, (ids, detail) in zip(("普通", "首次专家", "重启专家"), (ordinary, first, restart)):
        if not ids or len(set(ids)) != len(ids) or set(ids) != set(detail):
            return False, f"{label}档注册表与完整配方不符，差集 {sorted(set(ids) ^ set(detail))[:6]}"
        if "everlit:expert_marker" in detail:
            return False, f"{label}档标记仍留在配方里"
    base, initial, again = ordinary[1], first[1], restart[1]
    if not short <= set(base) or long & set(base):
        return False, "普通档出现长配方或丢失短配方"
    expected = set(base) - short | long
    if expected != set(initial) or expected != set(again):
        return False, f"专家档没有精确替换 {len(short)} 条普通配方"
    diff = [k for k in expected if initial[k] != again[k] or (k not in long and base[k] != initial[k])]
    if diff:
        return False, f"其他配方或重启后数据变化 {sorted(diff)[:6]}"
    return True, f"普通 {len(base)} 条，专家 {len(initial)} 条，共用 {len(base) - len(short)} 条完整配方一致，两次专家档逐条相同"


def machine_totals(detail):
    """只读实际出货段。掉落物可能尚未合堆，按物品累计，不计期望值和备注。"""
    row, sep, _ = detail.partition("；")
    match = re.fullmatch(r"第 [1-9][0-9]* 刻出来了：(.+)", row)
    if not sep or not match:
        return None
    totals = Counter()
    for stack in match[1].split(", "):
        item = re.fullmatch(r"([a-z0-9_.-]+:[a-z0-9_./-]+)×([1-9][0-9]?)", stack)
        if not item or int(item[2]) > 64:
            return None
        totals[item[1]] += int(item[2])
    return totals


def expert_batches(test, runs, crafts):
    """缺项、重复、过早结束、少批次或缺少堵料记录都不算通过。"""
    results = test.get("results", [])
    machines, checks = ci_inputs.expert_sizes()
    total = machines + checks + 3
    if not test.get("finished") or len(runs) != machines or len(crafts) != checks or len(results) != total:
        return False, "专家档自测、合成或机台清单不完整"
    bad = [r.get("name", "?") for r in results if r.get("ok") is not True]
    receipts = {r.get("name"): r.get("detail", "") for r in results}
    required = {"第 0 刻专家档只有长配方且没有标记", "机器实跑：读到了清单", "合成：读到了测试清单"}
    if len(receipts) != len(results) or not required <= receipts.keys():
        return False, "缺少第 0 刻、合成或机台清单证据"
    run_ids = {run["id"] for run in runs}
    craft_ids = Counter(c["name"].split("（")[0] for c in crafts)
    if len(run_ids) != machines or len({c["name"] for c in crafts}) != checks:
        return False, "专家档实跑编号重复"
    for case in ci_inputs.higher_cases():
        rid = case["expert"].split("/")[-1]
        if (rid in run_ids) != (not case["crafts"]) or craft_ids[rid] != case["crafts"]:
            return False, f"高阶实跑缺项 {rid}"
    for craft in crafts:
        name = "合成：" + craft["name"]
        detail = receipts.get(name, "")
        recipe = "everlit:" + craft["name"].split("（")[0]
        if not detail or (not craft["negative"] and not detail.endswith("配方 " + recipe)):
            bad.append(name)
    for run in runs:
        kind = run["kind"] + (" " + run["block"] if run.get("block") else "")
        items = [r for r in results if r["name"].startswith("机器实跑：" + run["id"] + "（" + kind + "，")]
        batches = {"expert_cured_t1": 8, "expert_kindling_nexus_t1": 4,
                   "expert_kindling_blank_harvest_t1": 4}.get(run["id"], 2)
        if len(items) != 1:
            bad.append(run["id"])
            continue
        detail = items[0]["detail"]
        needed = [f"同机连续 {batches} 批，含全部副产物"]
        if run["kind"] not in ("create:cutting", "create:splashing"):
            needed.append("220 刻")
        if "changed" in run:
            expected = Counter({k: n * batches for k, n in run["outputs"]})
            if "bowls" in run:
                expected["minecraft:bowl"] = run["bowls"] * batches
            if run["kind"] == "farmersdelight:cooking":
                needed.append("出口堵料 220 刻未扣原料")
                times = re.findall(r"第 (\d+) 锅用 (\d+) 刻", detail)
                if ([int(i) for i, _ in times] != list(range(1, batches + 1))
                        or any(not run["target"] <= int(t) <= run["target"] + 10 for _, t in times)):
                    bad.append(run["id"] + " 逐锅炉时不符")
            else:
                needed.append("普通投料 220 刻未启动")
                if run["kind"] == "industrialforegoing:dissolution_chamber":
                    needed.extend(["出口堵料 220 刻未扣原料", "第 1 批后污泥 250 mB", "第 2 批后污泥 500 mB"])
                elif run["kind"] == "gtceu":
                    needed.append("出口堵料 220 刻未扣原料")
                    needed.extend(f"第 {i} 批命中 {run['verify_recipe']}" for i in range(1, batches + 1))
                else:
                    needed.append("220 刻，原料未扣，取出堵料")
                    if run["id"] == "expert_kindling_harvest_t4":
                        needed.extend(["首批无过滤，用实际成品设过滤", "第二批成品过滤有效"])
                    if run["kind"] == "pneumaticcraft:pressure_chamber":
                        # 不能将压力不足、塞错副产物或另一段的等待时间拼成一次有效堵料。
                        waste = run["outputs"][1][0]
                        needed.append(f"达到 {run['pressure']:g} 巴后九格塞满 {waste} 220 刻，原料未扣，取出堵料")
                        needed.append("同室续料")
            actual = machine_totals(detail)
            if actual != expected:
                bad.append(f"{run['id']} 出货不符，期望 {expected}，实际 {actual}")
        elif batches == 4:
            needed.extend(["普通投料 220 刻未启动", "出口堵料 220 刻未扣原料"])
            expected = {run["outputs"][0][0]: 16}
            if run["kind"] == "gtceu":
                needed.extend([f"第 {i} 批命中 {run['verify_recipe']}" for i in range(1, 5)])
            else:
                needed.append("粗布同格 220 刻未启动")
                expected["minecraft:bowl"] = 16
            actual = machine_totals(detail)
            if actual != expected:
                bad.append(f"{run['id']} 出货不符，期望 {expected}，实际 {actual}")
        bad.extend(run["id"] + " 缺" + mark for mark in needed if mark not in detail)
    return not bad, "未通过 " + "、".join(bad) if bad else f"{total}/{total}，{machines} 组机台、{checks} 项合成，含普通投料反例、堵料恢复、炉时与退还"


def main(out_dir: Path) -> int:
    reg = out_dir / "registry"
    sheets = ROOT / "design" / "sheets"
    rows, failed = [], False

    def report(name, ok, detail):
        nonlocal failed
        failed = failed or not ok
        rows.append(f"| {name} | {'通过' if ok else '**不符**'} | {detail} |")

    items = everlit_gen.read_csv(sheets / "items.csv")
    dumped_items = load(reg / "items.json")
    dumped_blocks = load(reg / "blocks.json")
    sheet = everlit_quests.load(ROOT)
    if dumped_items is None:
        report("注册表导出", False, "没有 items.json")
    else:
        have = set(dumped_items["ids"])
        # 未安装 ProjectE 的组合会附带一张指向未注册物品的掉落表。将来装上时应撤掉空表。
        emc = "megacells:mega_emc_interface"
        override = ROOT / "pack/kubejs/data/megacells/loot_tables/blocks/mega_emc_interface.json"
        report("MEGA Cells 可选接口", not override.exists() or emc not in have,
               "没有注册 EMC 接口" if emc not in have else "已注册接口，禁止覆盖其掉落表")
        expansion = {t[field] for _, q in everlit_quests.all_quests(sheet) for t in q["tasks"]
                     for field in ("have", "submit") if field in t and not t[field].startswith("#")}
        expansion.update(value for _, value in everlit_quests.item_refs(sheet) if not value.startswith("#"))
        expansion.update(row[k] for row in sheet.get("tower_work", []) for k in ("input", "stamp", "output", "bonus"))
        unknown = sorted(expansion - have)
        report("任务引用的物品全部注册", not unknown, f"{len(expansion)} 种，缺 {unknown}")
        missing = [r["id"] for r in items if f"{NS}:{r['id']}" not in have]
        report("自定义物品已注册", not missing, f"{len(items) - len(missing)}/{len(items)}" + (f"；缺 {missing}" if missing else ""))
        if dumped_blocks is not None:
            have_blocks = set(dumped_blocks["ids"])
            blocks = [r for r in items if r["kind"] == "block"]
            missing = [r["id"] for r in blocks if f"{NS}:{r['id']}" not in have_blocks]
            report("自定义方块已注册", not missing, f"{len(blocks) - len(missing)}/{len(blocks)}" + (f"；缺 {missing}" if missing else ""))

    report("砂纸给铜瓦去蜡", *verify_copper_polishing(out_dir))
    report("自动砂纸配方逐条加工", *verify_block_polishing(out_dir))
    report("采矿、飞行和跨维传送门槛", *verify_capabilities(reg, sheets))
    report("非 GT 机器需要对应外壳与电路", *verify_machine_tiers(reg, sheets))
    report("新世界柴油机、燃气机的发电配置", *power_limits.verify(ROOT / "build" / "server"))
    report("各章矿物增产不超过阶梯", *ore_yields.verify(
        load(reg / "ore_yields.json") or {}, set((load(reg / "ore_ids.json") or {}).get("ids", [])),
        ROOT / "build" / "server"))
    report("进世界后的气动工艺燃料表", *verify_fuels(reg))
    report("丰饶会牧场蜂育种与蜂箱", *verify_rancher(reg))
    report("收藏章食谱、蜂种与水域", *verify_collection(reg, sheets, out_dir.parent / "server/mods"))
    for log_name in ("latest.log", "latest-second.log", "latest-expert.log"):
        log_path = out_dir / log_name
        if not log_path.exists():
            report("兼容补丁 " + log_name, False, "缺少日志")
            continue
        with log_path.open(encoding="utf-8", errors="replace") as lines:
            issues = compat_errors.failures(lines)
        report("兼容补丁 " + log_name, not issues, "、".join(issues) or "已修复资源无加载错误")
    unlock = "industrialforegoing:recipes/misc/simulated_hydroponic_bed"
    registered = (load(reg / "advancements.json") or {}).get("ids", [])
    report("模拟水培床配方解锁进度", unlock in registered, unlock)
    practice = {task["advancement"] for page, q in everlit_quests.all_quests(sheet)
                if page["group"] == "practice" for task in q["tasks"]}
    missing = sorted(practice.difference(registered))
    report("实习手册进度已加载", bool(practice) and not missing,
           f"{len(practice) - len(missing)}/{len(practice)}，缺 {missing[:10]}")
    report("手工作品与其他任务持有或交付物品不重叠", *check_bench_overlap(
        sheet, load(reg / "quest_inventory_goals.json") or {}, (load(reg / "tags_all.json") or {}).get("items", {})))
    pasture = [q for page, q in everlit_quests.all_quests(sheet) if page["group"] == "pasture"]
    pasture_entities = set((load(reg / "entity_types.json") or {}).get("ids", []))
    pasture_items = set((load(reg / "items.json") or {}).get("ids", []))
    wrong = [q["key"] for q in pasture if q["pasture"]["entity"] not in pasture_entities
             or q["pasture"].get("item", q["icon"]) not in pasture_items
             or q["tasks"][0]["advancement"] not in registered]
    report("牧场与水族箱 · 动物、用品和进度", bool(pasture) and not wrong,
           f"{len(pasture) - len(wrong)}/{len(pasture)}，不符 {wrong[:10]}")
    dishes = [q for page, q in everlit_quests.all_quests(sheet) if page["group"] == "tasting"]
    dishes_obj = load(reg / "recipes_all_obj.json") or {}
    wrong = [q["icon"] for q in dishes if not tasting_recipe_ok(q, dishes_obj)
             or q["tasks"][0]["advancement"] not in registered]
    report("旅途食单 · 配方、物品格与进度", bool(dishes) and not wrong,
           f"{len(dishes) - len(wrong)}/{len(dishes)}，不符 {wrong[:10]}")
    del dishes_obj
    album = [q for page, q in everlit_quests.all_quests(sheet) if page["group"] == "album"]
    subjects = {t["type"] for q in album for t in q["album"].get("frame", {}).get("entities_in_frame", [])}
    sites = {q["album"]["camera"]["location"]["structure"] for q in album if "camera" in q["album"]}
    for label, wanted, actual in (
        ("摄影进度", {q["tasks"][0]["advancement"] for q in album}, registered),
        ("生物", subjects, (load(reg / "entity_types.json") or {}).get("ids", [])),
        ("结构", sites, (load(reg / "structures.json") or {}).get("ids", [])),
    ):
        missing = sorted(wanted.difference(actual))
        report("远征影集 · " + label, bool(wanted) and not missing,
               f"{len(wanted) - len(missing)}/{len(wanted)}，缺 {missing[:10]}")
    dimensions = (load(reg / "dimensions.json") or {}).get("ids", [])
    for name in ("minecraft:the_nether", "minecraft:the_end", "the_bumblezone:the_bumblezone"):
        report("地形与维度注册 " + name, name in dimensions, name)
    for key in ("everlit:hive/enter", "everlit:hive/leave"):
        report("蜂巢图鉴进度 " + key, key in registered, key)
    recipes = everlit_gen.world_recipes(everlit_gen.read_json(sheets / "recipes.json", []), "ordinary")
    if recipes:
        dumped = load(reg / "recipes_everlit.json")
        if dumped is None:
            report("配方导出", False, "没有 recipes_everlit.json")
        else:
            have = set(dumped["ids"])

            def loaded(rid):
                # GregTech 的配方编号形如 everlit:<机器>/<编号>
                return f"{NS}:{rid}" in have or any(i.endswith("/" + rid) for i in have)

            missing = [r["id"] for r in recipes if not loaded(r["id"])]
            report("自定义配方已加载", not missing, f"{len(recipes) - len(missing)}/{len(recipes)}" + (f"；缺 {missing}" if missing else ""))

    tags = [t for t in everlit_gen.read_csv(sheets / "tags.csv") if t["kind"] == "item"]
    if tags:
        dumped = load(reg / "item_tags_everlit.json")
        if dumped is None:
            report("标签导出", False, "没有 item_tags_everlit.json")
        else:
            bad = []
            for t in tags:
                want = {m.strip() for m in t["members"].split(";") if m.strip() and not m.strip().startswith("#")}
                got = set(dumped.get(t["tag"], []))
                if not want.issubset(got):
                    bad.append(f"{t['tag']} 缺 {sorted(want - got)}")
            report("物品标签成员齐全", not bad, f"{len(tags) - len(bad)}/{len(tags)}" + (f"；{'；'.join(bad)}" if bad else ""))

    selftest_notes = []
    selftest = load(reg / "selftest.json")
    if selftest is None:
        report("脚本自测", False, "没有 selftest.json")
    else:
        results = selftest.get("results", [])
        bad = [f"{r['name']}（{r['detail']}）" for r in results if not r.get("ok")]
        finished = bool(selftest.get("finished"))
        if not finished:
            bad.append("自测没有跑到最后一步")
        # 机器实跑和各条“记录”的明细直接打进摘要：产物下载不方便时，日志里也看得到
        notes = [r for r in results if r["name"].startswith((
            "机器实跑", "记录：", "任务书 · 登录同步大小", "登录名单 · 最大的一张", "合成：rune_socket_t2",
            "合成：kindling_blank_expedition_t2", "合成：kindling_blank_builder_t2", "合成：kiln_batch_"
        ))]
        if notes:
            lines = ["## 自测明细：机器实跑与记录", "", "| 项目 | 结果 | 说明 |", "| --- | --- | --- |"]
            for r in notes:
                detail = str(r.get("detail", "")).replace("|", "/").replace("\n", " ")
                lines.append(f"| {r['name']} | {'通过' if r.get('ok') else '**不符**'} | {detail[:1500]} |")
            selftest_notes.append("\n".join(lines))
        report("脚本自测", bool(results) and not bad, f"{len(results) - len([r for r in results if not r.get('ok')])}/{len(results)}" + (f"；未通过：{'；'.join(bad)}" if bad else ""))

    for label, ok, detail in tick_costs(load(reg / "tick_cost.json")):
        report("每刻耗时 · " + label, ok, detail)

    second = load(reg / "selftest_second.json")
    if second is None:
        report("重启后自测", False, "没有 selftest_second.json")
    else:
        results = second.get("results", [])
        bad = [f"{r['name']}（{r['detail']}）" for r in results if not r.get("ok")]
        if not second.get("finished"):
            bad.append("没有跑到最后一步")
        report("重启后自测", bool(results) and not bad, f"{len(results) - len([r for r in results if not r.get('ok')])}/{len(results)}" + (f"；未通过：{'；'.join(bad)}" if bad else ""))

    def records(folder):
        return ((load(folder / "recipes_everlit.json") or {}).get("ids", []),
                load(folder / "recipes_everlit_detail.json") or {})

    report("专家档配方切换", *expert_switch(everlit_gen.read_json(sheets / "recipes.json", []),
           records(reg), records(out_dir / "second/registry"), records(out_dir / "expert/registry")))
    report("专家档查询隐藏标签", *expert_index_tags(*[
        (load(folder / "tags_all.json") or {}).get("items", {})
        for folder in (reg, out_dir / "second/registry", out_dir / "expert/registry")]))
    expert = load(reg / "selftest_expert.json") or {}
    expected = load(reg / "expert_expected.json") or {}
    report("专家档实跑", *expert_batches(expert, expected.get("runs", []), expected.get("crafts", [])))
    extra_sections = list(selftest_notes)
    expert_log = ["## 专家档实跑明细", "", "| 项目 | 结果 | 说明 |", "| --- | --- | --- |"]
    for row in expert.get("results", []):
        result = "通过" if row.get("ok") else "**不符**"
        expert_log.append(f"| {row['name']} | {result} | {row['detail']} |")
    extra_sections.append("\n".join(expert_log))
    if sheet:
        tag_dump = load(reg / "item_tags_everlit.json") or {}
        empty = [t for t in everlit_quests.tags_used(sheet) if not tag_dump.get(t)]
        report("任务书用到的标签都有成员", not empty, f"{len(everlit_quests.tags_used(sheet)) - len(empty)}/{len(everlit_quests.tags_used(sheet))}" + (f"；空的：{empty}" if empty else ""))
        trace = load(reg / "recipes_trace.json")
        if trace is None:
            report("任务书文字核对", False, "没有 recipes_trace.json")
        else:
            trace_items = trace.get("items", {})
            lines = ["## 任务书文字核对", "", f"导出脚本看了 {trace.get('seen', '?')} 条配方（其中脚本新加的 {trace.get('added', '?')} 条），读不了 {trace.get('unreadable', '?')} 条。", "",
                     "| 任务书里的说法 | 结果 | 依据 |", "| --- | --- | --- |"]
            bad = 0
            item_tags = (load(reg / "tags_all.json") or {}).get("items", {})
            for fact in sheet.get("facts", []):
                ok, detail = check_fact(fact, trace_items, item_tags)
                bad += 0 if ok else 1
                lines.append(f"| {fact['claim']} | {'成立' if ok else '**不成立**'} | {detail} |")
            facts = sheet.get("facts", [])
            report("任务书写到的做法与游戏一致", bad == 0, f"{len(facts) - bad}/{len(facts)}，明细见下")
            no_recipe = [i for i in sheet.get("trace_only", []) if not trace_items.get(i)]
            report("任务要求持有的物品都有配方", not no_recipe, f"{len(sheet.get('trace_only', [])) - len(no_recipe)}/{len(sheet.get('trace_only', []))}" + (f"；没找到配方：{no_recipe}" if no_recipe else ""))
            extra_sections.append("\n".join(lines))
            # 配方归位：锚点件只能用本包改过的配方做。别的模组要是还留着一条能做出它的配方，门槛就是漏的。
            homing = ROOT / "design" / "sheets" / "homing.csv"
            if homing.exists():
                anchors = [row["item"] for row in everlit_gen.read_csv(homing) if row["category"] == "锚点件"]
                leaks, unmade = [], []
                for item in anchors:
                    producers = [r["id"] for r in trace_items.get(item, [])]
                    leaks += [f"{item} ← {rid}" for rid in producers if not rid.startswith("everlit:")]
                    if not any(rid.startswith("everlit:") for rid in producers):
                        unmade.append(item)
                report("锚点件没有绕过门槛的配方", not leaks, f"{len(anchors)} 个锚点件" + (f"；漏网的配方：{leaks}" if leaks else ""))
                report("锚点件都还做得出来", not unmade, f"{len(anchors) - len(unmade)}/{len(anchors)}" + (f"；没有配方了：{unmade}" if unmade else ""))
        drops = sheet.get("drops", [])
        if drops:
            tables = load(reg / "loot_tables.json")
            if tables is None:
                report("任务书写到的掉落与游戏一致", False, "没有 loot_tables.json")
            else:
                lines = ["## 任务书写到的掉落核对", "", "依据是数据包里的掉落表。", "", "| 任务书里的说法 | 结果 | 依据 |", "| --- | --- | --- |"]
                bad = 0
                for drop in drops:
                    entry = tables.get(drop["entity"] if drop.get("entity") else "block:" + drop["block"], {})
                    if "json" not in entry:
                        ok, detail = False, entry.get("error", "没有导出它的掉落表")
                    elif drop.get("via_tag"):
                        # 掉落表里写的是标签：标签要在表里，物品要在标签里
                        in_table = f'"{drop["via_tag"]}"' in entry["json"]
                        in_tag = drop["item"] in (tag_dump.get(drop["via_tag"]) or [])
                        ok = in_table and in_tag
                        detail = entry["table"] + f"，经标签 {drop['via_tag']}" + ("" if in_table else "：表里没有这个标签") + ("" if in_tag else f"：标签里没有 {drop['item']}")
                    else:
                        ok = f'"{drop["item"]}"' in entry["json"]
                        detail = entry["table"] + ("" if ok else f"：表里没有 {drop['item']}")
                    bad += 0 if ok else 1
                    lines.append(f"| {drop['claim']} | {'成立' if ok else '**不成立**'} | {detail} |")
                report("任务书写到的掉落与游戏一致", bad == 0, f"{len(drops) - bad}/{len(drops)}，明细见下")
                extra_sections.append("\n".join(lines))
        log = out_dir / "latest.log"
        if log.exists():
            import re
            m = re.search(r"Loaded (\d+) chapter groups, (\d+) chapters, (\d+) quests", log.read_text(encoding="utf-8", errors="replace"))
            want = everlit_quests.counts(sheet)
            if m:
                got = (int(m.group(2)), int(m.group(3)))
                report("FTB Quests 读到了任务书", got == (want["chapters"], want["quests"]), f"日志：{got[0]} 章、{got[1]} 个任务；源表：{want['chapters']} 章、{want['quests']} 个任务")
            else:
                report("FTB Quests 读到了任务书", False, "日志里没有 FTB Quests 的加载记录")
    names = load(out_dir / "names_zh.json")
    if names:
        lines = ["## 任务书用到的物品在游戏里的中文名", "", "写任务文字时以这里为准。没有现成名字的（多为 GregTech 拼出来的名字）要人工对照。", "",
                 "| 物品 | 中文名 |", "| --- | --- |"]
        lines += [f"| `{k}` | {v or '（语言文件里没有现成条目）'} |" for k, v in sorted(names.items())]
        extra_sections.append("\n".join(lines))
    structures = load(reg / "structures.json")
    if structures:
        wanted = sorted({row["structure"] for row in everlit_gen.read_csv(ROOT / "design" / "sheets" / "loot.csv") if row.get("structure")})
        absent = [s for s in wanted if s not in structures["ids"]]
        report("首领住的结构都在游戏里", not absent, f"共 {structures['count']} 种结构；要用的 {len(wanted)} 种" + (f"；没有：{absent}" if absent else ""))

    counts = load(reg / "recipe_counts.json")
    if counts:
        rows.append(f"| 游戏内配方总数 | 记录 | {counts['total']} |")

    print("## 启动后核对\n")
    print("| 项目 | 结果 | 说明 |")
    print("| --- | --- | --- |")
    print("\n".join(rows) if rows else "| （没有要核对的内容） | 通过 | |")
    for section in extra_sections:
        print()
        print(section)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1] if len(sys.argv) > 1 else "build/boot")))
