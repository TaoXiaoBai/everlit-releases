#!/usr/bin/env python3
"""Everlit 构建入口。只用 Python 标准库。

用法:
  python tools/run.py check     校验源表和仓库结构，失败时退出码为 1
  python tools/run.py gen       从 design/sheets 生成 KubeJS 脚本和语言文件
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))


def main(argv):
    if len(argv) < 2 or argv[1] not in ("check", "gen"):
        print(__doc__)
        return 2
    if argv[1] == "check":
        import everlit_check
        return everlit_check.run(ROOT)
    import everlit_gen
    return everlit_gen.run(ROOT)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
