#!/usr/bin/env python3
"""按 design/sheets/mods.csv 调用 packwiz，把模组元数据加入 pack/。

- 只处理锁文件 design/mods.lock.json 里还没有的行，已解析的模组不会被悄悄升级。
- Modrinth 上的版本由本脚本自己挑：同一加载器、同一游戏版本里发布时间最晚的正式版。
  不让 packwiz 挑，因为它会优先选“支持的加载器种类多”的文件，结果常常拿到很旧的多加载器合包。
- 依赖由 packwiz 自动带入，记在触发它的那一行名下；带进来的依赖也按同样的规则再挑一次版本。
- 每次运行都把 pack/ 里全部 Modrinth 模组和平台上的最新版对一遍，差距写进报告，但不自动升级。
- 需要能访问 Modrinth 和 CurseForge 的网络。GitHub Actions 可以；受限沙箱不行。

结果写到 build/resolve-report.md。有任何一行失败时退出码为 1。版本落后不算失败。
"""
import csv
import json
import os
import subprocess
import sys
import time
import tomllib
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PACK = ROOT / "pack"
SHEET = ROOT / "design" / "sheets" / "mods.csv"
LOCK = ROOT / "design" / "mods.lock.json"
REPORT = ROOT / "build" / "resolve-report.md"
PACKWIZ = os.environ.get("PACKWIZ", "packwiz")
META_DIRS = ("mods", "resourcepacks", "shaderpacks")


def meta_files():
    found = set()
    for d in META_DIRS:
        folder = PACK / d
        if folder.is_dir():
            for f in folder.glob("*.pw.toml"):
                found.add(f.relative_to(PACK).as_posix())
    return found


def pack_versions():
    data = tomllib.loads((PACK / "pack.toml").read_text(encoding="utf-8"))
    versions = data.get("versions", {})
    loader = next((k for k in ("forge", "neoforge", "fabric", "quilt") if k in versions), "forge")
    return versions.get("minecraft", ""), loader


_VERSION_CACHE = {}


def modrinth_versions(project: str):
    """这个模组在整合包的加载器和游戏版本下的全部版本。查不到返回 None。"""
    if project in _VERSION_CACHE:
        return _VERSION_CACHE[project]
    minecraft, loader = pack_versions()
    query = urllib.parse.urlencode({"loaders": json.dumps([loader]), "game_versions": json.dumps([minecraft])})
    url = f"https://api.modrinth.com/v2/project/{urllib.parse.quote(project)}/version?{query}"
    result = None
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "everlit-pack-tools"})
            with urllib.request.urlopen(request, timeout=30) as response:
                result = json.loads(response.read().decode("utf-8"))
            break
        except Exception as exc:  # noqa: BLE001
            print(f"查询 {project} 的版本失败（第 {attempt + 1} 次）: {exc}")
            time.sleep(2 + attempt * 3)
    _VERSION_CACHE[project] = result
    time.sleep(0.25)
    return result


def newest(versions):
    """发布时间最晚的正式版；一个正式版都没有时，取发布时间最晚的。"""
    if not versions:
        return None
    releases = [v for v in versions if v.get("version_type") == "release"]
    return max(releases or versions, key=lambda v: v.get("date_published", ""))


