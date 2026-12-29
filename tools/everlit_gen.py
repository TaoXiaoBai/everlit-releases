"""生成器：从 design/sheets 下的源表生成 KubeJS 脚本、语言文件、占位贴图。

生成的文件名都带 generated，不要手改；改源表后重新运行 `python tools/run.py gen`。
只用 Python 标准库。
"""
import csv
import json
import re
import struct
import zlib
from pathlib import Path

import everlit_quests

NAMESPACE = "everlit"
HEADER = "// 由 tools/everlit_gen.py 生成，不要手改。来源：{source}\n"

BLOCK_PROPS = {
    # id 的前缀 -> 方块属性调用链。按从上到下的顺序取第一个匹配的。
    "beacon_lens": ".glassSoundType().hardness(0.6).resistance(0.6)",
    # 核心座抗爆和黑曜石一样：灯塔点亮是永久的，不该被一只苦力怕炸没
    "beacon_core": ".stoneSoundType().hardness(3.0).resistance(1200.0).requiresTool(true).tagBlock('minecraft:mineable/pickaxe')",
    "": ".stoneSoundType().hardness(2.0).resistance(6.0).requiresTool(true).tagBlock('minecraft:mineable/pickaxe')",
}


def block_props(block_id: str) -> str:
    for prefix, props in BLOCK_PROPS.items():
        if block_id.startswith(prefix):
            return props
    return BLOCK_PROPS[""]


def read_csv(path: Path):
    if not path.exists():
        return []
    with path.open(encoding="utf-8", newline="") as fh:
        return [{k: (v or "").strip() for k, v in row.items()} for row in csv.DictReader(fh)]


