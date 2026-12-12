#!/usr/bin/env bash
# 做出“能公开发布”的压缩包：模组一律引用 CurseForge 上的文件，包里不带别人的模组文件。
# 由 .github/workflows/pack.yml 的导出任务和 release.yml 在普通导出之后调用。
# 用法: bash tools/ci/cf_export.sh <普通导出的压缩包> <输出目录> <输出的压缩包文件名>
# 标准输出的最后一行是 embedded=<还带着几个模组文件>；做不出来时是 embedded=?
#
# 为什么要多这一步：清单上大多数模组的元数据来自 Modrinth，packwiz 导出 CurseForge 格式时
# 只能把这些文件直接打进包里。这里按文件指纹去 CurseForge 认（packwiz curseforge detect），
# 认出来的是同一个文件，换成引用；认不出来的仍然留在包里，并在报告里列出来。
# 做法：把 pack/ 拷一份；把普通压缩包里带的每个模组文件放进副本的 mods/，同时删掉它原来的元数据；
# detect；在副本里再导出一次。仓库里的 pack/ 不动。
set +e
ZIP="$1"
OUT="$2"
NAME="$3"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$OUT/cf-work"
rm -rf "$WORK" "$OUT/$NAME" && mkdir -p "$WORK"
cp -r "$ROOT/pack" "$WORK/pack"
unzip -q -o "$ZIP" 'overrides/mods/*.jar' -d "$WORK/unz" 2> "$WORK/unzip.log"
python3 "$ROOT/tools/ci/cf_export.py" prepare "$WORK/pack" "$WORK/unz/overrides/mods" > "$WORK/prepare.log" 2>&1
(cd "$WORK/pack" && packwiz refresh && packwiz curseforge detect) > "$WORK/detect.log" 2>&1
(cd "$WORK/pack" && packwiz refresh && packwiz curseforge export -o "../out.zip") > "$WORK/export.log" 2>&1
[ -f "$WORK/out.zip" ] && cp "$WORK/out.zip" "$OUT/$NAME"
python3 "$ROOT/tools/ci/cf_export.py" report "$WORK" "$ZIP" "$OUT/$NAME" > "$OUT/cf-export.md" 2> "$WORK/report.err"
cp "$WORK/detect.log" "$OUT/cf-detect.log" 2>/dev/null
cat "$WORK/prepare.log" "$WORK/report.err" 2>/dev/null
rm -rf "$WORK"
grep -m1 '^embedded=' "$OUT/cf-export.md" || echo "embedded=?"
exit 0
