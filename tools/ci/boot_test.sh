#!/usr/bin/env bash
# 启动测试：装 Forge 服务端，按 pack/ 装服务端模组，然后用同一个世界启动两次。
#   第一次：启动到 "Done"，导出注册表，跑脚本自测，留下一座点亮的灯塔后关服。
#   第二次：确认重启后那座灯塔的登记和方块都还在。
# 结果写到 build/boot/。退出码 0 表示全部通过：两次都启动成功、KubeJS 没有报错、
# 注册表已导出、启动后核对通过、总日志审计通过。
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SERVER="$ROOT/build/server"
OUT="$ROOT/build/boot"
HEAP="${HEAP:-4G}"
LIMIT="${BOOT_LIMIT_SECONDS:-1200}"
PORT=8642

MC="$(python3 -c "import tomllib;print(tomllib.load(open('$ROOT/pack/pack.toml','rb'))['versions']['minecraft'])")"
FORGE="$(python3 -c "import tomllib;print(tomllib.load(open('$ROOT/pack/pack.toml','rb'))['versions']['forge'])")"

rm -rf "$SERVER" "$OUT"
mkdir -p "$SERVER" "$OUT"
STATUS="unknown"
STATUS_SECOND="没有跑"
BOOT_SECONDS=0
BOOT_SECONDS_SECOND=0
WAIT_FAILED=0

