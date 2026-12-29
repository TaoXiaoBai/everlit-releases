#!/usr/bin/env python3
"""整理无界面客户端启动的结果。

用法: python tools/ci/inspect_client.py build/client <启动步骤的结果 success|failure|...>
输出 Markdown；最后一行之前打印 state= 和 desc= 两行供工作流读取。判为通过的条件：
启动步骤成功、进入过单人世界、没有崩溃报告、本包的资源没有加载报错、单人世界自动测试全部通过、EMI 载入了全部插件。
"""
import gzip
import re
import sys
import zlib
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path

import compat_errors
import world_probe

LINE = re.compile(r"^\[[^\]]*\] \[[^\]]*/(?P<level>[A-Z]+)\] \[(?P<logger>[^\]]*)\]: (?P<msg>.*)$")
RESOURCE = re.compile(r"Missing textures in model|Unable to load model|Using missing texture|Missing sprite|Unable to resolve texture|Failed to load model|Couldn't load|Missing model", re.I)


def midnight_prefix(out, latest):
    """只补本轮跨日的 latest.log 前段。缺证据时保留原有的缺版本失败。"""
    if out != Path("build/client") or not latest or any("ModLauncher running:" in line for line in latest):
        return []

    def stamp(line):
        return datetime.strptime(line[:24], "[%d%b%Y %H:%M:%S.%f]")

    logs = Path("run/logs")
    try:
        # client.yml 在启动前写 memory.txt。仅接受本次作业时限内跨过的那一个午夜。
        start = datetime.fromtimestamp((out / "memory.txt").stat().st_mtime)
        after = stamp(latest[0])
        if after.date() != start.date() + timedelta(days=1) or after - start > timedelta(minutes=25):
            return []
        part = logs / f"{start:%Y-%m-%d}-1.log.gz"
        debug = logs / "debug.log"
        if list(logs.glob(f"{start:%Y-%m-%d}-*.log.gz")) != [part]:
            return []
        if any(p.is_symlink() or not p.is_file() for p in (part, debug)):
            return []
        limit = 32 * 1024 * 1024
        with gzip.open(part) as stream:
            data = stream.read(limit + 1)
        if len(data) > limit or not data.endswith(b"\n") or data.count(b"ModLauncher running:") != 1:
            return []
        prefix = data.decode("utf-8").splitlines()
        launch = stamp(prefix[0])
        if "ModLauncher running:" not in prefix[0] or launch.date() != start.date() or launch < start:
            return []
        # Forge 的 debug.log 在启动时轮转，不按日切分。只用它核对两段首行，不混入 DEBUG 内容。
        with debug.open(encoding="utf-8", errors="replace") as witness:
            if witness.readline().rstrip("\n") != prefix[0]:
                return []
            for line in witness:
                if "ModLauncher running:" in line:
                    return []
                if line.rstrip("\n") == latest[0]:
                    return prefix
    except (OSError, EOFError, ValueError, zlib.error):
        pass
    return []


def menu_timing(lines, limit=180):
    """Forge latest.log 用本地时间。只认本轮真正打开的原版或冰火标题界面。"""
    start = None
    for line in lines:
        stamp = re.match(r"^\[(?:[^\]]* )?(\d\d):(\d\d):(\d\d)(?:[.,]\d+)?\]", line)
        if not stamp:
            continue
        h, m, sec = map(int, stamp.groups())
        now = h * 3600 + m * 60 + sec
        if "ModLauncher running:" in line:
            start = now
        elif start is not None and re.search(
                r"\[everlit-ci\] screen: .* -> (?:net\.minecraft\.client\.gui\.screens\.TitleScreen|"
                r"com\.github\.alexthe666\.iceandfire\.client\.gui\.IceAndFireMainMenu)\s*$", line):
            elapsed = (now - start) % 86400
            return ("**告警**" if elapsed > limit else "记录", f"{elapsed} 秒，告警线 {limit} 秒")
    return "**告警**", "未找到启动或主菜单事件，无法计时"


