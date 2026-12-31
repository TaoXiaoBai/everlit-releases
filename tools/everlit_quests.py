"""任务书：从 design/sheets/quests.json 生成 FTB Quests 的任务文件，并校验源表。

文件格式照 FTB Quests 2001.4.22 的源码写（Quest.writeData、ItemTask.writeData 等），
键名、数值后缀（4L、1.5d）与它自己保存出来的文件一致。只用 Python 标准库。

源表字段：
  book      {title, icon}
  groups    [{key, title}]
  chapters  [{key, file, title, icon, group, subtitle[], quests[]}]
  quest     {key, title, pos[x, y], deps[], min_deps, text[], tasks[], rewards[], icon, optional, repeatable, shape, size}
            survey：实地勘察的维度和脚下群系，图标为副手用品。
            pasture：育幼、驯服、成功照料或活体装桶的物种、判定方式和用品。
            tasting：图标为吃完的成品，另记一条对应的配方编号和各物品格的样例。
            bench：手工作品的产物、工作台可登记的配方编号和每份产量。
            inspection：现场巡检的目标方块、属性、设施位置和副手样品。
            album：远征影集的 Exposure 取景或机位条件，由生成器写成进度。
            hide_until_deps_complete：前置完成前隐藏并禁止勾选该任务，不改变其他任务的自由顺序。
            min_deps：前置里完成任意这么多个就能开始（不写就是全部）。带它的任务、所有“点灯”（*_light）任务、各章收尾、行会交差、渡口工程、只有打勾条件又发东西的任务、商店（shop_*）任务按 linear 模式生成，前置才拦得住；其余任务前置不拦
            open_quests：说明末尾可点的任务编号列表。只翻页，不添加依赖或自动执行指令。
  task      {check: true}                         读完手动勾选
            {have: 物品或#标签, count, name}       背包里有就算，不拿走
            {submit: 物品, count}                  上交，会被收走
            {advancement: 进度编号, name}          达成进度后自动完成
  reward    {item, count} | {xp_levels} | {stage, name}
  facts     任务文字里写到的模组做法，启动测试会拿游戏里的真实配方来核对：
            {claim, type 配方类型, output 产物, input_any 原料里要出现的物品或标签（任一）, max_eut, quests[]}。GT 单原料配方可用 input_count 和 output_count 核对数量。
            无序工作台配方可用 craft_inputs 逐格列出物品，按 output_count 实测首个匹配的产量。
            有序工作台配方可用 pattern_counts 记录产出一件时各物品和 #标签占用的格数。
  yields    任务内的产量短句到 recipes.json 编号的映射，{} 代表数量，#2 表示第二项产出。
            同一短句对应多个配方时填编号列表。模组做法用 facts 的 batch_count 和 batch_text 登记。
  trace_only 只要求持有、文字没写做法的物品：启动测试只确认游戏里有配方能做出它
  drops     任务文字里写到的“谁掉什么”，启动测试会拿游戏里那个生物的掉落表来核对：
            {claim, entity 生物编号 或 block 方块编号, item 掉落的物品, quests[]}
            掉落表里写的是一个标签而不是具体物品时，加 via_tag 写那个标签：核对标签在表里、物品在标签里
"""
import hashlib
import json
import re
from pathlib import Path

QUEST_DIR = "pack/config/ftbquests/quests"
SHEET = "design/sheets/quests.json"
FILE_VERSION = 13  # BaseQuestFile.VERSION
SHAPES = {"", "circle", "square", "rsquare", "diamond", "pentagon", "hexagon", "octagon", "heart", "gear", "none"}


def load(root: Path):
    path = root / SHEET
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def object_id(kind: str, key: str) -> str:
    """稳定的 16 位十六进制编号：同一个 key 每次生成都一样，存档里的进度不会因为重新生成而丢。"""
    digest = hashlib.sha1(f"everlit:{kind}:{key}".encode("utf-8")).hexdigest().upper()
    value = digest[:16]
    # 首位限制在 0-7，保证按有符号 64 位整数读也是正数
    return "01234567"[int(value[0], 16) % 8] + value[1:]


# ---------- SNBT ----------

class Long(int):
    pass


def _string(value: str) -> str:
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


# ---------- 任务书文字的翻译键 ----------
# 任务书文件里不直接写文字，写的是形如 {everlit.quest.xxx.title} 的翻译键；
# 文字本身放在语言文件里（中文来自源表，英文来自 design/sheets/quests_en.json）。
# FTB Quests 显示时会把花括号里的键换成当前语言的文字。
TEXTS = {}


