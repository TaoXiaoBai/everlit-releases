#!/usr/bin/env python3
"""从 Actions 任务日志里还原 tools/ci/log_bundle.sh 印出的文件包。

用法：python tools/read_bundle.py <日志文件> <包名> <解到哪个目录>
日志用 gh api repos/<仓库>/actions/jobs/<编号>/logs 取。每行开头的时间戳会去掉。
"""
import base64
import io
import re
import sys
import tarfile
from pathlib import Path

BASE64 = re.compile(r"[A-Za-z0-9+/=]+")
STAMP = re.compile(r"^\S+Z ")


def main():
    log, name, dest = sys.argv[1], sys.argv[2], Path(sys.argv[3])
    begin, end = f"=====EVERLIT-BUNDLE {name} BEGIN=====", f"=====EVERLIT-BUNDLE {name} END====="
    chunks, inside = [], False
    for line in Path(log).read_text(encoding="utf-8", errors="replace").splitlines():
        line = STAMP.sub("", line, count=1).strip()
        if line == begin:
            chunks, inside = [], True
        elif line == end:
            inside = False
        elif inside and BASE64.fullmatch(line):
            # tar 的提示（stderr）会混进日志，只收 base64 行
            chunks.append(line)
    if not chunks:
        sys.exit(f"日志里没有 {name} 这个包")
    data = base64.b64decode("".join(chunks))
    dest.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        for member in tar.getmembers():
            if member.name.startswith("/") or ".." in Path(member.name).parts or not (member.isfile() or member.isdir()):
                sys.exit(f"包里有不安全的路径：{member.name}")
        tar.extractall(dest)
        print("\n".join(m.name for m in tar.getmembers() if m.isfile()))


if __name__ == "__main__":
    main()
