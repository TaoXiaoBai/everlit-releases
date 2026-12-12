#!/usr/bin/env python3
"""检查 packwiz 导出的 CurseForge 压缩包：能不能打开、清单里有多少模组、有多少是直接打进包里的文件。

用法: python tools/ci/inspect_export.py build/export/Everlit-dev.zip build/export/export.log
输出 Markdown；压缩包不存在、打不开或清单不对时退出码为 1。
"""
import json
import sys
import zipfile
from pathlib import Path


def main(argv):
    path = Path(argv[1])
    log = Path(argv[2]) if len(argv) > 2 else None
    print("## 导出测试\n")
    print("| 项目 | 结果 | 说明 |")
    print("| --- | --- | --- |")
    if not path.exists():
        print("| 压缩包已生成 | **不符** | 没有生成文件 |")
        if log and log.exists():
            print("\n导出日志末尾：\n\n```")
            print("\n".join(log.read_text(encoding="utf-8", errors="replace").splitlines()[-30:]))
            print("```")
        return 1
    ok = True
    try:
        with zipfile.ZipFile(path) as zf:
            names = zf.namelist()
            manifest = json.loads(zf.read("manifest.json"))
    except Exception as exc:  # noqa: BLE001
        print(f"| 压缩包能打开且有清单 | **不符** | {exc} |")
        return 1
    size_mb = path.stat().st_size / 1024 / 1024
    files = manifest.get("files", [])
    loaders = [m.get("id") for m in manifest.get("minecraft", {}).get("modLoaders", [])]
    jars = [n for n in names if n.startswith("overrides/mods/") and n.endswith(".jar")]
    scripts = [n for n in names if n.startswith("overrides/kubejs/") and n.endswith(".js")]
    print(f"| 压缩包已生成 | 通过 | {size_mb:.1f} MB，{len(names)} 个文件 |")
    print(f"| 游戏与加载器版本 | 记录 | {manifest.get('minecraft', {}).get('version')}，{', '.join(loaders)} |")
    print(f"| 清单里按 CurseForge 编号引用的模组 | 记录 | {len(files)} 个 |")
    print(f"| 直接打进包里的模组文件 | 记录 | {len(jars)} 个。发布到 CurseForge 之前这个数要降到 0 |")
    has_scripts = len(scripts) > 0
    ok = ok and has_scripts
    print(f"| 包里带有 KubeJS 脚本 | {'通过' if has_scripts else '**不符**'} | {len(scripts)} 个 |")
    total = len(files) + len(jars)
    print(f"| 模组合计 | 记录 | {total} 个 |")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
