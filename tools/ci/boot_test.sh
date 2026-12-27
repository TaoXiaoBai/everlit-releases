#!/usr/bin/env bash
# 启动测试：装 Forge 服务端，从专服包安装模组，然后用同一个世界启动三次。
#   第一次：启动到 "Done"，导出注册表，跑脚本自测，留下一座点亮的灯塔后关服。
#   第二次：确认灯塔的登记和方块都还在，检查专家档首次生效。
#   第三次：核对专家档持久化，实跑各阶机器和工作台专用配方。
# 结果写到 build/boot/。退出码 0 表示全部通过：三次都启动成功、KubeJS 没有报错、
# 注册表已导出、启动后核对通过、总日志审计通过。
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SERVER="$ROOT/build/server"
OUT="$ROOT/build/boot"
HEAP="${HEAP:-4G}"
LIMIT="${BOOT_LIMIT_SECONDS:-1200}"

MC="$(python3 -c "import tomllib;print(tomllib.load(open('$ROOT/pack/pack.toml','rb'))['versions']['minecraft'])")"
FORGE="$(python3 -c "import tomllib;print(tomllib.load(open('$ROOT/pack/pack.toml','rb'))['versions']['forge'])")"

rm -rf "$SERVER" "$OUT"
mkdir -p "$SERVER" "$OUT"
STATUS="unknown"
STATUS_SECOND="没有跑"
STATUS_EXPERT="没有跑"
BOOT_SECONDS=0
BOOT_SECONDS_SECOND=0
BOOT_SECONDS_EXPERT=0
WAIT_FAILED=0

finish() {
  local jars=0
  [ -d "$SERVER/mods" ] && jars="$(find "$SERVER/mods" -maxdepth 1 -name '*.jar' | wc -l)"
  [ -d "$SERVER/mods" ] && (cd "$SERVER/mods" && ls -1 *.jar 2>/dev/null | sort) > "$OUT/mods.txt"
  [ -d "$SERVER/crash-reports" ] && cp -r "$SERVER/crash-reports" "$OUT/crash-reports"
  [ -d "$SERVER/kubejs/exported/everlit" ] && cp -r "$SERVER/kubejs/exported/everlit" "$OUT/registry"
  for round in second expert; do
    if [ -d "$SERVER/kubejs/exported/everlit-$round" ]; then
      mkdir -p "$OUT/$round" && cp -r "$SERVER/kubejs/exported/everlit-$round" "$OUT/$round/registry"
    fi
  done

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
    echo "| 第三次启动（专家档） | $STATUS_EXPERT |"
    echo "| Minecraft / Forge | $MC / $FORGE |"
    echo "| 服务端模组文件数 | $jars |"
    if [ -n "${bundle:-}" ] && [ -s "$bundle" ]; then
      echo "| 实测服务端包 | $(basename "$bundle") | $(sha256sum "$bundle" | cut -d' ' -f1) |"
    fi
    echo "| 启动到 Done 的秒数 | $BOOT_SECONDS |"
    echo "| 第二次启动到 Done 的秒数 | $BOOT_SECONDS_SECOND |"
    echo "| 第三次启动到 Done 的秒数 | $BOOT_SECONDS_EXPERT |"
    # 原有秒数列供工作流取值，告警另列，不改变启动判定。
    if [ "$STATUS" = done ] && [ "$STATUS_SECOND" = done ] && [ "$STATUS_EXPERT" = done ]; then
      if (( BOOT_SECONDS > 300 || BOOT_SECONDS_SECOND > 300 || BOOT_SECONDS_EXPERT > 300 )); then
        echo "| 专服启动耗时 | **告警**，有一次超过 300 秒 |"
      else
        echo "| 专服启动耗时 | 未超过 300 秒 |"
      fi
    fi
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
    { echo; echo "## 六家专家档可达性"; python3 "$ROOT/tools/ci/reach.py" "$OUT/expert" --expert; } >> "$OUT/expert-reach.md" 2>&1 || verify_rc=1
    cat "$OUT/expert-reach.md" >> "$OUT/summary.md"
  fi
  cat "$OUT/summary.md"
  [ -n "${HOLD_PID:-}" ] && kill "$HOLD_PID" 2>/dev/null
  if [ "$STATUS" = "done" ] && [ "$STATUS_SECOND" = "done" ] && [ "$STATUS_EXPERT" = "done" ] && [ "$kjs_errors" = "0" ] && [ "$dumped" = "是" ] \
    && [ "$WAIT_FAILED" = "0" ] && [ "$verify_rc" = "0" ] && [ "$audit_rc" = "0" ]; then exit 0; fi
  exit 1
}

