#!/usr/bin/env bash
# 把几份文件打包、压缩、转成文本，印进任务日志。
# 开发环境下载不了 Actions 产物，只能读任务日志，用 tools/read_bundle.py 从日志里还原。
# 用法：log_bundle.sh <名字> <目录> <相对路径>...   不存在的路径跳过。
set -uo pipefail
name="$1"; base="$2"; shift 2
cd "$base" || exit 0
files=()
for f in "$@"; do [ -e "$f" ] && files+=("$f"); done
if [ "${#files[@]}" -eq 0 ]; then echo "没有要打包的文件：$name"; exit 0; fi
echo "=====EVERLIT-BUNDLE $name BEGIN====="
tar czf - "${files[@]}" | base64 -w 120
echo "=====EVERLIT-BUNDLE $name END====="
