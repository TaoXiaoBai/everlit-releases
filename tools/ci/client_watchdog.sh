#!/usr/bin/env bash
# 客户端测试的看门脚本，由 .github/workflows/client.yml 在后台启动。说明见那里的注释。
out=build/client
limit="${CLIENT_LIMIT_SECONDS:-780}"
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
  echo "$((now - start)) avail_mb=$avail swap_used_mb=$used game_rss_mb=$rss" >> "$out/memory-watch.txt"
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
