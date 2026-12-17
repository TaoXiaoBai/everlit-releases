#!/usr/bin/env python3
"""清理并检查 packwiz 导出的 CurseForge 压缩包：能不能打开、清单里有多少模组、有多少是直接打进包里的文件。

用法: python tools/ci/inspect_export.py build/export/Everlit-dev.zip build/export/export.log
仅在带导出日志参数的 CI 构建目录中移除玩家配置。单独检查已有压缩包时只读。
输出 Markdown；压缩包不存在、打不开或清单不对时退出码为 1。
"""
import copy
import json
import shutil
import tempfile
import sys
import zipfile
from pathlib import Path

from cf_export import player_files


def strip_player_files(path):
    """只重写本轮构建的普通导出包，流式复制其余条目，成功后原子替换。"""
    with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
        clean = Path(tmp) / "pack.zip"
        with zipfile.ZipFile(path) as src:
            excluded = player_files(src.namelist())
            if not excluded:
                return
            with zipfile.ZipFile(clean, "w") as dest:
                dest.comment = src.comment
                for info in src.infolist():
                    if info.filename in excluded:
                        continue
                    with src.open(info) as reader, dest.open(copy.copy(info), "w") as writer:
                        shutil.copyfileobj(reader, writer, 1024 * 1024)
        clean.replace(path)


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
        root = Path(__file__).resolve().parents[2] / "build"
        if (log and log.resolve() == path.parent.resolve() / "export.log"
                and path.resolve() in {root / "export/Everlit-dev.zip", root / "release/plain.zip"}):
            strip_player_files(path)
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
    leaked = player_files(names)
    print(f"| 玩家画面配置 | {'**不符**' if leaked else '通过'} | {'、'.join(sorted(leaked)) or '未包含'} |")
    ok = ok and not leaked
    has_scripts = len(scripts) > 0
    ok = ok and has_scripts
    print(f"| 包里带有 KubeJS 脚本 | {'通过' if has_scripts else '**不符**'} | {len(scripts)} 个 |")
    total = len(files) + len(jars)
    print(f"| 模组合计 | 记录 | {total} 个 |")
    if log and jars:
        from structure_audit import audit_export
        with zipfile.ZipFile(path) as zf:
            audit_export(zf, jars)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