# 仅供摘要分组。不得跳过崩溃、兼容性、资源、联网或游戏自测的既有检查。
# 键为来源与完整首行，必要时还要对照紧跟的异常栈和调用方。
ERROR_BASELINE = {
    ("EMI/", "Exception thrown registering repair recipes"):
        (28, ("java.lang.ArrayIndexOutOfBoundsException: Index 0 out of bounds for length 0",
              "dev.emi.emi.VanillaPlugin.addRepair(VanillaPlugin.java:")),
    ("pneumaticcraft/", "detected someone trying to get recipes for PneumaticCraftRecipeType"
     "[pneumaticcraft:fuel_quality] with no world available - returning empty recipe list"): (24, ()),
    ("net.minecraft.client.Minecraft/", "Failed to verify authentication"):
        (1, ("com.mojang.authlib.exceptions.InvalidCredentialsException: Status: 401",)),
    ("net.minecraft.client.multiplayer.AccountProfileKeyPairManager/", "Failed to retrieve profile key pair"):
        (1, ("java.io.IOException: Could not retrieve profile key pair",)),
    ("net.minecraft.client.sounds.SoundEngine/SOUNDS", "Error starting SoundSystem. Turning off sounds & music"):
        (1, ("java.lang.IllegalStateException: Failed to open OpenAL device",)),
    ("structurize/", "-" * 65): (1, ("Invalid DataFixer detected", "org.embeddedt.modernfix.dfu.LazyDataFixer")),
    ("ModernFix/", "A mod is calling registerReloadListener at the wrong time. This will cause random concurrency "
     "crashes when ModernFix is not installed. Please report this to them. If you are a modder, refer to "
     "https://github.com/embeddedt/ModernFix/wiki/registerReloadListener-called-on-wrong-thread for more information."):
        (1, ("it.zerono.mods.zerocore.internal.proxy.ClientProxy.addResourceReloadListener",)),
    ("Embeddium-MixinTaintDetector/", "Mod mixin into Embeddium internals detected. This instance is now tainted. "
     "The Embeddium team does not provide any guarantee of support for issues encountered while such mods are installed."):
        (1, ("Mod(s) [fusion] are modifying Embeddium class me.jellysquid.mods.sodium.client.world.WorldSlice",)),
}


def new_errors(lines):
    seen, new = Counter(), Counter()
    for i, line in enumerate(lines):
        match = LINE.match(line)
        if not match or match["level"] not in ("ERROR", "FATAL"):
            continue
        key = match["logger"], match["msg"].strip()
        limit, expected = ERROR_BASELINE.get(key, (0, ()))
        following = []
        for detail in lines[i+1:i+7]:
            if LINE.match(detail):
                if not following and key[0] == "Embeddium-MixinTaintDetector/" and "/WARN]" in detail:
                    following.append(detail)
                break
            following.append(detail)
        stack = "\n".join(following)
        if key[0] == "EMI/" and limit:
            site = re.search(r"dev\.emi\.emi\.VanillaPlugin\.addRepair\(VanillaPlugin\.java:(\d+)\)", stack)
            location = site[1] if site else ""
            limit = {"498": 17, "502": 11}.get(location, 0)
            key = (key[0], key[1] + " @" + location)
        seen[key] += 1
        if match["level"] == "FATAL" or seen[key] > limit or any(x not in stack for x in expected):
            new[key] += 1
    return new


def anchor_cards(lines):
    """七张备料卡必须逐张匹配。缺页、重页、未翻译、行序或空行变化均报错。"""
    import json
    keys = {f"ch{n}_anchors" for n in range(2, 7)} | {"gridkit_basic_case", "gridkit_reinforced_case"}
    source = Path(__file__).resolve().parents[2] / "design/sheets/quests.json"
    book = json.loads(source.read_text(encoding="utf-8"))
    # 正文在屏幕上按面板宽度排过行，和生成语言文件时用同一套规则
    sys.path.insert(0, str(source.parents[2] / "tools"))
    from everlit_quests import wrap_zh
    wanted = {q["key"]: [q["title"], *(wrap_zh(t) if t.strip() else t for t in q["text"])] for ch in book["chapters"]
              for q in ch["quests"] if q["key"] in keys}
    prefix = "[everlit-ci] anchor-card: "
    seen = set()
    for line in lines:
        if prefix not in line:
            continue
        try:
            row = json.loads(line.split(prefix, 1)[1])
        except ValueError:
            return False, "备料卡记录损坏"
        if not isinstance(row, list) or len(row) != 2 or not isinstance(row[0], str):
            return False, "备料卡格式不对"
        key, texts = row
        if key in seen or key not in wanted or texts != wanted[key]:
            return False, f"备料卡重复或文字不符 {key}"
        seen.add(key)
    if seen != keys:
        return False, "缺少 " + "、".join(sorted(keys - seen))
    return True, f"{len(seen)}/7，标题与 {sum(len(x) - 1 for x in wanted.values())} 行说明一致"


def model_errors(lines):
    return [key for key in ("industrialforegoing:transporter#inventory", "supplementaries:block/hanging_flower_pot_rope")
            if any(f"Exception baking {key}:" in line for line in lines)]


def structure_errors(lines):
    # 锚点随模板而异。只识别这两类游戏报错，不依赖某份存档的坐标。
    counts = Counter()
    for line in lines:
        if "/ERROR]" not in line and "/FATAL]" not in line:
            continue
        if "Hanging entity at invalid position:" in line:
            counts["anchor"] += 1
        if "SculkSensorBlockEntity" in line and "No key selector" in line:
            counts["sensor"] += 1
    return counts


