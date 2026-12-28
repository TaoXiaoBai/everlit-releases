"""临时单人客户端的切档原型。只在隔离运行目录装一条假配方和 B 世界的标记。"""
import json
import os
from pathlib import Path
import re


def install(root, output):
    run = Path(root) / "run"
    if os.environ.get("GITHUB_ACTIONS") != "true" or output.resolve() != run / "kubejs/exported/everlit":
        return False
    scripts = run / "kubejs"
    if not (scripts / "startup_scripts/zz_everlit_ci_screens.js").is_file():
        return False  # 专服
    if not (scripts / "server_scripts/zz_everlit_ci_playertest.js").is_file():
        raise ValueError("缺少原有客户端自测")
    saves = run / "saves"
    targets = [(scripts / (kind + "_scripts") / ("zz_" + name), Path(root) / "tools/ci" / name)
               for kind, name in (("startup", "everlit_ci_worlds.js"), ("startup", "everlit_ci_world_pack.js"),
                                  ("server", "everlit_ci_world_inputs.js"), ("server", "everlit_ci_world_recipes.js"),
                                  ("client", "everlit_ci_world_switch.js"))]
    pack = scripts / "everlit-expert-fixture"
    flat = scripts / "everlit-flat-fixture"
    paths = [pack, flat] + [saves / ("EverlitProbe" + c) for c in "BC"] + [dst for dst, _ in targets]
    if any(p.exists() or p.is_symlink() or p.resolve() != p for p in paths):
        raise FileExistsError("仅可在空白临时目录启用切档原型")
    recipes = pack / "data/everlit_test/recipes"
    recipes.mkdir(parents=True)
    with (pack / "pack.mcmeta").open("x") as out:
        json.dump({"pack": {"pack_format": 15, "description": "Everlit world marker fixture, test only"}}, out)
    with (recipes / "expert_marker.json").open("x") as out:
        json.dump({"type": "minecraft:crafting_shapeless", "ingredients": [{"item": "minecraft:barrier"}],
                   "result": {"item": "minecraft:structure_void"}}, out)
    # 仅改这两档的地形。整合包有单独的主世界维度文件，优先级高于开档时传入的超平坦预设。
    dimension = flat / "data/minecraft/dimension"
    dimension.mkdir(parents=True)
    with (flat / "pack.mcmeta").open("x") as out:
        json.dump({"pack": {"pack_format": 15, "description": "Everlit terrain fixture, test only"}}, out)
    with (dimension / "overworld.json").open("x") as out:
        json.dump({"type": "minecraft:overworld", "generator": {"type": "minecraft:flat", "settings": {
            "biome": "minecraft:plains", "structure_overrides": [], "lakes": False, "features": False,
            "layers": [{"height": 1, "block": "minecraft:bedrock"}, {"height": 2, "block": "minecraft:dirt"},
                       {"height": 1, "block": "minecraft:grass_block"}]}}}, out)
    for dst, src in targets:
        with dst.open("xb") as out:
            out.write(src.read_bytes())
    return True


def verify(lines):
    """按日志顺序核对三次载入、开场和 EMI 配方页，任一缺失、串档、重复或超时都失败。"""
    traces = []
    for line in lines:
        if "[everlit-world] " in line:
            traces.append(line.split("[everlit-world] ", 1)[1].strip())
        elif "[everlit-opening] " in line:
            traces.append(line.split("[everlit-opening] ", 1)[1].strip())
    expected = []
    lime = "everlit_test:world_probe_normal minecraft:lime_dye"
    for c in "ABC":
        mode, dye = ("expert", "orange") if c == "B" else ("normal", "lime")
        identity = f"everlit_test:world_probe_{mode} minecraft:{dye}_dye"
        expected.extend(["marker=" + str(c == "B").lower(), f"loaded={c} tick=0 {identity} ores=176",
                         "start", "light", r"end frames=[1-9][0-9]*"])
        # C 不开聊天框，片头要自己接到难度选择，四个按钮齐全。
        if c == "C":
            expected.append("tier=auto traveler,standard,expert,later")
        expected.extend([f"render={c} frames=2 {identity} category=minecraft:smelting"])
        if c == "B":
            expected.append("render=B frames=2 everlit:expert_cured_t1 everlit:expert_cured_t1 category=minecraft:smelting")
        if c != "C":
            expected.append("unloaded=" + c)
    # 在 C 里用指令再打开，锁定专家档，自动存档重进。重进后没有片头，也不再问难度。
    expected.extend(["tier=confirm go,back", "marker=false", f"loaded=D tick=0 {lime} ores=176",
                     "toast=held,shown", "reopened=C tier=expert", r"complete ms=[1-9][0-9]*"])
    for i, entry in enumerate(expected):
        actual = traces[i] if i < len(traces) else "缺失"
        if not re.fullmatch(entry, actual):
            return False, f"第 {i + 1} 条应为 {entry}，实际 {actual[:140]}"
    if len(traces) != len(expected) or int(traces[-1].split("=")[1]) > 360000:
        return False, "额外记录或切档超时"
    return True, "普通青柠 → 专家橙和固化胚 → 普通青柠，三次第 0 刻和四次 EMI 各两帧都一致。片头接到难度选择，锁定专家档后自动重进，切档 " + traces[-1][12:] + " ms"
