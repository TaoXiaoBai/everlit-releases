"""联机测试的判定：清单里每一条都要有一条 ok，没有 bad，并且走到底。"""
import re
import sys
from pathlib import Path

EXPECTED = (
    "第 1 次连上", "第 1 次收到任务书", "第 1 次没有弹出难度选择", "首次进服放了片头",
    "不是管理员打不开难度选择", "管理员用指令打开难度选择", "服务器锁定旅人档", "隔着网络右击点亮灯塔",
    "旅人档的一半同步到客户端", "再交八个就完成", "坐末班车到旧城", "从月台回到原来的钟",
    "第 2 次连上", "第 2 次收到任务书", "第 2 次没有弹出难度选择", "重连不再放片头",
    "重连后档位、灯塔和交差都在", "锁定后打不开难度选择")


def judge(lines):
    good, bad = {}, []
    done = False
    for line in lines:
        if "[everlit-join] " not in line:
            continue
        text = line.split("[everlit-join] ", 1)[1].strip()
        done |= text == "complete"
        hit = re.fullmatch(r"(ok|bad) (.+?) \| ?(.*)", text)
        if hit and hit[1] == "ok":
            good[hit[2]] = hit[3]
        elif hit:
            bad.append((hit[2], hit[3]))
    missing = [name for name in EXPECTED if name not in good]
    return done and not bad and not missing, good, bad, missing


def main(client, server):
    lines = Path(client).read_text(encoding="utf-8", errors="replace").splitlines() if Path(client).is_file() else []
    ok, good, bad, missing = judge(lines)
    print("# 真客户端连独立服务器\n\n| 检查 | 结果 | 说明 |\n| --- | --- | --- |")
    for name in EXPECTED:
        print(f"| {name} | {'通过' if name in good else '**没有**'} | {good.get(name, '')} |")
    for name, detail in bad:
        print(f"| {name} | **不符** | {detail[:300]} |")
    if Path(server).is_file():
        log = Path(server).read_text(encoding="utf-8", errors="replace").splitlines()
        lost = [line for line in log if re.search(r"Can't keep up|lost connection", line)]
        errors = sum("/ERROR]" in line for line in log)
        print(f"\n专服日志 ERROR {errors} 行。")
        for line in lost[:8]:
            print("- " + line[-200:])
    print(f"\nstate={'success' if ok else 'failure'}")
    print(f"desc={len(good)}/{len(EXPECTED)} 项通过" + (f"，缺 {missing[0]}" if missing else ""))
    return ok


if __name__ == "__main__":
    main(*sys.argv[1:3])