def hold_complete(records):
    # 迟到的结果文件不能把界面已超时改成通过。
    return len(records) == 1 and "真玩家自测结束=true" in records[0] and "超时=false" in records[0]


def profile_client(out):
    """核对 CI 新建实例实际写回的设置。"""
    import json
    root = Path("run")
    if not (root / "mods").is_dir() or out != Path("build/client"):
        return []
    values = {}
    for name in ("embeddium-options.json", "entityculling.json", "immediatelyfast.json",
                 "modernfix-mixins.properties", "forge-client.toml", "forge-common.toml",
                 "ferritecore-mixin.toml"):
        p = root / "config" / name
        if not p.is_file():
            continue
        if name.endswith(".json"):
            raw = json.loads(p.read_text())
            def scalars(obj):
                return {k: scalars(v) if isinstance(v, dict) else v for k, v in obj.items()
                        if isinstance(v, (dict, bool, int, float)) or
                        (isinstance(v, str) and re.fullmatch("[A-Z_]+", v))}
            values[name] = scalars(raw)
        else:
            values[name] = [s.strip() for s in p.read_text().splitlines()
                            if re.fullmatch(r"#?\s*[\w.-]+\s*=\s*(true|false|[0-9]+)", s.strip(), re.I)]
    (out / "profile.json").write_text(json.dumps(dict(values=values), indent=2))
    # packwiz refresh 之后仍需保留已有实例的个人配置。
    import tomllib
    from cf_export import PLAYER_CONFIGS
    index = tomllib.loads(Path("pack/index.toml").read_text(encoding="utf-8"))
    preserved = {e["file"] for e in index["files"] if e.get("preserve") is True}
    expected = {"embeddium-options.json": {"quality.weather_quality": "FAST",
                                           "advanced.cpu_render_ahead_limit": 2},
                "entityculling.json": {"configVersion": 9, "sleepDelay": 15, "safeMode": True, "tickCulling": True}}
    errors = [f"{p} 缺少 preserve" for p in PLAYER_CONFIGS if p not in preserved]
    for name, settings in expected.items():
        for key, target in settings.items():
            actual = values.get(name)
            for part in key.split("."):
                actual = actual.get(part) if isinstance(actual, dict) else None
            if actual != target:
                errors.append(f"{name} {key}={actual}，应为 {target}")
    # 模型按需加载是整合包自己带的设置。不开时 4608 MiB 的堆进不了世界（issue #194）。
    if "mixin.perf.dynamic_resources=true" not in values.get("modernfix-mixins.properties", []):
        errors.append("modernfix-mixins.properties 里没有 mixin.perf.dynamic_resources=true")
    return errors


def client_mod_errors(specs, installed):
    """核对 packwiz 安装时的清单。之后测试器还会向 run/mods 添加测试模组。"""
    import tomllib
    expected = set()
    for spec in specs.glob("*.pw.toml"):
        meta = tomllib.loads(spec.read_text(encoding="utf-8"))
        if meta["side"] in ("client", "both"):
            expected.add(meta["filename"])
    if not expected:
        return ["未找到客户端模组清单"]
    if not installed.is_file():
        return ["缺少安装后的 mods.txt"]
    actual = {line for line in installed.read_text(encoding="utf-8").splitlines() if line.endswith(".jar")}
    return (["少装 " + name for name in sorted(expected - actual)] +
            ["多装 " + name for name in sorted(actual - expected)])



VANILLA_MENU = "net.minecraft.client.gui.screens.TitleScreen"


def menu_check(screens):
    """主菜单必须实际记录到原版界面。没有界面记录不算通过：那只说明没看到。"""
    menus = sorted({part for s in screens for part in s.split(" -> ")
                    if re.search(r"MainMenu|TitleScreen", part.rsplit(".", 1)[-1])})
    if not screens:
        return False, "日志里没有界面切换记录，无法确认主菜单"
    if not menus:
        return False, "没有记录到主菜单"
    return menus == [VANILLA_MENU], "；".join(menus)


