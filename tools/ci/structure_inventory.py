"""列出结构里仍保存建造地点坐标的实体及其放置路径。只诊断，不改模板。

python3 tools/ci/structure_inventory.py 服务端模组目录 结果.json
"""
from collections import defaultdict
import gzip
import io
import json
from pathlib import Path
import re
import struct
import sys
import zipfile


DATA = Path(__file__).resolve().parents[2] / "pack/kubejs/data"
HANGING = {"minecraft:item_frame", "minecraft:glow_item_frame", "minecraft:painting"}
MAX_SIZE = 64 * 1024 * 1024
# 部分模组的 JSON 含注释。保留引号内的斜杠。
COMMENTS = re.compile(r'"(?:[^"\\]|\\.)*"|//[^\r\n]*|/\*.*?\*/', re.S)


def template(raw):
    """读 Java 版大端 NBT。只保留实体和感测体所需的数据，跳过调色板等字段。"""
    stream = io.BytesIO(raw)
    keep = {b"entities", b"blockPos", b"nbt", b"id", b"TileX", b"TileY", b"TileZ"}
    if b"minecraft:sculk_sensor" in raw:
        keep.update((b"blocks", b"pos", b"listener", b"source", b"selector"))

    def number(fmt):
        return struct.unpack(fmt, stream.read(struct.calcsize(fmt)))[0]

    def string():
        return stream.read(number(">H"))

    def length():
        n = number(">i")
        if n < 0 or n > len(raw) - stream.tell():
            raise ValueError("NBT 长度超出文件")
        return n

    def value(tag, save=True, field=None):
        if 1 <= tag <= 6:
            fmt = (">b", ">h", ">i", ">q", ">f", ">d")[tag - 1]
            if save:
                return number(fmt)
            stream.seek(struct.calcsize(fmt), 1)
        elif tag == 8:
            if save:
                return string().decode("utf-8", "replace")
            stream.seek(number(">H"), 1)
        elif tag == 9:
            child, n = number("B"), length()
            if not save and 1 <= child <= 6:
                stream.seek(n * (1, 2, 4, 8, 4, 8)[child - 1], 1)
            elif save and field == b"blocks":
                # 大型建筑有上百万个方块。只保留带旧监听器的方块。
                blocks = (value(child) for _ in range(n))
                return [b for b in blocks if "listener" in b.get("nbt", {})]
            elif save:
                return [value(child) for _ in range(n)]
            else:
                for _ in range(n):
                    value(child, False)
        elif tag == 10:
            result = {}
            while child := number("B"):
                key = string()
                if save and key in keep:
                    result[key.decode()] = value(child, True, key)
                else:
                    value(child, False)
            return result
        elif tag in (7, 11, 12):
            n = length()
            if save and tag == 11 and n == 3:
                return [number(">i") for _ in range(n)]
            stream.seek(n * {7: 1, 11: 4, 12: 8}[tag], 1)
        else:
            raise ValueError(f"未知 NBT 类型 {tag}")

    if number("B") != 10:
        raise ValueError("NBT 根节点不是复合标签")
    string()
    return value(10)


def inspect_template(payload):
    if payload.startswith(b"\x1f\x8b"):
        with gzip.GzipFile(fileobj=io.BytesIO(payload)) as gz:
            payload = gz.read(MAX_SIZE + 1)
    if len(payload) > MAX_SIZE:
        raise ValueError("结构解压后过大")
    if not any(name.encode() in payload for name in HANGING | {"minecraft:sculk_sensor"}):
        return [], []
    data = template(payload)
    mismatches, sensors = [], []
    for entity in data.get("entities", []):
        tag = entity.get("nbt", {})
        if tag.get("id") in HANGING:
            tile = [tag.get("Tile" + axis) for axis in "XYZ"]
            if tile != entity["blockPos"]:
                mismatches.append({"id": tag["id"], "tile": tile, "blockPos": entity["blockPos"]})
    for block in data.get("blocks", []):
        tag = block.get("nbt", {})
        listener = tag.get("listener", {})
        if tag.get("id") == "minecraft:sculk_sensor" and "source" in listener and "selector" not in listener:
            sensors.append(block["pos"])
    return mismatches, sensors