def client_key(key: str) -> str:
    """只缩短任务文件里较长的说明、条件名。翻译源表和脚本用的标题仍用原键。"""
    # FTB Quests 在玩家登录时一次发送全书。避免把长任务名在每行再传一遍。
    # 只处理超过 40 字符的引用，每次节省约 12 字节以上，短键仍方便直接查找。
    if len(key) <= 40:
        return key
    match = re.fullmatch(r"everlit\.quest\.([a-z0-9_]+)\.(text|task)([0-9]+)", key)
    if not match:
        return key
    quest, field, index = match.groups()
    suffix = "d" if field == "text" else "t"
    return f"everlit.q.{object_id('quest', quest).lower()}.{suffix}{index}"


def _t(key: str, text: str) -> str:
    """登记一条文字，返回写进任务书文件的翻译键。空行（说明里用来分段的）原样返回，不占键。"""
    if not text.strip():
        return text
    TEXTS[key] = text
    return "{" + client_key(key) + "}"


def lang_value(text: str) -> str:
    """语言文件里的值会被当作格式串，百分号要写两个。"""
    return text.replace("%", "%%")


# ---------- 中文正文的换行 ----------
# 原版只在半角空格处断行。中文里夹了数字或英文，就会把“21”单独留在一行，或把句号甩到下一行开头。
# 任务面板的正文至少有 195 像素宽，和界面缩放无关，所以按原版字体的宽度提前排好。
# 宽度取自 1.20.1 客户端的 ascii.png、accented.png 和 nonlatin_european.png，汉字和全角标点一律 9。
WRAP_WIDTH = 194
_NARROW = {" ": 4, "!": 2, '"': 4, "'": 2, "(": 4, ")": 4, "*": 4, ",": 2, ".": 2, ":": 2, ";": 2, "<": 5, ">": 5, "@": 7,
           "I": 4, "[": 4, "]": 4, "`": 3, "f": 5, "i": 2, "k": 5, "l": 3, "t": 4, "{": 4, "|": 2, "}": 4, "~": 7,
           "·": 2, "×": 6, "–": 7, "“": 5, "”": 5, "→": 8, "−": 6}
_NO_START = "，。、；：！？）」』》〕”’…·,.;:!?)]%"
_NO_END = "（「『《〔“‘(["
_WORD = re.compile(r"[!-~×–−]+|[ \u3000]+|.", re.S)


def text_width(text: str) -> int:
    return sum(_NARROW.get(c, 6 if c.isascii() else 9) for c in text)


def _may_break(before: str, after: str) -> bool:
    if after[0] in _NO_START or before[-1] in _NO_END:
        return False
    # 数字和后面的量词、“第”和后面的数字不分开
    if before[-1].isdigit() and not after[0].isascii():
        return False
    return not (before[-1] == "第" and after[0].isdigit())


def _reference_parts(word: str, limit: int) -> list[str]:
    """过长的网址和资源编号只在分隔符后折行，不拆英文单词，也不把句号单留在行首。"""
    if text_width(word) <= limit:
        return [word]
    cuts = [m.end() for m in re.finditer(r"(?<=[a-zA-Z0-9])[:/_-](?=[a-zA-Z0-9])", word)]
    if not cuts:
        return [word]
    cut = min(cuts, key=lambda i: max(text_width(word[:i]), text_width(word[i:])))
    return _reference_parts(word[:cut], limit) + _reference_parts(word[cut:], limit)


def wrap_zh(text: str, limit: int = WRAP_WIDTH) -> str:
    if text_width(text) <= limit:
        return text
    chunks, gap = [], ""
    for word in _WORD.findall(text):
        if not word.strip(" \u3000"):
            gap += word
        elif chunks and not _may_break(chunks[-1][1], word) and (
                word[0] in _NO_START or text_width(chunks[-1][1] + gap + word) <= limit):
            chunks[-1][1] += gap + word
            gap = ""
        else:
            chunks.append([gap, word])
            gap = ""
    lines = [[]]
    for gap, word in chunks:
        for i, part in enumerate(_reference_parts(word, limit)):
            chunk = [gap if i == 0 else "", part]
            if lines[-1] and text_width("".join(g + w for g, w in lines[-1]) + "".join(chunk)) > limit:
                lines.append([])
            lines[-1].append(chunk)
    # 末行只剩两三个字时，从上一行匀一点下来
    while len(lines) > 1 and len(lines[-2]) > 1 and text_width("".join(g + w for g, w in lines[-1])) < 36:
        if text_width("".join(g + w for g, w in [lines[-2][-1], *lines[-1]])) > limit:
            break
        lines[-1].insert(0, lines[-2].pop())
    return "\n".join("".join(g + w for g, w in line).strip(" \u3000") if n else "".join(g + w for g, w in line).rstrip()
                     for n, line in enumerate(lines))