def leaf_samples(data, leaves):
    """Require one independent, successful double-chest observation per configured loot table."""
    import json

    prefix = "散页入箱 "
    expected = {row["table"] for row in leaves}
    if data.get("leaf_done") is not True or len(leaves) != 80 or len(expected) != 80:
        return False, "散页未跑完，或源表缺项、重复"
    rows = [r for r in data["results"] if r["name"].startswith(prefix)]
    if len(rows) != len(expected) or {r["name"][len(prefix):] for r in rows} != expected:
        return False, "散页抽样有缺失、重复或多余的表"
    previous = -1
    times = []
    for row in rows:
        name = row["name"][len(prefix):]
        try:
            d = json.loads(row["detail"])
            # Rhino 的 JSON.stringify 会把 1 写成 1.0。接受数学整数，拒绝布尔、分数和非有限值。
            if row["ok"] is not True or not all(
                    type(d[k]) is int or (type(d[k]) is float and d[k].is_integer()) for k in (
                    "tick", "ms", "capacity", "dirty", "inserted", "used", "count")):
                return False, f"{name} 抽样失败或缺字段"
            if not (d["tick"] > previous and d["ms"] >= 0 and d["capacity"] == 54 and d["dirty"] == 0
                    and 0 < d["used"] == d["inserted"] <= 54 and d["count"] == 1):
                return False, f"{name} 抽样时序或物品数量不符"
            previous = d["tick"]
            times.append((int(d["ms"]), name))
        except (ValueError, KeyError, TypeError):
            return False, f"{name} 缺少抽样记录"
    ms, name = max(times)
    return True, f"{len(rows)} 张表分刻填箱，累计 {sum(t for t, _ in times)} ms，最慢 {name} {ms} ms"


TIER_CHECKS = (
    "没选难度时按标准档走，查询不改档", "选标准档以后首日内还能改", "旅人档当场生效并锁定", "锁定旅人档以后不能再开专家档",
    "选难度测试后恢复成没选过", "旅人档认得出 42 项交差", "标准档不替玩家记交差", "旅人档前置没做完时先不记",
    "点火以后六家交差各记一半，再核一遍不多给", "再交八个就完成，多出来的留在背包", "旅人档僵尸伤害少四分之一",
    "旅人档首领伤害不变", "旅人档测试后恢复")


def collect_shots(out, source=Path("run/screenshots")):
    """把游戏里截下的画面收进产物，供人看一眼。只收测试自己命名的，不影响判定。"""
    if not source.is_dir():
        return []
    kept = [p for p in sorted(source.glob("*.png")) if re.fullmatch(r"(opening|tier|book|quest|items|menu|tower)-[a-z0-9_-]+\.png", p.name)
            and not p.is_symlink() and p.stat().st_size < 4 << 20]
    if kept:
        (out / "screenshots").mkdir(exist_ok=True)
    for path in kept:
        (out / "screenshots" / path.name).write_bytes(path.read_bytes())
    return [p.stem for p in kept]


