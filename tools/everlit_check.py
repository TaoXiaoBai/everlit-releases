"""仓库校验。每条规则一个函数，返回 (级别, 编号, 说明) 列表；任何 FAIL 都让退出码为 1。

规则编号：
  S-01 目录结构
  M-01 模组清单格式
  I-01 自定义物品表格式
  I-02 每个自定义物品都有正式贴图
  R-01 配方引用的每个 ID 都在注册表快照或自定义物品表里
  R-02 配方编号唯一，输出是存在的物品
  T-01 标签成员都存在
  L-01 掉落表里的实体和物品都存在
  H-01 配方归位：homing.csv 里的锚点件都有一条带上一章工艺核心的配方；魔法类另带任意行会的上一阶火种（D-55）
  S-03 规模：总览文档的当前数字与源表及模组文件一致
  S-02 版本：pack.toml 里的版本有发布说明，README 写的是同一个版本
  Q-01 任务书：章节和任务的 key、文件名不重复
  Q-02 任务书：每个任务有标题、说明、完成条件，写法认得
  Q-03 任务书：同一章里的任务在画面上不重叠
  Q-04 任务书：前置都存在，不成环，只有一个起点
  Q-05 任务书：用到的物品和标签都存在
  Q-09 任务书：已登记的产量文字与配方一致
  Q-06 任务书：文字依赖的模组做法都列在 facts 里，引用的物品存在
  G-01 生成物与源表一致
"""
import csv
import json
import re
from pathlib import Path

import everlit_gen
import everlit_quests
import status_counts

ID_RE = re.compile(r"^[a-z0-9_]+$")
RL_RE = re.compile(r"^[a-z0-9_.-]+:[a-z0-9_./-]+$")
NS = everlit_gen.NAMESPACE


def _csv(path: Path):
    return everlit_gen.read_csv(path)


def rule_structure(root: Path):
    out = []
    for rel in ("pack", "design/sheets", "docs", "tools", "registry-snapshot"):
        if not (root / rel).is_dir():
            out.append(("FAIL", "S-01", f"缺少目录 {rel}"))
    return out


def rule_version(root: Path):
    """pack.toml 的版本、发布说明、README 三处要对得上。"""
    match = re.search(r'^version\s*=\s*"([^"]+)"', (root / "pack" / "pack.toml").read_text(encoding="utf-8"), re.M)
    if not match:
        return [("FAIL", "S-02", "pack/pack.toml 里读不到 version")]
    version, out = match.group(1), []
    if not (root / "docs" / "releases" / f"{version}.md").exists():
        out.append(("FAIL", "S-02", f"pack.toml 的版本是 {version}，但没有 docs/releases/{version}.md"))
    readme = root / "README.md"
    if readme.exists() and f"`{version}`" not in readme.read_text(encoding="utf-8"):
        out.append(("FAIL", "S-02", f"pack.toml 的版本是 {version}，README 的状态表里写的不是它"))
    return out


def rule_status_counts(root: Path):
    return [("FAIL", "S-03", message) for message in status_counts.errors(root)]


def rule_mods(root: Path):
    out = []
    path = root / "design" / "sheets" / "mods.csv"
    if not path.exists():
        return [("WARN", "M-01", "还没有 design/sheets/mods.csv")]
    with path.open(encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh)
        need = {"slug", "source", "group", "since", "name"}
        if not need.issubset(reader.fieldnames or []):
            return [("FAIL", "M-01", f"mods.csv 缺少列：{sorted(need - set(reader.fieldnames or []))}")]
        seen = set()
        for n, row in enumerate(reader, start=2):
            key = (row["source"], row["slug"])
            if row["source"] not in ("mr", "cf"):
                out.append(("FAIL", "M-01", f"mods.csv 第 {n} 行 source 只能是 mr 或 cf"))
            if not row["slug"] or not row["group"] or not row["since"]:
                out.append(("FAIL", "M-01", f"mods.csv 第 {n} 行 slug、group、since 不能为空"))
            if key in seen:
                out.append(("FAIL", "M-01", f"mods.csv 第 {n} 行与前面重复：{row['slug']}"))
            seen.add(key)
    return out


def _items(root: Path):
    return _csv(root / "design" / "sheets" / "items.csv")


