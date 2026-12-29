#!/usr/bin/env bash
# 同一台测试机上起一台真的专服，再用真的客户端连上去。结果在 build/join/。
# 平时的五项里，客户端只进单人世界，专服只有替身玩家。这里补的是隔着网络的那一段。
# 要先有 HeadlessMC、Forge 客户端、run/ 里的客户端文件和 build/server/ 里的专服，见 .github/workflows/join.yml。
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OUT="$ROOT/build/join"; SERVER="$ROOT/build/server"; RUN="$ROOT/run"
mkdir -p "$OUT"

for side in "$SERVER" "$RUN"; do
  mkdir -p "$side/kubejs/exported/everlit" "$side/kubejs/server_scripts" "$side/kubejs/client_scripts" "$side/kubejs/startup_scripts"
  python3 "$ROOT/tools/ci/ci_inputs.py" "$side/kubejs/exported/everlit" > /dev/null
done
cp "$ROOT/tools/ci/join/server.js" "$SERVER/kubejs/server_scripts/zz_everlit_ci_join.js"
cp "$ROOT/tools/ci/join/startup.js" "$RUN/kubejs/startup_scripts/zz_everlit_ci_join.js"
cp "$ROOT/tools/ci/join/client.js" "$RUN/kubejs/client_scripts/zz_everlit_ci_join.js"

cd "$SERVER" || exit 1
echo "eula=true" > eula.txt
printf '%s\n' online-mode=false level-seed=everlit max-tick-time=-1 view-distance=4 simulation-distance=4 \
  spawn-protection=0 enable-rcon=false allow-flight=true "motd=Everlit CI" > server.properties
{ echo "-Xmx3500M"; grep -v '^-Xm[sx]' "$ROOT/tools/server/user_jvm_args.txt"; } > user_jvm_args.txt
rm -f stdin.fifo; mkfifo stdin.fifo
sleep infinity > stdin.fifo & HOLD=$!
bash run.sh nogui < stdin.fifo > "$OUT/server-console.log" 2>&1 & SERVER_PID=$!
for _ in $(seq 1 120); do
  grep -qE 'Done \([0-9.]+s\)!' "$OUT/server-console.log" && break
  kill -0 "$SERVER_PID" 2>/dev/null || break
  sleep 5
done
grep -E 'Done \([0-9.]+s\)!' "$OUT/server-console.log" || echo "专服没有起来"

cd "$ROOT" || exit 1
printf '%s\n' lang:zh_cn renderDistance:4 simulationDistance:5 maxFps:30 mipmapLevels:0 onboardAccessibility:false \
  pauseOnLostFocus:false joinedFirstServer:true skipMultiplayerWarning:true > run/options.txt
(while sleep 5; do
  echo "$(date +%s) $(awk '/MemAvailable/ {printf "avail_mb=%d", $2/1024}' /proc/meminfo) $(ps -C java -o rss= | awk '{s+=$1} END {printf "java_rss_mb=%d", s/1024}')"
done >> "$OUT/memory.txt") & WATCH=$!
# 进旧城那半分钟每秒记一次服务器主线程在做什么。卡顿时看这份就知道卡在哪。
(for _ in $(seq 1 1100); do grep -q '"home":true' "$OUT/server-console.log" && break; sleep 1; done
for _ in $(seq 1 45); do
  date +%T.%N
  timeout 5 "${JAVA_HOME:+$JAVA_HOME/bin/}jstack" "$(pgrep -f unix_args.txt | tail -1)" 2>/dev/null | awk '/^"Server thread"/ {on=1} on {print} on && /^$/ {exit}' | head -45
  sleep 0.6
done > "$OUT/server-stacks.txt") & STACKS=$!
JAVA_TOOL_OPTIONS=-Xmx4300m timeout 1100 xvfb-run java -Dhmc.check.xvfb=true -jar headlessmc-launcher-2.10.0.jar \
  --command launch ".*forge.*" -regex --jvm "-Djava.awt.headless=true" > "$OUT/client-console.log" 2>&1
echo "客户端退出码 $?"
kill "$WATCH" "$STACKS" 2>/dev/null
echo stop > "$SERVER/stdin.fifo"
for _ in $(seq 1 24); do kill -0 "$SERVER_PID" 2>/dev/null || break; sleep 5; done
kill -9 "$SERVER_PID" 2>/dev/null; kill "$HOLD" 2>/dev/null
mkdir -p "$OUT/kubejs-client" "$OUT/kubejs-server"
cp -f run/logs/kubejs/*.log "$OUT/kubejs-client/" 2>/dev/null
cp -f "$SERVER"/logs/kubejs/*.log "$OUT/kubejs-server/" 2>/dev/null
[ -d run/crash-reports ] && cp -r run/crash-reports "$OUT/crash-client"
[ -d "$SERVER/crash-reports" ] && cp -r "$SERVER/crash-reports" "$OUT/crash-server"
mkdir -p "$OUT/screenshots" && cp -f run/screenshots/join-*.png "$OUT/screenshots/" 2>/dev/null
python3 tools/ci/join/report.py "$OUT/client-console.log" "$OUT/server-console.log" | tee "$OUT/summary.md"