def _key(name: str) -> str:
    return name if name.replace("_", "").isalnum() and name.isascii() else _string(name)


def snbt(value, depth=0) -> str:
    pad = "\t" * depth
    inner = "\t" * (depth + 1)
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, Long):
        return f"{int(value)}L"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return f"{value}d"
    if isinstance(value, str):
        return _string(value)
    if isinstance(value, dict):
        if not value:
            return "{ }"
        lines = [f"{inner}{_key(k)}: {snbt(v, depth + 1)}" for k, v in sorted(value.items())]
        return "{\n" + "\n".join(lines) + f"\n{pad}}}"
    if isinstance(value, list):
        if not value:
            return "[ ]"
        if len(value) == 1 and isinstance(value[0], str):
            return "[" + _string(value[0]) + "]"
        lines = [f"{inner}{snbt(v, depth + 1)}" for v in value]
        return "[\n" + "\n".join(lines) + f"\n{pad}]"
    raise TypeError(f"不能写成 SNBT：{value!r}")


# ---------- 源表 -> 任务文件 ----------

def _item(ref: str):
    """物品写成字符串；标签写成 Item Filters 的标签过滤器。"""
    if ref.startswith("#"):
        return {"Count": 1, "id": "itemfilters:tag", "tag": {"value": ref[1:]}}
    return ref


def _task(quest_key: str, index: int, task: dict) -> dict:
    out = {"id": object_id("task", f"{quest_key}#{index}")}
    if task.get("check"):
        out["type"] = "checkmark"
    elif "have" in task or "submit" in task:
        ref = task.get("have") or task.get("submit")
        out["type"] = "item"
        out["item"] = _item(ref)
        count = int(task.get("count", 1))
        if count > 1:
            out["count"] = Long(count)
        if "submit" in task:
            out["consume_items"] = True
    elif "advancement" in task:
        out["type"] = "advancement"
        out["advancement"] = task["advancement"]
        out["criterion"] = ""
    else:
        raise ValueError(f"任务 {quest_key} 的第 {index + 1} 个条件写法不认识：{task}")
    if task.get("name"):
        out["title"] = _t(f"everlit.quest.{quest_key}.task{index}", task["name"])
    return out


def _reward(quest_key: str, index: int, reward: dict) -> dict:
    out = {"id": object_id("reward", f"{quest_key}#{index}")}
    if "item" in reward:
        out["type"] = "item"
        out["item"] = reward["item"]
        # FTB 按队交付。交易产物和任务书发放的声望币每队只领一份。
        if (quest_key.startswith("shop_") or reward["item"].startswith("everlit:guild_coin_")
                or reward["item"] == "everlit:mastery_seal"):
            out["team_reward"] = True
        count = int(reward.get("count", 1))
        if count > 1:
            out["count"] = count
    elif "xp_levels" in reward:
        out["type"] = "xp_levels"
        out["xp_levels"] = int(reward["xp_levels"])
    elif "stage" in reward:
        out["type"] = "gamestage"
        out["stage"] = reward["stage"]
        out["auto"] = "enabled"  # 阶段标记自动发，不用玩家点
    else:
        raise ValueError(f"任务 {quest_key} 的第 {index + 1} 个奖励写法不认识：{reward}")
    if reward.get("name"):
        out["title"] = _t(f"everlit.quest.{quest_key}.reward{index}", reward["name"])
    return out


def _gated(quest: dict) -> bool:
    """有前置时，这个任务要不要真的被前置拦住（linear）。"""
    key = quest["key"]
    if key in ("ch0_done", "ch1_done", "ch2_done", "ch3_done", "ch4_done", "ch5_done", "ch6_done", "crossing_epilogue"):
        return True
    if key.startswith("ch") and ("_tribute_" in key or "_route_" in key or key.endswith("_keepsake")):
        return True
    # 先登记火山讨伐，囤货不能单独点亮碎片任务。个人制证资格另由工作台校验。
    if key == "expedition4_shard" or "expedition4_shard" in quest.get("deps", []):
        return True
    gives = any("xp_levels" not in r for r in quest.get("rewards", []))
    if not gives:
        return False
    if all(t.get("check") for t in quest["tasks"]):
        return True
    return quest["key"].startswith("shop_")