def rule_items(root: Path):
    out, seen = [], set()
    for n, row in enumerate(_items(root), start=2):
        if not ID_RE.match(row["id"]):
            out.append(("FAIL", "I-01", f"items.csv 第 {n} 行 id 只能用小写字母、数字、下划线：{row['id']}"))
        if row["id"] in seen:
            out.append(("FAIL", "I-01", f"items.csv 第 {n} 行 id 重复：{row['id']}"))
        seen.add(row["id"])
        if row["kind"] not in ("item", "block"):
            out.append(("FAIL", "I-01", f"items.csv 第 {n} 行 kind 只能是 item 或 block"))
        if not row["name_zh"]:
            out.append(("FAIL", "I-01", f"items.csv 第 {n} 行缺中文名"))
        if not row["name_en"]:
            out.append(("WARN", "I-01", f"items.csv 第 {n} 行缺英文名（0.x 允许）"))
        if row["color"] and not re.fullmatch(r"[0-9a-fA-F]{6}", row["color"]):
            out.append(("FAIL", "I-01", f"items.csv 第 {n} 行 color 要写成六位十六进制"))
    return out


def rule_textures(root: Path):
    out = []
    for row in _items(root):
        path = everlit_gen.texture_path(root, row)
        if not path.exists():
            out.append(("FAIL", "I-02", f"缺贴图 {path.relative_to(root).as_posix()}，运行 tools/everlit_textures.py"))
            continue
        color = row["color"] or "888888"
        if re.fullmatch("[0-9a-fA-F]{6}", color) and path.read_bytes() == everlit_gen.placeholder_texture(row["kind"], color):
            out.append(("FAIL", "I-02", f"{row['id']} 仍是占位图，请在 tools/everlit_textures.py 补齐画法"))
    return out


def _known_items(root: Path):
    known = {f"{NS}:{row['id']}" for row in _items(root)}
    snap = root / "registry-snapshot" / "items.json"
    have_snapshot = snap.exists()
    if have_snapshot:
        known.update(json.loads(snap.read_text(encoding="utf-8")).get("ids", []))
        # 新工坊只补充公开试装里本批任务实际引用的物品。专服仍逐项检查真实注册结果。
        extra = root / "design/sheets/workshop_items.json"
        if extra.is_file():
            known.update(json.loads(extra.read_text(encoding="utf-8")))
        machine_items = root / "design/sheets/machine_items.json"
        if machine_items.exists():
            known.update(json.loads(machine_items.read_text(encoding="utf-8")))
    return known, have_snapshot


def _snapshot_ids(root: Path, name: str):
    path = root / "registry-snapshot" / f"{name}.json"
    return json.loads(path.read_text(encoding="utf-8")).get("ids", []) if path.exists() else []


def _recipe_refs(recipe):
    """返回这条配方引用的全部物品或标签字符串。"""
    refs = []
    if recipe["type"] == "shaped":
        refs += list(recipe.get("key", {}).values())
    elif recipe["type"] == "shapeless":
        refs += everlit_gen.expand(recipe.get("ingredients", []))
    elif recipe["type"] == "gtceu":
        refs += everlit_gen.expand(recipe.get("inputs", []) + recipe.get("outputs", []))
    refs += recipe.get("keep", [])
    for pair in recipe.get("leave", []):
        refs += list(pair)
    refs += recipe.get("refs", [])  # custom 类型的配方在这里手工列出用到的 ID
    return refs