# 启动一次服务端，等到 Done，再等自测结束，然后关服。
# 参数：标签（first、second 或 expert）。结果放在全局变量 RUN_STATUS 和 RUN_SECONDS 里。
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
    if [ "$label" != "first" ]; then result="selftest_${label}.json"; fi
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
    cp -f "$SERVER/logs/latest.log" "$OUT/latest-$label.log" 2>/dev/null
    mkdir -p "$OUT/kubejs-logs-$label" && cp -f "$SERVER"/logs/kubejs/*.log "$OUT/kubejs-logs-$label/" 2>/dev/null
  fi
}

echo "== 1/6 导出专服包并核对摘要"
if ! bundle="$(python3 "$ROOT/tools/ci/server_export.py" "$OUT")" ||
    ! (cd "$OUT" && sha256sum -c "$(basename "$bundle").sha256") ||
    ! unzip -q "$bundle" -d "$SERVER"; then
  STATUS="server-export-failed"; finish
fi
cd "$SERVER" || exit 1
echo "== 2/6 从包内清单安装 Forge $MC-$FORGE 和专服模组"
# 沿用原有 CI 的 Forge 下载步骤，安装前由包内脚本核对固定摘要。
if ! curl -fsSL -o forge-installer.jar "https://maven.minecraftforge.net/net/minecraftforge/forge/${MC}-${FORGE}/forge-${MC}-${FORGE}-installer.jar"; then
  STATUS="forge-download-failed"; finish
fi
if ! python3 everlit_server.py install > "$OUT/packwiz-install.log" 2>&1; then
  STATUS="server-install-failed"; tail -30 "$OUT/packwiz-install.log"; finish
fi
if ! python3 "$ROOT/tools/ci/spawn_safety.py" "$SERVER"; then
  STATUS="structure-set-mismatch"; finish
fi
# 诊断原始模板与已知拼图池。坐标不同不等于放置失败，不影响导出和发布。
if ! timeout 120s python3 "$ROOT/tools/ci/structure_inventory.py" "$SERVER/mods" \
    "$OUT/structure-inventory.json" > "$OUT/structure-inventory.log" 2>&1; then
  echo "结构清单未生成完整，请检查日志。实际放置错误仍由客户端检查。" >> "$OUT/structure-inventory.log"
fi

echo "== 3/6 写服务端配置"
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
# 随专服包发的回收器参数也在测试里用上，只换掉内存大小：这样发出去的参数至少真的启动过。
grep -v '^-Xm[sx]' "$ROOT/tools/server/user_jvm_args.txt" >> user_jvm_args.txt
# Almost Unified：只在测试里打开它的几份清单（统一了哪些材料、删了哪些重复配方），随结果一起收走。
# 整合包自己不带这个文件，玩家那边按默认是关的。
if [ -d config/almostunified ]; then
  cat > config/almostunified/debug.json <<'AU'
{"dumpTagMap": false, "dumpDuplicates": true, "dumpUnification": true, "dumpOverview": true, "dumpRecipes": false, "dumpUncoveredRecipes": false}
AU
fi
mkdir -p kubejs/server_scripts kubejs/startup_scripts || finish
# JsonIO.write 需要现成目录。首次普通、首次生效、专家重启分别保留完整导出。
mkdir -p kubejs/exported/everlit kubejs/exported/everlit-second kubejs/exported/everlit-expert || finish
cp "$ROOT/tools/ci/everlit_ci_meter.js" kubejs/startup_scripts/zz_everlit_ci_meter.js
cp "$ROOT/tools/ci/everlit_ci_dump.js" kubejs/server_scripts/zz_everlit_ci_dump.js
cp "$ROOT/tools/ci/everlit_ci_selftest.js" kubejs/server_scripts/zz_everlit_ci_selftest.js
# 告诉导出脚本和自测脚本要查什么：自定义标签加任务书用到的标签、任务书文字依赖的物品、任务书应有的数量。
python3 "$ROOT/tools/ci/ci_inputs.py" kubejs/exported/everlit
# 任务书里写到的物品，在游戏里的中文名是什么：从各模组的语言文件里取，供核对文字用。
python3 "$ROOT/tools/ci/lang_names.py" "$SERVER/mods" "$OUT/names_zh.json" > "$OUT/lang-names.log" 2>&1 || true

echo "== 4/6 第一次启动（上限 ${LIMIT} 秒）"
run_server first
STATUS="$RUN_STATUS"
BOOT_SECONDS="$RUN_SECONDS"

if [ "$STATUS" = "done" ]; then
  echo "== 5/6 第二次启动：同一个世界，检查重启后的状态"
  printf '%s\n' '{"second":true}' > kubejs/exported/everlit/second_round.json || finish
  run_server second
  STATUS_SECOND="$RUN_STATUS"
  BOOT_SECONDS_SECOND="$RUN_SECONDS"
fi
if [ "$STATUS_SECOND" = "done" ]; then
  echo "== 6/6 第三次启动：专家档重启与各阶产线实跑"
  printf '%s\n' '{"expert":true}' > kubejs/exported/everlit/expert_round.json || finish
  run_server expert
  STATUS_EXPERT="$RUN_STATUS"
  BOOT_SECONDS_EXPERT="$RUN_SECONDS"
fi
finish
