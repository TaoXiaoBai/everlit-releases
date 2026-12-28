#!/usr/bin/env python3
"""给客户端测试补上原版的中日韩字体和简体中文文字。

测试用的启动器会把原版资源里的 json 都换成空文件，截图里的汉字因此全是方框，看不出排版。
它不覆盖已经在的文件，所以先按 Mojang 的资源清单把这三个真文件放好。
下不下来不影响测试，只是截图还是方框。文件只留在测试机上，不进产物。

用法：client_assets.py <.minecraft 目录>
"""
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

MANIFEST = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"
OBJECTS = "https://resources.download.minecraft.net/"
VERSION = "1.20.1"
WANTED = ("minecraft/font/include/unifont.json", "minecraft/font/unifont.zip", "minecraft/lang/zh_cn.json")


def fetch(url):
    with urllib.request.urlopen(url, timeout=60) as reply:
        return reply.read()


def install(root, get=fetch):
    versions = json.loads(get(MANIFEST))["versions"]
    version = json.loads(get(next(row["url"] for row in versions if row["id"] == VERSION)))
    objects = json.loads(get(version["assetIndex"]["url"]))["objects"]
    done = []
    for name in WANTED:
        sha = objects[name]["hash"]
        data = get(f"{OBJECTS}{sha[:2]}/{sha}")
        if hashlib.sha1(data).hexdigest() != sha:
            raise ValueError(f"{name} 的校验值不对")
        path = Path(root) / "assets/objects" / sha[:2] / sha
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        done.append(name)
    return done


if __name__ == "__main__":
    print("补上原版资源：" + "、".join(install(sys.argv[1])))