def read_json(path: Path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


# ---------- 占位贴图 ----------

def _png(pixels):
    """pixels: 16 行，每行 16 个 (r, g, b, a)。返回 PNG 字节。"""
    raw = b"".join(b"\x00" + bytes(c for px in row for c in px) for row in pixels)

    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", 16, 16, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def _shade(rgb, factor):
    return tuple(max(0, min(255, int(c * factor))) for c in rgb)


def placeholder_texture(kind: str, color_hex: str) -> bytes:
    rgb = tuple(int(color_hex[i:i + 2], 16) for i in (0, 2, 4))
    dark, light = _shade(rgb, 0.6), _shade(rgb, 1.25)
    rows = []
    for y in range(16):
        row = []
        for x in range(16):
            if kind == "block":
                edge = x in (0, 15) or y in (0, 15)
                inner = 5 <= x <= 10 and 5 <= y <= 10 and (x in (5, 10) or y in (5, 10))
                px = dark if edge or inner else rgb
                row.append(px + (255,))
            else:
                dist = abs(x - 7.5) + abs(y - 7.5)
                if dist <= 5.5:
                    row.append((light if dist <= 2 else rgb) + (255,))
                elif dist <= 7:
                    row.append(dark + (255,))
                else:
                    row.append((0, 0, 0, 0))
        rows.append(row)
    return _png(rows)


# ---------- 物品与方块 ----------

def build_registry(items):
    lines = [HEADER.format(source="design/sheets/items.csv")]
    plain = [r for r in items if r["kind"] == "item"]
    blocks = [r for r in items if r["kind"] == "block"]
    lines.append("StartupEvents.registry('item', function (event) {")
    for row in plain:
        lines.append(f"  event.create('{NAMESPACE}:{row['id']}')")
    lines.append("})\n")
    lines.append("StartupEvents.registry('block', function (event) {")
    for row in blocks:
        props = block_props(row["id"])
        lines.append(f"  event.create('{NAMESPACE}:{row['id']}'){props}")
    lines.append("})")
    return "\n".join(lines) + "\n"


def build_lang(items, column, extra):
    out = dict(extra)
    for row in items:
        prefix = "block" if row["kind"] == "block" else "item"
        out[f"{prefix}.{NAMESPACE}.{row['id']}"] = row[column] or row["name_zh"]
    return json.dumps(out, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


# ---------- 标签 ----------

def build_tags(tags):
    lines = [HEADER.format(source="design/sheets/tags.csv")]
    for kind in ("item", "block"):
        rows = [t for t in tags if t["kind"] == kind]
        if not rows:
            continue
        lines.append(f"ServerEvents.tags('{kind}', function (event) {{")
        for row in rows:
            members = [m.strip() for m in row["members"].split(";") if m.strip()]
            joined = ", ".join(f"'{m}'" for m in members)
            lines.append(f"  event.add('{row['tag']}', [{joined}])")
        lines.append("})\n")
    return "\n".join(lines).rstrip("\n") + "\n"


# ---------- 配方 ----------

def expand(ingredients):
    """'4x minecraft:glass' -> 四个 'minecraft:glass'。"""
    out = []
    for ing in ingredients:
        count, name = 1, ing
        if "x " in ing and ing.split("x ", 1)[0].isdigit():
            count, name = int(ing.split("x ", 1)[0]), ing.split("x ", 1)[1]
        out.extend([name] * count)
    return out


def js(value):
    return json.dumps(value, ensure_ascii=False)


# 电压归位表同时驱动本包锚点、模组原配方和工作台自测。保留原料的最后一份。
MACHINE_CHAPTER = {"lv": 2, "mv": 3, "hv": 4, "ev": 4, "iv": 5, "luv": 6, "zpm": 6, "uv": 7}


def machine_tiers(sheets):
    result = {}
    for number, row in enumerate(read_csv(sheets / "homing.csv"), 2):
        tier = row.get("voltage")
        if not tier:
            continue
        key = row["recipe"]
        cells = row["slots"]
        if key in result or not key or MACHINE_CHAPTER.get(tier) != int(row["chapter"]):
            raise ValueError(f"homing.csv 第 {number} 行的配方或电压无效")
        if cells not in ("add", "extend", "widen"):
            cells = [int(i) for i in cells.split(":")]
            if len(set(cells)) != 2 or len(cells) != 2 or min(cells) < 0:
                raise ValueError(f"homing.csv 第 {number} 行的格位无效")
        result[key] = (number, row["item"], tier, cells, row["layout"].replace("~", " "))
    return result


def tiered_recipes(sheets):
    recipes = read_json(sheets / "recipes.json", [])
    tiers = {k: v for k, v in machine_tiers(sheets).items() if k.startswith("everlit:")}
    for r in recipes:
        key = "everlit:" + r["id"]
        if key not in tiers:
            continue
        number, item, tier, (a, b), layout = tiers.pop(key)
        shaped = r if r["type"] == "shaped" else r["json"]
        if r["output"] != item or "/".join(shaped["pattern"]) != layout:
            raise ValueError(f"{key} 不再匹配 homing.csv 第 {number} 行")
        grid = list("".join(shaped["pattern"]))
        width = len(shaped["pattern"][0])
        grid[a], grid[b] = "@", "%"
        if not set(shaped["key"]) <= set(grid):
            raise ValueError(f"{key} 会丢失原料")
        shaped["pattern"] = ["".join(grid[i:i+width]) for i in range(0, len(grid), width)]
        hull, circuit = f"gtceu:{tier}_machine_hull", f"gtceu:circuits/{tier}"
        if shaped is r:
            shaped["key"].update({"@": hull, "%": "#" + circuit})
        else:
            shaped["key"].update({"@": {"item": hull}, "%": {"tag": circuit}})
            r["refs"].extend([hull, "#" + circuit])
        r["source"] += f"；homing.csv 第 {number} 行，{tier.upper()} 外壳和电路"
    if tiers:
        raise ValueError(f"归位表中缺少本包配方 {list(tiers)}")
    return recipes


def loot_limits(sheets):
    limits = {}
    for name in ("reach_gates", "loot_materials", "homing", "items", "capability_gates"):
        for row in read_csv(sheets / (name + ".csv")):
            if name == "items":
                if row["family"] not in ("intermediate", "tech_core", "kindling", "wick", "relay"):
                    continue
                key = "everlit:" + row["id"]
            elif name == "homing":
                if row["category"] not in ("锚点件", "机器"):
                    continue
                key = row["item"]
            elif name == "capability_gates":
                key = row["output"]
            else:
                key = row["pattern"]
            chapter = int(row["chapter"])
            if not 1 <= chapter <= 7 or not re.fullmatch(r"[a-z0-9_.-]+:(?:[a-z0-9_/.-]+|\*)", key):
                raise ValueError(f"{name}.csv 战利品章数或物品不正确 {key}")
            if chapter > 1:
                limits[key] = max(chapter, limits.get(key, 1))
    return dict(sorted(limits.items()))


def capability_gates(sheets):
    result = {}
    for number, row in enumerate(read_csv(sheets / "capability_gates.csv"), 2):
        rid = row["recipe"]
        field = row["field"]
        chapter = int(row["chapter"])
        layout = row["layout"].replace("~", " ")
        slot = row["slot"]
        if (chapter not in (4, 5, 6) or rid in result or not row["output"] or
                field not in ("pattern", "ingredients", "pedestalItems") or
                (field == "pattern") != bool(layout) or
                not (slot.isdigit() or (slot == "add" and not layout))):
            raise ValueError(f"capability_gates.csv 第 {number} 行无效")
        result[rid] = [number, row["output"], f"everlit:tech_core_ch{chapter - 1}",
                       field, slot if slot == "add" else int(slot), layout]
    return result


def machine_script(sheets):
    lines = [HEADER.format(source="design/sheets/homing.csv"), "global.everlitMachineTiers = {"]
    for rid, (number, item, tier, cells, layout) in machine_tiers(sheets).items():
        if not rid.startswith("everlit:"):
            lines.append(f"  // homing.csv 第 {number} 行")
            lines.append(f"  {js(rid)}: {js([item, tier, cells, layout])},")
    return "\n".join([*lines, "}", ""]).encode("utf-8")


def recipe_id(recipe):
    """GregTech 会在编号前加机器名。"""
    prefix = recipe["machine"] + "/" if recipe["type"] == "gtceu" else ""
    return f"{NAMESPACE}:{prefix}{recipe['id']}"


# 只允许这些工位按档改用量。具体数量在原配方中维护，普通档不复制一份。
EXPERT_STATIONS = {
    "shapeless": {
        "kindling_blank_arcane_t1", "kindling_blank_expedition_t1", "kindling_blank_builder_t1",
        "rune_socket_t2", "kindling_blank_expedition_t2", "kindling_blank_builder_t2",
        "kindling_blank_builder_t2_bread", "kindling_blank_arcane_t3", "kindling_builder_t3", "kiln_batch_t4",
        "kindling_expedition_t5", "kindling_builder_t5", "kindling_builder_t6",
    },
    "alloy_smelter": {"kindling_nexus_t1"},
    "assembler": {
        "kindling_blank_nexus_t2", "kindling_nexus_t3", "nexus_part_contact_t4", "nexus_part_film_t5",
        "nexus_part_cap_t6",
    },
    "create:compacting": {
        "press_artisan_t2", "press_expedition_t3", "press_arcane_t4", "press_expedition_t4", "press_arcane_t5",
        "press_artisan_t6", "press_arcane_t6", "press_expedition_t6", "press_artisan_t7", "press_nexus_t7",
        "press_arcane_t7", "press_expedition_t7", "press_builder_t7",
    },
    "create:mixing": {"kindling_harvest_t4", "kindling_harvest_t5", "kindling_harvest_t6", "hearth_batch_t7"},
    "farmersdelight:cooking": {
        "kindling_blank_harvest_t1", "kindling_blank_harvest_t2", "kindling_blank_harvest_t2_straw",
        "kindling_harvest_t3",
    },
    "pneumaticcraft:pressure_chamber": {"kindling_artisan_t3", "kindling_artisan_t5"},
    "industrialforegoing:dissolution_chamber": {"kindling_artisan_t4"},
}


def expert_batch(recipe, cost):
    """只增一种原有耗材或已满厨锅的炉时。工位、产量、证件和余料沿用普通档。"""
    rid = recipe["id"]
    kind = recipe["type"]
    data = recipe.get("json", {})
    station = data.get("type") if kind == "custom" else recipe.get("machine") if kind == "gtceu" else kind
    if (not isinstance(cost, dict) or kind not in ("gtceu", "shapeless", "custom")
            or rid not in EXPERT_STATIONS.get(station, ()) or recipe.get("replaces") or "world" in recipe
            or (kind == "custom") != (":" in station)):
        raise ValueError(f"不允许按档调整工位，检查 {rid}")
    result = dict(recipe, id="expert_" + rid, world="expert")
    if set(cost) == {"cookingtime"}:
        ticks = cost["cookingtime"]
        if (station != "farmersdelight:cooking" or rid.endswith("_t1") or len(data["ingredients"]) != 6
                or type(ticks) is not int or not data["cookingtime"] < ticks <= data["cookingtime"] * 1.5):
            raise ValueError(f"只能适度延长满六格厨锅的炉时，检查 {rid}")
        result["json"] = dict(data, cookingtime=ticks)
        return result
    if set(cost) != {"item", "count"} or not isinstance(cost["item"], str):
        raise ValueError(f"专家投料需要材料和数量，检查 {rid}")
    item, count = cost["item"], cost["count"]
    tier = rid.rsplit("_t", 1)[1].split("_")[0]
    if (type(count) is not int or not 2 <= count <= 9 or not item
            or item in recipe.get("keep", []) or item in recipe.get("not_consumable", [])
            or any(a == item for a, _ in recipe.get("leave", []))
            or (item.startswith("everlit:builder_panel_t") and item != "everlit:builder_panel_t" + tier)):
        raise ValueError(f"专家投料只能增加同阶配方的一种消耗品，检查 {rid}")
    if tier == "7":
        guild = "harvest" if rid == "hearth_batch_t7" else rid.split("_")[1]
        if item != f"everlit:kindling_{guild}_t6" or count != 3:
            raise ValueError(f"专家终章每批只把本家六阶火种增加到 3 个，检查 {rid}")
    if kind == "custom":
        token = {"tag": item[1:]} if item.startswith("#") else {"item": item}
        if station == "pneumaticcraft:pressure_chamber":
            # 压力室检查同一摞的件数，不能多塞一份独立原料。
            inputs = list(data["inputs"])
            slots = [i for i, x in enumerate(inputs) if x.get("type") == "pneumaticcraft:stacked_item"
                     and token.items() <= x.items()]
            if len(slots) != 1 or not 0 < inputs[slots[0]]["count"] < count:
                raise ValueError(f"压力室只能加大一摞现有材料，检查 {rid}")
            inputs[slots[0]] = dict(inputs[slots[0]], count=count)
            result["json"] = dict(data, inputs=inputs)
            return result
        field = "input" if station == "industrialforegoing:dissolution_chamber" else "ingredients"
        inputs = data[field]
        extra = count - inputs.count(token)
        if not 0 < extra < count:
            raise ValueError(f"专家投料必须增加已有材料，检查 {rid}")
        if station == "farmersdelight:cooking" and (item != "farmersdelight:canvas" or len(inputs) + extra > 6):
            raise ValueError("一阶厨锅只能在六格内增加粗布")
        if field == "input" and len(inputs) + extra > 8:
            raise ValueError("溶解室不能超过八个输入格")
        result["json"] = {**data, field: inputs + [token.copy() for _ in range(extra)]}
    else:
        field = "inputs" if kind == "gtceu" else "ingredients"
        inputs = list(recipe[field])
        slots = [i for i, value in enumerate(inputs) if item in expand([value])]
        if len(slots) != 1 or len(expand([inputs[slots[0]]])) >= count:
            raise ValueError(f"专家投料必须增加已有材料，检查 {rid}")
        inputs[slots[0]] = f"{count}x {item}"
        if field == "ingredients" and len(expand(inputs)) > 9:
            raise ValueError(f"专家工作台超过九格，检查 {rid}")
        result[field] = inputs
    return result


def recipe_variants(recipes):
    """工匠一阶整条换工序。其他差额从普通方派生，不维护两份基础用料。"""
    allowed = {
        "ordinary": {"kindling_blank_artisan_t1", "kindling_artisan_t1"},
        "expert": {f"expert_{part}_t1" for part in ("ring", "cut", "gear", "blank", "paste", "cured", "kindling")},
    }
    result = []
    for recipe in recipes:
        if "expert_cost" in recipe:
            base = recipe.copy()
            cost = base.pop("expert_cost")
            result.extend([dict(base, world="ordinary"), expert_batch(base, cost)])
            continue
        # 归位会先移除原配方，不能让一档的改动波及另一档。
        if "world" in recipe and (recipe["id"] not in allowed.get(recipe["world"], set())
                                  or recipe["type"] != "custom" or recipe.get("replaces")):
            raise ValueError(f"仅工匠一阶无归位替换的自定义配方可整条切换，检查 {recipe['id']}")
        result.append(recipe)
    if len({r["id"] for r in result}) != len(result):
        raise ValueError("按世界展开后的配方编号重复")
    return result


def world_recipes(recipes, world):
    if world not in ("ordinary", "expert"):
        raise ValueError(f"未知世界类型 {world}")
    return [r for r in recipe_variants(recipes) if r.get("world", world) == world]


def build_recipes(recipes):
    lines = [HEADER.format(source="design/sheets/recipes.json"),
             "ServerEvents.recipes(function (event) {"]
    recipes = recipe_variants(recipes)
    if any("world" in r for r in recipes):
        lines.append("  var expert = global.everlitExpert.recipes(event)")
    for r in recipes:
        condition = {"ordinary": "if (!expert) ", "expert": "if (expert) ", None: ""}[r.get("world")]
        rid = f"{NAMESPACE}:{r['id']}"
        lines.append(f"  // {r['id']}：{r.get('source', '')}")
        # 配方归位：先删掉别的模组原来的配方，再加上带工艺核心的新配方
        for old_id in r.get("replaces", []):
            lines.append(f"  event.remove({{ id: {js(old_id)} }})")
        out = f"Item.of({js(r.get('output', ''))}, {int(r.get('count', 1))})"
        if r["type"] == "shaped":
            call = f"event.shaped({out}, {js(r['pattern'])}, {js(r['key'])})"
        elif r["type"] == "shapeless":
            call = f"event.shapeless({out}, {js(expand(r['ingredients']))})"
        elif r["type"] == "custom":
            lines.append(f"  {condition}event.custom({js(r['json'])}).id({js(rid)})")
            continue
        elif r["type"] == "gtceu":
            # GregTech 的配方用它自己的构建器写；最终的配方编号形如 everlit:<机器>/<编号>
            inputs = ", ".join(js(x) for x in r["inputs"])
            outputs = ", ".join(js(x) for x in r["outputs"])
            lenses = "".join(f".notConsumable({js(x)})" for x in r.get("not_consumable", []))
            fluids = ""
            if r.get("fluid_inputs"):
                # 写法是“流体编号 毫桶数”，和 GregTech 的 KubeJS 接口收的字符串一样
                fluids = f".inputFluids({', '.join(js(spec) for spec in r['fluid_inputs'])})"
            products = ""
            if r.get("fluid_outputs"):
                stacks = [spec.rsplit(" ", 1) for spec in r["fluid_outputs"]]
                products = ".outputFluids(" + ", ".join(f"Fluid.of({js(fid)}, {int(n)})" for fid, n in stacks) + ")"
            lines.append(f"  {condition}event.recipes.gtceu.{r['machine']}({js(rid)}).itemInputs({inputs}){lenses}{fluids}"
                         f".itemOutputs({outputs}){products}.duration({int(r['duration'])}).EUt({int(r['eut'])})")
            continue
        else:
            raise ValueError(f"配方 {r['id']} 的 type 不认识：{r['type']}")
        if r.get("stage"):
            call += f".stage({js(r['stage'])})"
        for keep in r.get("keep", []):
            call += f".keepIngredient({js(keep)})"
        # 合成后在格子里留下的副产物：[原料, 换成的物品]
        for used, left in r.get("leave", []):
            call += f".replaceIngredient({js(used)}, {js(left)})"
        lines.append(f"  {condition}{call}.id({js(rid)})")
    lines.append("})")
    return "\n".join(lines) + "\n"


# ---------- 掉落 ----------

def build_loot(rows):
    """首领的必定掉落，在死亡事件里直接发放，不走战利品表。

    用实体上的标记保证同一只首领只发一次，防止某些模组重复触发死亡事件。
    不用 spawnAtLocation：它有两个重载，Rhino 分不清。
    """
    lines = [HEADER.format(source="design/sheets/loot.csv")]
    for row in rows:
        lines.append(f"// {row['note']}")
        lines.append(f"EntityEvents.death({js(row['entity'])}, function (event) {{")
        lines.append("  var entity = event.entity")
        if row["entity"] in ("iceandfire:fire_dragon", "iceandfire:ice_dragon", "iceandfire:lightning_dragon"):
            lines.append("  if (entity.isTame()) return")
        lines.append("  if (entity.persistentData.getBoolean('everlit_drop_done')) {")
        lines.append("    return")
        lines.append("  }")
        lines.append("  entity.persistentData.putBoolean('everlit_drop_done', true)")
        lines.append("  var extra = global.everlitExtraMark(event)")
        lines.append(f"  entity.block.popItem(Item.of({js(row['item'])}, {int(row['count'])} + extra))")
        lines.append("})\n")
    return "\n".join(lines).rstrip("\n") + "\n"


# ---------- 汇总 ----------

def pasture_criterion(spec):
    """用原版的繁殖、驯服、成功互动和装桶事件。产卵物种在交配时还没有子实体。"""
    entity = spec["entity"]
    kind = spec["kind"]
    subject = [{"condition": "minecraft:entity_properties", "entity": "this", "predicate": {"type": entity}}]
    if kind == "breed":
        targets = {"parents": ("parent", "partner"), "child": ("child",)}[spec["match"]]
        trigger, conditions = "bred_animals", {key: subject for key in targets}
    elif kind == "tame":
        trigger, conditions = "tame_animal", {"entity": subject}
    elif kind == "care":
        trigger = "player_interacted_with_entity"
        conditions = {"entity": subject, "item": {"items": [spec["item"]]}}
    elif kind == "bucket":
        trigger, conditions = "filled_bucket", {"item": {"items": [spec["item"]]}}
    else:
        raise ValueError(f"未知牧场任务 {kind}")
    return {"trigger": "minecraft:" + trigger, "conditions": conditions}


def outputs(root: Path):
    """返回 {相对路径: 字节内容}。贴图只在不存在时生成，所以不在这里。"""
    sheets = root / "design" / "sheets"
    items = read_csv(sheets / "items.csv")
    tags = read_csv(sheets / "tags.csv")
    recipes = tiered_recipes(sheets)
    kjs = "pack/kubejs"
    files = {}
    if items:
        files[f"{kjs}/startup_scripts/everlit_generated_registry.js"] = build_registry(items).encode("utf-8")
        extra = read_json(sheets / "lang_extra.json", {})
        zh_extra, en_extra = dict(extra.get("zh_cn", {})), dict(extra.get("en_us", {}))
        # 任务书的文字也放进语言文件：中文来自任务源表，英文来自 quests_en.json，缺的先用中文顶上
        quest_sheet = everlit_quests.load(root)
        if quest_sheet:
            quest_zh, quest_en, _ = everlit_quests.lang_entries(quest_sheet, read_json(sheets / "quests_en.json", {}))
            zh_extra.update(quest_zh)
            en_extra.update(quest_en)
        files[f"{kjs}/assets/{NAMESPACE}/lang/zh_cn.json"] = build_lang(items, "name_zh", zh_extra).encode("utf-8")
        files[f"{kjs}/assets/{NAMESPACE}/lang/en_us.json"] = build_lang(items, "name_en", en_extra).encode("utf-8")
    if tags:
        files[f"{kjs}/server_scripts/everlit_generated_tags.js"] = build_tags(tags).encode("utf-8")
    if recipes:
        files[f"{kjs}/server_scripts/everlit_generated_recipes.js"] = build_recipes(recipes).encode("utf-8")
    if (sheets / "loot_materials.csv").exists():
        source = "design/sheets/{reach_gates,loot_materials,homing,items,capability_gates}.csv"
        lines = [HEADER.format(source=source), "global.everlitLootLimits = {"]
        for key, chapter in loot_limits(sheets).items():
            lines.append(f"  {js(key)}: {chapter},")
        files[f"{kjs}/server_scripts/everlit_generated_loot_limits.js"] = "\n".join([*lines, "}", ""]).encode()
    gates = capability_gates(sheets)
    if gates:
        source = "design/sheets/capability_gates.csv"
        lines = [HEADER.format(source=source), "global.everlitCapabilities = {"]
        for rid, (number, *rule) in gates.items():
            lines.extend([f"  // {source} 第 {number} 行", f"  {js(rid)}: {js(rule)},"])
        files[f"{kjs}/server_scripts/everlit_generated_capabilities.js"] = "\n".join([*lines, "}", ""]).encode()
    if machine_tiers(sheets):
        files[f"{kjs}/server_scripts/everlit_generated_machines.js"] = machine_script(sheets)
    ore_rows = read_csv(sheets / "ore_adjustments.csv")
    if ore_rows:
        source = "design/sheets/ore_adjustments.csv"
        lines = [HEADER.format(source=source), "global.everlitOreAdjustments = {"]
        seen = set()
        for number, row in enumerate(ore_rows, 2):
            rid, kind, edits = row['id'], row['type'], json.loads(row['edits'])
            if rid in seen or not edits:
                raise ValueError(f"{source} 第 {number} 行重复或无修改")
            seen.add(rid)
            for path, change in edits.items():
                if (path.split('.')[0] not in {'result', 'results', 'output', 'outputs', 'bonus'}
                        or any(not (key.isalnum() and key not in ('constructor', 'prototype')) for key in path.split('.'))
                        or not isinstance(change, list) or len(change) != 2):
                    raise ValueError(f"{source} 第 {number} 行无效产出变更 {path}")
            lines.append(f"  // {source} 第 {number} 行")
            lines.append(f"  {js(rid)}: {js([kind, edits])},")
        lines.append("}")
        files[f"{kjs}/server_scripts/everlit_generated_ore.js"] = ("\n".join(lines) + "\n").encode("utf-8")
    rail = read_json(sheets / "rail_recipes.json", {})
    if rail:
        source = "design/sheets/rail_recipes.json"
        lines = [HEADER.format(source=source), "ServerEvents.recipes(function (event) {"]
        for ore, vein in rail["veins"].items():
            path = f"{kjs}/data/createoreexcavation/recipes/ore_vein_type/{ore}.json"
            files[path] = (json.dumps(vein, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        for ore in rail["closed"]:
            # 同时关闭探矿器看到的矿脉和钻机实际使用的配方。
            for kind in ("ore_vein_type", "drilling"):
                rid = f"createoreexcavation:{kind}/{ore}"
                lines.append(f"  event.remove({{ id: {js(rid)} }})")
        for rid in rail["disabled"]:
            lines.append(f"  event.remove({{ id: {js(rid)} }})")
        lines.append("})")
        files[f"{kjs}/server_scripts/everlit_rail_recipes.js"] = ("\n".join(lines) + "\n").encode("utf-8")
    loot = read_csv(sheets / "loot.csv")
    if loot:
        files[f"{kjs}/server_scripts/everlit_generated_loot.js"] = build_loot(loot).encode("utf-8")
        # Keep all hunt targets exempt even if a mod omits its own boss tag.
        exempt = sorted({r["entity"] for r in loot} | {"minecraft:ender_dragon", "minecraft:warden", "minecraft:wither"})
        optional = ["#forge:bosses", "#c:bosses", "#twilightforest:bosses", "#the_bumblezone:bosses"]
        values = exempt + [{"id": tag, "required": False} for tag in optional]
        files[f"{kjs}/data/everlit/tags/entity_types/danger_exempt.json"] = (
            json.dumps({"replace": False, "values": values}, indent=2) + "\n").encode("utf-8")
    quests = everlit_quests.load(root)
    if quests:
        for rel, text in everlit_quests.build(quests).items():
            files[rel] = text.encode("utf-8")
        for page, quest in everlit_quests.all_quests(quests):
            if page["group"] != "pasture":
                continue
            key = quest["key"].removeprefix("pasture_")
            data = {"criteria": {"record": pasture_criterion(quest["pasture"])}}
            path = f"{kjs}/data/everlit/advancements/pasture/{key}.json"
            files[path] = (json.dumps(data, indent=2) + "\n").encode()
        # 群系可跨维度复用。先按群系索引，再核对本项的维度和副手。
        surveys = {}
        for page, quest in everlit_quests.all_quests(quests):
            if page["group"] != "survey":
                continue
            key = quest["key"].removeprefix("survey_")
            biome = quest["survey"]["biome"]
            if biome in surveys:
                raise ValueError(f"重复勘察地点 {biome}")
            surveys[biome] = {"key": key, "dimension": quest["survey"]["dimension"], "sample": quest["icon"]}
            path = f"{kjs}/data/everlit/advancements/survey/{key}.json"
            criteria = {"criteria": {"record": {"trigger": "minecraft:impossible"}}}
            files[path] = (json.dumps(criteria, indent=2) + "\n").encode()
        if surveys:
            header = HEADER.format(source="design/sheets/quests.json (survey)")
            source = header + "global.everlitSurveys = " + json.dumps(surveys, indent=2) + "\n"
            files[f"{kjs}/server_scripts/everlit_generated_survey.js"] = source.encode("utf-8")
        # 食单以实际吃完为准，取得成品或学会配方都不算。
        for page, quest in everlit_quests.all_quests(quests):
            if page["group"] != "tasting":
                continue
            key = quest["key"].removeprefix("tasting_")
            item = {"items": [quest["icon"]]}
            criterion = {"trigger": "minecraft:consume_item", "conditions": {"item": item}}
            path = f"{kjs}/data/everlit/advancements/tasting/{key}.json"
            files[path] = (json.dumps({"criteria": {"taste": criterion}}, indent=2) + "\n").encode()
        # 同一作品可以有多种合成路径。只要取出其中一种配方的成品即可登记一次。
        for page, quest in everlit_quests.all_quests(quests):
            if page["group"] != "bench":
                continue
            key = quest["key"].removeprefix("bench_")
            criteria = {
                f"make_{n}": {"trigger": "minecraft:recipe_crafted", "conditions": {"recipe_id": rid}}
                for n, rid in enumerate(sorted(quest["bench"]["recipes"]))
            }
            data = {"criteria": criteria, "requirements": [list(criteria)]}
            path = f"{kjs}/data/everlit/advancements/bench/{key}.json"
            files[path] = (json.dumps(data, indent=2) + "\n").encode()
        # 按中心方块索引。交互时只需读取命中的一条巡检规则。
        panels = {}
        for page, quest in everlit_quests.all_quests(quests):
            if page["group"] != "inspection":
                continue
            key = quest["key"].removeprefix("inspection_")
            rule = dict(quest["inspection"])
            block = rule.pop("block")
            if block in panels:
                raise ValueError(f"重复巡检目标 {block}")
            panels[block] = {"key": key, **rule}
            path = f"{kjs}/data/everlit/advancements/inspection/{key}.json"
            criteria = {"criteria": {"record": {"trigger": "minecraft:impossible"}}}
            files[path] = (json.dumps(criteria, indent=2) + "\n").encode()
        if panels:
            header = HEADER.format(source="design/sheets/quests.json (inspection)")
            source = header + "global.everlitInspections = " + json.dumps(panels, indent=2) + "\n"
            files[f"{kjs}/server_scripts/everlit_generated_inspection.js"] = source.encode("utf-8")
        # 拍摄条件用 Exposure 的取景记录。机位和画面内实体是两种不同的判定。
        for page, quest in everlit_quests.all_quests(quests):
            if page["group"] != "album":
                continue
            key = quest["key"].removeprefix("album_")
            frame = {"trigger": "exposure:frame_exposed", "conditions": quest["album"]}
            path = f"{kjs}/data/everlit/advancements/album/{key}.json"
            files[path] = (json.dumps({"criteria": {"shot": frame}}, indent=2) + "\n").encode()
        for page in quests.get("dimension_atlas", []):
            dimension = page["dimension"]
            folder = f"{kjs}/data/everlit/advancements/atlas/{page['key']}"
            # location 也能让更新时已经在线路终点的玩家登记。返程必须真的离开。
            def location_test(**extra):
                return [{"condition": "minecraft:entity_properties", "entity": "this",
                         "predicate": {"location": {"dimension": dimension, **extra}}}]

            events = {
                "enter": ("minecraft:location", {"player": location_test()}),
                "leave": ("minecraft:changed_dimension", {"from": dimension}),
            }
            for site in page["sites"]:
                events[site["key"]] = ("minecraft:location", {"player": location_test(structure=site["id"])})
            for boss in page["bosses"]:
                events[boss["key"]] = ("minecraft:player_killed_entity", {
                    "player": location_test(),
                    "entity": {"type": boss["id"], "location": {"dimension": dimension}},
                })
            for key, (trigger, conditions) in events.items():
                spec = {"criteria": {"survey": {"trigger": trigger, "conditions": conditions}}}
                files[f"{folder}/{key}.json"] = (json.dumps(spec, indent=2) + "\n").encode("utf-8")
        if quests.get("hive_dimension"):
            for key, side in (("enter", "to"), ("leave", "from")):
                criteria = {"criteria": {"travel": {
                    "trigger": "minecraft:changed_dimension",
                    "conditions": {side: quests["hive_dimension"]},
                }}}
                path = f"{kjs}/data/everlit/advancements/hive/{key}.json"
                files[path] = (json.dumps(criteria, indent=2) + "\n").encode("utf-8")
        # A real fishing trigger distinguishes a catch from trading or picking up a fish.
        if quests.get("river_catch"):
            criteria = {"criteria": {"catch": {
                "trigger": "minecraft:fishing_rod_hooked",
                "conditions": {"item": {"items": quests["river_catch"]}},
            }}}
            path = f"{kjs}/data/everlit/advancements/harvest/river_catch.json"
            files[path] = (json.dumps(criteria, indent=2) + "\n").encode("utf-8")
        for section, field, group, name in (("quay", "inspections", "everlitQuays", "key"),
                                            ("rail", "rail_freight", "everlitRailFreight", "key"),
                                            ("freight", "freight", "everlitFreightRoutes", "key"),
                                            ("station", "stations", "everlitStations", "key"),
                                            ("crew", "crew", "everlitCrewRecords", "key"),
                                            ("exhibit", "exhibits", "everlitExhibits", "key"),
                                            ("dispatch", "dispatch", "everlitDispatchDesks", "guild")):
            entries = quests.get(field, [])
            if not entries:
                continue
            header = HEADER.format(source=f"design/sheets/quests.json ({field})")
            source = header + f"global.{group} = " + json.dumps(entries, indent=2) + "\n"
            if section == "dispatch":
                # Use existing stock receipts. Never add a claimable reward to a completed quest.
                pages = {p["key"]: {q["key"] for q in p["quests"]} for p in quests["chapters"]}
                stock = []
                for tier, bonus in enumerate((4, 6, 8, 10, 12, 14), 1):
                    page = "auto1" if tier == 1 else f"shift{tier}"
                    goals = {}
                    for desk in entries:
                        guild = desk["guild"]
                        key = f"{page}_{guild}_" + ("24" if tier == 1 else "stock")
                        if key not in pages[page]:
                            raise ValueError(f"Missing dispatch stock check: {key}")
                        goals[guild] = everlit_quests.object_id("quest", key)
                    stock.append({"chapter": everlit_quests.object_id("chapter", page),
                                  "goals": goals, "bonus": bonus})
                source += "global.everlitDispatchStock = " + json.dumps(stock, indent=2) + "\n"
            files[f"{kjs}/server_scripts/everlit_generated_{section}.js"] = source.encode("utf-8")
            keys = [entry[name] + suffix for entry in entries
                    for suffix in (("_load", "_land") if section == "freight" else ("",))]
            for key in keys:
                path = f"{kjs}/data/everlit/advancements/{section}/{key}.json"
                criteria = {"criteria": {"record": {"trigger": "minecraft:impossible"}}}
                files[path] = (json.dumps(criteria, indent=2) + "\n").encode("utf-8")
        # These optional contracts are stamped only by server-side interactions.
        optional_contracts = {"recovery", "salvage", "vigil", "oldtown"}
        for page in quests["chapters"]:
            if page["key"] not in optional_contracts:
                continue
            for goal in page["quests"]:
                if goal["tasks"] == [{"check": True}]:
                    continue  # 收尾的话只读一遍，没有凭据
                receipt = goal["tasks"][0]["advancement"]
                if not receipt.startswith("everlit:" + page["key"] + "/") or ".." in receipt:
                    raise ValueError("Invalid optional contract " + receipt)
                path = f"{kjs}/data/everlit/advancements/{receipt[8:]}.json"
                criteria = {"criteria": {"record": {"trigger": "minecraft:impossible"}}}
                files[path] = (json.dumps(criteria, indent=2) + "\n").encode("utf-8")
        receipts = [r["id"] for _, q in everlit_quests.all_quests(quests)
                    if not q.get("repeatable")
                    for r in everlit_quests._quest(q).get("rewards", []) if r.get("team_reward")]
        header = HEADER.format(source="design/sheets/quests.json (rewards)")
        source = header + "global.everlitOldSharedRewards = " + json.dumps(receipts, indent=2) + "\n"
        files[f"{kjs}/server_scripts/everlit_generated_receipts.js"] = source.encode("utf-8")
        # 旅人档替玩家记上一半的交差任务。只认单项上交，名字和数量改了也不会认错。
        tributes = {everlit_quests.object_id("quest", q["key"]): q["key"]
                    for _, q in everlit_quests.all_quests(quests) if "_tribute_" in q["key"]}
        for _, q in everlit_quests.all_quests(quests):
            if q["key"] in tributes.values() and (len(q["tasks"]) != 1 or "submit" not in q["tasks"][0]
                                                  or q["tasks"][0]["count"] % 2):
                raise ValueError("Tribute must be one even submit task: " + q["key"])
        header = HEADER.format(source="design/sheets/quests.json (tribute)")
        source = header + "global.everlitTributes = " + json.dumps(tributes, indent=2) + "\n"
        files[f"{kjs}/server_scripts/everlit_generated_tribute.js"] = source.encode("utf-8")
        work = quests.get("tower_work", [])
        if work:
            header = HEADER.format(source="design/sheets/quests.json (tower_work)")
            source = header + "global.everlitTowerWork = " + json.dumps(work, indent=2) + "\n"
            files[f"{kjs}/server_scripts/everlit_generated_work.js"] = source.encode("utf-8")
            mastery = sorted(reward["stage"] for _, q in everlit_quests.all_quests(quests)
                             for reward in q.get("rewards", [])
                             if reward.get("stage", "").startswith("everlit_master_"))
            if len(mastery) != 180 or len(set(mastery)) != len(mastery):
                raise ValueError("Each of the 180 mastery rewards needs its own stage")
            header = HEADER.format(source="design/sheets/quests.json (mastery)")
            source = header + "global.everlitMasteryStages = " + json.dumps(mastery, indent=2) + "\n"
            perks = quests.get("mastery_perks", {})
            nodes = [stage for row in perks.values() for stage in row]
            if (len(perks) != 36 or any(len(row) != 5 for row in perks.values()) or set(nodes) - set(mastery)
                    or len(nodes) != len(set(nodes))):
                raise ValueError("Each player bonus requires five distinct existing mastery stages")
            source += "global.everlitPerks = " + json.dumps(perks, indent=2) + "\n"
            # Only explicit fixed commissions and quest shop purchases pay a personal bonus.
            trades = {}
            for chapter, quest in everlit_quests.all_quests(quests):
                if chapter["key"] not in ("board", "shop") or not quest.get("repeatable"):
                    continue
                sale = chapter["key"] == "shop"
                item = quest["tasks" if sale else "rewards"][0]
                prefix = "everlit:guild_coin_"
                denomination = item["submit" if sale else "item"]
                if not denomination.startswith(prefix):
                    raise ValueError(f"Expected guild currency for {quest['key']}")
                trades[everlit_quests.object_id("quest", quest["key"])] = [
                    "refund" if sale else "commission", denomination[len(prefix):], item.get("count", 1)]
            source += "global.everlitPerkTrades = " + json.dumps(trades, indent=2) + "\n"
            files[f"{kjs}/server_scripts/everlit_generated_mastery.js"] = source.encode("utf-8")
        if orders := quests.get("weekly_orders"):
            ids = {"board": everlit_quests.object_id("quest", "board_intro")}
            for guild in orders["pools"]:
                ids[guild] = [everlit_quests.object_id("quest", f"{guild}{n if n > 1 else ''}_kindling")
                              for n in range(1, 8)]
            goals = {ids["board"]} | {goal for g in orders["pools"] for goal in ids[g]}
            pages = {everlit_quests.object_id("quest", q["key"]): everlit_quests.object_id("chapter", page["key"])
                     for page in everlit_quests.chapter_pages(quests) for q in page["quests"]
                     if everlit_quests.object_id("quest", q["key"]) in goals}
            if set(pages) != goals:
                raise ValueError("Missing weekly order prerequisite")
            data = dict(orders, goals=ids, pages=pages, guilds=list(orders["pools"]))
            source = HEADER.format(source="design/sheets/quests.json (weekly_orders)")
            source += "global.everlitWeekly = " + json.dumps(data, indent=2) + "\n"
            files[f"{kjs}/server_scripts/everlit_generated_weekly.js"] = source.encode("utf-8")
        leaves = quests.get("leaves", [])
        if leaves:
            lines = [HEADER.format(source="design/sheets/quests.json (leaves)"),
                     "global.everlitLeaves = " + json.dumps(leaves, indent=2),
                     "LootJS.modifiers(function (event) {"]
            for leaf in leaves:
                lines.append(f"  event.addLootTableModifier({js(leaf['table'])}).addLoot({js(leaf['item'])})")
            lines.append("})")
            files[f"{kjs}/server_scripts/everlit_generated_leaves.js"] = ("\n".join(lines) + "\n").encode()
        sites = quests.get("harbor", [])
        if sites:
            header = HEADER.format(source="design/sheets/quests.json (harbor)")
            source = header + "global.everlitHarborSites = " + json.dumps(sites, indent=2) + "\n"
            files[f"{kjs}/server_scripts/everlit_generated_harbor.js"] = source.encode("utf-8")
            for site in sites:
                for step in ("open", "first", "round"):
                    path = f"{kjs}/data/everlit/advancements/harbor/{site['id']}_{step}.json"
                    criteria = {"criteria": {"record": {"trigger": "minecraft:impossible"}}}
                    files[path] = (json.dumps(criteria, indent=2) + "\n").encode("utf-8")
    return files


def texture_path(root: Path, row):
    folder = "block" if row["kind"] == "block" else "item"
    return root / "pack" / "kubejs" / "assets" / NAMESPACE / "textures" / folder / f"{row['id']}.png"


def run(root: Path) -> int:
    written = 0
    for rel, data in outputs(root).items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        if not path.exists() or path.read_bytes() != data:
            path.write_bytes(data)
            written += 1
            print(f"gen: 写入 {rel}")
    for row in read_csv(root / "design" / "sheets" / "items.csv"):
        path = texture_path(root, row)
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(placeholder_texture(row["kind"], row["color"] or "888888"))
            written += 1
            print(f"gen: 占位贴图 {path.relative_to(root).as_posix()}")
    print(f"gen: 共写入 {written} 个文件")
    return 0