def modrinth_meta(rel):
    """元数据文件里记的 Modrinth 模组编号和版本编号。不是 Modrinth 来源时返回 (None, None)。"""
    try:
        data = tomllib.loads((PACK / rel).read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return None, None
    info = data.get("update", {}).get("modrinth", {})
    return info.get("mod-id"), info.get("version")


def packwiz(*args, timeout=240):
    try:
        proc = subprocess.run([PACKWIZ, *args], cwd=PACK, capture_output=True, text=True, timeout=timeout)
        return proc.returncode, (proc.stdout + "\n" + proc.stderr).strip()
    except subprocess.TimeoutExpired:
        return 124, "packwiz 超时"


def restore(snapshot, key):
    """把解析过程中被改动或删掉的已有元数据文件还原。返回 [(清单行, 文件, 想换成的文件名)]。"""
    out = []
    for rel, content in sorted(snapshot.items()):
        path = PACK / rel
        if path.exists() and path.read_bytes() == content:
            continue
        wanted = describe(rel)[1] if path.exists() else "（被删掉了）"
        path.write_bytes(content)
        out.append((key, rel, wanted))
    return out


def describe(rel):
    try:
        data = tomllib.loads((PACK / rel).read_text(encoding="utf-8"))
        return data.get("name", "?"), data.get("filename", "?"), data.get("side", "?")
    except Exception as exc:  # noqa: BLE001
        return "?", f"读取失败: {exc}", "?"


def audit(rows):
    """把 pack/ 里每个 Modrinth 模组和平台上的最新版对一遍。只报告，不改动。"""
    pinned = set()
    lock = json.loads(LOCK.read_text(encoding="utf-8")) if LOCK.exists() else {}
    for row in rows:
        if (row.get("pin") or "").strip():
            for rel in lock.get(f"{row['source'].strip()}:{row['slug'].strip()}", {}).get("files", [])[:1]:
                pinned.add(rel)
    behind, current, unknown, other = [], 0, [], 0
    for rel in sorted(meta_files()):
        mod_id, version_id = modrinth_meta(rel)
        if not mod_id:
            other += 1
            continue
        versions = modrinth_versions(mod_id)
        best = newest(versions)
        if best is None:
            unknown.append(rel)
            continue
        have = next((v for v in versions if v["id"] == version_id), None)
        # 现在装的比“最新的正式版”发布得还晚（装的是更新的测试版）时，不算落后
        if best["id"] == version_id or (have and have.get("date_published", "") >= best.get("date_published", "")):
            current += 1
            continue
        name, filename, _ = describe(rel)
        behind.append((rel, name, filename, (have or {}).get("date_published", "?")[:10],
                       best.get("version_number", "?"), best.get("date_published", "?")[:10], rel in pinned))
    out = ["## 版本核对", "",
           f"- Modrinth 来源的模组里，{current} 个是最新，{len(behind)} 个落后，{len(unknown)} 个查不到。CurseForge 来源的 {other} 个没有核对。",
           "- 这里只报告。要升级某个模组：删掉 design/mods.lock.json 里它那一条和对应的元数据文件，重新解析，然后看启动测试和客户端测试。", ""]
    if behind:
        out += ["| 元数据文件 | 模组 | 现在的文件 | 发布于 | 平台上最新 | 发布于 | 是否锁定 |", "| --- | --- | --- | --- | --- | --- | --- |"]
        for rel, name, filename, have_date, best_number, best_date, is_pinned in behind:
            out.append(f"| {rel} | {name} | {filename} | {have_date} | {best_number} | {best_date} | {'锁定' if is_pinned else ''} |")
        out.append("")
    if unknown:
        out += ["查不到的：" + "、".join(unknown), ""]
    return out


def main():
    with SHEET.open(encoding="utf-8", newline="") as fh:
        rows = list(csv.DictReader(fh))
    lock = json.loads(LOCK.read_text(encoding="utf-8")) if LOCK.exists() else {}
    added, kept, failed, restored = [], [], [], []
    # Modrinth 版本 ID 全站唯一。主模组也在 packwiz 新增的文件里，
    # 不能在遍历依赖时把指定版本（包括之前作为依赖装入的版本）升回最新版。
    pins = {r["slug"].strip(): r["pin"].strip() for r in rows
            if r["source"].strip() == "mr" and (r.get("pin") or "").strip()}

    for row in rows:
        slug, source = row["slug"].strip(), row["source"].strip()
        pin = (row.get("pin") or "").strip()
        key = f"{source}:{slug}"
        entry = lock.get(key)
        if entry and all((PACK / f).exists() for f in entry.get("files", [])):
            kept.append(key)
            continue
        if source == "mr":
            cmd = ["modrinth", "add", "--project-id", slug, "-y"]
            if pin:
                cmd += ["--version-id", pin]
            else:
                best = newest(modrinth_versions(slug))
                if best is None:
                    failed.append((key, f"Modrinth 上查不到 {slug} 适用于当前加载器和游戏版本的文件"))
                    continue
                cmd += ["--version-id", best["id"]]
        elif source == "cf":
            cmd = ["curseforge", "add", slug, "--category", "mc-mods", "-y"]
            if pin:
                cmd += ["--file-id", pin]
        else:
            failed.append((key, f"source 只能是 mr 或 cf，实际是 {source!r}"))
            continue
        before = meta_files()
        # 记下已有元数据文件的内容。packwiz 加一个模组时会把它的前置也加进来，
        # 前置如果已经从另一个站装过，原来的元数据文件会被直接覆盖（issue #48）。
        snapshot = {rel: (PACK / rel).read_bytes() for rel in before}
        code, output = packwiz(*cmd)
        new = sorted(meta_files() - before)
        if code != 0:
            restored += restore(snapshot, key)
            failed.append((key, output[-800:]))
            continue
        # packwiz 带进来的依赖是它自己挑的版本，按同样的规则重挑一次
        if source == "mr":
            for rel in new:
                mod_id, version_id = modrinth_meta(rel)
                if not mod_id or version_id in pins.values():
                    continue
                best = newest(modrinth_versions(mod_id))
                if best and best["id"] != version_id:
                    code2, output2 = packwiz("modrinth", "add", "--project-id", mod_id, "--version-id", best["id"], "-y")
                    if code2 != 0:
                        failed.append((f"{key} 的依赖 {rel}", output2[-400:]))
            new = sorted(meta_files() - before)
        restored += restore(snapshot, key)
        lock[key] = {"files": new}
        added.append((key, new, output[-300:] if not new else ""))
        time.sleep(0.3)

    # 同时检查缓存命中、已由别的行带入的依赖和新解析的文件。锁文件只存路径。
    if pins:
        installed = {modrinth_meta(rel)[1] for rel in meta_files()}
        for slug, version in pins.items():
            if version not in installed:
                failed.append((f"mr:{slug}", f"缺少指定版本 {version}，请核对锁文件和模组元数据"))

    # CurseForge 的文件编号全站唯一。已有的路径可能仍指向旧版本，空记录也可能没有实际依赖提供者。
    cf_pins = {r["slug"].strip(): r["pin"].strip() for r in rows
               if r["source"].strip() == "cf" and (r.get("pin") or "").strip()}
    if cf_pins:
        installed_cf = set()
        for rel in sorted(meta_files()):
            try:
                data = tomllib.loads((PACK / rel).read_text(encoding="utf-8"))
            except (OSError, ValueError) as error:
                failed.append((rel, f"无法读取模组元数据：{error}"))
                continue
            file_id = data.get("update", {}).get("curseforge", {}).get("file-id")
            if file_id is not None:
                installed_cf.add(str(file_id))
        for slug, file_id in cf_pins.items():
            if file_id not in installed_cf:
                failed.append((f"cf:{slug}", f"缺少指定文件 {file_id}，请核对锁文件和模组元数据"))

    code, output = packwiz("refresh")
    if code != 0:
        failed.append(("packwiz refresh", output[-800:]))

    LOCK.write_text(json.dumps(lock, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")

    REPORT.parent.mkdir(parents=True, exist_ok=True)
    lines = ["# 模组解析报告", "",
             f"- 新解析 {len(added)} 行，沿用 {len(kept)} 行，失败 {len(failed)} 行"
             + (f"；还原了 {len(restored)} 个被覆盖的元数据文件" if restored else ""),
             f"- pack/ 下共有 {len(meta_files())} 个元数据文件", ""]
    if failed:
        lines += ["## 失败", ""]
        for key, why in failed:
            lines += [f"### {key}", "", "```", why, "```", ""]
    if restored:
        lines += ["## 被还原的覆盖", "",
                  "下面这些已有的元数据文件，在解析别的行时被 packwiz 当作前置重新加了一遍、内容被改了。已经还原成原来的内容。",
                  "如果确实想换它的来源或版本，改 design/sheets/mods.csv 里它自己那一行。", "",
                  "| 解析哪一行时 | 被改的文件 | 想换成的文件名 |", "| --- | --- | --- |"]
        for key, rel, wanted in restored:
            lines.append(f"| {key} | {rel} | {wanted} |")
        lines.append("")
    if added:
        lines += ["## 新解析", "", "| 清单行 | 元数据文件 | 模组名 | 文件名 | 端 |", "| --- | --- | --- | --- | --- |"]
        for key, new, note in added:
            if not new:
                lines.append(f"| {key} | （没有新文件，可能已作为依赖存在） | | {note.splitlines()[-1] if note else ''} | |")
            for i, rel in enumerate(new):
                name, filename, side = describe(rel)
                lines.append(f"| {key if i == 0 else '↳ 依赖'} | {rel} | {name} | {filename} | {side} |")
        lines.append("")
    lines += audit(rows)
    REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines[:6]))
    for key, why in failed:
        print(f"FAIL {key}: {why.splitlines()[-1] if why else ''}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
