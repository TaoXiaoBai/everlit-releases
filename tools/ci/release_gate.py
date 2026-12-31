#!/usr/bin/env python3
"""发布前检查。

用法: python tools/ci/release_gate.py <版本号> <提交 SHA>
检查：版本号写法、与 pack/pack.toml 一致、有发布说明、源表校验通过、
同一提交的五项常规检查及联机进服全部通过。
输出 Markdown，另外打印 version= 和 desc= 两行供工作流读取。全部满足时退出码为 0。
环境变量 GITHUB_REPOSITORY 和 GH_TOKEN 由工作流提供；没有时跳过提交状态检查并判为不通过。
"""
import json
import os
import re
import subprocess
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
REQUIRED_STATUSES = ("源表校验", "模组解析", "启动测试", "导出测试", "客户端启动", "联机进服")


def commit_statuses(repo: str, sha: str):
    # 只读取指定提交的合并状态。分支随后移动，或另一提交的联机通过，都不能替这次验收。
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        return None
    try:
        proc = subprocess.run(["gh", "api", f"repos/{repo}/commits/{sha}/status?per_page=100"],
                              capture_output=True, text=True, timeout=60)
        if proc.returncode != 0:
            return None
        data = json.loads(proc.stdout)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None
    if not isinstance(data, dict) or data.get("sha") != sha or not isinstance(data.get("statuses"), list):
        return None
    statuses = {}
    for row in data["statuses"]:
        if not isinstance(row, dict) or not isinstance(row.get("context"), str):
            return None
        name = row["context"]
        if name in statuses:  # 合并状态每种只应有一条，不让重复行覆盖失败。
            return None
        statuses[name] = row.get("state")
    return statuses


def main(argv) -> int:
    version = (argv[1] if len(argv) > 1 else "").strip().lstrip("v")
    sha = argv[2] if len(argv) > 2 else ""
    rows, problems = [], []

    def report(name, ok, detail):
        rows.append(f"| {name} | {'通过' if ok else '**不符**'} | {detail} |")
        if not ok:
            problems.append(name)

    # 形如 1.0.0，或者候选版 1.0.0-rc.1
    report("版本号写法", bool(re.fullmatch(r"\d+\.\d+\.\d+(-rc\.\d+)?", version)), version or "（空）")
    pack_version = tomllib.loads((ROOT / "pack" / "pack.toml").read_text(encoding="utf-8")).get("version", "")
    report("与 pack.toml 一致", pack_version == version, f"pack.toml 里是 {pack_version}")
    notes = ROOT / "docs" / "releases" / f"{version}.md"
    report("有发布说明", notes.exists(), notes.relative_to(ROOT).as_posix())
    check = subprocess.run([sys.executable, str(ROOT / "tools" / "run.py"), "check"], capture_output=True, text=True)
    report("源表校验", check.returncode == 0, (check.stdout.strip().splitlines() or ["没有输出"])[-1])
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    statuses = commit_statuses(repo, sha) if repo and sha else None
    if statuses is None:
        report("提交状态", False, "读不到这个提交的状态")
    else:
        for name in REQUIRED_STATUSES:
            state = statuses.get(name)
            report(f"提交状态“{name}”", state == "success", state or "这个提交上没有这项状态")
    print("## 发布前检查\n")
    print("| 项目 | 结果 | 说明 |")
    print("| --- | --- | --- |")
    print("\n".join(rows))
    print(f"\nversion={version}")
    print("desc=" + ("检查通过" if not problems else "未通过：" + "、".join(problems)))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