def _quest(quest: dict) -> dict:
    key = quest["key"]
    out = {
        "id": object_id("quest", key),
        "title": _t(f"everlit.quest.{key}.title", quest["title"]),
        "x": float(quest["pos"][0]),
        "y": float(quest["pos"][1]),
        "tasks": [_task(key, i, t) for i, t in enumerate(quest["tasks"])],
    }
    if quest.get("text"):
        out["description"] = [_t(f"everlit.quest.{key}.text{i}", line) for i, line in enumerate(quest["text"])]
        # FTB Quests 的说明支持原生 change_page。只由任务 key 生成目标和标题，不接受任意点击动作。
        targets = quest.get("open_quests", [])
        if isinstance(targets, list):
            for target in targets:
                if isinstance(target, str):
                    link = {"translate": client_key(f"everlit.quest.{target}.title"), "underlined": True,
                            "clickEvent": {"action": "change_page", "value": object_id("quest", target)}}
                    out["description"].append(json.dumps(link, separators=(",", ":")))
    if quest.get("deps"):
        out["dependencies"] = [object_id("quest", d) for d in quest["deps"]]
    if quest.get("hide_until_deps_complete"):
        out["hide_until_deps_complete"] = True
        out["progression_mode"] = "linear"
    if quest.get("min_deps"):
        # 前置里完成任意这么多个就行（六选三的点灯）。
        # 整本书是 flexible 模式：这种模式下前置根本不拦任务（TeamData.canStartTasks 直接放行，
        # Quest.isCompletedRaw 也只看自己的条件），所以带 min_deps 的任务单独改成 linear，前置才真的起作用。
        out["min_required_dependencies"] = int(quest["min_deps"])
        out["progression_mode"] = "linear"
    elif quest.get("deps") and key.endswith("_light"):
        # 点灯任务要求前置全部完成（终章六家全交）：同样要 linear，不然点亮灯塔时它会和“升级”任务一起打勾（issue #74）
        out["progression_mode"] = "linear"
    elif quest.get("deps") and _gated(quest):
        # 其余任务保持 flexible，可以不按顺序做。收尾、交差和以下奖励单独改 linear：
        # 只有“打勾”条件又发东西的（补发碎片、补发许可证、挑战总奖励），不锁的话第一天就能点着领，殖民地卡许可证（D-58）等于没卡；
        # 商店（shop_*），前置写的是哪章点灯后开卖，不锁的话开局就能买鞘翅、不死图腾。
        out["progression_mode"] = "linear"
    if quest.get("rewards"):
        out["rewards"] = [_reward(key, i, r) for i, r in enumerate(quest["rewards"])]
    if quest.get("icon"):
        out["icon"] = quest["icon"]
    # 只影响显示。六家各一组同时接六条跨行连线，另在任务文字中列出要求。
    if quest.get("hide_dependency_lines"):
        out["hide_dependency_lines"] = True
    if quest.get("optional"):
        out["optional"] = True
    if quest.get("repeatable"):
        out["can_repeat"] = True
        if "repeat_cooldown" in quest:
            # FTB Quests 2001.4.22 stores the duration in seconds, relative to reward claim.
            out["repeat_cooldown"] = int(quest["repeat_cooldown"])
    shape = quest.get("shape") or ("rsquare" if quest.get("optional") else "")
    if shape:
        out["shape"] = shape
    if quest.get("size"):
        out["size"] = float(quest["size"])
    return out


def chapter_pages(sheet: dict):
    """Keep the source order for save compatibility, split only the displayed guild pages."""
    for chapter in sheet.get("chapters", []):
        tiers = chapter.get("tier_pages")
        if not tiers:
            yield chapter
            continue
        guild = chapter["key"]
        if chapter["group"] != "guild" or len(tiers) != 6:
            raise ValueError(f"{guild} 应有一阶主页和二至七阶六页")
        pages = {guild: dict(chapter, quests=[])}
        for n, spec in enumerate(tiers, 2):
            pages[f"{guild}{n}"] = dict(spec, group=chapter["group"], quests=[],
                                       key=f"{guild}_t{n}", file=f"{chapter['file']}_t{n}")
        for quest in chapter["quests"]:
            page = quest["key"].partition("_")[0]
            if page not in pages:
                raise ValueError(f"{guild} 任务无法确定阶位 {quest['key']}")
            pages[page]["quests"].append(quest)
        for page in pages.values():
            if not page["quests"]:
                raise ValueError(f"{page['key']} 没有任务")
            yield page


