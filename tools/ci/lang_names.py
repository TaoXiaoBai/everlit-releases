#!/usr/bin/env python3
"""从模组文件里取出任务书用到的物品在游戏里的中文名。

用法: python tools/ci/lang_names.py <mods 目录> <输出 JSON>
任务书的文字里会提到物品的名字。名字要和玩家在游戏里看到的一致，所以从各模组自带的
zh_cn 语言文件里取。有些模组的名字是拼出来的（例如 GregTech 的“青铜”加“板”），语言文件里
没有现成的条目，这类物品记为 null，要靠人对照。
"""
import io
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import everlit_quests  # noqa: E402


def main(mods_dir: Path, out_path: Path) -> int:
    sheet = everlit_quests.load(ROOT)
    wanted = set()
    if sheet:
        wanted = {ref for _, ref in everlit_quests.item_refs(sheet) if not ref.startswith("#")}
        wanted.update(everlit_quests.trace_items(sheet))
    # 配方和归位表里提到的别的模组的物品，文档里也要写名字
    import everlit_gen  # noqa: E402
    for recipe in everlit_gen.read_json(ROOT / "design" / "sheets" / "recipes.json", []):
        if recipe["type"] == "shaped":
            refs = list(recipe["key"].values())
        elif recipe["type"] == "shapeless":
            refs = everlit_gen.expand(recipe["ingredients"])
        elif recipe["type"] == "gtceu":
            refs = [r.split(" ")[-1] for r in recipe["inputs"]]
        else:
            refs = recipe.get("refs", [])
        wanted.update(r for r in refs if not r.startswith("#"))
        if "output" in recipe:
            wanted.add(recipe["output"])
    homing = ROOT / "design" / "sheets" / "homing.csv"
    if homing.exists():
        wanted.update(row["item"] for row in everlit_gen.read_csv(homing))
    # 首领的名字也要对：从掉落表里取
    entities = {row["entity"] for row in everlit_gen.read_csv(ROOT / "design" / "sheets" / "loot.csv")}
    lang = {}
    english = {}
    # 记录矿物注入项及手册链接标识符，供跨版本复查，不复制书页、资源或模组文件。
    import re
    features, links, entries = {}, {}, []
    def read_jar(zf, label, depth=0):
        for name in zf.namelist():
            if name.startswith("data/") and "/forge/biome_modifier/" in name and name.endswith(".json"):
                data = zf.read(name).decode(errors="replace")
                if re.search("ore|tin|lead|silver|nickel|zinc|copper", name + data):
                    features[name] = re.findall(r'"([a-z_]+:[a-z_/0-9.-]+)"', data)
            if name.startswith("data/occultism/") and "modonomicon" in name and name.endswith(".json"):
                entries.append(name)
            if name.startswith("assets/") and name.endswith(("/lang/zh_cn.json", "/lang/en_us.json")):
                try:
                    target = lang if name.endswith("zh_cn.json") else english
                    strings = json.loads(zf.read(name).decode("utf-8", errors="replace"), strict=False)
                    target.update(strings)
                    if name.startswith("assets/occultism/"):
                        for key, value in strings.items():
                            ids = re.findall(r'[a-z_]+/[a-z_0-9]+', str(value))
                            if ids:
                                links[name + ":" + key] = ids
                except Exception as exc:  # noqa: BLE001
                    print(f"读不了 {label}:{name}: {exc}")
            elif name.startswith("META-INF/jarjar/") and name.endswith(".jar") and depth < 2:
                # 有的模组把自己的一部分打成小包放在里面（例如 Thermal 的核心部分），语言文件在小包里
                try:
                    with zipfile.ZipFile(io.BytesIO(zf.read(name))) as inner:
                        read_jar(inner, f"{label}!{name}", depth + 1)
                except zipfile.BadZipFile:
                    print(f"不是压缩包：{label}!{name}")

    for jar in sorted(mods_dir.glob("*.jar")):
        try:
            with zipfile.ZipFile(jar) as zf:
                read_jar(zf, jar.name)
        except zipfile.BadZipFile:
            print(f"不是压缩包：{jar.name}")
    out_path.with_name('field_data.json').write_text(json.dumps(
        dict(features=features, links=links, entries=entries), sort_keys=True), encoding='utf-8')
    # KubeJS 的资源在客户端覆盖模组默认名称。和实际分发的语言文件一起核对。
    for translation in sorted((ROOT / "pack/kubejs/assets").glob("*/lang/zh_cn.json")):
        lang.update(json.loads(translation.read_text(encoding="utf-8")))
    names = {}
    for ref in sorted(wanted):
        ns, _, path = ref.partition(":")
        if ns in ("minecraft", "everlit"):
            continue
        key = path.replace("/", ".")
        names[ref] = lang.get(f"item.{ns}.{key}") or lang.get(f"block.{ns}.{key}")
    for ref in sorted(entities):
        ns, _, path = ref.partition(":")
        names[ref] = lang.get(f"entity.{ns}.{path}")
    out_path.write_text(json.dumps(names, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    # 另外：recipe_dump.json 里点名的模组，把它们全部物品、方块、实体的中文名各导出一份，写文档和任务时查
    dump_file = ROOT / "design" / "sheets" / "recipe_dump.json"
    if dump_file.exists():
        namespaces = set(json.loads(dump_file.read_text(encoding="utf-8")).get("namespaces", []))
        everything = {}
        for key, value in lang.items():
            parts = key.split(".")
            if len(parts) == 3 and parts[0] in ("item", "block", "entity") and parts[1] in namespaces:
                everything[f"{parts[0]}:{parts[1]}:{parts[2]}"] = value
        (out_path.parent / "names_all.json").write_text(json.dumps(everything, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
        print(f"lang_names: 另外导出 {len(everything)} 个名字到 names_all.json")
        # 中文名和英文名成对导出：写英文任务文字时，物品的英文名照这里的写，不凭印象翻
        pairs = {}
        for key, value in lang.items():
            parts = key.split(".")
            if len(parts) == 3 and parts[0] in ("item", "block", "entity") and key in english:
                pairs[f"{parts[0]}:{parts[1]}:{parts[2]}"] = [value, english[key]]
        (out_path.parent / "names_pairs.json").write_text(json.dumps(pairs, ensure_ascii=False, indent=0, sort_keys=True) + "\n", encoding="utf-8")
        print(f"lang_names: 中英文成对的名字 {len(pairs)} 个，写到 names_pairs.json")
        # 模组没带中文的，游戏里显示的是英文。把这些另存一份：写任务时要照玩家实际看到的名字写。
        untranslated = {}
        for key, value in english.items():
            parts = key.split(".")
            if len(parts) == 3 and parts[0] in ("item", "block", "entity") and parts[1] in namespaces and key not in lang:
                untranslated[f"{parts[0]}:{parts[1]}:{parts[2]}"] = value
        (out_path.parent / "names_english_only.json").write_text(json.dumps(untranslated, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
        by_mod = {}
        for key in untranslated:
            by_mod[key.split(":")[1]] = by_mod.get(key.split(":")[1], 0) + 1
        print(f"lang_names: 没有中文、游戏里显示英文的名字 {len(untranslated)} 个：{by_mod}")
    missing = [k for k, v in names.items() if v is None]
    print(f"lang_names: {len(names)} 个物品，{len(missing)} 个在语言文件里没有现成的名字")
    return 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1]), Path(sys.argv[2])))