def rule_recipes(root: Path):
    out = []
    recipes = everlit_gen.read_json(root / "design" / "sheets" / "recipes.json", [])
    if not recipes:
        return out
    known, have_snapshot = _known_items(root)
    recipe_types = set(_snapshot_ids(root, "recipe_types"))
    declared_tags = {row["tag"] for row in _csv(root / "design" / "sheets" / "tags.csv")}
    fluids = set(_snapshot_ids(root, "fluids"))
    if not have_snapshot:
        out.append(("WARN", "R-01", "没有 registry-snapshot/items.json，无法核对配方里的 ID"))
    seen = set()
    for r in recipes:
        rid = r.get("id", "?")
        if rid in seen:
            out.append(("FAIL", "R-02", f"配方编号重复：{rid}"))
        seen.add(rid)
        if not ID_RE.match(rid):
            out.append(("FAIL", "R-02", f"配方编号只能用小写字母、数字、下划线：{rid}"))
        if r.get("type") not in ("shaped", "shapeless", "custom", "gtceu"):
            out.append(("FAIL", "R-02", f"配方 {rid} 的 type 不认识：{r.get('type')}"))
            continue
        if not r.get("source"):
            out.append(("FAIL", "R-02", f"配方 {rid} 没写 source（来自设计文档的哪一节）"))
        if r["type"] == "shaped":
            used = set("".join(r.get("pattern", []))) - {" "}
            missing = used - set(r.get("key", {}))
            if missing:
                out.append(("FAIL", "R-02", f"配方 {rid} 的图样用了没有定义的字母：{sorted(missing)}"))
        if r["type"] == "custom" and "refs" not in r:
            out.append(("FAIL", "R-02", f"配方 {rid} 是 custom 类型，必须用 refs 列出它用到的全部 ID"))
        refs = _recipe_refs(r) + ([r["output"]] if r.get("output") else [])
        if r["type"] == "gtceu":
            for field in ("machine", "inputs", "outputs", "duration", "eut"):
                if field not in r:
                    out.append(("FAIL", "R-02", f"配方 {rid} 是 gtceu 类型，缺少 {field}"))
            if f"gtceu:{r.get('machine')}" not in recipe_types:
                out.append(("FAIL", "R-01", f"配方 {rid} 的机器 gtceu:{r.get('machine')} 不在配方类型快照里"))
            for field in ("fluid_inputs", "fluid_outputs"):
                specs = r.get(field, [])
                if not isinstance(specs, list):
                    out.append(("FAIL", "R-02", f"配方 {rid} 的 {field} 必须是列表"))
                    continue
                seen_fluids = set()
                for spec in specs:
                    parts = spec.split(" ") if isinstance(spec, str) else []
                    if len(parts) != 2 or not RL_RE.fullmatch(parts[0]) or not re.fullmatch("[1-9][0-9]*", parts[1]):
                        out.append(("FAIL", "R-02", f"配方 {rid} 的 {field} 应为流体编号和正整数毫桶数，收到 {spec!r}"))
                        continue
                    if fluids and parts[0] not in fluids:
                        out.append(("FAIL", "R-01", f"配方 {rid} 用的流体 {parts[0]} 不在注册表快照里"))
                    if parts[0] in seen_fluids:
                        out.append(("FAIL", "R-02", f"配方 {rid} 的 {field} 重复列出 {parts[0]}"))
                    seen_fluids.add(parts[0])
            reusable = r.get("not_consumable", [])
            if not isinstance(reusable, list) or not all(isinstance(x, str) and RL_RE.fullmatch(x) for x in reusable):
                out.append(("FAIL", "R-02", f"配方 {rid} 的 not_consumable 应逐件列出不消耗的物品编号"))
            elif len(reusable) != len(set(reusable)) or set(reusable).intersection(refs):
                out.append(("FAIL", "R-02", f"配方 {rid} 的不消耗物品重复或与消耗项、产物重叠"))
            else:
                refs.extend(reusable)
        else:
            for field in ("fluid_inputs", "fluid_outputs", "not_consumable"):
                if field in r:
                    out.append(("FAIL", "R-02", f"配方 {rid} 不是 gtceu 类型，不能写 {field}"))
        for old_id in r.get("replaces", []):
            if not isinstance(old_id, str) or not RL_RE.match(old_id):
                out.append(("FAIL", "R-02", f"配方 {rid} 的 replaces 里有写法不对的配方编号：{old_id!r}"))
            elif old_id.startswith("everlit:"):
                out.append(("FAIL", "R-02", f"配方 {rid} 的 replaces 指向了本包自己的配方：{old_id}"))
        for kept in r.get("test_remains", []):
            if have_snapshot and kept not in known:
                out.append(("FAIL", "R-01", f"配方 {rid} 的 test_remains 里的 {kept} 不在注册表快照里"))
        if r.get("leave") and r["type"] not in ("shaped", "shapeless"):
            out.append(("FAIL", "R-02", f"配方 {rid} 不是工作台配方，不能写 leave"))
        for pair in r.get("leave", []):
            if not (isinstance(pair, list) and len(pair) == 2):
                out.append(("FAIL", "R-02", f"配方 {rid} 的 leave 每项要写成 [原料, 留下的物品]：{pair!r}"))
            elif pair[1] not in r.get("test_remains", []):
                out.append(("FAIL", "R-02", f"配方 {rid} 合成后会留下 {pair[1]}，test_remains 里要写上它"))
        if r.get("test_remains") and r["type"] not in ("shaped", "shapeless"):
            out.append(("FAIL", "R-02", f"配方 {rid} 不是工作台配方，不能写 test_remains"))
        for ref in refs:
            if ref.startswith("#"):
                tag = ref[1:]
                # 本包自己的标签必须在 tags.csv 里声明。别的模组的标签这里查不了，由启动测试里的实际合成来验证。
                if tag.startswith("everlit:") and tag not in declared_tags:
                    out.append(("FAIL", "T-01", f"配方 {rid} 用了没有声明的标签 {ref}"))
                continue
            if not RL_RE.match(ref):
                out.append(("FAIL", "R-01", f"配方 {rid} 里的 ID 写法不对：{ref!r}"))
            elif have_snapshot and ref not in known:
                out.append(("FAIL", "R-01", f"配方 {rid} 引用的 {ref} 不在注册表快照里，也不是自定义物品"))
    return out


