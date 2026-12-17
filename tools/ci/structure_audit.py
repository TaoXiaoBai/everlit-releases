"""Trace old hanging-entity anchor coordinates in compressed structure resources.

Only reports paths, coordinates and counts. Does not unpack or redistribute mod files.
"""
import gzip
import io
import json
import re
import struct
import sys
import zipfile
from collections import Counter
from pathlib import Path

TILE = [re.compile(b"\x03\x00\x05Tile" + k + b"(.{4})", re.S) for k in (b"X", b"Y", b"Z")]
SENSOR = struct.pack(">iiii", 3, -404, -59, -499)


def anchors(raw):
    axes = [[struct.unpack(">i", x)[0] for x in field.findall(raw)] for field in TILE]
    return list(zip(*axes))


def survey(name, jar):
    matches = []
    count = 0
    for path in jar.namelist():
        if "/structures/" not in path or not path.endswith(".nbt"):
            continue
        count += 1
        payload = jar.read(path)
        raw = gzip.decompress(payload) if payload.startswith(b"\x1f\x8b") else payload
        coords = [c for c in anchors(raw) if -600 <= c[0] <= -170 and -60 <= c[1] <= -45 and -850 <= c[2] <= -370]
        sensor = SENSOR in raw
        if not coords and not sensor:
            continue
        matches.append(path)
        ids = {i: raw.count(b"minecraft:" + i.encode()) for i in ("painting", "item_frame", "glow_item_frame", "sculk_sensor")}
        print(json.dumps([name, path, coords, sensor, ids]))
    if matches:
        targets = {p.split("/structures/", 1)[1][:-4] for p in matches}
        for p in jar.namelist():
            if "/worldgen/template_pool/" not in p or not p.endswith(".json"):
                continue
            text = jar.read(p).decode(errors="replace")
            if any(t in text for t in targets):
                print(json.dumps(["pool", p]))
    return count


def audit_export(zf, jars):
    print("\n## 结构中的旧锚点\n\n" + chr(96) * 3)
    count = 0
    for n in jars:
        with zipfile.ZipFile(io.BytesIO(zf.read(n))) as jar:
            count += survey(Path(n).name, jar)
    print("结构扫描", count)
    print(chr(96) * 3)


if __name__ == "__main__":
    total = 0
    for path in sorted(Path(sys.argv[1]).glob("*.jar")):
        with zipfile.ZipFile(path) as jar:
            total += survey(path.name, jar)
    print("结构扫描", total)

