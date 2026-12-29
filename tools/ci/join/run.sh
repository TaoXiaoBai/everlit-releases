#!/usr/bin/env bash
# 同一台测试机上起一台真的专服，再用真的客户端连上去。结果在 build/join/。
# 平时的五项里，客户端只进单人世界，专服只有替身玩家。这里补的是隔着网络的那一段。
# 要先有 HeadlessMC、Forge 客户端、run/ 里的客户端文件和 build/server/ 里的专服，见 .github/workflows/join.yml。
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OUT="$ROOT/build/join"; SERVER="$ROOT/build/server"; RUN="$ROOT/run"
mkdir -p "$OUT"

# 两份发行内容里都不能有测试脚本。要在装进测试脚本之前查。
grep -rlE "everlit_ci|everlit-join" "$SERVER/kubejs" "$RUN/kubejs" > "$OUT/leaked.txt"
scan=$?
# 只有退出码 1 表示两份都查完且没有命中。目录缺失、读失败也要保留失败记录。
if [ "$scan" -ne 1 ]; then
  if [ "$scan" -eq 0 ]; then
    echo "发行内容里混进了测试脚本"
  else
    echo "发行内容扫描失败" >> "$OUT/leaked.txt"
  fi
  : > "$OUT/client-console.log"
  python3 "$ROOT/tools/ci/join/report.py" "$OUT" | tee "$OUT/summary.md"
  exit 0
fi

for side in "$SERVER" "$RUN"; do
  mkdir -p "$side/kubejs/exported/everlit" "$side/kubejs/server_scripts" "$side/kubejs/client_scripts" "$side/kubejs/startup_scripts"
  python3 "$ROOT/tools/ci/ci_inputs.py" "$side/kubejs/exported/everlit" > /dev/null
done
cp "$ROOT/tools/ci/join/server.js" "$SERVER/kubejs/server_scripts/zz_everlit_ci_join.js"
cp "$ROOT/tools/ci/join/startup.js" "$RUN/kubejs/startup_scripts/zz_everlit_ci_join.js"
cp "$ROOT/tools/ci/join/client.js" "$RUN/kubejs/client_scripts/zz_everlit_ci_join.js"

cd "$SERVER" || exit 1
echo "eula=true" > eula.txt
# 关掉了身份校验，所以只听本机。发行用的设置不动。
printf '%s\n' server-ip=127.0.0.1 online-mode=false level-seed=everlit max-tick-time=-1 view-distance=4 simulation-distance=4 \
  spawn-protection=0 enable-rcon=false allow-flight=true "motd=Everlit CI" > server.properties
# Forge 默认在局域网里广播专服，会另开一个 UDP 端口。测试服不广播，发行版照旧。
mkdir -p world/serverconfig
[ -f defaultconfigs/forge-server.toml ] && cp defaultconfigs/forge-server.toml world/serverconfig/forge-server.toml
if grep -q advertiseDedicatedServerToLan world/serverconfig/forge-server.toml 2>/dev/null; then
  sed -i 's/advertiseDedicatedServerToLan *=.*/advertiseDedicatedServerToLan = false/' world/serverconfig/forge-server.toml
else
  printf '[server]\nadvertiseDedicatedServerToLan = false\n' >> world/serverconfig/forge-server.toml
fi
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
# 开测之前核对监听地址，有一个不是回环就停下，客户端不启动。
GAMEPID="$(pgrep -f unix_args.txt | tail -1)"
ss -Hlntup 2>/dev/null | grep "pid=${GAMEPID:-没有进程}," | awk '{print $1, $5}' | sort -u > "$OUT/listen.txt"
cat "$OUT/listen.txt"
if ! grep -q '^tcp .*:25565$' "$OUT/listen.txt" || grep -vqE '^(tcp|udp) (127\.0\.0\.1|\[::ffff:127\.0\.0\.1\]|\[::1\]):[0-9]+$' "$OUT/listen.txt"; then
  echo "监听地址不只是本机，不往下测"
  # 留一份全部线程的快照，查得到是谁开的端口
  "${JAVA_HOME:+$JAVA_HOME/bin/}jstack" -l "$GAMEPID" > "$OUT/listen-threads.txt" 2>&1
  echo stop > stdin.fifo; sleep 20; kill -9 "$SERVER_PID" 2>/dev/null; kill "$HOLD" 2>/dev/null
  : > "$OUT/client-console.log"
  python3 "$ROOT/tools/ci/join/report.py" "$OUT" | tee "$OUT/summary.md"
  exit 0
fi
# 客户端启动要好几分钟，趁这时候测登录到一半停住的连接多久才断：一个完全不出声，一个每隔几秒来一个字节。
python3 "$ROOT/tools/ci/join/slow_login.py" silent > "$OUT/login-silent.txt" 2>&1 & SILENT=$!
python3 "$ROOT/tools/ci/join/slow_login.py" drip > "$OUT/login-drip.txt" 2>&1 & DRIP=$!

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
# 管理权限由这里的控制台给，要等客户端先证明普通玩家打不开难度选择。玩家自己没有提权的指令。
wait_for_client_step() {
  local i
  for i in $(seq 1 1100); do
    grep -q "\[everlit-join\] step $1$" "$OUT/client-console.log" && return 0
    sleep 1
  done
  return 1
}
: > "$OUT/client-console.log"
(wait_for_client_step "1 op" || exit 1
grep -Fq "[everlit-join] ok 不是管理员打不开难度选择 |" "$OUT/client-console.log" || exit 1
echo "op EverlitJoin" > "$SERVER/stdin.fifo"
# 全部测完以后把客户端冻住，当作网线被拔掉，看服务器多久认定它离线。
wait_for_client_step "2 freeze" || exit 1
GAME="$(pgrep -f 'launchTarget forgeclient' | tail -1)"
[ -n "$GAME" ] && kill -STOP "$GAME" && date +%T > "$OUT/frozen.txt" && sleep 60 && kill -CONT "$GAME") & CONSOLE=$!
JAVA_TOOL_OPTIONS=-Xmx4300m timeout 1200 xvfb-run java -Dhmc.check.xvfb=true -jar headlessmc-launcher-2.10.0.jar \
  --command launch ".*forge.*" -regex --jvm "-Djava.awt.headless=true" > "$OUT/client-console.log" 2>&1
echo "客户端退出码 $?"
kill "$WATCH" "$STACKS" "$CONSOLE" 2>/dev/null; wait "$SILENT" "$DRIP"; cat "$OUT"/login-*.txt
echo stop > "$SERVER/stdin.fifo"
for _ in $(seq 1 24); do kill -0 "$SERVER_PID" 2>/dev/null || break; sleep 5; done
kill -9 "$SERVER_PID" 2>/dev/null; kill "$HOLD" 2>/dev/null
mkdir -p "$OUT/kubejs-client" "$OUT/kubejs-server"
cp -f run/logs/kubejs/*.log "$OUT/kubejs-client/" 2>/dev/null
cp -f "$SERVER"/logs/kubejs/*.log "$OUT/kubejs-server/" 2>/dev/null
[ -d run/crash-reports ] && cp -r run/crash-reports "$OUT/crash-client"
[ -d "$SERVER/crash-reports" ] && cp -r "$SERVER/crash-reports" "$OUT/crash-server"
mkdir -p "$OUT/screenshots" && cp -f run/screenshots/join-*.png "$OUT/screenshots/" 2>/dev/null
python3 tools/ci/join/report.py "$OUT" | tee "$OUT/summary.md"