def build(sheet: dict) -> dict:
    """返回 {相对路径: 文本}。"""
    TEXTS.clear()
    files = {}
    book = sheet.get("book", {})
    data = {
        "default_autoclaim_rewards": "disabled",
        "default_consume_items": False,
        "default_quest_disable_jei": False,
        "default_quest_shape": "circle",
        "default_reward_team": False,
        "detection_delay": 20,
        "disable_gui": False,
        "drop_book_on_death": False,
        "drop_loot_crates": False,
        "emergency_items_cooldown": 300,
        "grid_scale": 0.5,
        "hide_excluded_quests": False,
        "lock_message": "",
        "loot_crate_no_drop": {"boss": 0, "monster": 600, "passive": 4000},
        "pause_game": False,
        "progression_mode": "flexible",
        "show_lock_icons": True,
        "title": _t("everlit.book.title", book.get("title", "Everlit")),
        "version": FILE_VERSION,
    }
    if book.get("icon"):
        data["icon"] = book["icon"]
    files[f"{QUEST_DIR}/data.snbt"] = snbt(data) + "\n"
    groups = [{"id": object_id("group", g["key"]), "title": _t(f"everlit.group.{g['key']}", g["title"])} for g in sheet.get("groups", [])]
    files[f"{QUEST_DIR}/chapter_groups.snbt"] = snbt({"chapter_groups": groups}) + "\n"
    order = {}
    for chapter in chapter_pages(sheet):
        index = order.get(chapter["group"], 0)
        order[chapter["group"]] = index + 1
        out = {
            "default_hide_dependency_lines": False,
            "default_quest_shape": "",
            "filename": chapter["file"],
            "group": object_id("group", chapter["group"]),
            "icon": chapter["icon"],
            "id": object_id("chapter", chapter["key"]),
            "order_index": index,
            "quest_links": [],
            "quests": [_quest(q) for q in chapter["quests"]],
            "title": _t(f"everlit.chapter.{chapter['key']}.title", chapter["title"]),
        }
        if chapter.get("subtitle"):
            out["subtitle"] = [_t(f"everlit.chapter.{chapter['key']}.sub{i}", line) for i, line in enumerate(chapter["subtitle"])]
        files[f"{QUEST_DIR}/chapters/{chapter['file']}.snbt"] = snbt(out) + "\n"
    return files


def lang_entries(sheet: dict, english: dict):
    """返回 (中文条目, 英文条目, 还没有英文的键)。英文缺的先用中文顶上，不让玩家看到光秃秃的键。"""
    build(sheet)
    zh, en, missing = {}, {}, []
    for key, text in TEXTS.items():
        dest = client_key(key)
        if dest in zh:
            raise ValueError(f"任务书翻译键重复：{dest}（{key}）")
        zh[dest] = lang_value(wrap_zh(text) if re.fullmatch(r"everlit\.quest\..+\.text\d+", key) else text)
        if english.get(key):
            en[dest] = lang_value(english[key])
        else:
            en[dest] = zh[dest]
            missing.append(key)
    return zh, en, missing


def unwrap_zh(sheet: dict, values: dict) -> dict:
    """把语言文件里排好行的正文换回源表原文，给逐字核对用。除了空白以外有出入就报错。"""
    build(sheet)
    out = dict(values)
    for key, text in TEXTS.items():
        dest, plain = client_key(key), lang_value(text)
        if out.get(dest) in (None, plain):
            continue
        if re.sub(r"\s", "", out[dest]) != re.sub(r"\s", "", plain):
            raise ValueError(f"{key} 排行时改了字")
        out[dest] = plain
    return out


# ---------- 给校验和 CI 用的汇总 ----------

def all_quests(sheet: dict):
    for chapter in sheet.get("chapters", []):
        for quest in chapter["quests"]:
            yield chapter, quest


def recipe_yield(recipe, index=0):
    """原始配方的第 index 个确定物品产出。不能把副产物和主产物合计。"""
    if recipe["type"] == "gtceu":
        value = recipe["outputs"][index]
        return int(value.partition("x ")[0]) if "x " in value else 1
    if recipe["type"] in ("shaped", "shapeless"):
        return recipe.get("count", 1) if index == 0 else None
    data = recipe["json"]
    result = data.get("results", data.get("result", data.get("output")))
    part = (result if isinstance(result, list) else [result])[index]
    if isinstance(part, str):
        return data.get("count", 1)
    if isinstance(part, dict) and part.get("item") and part.get("chance", 1) == 1:
        return part.get("count", 1)
    return None


def yield_text_matches(quest, phrase, count):
    """保留单位和步骤名，不能用同一段另一种材料的数量来顶替。"""
    if not isinstance(phrase, str) or phrase.count("{}") != 1 or type(count) is not int or count < 1:
        return False
    forms = [str(count)]
    if count < 100:
        tens, ones = divmod(count, 10)
        digits = "〇一二三四五六七八九"
        prefix = (digits[tens] if tens > 1 else "") + ("十" if tens else "")
        forms.append(prefix + (digits[ones] if ones else ""))
    if count == 2:
        forms.append("两")
    lines = [re.sub(r"\s+", "", t) for t in quest["text"]]
    return sum(line.count(phrase.replace("{}", value)) for value in forms for line in lines) == 1


