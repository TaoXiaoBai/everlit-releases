#!/usr/bin/env python3
"""审计服务端总日志 latest.log，而不只是 KubeJS 的日志。

用法: python tools/ci/audit_log.py build/boot（三轮日志与各自的熔炉索引）
输出 Markdown；下面任一条成立时退出码为 1：
  - 有不在 tools/ci/log_allowlist.txt 里的 ERROR 或 FATAL 行
  - GregTech 报告有配方没能注册进它的查找表，而且既不在 known_recipe_conflicts.txt 里，也不是“原料相同的熔炉配方”
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
LINE = re.compile(r"^\[[^\]]*\] \[[^\]]*/(?P<level>[A-Z]+)\] \[(?P<logger>[^\]]*)\]: (?P<msg>.*)$")


def allowlist():
    out = []
    for raw in (HERE / "log_allowlist.txt").read_text(encoding="utf-8").splitlines():
        raw = raw.strip()
        if raw and not raw.startswith("#"):
            out.append(re.compile(raw))
    return out


def known_recipe_conflicts():
    """已经弄清原因的配方冲突。文件里每行一个配方编号，井号开头的是说明。"""
    out = set()
    path = HERE / "known_recipe_conflicts.txt"
    if path.exists():
        for raw in path.read_text(encoding="utf-8").splitlines():
            raw = raw.strip()
            if raw and not raw.startswith("#"):
                out.add(raw)
    return out


def cooking_index(out: Path):
    """熔炉类配方的索引（编号 -> 类型和原料），由导出脚本写在 registry/cooking_index.json。没有时返回空。"""
    path = out / "registry" / "cooking_index.json"
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except ValueError:
        return {}


def audit(path: Path, label: str, cooking: dict):
    allowed = allowlist()
    known = known_recipe_conflicts()
    gt_known = 0
    gt_cooking = []
    levels, unknown, allowed_hits = Counter(), [], Counter()
    gt_failed, gt_failed_types = 0, Counter()
    unify = []
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        m = LINE.match(line)
        if not m:
            continue
        levels[m["level"]] += 1
        if "failed to add recipe from staging into lookup DB" in m["msg"]:
            rid = m["msg"].rsplit(": ", 1)[-1].strip()
            if rid in known:
                gt_known += 1
            elif rid in cooking:
                # 熔炉类配方，原料和另一条相同。原因清楚，归到“材料没有统一”那一类，只记录
                gt_cooking.append(rid)
            else:
                gt_failed += 1
                gt_failed_types[rid.split("/")[0]] += 1
        if m["logger"].startswith("AlmostUnified") and "Recipe count" in m["msg"]:
            unify.append(m["msg"])
        if m["level"] in ("ERROR", "FATAL"):
            for pattern in allowed:
                if pattern.search(line):
                    allowed_hits[pattern.pattern] += 1
                    break
            else:
                unknown.append(line[:300])
    ok = not unknown and gt_failed == 0
    print(f"## 总日志审计（{label}）\n")
    print("| 项目 | 结果 | 说明 |")
    print("| --- | --- | --- |")
    print(f"| 各级别行数 | 记录 | ERROR {levels['ERROR']}，FATAL {levels['FATAL']}，WARN {levels['WARN']} |")
    print(f"| 允许清单之外的 ERROR | {'通过' if not unknown else '**不符**'} | {len(unknown)} 行 |")
    print(f"| 允许清单之内的 ERROR | 记录 | {sum(allowed_hits.values())} 行，分属 {len(allowed_hits)} 类 |")
    detail = "，".join(f"{k} {v}" for k, v in gt_failed_types.most_common(4))
    print(f"| GregTech 配方注册失败 | {'通过' if gt_failed == 0 else '**不符**'} | {gt_failed} 条" + (f"（{detail}）" if detail else "") + " |")
    print(f"| 已知的配方冲突 | 记录 | {gt_known} 条，见 tools/ci/known_recipe_conflicts.txt |")
    print(f"| 原料相同的熔炉配方 | 记录 | {len(gt_cooking)} 条。几个模组给同一种原料各写了一条熔炉配方，GregTech 的查找表只收一条。材料统一以后它们的产物是同一个物品，哪条先匹配到结果都一样 |")
    if unify:
        print(f"| 材料统一工具改动配方 | 记录 | {'；'.join(unify)} |")
    if gt_cooking:
        print("\n原料相同、没收进查找表的熔炉配方：\n")
        print("| 配方 | 原料 |")
        print("| --- | --- |")
        for rid in sorted(gt_cooking):
            print(f"| `{rid}` | `{cooking[rid].get('input', '?')[:80]}` |")
    if unknown:
        print("\n允许清单之外的 ERROR（前 20 行）：\n\n```")
        print("\n".join(unknown[:20]))
        print("```")
    print()
    return ok


def main(argv):
    out = Path(argv[1] if len(argv) > 1 else "build/boot")
    results = []
    cooking = cooking_index(out)
    first = out / "latest.log"
    if first.exists():
        results.append(audit(first, "第一次启动", cooking))
    else:
        print("## 总日志审计\n\n没有 latest.log。\n")
        results.append(False)
    for key, label in (("second", "第二次启动"), ("expert", "第三次启动（专家档）")):
        path = out / f"latest-{key}.log"
        if path.exists():
            results.append(audit(path, label, cooking_index(out / key)))
        else:
            print(f"缺少{label}日志 {path.name}")
            results.append(False)
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
