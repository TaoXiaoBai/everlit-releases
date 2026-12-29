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
    "旅人档的一半同步到客户端", "再交八个就完成", "坐末班车到旧城", "堵住和抽空的箱子不算，亲手打开六只出三张字条", "三个人各按要求办妥才肯走", "从月台回到原来的钟",
    "月台通了电，三个人跟末班车到家", "楼里和月台的三个人都站在实处", "钟边顶太矮，玩家落得下，三个人换到站得直的地方",
    "第 2 次连上", "第 2 次收到任务书", "第 2 次没有弹出难度选择", "重连不再放片头",
    "重连后档位、灯塔和交差都在", "锁定后打不开难度选择", "先点灯后补前置，榜上是点灯那一刻")
HOST = ("专服只听本机", "发行内容不带测试脚本", "只有测试客户端登录过", "登录时完全沉默，约半分钟断开", "登录时拖着不走完，约两分钟断开", "玩着玩着没了声音，约半分钟离线")
LOOPBACK = re.compile(r"(?:tcp|udp) (?:127\.0\.0\.1|\[::ffff:127\.0\.0\.1\]|\[::1\]):\d+")


def read(path):
    return Path(path).read_text(encoding="utf-8", errors="replace").splitlines() if Path(path).is_file() else None


def seconds(lines):
    hit = re.search(r"seconds=(-?[\d.]+)", "\n".join(lines or []))
    return float(hit[1]) if hit else None


def clock(text):
    hit = re.search(r"(\d\d):(\d\d):(\d\d)", text)
    return int(hit[1]) * 3600 + int(hit[2]) * 60 + int(hit[3]) if hit else None


def dropped(frozen, server):
    """冻住客户端到服务器说它超时，隔了几秒。跨过午夜也算得对。"""
    start = clock("".join(frozen or []))
    ends = [clock(line) for line in server or [] if f"{PLAYER} lost connection: Timed out" in line]
    return (ends[-1] - start) % 86400 if start is not None and ends else None


def host(listen, leaked, server, silent, drip, frozen):
    """测试机这一侧的六条，每条给出是否通过和说明。没有记录一律算不过。"""
    rows = [line.strip() for line in listen or [] if line.strip()]
    logins = re.findall(r"(\S+)\[/([^\]]+):\d+\] logged in with entity id", "\n".join(server or []))
    strangers = [line for line in server or [] if "[everlit-join] stranger" in line]
    # 连接层三十秒没收到任何字节就断，Packet Fixer 不管这一条。它管的是登录总时长：timeout=120，从原版 600 刻变成 2,400 刻
    waits = [(seconds(silent), 25, 50), (seconds(drip), 115, 160), (dropped(frozen, server), 25, 50)]
    return {
        HOST[0]: (any(row.startswith("tcp ") and row.endswith(":25565") for row in rows) and all(LOOPBACK.fullmatch(row) for row in rows), "，".join(rows)),
        HOST[1]: (leaked is not None and not [line for line in leaked if line.strip()], "，".join(leaked or [])),
        HOST[2]: (len(logins) == 2 and not strangers and all(who == (PLAYER, "127.0.0.1") for who in logins),
                  "，".join(f"{name} {address}" for name, address in logins)),
        **{name: (took is not None and low <= took <= high, "" if took is None else f"{took:g} 秒")
           for name, (took, low, high) in zip(HOST[3:], waits)},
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
                                   host(read(out / "listen.txt"), read(out / "leaked.txt"), server, read(out / "login-silent.txt"),
                                        read(out / "login-drip.txt"), read(out / "frozen.txt")))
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