def validate_yields(sheet, recipes):
    by_id = {r["id"]: r for r in recipes}
    quests = {q["key"]: q for _, q in all_quests(sheet)}
    errors = []
    linked = {}
    for fact in sheet.get("facts", []):
        if isinstance(fact.get("batch_text"), dict):
            for key, phrase in fact["batch_text"].items():
                linked.setdefault(key, []).append(phrase)
    # 新增的明确批量句也必须登记。只扫有数量和量词的句式，避开分出、留出和累计产量。
    claim = re.compile(r"(?:一次只?|每批|每次|合成|一批|一炉|产)出([一二三四五六七八九十百两0-9]+)[个份块枚根台件张片颗条瓶桶锭]")
    for key, quest in quests.items():
        phrases = [*quest.get("yields", {}), *linked.get(key, [])]
        for text in quest.get("text", []):
            line = re.sub(r"\s+", "", text)
            for match in claim.finditer(line):
                masked = line[:match.start(1)] + "{}" + line[match.end(1):]
                if not any(isinstance(p, str) and p in masked for p in phrases):
                    errors.append(("FAIL", "Q-09", f"{key} 的「{match.group()}」未登记配方产量"))
        for phrase, refs in quest.get("yields", {}).items():
            for ref in (refs if isinstance(refs, list) and refs else [refs]):
                try:
                    name, sep, number = ref.partition("#")
                    if sep and (not number.isdecimal() or int(number) < 1):
                        raise ValueError
                    count = recipe_yield(by_id[name], int(number) - 1 if sep else 0)
                except (KeyError, ValueError, IndexError, AttributeError, TypeError):
                    count = None
                if not yield_text_matches(quest, phrase, count):
                    errors.append(("FAIL", "Q-09", f"{key} 的「{phrase}」需唯一对应配方 {ref} 的产量 {count}"))
    for fact in sheet.get("facts", []):
        if "batch_count" not in fact and "batch_text" not in fact:
            continue
        links = fact.get("batch_text")
        if not isinstance(links, dict) or not links:
            errors.append(("FAIL", "Q-09", f"{fact.get('claim')} 缺少任务产量文字"))
            continue
        for key, phrase in links.items():
            if (key not in quests or key not in fact.get("quests", [])
                    or not yield_text_matches(quests[key], phrase, fact.get("batch_count"))):
                errors.append(("FAIL", "Q-09", f"{key} 的「{phrase}」与模组配方登记的批量不符"))
    return errors


def counts(sheet: dict) -> dict:
    return {
        "groups": len(sheet.get("groups", [])),
        "chapters": sum(1 for _ in chapter_pages(sheet)),
        "quests": sum(len(c["quests"]) for c in sheet.get("chapters", [])),
    }


def item_refs(sheet: dict):
    """任务书用到的全部物品和标签：[(任务 key, 引用)]。标签以 # 开头。"""
    refs = []
    for chapter in chapter_pages(sheet):
        refs.append((f"章节 {chapter['key']}", chapter["icon"]))
        for quest in chapter["quests"]:
            if quest.get("icon"):
                refs.append((quest["key"], quest["icon"]))
            if quest.get("inspection", {}).get("sample"):
                refs.append((quest["key"], quest["inspection"]["sample"]))
            for task in quest["tasks"]:
                ref = task.get("have") or task.get("submit")
                if ref:
                    refs.append((quest["key"], ref))
            for reward in quest.get("rewards", []):
                if "item" in reward:
                    refs.append((quest["key"], reward["item"]))
    book_icon = sheet.get("book", {}).get("icon")
    if book_icon:
        refs.append(("任务书", book_icon))
    return refs


def tags_used(sheet: dict):
    return sorted({ref[1:] for _, ref in item_refs(sheet) if ref.startswith("#")})


def trace_items(sheet: dict):
    """启动测试要导出“谁能做出它”的物品：事实核对用到的产物，加上只要求持有的物品。"""
    wanted = {f["output"] for f in sheet.get("facts", [])}
    wanted.update(sheet.get("trace_only", []))
    return sorted(wanted)


