"""等本轮专服脚本写完结果。断言与日志仍交给 verify_boot 和 audit_log。"""
import json
import os
from pathlib import Path
import sys
import time


def snapshot(path):
    try:
        data = json.loads(path.read_bytes())
    except (OSError, ValueError):  # 文件尚未创建，或者正在重写
        return 0, False
    if not isinstance(data, dict) or not isinstance(data.get("results"), list):
        return 0, False
    return len(data["results"]), data.get("finished") is True


def wait(path, pid, *, clock=time.monotonic, sleep=time.sleep):
    start = progress = clock()
    count = 0
    while True:
        now = clock()
        if now - progress >= 300 or now - start >= 600:
            print(f"{path.name} 超时，已等 {now-start:.0f} 秒，已写 {count} 项")
            return False
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            print(f"{path.name} 未写完，专服已退出")
            return False
        size, finished = snapshot(path)
        if size > count:
            count, progress = size, now
            print(f"{path.name} 已等 {now-start:.0f} 秒，已写 {count} 项", flush=True)
        if finished and size == count and count > 0:
            return True
        sleep(3)


if __name__ == "__main__":
    sys.exit(0 if wait(Path(sys.argv[1]), int(sys.argv[2])) else 1)