def pieces(obj):
    if isinstance(obj, list):
        for entry in obj:
            yield from pieces(entry)
    elif isinstance(obj, dict):
        if isinstance(obj.get("location"), str) and "processors" in obj:
            yield obj["location"], obj["processors"]
        for child in obj.values():
            yield from pieces(child)


def pool_json(text):
    # 模组会用 Gson 可读的注释、字符串换行和无引号的处理器名。
    text = COMMENTS.sub(lambda m: m[0] if m[0].startswith('"') else "", text)
    text = re.sub(r'("processors"\s*:\s*)([a-z_][a-z0-9_./:-]*)(?=\s*[,}])', r'\1"\2"', text)
    return json.loads(text, strict=False)


def inventory(mods, data=DATA):
    paths = defaultdict(list)
    targets, errors = [], []
    count = 0
    jars = sorted(mods.glob("*.jar"))
    for jar in jars:
        try:
            with zipfile.ZipFile(jar) as archive:
                for entry in archive.infolist():
                    name = entry.filename
                    match = re.fullmatch(r"data/([^/]+)/structures/(.+)\.nbt", name)
                    pool = name.startswith("data/") and name.endswith(".json") and any(
                        x in name for x in ("/worldgen/template_pool/", "/lithostitched/worldgen_modifier/"))
                    if not match and not pool:
                        continue
                    try:
                        if entry.file_size > MAX_SIZE:
                            raise ValueError("文件过大")
                        if match:
                            count += 1
                            entities, sensors = inspect_template(archive.read(entry))
                            if entities or sensors:
                                targets.append(dict(jar=jar.name, template=":".join(match.groups()),
                                                    entities=entities, sensors=sensors))
                        else:
                            body = pool_json(archive.read(entry).decode("utf-8-sig"))
                            for location, rules in pieces(body):
                                route = dict(pool=name, processors=rules)
                                if "template_pools" in body:
                                    route.update(pools=body["template_pools"], predicate=body.get("predicate"))
                                if route not in paths[location]:
                                    paths[location].append(route)
                    except Exception as exc:
                        errors.append(f"{jar.name} {name}: {exc}")
        except (OSError, zipfile.BadZipFile) as exc:
            errors.append(f"{jar.name}: {exc}")
    config = data / "everlit/lithostitched/worldgen_modifier"
    named = json.loads((config / "structure_lists.json").read_text(encoding="utf-8"))
    specific = json.loads((config / "structure_pools.json").read_text(encoding="utf-8"))
    for row in targets:
        routes = row["routes"] = paths[row["template"]]
        for route in routes:
            pool = route["pool"][5:-5].replace("/worldgen/template_pool/", ":")
            route["configured"] = (route["processors"] in named["processor_lists"] or
                                   (pool in specific["template_pools"] and row["template"] in specific["locations"]))
        # 没有查到拼图池的可能由代码放置。模组也可能自行处理坐标。
        row["configured"] = bool(routes) and all(r["configured"] for r in routes)
    return dict(jars=len(jars), templates=count, targets=targets, errors=errors)


if __name__ == "__main__":
    result = inventory(Path(sys.argv[1]))
    Path(sys.argv[2]).write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    rows = result["targets"]
    print(f"检查 {result['jars']} 个模组、{result['templates']} 份模板，读取异常 {len(result['errors'])} 项。")
    print(f"悬挂坐标不同 {sum(bool(r['entities']) for r in rows)} 份，旧监听器 {sum(bool(r['sensors']) for r in rows)} 份。")
    direct = [row["template"] for row in rows
              if any(not p["configured"] and "predicate" not in p for p in row["routes"])]
    print(f"共 {len(rows)} 份候选，所有已知路径都配置了包内修正 {sum(r['configured'] for r in rows)} 份。"
          "其余需核对模组自带处理器、加载条件或自定义放置。详见 structure-inventory.json。")
    if direct:
        print("仍有直接拼图池未配置坐标修正：" + "、".join(direct))
