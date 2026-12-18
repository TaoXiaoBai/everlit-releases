#!/usr/bin/env python3
"""cf_export.sh 的两个小步骤。

prepare <pack 副本> <解出来的 jar 目录>
    普通压缩包里带的每个模组文件：在副本里找到 filename 相同的元数据文件，删掉它，把 jar 放进 mods/。
report <工作目录> <普通压缩包> <换成引用以后的压缩包>
    写一段 Markdown；其中单独一行 embedded=<数字> 给工作流读。
"""
import json
import re
import shutil
import sys
import tomllib
import zipfile
from pathlib import Path


# packwiz 只在初装时提供默认值。CurseForge 的 overrides 没有 preserve 语义。
PLAYER_CONFIGS = ("config/embeddium-options.json", "config/entityculling.json")


def player_files(names):
    excluded = {"overrides/" + config for config in PLAYER_CONFIGS}
    return {name for name in names if name.replace("\\", "/").casefold().removeprefix("./")
            in excluded}


def prepare(pack: Path, jars: Path) -> int:
    # 只操作 cf_export.sh 的临时副本。下一步 packwiz refresh 会重建副本索引。
    if pack.resolve() == (Path(__file__).resolve().parents[2] / "pack").resolve():
        raise ValueError("请在导出副本上运行 prepare")
    for config in PLAYER_CONFIGS:
        (pack / config).unlink(missing_ok=True)
    by_name = {}
    for meta in sorted((pack / "mods").glob("*.pw.toml")):
        data = tomllib.loads(meta.read_text(encoding="utf-8"))
        by_name[data.get("filename", "")] = meta
    moved = 0
    for jar in sorted(jars.glob("*.jar")) if jars.exists() else []:
        meta = by_name.get(jar.name)
        if meta is None:
            print(f"压缩包里的 {jar.name} 在 pack/mods 里找不到对应的元数据")
            continue
        meta.unlink()
        shutil.copy2(jar, pack / "mods" / jar.name)
        moved += 1
    print(f"换成文件本身的模组：{moved} 个")
    return 0


def references(manifest):
    """清单中一个项目只能指向一个文件。启动器按项目编号解析，不能只数行数。"""
    files = manifest.get("files") if isinstance(manifest, dict) else None
    if not isinstance(files, list):
        raise ValueError("清单缺少 files 数组")
    refs = {}
    for i, entry in enumerate(files, 1):
        if not isinstance(entry, dict) or not all(type(entry.get(k)) is int and entry[k] > 0
                                                  for k in ("projectID", "fileID")):
            raise ValueError(f"第 {i} 条引用缺少有效的项目编号或文件编号")
        if not isinstance(entry.get("required"), bool):
            raise ValueError(f"第 {i} 条引用的 required 不是布尔值")
        project = entry["projectID"]
        if project in refs:
            raise ValueError(f"项目 {project} 重复出现")
        refs[project] = (entry["fileID"], entry["required"])
    return refs


def names(zip_path: Path):
    with zipfile.ZipFile(zip_path) as zf:
        all_names = [n for n in zf.namelist() if not n.endswith("/")]
        manifest = json.loads(zf.read("manifest.json")) if "manifest.json" in all_names else {}
    jars = sorted(n.rsplit("/", 1)[-1] for n in all_names if n.startswith("overrides/mods/") and n.endswith(".jar"))
    rest = {n for n in all_names if not (n.startswith("overrides/mods/") and n.endswith(".jar")) and n not in ("manifest.json", "modlist.html")}
    return jars, rest, references(manifest)


def report(work: Path, plain_zip: Path, cf_zip: Path) -> int:
    detect = (work / "detect.log").read_text(encoding="utf-8", errors="replace") if (work / "detect.log").exists() else ""
    found = re.search(r"Found (\d+) files", detect)
    matched = re.search(r"Successfully matched (\d+) files", detect)
    print("## 发布用的压缩包（模组只引用 CurseForge 上的文件）\n")
    if not cf_zip.exists():
        print("没有做出来。packwiz 的输出（末尾 15 行）：\n\n```")
        print("\n".join(detect.splitlines()[-15:]))
        print("```\n\nembedded=?")
        return 0
    try:
        plain_jars, plain_rest, original = names(plain_zip)
        cf_jars, cf_rest, converted = names(cf_zip)
    except (ValueError, zipfile.BadZipFile) as exc:
        print(f"压缩包或 CurseForge 清单无效：{exc}\n\nembedded=?")
        return 0
    plain_refs, cf_refs = len(original), len(converted)
    changed = [k for k, v in original.items() if converted.get(k) != v]
    print("| 项目 | 结果 |")
    print("| --- | --- |")
    print(f"| 普通导出 | 引用 {plain_refs} 个文件，直接带着 {len(plain_jars)} 个模组文件 |")
    print(f"| 拿去 CurseForge 按指纹查的文件 | {found.group(1) if found else '0'} |")
    print(f"| 查到同一个文件的 | {matched.group(1) if matched else '0'} |")
    print(f"| 发布用的压缩包 | {cf_zip.stat().st_size / 1048576:.1f} MB；引用 {cf_refs} 个文件，直接带着 {len(cf_jars)} 个模组文件 |")
    print(f"| 模组总数前后一致 | {'是' if plain_refs + len(plain_jars) == cf_refs + len(cf_jars) else '否'}（{plain_refs + len(plain_jars)} 对 {cf_refs + len(cf_jars)}） |")
    print(f"| 已有文件引用和必装标记不变 | {'变动项目 ' + str(changed) if changed else '是'} |")
    print(f"| 模组以外的文件前后一致 | {'是' if plain_rest == cf_rest else '否'}（{len(plain_rest)} 对 {len(cf_rest)}） |")
    if cf_jars:
        print("\n还直接带在包里的模组文件（公开仓库里不会发布这样的包）：\n")
        for name in cf_jars:
            print(f"- `{name}`")
    leaked = player_files(cf_rest)
    print(f"| 发布包不覆盖玩家画面设置 | {'否' if leaked else '是'} |")
    ok = not leaked and not changed and plain_refs + len(plain_jars) == cf_refs + len(cf_jars) and plain_rest == cf_rest
    print(f"\nembedded={len(cf_jars) if ok else '?'}")
    return 0


if __name__ == "__main__":
    if len(sys.argv) >= 4 and sys.argv[1] == "prepare":
        sys.exit(prepare(Path(sys.argv[2]), Path(sys.argv[3])))
    if len(sys.argv) >= 5 and sys.argv[1] == "report":
        sys.exit(report(Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4])))
    sys.exit(2)