def main(argv):
    out = Path(argv[1])
    resets = profile_client(out)
    outcome = argv[2] if len(argv) > 2 else "unknown"
    log = out / "latest.log"
    print("## 客户端启动（无界面）\n")
    print("| 项目 | 结果 | 说明 |")
    print("| --- | --- | --- |")
    print(f"| 启动步骤 | {'通过' if outcome == 'success' else '**不符**'} | {outcome} |")
    if resets or (Path("run/mods").is_dir() and out == Path("build/client")):
        print(f"| 客户端调优参数 | {'**不符**' if resets else '通过'} | {'；'.join(resets) or 'packwiz 新实例默认值、配置版本与索引保护标记正常'} |")
    crashes = sorted((out / "crash-reports").glob("*.txt")) if (out / "crash-reports").is_dir() else []
    print(f"| 崩溃报告 | {'通过' if not crashes else '**不符**'} | {len(crashes)} 份 |")
    if not log.exists():
        print("| 客户端日志 | **不符** | 没有 latest.log，游戏可能没有启动起来 |")
        print("\nstate=failure\ndesc=没有客户端日志")
        return 1
    text = log.read_text(encoding="utf-8", errors="replace").splitlines()
    prefix = midnight_prefix(out, text)
    if prefix:
        print(f"| 跨日启动日志 | 记录 | 已核对前一天的 {len(prefix)} 行和当日的 {len(text)} 行 |")
        text = prefix + text
    level, timing = menu_timing(text)
    print(f"| 启动到主菜单的秒数 | {level} | {timing} |")
    compat = compat_errors.failures(text)
    structures = structure_errors(text)
    print(f"| 结构放置 | {'**不符**' if structures else '通过'} | 悬挂位置异常 {structures['anchor']}，感测体监听异常 {structures['sensor']} |")
    print(f"| 已修复资源的加载错误 | {'**不符**' if compat else '通过'} | {'、'.join(compat) or '0 项'} |")
    levels, resource_all, resource_own = Counter(), [], []
    joined = False
    for line in text:
        if "joined the game" in line or "Preparing spawn area" in line or "Saving and pausing game" in line:
            joined = True
        m = LINE.match(line)
        if m:
            levels[m["level"]] += 1
        if RESOURCE.search(line):
            resource_all.append(line)
            if "everlit" in line:
                resource_own.append(line)
    mods = len(list((out / "mods").glob("*"))) if (out / "mods").is_dir() else None
    mods_txt = out / "mods.txt"
    if mods_txt.exists():
        mods = len([x for x in mods_txt.read_text().splitlines() if x.strip()])
    print(f"| 客户端模组文件数 | 记录 | {mods} |")
    side_errors = []
    if out == Path("build/client"):
        side_errors = client_mod_errors(Path("pack/mods"), mods_txt)
        print(f"| 客户端与专服的模组分配 | {'**不符**' if side_errors else '通过'} | "
              f"{'、'.join(side_errors[:10]) or '装齐共用与客户端模组，没有混入专服模组'} |")
    oom = any("OutOfMemoryError" in line or "Out of memory" in line for line in text)
    if oom:
        print("| 内存 | **不符** | 日志里有内存耗尽的记录 |")
    watch = out / "memory-watch.txt"
    if watch.exists():
        avail, swap, last = [], [], 0
        for line in watch.read_text().splitlines():
            parts = dict(p.split("=") for p in line.split()[1:] if "=" in p)
            try:
                last = int(line.split()[0])
                avail.append(int(parts["avail_mb"]))
                swap.append(int(parts["swap_used_mb"]))
            except (KeyError, ValueError, IndexError):
                continue
        if avail:
            print(f"| 内存记录 | 记录 | 看了 {last} 秒；可用内存最低 {min(avail)} MB；换出去的内存最高 {max(swap)} MB |")
        rss = [int(x) for x in re.findall(r"game_rss_mb=(\d+)", watch.read_text()) if int(x)]
        if rss:
            print(f"| 游戏进程常驻内存 | 记录 | 每 5 秒采样，观测峰值 {max(rss)} MiB（包含堆外） |")
        heap = [int(x) for x in re.findall(r"heap_used_mb=(\d+)", watch.read_text()) if int(x)]
        old = [int(x) for x in re.findall(r"old_used_mb=(\d+)", watch.read_text()) if int(x)]
        if heap and old:
            print(f"| 游戏进程的堆 | 记录 | 每 5 秒采样，已用峰值 {max(heap)} MiB；其中老年代峰值 {max(old)} MiB，最后一次 {old[-1]} MiB |")
    profile = Path(__file__).resolve().parent / "client_profile.txt"
    if profile.is_file() and profile.read_text(errors="replace").strip() == "player":
        print("| 这一轮的设置 | 记录 | 玩家默认设置：没有缩视距，没有替整合包补 ModernFix 设置 |")
    for line in text:
        sample = re.search(r"\[everlit-ci\] sample (frame|server) n=(\d+) p50=(\d+) p95=(\d+) ms", line)
        if sample:
            key, n, median, slow = sample.groups()
            label = "无界面测试帧间隔" if key == "frame" else "集成服刻内用时"
            print(f"| {label} | 记录 | n={n}，中位数 {median} ms，P95 {slow} ms |")
    dog = out / "watchdog.txt"
    if dog.exists():
        print(f"| 看门脚本 | 记录 | 结束了游戏进程：{dog.read_text().strip()} |")
    print(f"| 进入过单人世界 | {'通过' if joined else '**不符**'} | {'是' if joined else '日志里没有进入世界的记录'} |")
    print(f"| 各级别行数 | 记录 | ERROR {levels['ERROR']}，FATAL {levels['FATAL']}，WARN {levels['WARN']} |")
    print(f"| 本包资源的加载报错 | {'通过' if not resource_own else '**不符**'} | {len(resource_own)} 行 |")
    print(f"| 全部资源加载报错（含其他模组） | 记录 | {len(resource_all)} 行 |")
    player_ok = True
    player_file = out / "selftest_player.json"
    if joined:
        if not player_file.exists():
            player_ok = False
            print("| 单人世界自动测试 | **不符** | 进了世界，但没有 selftest_player.json |")
        else:
            import json
            player_data = json.loads(player_file.read_text(encoding="utf-8"))
            results = player_data.get("results", [])
            bad = [f"{r['name']}（{r['detail'][:120]}）" for r in results if not r.get("ok")]
            if player_data.get("finished") is not True:
                bad.append("没有最终写入标志")
            if not player_data.get("questbook_done"):
                bad.append("任务书那一段没有跑完（可能还没轮到就退出了）")
            if not player_data.get("submit_done"):
                bad.append("真实上交那一段没有跑完（可能还没轮到就退出了）")
            names = {r["name"] for r in results}
            for name in ("醒火：勾选醒来领取火把与口粮", "醒火：两种原木合计十五未完成",
                         "醒火：原木完成不重复计算口粮", "醒火：八个面包完成且保留",
                         "值夜簿：先达成进度，持有达标且保留四样物品", "值夜簿：先满足前置，持有达标且保留四样物品"):
                if name not in names:
                    bad.append("缺少记录 " + name)
            bad.extend("缺少记录 " + name for name in TIER_CHECKS if name not in names)
            for step in ("没搭码头不签收", "少一根栅栏不签收", "栅栏横向隔六格不签收",
                         "栅栏在上方第五格不签收", "少一块架在水上的台阶不签收", "灯柱只有一格高不签收",
                         "搭齐但样品错误不签收", "搭齐后签收并保留码头和样品", "签收过的码头改动后仍算通过"):
                name = "建造路线 · " + step
                if name not in names:
                    bad.append("缺少记录 " + name)
            for action in ("营火", "交易", "播种", "繁育"):
                for step in ("提前达成只记进度", "前置补齐自动完成", "前置已齐仍需进度", "后达成自动完成"):
                    name = f"值夜簿：{action}{step}"
                    if name not in names:
                        bad.append("缺少记录 " + name)
            for route in ("artisan + nexus + builder", "arcane + expedition + harvest"):
                prefix = f"ch1_light {route} 真实上交："
                for name in (route + "右键前点火尚未完成", route + "右键后点火自动完成",
                             prefix + "两家时下界仍关闭", prefix + "三家后下界放行",
                             prefix + "领取的碎片能被任务识别", prefix + "九块黑曜石不够",
                             prefix + "备齐门料仍缺工艺核心", prefix + "工艺核心只查持有，待手动收尾",
                             prefix + "未勾选第一章完时渡口各路关闭", prefix + "勾选第一章完后渡口各路开放",
                             prefix + "勾选第一章完并开始第二章"):
                    if name not in names:
                        bad.append("缺少记录 " + name)
            quest_file = Path(__file__).resolve().parents[2] / "design/sheets/quests.json"
            leaves = json.loads(quest_file.read_text(encoding="utf-8"))["leaves"]
            sampled, detail = leaf_samples(player_data, leaves)
            print(f"| 散页抽样 | {'通过' if sampled else '**不符**'} | {detail} |")
            if not sampled:
                bad.append(detail)
            player_ok = bool(results) and not bad
            print(f"| 单人世界自动测试 | {'通过' if player_ok else '**不符**'} | {sum(bool(r.get('ok')) for r in results)}/{len(results)}" + (f"；未通过：{'；'.join(bad)}" if bad else "") + " |")
    # 前段丢失时，LaunchServiceHandler 重复的版本参数不能替代启动行。
    forge = next((m[1] for line in text[:5]
                  if (m := re.search(r"\]: ModLauncher running: .*?--version, ([^,\]]+)", line))), None)
    # 客户端测试要用整合包写明的那个 Forge（issue #30）。玩家导入时启动器装的就是它。
    wanted = None
    pack_toml = Path(__file__).resolve().parents[2] / "pack" / "pack.toml"
    if pack_toml.exists():
        m = re.search(r'^forge\s*=\s*"([^"]+)"', pack_toml.read_text(encoding="utf-8"), re.M)
        wanted = m.group(1) if m else None
    forge_ok = True
    if wanted:
        forge_ok = bool(forge) and forge.endswith(wanted)
        print(f"| 实际启动的 Forge 与 pack.toml 一致 | {'通过' if forge_ok else '**不符**'} | 实际 {forge or '没查到'}；pack.toml 写的 {wanted} |")
    elif forge:
        print(f"| 实际启动的版本 | 记录 | {forge} |")
    screens = [line.split("[everlit-ci] screen: ", 1)[1].strip() for line in text if "[everlit-ci] screen: " in line]
    popup_ok = True
    startup_log = out / "kubejs-logs" / "startup.log"
    if not screens and startup_log.exists():
        screens = [line.split("[everlit-ci] screen: ", 1)[1].strip()
                   for line in startup_log.read_text(encoding="utf-8", errors="replace").splitlines() if "[everlit-ci] screen: " in line]
    if screens:
        short = [" -> ".join(part.rsplit(".", 1)[-1] for part in s.split(" -> ")) for s in screens]
        pressed = any("自动点了" in s for s in screens)
        confirm = any(s.endswith("ConfirmScreen") for s in screens)
        print(f"| 界面切换记录 | 记录 | 共 {len(screens)} 次；最后停在：{short[-1].split(' -> ')[-1]} |")
        print(f"| 创建世界时的确认界面 | 记录 | {'出现过，由测试脚本代点' if pressed else ('出现过，没有被点掉' if confirm else '没有出现')} |")
    # 第一次启动时别的模组自己弹的欢迎、提示界面。整合包的配置应当把它们关掉（issue #32）。
    popups = sorted({part for s in screens for part in s.split(" -> ") if re.search(r"Welcome|Warning|Notice|Changelog", part.rsplit(".", 1)[-1])})
    popup_ok = not popups
    print(f"| 第一次启动没有别的模组弹出的提示界面 | {'通过' if popup_ok else '**不符**'} | {'没有' if popup_ok else '；'.join(popups)} |")
    # 主菜单要是原版那一个：全景和标题由本包的贴图顶替。别的模组把主菜单整个换掉的话，这些贴图就白画了。
    menu_ok, menu_note = menu_check(screens)
    print(f"| 主菜单是原版界面 | {'通过' if menu_ok else '**不符**'} | {menu_note} |")
    hold = [line.split("[everlit-ci] hold: ", 1)[1].strip() for line in text if "[everlit-ci] hold: 放行" in line]
    hold_ok = hold_complete(hold)
    if joined:
        print(f"| 在世界里停留 | {'通过' if hold_ok else '**不符**'} | {' / '.join(hold) or '缺少自测放行记录'} |")
    missing_ids = sum("[FTB Teams/]: Local player id null was not found" in line for line in text)
    if missing_ids:
        print(f"| FTB Teams 客户端身份 | 记录 | 玩家 ID 为空 {missing_ids} 次，不能据此确认客户端队伍功能 |")
    # 任务书文字：真的客户端里，翻译键有没有全部换成文字
    probe = [line.split("[everlit-ci] questtext: ", 1)[1].strip() for line in text if "[everlit-ci] questtext: " in line]
    text_ok = True
    if joined:
        cards_ok, cards_detail = anchor_cards(text)
        print(f"| 锚点与反应堆备料卡 | {'通过' if cards_ok else '**不符**'} | {cards_detail} |")
        text_ok = bool(probe) and "没换成文字的 0 条" in probe[-1]
        detail = probe[-1][:260] if probe else "没有取到。进了世界以后应该有一条记录"
        print(f"| 任务书文字在客户端里的样子 | {'通过' if text_ok else '**不符**'} | {detail} |")
        text_ok = text_ok and cards_ok
    translations = [line.split("[everlit-ci] modlang: ", 1)[1].strip()
                    for line in text if "[everlit-ci] modlang: " in line]
    lang_ok = bool(translations) and translations[-1] == "OK"
    reactor = [line.split("[everlit-ci] reactor-book: ", 1)[1].strip() for line in text
               if "[everlit-ci] reactor-book: " in line]
    reactor_ok = reactor == ["OK 被动冷却"]
    if joined:
        detail = " / ".join(reactor)[:360] or "未取得客户端实际手册"
        print(f"| 极限反应堆手册试译 | {'通过' if reactor_ok else '**不符**'} | {detail} |")
    interfaces = [line.split("[everlit-ci] interfaces: ", 1)[1].strip() for line in text
                  if "[everlit-ci] interfaces: " in line]
    interfaces_ok = interfaces == ["560/560"]
    if joined:
        detail = " / ".join(interfaces)[:360] or "未收到界面译文核对记录"
        print(f"| 模组界面简中键 | {'通过' if interfaces_ok else '**不符**'} | {detail} |")
    if joined:
        detail = translations[-1][:250] if translations else "未记录中文名称"
        print(f"| 模组物品中文抽查 | {'通过' if lang_ok else '**不符**'} | {detail} |")
    opening = [line.split("[everlit-opening] ", 1)[1].strip()
               for line in text if "[everlit-opening] " in line]
    # 三个独立新世界各完整渲染一次，顺序、帧数和所在世界均须匹配。
    opening_ok = len(opening) == 9 and all(
        opening[i:i + 2] == ["start", "light"] and re.fullmatch(r"end frames=[1-9][0-9]*", opening[i + 2])
        for i in (0, 3, 6))
    worlds_ok, world_detail = world_probe.verify(text)
    script_errors = [line.split("]: ", 1)[-1] for line in text
                     if "/ERROR]" in line and "[KubeJS " in line and "Error in '" in line]
    if script_errors:
        worlds_ok = False
        world_detail += f"，脚本事件异常 {len(script_errors)} 条，首条 {script_errors[0][:160]}"
    if not worlds_ok:
        last = next((line.split("[everlit-ci] world stage=", 1)[1] for line in reversed(text)
                     if "[everlit-ci] world stage=" in line), "未开始")
        world_detail += f"，最后阶段 {last[:80]}"
    print(f"| 三次切档与 EMI 配方页 | {'通过' if worlds_ok else '**不符**'} | {world_detail} |")
    if joined:
        detail = " / ".join(opening)[:240] or "没有收到片头渲染记录"
        print(f"| 首次进世界的开场动画 | {'通过' if opening_ok else '**不符**'} | {detail} |")
        shots = collect_shots(out)
        fonts = not any("Unable to load font 'minecraft:include/unifont'" in line for line in text)
        print(f"| 真实画面截图 | 记录 | {len(shots)} 张{'：' + '、'.join(shots) if shots else ''}。{'' if fonts else '没有原版字体，汉字是方框。'}在产物的 screenshots 里，要人看 |")
    # 这些名称只有客户端能解析。连同手册链接一并核对，避免静态扫描漏掉回退到英文的条目。
    names = {}
    for line in text:
        if "[everlit-ci] field-name: " in line:
            fields = line.split("[everlit-ci] field-name: ", 1)[1].split(" | ")
            if len(fields) == 3:
                names[fields[0]] = fields[2].strip()
    bad_names = [key for key, title in names.items() if not re.search("[一-龥]", title)]
    expected = {"chipped:carpenters_table": "木匠台", "chipped:mason_table": "石匠台",
                "naturalist:bug_net": "捕虫网", "gtceu:coke_gem": "焦煤"}
    names_ok = len(names) == 18 and not bad_names and all(names.get(k) == v for k, v in expected.items())
    broken = [line for line in text if "Failed to parse book link" in line or "Invalid entry link" in line]
    if joined:
        print(f"| 第一阶段物品实际中文名 | {'通过' if names_ok else '**不符**'} | {len(names)-len(bad_names)}/18，{'、'.join(bad_names) or '无英文回退'} |")
        print(f"| 手册链接 | {'通过' if not broken else '**不符**'} | 失效链接相关报错 {len(broken)} 行 |")
    emi_present = any("[EMI]" in line for line in text)
    emi_ok = not joined
    if joined and not emi_present:
        print("| EMI 载入全部插件 | **不符** | 没有 EMI 载入记录 |")
    if emi_present and joined:
        reloaded = [line for line in text if "[EMI] Reloaded EMI in" in line]
        bad_plugins = sorted({m.group(1) for m in (re.search(r"Exception loading plugin provided by (\S+)", line) for line in text) if m})
        repair = sum(1 for line in text if "Exception thrown registering repair recipes" in line)
        # 三个世界各一次，锁定专家档自动重进再一次。
        emi_ok = len(reloaded) == 4 and not bad_plugins
        detail = " / ".join(line.split("[EMI] ", 1)[1] for line in reloaded) or "日志里没有 EMI 载入完成的记录"
        if bad_plugins:
            detail += f"；载入出错的插件：{bad_plugins}"
        print(f"| EMI 载入全部插件 | {'通过' if emi_ok else '**不符**'} | {detail} |")
        if repair:
            print(f"| EMI 的修理配方报错 | {'记录' if repair <= 28 else '**不符**'} | {repair} 条（天境空修理标签基线 28 条） |")
            emi_ok = emi_ok and repair <= 28
    missing_models = model_errors(text)
    print(f"| 传送器和悬挂花盆绳模型 | {'**不符**' if missing_models else '通过'} | "
          f"{'、'.join(missing_models) or '未发现烘焙错误'} |")
    unexpected = new_errors(text)
    if unexpected:
        print(f"| 基线外 ERROR 或 FATAL | 提示 | {sum(unexpected.values())} 行，见下方 |")
        print("\n基线外的日志（前 10 类）\n\n```")
        for (logger, msg), count in unexpected.most_common(10):
            print(f"{count} × {logger} {msg[:260]}")
        print("```")
    if screens:
        print("\n界面切换记录（最后 25 次）：\n\n```")
        print("\n".join(screens[-25:]))
        print("```")
    if resource_own:
        print("\n本包资源的加载报错（前 20 行）：\n\n```")
        print("\n".join(x[:300] for x in resource_own[:20]))
        print("```")
    if crashes:
        print("\n第一份崩溃报告开头：\n\n```")
        print("\n".join(crashes[0].read_text(encoding="utf-8", errors="replace").splitlines()[:40]))
        print("```")
    elif outcome != "success":
        print("\n日志末尾：\n\n```")
        print("\n".join(x[:300] for x in text[-60:]))
        print("```")
    ok = not missing_models and not side_errors and outcome == "success" and joined and not compat and not structures and not resets and not crashes and not resource_own and menu_ok and player_ok and hold_ok and not oom and emi_ok and text_ok and lang_ok and reactor_ok and interfaces_ok and forge_ok and popup_ok and opening_ok and worlds_ok and names_ok and not broken
    desc = f"{'进了世界' if joined else '没进世界'}；ERROR {levels['ERROR']}；本包资源报错 {len(resource_own)}"
    if unexpected:
        desc += f"；基线外 {sum(unexpected.values())} 行"
    if structures:
        desc += f"；悬挂位置异常 {structures['anchor']}，感测体监听异常 {structures['sensor']}"
    print(f"\nstate={'success' if ok else 'failure'}\ndesc={desc}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