finish() {
  local jars=0
  [ -d "$SERVER/mods" ] && jars="$(find "$SERVER/mods" -maxdepth 1 -name '*.jar' | wc -l)"
  [ -d "$SERVER/mods" ] && (cd "$SERVER/mods" && ls -1 *.jar 2>/dev/null | sort) > "$OUT/mods.txt"
  [ -d "$SERVER/crash-reports" ] && cp -r "$SERVER/crash-reports" "$OUT/crash-reports"
  [ -d "$SERVER/kubejs/exported/everlit" ] && cp -r "$SERVER/kubejs/exported/everlit" "$OUT/registry"

  local kjs_errors=0
  if ls "$OUT"/kubejs-logs*/*.log >/dev/null 2>&1; then
    kjs_errors="$(cat "$OUT"/kubejs-logs*/*.log | grep -cE '\[ERR(OR)? *\]' || true)"
  fi
  local dumped="否"
  [ -f "$OUT/registry/items.json" ] && dumped="是"
  {
    echo "# 启动测试结果"
    echo
    echo "| 项目 | 结果 |"
    echo "| --- | --- |"
    echo "| 状态 | $STATUS |"
    echo "| 第二次启动（重启后） | $STATUS_SECOND |"
    echo "| Minecraft / Forge | $MC / $FORGE |"
    echo "| 服务端模组文件数 | $jars |"
    echo "| 启动到 Done 的秒数 | $BOOT_SECONDS |"
    echo "| 第二次启动到 Done 的秒数 | $BOOT_SECONDS_SECOND |"
    echo "| 堆内存上限 | $HEAP |"
    echo "| KubeJS 报错行数 | $kjs_errors |"
    echo "| 自测等待失败次数 | $WAIT_FAILED |"
    echo "| 注册表已导出 | $dumped |"
    if [ "$kjs_errors" != "0" ]; then
      echo; echo "## KubeJS 报错（前 40 行）"; echo; echo '```'
      cat "$OUT"/kubejs-logs*/*.log | grep -E '\[ERR(OR)? *\]' | head -40
      echo '```'
    fi
    if [ "$STATUS" != "done" ]; then
      echo; echo "## 控制台末尾"; echo; echo '```'
      tail -80 "$OUT/console.log" 2>/dev/null
      echo '```'
      if [ -f "$OUT/packwiz-install.log" ]; then
        echo; echo "## packwiz-installer 末尾"; echo; echo '```'
        tail -40 "$OUT/packwiz-install.log"
        echo '```'
      fi
    fi
  } > "$OUT/summary.md"
  if [ -f "$OUT/structure-inventory.log" ]; then
    { echo; cat "$OUT/structure-inventory.log"; } >> "$OUT/summary.md"
  fi

  local verify_rc=0 audit_rc=0
  if [ "$STATUS" = "done" ]; then
    { echo; python3 "$ROOT/tools/ci/verify_boot.py" "$OUT"; } >> "$OUT/summary.md" 2>&1 || verify_rc=1
    { echo; python3 "$ROOT/tools/ci/audit_log.py" "$OUT"; } >> "$OUT/summary.md" 2>&1 || audit_rc=1
    # 主线、两章非科技路线或导出缺失时阻止通过。个别可选物品只提示。
    { echo; python3 "$ROOT/tools/ci/reach.py" "$OUT"; } >> "$OUT/summary.md" 2>&1 || verify_rc=1
  fi
  cat "$OUT/summary.md"
  [ -n "${HTTP_PID:-}" ] && kill "$HTTP_PID" 2>/dev/null
  [ -n "${HOLD_PID:-}" ] && kill "$HOLD_PID" 2>/dev/null
  if [ "$STATUS" = "done" ] && [ "$STATUS_SECOND" = "done" ] && [ "$kjs_errors" = "0" ] && [ "$dumped" = "是" ] \
    && [ "$WAIT_FAILED" = "0" ] && [ "$verify_rc" = "0" ] && [ "$audit_rc" = "0" ]; then exit 0; fi
  exit 1
}

# 启动一次服务端，等到 Done，再等自测结束，然后关服。
# 参数：标签（first 或 second）。结果放在全局变量 RUN_STATUS 和 RUN_SECONDS 里。
run_server() {
  local label="$1" console="$OUT/console-$1.log"
  rm -f stdin.fifo
  mkfifo stdin.fifo
  sleep infinity > stdin.fifo &
  HOLD_PID=$!
  local start now
  start="$(date +%s)"
  bash run.sh nogui < stdin.fifo > "$console" 2>&1 &
  local pid=$!
  RUN_STATUS="timeout"
  RUN_SECONDS=0
  while true; do
    now="$(date +%s)"
    RUN_SECONDS=$((now - start))
    if grep -qE 'Done \([0-9.]+s\)!' "$console" 2>/dev/null; then RUN_STATUS="done"; break; fi
    if ! kill -0 "$pid" 2>/dev/null; then RUN_STATUS="exited-before-done"; break; fi
    if [ "$RUN_SECONDS" -ge "$LIMIT" ]; then RUN_STATUS="timeout"; break; fi
    sleep 5
  done
  if [ "$RUN_STATUS" = "done" ]; then
    # 只认本轮结果文件。首领搜索和连续生产交错执行，新增结果才重计 300 秒，
    # 从 Done 起总计最多等 600 秒。超时仍收集原始日志，不能因停机期间补写而转为通过。
    local result=selftest.json
    if [ "$label" = "second" ]; then result=selftest_second.json; fi
    if ! python3 "$ROOT/tools/ci/wait_selftest.py" "$SERVER/kubejs/exported/everlit/$result" "$pid"; then
      WAIT_FAILED=$((WAIT_FAILED + 1))
    fi
    sleep 3
    echo "stop" > stdin.fifo
    for _ in $(seq 1 36); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 5
    done
  fi
  kill -9 "$pid" 2>/dev/null
  kill "$HOLD_PID" 2>/dev/null
  HOLD_PID=""
  if [ "$label" = "first" ]; then
    cp -f "$console" "$OUT/console.log"
    cp -f "$SERVER/logs/latest.log" "$OUT/latest.log" 2>/dev/null
    mkdir -p "$OUT/kubejs-logs" && cp -f "$SERVER"/logs/kubejs/*.log "$OUT/kubejs-logs/" 2>/dev/null
    # GregTech 的配置（issue #12）：第一次启动时按默认值生成。收进产物，也整份打进运行日志，方便不下载产物就能看
    if [ -f "$SERVER/config/gtceu.yaml" ]; then
      cp -f "$SERVER/config/gtceu.yaml" "$OUT/gtceu.yaml"
      if [ -f "$ROOT/pack/config/gtceu.yaml" ]; then
        # 整合包自带这份配置（design/modfacts/gtceu-config.md）。只打出游戏改过的地方：空的就说明游戏原样读进去了
        echo "== GregTech 配置：整合包自带的和游戏启动后的差别（空=一致）"
        diff "$ROOT/pack/config/gtceu.yaml" "$SERVER/config/gtceu.yaml" || true
        grep -nE "disableManualCompression|harderCharcoalRecipe|hardGlassRecipes|flintAndSteelRequireSteel|hardIronRecipes|removeVanillaOreGen" "$SERVER/config/gtceu.yaml" || true
        echo "== GregTech 配置结束"
      else
        echo "== GregTech 配置 config/gtceu.yaml（第一次启动生成的默认值）"
        cat "$SERVER/config/gtceu.yaml"
        echo "== GregTech 配置结束"
      fi
    fi
    [ -d "$SERVER/logs/almostunified" ] && cp -r "$SERVER/logs/almostunified" "$OUT/almostunified" 2>/dev/null
  else
    cp -f "$SERVER/logs/latest.log" "$OUT/latest-second.log" 2>/dev/null
    mkdir -p "$OUT/kubejs-logs-second" && cp -f "$SERVER"/logs/kubejs/*.log "$OUT/kubejs-logs-second/" 2>/dev/null
  fi
}

echo "== 1/5 安装 Forge $MC-$FORGE 服务端"
cd "$SERVER"
if ! curl -fsSL -o forge-installer.jar "https://maven.minecraftforge.net/net/minecraftforge/forge/${MC}-${FORGE}/forge-${MC}-${FORGE}-installer.jar"; then
  STATUS="forge-download-failed"; finish
fi
if ! java -jar forge-installer.jar --installServer > "$OUT/forge-install.log" 2>&1; then
  STATUS="forge-install-failed"; tail -30 "$OUT/forge-install.log"; finish
fi

echo "== 2/5 按 pack/ 安装服务端模组"
(cd "$ROOT/pack" && exec python3 -m http.server "$PORT" --bind 127.0.0.1 > "$OUT/http.log" 2>&1) &
HTTP_PID=$!
sleep 2
# 引导程序默认会不带凭据访问 GitHub API 查更新，在公共运行器上经常被限流。
# 所以两个文件都直接下载，并用 --bootstrap-no-update 关掉它的自动更新。
fetch_release_asset() {
  # 参数：仓库 文件名
  curl -fsSL --retry 3 -o "$2" "https://github.com/$1/releases/latest/download/$2" && return 0
  if command -v gh >/dev/null 2>&1 && [ -n "${GH_TOKEN:-}" ]; then
    gh release download -R "$1" --pattern "$2" --clobber && return 0
  fi
  return 1
}
if ! fetch_release_asset packwiz/packwiz-installer-bootstrap packwiz-installer-bootstrap.jar \
  || ! fetch_release_asset packwiz/packwiz-installer packwiz-installer.jar; then
  STATUS="packwiz-installer-download-failed"; finish
fi
if ! java -jar packwiz-installer-bootstrap.jar --bootstrap-no-update --bootstrap-main-jar packwiz-installer.jar \
  -g -s server "http://127.0.0.1:${PORT}/pack.toml" > "$OUT/packwiz-install.log" 2>&1; then
  STATUS="mod-install-failed"; finish
fi
# 诊断原始模板与已知拼图池。坐标不同不等于放置失败，不影响导出和发布。
if ! timeout 120s python3 "$ROOT/tools/ci/structure_inventory.py" "$SERVER/mods" \
    "$OUT/structure-inventory.json" > "$OUT/structure-inventory.log" 2>&1; then
  echo "结构清单未生成完整，请检查日志。实际放置错误仍由客户端检查。" >> "$OUT/structure-inventory.log"
fi

echo "== 3/5 写服务端配置"
echo "eula=true" > eula.txt
cat > server.properties <<PROPS
online-mode=false
level-seed=everlit
max-tick-time=-1
view-distance=4
simulation-distance=4
spawn-protection=0
enable-rcon=false
motd=Everlit CI
PROPS
echo "-Xmx${HEAP}" > user_jvm_args.txt
# Almost Unified：只在测试里打开它的几份清单（统一了哪些材料、删了哪些重复配方），随结果一起收走。
# 整合包自己不带这个文件，玩家那边按默认是关的。
if [ -d config/almostunified ]; then
  cat > config/almostunified/debug.json <<'AU'
{"dumpTagMap": false, "dumpDuplicates": true, "dumpUnification": true, "dumpOverview": true, "dumpRecipes": false, "dumpUncoveredRecipes": false}
AU
fi
mkdir -p kubejs/server_scripts kubejs/exported/everlit
cp "$ROOT/tools/ci/everlit_ci_dump.js" kubejs/server_scripts/zz_everlit_ci_dump.js
cp "$ROOT/tools/ci/everlit_ci_selftest.js" kubejs/server_scripts/zz_everlit_ci_selftest.js
# 告诉导出脚本和自测脚本要查什么：自定义标签加任务书用到的标签、任务书文字依赖的物品、任务书应有的数量。
python3 "$ROOT/tools/ci/ci_inputs.py" kubejs/exported/everlit
# 任务书里写到的物品，在游戏里的中文名是什么：从各模组的语言文件里取，供核对文字用。
python3 "$ROOT/tools/ci/lang_names.py" "$SERVER/mods" "$OUT/names_zh.json" > "$OUT/lang-names.log" 2>&1 || true

echo "== 4/5 第一次启动（上限 ${LIMIT} 秒）"
run_server first
STATUS="$RUN_STATUS"
BOOT_SECONDS="$RUN_SECONDS"

if [ "$STATUS" = "done" ]; then
  echo "== 5/5 第二次启动：同一个世界，检查重启后的状态"
  run_server second
  STATUS_SECOND="$RUN_STATUS"
  BOOT_SECONDS_SECOND="$RUN_SECONDS"
fi
finish
