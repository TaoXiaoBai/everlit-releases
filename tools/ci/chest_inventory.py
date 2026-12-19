"""对照实际专服模组的原始箱表和 Forge 导出的物品标签，输出需要按开箱维度复核的物品。"""
import argparse
import csv
import gzip
import json
import re
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from everlit_gen import loot_limits


def canonical(name):
    return name if ":" in name else "minecraft:" + name


def entries(node):
    if isinstance(node, list):
        for element in node:
            yield from entries(element)
    elif isinstance(node, dict):
        kind = node.get("type", "").split(":")[-1]
        if kind in ("item", "loot_table", "tag") and "name" in node:
            yield kind, canonical(node["name"])
        for element in node.values():
            yield from entries(element)


def load(server):
    tables, candidates, references = defaultdict(set), set(), defaultdict(set)
    jars = sorted((server / "mods").glob("*.jar"))
    vanilla = sorted((server / "libraries/net/minecraft/server").glob("*/*-extra.jar"))
    if not jars or len(vanilla) != 1:
        raise ValueError("需要已安装模组与唯一原版 server-extra.jar 的专服目录")
    for jar in vanilla + jars:
        with zipfile.ZipFile(jar) as archive:
            for name in archive.namelist():
                match = re.fullmatch(r"data/([^/]+)/loot_tables/(.*)\.json", name)
                if match:
                    table = match[1] + ":" + match[2]
                    data = json.loads(archive.read(name))
                    if not isinstance(data, dict):
                        continue
                    tables[table].update(entries(data))
                    if data.get("type") in ("chest", "minecraft:chest") or re.search("[:/]chests?/", table):
                        candidates.add(table)
                elif "/structures/" in name and name.endswith(".nbt"):
                    raw = archive.read(name)
                    if raw.startswith(b"\x1f\x8b"):
                        raw = gzip.decompress(raw)
                    for table in re.findall(rb"[a-z0-9_.-]+:chests?/[a-z0-9_./-]+", raw):
                        references[table.decode()].add(name)
    return tables, candidates | (tables.keys() & references.keys()), references


def contents(table, tables, tags, unresolved):
    pending, seen, items = [table], set(), set()
    while pending:
        name = pending.pop()
        if name in seen:
            continue
        seen.add(name)
        if name not in tables:
            unresolved.add(("table", name))
        for kind, entry in tables.get(name, []):
            if kind == "loot_table":
                pending.append(entry)
            elif kind == "tag":
                if entry not in tags:
                    unresolved.add(("tag", entry))
                items.update(tags.get(entry, []))
            else:
                items.add(entry)
    return items


def audit(server, tag_file, output):
    limits = loot_limits(Path(__file__).resolve().parents[2] / "design/sheets")
    tags = json.loads(tag_file.read_text(encoding="utf-8"))["items"]
    tables, candidates, references = load(server)
    unresolved, flagged, unique = set(), set(), set()
    with output.open("w", encoding="utf-8", newline="") as target:
        writer = csv.writer(target, lineterminator="\n")
        writer.writerow(("table", "item", "from_chapter", "structure_references"))
        for table in sorted(candidates):
            for item in sorted(contents(table, tables, tags, unresolved)):
                chapter = max(limits.get(item, 1), limits.get(item.split(":")[0] + ":*", 1))
                if chapter > 1:
                    flagged.add(table)
                    unique.add(item)
                    writer.writerow((table, item, chapter, len(references[table])))
    print(len(tables), "张表", len(candidates), "张候选箱表", len(flagged), "张涉及", len(unique), "种分级物品")
    for kind, key in sorted(unresolved):
        print("未展开", kind, key)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("server", "tags_all", "csv"):
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    audit(args.server, args.tags_all, args.csv)