def validate(sheet: dict, known_items: set, have_snapshot: bool, own_tags: set, english: dict = None, known_advancements: set = None):
    """返回 (级别, 编号, 说明) 列表。"""
    out = []
    if english is not None:
        _, _, missing = lang_entries(sheet, english)
        stale = sorted(set(english) - set(TEXTS))
        if missing:
            out.append(("FAIL", "Q-07", f"任务书有 {len(missing)} 条文字没有英文（共 {len(TEXTS)} 条）。在 design/sheets/quests_en.json 里补上，例如 {missing[0]}"))
        if stale:
            out.append(("FAIL", "Q-07", f"quests_en.json 里有 {len(stale)} 条对不上任何任务文字（任务改了或删了），删掉它们，例如 {stale[0]}"))
        for key, text in english.items():
            if "{" in text or "}" in text:
                out.append(("FAIL", "Q-07", f"quests_en.json 的 {key} 里有花括号，FTB Quests 会把它当成翻译键"))
    group_keys = [g["key"] for g in sheet.get("groups", [])]
    if len(set(group_keys)) != len(group_keys):
        out.append(("FAIL", "Q-01", "quests.json 的 groups 里有重复的 key"))
    quests = {}
    files = set()
    for chapter in chapter_pages(sheet):
        if chapter["group"] not in group_keys:
            out.append(("FAIL", "Q-01", f"章节 {chapter['key']} 的 group {chapter['group']} 不存在"))
        if chapter["file"] in files:
            out.append(("FAIL", "Q-01", f"章节文件名重复：{chapter['file']}"))
        files.add(chapter["file"])
        spots = {}
        for quest in chapter["quests"]:
            key = quest.get("key", "")
            if not key or key in quests:
                out.append(("FAIL", "Q-01", f"任务 key 为空或重复：{key!r}"))
                continue
            quests[key] = (chapter, quest)
            if not quest.get("title") or not quest.get("text"):
                out.append(("FAIL", "Q-02", f"任务 {key} 缺标题或说明文字"))
            if not quest.get("tasks"):
                out.append(("FAIL", "Q-02", f"任务 {key} 没有完成条件"))
            if quest.get("shape", "") not in SHAPES:
                out.append(("FAIL", "Q-02", f"任务 {key} 的 shape 不认识：{quest.get('shape')}"))
            for line in quest.get("text", []):
                if "&" in line:
                    out.append(("FAIL", "Q-02", f"任务 {key} 的文字里有 &，FTB Quests 会把它当成颜色代码"))
            pos = tuple(quest.get("pos", ()))
            if len(pos) != 2:
                out.append(("FAIL", "Q-03", f"任务 {key} 的 pos 要写成 [x, y]"))
                continue
            for other_key, other in spots.items():
                if abs(other[0] - pos[0]) < 1.0 and abs(other[1] - pos[1]) < 1.0:
                    out.append(("FAIL", "Q-03", f"任务 {key} 和 {other_key} 在画面上叠在一起了"))
            spots[key] = pos
            if not quest.get("icon") and not any(("have" in t or "submit" in t) for t in quest.get("tasks", [])):
                out.append(("FAIL", "Q-02", f"任务 {key} 没有物品条件，需要自己指定 icon"))
            if quest.get("hide_until_deps_complete") and not quest.get("deps"):
                out.append(("FAIL", "Q-02", f"任务 {key} 要求隐藏至前置完成，却没有前置"))
            if quest.get("min_deps") is not None:
                if not isinstance(quest["min_deps"], int) or not 1 <= quest["min_deps"] < len(quest.get("deps", [])):
                    out.append(("FAIL", "Q-02", f"任务 {key} 的 min_deps 要是 1 到前置数减一之间的整数"))
            for task in quest.get("tasks", []):
                if not (task.get("check") or "have" in task or "submit" in task or "advancement" in task):
                    out.append(("FAIL", "Q-02", f"任务 {key} 有不认识的完成条件：{task}"))
                if str(task.get("submit", "")).startswith("#"):
                    out.append(("FAIL", "Q-02", f"任务 {key}：上交不能用标签，写具体物品"))
                if (task.get("have", "") or "").startswith("#") and not task.get("name"):
                    out.append(("FAIL", "Q-02", f"任务 {key}：用标签的条件要写 name，告诉玩家要的是什么"))
                if known_advancements is not None and task.get("advancement") and task["advancement"] not in known_advancements:
                    out.append(("FAIL", "Q-08", f"任务 {key} 要的进度 {task['advancement']} 不存在（不在 registry-snapshot/advancements.json 里，也不是 pack/kubejs/data 下自己写的进度）"))
    for key, (chapter, quest) in quests.items():
        for dep in quest.get("deps", []):
            if dep not in quests:
                out.append(("FAIL", "Q-04", f"任务 {key} 的前置 {dep} 不存在"))
        if "open_quests" in quest:
            targets = quest["open_quests"]
            if (not quest.get("text") or not isinstance(targets, list) or not targets
                    or any(not isinstance(t, str) or t == key or t not in quests for t in targets)
                    or len(targets) != len(set(targets))):
                out.append(("FAIL", "Q-04", f"任务 {key} 的跳转需要正文和互不重复的其他任务编号"))
    # 环检查
    state = {}

    def visit(key, trail):
        if state.get(key) == 2:
            return
        if state.get(key) == 1:
            out.append(("FAIL", "Q-04", f"任务前置成环：{' -> '.join(trail + [key])}"))
            return
        state[key] = 1
        for dep in quests[key][1].get("deps", []):
            if dep in quests:
                visit(dep, trail + [key])
        state[key] = 2

    for key in quests:
        visit(key, [])
    # 没有前置的任务只能有一个起点（序章第一个），其余都要能从它走到
    roots = [k for k, (_, q) in quests.items() if not q.get("deps")]
    if len(roots) > 1:
        out.append(("FAIL", "Q-04", f"没有前置的任务应该只有一个，现在有 {roots}"))
    # 物品与标签
    for where, ref in item_refs(sheet):
        if ref.startswith("#"):
            tag = ref[1:]
            if tag.startswith("everlit:") and tag not in own_tags:
                out.append(("FAIL", "Q-05", f"{where} 用到的标签 {tag} 不在 tags.csv 里"))
        elif have_snapshot and ref not in known_items:
            out.append(("FAIL", "Q-05", f"{where} 用到的物品 {ref} 不在注册表快照里，也不是自定义物品"))
    for n, fact in enumerate(sheet.get("facts", []), start=1):
        for field in ("claim", "type", "output", "quests"):
            if not fact.get(field):
                out.append(("FAIL", "Q-06", f"facts 第 {n} 条缺 {field}"))
        if "pattern_counts" in fact:
            counts = fact["pattern_counts"]
            if (fact.get("type") != "minecraft:crafting_shaped" or not isinstance(counts, dict) or not counts
                    or any(not name or type(n) is not int or n < 1 for name, n in counts.items())
                    or sum(counts.values()) > 9):
                out.append(("FAIL", "Q-06", f"facts 第 {n} 条须列明有序合成各原料的占格数，合计 1 至 9 格"))
        if "craft_inputs" in fact:
            cells = fact["craft_inputs"]
            if (fact.get("type") != "minecraft:crafting_shapeless" or "input_count" in fact
                    or not isinstance(cells, list) or not 1 <= len(cells) <= 9
                    or any(not isinstance(x, str) or not x or (have_snapshot and x not in known_items) for x in cells)
                    or type(fact.get("output_count")) is not int or fact["output_count"] < 1):
                out.append(("FAIL", "Q-06", f"facts 第 {n} 条需列明无序合成的 1 至 9 格物品和正整数产量"))
        elif "input_count" in fact or "output_count" in fact:
            if (not fact.get("input_any") or not fact.get("type", "").startswith("gtceu:")
                    or any(type(fact.get(k)) is not int or fact[k] < 1 for k in ("input_count", "output_count"))):
                out.append(("FAIL", "Q-06", f"facts 第 {n} 条需要 GT 配方、原料及正整数输入和输出数量"))
        for key in fact.get("quests", []):
            if key not in quests:
                out.append(("FAIL", "Q-06", f"facts 第 {n} 条指向的任务 {key} 不存在"))
        if fact.get("output") and have_snapshot and fact["output"] not in known_items:
            out.append(("FAIL", "Q-06", f"facts 第 {n} 条的 output {fact['output']} 不在注册表快照里"))
    for n, drop in enumerate(sheet.get("drops", []), start=1):
        for field in ("claim", "item", "quests"):
            if not drop.get(field):
                out.append(("FAIL", "Q-06", f"drops 第 {n} 条缺 {field}"))
        if bool(drop.get("entity")) == bool(drop.get("block")):
            out.append(("FAIL", "Q-06", f"drops 第 {n} 条：entity 和 block 要写且只写一个"))
        for key in drop.get("quests", []):
            if key not in quests:
                out.append(("FAIL", "Q-06", f"drops 第 {n} 条指向的任务 {key} 不存在"))
        if have_snapshot and drop.get("item") and drop["item"] not in known_items:
            out.append(("FAIL", "Q-06", f"drops 第 {n} 条的物品 {drop['item']} 不在注册表快照里"))
    for item in sheet.get("trace_only", []):
        if have_snapshot and item not in known_items:
            out.append(("FAIL", "Q-06", f"trace_only 里的 {item} 不在注册表快照里"))
    return out
