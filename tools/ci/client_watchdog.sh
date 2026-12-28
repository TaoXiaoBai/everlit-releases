#!/usr/bin/env bash
# 客户端测试的看门脚本，由 .github/workflows/client.yml 在后台启动。说明见那里的注释。
out=build/client
limit="${CLIENT_LIMIT_SECONDS:-1200}"
start=$(date +%s)
for i in $(seq 1 400); do
  sleep 5
  now=$(date +%s)
  avail=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
  swapfree=$(awk '/SwapFree/ {print int($2/1024)}' /proc/meminfo)
  swaptotal=$(awk '/SwapTotal/ {print int($2/1024)}' /proc/meminfo)
  used=$((swaptotal - swapfree))
  # 仅汇总本次游戏 JVM 的常驻内存，不记录启动参数。
  rss=$(ps -C java -o rss=,args= | awk '/--gameDir/ && $1 > max {max=$1} END {print int(max/1024)}')
  # 堆里实际占了多少：常驻内存里混着堆外和软件渲染的显存，定不了该给玩家建议多大的堆。
  # jstat 读的是游戏 JVM 自己的统计（单位 KB）：S0U S1U EU OU 四项相加是已用的堆，OU 是老年代。
  # 读不到（进程还没起来、已经退出）就记 0，不影响别的。
  pid=$(ps -C java -o pid=,args= | awk '/--gameDir/ {print $1; exit}')
  heap=0; old=0
  if [ -n "$pid" ]; then
    read -r heap old <<< "$("${JAVA_HOME:+$JAVA_HOME/bin/}jstat" -gc "$pid" 2>/dev/null | awk 'NR==1 {for (i=1;i<=NF;i++) c[$i]=i} NR==2 {printf "%d %d", ($c["S0U"]+$c["S1U"]+$c["EU"]+$c["OU"])/1024, $c["OU"]/1024}')"
  fi
  echo "$((now - start)) avail_mb=$avail swap_used_mb=$used game_rss_mb=$rss heap_used_mb=${heap:-0} old_used_mb=${old:-0}" >> "$out/memory-watch.txt"
  if ls run/crash-reports/*.txt > /dev/null 2>&1; then
    sleep 10
    echo "出现了崩溃报告" > "$out/watchdog.txt"
    pkill -f -- "--gameDir"
    break
  fi
  if [ "$used" -gt 4096 ]; then
    echo "换出去的内存达到 ${used} MB，物理内存不够" > "$out/watchdog.txt"
    pkill -9 -f -- "--gameDir"
    break
  fi
  if [ $((now - start)) -gt "$limit" ]; then
    echo "过了 $limit 秒还没结束" > "$out/watchdog.txt"
    pkill -9 -f -- "--gameDir"
    break
  fi
done