def rule_tags(root: Path):
    out = []
    known, have_snapshot = _known_items(root)
    for n, row in enumerate(_csv(root / "design" / "sheets" / "tags.csv"), start=2):
        if row["kind"] not in ("item", "block"):
            out.append(("FAIL", "T-01", f"tags.csv 第 {n} 行 kind 只能是 item 或 block"))
        if not RL_RE.match(row["tag"]):
            out.append(("FAIL", "T-01", f"tags.csv 第 {n} 行 tag 写法不对：{row['tag']}"))
        for member in [m.strip() for m in row["members"].split(";") if m.strip()]:
            if member.startswith("#"):
                continue
            if have_snapshot and row["kind"] == "item" and member not in known:
                out.append(("FAIL", "T-01", f"tags.csv 第 {n} 行的成员 {member} 不在注册表快照里，也不是自定义物品"))
    return out


def rule_loot(root: Path):
    out = []
    rows = _csv(root / "design" / "sheets" / "loot.csv")
    if not rows:
        return out
    known, have_snapshot = _known_items(root)
    entities = set(_snapshot_ids(root, "entity_types"))
    structures = set(_snapshot_ids(root, "structures"))
    for n, row in enumerate(rows, start=2):
        if have_snapshot and row["entity"] not in entities:
            out.append(("FAIL", "L-01", f"loot.csv 第 {n} 行的实体 {row['entity']} 不在注册表快照里"))
        if have_snapshot and row["item"] not in known:
            out.append(("FAIL", "L-01", f"loot.csv 第 {n} 行的物品 {row['item']} 不在注册表快照里，也不是自定义物品"))
        if not row["count"].isdigit() or int(row["count"]) < 1:
            out.append(("FAIL", "L-01", f"loot.csv 第 {n} 行的数量要是正整数"))
        if not row["note"]:
            out.append(("FAIL", "L-01", f"loot.csv 第 {n} 行没写 note（来自设计文档的哪一节）"))
        structure, dimension = row.get("structure", ""), row.get("dimension", "")
        if structure and structures and structure not in structures:
            out.append(("FAIL", "L-01", f"loot.csv 第 {n} 行的结构 {structure} 不在注册表快照里"))
        if bool(structure) != bool(dimension):
            out.append(("FAIL", "L-01", f"loot.csv 第 {n} 行：结构和维度要么都写，要么都不写"))
        if dimension and not RL_RE.match(dimension):
            out.append(("FAIL", "L-01", f"loot.csv 第 {n} 行的维度写法不对：{dimension!r}"))
        if not row.get("chapter", "").isdigit():
            out.append(("FAIL", "L-01", f"loot.csv 第 {n} 行没写 chapter（第几章的首领）"))
    return out


