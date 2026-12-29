"""联机测试的判定：清单里每一条都要有一条 ok，没有 bad，并且走到底。

客户端那几条由它自己记。监听地址、谁登录过、发行内容干不干净，由这里从测试机的记录里判。
"""
import re
import sys
from pathlib import Path

PLAYER = "EverlitJoin"
EXPECTED = (
    "第 1 次连上", "第 1 次收到任务书", "第 1 次没有弹出难度选择", "首次进服放了片头",
    "不是管理员打不开难度选择", "管理员用指令打开难度选择", "服务器锁定旅人档", "隔着网络右击点亮灯塔",
    "旅人档的一半同步到客户端", "再交八个就完成", "坐末班车到旧城", "堵住的箱子不算，打开了才出字条", "从月台回到原来的钟",
    "第 2 次连上", "第 2 次收到任务书", "第 2 次没有弹出难度选择", "重连不再放片头",
    "重连后档位、灯塔和交差都在", "锁定后打不开难度选择", "点灯榜记下本人的时间", "四十秒没有回音也不掉线")
HOST = ("专服只听本机", "发行内容不带测试脚本", "只有测试客户端登录过", "登录停住不说话的连接约两分钟后断开")
LOOPBACK = re.compile(r"(?:tcp|udp) (?:127\.0\.0\.1|\[::ffff:127\.0\.0\.1\]|\[::1\]):\d+")


def read(path):
    return Path(path).read_text(encoding="utf-8", errors="replace").splitlines() if Path(path).is_file() else None


def host(listen, leaked, server, slow):
    """测试机这一侧的四条，每条给出是否通过和说明。没有记录一律算不过。"""
    rows = [line.strip() for line in listen or [] if line.strip()]
    logins = re.findall(r"(\S+)\[/([^\]]+):\d+\] logged in with entity id", "\n".join(server or []))
    strangers = [line for line in server or [] if "[everlit-join] stranger" in line]
    seconds = re.search(r"seconds=(-?[\d.]+)", "\n".join(slow or []))
    return {
        HOST[0]: (any(row.endswith(":25565") for row in rows) and all(LOOPBACK.fullmatch(row) for row in rows), "，".join(rows)),
        HOST[1]: (leaked is not None and not [line for line in leaked if line.strip()], "，".join(leaked or [])),
        HOST[2]: (len(logins) == 2 and not strangers and all(who == (PLAYER, "127.0.0.1") for who in logins),
                  "，".join(f"{name} {address}" for name, address in logins)),
        # Packet Fixer 的 timeout=120：登录等待从原版 600 刻变成 2,400 刻
        HOST[3]: (bool(seconds) and 115 <= float(seconds[1]) <= 150, f"{seconds[1]} 秒" if seconds else ""),
    }


def judge(lines, checks=None):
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
    for name, (ok, detail) in (checks or {}).items():
        if ok:
            good[name] = detail
        else:
            bad.append((name, detail))
    missing = [name for name in EXPECTED + (HOST if checks is not None else ()) if name not in good]
    return done and not bad and not missing, good, bad, missing


def main(out):
    out = Path(out)
    server = read(out / "server-console.log")
    ok, good, bad, missing = judge(read(out / "client-console.log") or [],
                                   host(read(out / "listen.txt"), read(out / "leaked.txt"), server, read(out / "slow-login.txt")))
    print("# 真客户端连独立服务器\n\n| 检查 | 结果 | 说明 |\n| --- | --- | --- |")
    for name in EXPECTED + HOST:
        print(f"| {name} | {'通过' if name in good else '**没有**'} | {good.get(name, '')[:300]} |")
    for name, detail in bad:
        print(f"| {name} | **不符** | {detail[:300]} |")
    if server is not None:
        lost = [line for line in server if re.search(r"Can't keep up|lost connection", line)]
        errors = sum("/ERROR]" in line for line in server)
        print(f"\n专服日志 ERROR {errors} 行。")
        for line in lost[:10]:
            print("- " + line[-200:])
    print(f"\nstate={'success' if ok else 'failure'}")
    print(f"desc={len(good)}/{len(EXPECTED + HOST)} 项通过" + (f"，缺 {missing[0]}" if missing else ""))
    return ok


if __name__ == "__main__":
    main(sys.argv[1])