def rule_homing(root: Path):
    out = []
    rows = _csv(root / "design" / "sheets" / "homing.csv")
    if not rows:
        return out
    known, have_snapshot = _known_items(root)
    recipes = everlit_gen.read_json(root / "design" / "sheets" / "recipes.json", [])
    by_output = {}
    for r in recipes:
        outputs = [r.get("output")] if r.get("output") else [o.split("x ", 1)[-1] for o in r.get("outputs", [])]
        for o in outputs:
            by_output.setdefault(o, []).append(r)
    for n, row in enumerate(rows, start=2):
        item, category = row["item"], row["category"]
        if category not in ("锚点件", "机器", "工具", "不归位"):
            out.append(("FAIL", "H-01", f"homing.csv 第 {n} 行的 category 只能是 锚点件、机器、工具、不归位"))
            continue
        if have_snapshot and item not in known:
            out.append(("FAIL", "H-01", f"homing.csv 第 {n} 行的物品 {item} 不在注册表快照里"))
        if not row["chapter"].isdigit():
            out.append(("FAIL", "H-01", f"homing.csv 第 {n} 行的 chapter 要是数字"))
            continue
        chapter = int(row["chapter"])
        if category != "锚点件" or chapter < 2:
            continue
        core = f"everlit:tech_core_ch{chapter - 1}"
        rune = f"#everlit:kindling_t{chapter - 1}"  # 2.0：任意行会的上一阶火种，不再要求符文火种
        found = by_output.get(item, [])
        if not found:
            out.append(("FAIL", "H-01", f"homing.csv 第 {n} 行：{item} 是锚点件，但 recipes.json 里没有产出它的配方"))
            continue
        for r in found:
            refs = _recipe_refs(r)
            if core not in refs:
                out.append(("FAIL", "H-01", f"配方 {r['id']} 产出锚点件 {item}，但原料里没有 {core}"))
            if row.get("magic", "").strip() == "是" and rune not in refs:
                out.append(("FAIL", "H-01", f"配方 {r['id']} 产出魔法类锚点件 {item}，但原料里没有任意行会的上一阶火种 {rune}"))
            if not r.get("replaces"):
                out.append(("FAIL", "H-01", f"配方 {r['id']} 产出锚点件 {item}，但没有用 replaces 写明它替换了原来的哪条配方"))
    return out


def rule_quests(root: Path):
    sheet = everlit_quests.load(root)
    if not sheet:
        return [("WARN", "Q-01", "还没有 design/sheets/quests.json")]
    known, have_snapshot = _known_items(root)
    own_tags = {row["tag"] for row in _csv(root / "design" / "sheets" / "tags.csv") if row["kind"] == "item"}
    english_path = root / "design" / "sheets" / "quests_en.json"
    english = json.loads(english_path.read_text(encoding="utf-8")) if english_path.exists() else {}
    errors = everlit_quests.validate(sheet, known, have_snapshot, own_tags, english, _known_advancements(root))
    recipes = everlit_gen.read_json(root / "design" / "sheets" / "recipes.json", [])
    return errors + everlit_quests.validate_yields(sheet, recipes)


def _known_advancements(root: Path):
    """进度编号：注册表快照里的，加上 pack/kubejs/data/<命名空间>/advancements 下自己写的。没有快照就不查（返回 None）。"""
    snap = root / "registry-snapshot" / "advancements.json"
    if not snap.exists():
        return None
    known = set(json.loads(snap.read_text(encoding="utf-8")).get("ids", []))
    data = root / "pack" / "kubejs" / "data"
    for f in data.glob("*/advancements/**/*.json"):
        ns = f.relative_to(data).parts[0]
        known.add(f"{ns}:" + f.relative_to(data / ns / "advancements").with_suffix("").as_posix())
    return known


def rule_generated(root: Path):
    out = []
    for rel, data in everlit_gen.outputs(root).items():
        path = root / rel
        if not path.exists():
            out.append(("FAIL", "G-01", f"缺少生成文件 {rel}，运行 python tools/run.py gen"))
        elif path.read_bytes() != data:
            out.append(("FAIL", "G-01", f"{rel} 与源表不一致，运行 python tools/run.py gen"))
    return out


RULES = [rule_structure, rule_version, rule_status_counts, rule_mods, rule_items, rule_textures, rule_recipes, rule_tags, rule_loot, rule_homing, rule_quests, rule_generated]


def run(root: Path) -> int:
    problems = []
    for rule in RULES:
        problems.extend(rule(root))
    fails = [p for p in problems if p[0] == "FAIL"]
    for level, code, msg in problems:
        print(f"{level} {code} {msg}")
    print(f"check: {len(fails)} 个失败, {len(problems) - len(fails)} 个警告")
    return 1 if fails else 0
