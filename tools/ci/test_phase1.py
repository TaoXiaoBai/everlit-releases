"""Run from the repository root with python3 tools/ci/test_phase1.py."""
import contextlib
import copy
import gzip
import hashlib
import struct
import tomllib
import zipfile
import io
import json
import math
import os
import re
from itertools import combinations
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import cf_export
import server_export
import ci_inputs
import inspect_client
import world_probe
import inspect_export
import resolve_mods
import everlit_check
import everlit_gen
import everlit_quests
import reach
import verify_boot
import ore_yields
import power_limits
import wait_selftest
import structure_inventory


SEAL = "everlit:mastery_seal"
COIN = "everlit:guild_coin_"


def restore_legacy_prices(page, q):
    """Project only the currency delta back onto the frozen 1,402-quest save contract."""
    key = q["key"]
    if page in reach.GUILDS or key.startswith("challenge_outbound_"):
        q["rewards"] = [r for r in q.get("rewards", [])
                        if r.get("item") != SEAL and not r.get("item", "").startswith(COIN)]
    for r in q.get("rewards", []):
        if not r.get("item", "").startswith(COIN):
            continue
        r["item"] = "everlit:guild_coin"
        if page == "board":
            r["count"] = 2 ** int(key[-1])
        if page == "challenge":
            high = key.startswith("challenge_stock_") or key in {
                "challenge_all_bosses", "challenge_all_stock", "challenge_marks", "challenge_discs"}
            r["count"] = 64 if high else (16 if key == "challenge_shards" else 32)
    for t in q["tasks"]:
        if t.get("submit", "").startswith(COIN):
            t["submit"] = "everlit:guild_coin"
    if page == "dispatch" and key.endswith(("_lead", "_pack", "_rest")):
        assert q["tasks"].pop() == {"submit": SEAL, "count": 1}


GUILD_READING = {"expedition4_volcano", "expedition4_shard", "artisan_expert"}


def legacy_page(chapter, count):
    """Fingerprint the saved identifiers, gates and payouts. Wording and layout can change."""
    fields = ("id", "tasks", "rewards", "dependencies", "min_required_dependencies",
              "progression_mode", "can_repeat", "optional")
    data = [everlit_quests.object_id("chapter", chapter["key"])]
    for quest in chapter["quests"][:count]:
        obj = everlit_quests._quest(quest)
        for part in obj["tasks"] + obj.get("rewards", []):
            part.pop("title", None)
            # 原 ID、数量和自动发放方式必须不变。共领范围单独按全书核对。
            part.pop("team_reward", None)
        data.append({k: obj[k] for k in fields if k in obj})
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def everlit_lang(locale):
    """玩家看到的文字。中文正文按面板宽度排过行，这里换回源表原文再逐字核对。"""
    path = ci_inputs.ROOT / "pack/kubejs/assets/everlit/lang" / (locale + ".json")
    values = json.loads(path.read_text(encoding="utf-8"))
    return everlit_quests.unwrap_zh(everlit_quests.load(ci_inputs.ROOT), values) if locale == "zh_cn" else values


class PowerLimits(unittest.TestCase):
    def test_fuel_time_and_new_world_default(self):
        root = ci_inputs.ROOT / "pack"
        ie = tomllib.loads((root / "defaultconfigs/immersiveengineering-server.toml").read_text())
        self.assertEqual(ie["machines"]["dieselGen_output"], power_limits.LIMITS[2])
        g = tomllib.loads((root / "config/Mekanism/generators.toml").read_text())["generators"]
        self.assertEqual(g, {"gas_generator": {"ethyleneBurnTicks": 90}})
        g["gas_generator"]["ethyleneDensityMultiplier"] = "40"
        g["bio_generator"] = {"bioGeneration": "350"}
        conversion = {"feConversionRate": "2.5000", "HydrogenEnergyDensity": "200"}
        h, e = power_limits.full_gas_rates(g, conversion)
        self.assertEqual(h, 20480)
        self.assertTrue(32085 < e < 32086)
        self.assertLess(e, power_limits.LIMITS[4])
        g["gas_generator"]["ethyleneBurnTicks"] = 40
        before = power_limits.full_gas_rates(g, conversion)[1]
        self.assertEqual(before, 72192)
        self.assertGreater(before, power_limits.LIMITS[4])
        g["gas_generator"]["ethyleneBurnTicks"] = 0
        with self.assertRaises(ValueError):
            power_limits.full_gas_rates(g, conversion)

    def test_mana_fluxfield(self):
        sheets = ci_inputs.ROOT / "design/sheets"
        _, item, tier, slots, layout = everlit_gen.machine_tiers(sheets)["botania:mana_fluxfield"]
        self.assertEqual((item, tier, slots, layout), ("botania:mana_fluxfield", "hv", [0, 1], "SRS/RMR/SRS"))
        self.assertEqual(everlit_gen.MACHINE_CHAPTER[tier], 4)
        texts = everlit_gen.read_json(sheets / "quests_en.json", {})
        hint = texts["everlit.quest.botanic_works_6.text2"]
        for value in ("10 FE", "1,600 FE", "12,800 FE"):
            self.assertIn(value, hint)

    def test_generator_chapters(self):
        rows = everlit_gen.machine_tiers(ci_inputs.ROOT / "design/sheets")
        tiers = {v[1]: v[2] for v in rows.values()}
        self.assertEqual(tiers["mekanismgenerators:gas_burning_generator"], "hv")
        self.assertEqual(tiers["industrialforegoing:mycelial_reactor"], "uv")
        for prefix in ("furnator", "magmator", "thermo_generator", "solar_panel", "reactor"):
            for grade in ("starter", "basic", "hardened", "blazing", "niotic", "spirited", "nitro"):
                self.assertIn(f"powah:{prefix}_{grade}", tiers)


class GTMachineOutputs(unittest.TestCase):
    bath = dict(id="bath_sample", type="gtceu", machine="chemical_bath", source="工位测试",
                inputs=["gtceu:stainless_steel_plate"], fluid_inputs=["gtceu:sulfuric_acid 100"],
                outputs=["gtceu:small_stainless_steel_dust"], fluid_outputs=["gtceu:diluted_sulfuric_acid 100"],
                duration=80, eut=480)
    laser = dict(id="laser_sample", type="gtceu", machine="laser_engraver", source="透镜测试",
                 inputs=["gtceu:titanium_plate"], outputs=["gtceu:small_titanium_dust"],
                 not_consumable=["gtceu:blue_glass_lens"], duration=100, eut=1920)

    def test_builder_and_rig_agree(self):
        script = everlit_gen.build_recipes([self.bath, self.laser])
        self.assertIn('.inputFluids("gtceu:sulfuric_acid 100").itemOutputs("gtceu:small_stainless_steel_dust")'
                      '.outputFluids(Fluid.of("gtceu:diluted_sulfuric_acid", 100)).duration(80).EUt(480)', script)
        self.assertIn('.itemInputs("gtceu:titanium_plate").notConsumable("gtceu:blue_glass_lens")'
                      '.itemOutputs("gtceu:small_titanium_dust").duration(100).EUt(1920)', script)
        bath, laser = ci_inputs.machine_runs([self.bath, self.laser])[:2]
        self.assertEqual(bath["outputs"], [["gtceu:small_stainless_steel_dust", 1],
                                           ["fluid/gtceu:diluted_sulfuric_acid", 100]])
        self.assertEqual(bath["fluids"], [["gtceu:sulfuric_acid", 100]])
        self.assertEqual(bath["block"], "gtceu:hv_chemical_bath")
        self.assertEqual(laser["block"], "gtceu:ev_laser_engraver")
        self.assertEqual(laser["inputs"], [["gtceu:titanium_plate", 1]])
        self.assertEqual(laser["reusable"], ["gtceu:blue_glass_lens"])
        self.assertEqual(bath["verify_recipe"], "everlit:chemical_bath/bath_sample")
        self.assertEqual(laser["verify_recipe"], "everlit:laser_engraver/laser_sample")

    def test_output_validation(self):
        read = everlit_gen.read_json

        def problems(row):
            def replace(path, default=None):
                return [row] if path.name == "recipes.json" else read(path, default)

            with patch.object(everlit_gen, "read_json", replace):
                return [p[1] for p in everlit_check.rule_recipes(ci_inputs.ROOT) if p[0] == "FAIL"]

        self.assertEqual(problems(self.bath), [])
        self.assertEqual(problems(self.laser), [])
        for spec in ["gtceu:sulfuric_acid -1", "gtceu:sulfuric_acid", "gtceu:sulfuric_acid 0",
                     "gtceu:sulfuric_acid 10.5", "bad id 1", {}, None]:
            self.assertIn("R-02", problems(dict(self.bath, fluid_outputs=[spec])))
        self.assertIn("R-01", problems(dict(self.bath, fluid_outputs=["gtceu:unknown_acid 50"])))
        self.assertIn("R-02", problems(dict(self.bath, fluid_outputs=self.bath["fluid_outputs"] * 2)))
        self.assertIn("R-01", problems(dict(self.laser, not_consumable=["gtceu:unknown_lens"])))
        for lens in [self.laser["inputs"], self.laser["not_consumable"] * 2, ["2x gtceu:blue_glass_lens"],
                     "gtceu:blue_glass_lens", [None]]:
            self.assertIn("R-02", problems(dict(self.laser, not_consumable=lens)))
        for field in ("not_consumable", "fluid_inputs", "fluid_outputs"):
            self.assertIn("R-02", problems(dict(id="invalid", type="shapeless", ingredients=["minecraft:stick"],
                                                output="minecraft:stick", source="反例", **{field: ["minecraft:stick"]})))


class MachineTiers(unittest.TestCase):
    def test_travel_parts_and_gates(self):
        sheets = ci_inputs.ROOT / "design/sheets"
        rows = everlit_gen.capability_gates(sheets)
        for rid in ("ae2:transform/entangled_singularity", "ae2:transform/entangled_singularity_from_pearl"):
            self.assertEqual(rows[rid][1:5],
                             ["ae2:quantum_entangled_singularity", "everlit:tech_core_ch5", "ingredients", "add"])
        recipes = {r["output"]: r for r in everlit_gen.tiered_recipes(sheets) if "output" in r}
        self.assertNotIn("everlit:tech_core_ch5", recipes["ae2:quantum_link"]["key"].values())
        teleporter = recipes["mekanism:teleporter"]
        used = [teleporter["key"][c] for line in teleporter["pattern"] for c in line if c != " "]
        for key in ["everlit:tech_core_ch4", "everlit:tech_core_ch5", "gtceu:iv_machine_hull",
                    "#gtceu:circuits/iv", "mekanism:teleportation_core"]:
            self.assertEqual(used.count(key), 1)
        tier = everlit_gen.machine_tiers(sheets)["mekanism:digital_miner"][2]
        self.assertEqual(everlit_gen.MACHINE_CHAPTER[tier], 4)

    def test_preserve_anchor_ingredients(self):
        sheets = ci_inputs.ROOT / "design/sheets"
        original = {r["id"]: r for r in everlit_gen.read_json(sheets / "recipes.json", [])}
        tiers = everlit_gen.machine_tiers(sheets)
        self.assertEqual(sum(v[1] == "productivebees:powered_centrifuge" for v in tiers.values()), 2)
        self.assertEqual({v[2] for v in tiers.values()}, set(everlit_gen.MACHINE_CHAPTER))
        self.assertFalse(any(v[1].startswith("gtceu:") for v in tiers.values()))
        count = 0
        for r in everlit_gen.tiered_recipes(sheets):
            old = original[r["id"]]
            rid = "everlit:" + r["id"]
            if rid not in tiers:
                self.assertEqual(old, r)
                continue
            count += 1
            source = old.get("json", old)
            target = r.get("json", r)
            pattern = "".join(target["pattern"])
            self.assertEqual(pattern.count("@"), 1)
            self.assertEqual(pattern.count("%"), 1)
            for key, ingredient in source["key"].items():
                self.assertIn(key, pattern)
                self.assertEqual(ingredient, target["key"][key])
            self.assertEqual(old["output"], r["output"])
            self.assertEqual(old.get("replaces"), r.get("replaces"))
        self.assertGreaterEqual(count, 22)

    def test_voltage_and_alternate_recipe(self):
        item = "test:machine"
        hull = "gtceu:mv_machine_hull"
        slots = [{"item": hull}, {"tag": "gtceu:circuits/mv"}]
        row = {"type": "minecraft:crafting_shapeless", "result": {"item": item}, "ingredients": slots}
        graph = {"test:make": ["craft", ["i:" + item], []]}
        objects = {"test:make": [["i:" + item], [["i:" + hull], ["i:test:circuit"]]]}
        files = {
            "machine_tiers.json": {"rows": {"test:make": row}, "ids": ["test:make"]},
            "recipes_all_obj.json": objects, "recipes_all_json.json": graph,
            "items.json": {"ids": [item, hull]},
            "tags_all.json": {"items": {"gtceu:circuits/mv": ["test:circuit"]}},
        }
        table = {"test:make": (2, item, "mv", "add", "")}
        def valid():
            return verify_boot.verify_machine_tiers(Path("."), Path("."))[0]
        with patch.object(verify_boot, "load", lambda p: files[p.name]), \
             patch.object(everlit_gen, "machine_tiers", return_value=table):
            self.assertTrue(valid())
            inputs = objects["test:make"][1]
            for kind, limit, field in [("minecraft:crafting_shapeless", 9, "ingredients"),
                                       ("industrialforegoing:dissolution_chamber", 8, "input")]:
                row["type"] = kind
                row[field] = slots
                slots[2:] = [{"item": "test:a"}] * (limit - 2)
                inputs[2:] = [["i:test:a", "i:test:b"]] * (limit - 2)
                self.assertTrue(valid())
                slots.append({"item": "test:b"})
                self.assertFalse(valid())
                inputs.append(["i:test:b"])
                self.assertFalse(valid())
                slots.pop()
                self.assertFalse(valid())
                inputs.pop()
                self.assertTrue(valid())
                del row[field]
            del slots[2:], inputs[2:]
            row.update(type="minecraft:crafting_shapeless", ingredients=slots)
            original = objects.pop("test:make")
            objects["test:other"] = [["i:test:other"], [["i:test:wire"]]]
            self.assertFalse(valid())
            objects["test:make"] = [["i:test:other"], original[1]]
            self.assertFalse(valid())
            objects["test:make"] = original
            self.assertTrue(valid())
            slots[1]["tag"] = "gtceu:circuits/lv"
            self.assertFalse(valid())
            slots[1]["tag"] = "gtceu:circuits/mv"
            objects["test:make"][1][1].append("i:test:wire")
            self.assertFalse(valid())
            objects["test:make"][1][1].pop()
            graph["test:free"] = ["craft", ["i:" + item], [["i:" + item]]]
            self.assertFalse(valid())
            graph["test:free"][0] = "enderio:soul_binding"
            self.assertTrue(valid())
            graph["test:free"][2][0].append("i:test:wire")
            self.assertFalse(valid())


    def test_machine_grid_is_specific_to_its_station(self):
        check = verify_boot.machine_slot_error
        self.assertIsNotNone(check({"pattern": ["ABCD"]}, [1]*4, [1]*4))
        self.assertIsNotNone(check({"pattern": ["A", "BB"]}, [1]*3, [1]*3))
        self.assertIsNone(check({"type": "create:mechanical_crafting", "pattern": ["AAAAA"]*5},
                                [1]*25, [1]*25))
        self.assertIsNone(check({"type": "draconicevolution:fusion_crafting"}, [1]*9, [1]*9))
        self.assertIsNotNone(check({"type": "draconicevolution:fusion_crafting"}, [1]*9, [1]*8))
        self.assertIsNotNone(check({"type": "test:unknown"}, [1], [1]))


class BlockPolishing(unittest.TestCase):
    def test_only_missing_ids_are_repaired(self):
        import subprocess
        subprocess.run(["node", "tools/ci/test_polishing.cjs"], cwd=ci_inputs.ROOT, check=True)

    def test_recorded_pairs_and_version(self):
        # 六份真实启动产物，首启、重启、专家档共 18 份记录。固定原始编号和产物，避免闭环自证。
        table = verify_boot.load(verify_boot.POLISHING_TABLE)
        self.assertEqual(len(table), 206)
        pairs = {verify_boot.POLISHING_PREFIX + name.replace(":", "/", 1): target for name, target in table.items()}
        self.assertEqual(hashlib.sha256(json.dumps(pairs, sort_keys=True).encode()).hexdigest(),
                         "c1cf4d19987e8aa1d541ec307f561ee086b6c430d7852384b165307dfd63c636")
        lock = verify_boot.ROOT / "pack/mods/create-dragons-plus.pw.toml"
        self.assertEqual(tomllib.loads(lock.read_text())["download"]["hash"],
                         "cb249347ad15914619a81371b4cfa35f74f575ed")
        items = set(verify_boot.load(verify_boot.ROOT / "registry-snapshot/items.json")["ids"])
        self.assertFalse((set(table) | set(table.values())) - items)

    def test_each_boot_must_match_all_ids_and_polished_outputs(self):
        table = verify_boot.load(verify_boot.POLISHING_TABLE)
        raw, actual, rows = {}, {}, []
        for item, output in table.items():
            rid = verify_boot.POLISHING_PREFIX + item.replace(":", "/", 1)
            edges = [["i:" + output], [["i:" + item]]]
            raw[rid] = ["create:sandpaper_polishing", *edges]
            actual[rid] = [*edges, "null", 1]
            rows.append({"input": item, "matches": [rid], "output": output, "count": 1})
        rid = verify_boot.POLISHING_PREFIX + "create/cut_deepslate_wall"
        raw["create:sandpaper_polishing/rose_quartz"] = ["create:sandpaper_polishing", [], []]
        good = {"recipes_all_json": raw, "recipes_all_obj": actual, "block_polishing": {"rows": rows}}
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            paths = [root / folder / "registry" for folder in ("", "second", "expert")]
            for path in paths:
                path.mkdir(parents=True)
                for name, data in good.items():
                    (path / (name + ".json")).write_text(json.dumps(data))
            check = verify_boot.verify_block_polishing
            self.assertTrue(check(root)[0])
            for path in paths:
                cases = [
                    ("recipes_all_json", {k: v for k, v in raw.items() if k != rid}),
                    ("recipes_all_json", {**raw, rid: ["create:cutting", *raw[rid][1:]]}),
                    ("recipes_all_obj", {**actual, rid: [*actual[rid][:-1], 2]}),
                    ("recipes_all_obj", {**actual, rid + "_copy": actual[rid]}),
                    ("block_polishing", rows),
                    ("block_polishing", {}),
                    ("block_polishing", {"rows": rows[1:]}),
                    ("block_polishing", {"rows": [rows[1], *rows[1:]]}),
                ]
                for change in ({"matches": []}, {"matches": [*rows[0]["matches"], "test:other"]},
                               {"matches": ["test:other"]}, {"output": "minecraft:stone"}, {"count": True}):
                    cases.append(("block_polishing", {"rows": [{**rows[0], **change}, *rows[1:]]}))
                record = path / "block_polishing.json"
                record.unlink()
                self.assertFalse(check(root)[0])
                record.write_text(json.dumps(good["block_polishing"]))
                for name, data in cases:
                    file = path / (name + ".json")
                    file.write_text(json.dumps(data))
                    self.assertFalse(check(root)[0], (path, name))
                    file.write_text(json.dumps(good[name]))
            self.assertTrue(check(root)[0])


class CopperPolishing(unittest.TestCase):
    RID = "create_dragons_plus:sandpaper_polishing/create/waxed_copper_tiles"

    def test_same_id_overlay(self):
        # 上游按启动时的去蜡映射生成。用同一资源键兜底，两份都在也只能解析成一条。
        namespace, key = self.RID.split(":")
        path = verify_boot.ROOT / "pack/kubejs/data" / namespace / "recipes" / (key + ".json")
        self.assertEqual(verify_boot.load(path), {
            "type": "create:sandpaper_polishing",
            "ingredients": [{"item": "create:waxed_copper_tiles"}],
            "results": [{"item": "create:copper_tiles"}],
        })

    def test_each_boot_must_match_once_and_polish_one_tile(self):
        good = {"input": "create:waxed_copper_tiles", "matches": [self.RID],
                "output": "create:copper_tiles", "count": 1}
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            files = [root / folder / "registry/copper_polishing.json" for folder in ("", "second", "expert")]
            for path in files:
                path.parent.mkdir(parents=True)
                path.write_text(json.dumps(good), encoding="utf-8")
            self.assertTrue(verify_boot.verify_copper_polishing(root)[0])
            for path in files:
                path.unlink()
                self.assertFalse(verify_boot.verify_copper_polishing(root)[0])
                for change in ({"matches": []}, {"matches": [self.RID, "other:copy"]},
                               {"matches": ["other:copy"]}, {"input": "create:exposed_copper_tiles"},
                               {"output": good["input"]}, {"count": 2}, {"count": True}):
                    with self.subTest(path=path, change=change):
                        path.write_text(json.dumps({**good, **change}), encoding="utf-8")
                        self.assertFalse(verify_boot.verify_copper_polishing(root)[0])
                path.write_text(json.dumps(good), encoding="utf-8")
            self.assertTrue(verify_boot.verify_copper_polishing(root)[0])


class OreYields(unittest.TestCase):
    def test_batches_and_extra_roll(self):
        raw = {'type': 'mekanism:injecting', 'itemInput': {'ingredient': {'tag': 'forge:raw_materials/iron'},
               'amount': 3}, 'output': {'count': 8}}
        self.assertAlmostEqual(ore_yields.max_output('test', raw, {}, {}), 8 / 3)
        raw['itemInput'] = {'ingredient': {'tag': 'forge:storage_blocks/raw_iron'}}
        raw['output']['count'] = 24
        self.assertAlmostEqual(ore_yields.max_output('test', raw, {}, {}), 24 / 9)
        recipe = {'type': 'create:crushing', 'ingredients': [{'item': 'minecraft:iron_ore'}],
                  'results': [{'item': 'create:crushed_raw_iron', 'count': 2},
                              {'item': 'create:crushed_raw_iron', 'chance': 0.01},
                              {'item': 'minecraft:gravel'}]}
        self.assertEqual(ore_yields.max_output('test', recipe, {}, {}), 3)

    def test_thermal_and_slurry(self):
        r = {'type': 'thermal:smelter', 'ingredient': {'item': 'minecraft:ancient_debris'},
             'result': [{'item': 'minecraft:netherite_scrap', 'count': 2, 'locked': True}]}
        with self.assertRaises(ValueError):
            ore_yields.max_output('test', r, {}, {})
        r['result'][0]['chance'] = 1
        self.assertEqual(ore_yields.max_output('test', r, {}, {}), 2)
        slurry = {'type': 'mekanism:dissolution', 'itemInput': {'ingredient': {'tag': 'forge:ores/iron'}},
                  'output': {'amount': 1000, 'slurry': 'mekanism:dirty_iron'}}
        step = {'input': {'amount': 200}, 'output': {'item': 'mekanism:crystal_iron'}}
        table = {'mekanism:processing/iron/crystal/from_slurry': step}
        self.assertEqual(ore_yields.max_output('test', slurry, table, {}), 5)
        step['input']['amount'] = 150
        self.assertGreater(ore_yields.max_output('test', slurry, table, {}), 5)


class Expansion(unittest.TestCase):
    def setUp(self):
        self.book = everlit_quests.load(ci_inputs.ROOT)
        self.pages = {c["key"]: c for c in self.book["chapters"]}
        self.quests = {q["key"]: q for c in self.pages.values() for q in c["quests"]}

    def test_story_page_routes(self):
        """二章至终章按同一页的卡片中心连线，不隐藏前置、穿卡或交叉。"""
        for name in ("ch2", "ch3", "ch4", "ch5", "ch6", "final"):
            with self.subTest(chapter=name):
                rows = self.pages[name]["quests"]
                self.assertFalse(any(q.get("hide_dependency_lines") for q in rows))
                xy = {q["key"]: q["pos"] for q in rows}
                size = {q["key"]: q.get("size", 1) for q in rows}
                edges = [(a, q["key"]) for q in rows for a in q["deps"] if a in xy]

                def side(a, b, c):
                    (x, y), (u, v), (w, z) = xy[a], xy[b], xy[c]
                    return (u - x) * (z - y) - (v - y) * (w - x)

                for a, b in combinations(xy, 2):
                    self.assertGreaterEqual(math.dist(xy[a], xy[b]), (size[a] + size[b]) / 2 + 0.2, (a, b))
                through = []
                for a, b in edges:
                    (x, y), (u, v) = xy[a], xy[b]
                    length = math.dist(xy[a], xy[b])
                    for c, (w, z) in xy.items():
                        if c in (a, b) or not 0 < (w - x) * (u - x) + (z - y) * (v - y) < length ** 2:
                            continue
                        if abs(side(a, b, c)) / length <= size[c] / 2:
                            through.append((a, b, c))
                crosses = [(a, b, c, d) for (a, b), (c, d) in combinations(edges, 2)
                           if side(a, b, c) * side(a, b, d) < 0 and side(c, d, a) * side(c, d, b) < 0]
                self.assertEqual((through, crosses), ([], []))

    def test_chapter_two_wayhome(self):
        page = self.pages["ch2"]
        self.assertEqual(page["group"], "main")
        names = ("gate", "posts", "trace", "home")
        keys = {"ch2_way_" + name for name in names}
        self.assertEqual({q["key"] for q in page["quests"] if q["key"].startswith("ch2_way_")}, keys)
        for q in self.quests.values():
            if q["key"] not in keys:
                self.assertFalse(keys.intersection(q.get("deps", [])), q["key"])
        previous = "ch2_start"
        for name in names:
            card = self.quests["ch2_way_" + name]
            self.assertEqual(card["deps"], [previous])
            self.assertTrue(card["optional"] and card["hide_until_deps_complete"])
            self.assertFalse(card.get("repeatable") or card.get("rewards"))
            self.assertEqual([t["advancement"] for t in card["tasks"]], ["everlit:wayhome/" + name])
            proof = ci_inputs.ROOT / f"pack/kubejs/data/everlit/advancements/wayhome/{name}.json"
            self.assertEqual(json.loads(proof.read_text(encoding="utf-8")),
                             {"criteria": {"record": {"trigger": "minecraft:impossible"}}})
            previous = card["key"]
        self.assertEqual(self.quests["ch2_mail_2"]["tasks"], [{"have": "minecraft:basalt", "count": 12}])

    def assert_field_trip(self, page_key, prefix, folder, parts, start=None, tail=0):
        import subprocess
        page = self.pages[page_key]
        self.assertEqual(page["group"], "main")
        trip = [q for q in page["quests"] if q["key"].startswith(prefix)]
        self.assertEqual([q["key"] for q in trip], [prefix + part for part in parts])
        end = len(page["quests"]) - tail
        self.assertEqual(page["quests"][end - len(parts):end], trip)
        previous = start or page_key + "_start"
        for q, part in zip(trip, parts):
            self.assertEqual(q["deps"], [previous])
            self.assertTrue(q["optional"] and q["hide_until_deps_complete"])
            self.assertFalse(q.get("repeatable") or q.get("rewards"))
            self.assertEqual(len(q["tasks"]), 1)
            self.assertEqual(q["tasks"][0]["advancement"], f"everlit:{folder}/{part}")
            proof = ci_inputs.ROOT / f"pack/kubejs/data/everlit/advancements/{folder}/{part}.json"
            self.assertEqual(json.loads(proof.read_text(encoding="utf-8")),
                             {"criteria": {"record": {"trigger": "minecraft:impossible"}}})
            previous = q["key"]
        keys = {q["key"] for q in trip}
        for q in self.quests.values():
            if q["key"] not in keys:
                self.assertFalse(keys.intersection(q.get("deps", [])), q["key"])
        subprocess.run(["node", f"tools/ci/test_{folder}.cjs"], cwd=ci_inputs.ROOT, check=True)

    def test_story_sill(self):
        self.assert_field_trip("ch0", "ch0_sill_", "sill",
                               ("beam", "trim", "pot", "bloom"),
                               start="ch0_tools", tail=4)
        page = self.pages["ch0"]["quests"]
        self.assertEqual(len(page), 26)
        self.assertEqual(sum(not q.get("optional") for q in page), 13)
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_sill.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch0"), ("quest", "ch0_tools")):
            self.assertIn(everlit_quests.object_id(kind, key), script)
        trials = (ci_inputs.ROOT / "tools/ci/everlit_ci_playertest.js").read_text(encoding="utf-8")
        self.assertEqual(trials.count("slug:'%s', prefix:'%s'" % ("sill", "ch0_sill_")), 1)

    def test_story_washflag(self):
        self.assert_field_trip("ch1", "ch1_washflag_", "washflag",
                               ("basin", "fill", "rinse", "fly"),
                               start="ch1_start", tail=16)
        page = self.pages["ch1"]["quests"]
        self.assertEqual(len(page), 71)
        self.assertEqual(sum(not q.get("optional") for q in page), 14)
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_washflag.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch1"), ("quest", "ch1_start")):
            self.assertIn(everlit_quests.object_id(kind, key), script)
        trials = (ci_inputs.ROOT / "tools/ci/everlit_ci_playertest.js").read_text(encoding="utf-8")
        self.assertEqual(trials.count("slug:'%s', prefix:'%s'" % ("washflag", "ch1_washflag_")), 1)

    def test_story_upwell(self):
        self.assert_field_trip("ch2", "ch2_upwell_", "upwell",
                               ("foot", "lift", "ride", "step"),
                               start="ch2_start", tail=4)
        page = self.pages["ch2"]["quests"]
        self.assertEqual(len(page), 60)
        self.assertEqual(sum(not q.get("optional") for q in page), 15)
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_upwell.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch2"), ("quest", "ch2_start")):
            self.assertIn(everlit_quests.object_id(kind, key), script)
        trials = (ci_inputs.ROOT / "tools/ci/everlit_ci_playertest.js").read_text(encoding="utf-8")
        self.assertEqual(trials.count("slug:'%s', prefix:'%s'" % ("upwell", "ch2_upwell_")), 1)

    def test_story_firebreak(self):
        self.assert_field_trip("ch3", "ch3_firebreak_", "firebreak",
                               ("pair", "cast", "douse", "signal"),
                               start="ch3_start", tail=4)
        page = self.pages["ch3"]["quests"]
        self.assertEqual(len(page), 61)
        self.assertEqual(sum(not q.get("optional") for q in page), 16)
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_firebreak.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch3"), ("quest", "ch3_start")):
            self.assertIn(everlit_quests.object_id(kind, key), script)
        trials = (ci_inputs.ROOT / "tools/ci/everlit_ci_playertest.js").read_text(encoding="utf-8")
        self.assertEqual(trials.count("slug:'%s', prefix:'%s'" % ("firebreak", "ch3_firebreak_")), 1)

    def test_story_dialtest(self):
        self.assert_field_trip("ch4", "ch4_dialtest_", "dialtest",
                               ("blank", "one", "half", "full"),
                               start="ch4_start", tail=4)
        page = self.pages["ch4"]["quests"]
        self.assertEqual(len(page), 62)
        self.assertEqual(sum(not q.get("optional") for q in page), 17)
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_dialtest.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch4"), ("quest", "ch4_start")):
            self.assertIn(everlit_quests.object_id(kind, key), script)
        trials = (ci_inputs.ROOT / "tools/ci/everlit_ci_playertest.js").read_text(encoding="utf-8")
        self.assertEqual(trials.count("slug:'%s', prefix:'%s'" % ("dialtest", "ch4_dialtest_")), 1)

    def test_story_pearlpost(self):
        self.assert_field_trip("ch5", "ch5_pearlpost_", "pearlpost",
                               ("pad", "throw", "land", "stamp"),
                               start="ch5_start", tail=6)
        page = self.pages["ch5"]["quests"]
        self.assertEqual(len(page), 77)
        self.assertEqual(sum(not q.get("optional") for q in page), 24)
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_pearlpost.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch5"), ("quest", "ch5_start")):
            self.assertIn(everlit_quests.object_id(kind, key), script)
        trials = (ci_inputs.ROOT / "tools/ci/everlit_ci_playertest.js").read_text(encoding="utf-8")
        self.assertEqual(trials.count("slug:'%s', prefix:'%s'" % ("pearlpost", "ch5_pearlpost_")), 1)

    def test_story_snowdrill(self):
        self.assert_field_trip("ch6", "ch6_snowdrill_", "snowdrill",
                               ("bay", "sink", "climb", "cross"),
                               start="ch6_start", tail=4)
        page = self.pages["ch6"]["quests"]
        self.assertEqual(len(page), 65)
        self.assertEqual(sum(not q.get("optional") for q in page), 27)
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_snowdrill.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch6"), ("quest", "ch6_start")):
            self.assertIn(everlit_quests.object_id(kind, key), script)
        trials = (ci_inputs.ROOT / "tools/ci/everlit_ci_playertest.js").read_text(encoding="utf-8")
        self.assertEqual(trials.count("slug:'%s', prefix:'%s'" % ("snowdrill", "ch6_snowdrill_")), 1)

    def test_story_lastpage(self):
        self.assert_field_trip("final", "final_lastpage_", "lastpage",
                               ("desk", "open", "turn", "shelve"),
                               start="final_start", tail=13)
        page = self.pages["final"]["quests"]
        self.assertEqual(len(page), 51)
        self.assertEqual(sum(not q.get("optional") for q in page), 15)
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_lastpage.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "final"), ("quest", "final_start")):
            self.assertIn(everlit_quests.object_id(kind, key), script)
        trials = (ci_inputs.ROOT / "tools/ci/everlit_ci_playertest.js").read_text(encoding="utf-8")
        self.assertEqual(trials.count("slug:'%s', prefix:'%s'" % ("lastpage", "final_lastpage_")), 1)

    def test_first_boat_trip(self):
        parts = ("lamp", "away", "bank", "home")
        self.assert_field_trip("ch0", "ch0_oar_", "firstoar", parts, "ch0_wood")
        page = self.pages["ch0"]["quests"]
        self.assertEqual(len(page), 26)
        self.assertEqual(sum(not q.get("optional") for q in page), 13)
        self.assertEqual([q["pos"] for q in page[-4:]], [[2, 1.25], [2, 2.75], [2, 4.25], [2, 5.75]])
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_firstoar.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch0"), ("quest", "ch0_wood")):
            self.assertIn(everlit_quests.object_id(kind, key), script)

    def test_chapter_one_arrow_latch(self):
        parts = ("pulse", "hold", "pass", "reset")
        self.assert_field_trip("ch1", "ch1_latch_", "arrowlatch", parts, start="ch1_post0", tail=12)
        page = self.pages["ch1"]["quests"]
        self.assertEqual([q["pos"] for q in page[-16:-12]], [[-4, 0], [-4, 2], [-4, 4], [-4, 6]])
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_arrowlatch.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch1"), ("quest", "ch1_post0")):
            self.assertIn(everlit_quests.object_id(kind, key), script)

    def test_chapter_one_wool_post(self):
        parts = ("guide", "walk", "clip", "flag")
        self.assert_field_trip("ch1", "ch1_wool_", "woolpost", parts, tail=8)
        page = self.pages["ch1"]["quests"]
        self.assertEqual([q["pos"] for q in page[-12:-8]], [[-4, -2], [-4, -4], [-4, -6], [-4, -8]])
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_woolpost.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch1"), ("quest", "ch1_start")):
            self.assertIn(everlit_quests.object_id(kind, key), script)

    def test_chapter_one_seed_delivery(self):
        parts = ("channel", "launch", "catch", "sow")
        self.assert_field_trip("ch1", "ch1_seed_", "seedrun", parts, tail=4)
        page = self.pages["ch1"]["quests"]
        self.assertEqual([q["pos"] for q in page[-8:-4]], [[-2, -2], [-2, -4], [-2, -6], [-2, -8]])
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_seedrun.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch1"), ("quest", "ch1_start")):
            self.assertIn(everlit_quests.object_id(kind, key), script)

    def test_chapter_one_kiln_shift(self):
        self.assert_field_trip("ch1", "ch1_kiln_", "kilnshift", ("cold", "glass", "blocked", "stone"))
        page = self.pages["ch1"]["quests"]
        self.assertEqual(len(page), 71)
        self.assertEqual(sum(not q.get("optional") for q in page), 14)
        kiln = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_kilnshift.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "ch1"), ("quest", "ch1_start")):
            self.assertIn(everlit_quests.object_id(kind, key), kiln)
        facts = {(f["output"], tuple(f["input_any"])) for f in self.book["facts"]
                 if f.get("type") == "minecraft:smelting" and
                 any(k.startswith("ch1_kiln_") for k in f.get("quests", []))}
        self.assertEqual(facts, {("minecraft:glass", ("minecraft:sand",)),
                                 ("minecraft:stone", ("minecraft:cobblestone",))})

    def test_chapter_three_skypath(self):
        self.assert_field_trip("ch3", "ch3_sky_", "skypath", ("bank", "ridge", "pave", "return"))
        self.assertEqual(self.quests["ch3_mail_2"]["tasks"], [{"have": "aether:holystone", "count": 16}])

    def test_chapter_four_pitshift(self):
        self.assert_field_trip("ch4", "ch4_mine_", "pitshift", ("stops", "tare", "load", "return"))
        self.assertEqual(self.quests["ch4_mail_3"]["tasks"], [{"have": "minecraft:powered_rail", "count": 8}])

    def test_chapter_five_turbine_shift(self):
        self.assert_field_trip("ch5", "ch5_shift_", "turbineshift",
                               ("space", "valve", "rise", "watch", "load", "return"))
        self.assertEqual(self.quests["ch5_dock_5"]["tasks"],
                         [{"have": "mekanismgenerators:fission_reactor_port", "count": 1}])
        self.assertEqual(len(self.pages["ch5"]["quests"]), 77)
        self.assertEqual(sum(not q.get("optional") for q in self.pages["ch5"]["quests"]), 24)

    def test_chapter_six_harbor_shift(self):
        self.assert_field_trip("ch6", "ch6_shift_", "harborshift", ("book", "first", "next", "finish"))
        self.assertEqual([(x["stage"], x["dim"], x["item"], x["count"]) for x in self.book["freight"]
                          if x["key"] in ("ch6_freight_1", "ch6_freight_2")], [
                              ("everlit_lit_ch5", "ad_astra:moon", "ad_astra:moon_stone_bricks", 16),
                              ("everlit_lit_ch5", "ad_astra:mars", "ad_astra:mars_sand", 16)])
        self.assertEqual(len(self.pages["ch6"]["quests"]), 65)
        self.assertEqual(sum(not q.get("optional") for q in self.pages["ch6"]["quests"]), 27)

    def test_final_reply_to_the_ferry(self):
        parts = ("lamp", "flashes", "steady", "shore")
        self.assert_field_trip("final", "final_reply_", "replylight", parts)
        page = self.pages["final"]["quests"]
        self.assertEqual([q["pos"] for q in page[-4:]], [[-2, -2], [-2, -4], [-2, -6], [-2, -8]])
        self.assertEqual(sum(not q.get("optional") for c in self.book["chapters"] if c["group"] == "main"
                             for q in c["quests"]), 141)
        script = (ci_inputs.ROOT / "pack/kubejs/server_scripts/everlit_replylight.js").read_text(encoding="utf-8")
        for kind, key in (("chapter", "final"), ("quest", "final_start")):
            self.assertIn(everlit_quests.object_id(kind, key), script)

    def test_final_reading_links(self):
        expected = {
            "tower": ["relay_18"], "grid": ["relay_24"], "sky": ["challenge_work_observatory"],
            "week": ["challenge_intro"], "stock": ["challenge_stock_artisan", "shop_intro"],
            "night": ["vigil_site"], "train": ["oldtown_arrive"], "cycle": ["ch0_wake"],
            "expert": ["ch0_tier"],
        }
        keys = {"final_after_" + suffix for suffix in expected}
        self.assertEqual({k for k, q in self.quests.items() if q.get("open_quests")}, keys)
        page = self.pages["final"]["quests"]
        self.assertEqual(len(page), 51)
        self.assertEqual(sum(not q.get("optional") for q in page), 15)
        self.assertEqual({q["key"] for q in page[-13:-4]}, keys)
        self.assertEqual(self.quests["final_light"]["tasks"][0]["advancement"], "everlit:beacon/lit_l7")
        self.assertFalse(any(keys.intersection(q.get("deps", [])) for q in self.quests.values()))
        languages = [json.loads((ci_inputs.ROOT / "pack/kubejs/assets/everlit/lang" / (locale + ".json"))
                                .read_text(encoding="utf-8")) for locale in ("zh_cn", "en_us")]
        for suffix, targets in expected.items():
            card = self.quests["final_after_" + suffix]
            self.assertEqual(card["deps"], ["final_light"])
            self.assertTrue(card["optional"] and card["hide_until_deps_complete"])
            self.assertFalse(card.get("repeatable") or card.get("rewards"))
            self.assertEqual(card["tasks"], [{"check": True}])
            self.assertEqual(card["open_quests"], targets)
            node = everlit_quests._quest(card)
            self.assertEqual(len(node["description"]), len(card["text"]) + len(targets))
            for raw, target in zip(node["description"][-len(targets):], targets):
                self.assertTrue(raw.startswith('{"'))
                link = json.loads(raw)
                self.assertEqual(link, {"translate": "everlit.quest." + target + ".title", "underlined": True,
                                        "clickEvent": {"action": "change_page",
                                                       "value": everlit_quests.object_id("quest", target)}})
                self.assertIn(target, self.quests)
                for lang in languages:
                    self.assertTrue(lang.get(link["translate"]), target)

    def test_reading_links_reject_unknown_self_and_duplicate(self):
        card = self.quests["final_after_tower"]
        for bad in [["absent_everlit_quest"], [card["key"]], ["relay_18", "relay_18"], [4], "relay_18", []]:
            card["open_quests"] = bad
            errors = everlit_quests.validate(self.book, set(), False, set())
            self.assertTrue(any(rule == "Q-04" and card["key"] in text and "跳转" in text
                                for severity, rule, text in errors if severity == "FAIL"), bad)

    def test_optional_recovery(self):
        import subprocess
        root = ci_inputs.ROOT
        page = self.pages["recovery"]
        self.assertEqual(page["group"], "works")
        self.assertEqual(sum(len(c["quests"]) for c in self.book["chapters"] if c["group"] == "main"), 473)
        keys = {q["key"] for q in page["quests"]}
        self.assertEqual(len(keys), 13)
        for quest in self.quests.values():
            if quest["key"] not in keys:
                self.assertFalse(set(quest.get("deps", [])) & keys, quest["key"])
        previous = "ch5_light"
        for q in page["quests"]:
            self.assertTrue(q["optional"] and q["hide_until_deps_complete"])
            self.assertEqual(q["deps"], [previous])
            self.assertFalse(q.get("repeatable"))
            self.assertEqual(len(q["tasks"]), 1)
            name = q["key"].removeprefix("recovery_")
            aid = "everlit:recovery/" + name
            self.assertEqual(q["tasks"][0]["advancement"], aid)
            proof = root / "pack/kubejs/data/everlit/advancements/recovery" / (name + ".json")
            self.assertEqual(json.loads(proof.read_text(encoding="utf-8")),
                             {"criteria": {"record": {"trigger": "minecraft:impossible"}}})
            self.assertEqual(q.get("rewards", []), [{"xp_levels": 2}] if q == page["quests"][-1] else [])
            previous = q["key"]
        subprocess.run(["node", "tools/ci/test_recovery.cjs"], cwd=root, check=True)

    def test_optional_oldtown(self):
        """旧城：全部选做，不当主线前置，模组自带的床入口关着，主世界不生成城市。"""
        import subprocess
        import tomllib
        root = ci_inputs.ROOT
        page = self.pages["oldtown"]
        self.assertEqual((page["group"], len(page["quests"])), ("harbor", 18))
        for quest in self.quests.values():
            if not quest["key"].startswith("oldtown_"):
                self.assertFalse(any(dep.startswith("oldtown_") for dep in quest.get("deps", [])), quest["key"])
        for q in page["quests"]:
            name = q["key"].removeprefix("oldtown_")
            self.assertTrue(q["optional"] and q["hide_until_deps_complete"])
            self.assertFalse(q.get("repeatable"))
            self.assertEqual({dep for dep in q["deps"] if not dep.startswith("oldtown_")}, {"ch4_light"} if name == "arrive" else set())
            self.assertEqual([t["advancement"] for t in q["tasks"]], ["everlit:oldtown/" + name])
            self.assertTrue(all(set(r) == {"xp_levels"} and r["xp_levels"] <= 5 for r in q.get("rewards", [])))
        self.assertEqual(sum(r["xp_levels"] for q in page["quests"] for r in q.get("rewards", [])), 16)
        common = tomllib.loads((root / "pack/config/lostcities/common.toml").read_text(encoding="utf-8"))["profiles"]
        self.assertEqual(common["dimensionsWithProfiles"], ["lostcities:lostcity=everlit"])
        # 新算法规划城际高架网，换一片地方就卡全服十秒左右
        profile = json.loads((root / "pack/config/lostcities/profiles/everlit.json").read_text(encoding="utf-8"))
        self.assertEqual(profile["lostcity"]["highwayGenerationMode"], "LEGACY")
        server = tomllib.loads((root / "pack/defaultconfigs/lostcities-server.toml").read_text(encoding="utf-8"))["profiles"]
        self.assertEqual((server["specialBedBlock"], server["selectedProfile"]), ("minecraft:barrier", ""))
        subprocess.run(["node", "tools/ci/test_oldtown.cjs"], cwd=root, check=True)

    def test_optional_vigil(self):
        import subprocess
        root = ci_inputs.ROOT
        page = self.pages["vigil"]
        self.assertEqual(page["group"], "harbor")
        quests = {q["key"].removeprefix("vigil_"): q for q in page["quests"]}
        self.assertEqual(len(quests), 13)
        for quest in self.quests.values():
            if not quest["key"].startswith("vigil_"):
                self.assertFalse(any(dep.startswith("vigil_") for dep in quest.get("deps", [])), quest["key"])
        gates = {"site": {"ch1_light"}, "guest": {"ch2_light"}, "twin": {"ch2_light"}, "long": {"ch3_light"}}
        for name, q in quests.items():
            self.assertTrue(q["optional"] and q["hide_until_deps_complete"])
            self.assertFalse(q.get("repeatable"))
            self.assertEqual({dep for dep in q["deps"] if not dep.startswith("vigil_")}, gates.get(name, set()))
            self.assertTrue(all(set(r) == {"xp_levels"} and r["xp_levels"] <= 5 for r in q.get("rewards", [])))
            if name == "end":
                self.assertEqual(q["tasks"], [{"check": True}])
                continue
            self.assertEqual([t["advancement"] for t in q["tasks"]], ["everlit:vigil/" + name])
            proof = root / f"pack/kubejs/data/everlit/advancements/vigil/{name}.json"
            self.assertEqual(json.loads(proof.read_text(encoding="utf-8")),
                             {"criteria": {"record": {"trigger": "minecraft:impossible"}}})
        self.assertEqual(sum(r["xp_levels"] for q in quests.values() for r in q.get("rewards", [])), 18)
        subprocess.run(["node", "tools/ci/test_vigil.cjs"], cwd=root, check=True)

    def test_optional_salvage(self):
        import subprocess
        root = ci_inputs.ROOT
        page = self.pages["salvage"]
        self.assertEqual(page["group"], "harbor")
        self.assertEqual(sum(len(c["quests"]) for c in self.book["chapters"] if c["group"] == "main"), 473)
        keys = {q["key"] for q in page["quests"]}
        self.assertEqual(len(keys), 15)
        for quest in self.quests.values():
            if quest["key"] not in keys:
                self.assertFalse(set(quest.get("deps", [])) & keys, quest["key"])
        previous = "ch4_light"
        for q in page["quests"]:
            self.assertTrue(q["optional"] and q["hide_until_deps_complete"])
            self.assertEqual(q["deps"], [previous])
            self.assertFalse(q.get("repeatable"))
            self.assertEqual(len(q["tasks"]), 1)
            # 潜艇试灯仍登记既有的 light 回执，任务键避开章节点灯专用的 _light 后缀。
            name = "light" if q["key"] == "salvage_floodlight" else q["key"].removeprefix("salvage_")
            aid = "everlit:salvage/" + name
            self.assertEqual(q["tasks"][0]["advancement"], aid)
            proof = root / "pack/kubejs/data/everlit/advancements/salvage" / (name + ".json")
            self.assertEqual(json.loads(proof.read_text(encoding="utf-8")),
                             {"criteria": {"record": {"trigger": "minecraft:impossible"}}})
            self.assertEqual(q.get("rewards", []), [{"xp_levels": 2}] if q == page["quests"][-1] else [])
            previous = q["key"]
        subprocess.run(["node", "tools/ci/test_salvage.cjs"], cwd=root, check=True)

    def test_side_page_lines(self):
        """工序按显示页检查。委托由左到右升阶，独立目标的连线不画成串联。"""
        pages = {p["key"]: p for p in everlit_quests.chapter_pages(self.book)}
        visible = {"arcane_t4": 16, "expedition_t4": 22, "board": 42, "challenge": 20,
                   "logbook": 6, "journal_2": 6, "journal_3": 6}
        for name, expected in visible.items():
            with self.subTest(page=name):
                page = pages[name]
                points = {q["key"]: q["pos"] for q in page["quests"]}
                edges = [(a, q["key"]) for q in page["quests"] if not q.get("hide_dependency_lines")
                         for a in q["deps"] if a in points]
                self.assertEqual(len(edges), expected)
                if name == "board":
                    for guild in ("artisan", "nexus", "arcane", "expedition", "harvest", "builder"):
                        row = [points[f"board_{guild}_t{n}"] for n in range(1, 8)]
                        self.assertEqual(len({y for x, y in row}), 1)
                        self.assertTrue(all(b[0] > a[0] for a, b in zip(row, row[1:])))
                self.lines_miss(page)
                for a, b in edges:
                    (ax, ay), (bx, by) = points[a], points[b]
                    if ay == by:
                        for other, (x, y) in points.items():
                            if min(ax, bx) < x < max(ax, bx):
                                self.assertGreater(abs(y - ay), 0.5, (a, b, other))
                # 两条没有公共端点的线段在内部相交时，两对端点各在线的两侧。
                def opposite(a, b, c, d):
                    x, y = points[a]
                    dx, dy = points[b][0] - x, points[b][1] - y
                    left, right = (dx * (points[k][1] - y) - dy * (points[k][0] - x) for k in (c, d))
                    return left * right < 0

                for (a, b), (c, d) in combinations(edges, 2):
                    self.assertFalse(opposite(a, b, c, d) and opposite(c, d, a, b), (a, b, c, d))

    def test_distinguish_field_quest_titles(self):
        # 同一对象可以有拍摄、制作、兑换等不同目标。按标题搜索时也要能分辨。
        groups = {"album", "inspection", "bench", "tasting", "pasture", "survey"}
        field = {q["key"] for c in self.pages.values() if c["group"] in groups for q in c["quests"]}
        self.assertTrue(field)
        for locale in ("zh_cn", "en_us"):
            path = ci_inputs.ROOT / "pack/kubejs/assets/everlit/lang" / (locale + ".json")
            lang = json.loads(path.read_text(encoding="utf-8"))
            titles = {}
            for key in self.quests:
                title = " ".join(lang[f"everlit.quest.{key}.title"].split()).casefold()
                self.assertTrue(title, key)
                titles.setdefault(title, set()).add(key)
            conflicts = {t: sorted(keys) for t, keys in titles.items() if len(keys) > 1 and keys & field}
            self.assertFalse(conflicts, (locale, conflicts))

    def test_field_surveys(self):
        import subprocess
        root = ci_inputs.ROOT
        pages = [c for c in self.pages.values() if c["group"] == "survey"]
        self.assertEqual(len(pages), 12)
        keys = {q["key"] for page in pages for q in page["quests"]}
        self.assertEqual(keys, {k for k, q in self.quests.items() if "survey" in q})
        self.assertEqual(len(keys), 144)
        for k, quest in self.quests.items():
            if k not in keys:
                self.assertFalse(keys.intersection(quest.get("deps", [])), k)
        scripts = root / "pack/kubejs/server_scripts"
        adv = root / "pack/kubejs/data/everlit/advancements/survey"
        sites = json.loads((scripts / "everlit_generated_survey.js").read_text().split(" = ", 1)[1])
        self.assertEqual({k.removeprefix("survey_") for k in keys}, {p.stem for p in adv.glob("*.json")})
        expected, samples, tips, english_tips, counts = {}, set(), set(), set(), {}
        en = json.loads((root / "design/sheets/quests_en.json").read_text())
        for page in pages:
            self.assertEqual(len(page["quests"]), 12)
            for n, q in enumerate(page["quests"]):
                key = q["key"].removeprefix("survey_")
                self.assertTrue(q["optional"])
                self.assertFalse(q.get("rewards") or q.get("hide_until_deps_complete"))
                self.assertEqual(len(q["deps"]), 1)
                if q["survey"]["biome"] == "ad_astra:orbit":
                    self.assertEqual(q["deps"], ["ch6_start"])
                elif n % 4:
                    self.assertEqual(q["deps"], [page["quests"][n - 1]["key"]])
                else:
                    self.assertRegex(q["deps"][0], r"^ch[1-6]_start$")
                self.assertEqual(q["tasks"], [{"advancement": "everlit:survey/" + key, "name": "勘察 · " + q["title"]}])
                spec = q["survey"]
                dim, biome = spec["dimension"], spec["biome"]
                self.assertEqual(set(spec), {"dimension", "biome"})
                self.assertNotIn(biome, expected)
                self.assertNotIn(q["icon"], samples)
                self.assertNotIn(q["icon"], {"minecraft:air", "minecraft:spyglass"})
                expected[biome] = {"key": key, "dimension": dim, "sample": q["icon"]}
                samples.add(q["icon"])
                counts[dim] = counts.get(dim, 0) + 1
                self.assertIn(biome, q["text"][0])
                self.assertIn("蹲下对空右击", q["text"][0])
                name = "everlit.quest." + q["key"] + "."
                self.assertIn(biome, en[name + "text0"])
                self.assertIn("spyglass", en[name + "text0"])
                tips.add(q["text"][1])
                english_tips.add(en[name + "text1"])
                data = json.loads((adv / (key + ".json")).read_text())
                self.assertEqual(data, {"criteria": {"record": {"trigger": "minecraft:impossible"}}})
        self.assertEqual(expected, sites)
        self.assertEqual(len(tips), len(keys))
        self.assertEqual(len(english_tips), len(keys))
        self.assertEqual(len(counts), 14)
        self.assertEqual(counts["minecraft:overworld"], 84)
        self.assertEqual(sites["ad_astra:orbit"]["dimension"], "ad_astra:earth_orbit")
        subprocess.run(["node", "tools/ci/test_survey.cjs"], cwd=root, check=True)

    def test_quest_sync_text_keys(self):
        # 对照未缩写的生成结果，不允许改变进度编号、空行和任何其他字段。
        root = ci_inputs.ROOT
        source = json.loads((root / "design/sheets/quests_en.json").read_text(encoding="utf-8"))
        zh, en, missing = everlit_quests.lang_entries(self.book, source)
        self.assertFalse(missing)
        names = dict(everlit_quests.TEXTS)
        self.assertEqual(set(names), set(source))
        back = {everlit_quests.client_key(k): k for k in names}
        self.assertEqual(len(back), len(names))
        for locale, entries, raw in (("zh_cn", zh, names), ("en_us", en, source)):
            actual = root / "pack/kubejs/assets/everlit/lang" / (locale + ".json")
            data = json.loads(actual.read_text(encoding="utf-8"))
            plain = everlit_lang(locale)
            self.assertEqual(set(entries), set(back))
            for short, key in back.items():
                self.assertEqual(plain[short], everlit_quests.lang_value(raw[key]), key)
                self.assertEqual(data[short], entries[short], key)
                if short != key:
                    self.assertRegex(short, r"^everlit\.q\.[0-7][0-9a-f]{15}\.[dt]\d+$")
                    self.assertLess(len(short), len(key))
                    self.assertNotIn(key, data)
        files = everlit_quests.build(self.book)
        with patch.object(everlit_quests, "client_key", lambda key: key):
            original = everlit_quests.build(self.book)
        self.assertEqual(set(files), set(original))
        self.assertLess(sum(map(len, files.values())), sum(map(len, original.values())))
        for path, content in files.items():
            restored = re.sub(r"\{(everlit\.q\.[^{}]+)\}", lambda m: "{" + back[m[1]] + "}", content)
            self.assertEqual(restored, original[path], path)

    def test_quest_sync_key_boundaries(self):
        # 英文缺译仍须指回可编辑的源键。译键重名要报错，不能让后写入的文字覆盖前一条。
        prefix = "everlit.quest." + "a" * 21
        short = prefix[:-1] + ".text0"
        self.assertEqual(len(short), 40)
        self.assertEqual(everlit_quests.client_key(short), short)
        self.assertNotEqual(everlit_quests.client_key(prefix + ".text0"), prefix + ".text0")
        for suffix in (".title", ".reward0"):
            self.assertEqual(everlit_quests.client_key(prefix + suffix), prefix + suffix)
        everlit_quests.build(self.book)
        key = next(k for k in everlit_quests.TEXTS if everlit_quests.client_key(k) != k)
        reduced = {k: "test" for k in everlit_quests.TEXTS if k != key}
        _, en, missing = everlit_quests.lang_entries(self.book, reduced)
        self.assertEqual(missing, [key])
        self.assertEqual(en[everlit_quests.client_key(key)], everlit_quests.lang_value(everlit_quests.TEXTS[key]))
        with patch.object(everlit_quests, "client_key", return_value="everlit.q.collision"):
            with self.assertRaisesRegex(ValueError, "翻译键重复"):
                everlit_quests.lang_entries(self.book, reduced)

    def test_animal_records(self):
        pages = [c for c in self.pages.values() if c["group"] == "pasture"]
        self.assertEqual(len(pages), 4)
        keys = {q["key"] for c in pages for q in c["quests"]}
        self.assertEqual(keys, {k for k, q in self.quests.items() if "pasture" in q})
        adv = ci_inputs.ROOT / "pack/kubejs/data/everlit/advancements/pasture"
        self.assertEqual({k.removeprefix("pasture_") for k in keys}, {p.stem for p in adv.glob("*.json")})
        for k, quest in self.quests.items():
            if k not in keys:
                self.assertFalse(keys.intersection(quest.get("deps", [])), k)
        # 原版 1.20.1 的 bred_all_animals 判定。骡子只认后代，产卵的三种只认双亲。
        eggs = {"minecraft:frog", "minecraft:sniffer", "minecraft:turtle"}
        targets = {
            "breed": "axolotl bee camel cat chicken cow donkey fox frog goat hoglin horse llama mooshroom "
                     "mule ocelot panda pig rabbit sheep sniffer strider turtle wolf",
            "tame": "wolf cat parrot horse donkey llama",
            "care": "cow mooshroom sheep pig donkey iron_golem",
        }
        tools = dict(zip(targets["care"].split(), "bucket bowl shears saddle chest iron_ingot".split()))
        observed = {k: set() for k in (*targets, "bucket")}
        for page in pages:
            self.assertEqual(len(page["quests"]), 12)
            for n, q in enumerate(page["quests"]):
                k = q["key"].removeprefix("pasture_")
                self.assertTrue(q["optional"])
                self.assertFalse(q.get("rewards") or q.get("hide_until_deps_complete"))
                if n % 4:
                    # 行内靠前一项解锁；成品或原料要到更后面的章节才有时，再加一条章节门槛。
                    self.assertEqual(page["quests"][n - 1]["key"], q["deps"][0])
                    self.assertRegex(" ".join(q["deps"][1:]), r"^(ch[2-6]_start)?$")
                else:
                    self.assertEqual(len(q["deps"]), 1)
                    self.assertRegex(q["deps"][0], r"^ch[1-6]_start$")
                task, = q["tasks"]
                self.assertEqual(set(task), {"advancement", "name"})
                self.assertEqual(task["advancement"], "everlit:pasture/" + k)
                spec = q["pasture"]
                kind, entity = spec["kind"], spec["entity"]
                self.assertNotIn(entity, observed[kind])
                observed[kind].add(entity)
                predicate = [{"condition": "minecraft:entity_properties", "entity": "this", "predicate": {"type": entity}}]
                if kind == "breed":
                    trigger = "bred_animals"
                    terms = {"parent": predicate, "partner": predicate} if entity in eggs else {"child": predicate}
                elif kind == "tame":
                    trigger, terms = "tame_animal", {"entity": predicate}
                elif kind == "care":
                    trigger = "player_interacted_with_entity"
                    item = "minecraft:" + tools[entity.split(":")[1]]
                    terms = {"entity": predicate, "item": {"items": [item]}}
                    self.assertEqual(q["icon"], item)
                else:
                    trigger = "filled_bucket"
                    self.assertFalse(entity.startswith("minecraft:"))
                    self.assertEqual(q["icon"], entity + "_bucket")
                    terms = {"item": {"items": [q["icon"]]}}
                data = json.loads((adv / (k + ".json")).read_text())
                criterion = {"trigger": "minecraft:" + trigger, "conditions": terms}
                self.assertEqual(data, {"criteria": {"record": criterion}})
        for kind, animals in targets.items():
            self.assertEqual(observed[kind], {"minecraft:" + s for s in animals.split()})
        self.assertEqual(len(observed["bucket"]), 12)

    def test_travel_menu(self):
        pages = [p for p in self.pages.values() if p["group"] == "tasting"]
        self.assertEqual(len(pages), 7)
        keys = {q["key"] for p in pages for q in p["quests"]}
        self.assertEqual(keys, {k for k, q in self.quests.items() if "tasting" in q})
        root = ci_inputs.ROOT / "pack/kubejs"
        other = set()
        grade = (root / "server_scripts/everlit_meals.js").read_text()
        for k, quest in self.quests.items():
            if k not in keys:
                self.assertFalse(keys.intersection(quest.get("deps", [])), k)
                other.add(quest.get("bench", {}).get("output"))
                other.update(t.get("have") or t.get("submit") for t in quest["tasks"])
        adv = root / "data/everlit/advancements/tasting"
        self.assertEqual({k.removeprefix("tasting_") for k in keys}, {p.stem for p in adv.glob("*.json")})
        foods, recipes = set(), set()
        for page in pages:
            self.assertEqual(len(page["quests"]), 16)
            for n, q in enumerate(page["quests"]):
                k = q["key"].removeprefix("tasting_")
                self.assertTrue(q["optional"])
                self.assertFalse(q.get("rewards") or q.get("hide_until_deps_complete"))
                if n % 4:
                    # 行内靠前一项解锁；成品或原料要到更后面的章节才有时，再加一条章节门槛。
                    self.assertEqual(page["quests"][n - 1]["key"], q["deps"][0])
                    self.assertRegex(" ".join(q["deps"][1:]), r"^(ch[2-6]_start)?$")
                else:
                    self.assertEqual(len(q["deps"]), 1)
                    self.assertRegex(q["deps"][0], r"^ch[1-6]_start$")
                task, = q["tasks"]
                self.assertEqual(set(task), {"advancement", "name"})
                self.assertEqual(task["advancement"], "everlit:tasting/" + k)
                item = q["icon"]
                self.assertNotIn(item, foods | other)
                self.assertNotIn('"' + item + '"', grade)
                self.assertIn(item, q["text"][0])
                foods.add(item)
                spec = q["tasting"]
                self.assertNotIn(spec["recipe"], recipes)
                self.assertTrue(spec["ingredients"])
                self.assertNotIn(item, spec["ingredients"])
                recipes.add(spec["recipe"])
                data = json.loads((adv / (k + ".json")).read_text())
                criterion = {"trigger": "minecraft:consume_item", "conditions": {"item": {"items": [item]}}}
                self.assertEqual(data, {"criteria": {"taste": criterion}})
        self.assertEqual((len(foods), len(recipes)), (112, 112))
        # 锁定版本的冰淇淋在生存下直接返碗，整份熟恐龙肉骨是摆件。两者都不触发持物进食。
        self.assertTrue(foods.isdisjoint({"delightful:matcha_ice_cream", "alexscaves:cooked_dinosaur_chop"}))
        self.assertTrue({"delightful:matcha_latte", "alexscaves:seething_stew"}.issubset(foods))

    def test_tasting_recipe_slots(self):
        quest = {"icon": "a:meal", "tasting": {"recipe": "a:dish", "ingredients": ["a:milk", "a:potato", "a:potato"]}}
        slots = [["i:a:bottle", "i:a:milk"], ["i:a:potato"], ["i:a:potato"]]
        def matches(choices, result="a:meal", count=1):
            return verify_boot.tasting_recipe_ok(quest, {"a:dish": [["i:" + result], choices, "a:cooking", count]})
        self.assertTrue(matches(slots))
        self.assertFalse(verify_boot.tasting_recipe_ok(quest, {}))
        self.assertFalse(matches(slots[:2]))
        self.assertFalse(matches(slots[:2] + [[]]))
        self.assertFalse(matches(slots[:2] + [["i:a:egg"]]))
        self.assertFalse(matches(slots, "a:wrong"))
        self.assertFalse(matches(slots, count=0))

    def test_bench_inventory_overlap(self):
        product = "fixture:panel"
        other = {"tasks": [{"advancement": "fixture:collect"}, {"have": "#fixture:samples"}]}
        book = {"chapters": [
            {"group": "bench", "quests": [{"bench": {"output": product}}]},
            {"group": "guide", "quests": [other]},
        ]}
        tags = {"fixture:samples": ["fixture:bucket"], "fixture:plates": [product]}

        def check(slots):
            return verify_boot.check_bench_overlap(book, {"fixture:collect": slots}, tags)[0]

        self.assertTrue(check([[None, {"items": ["fixture:gear", "fixture:nut"]}]]))
        self.assertFalse(check([[{"items": ["fixture:gear"]}], [{"items": ["fixture:nut", product]}]]))
        self.assertFalse(check([[{"items": ["fixture:nut"]}, {"tag": "fixture:plates"}]]))
        self.assertFalse(check([[{"tag": "fixture:unknown"}]]))
        self.assertFalse(verify_boot.check_bench_overlap(book, {}, tags)[0])
        tags["fixture:samples"].append(product)
        self.assertFalse(check([[{"items": ["fixture:gear"]}]]))
        tags["fixture:samples"].remove(product)
        other["tasks"].append({"submit": product})
        self.assertFalse(check([[{"items": ["fixture:gear"]}]]))

    def test_orbit_bench_before_and_after_first_flight(self):
        # 首航备件在地面就能做。光伏电池、流体入墙管道都要月球的戴斯板。
        cards = self.pages["bench_orbit"]["quests"]
        first = ["rocket_nose_cone", "rocket_fin", "steel_engine", "photovoltaic_etrium_cell"]
        self.assertEqual([q["bench"]["output"] for q in cards[:4]], ["ad_astra:" + item for item in first])
        self.assertEqual([q["pos"] for q in cards[:4]], [[0, 0], [3, 0], [6, 0], [9, 0]])
        self.assertEqual(cards[0]["deps"], ["ch5_start"])
        for i in (1, 2):
            self.assertEqual(cards[i]["deps"], [cards[i-1]["key"]])
        self.assertEqual(cards[3]["deps"], [cards[2]["key"], "ch6_start"])
        self.assertEqual(cards[4]["deps"], ["ch5_start"])
        self.assertEqual(cards[8]["bench"]["output"], "ad_astra:fluid_pipe_duct")
        self.assertEqual(cards[8]["deps"], ["ch6_start"])
        self.assertEqual(cards[9]["deps"], [cards[8]["key"]])

    def test_bench_products(self):
        root = ci_inputs.ROOT
        pages = [c for c in self.pages.values() if c["group"] == "bench"]
        self.assertEqual(len(pages), 20)
        keys = {q["key"] for c in pages for q in c["quests"]}
        self.assertEqual(keys, {key for key, q in self.quests.items() if "bench" in q})
        other = set()
        for key, quest in self.quests.items():
            if key not in keys:
                self.assertFalse(keys.intersection(quest.get("deps", [])), key)
                other.add(quest.get("inspection", {}).get("block"))
                other.update(t.get("have") or t.get("submit") for t in quest["tasks"])
        adv = root / "pack/kubejs/data/everlit/advancements/bench"
        self.assertEqual({k.removeprefix("bench_") for k in keys}, {p.stem for p in adv.glob("*.json")})
        outputs, recipes = set(), set()
        for c in pages:
            rows = c["quests"]
            self.assertEqual(len(rows), 12)
            for n, quest in enumerate(rows):
                key = quest["key"].removeprefix("bench_")
                self.assertTrue(quest["optional"])
                self.assertFalse(quest.get("rewards") or quest.get("hide_until_deps_complete"))
                if n % 4:
                    self.assertEqual(rows[n-1]["key"], quest["deps"][0])
                    self.assertRegex(" ".join(quest["deps"][1:]), r"^(ch[2-6]_start)?$")
                else:
                    self.assertEqual(len(quest["deps"]), 1)
                    self.assertRegex(quest["deps"][0], r"^ch[1-6]_start$")
                self.assertEqual(quest["tasks"], [{"advancement": "everlit:bench/" + key, "name": quest["title"]}])
                item = quest["bench"]["output"]
                rules = quest["bench"]["recipes"]
                self.assertTrue(rules)
                self.assertEqual(item, quest["icon"])
                self.assertNotIn(item, other | outputs)
                outputs.add(item)
                data = json.loads((adv / (key + ".json")).read_text())
                criteria = data["criteria"]
                self.assertEqual(set(data), {"criteria", "requirements"})
                self.assertEqual(data["requirements"], [list(criteria)], "配方之间必须是任选")
                self.assertEqual(len(criteria), len(rules))
                for entry, rid in zip(criteria.values(), sorted(rules)):
                    self.assertNotIn(rid, recipes)
                    self.assertEqual(entry, {"trigger": "minecraft:recipe_crafted", "conditions": {"recipe_id": rid}})
                    self.assertGreater(rules[rid], 0)
                    self.assertIn(str(rules[rid]), quest["text"][0])
                    self.assertNotRegex(rid, r"reset|wipe_|from_conversion|from_safety_net|from_storage_|scry_to_blank")
                    recipes.add(rid)
        self.assertEqual((len(outputs), len(recipes)), (240, 261))

    def test_field_inspections(self):
        import subprocess
        root = ci_inputs.ROOT
        pages = [c for c in self.pages.values() if c["group"] == "inspection"]
        self.assertEqual(16, len(pages))
        keys = {q["key"] for c in pages for q in c["quests"]}
        self.assertEqual(keys, {k for k, q in self.quests.items() if "inspection" in q})
        for k, q in self.quests.items():
            if k not in keys:
                self.assertFalse(keys.intersection(q.get("deps", [])), k)
        scripts = root / "pack/kubejs/server_scripts"
        adv = root / "pack/kubejs/data/everlit/advancements/inspection"
        panels = json.loads((scripts / "everlit_generated_inspection.js").read_text().split(" = ", 1)[1])
        self.assertEqual(len(panels), 192)
        self.assertEqual({k.removeprefix("inspection_") for k in keys}, {p.stem for p in adv.glob("*.json")})
        for c in pages:
            rows = c["quests"]
            self.assertEqual(len(rows), 12)
            self.assertEqual(len({q["icon"] for q in rows}), len(rows))
            for i, q in enumerate(rows):
                key = q["key"].removeprefix("inspection_")
                self.assertTrue(q["optional"])
                self.assertFalse(q.get("rewards") or q.get("hide_until_deps_complete"))
                if i % 4:
                    self.assertEqual(rows[i-1]["key"], q["deps"][0])
                    self.assertRegex(" ".join(q["deps"][1:]), r"^(ch[2-6]_start)?$")
                else:
                    self.assertRegex(q["deps"][0], r"^ch[1-6]_start$")
                    self.assertEqual(len(q["deps"]), 1)
                self.assertEqual(q["tasks"], [{"advancement": "everlit:inspection/" + key, "name": q["title"]}])
                self.assertEqual({"criteria": {"record": {"trigger": "minecraft:impossible"}}},
                                 json.loads((adv / (key + ".json")).read_text()))
                rule = dict(q["inspection"])
                target = rule.pop("block")
                self.assertEqual({"key": key, **rule}, panels[target])
                self.assertLessEqual(set(rule), {"fixtures", "state", "sample"})
                self.assertTrue(rule.get("fixtures") or rule.get("state"))
                self.assertTrue(all(isinstance(v, str) for v in rule.get("state", {}).values()))
                for f in rule.get("fixtures", []):
                    self.assertEqual(set(f), {"block", "at"})
                    self.assertIn(f["at"], ["up", "down", "over", "under", "side", "near"])
        # 反转中继的 powered 是输入，双稳态中继另用 state 记录锁存后的输出。
        self.assertEqual(panels["redstonepen:inverted_relay"]["state"], {"powered": "false"})
        self.assertEqual(panels["redstonepen:bistable_relay"]["state"], {"state": "1"})
        subprocess.run(["node", "tools/ci/test_inspection.cjs"], cwd=root, check=True)

    def test_photo_album_conditions(self):
        root = ci_inputs.ROOT
        pages = [p for p in self.pages.values() if p["group"] == "album"]
        self.assertEqual(len(pages), 20)
        ids = {t["key"] for p in pages for t in p["quests"]}
        self.assertEqual({k for k, q in self.quests.items() if "album" in q}, ids)
        self.assertIn("exposure:camera", self.book["trace_only"])
        sites, subjects = set(), set()
        records = root / "pack/kubejs/data/everlit/advancements/album"
        self.assertEqual({p.stem for p in records.glob("*.json")}, {k[6:] for k in ids})
        for k, q in self.quests.items():
            if k not in ids:
                self.assertFalse(ids.intersection(q.get("deps", [])), k)
        for page in pages:
            rows = page["quests"]
            self.assertEqual(len(rows), 12)
            self.assertEqual(len({q["icon"] for q in rows}), len(rows))
            for i, q in enumerate(rows):
                k = q["key"]
                self.assertTrue(q["optional"])
                self.assertFalse(q.get("rewards") or q.get("hide_until_deps_complete"))
                self.assertEqual(len(q["deps"]), 1)
                if q["pos"][0] == 0:
                    self.assertRegex(q["deps"][0], r"^ch[1-6]_start$")
                else:
                    self.assertEqual(q["deps"], [rows[i-1]["key"]])
                    self.assertEqual(q["pos"][1], rows[i-1]["pos"][1])
                self.assertEqual(q["tasks"], [{"advancement": "everlit:album/" + k[6:], "name": q["title"]}])
                data = json.loads((records / (k[6:] + ".json")).read_text())
                spec = q["album"]
                self.assertEqual(data, {"criteria": {"shot": {
                    "trigger": "exposure:frame_exposed", "conditions": spec}}})
                if "camera" in spec:
                    site = spec["camera"]["location"]["structure"]
                    self.assertEqual(spec, {"camera": {"location": {"structure": site}}})
                    self.assertIn(site, q["text"][0])
                    self.assertNotIn(site, sites)
                    sites.add(site)
                    continue
                self.assertEqual(set(spec), {"frame"})
                frame = spec["frame"]
                self.assertLessEqual(set(frame), {"entities_in_frame", "day_time", "type"})
                if "type" in frame:
                    self.assertIn(frame["type"], ("color", "black_and_white"))
                    self.assertIn("彩色" if frame["type"] == "color" else "黑白", q["text"][0])
                if "day_time" in frame:
                    bounds = frame["day_time"]
                    self.assertIn(bounds, ({"min": 0, "max": 11999}, {"min": 13000, "max": 22999}))
                    self.assertIn(f"{bounds['min']}–{bounds['max']}", q["text"][0])
                self.assertIn(len(frame["entities_in_frame"]), (1, 2))
                for target in frame["entities_in_frame"]:
                    self.assertLessEqual(set(target), {"type", "distance"})
                    species = target["type"]
                    self.assertNotIn(species, subjects)
                    subjects.add(species)
                    if "distance" in target:
                        [(op, d)] = target["distance"].items()
                        self.assertIn(op, ("min", "max"))
                        self.assertTrue(1 <= d <= 12)
                        self.assertIn(("至少" if op == "min" else "不超过") + f" {d} 格", q["text"][0])
        self.assertEqual((len(ids), len(subjects), len(sites)), (240, 196, 48))
        for kind, wanted in (("structures", sites), ("entity_types", subjects)):
            registry = json.loads((root / "registry-snapshot" / (kind + ".json")).read_text())
            self.assertFalse(wanted.difference(registry["ids"]), kind)

    def test_practice_tracks_distinct_optional_advancements(self):
        pages = [c for c in self.pages.values() if c["group"] == "practice"]
        self.assertEqual(38, len(pages))
        for c in pages:
            icons = [q["icon"] for q in c["quests"]]
            self.assertEqual(len(set(icons)), len(icons), c["key"])
        practice = {q["key"] for c in pages for q in c["quests"]}
        self.assertEqual(615, len(practice))
        seen = {t["advancement"] for k, q in self.quests.items() if k not in practice
                for t in q["tasks"] if "advancement" in t}
        for k, q in self.quests.items():
            if k not in practice:
                self.assertFalse(practice.intersection(q.get("deps", [])), k)
                continue
            self.assertTrue(q.get("optional"), k)
            self.assertFalse(q.get("rewards") or q.get("hide_until_deps_complete"), k)
            self.assertEqual(1, len(q["deps"]), k)
            self.assertEqual(1, len(q["tasks"]), k)
            task = q["tasks"][0]
            self.assertEqual({"advancement", "name"}, set(task), k)
            goal = task["advancement"]
            self.assertNotIn(goal, seen, k)
            self.assertFalse(goal.partition(":")[2].startswith("recipes/"), k)
            seen.add(goal)
            # 部分模组的进度图标靠 NBT 指定生物或模型，不能只取占位物品。
            self.assertNotIn(q["icon"], {"alexsmobs:tab_icon", "citadel:fancy_item",
                                         "occultism:advancement_icon", "occultism:jei_dummy/none"}, k)

    def test_cross_supply_methods_are_checked_individually(self):
        recipes = [(rid, "test", ["i:" + item], [["i:seed"]])
                   for item, ids in reach.EARLY_SUPPLY.items() for rid in ids]
        self.assertEqual(30, len(recipes))
        available = {"i:seed", "i:botania:rune_fire"}.__contains__
        self.assertEqual(reach.early_supply(recipes, available)["failed"], {})
        rid = "everlit:assembler/supply_fire_lv"
        without = [row for row in recipes if row[0] != rid]
        self.assertEqual(set(reach.early_supply(without, available)["failed"]), {rid})
        for out, ins in [("i:other", [["i:seed"]]), ("i:botania:rune_fire", []),
                         ("i:botania:rune_fire", [["i:botania:rune_fire"]]),
                         ("i:botania:rune_fire", [["i:seed"], ["i:too_late"]])]:
            bad = without + [(rid, "gtceu:assembler", [out], ins)]
            self.assertEqual(set(reach.early_supply(bad, available)["failed"]), {rid})

    def test_cross_supply_requires_only_the_selected_world_recipes(self):
        # 固定二阶八对编号，包含两条替代方和保留机器前缀的组装机。
        changed = ("press_artisan_t2", "assembler/kindling_blank_nexus_t2", "rune_socket_t2",
                   "kindling_blank_expedition_t2", "kindling_blank_harvest_t2",
                   "kindling_blank_harvest_t2_straw", "kindling_blank_builder_t2",
                   "kindling_blank_builder_t2_bread")
        pairs = {}
        for path in changed:
            prefix, sep, name = path.rpartition("/")
            pairs["everlit:" + path] = f"everlit:{prefix}{sep}expert_{name}"
        normal = {rid: ("i:" + item, [["i:seed"]]) for item, ids in reach.EARLY_SUPPLY.items() for rid in ids}
        switched = {pairs.get(rid, rid): case for rid, case in normal.items()}
        self.assertEqual(len(set(switched) & set(normal)), 22)
        for expert, expected, other in [(False, normal, switched), (True, switched, normal)]:
            def check(cases):
                recipes = [(key, "test", [out], ins) for key, (out, ins) in cases.items()]
                return reach.early_supply(recipes, {"i:seed"}.__contains__, expert=expert)

            self.assertEqual(check(expected), {"checked": 30, "failed": {}})
            unique = set(expected) - set(other)
            self.assertEqual(len(unique), 8)
            self.assertEqual(set(check(other)["failed"]), unique)
            self.assertEqual(set(check(expected | other)["failed"]), unique)
            for rid, (product, _) in expected.items():
                with self.subTest(expert=expert, rid=rid):
                    absent = expected.copy()
                    del absent[rid]
                    self.assertEqual(set(check(absent)["failed"]), {rid})
                    for bad in [("i:wrong", [["i:seed"]]), (product, []), (product, [[product]]),
                                (product, [["i:seed"], ["i:unavailable"]])]:
                        self.assertEqual(set(check(absent | {rid: bad})["failed"]), {rid})

    def test_early_supply_batches_and_preserved_shortcuts(self):
        recipes = everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])
        rows = {row["id"]: row for row in recipes}
        runs = {r["id"]: r for r in ci_inputs.machine_runs(recipes) if r["id"].startswith("supply_")}
        self.assertEqual({k: r["outputs"] for k, r in runs.items()}, {
            "supply_electron_lv": [["create:electron_tube", 1]],
            "supply_electron_altar": [["create:electron_tube", 1]],
            "supply_fire_lv": [["botania:rune_fire", 2]],
            "supply_vacuum_altar": [["gtceu:vacuum_tube", 1]],
            "supply_baguette_altar": [["bakery:baguette", 3]],
        })
        for key, run in runs.items():
            if key.endswith("_lv"):
                self.assertEqual((run["block"], run["eut"]), ("gtceu:lv_assembler", 30))
            else:
                self.assertEqual(run["kind"], "botania:runic_altar")
                self.assertGreater(run["mana"], 0)
        self.assertEqual(rows["builder_panel_t2"]["json"]["type"], "create:compacting")
        for guild, shortcut, result, part in [
            ("arcane", "_rune", "output", "gtceu:vacuum_tube"),
            ("harvest", "_straw", "result", "everlit:builder_panel_t2"),
        ]:
            key = f"kindling_blank_{guild}_t2"
            self.assertIn(part, rows[key]["refs"])
            self.assertNotIn(part, rows[key + shortcut]["refs"])
            self.assertEqual([rows[k]["json"][result]["count"] for k in (key, key + shortcut)], [4, 2])

    def test_tier_two_artisan_nexus_and_builder(self):
        recipes = everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])
        rows = {r["id"]: r for r in recipes}
        runs = {r["id"]: r for r in ci_inputs.machine_runs(recipes)}
        self.assertEqual(runs["press_artisan_t2"]["inputs"],
                         [["create:precision_mechanism", 1], ["#forge:plates/brass", 1]])
        self.assertEqual(runs["press_nexus_t2"]["inputs"],
                         [["gtceu:basic_electronic_circuit", 1], ["minecraft:iron_ingot", 1]])
        grid = runs["kindling_blank_artisan_t2"]
        edge = ["#forge:plates/brass", "", "#forge:plates/brass"]
        mid = ["create:electron_tube", "everlit:press_artisan_t2", "create:electron_tube"]
        self.assertEqual((grid["kind"], grid["grid"]), ("create:mechanical_crafting", edge + mid + edge))
        self.assertEqual(grid["outputs"], [["everlit:kindling_blank_artisan_t2", 4]])
        heated = runs["kindling_artisan_t2"]
        self.assertEqual((heated["kind"], heated["heat"]), ("create:mixing", "heated"))
        self.assertCountEqual(heated["inputs"], [["everlit:kindling_blank_artisan_t2", 1]] * 4
                              + [["minecraft:blaze_powder", 1]] * 2)
        self.assertEqual(heated["outputs"], [["everlit:kindling_artisan_t2", 4]])
        assembled = runs["kindling_blank_nexus_t2"]
        self.assertEqual((assembled["block"], assembled["ticks"], assembled["eut"]),
                         ("gtceu:lv_assembler", 300, 30))
        self.assertEqual(assembled["inputs"], [["everlit:press_nexus_t2", 1], ["create:electron_tube", 2],
                                               ["gtceu:steel_plate", 2]])
        self.assertEqual(assembled["outputs"], [["everlit:kindling_blank_nexus_t2", 4]])
        smelt = runs["kindling_nexus_t2"]
        self.assertEqual((smelt["block"], smelt["ticks"], smelt["eut"]),
                         ("gtceu:lp_steam_alloy_smelter", 200, 8))
        self.assertEqual(smelt["inputs"], [["everlit:kindling_blank_nexus_t2", 4], ["gtceu:coke_gem", 1]])
        self.assertEqual(smelt["outputs"], [["everlit:kindling_nexus_t2", 4]])
        self.assertCountEqual(runs["builder_panel_t2"]["inputs"], [["minecraft:nether_bricks", 1]] * 3
                              + [["#minecraft:terracotta", 1]] * 3 + [["minecraft:smooth_quartz", 1]] * 2
                              + [["lightmanscurrency:coin_iron", 1]] * 2)
        table = rows["kindling_blank_builder_t2"]
        self.assertEqual((table["keep"], table["count"]), (["everlit:permit_t2"], 4))
        self.assertCountEqual(table["ingredients"], ["4x everlit:builder_panel_t2", "bakery:baguette",
                                                      "everlit:permit_t2"])
        # 面包只省掉烘焙。四个构件一个不少，每批只出两个胚，所以每个火种的构件是法棍做法的两倍。
        bread = rows["kindling_blank_builder_t2_bread"]
        self.assertEqual((bread["output"], bread["keep"], bread["count"]), (table["output"], table["keep"], 2))
        self.assertCountEqual(bread["ingredients"], ["4x everlit:builder_panel_t2", "minecraft:bread",
                                                     "everlit:permit_t2"])
        need = {rid: -(-32 // rows[rid]["count"]) * 4 for rid in (table["id"], bread["id"])}
        self.assertEqual(list(need.values()), [32, 64])
        for rid in need:
            self.assertIn(f"everlit:{rid}", reach.EARLY_SUPPLY["everlit:kindling_blank_builder_t2"])
        with tempfile.TemporaryDirectory() as directory, contextlib.redirect_stdout(io.StringIO()):
            ci_inputs.write_recipe_tests(Path(directory))
            crafts = json.loads((Path(directory) / "crafts_expected.json").read_text(encoding="utf-8"))["crafts"]
        tests = {c["name"][len(bread["id"]):]: c["count"] for c in crafts if c["name"].startswith(bread["id"])}
        self.assertEqual(tests, {"": 2, "（第二批）": 2, "（少一样原料）": 0, "（不放 everlit:permit_t2）": 0})
        kiln = runs["kindling_builder_t2"]
        self.assertEqual((kiln["kind"], kiln["ticks"]), ("minecraft:smelting", 200))
        self.assertEqual(kiln["inputs"], [["everlit:kindling_blank_builder_t2", 1]])
        self.assertEqual(kiln["outputs"], [["everlit:kindling_builder_t2", 1]])

    def test_quartz_smelting_uses_loaded_item_tag_and_real_furnace(self):
        quartz = 'minecraft:quartz_block'
        smooth = 'minecraft:smooth_quartz'
        tag = 'forge:storage_blocks/quartz'
        fact, = [f for f in self.book['facts'] if f['output'] == smooth and f['type'] == 'minecraft:smelting']
        self.assertEqual(fact['input_any'], [quartz])
        raw = {'type': 'minecraft:smelting', 'ingredient': {'tag': tag}, 'result': smooth}
        trace = {smooth: [{'type': raw['type'], 'id': smooth, 'json': raw}]}
        self.assertFalse(verify_boot.check_fact(fact, trace)[0])
        tags = {tag: ['botania:mana_quartz', quartz]}
        self.assertEqual(verify_boot.check_fact(fact, trace, tags), (True, smooth))
        for invalid in ({}, {tag: []}, {tag: ['botania:mana_quartz']}, {tag: quartz}, {'other': [quartz]}):
            self.assertFalse(verify_boot.check_fact(fact, trace, invalid)[0])
        self.assertFalse(verify_boot.smelting_matches(raw, smooth, [tag], {}))
        self.assertTrue(verify_boot.smelting_matches(raw, smooth, [tag], tags))
        raw['group'] = quartz
        for ingredient in ({'item': smooth}, {'tag': 'other'}, {'tag': tag, 'type': 'custom'}, None):
            raw['ingredient'] = ingredient
            self.assertFalse(verify_boot.check_fact(fact, trace, tags)[0])
        raw['ingredient'] = {'item': quartz}
        self.assertTrue(verify_boot.check_fact(fact, trace)[0])
        raw['result'] = quartz
        self.assertFalse(verify_boot.check_fact(fact, trace, tags)[0])
        runs = ci_inputs.machine_runs(everlit_gen.tiered_recipes(ci_inputs.ROOT / 'design/sheets'))
        furnace, = [r for r in runs if r['id'] == smooth]
        self.assertEqual((furnace['kind'], furnace['inputs'], furnace['outputs'], furnace['ticks']),
                         ('minecraft:smelting', [[quartz, 1]], [[smooth, 1]], 200))

    def test_tier_two_magic_hunt_and_kitchen(self):
        recipes = everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])
        rows = {r["id"]: r for r in recipes}
        runs = {r["id"]: r for r in ci_inputs.machine_runs(recipes)}
        socket = rows["rune_socket_t2"]
        self.assertCountEqual(everlit_gen.expand(socket["ingredients"]),
                              ["botania:livingrock", "botania:manasteel_ingot"] * 2)
        self.assertEqual(socket["test_remains"], ["botania:manasteel_nugget"] * 2)
        self.assertEqual(socket["leave"], [["botania:manasteel_ingot", "botania:manasteel_nugget"]])
        for suffix, n, extra in (("", 4, "gtceu:vacuum_tube"), ("_rune", 2, "botania:mana_pearl")):
            altar = runs["kindling_blank_arcane_t2" + suffix]
            self.assertEqual(altar["mana"], 8000)
            self.assertEqual(altar["outputs"], [["everlit:kindling_blank_arcane_t2", n],
                                                ["botania:rune_fire", 2 if suffix else 1]])
            self.assertCountEqual(altar["inputs"], [["botania:rune_fire", 1]] * (2 if suffix else 1)
                                  + [[extra, 1], ["ars_nouveau:fire_essence", 1], ["everlit:rune_socket_t2", 1]])
        pool = runs["kindling_arcane_t2"]
        self.assertEqual(pool["inputs"], [["everlit:kindling_blank_arcane_t2", 1]])
        self.assertEqual((pool["kind"], pool["mana"], pool["outputs"]),
                         ("botania:mana_infusion", 1000, [["everlit:kindling_arcane_t2", 1]]))
        hunt = rows["kindling_blank_expedition_t2"]
        self.assertEqual((hunt["count"], hunt["keep"]), (4, ["everlit:hunt_license_ch2"]))
        self.assertEqual(runs["smoked_hunt_t2"]["ticks"], 100)
        self.assertEqual(runs["smoked_hunt_t2"]["inputs"], [["everlit:kindling_blank_expedition_t2", 1]])
        for suffix, n in (("", 4), ("_straw", 2)):
            pot = runs["kindling_blank_harvest_t2" + suffix]
            self.assertEqual(pot["outputs"], [["everlit:kindling_blank_harvest_t2", n]])
            self.assertEqual(len(pot["inputs"]), 6)
        for guild, source, waste in (("expedition", "smoked_hunt_t2", "minecraft:bone_meal"),
                                     ("harvest", "kindling_blank_harvest_t2", "farmersdelight:straw")):
            final = runs[f"kindling_{guild}_t2"]
            self.assertEqual(final["kind"], "farmersdelight:cutting")
            self.assertEqual(final["inputs"], [["everlit:" + source, 1]])
            self.assertEqual(final["outputs"], [[f"everlit:kindling_{guild}_t2", 1], [waste, 1]])

    def test_phase1_book_and_finish(self):
        # 同时核对两页清单和实际生成的任务，包含新加在页尾的可选任务。
        scope = [key for key in self.quests if reach.quest_chapter(key) == 1]
        self.assertEqual(411, len(scope))
        # 仅源码仓库带设计文档。导出环境始终执行下方任务条件检查。
        docs = ci_inputs.ROOT / "docs"
        if (docs / "ch1.md").exists() or (docs / "PHASE1.md").exists():
            spec = (docs / "ch1.md").read_text(encoding="utf-8")
            listed = [line.split("|")[1].strip() for line in spec.splitlines()
                      if line.startswith(("| ch0_", "| ch1_"))]
            self.assertCountEqual(listed, [q["key"] for page in ("ch0", "ch1") for q in self.pages[page]["quests"]])
            self.assertIn(f"合计 {len(scope)} 个", spec)
            self.assertIn(f"共 {len(scope)} 个任务", (docs / "PHASE1.md").read_text(encoding="utf-8"))

        def gate(key, deps):
            quest = self.quests[key]
            self.assertCountEqual(quest["deps"], deps)
            self.assertEqual("linear", everlit_quests._quest(quest)["progression_mode"])
            self.assertEqual(len(deps), quest.get("min_deps", len(deps)))

        gate("ch0_done", ["ch0_brazier", "ch0_home", "ch0_guilds"])
        gate("ch1_done", ["ch1_light", "ch1_nether_prep", "ch1_tech_core"])
        for key in self.quests["ch1_light"]["deps"]:
            gate(key, ["ch1_ignite"])
        self.assertEqual(["ch0_done"], self.quests["ch1_start"]["deps"])
        self.assertEqual(["ch1_done"], self.quests["ch2_start"]["deps"])
        for entry in ("ch2_route_a1", "ch2_route_b1", "ch2_route_c1", "ch2_route_d1"):
            gate(entry, ["ch1_done"])
        self.assertEqual([{"check": True}], self.quests["ch1_done"]["tasks"])
        self.assertCountEqual(self.quests["ch1_nether_prep"]["tasks"], [
            {"have": "minecraft:obsidian", "count": 10}, {"have": "minecraft:flint_and_steel", "count": 1}])
        self.assertEqual([{"have": "everlit:tech_core_ch1", "count": 1}], self.quests["ch1_tech_core"]["tasks"])
        for key in ("ch1_ignite", "ch1_light"):
            self.assertEqual(["everlit:beacon/lit_l1"], [t["advancement"] for t in self.quests[key]["tasks"]])
        rewards = everlit_quests._quest(self.quests["ch1_light"])["rewards"]
        self.assertEqual([("everlit_lit_ch1", "enabled")], [(r["stage"], r["auto"]) for r in rewards if "stage" in r])
        self.assertEqual([("everlit:beacon_shard_ch1", 1, None)],
                         [(r["item"], r.get("count", 1), r.get("auto")) for r in rewards if "item" in r])
        for key in scope:
            if key.startswith(("ch1_post", "ch1_hall", "watch_")):
                self.assertTrue(self.quests[key].get("optional"), key)

    def test_home_claim_guide(self):
        q = self.quests["ch0_claim"]
        self.assertTrue(q["optional"])
        self.assertEqual(q["deps"], ["ch0_home"])
        self.assertEqual(q["tasks"], [{"check": True}])
        self.assertFalse(q.get("rewards"))
        self.assertFalse(any("ch0_claim" in a.get("deps", []) for a in self.quests.values()))
        for term in ["左键", "右键", "200", "25", "Shift", "假玩家", "Xaero"]:
            self.assertIn(term, "".join(q["text"]))
        mods = ci_inputs.ROOT / "pack/mods"
        self.assertTrue((mods / "xaeros-minimap.pw.toml").exists())
        meta = tomllib.loads((mods / "ftb-chunks-forge.pw.toml").read_text())
        self.assertEqual(meta["side"], "both")
        self.assertEqual(meta["update"]["curseforge"]["file-id"], 10218557)

    def assert_guild_pages(self, guild, old, sizes):
        source = self.pages[guild]["quests"]
        pages = [p for p in everlit_quests.chapter_pages(self.book)
                 if p["key"] == guild or p["key"].startswith(guild + "_t")]
        self.assertEqual([len(p["quests"]) for p in pages], sizes)
        self.assertEqual(len(source), sum(sizes))
        files = everlit_quests.build(self.book)
        found = []
        for tier, page in enumerate(pages, 1):
            suffix = "" if tier == 1 else f"_t{tier}"
            self.assertEqual(page["file"], "guild_" + guild + suffix)
            text = files[f"{everlit_quests.QUEST_DIR}/chapters/{page['file']}.snbt"]
            self.assertIn(everlit_quests.object_id("chapter", guild + suffix), text)
            for q in page["quests"]:
                self.assertEqual(reach.quest_chapter(q["key"]), tier)
                found.append(q["key"])
                task = everlit_quests._quest(q)
                for obj in [task] + task["tasks"] + task.get("rewards", []):
                    self.assertIn(obj["id"], text)
        self.assertCountEqual(found, [q["key"] for q in source])
        for q in source[old:]:
            if q["key"] in GUILD_READING:
                self.assertFalse(q.get("rewards"))
                continue
            self.assertTrue(q["optional"])
            self.assertTrue(all("have" in t for t in q["tasks"]))
            self.assertEqual(q["rewards"], [{"item": COIN + guild, "count": 1}])
        outputs = {f["output"] for f in self.book["facts"]
                   if any(k.startswith(guild) for k in f["quests"])}
        self.assertTrue({f"everlit:kindling_{guild}_t{n}" for n in range(1, 8)} <= outputs)
        return outputs

    def test_expert_index_only_hides_exclusive_outputs(self):
        script = ci_inputs.ROOT / "pack/kubejs"
        shared = "data/c/tags/items/hidden_from_recipe_viewers.json"
        own = "data/everlit/tags/items/inactive_expert_parts.json"
        self.assertEqual(json.loads((script / shared).read_text()),
                         {"replace": False, "values": ["#everlit:inactive_expert_parts"]})
        override = script / "everlit-expert"
        self.assertFalse((override / shared).exists())
        self.assertFalse((override / own).exists())
        rows = everlit_gen.tiered_recipes(ci_inputs.ROOT / "design/sheets")
        def outputs(world):
            return {r["output"] for r in everlit_gen.world_recipes(rows, world) if "output" in r}
        parts = outputs("expert") - outputs("ordinary")
        self.assertEqual(len(parts), 5)
        rule = json.loads((script / own).read_text())
        self.assertFalse(rule["replace"])
        self.assertCountEqual(rule["values"], parts)
        self.assertEqual(rule["remove"], [{"id": "#everlit:active_expert_parts", "required": False}])
        active_path = "data/everlit/tags/items/active_expert_parts.json"
        self.assertFalse((script / active_path).exists())
        self.assertEqual(json.loads((override / active_path).read_text()), {"replace": False, "values": rule["values"]})
        key = "c:hidden_from_recipe_viewers"
        base, active = {key: ["other:hidden", *parts]}, {key: ["other:hidden"]}
        check = verify_boot.expert_index_tags
        self.assertTrue(check(base, active, active)[0])
        for wrong in ({}, base, {key: []}, {key: ["extra:removed"]}):
            self.assertFalse(check(base, wrong, active)[0])
            self.assertFalse(check(base, active, wrong)[0])
        for bad in parts:
            self.assertFalse(check({key: list(set(base[key]) - {bad})}, active, active)[0])
            stale = {key: [*active[key], bad]}
            self.assertFalse(check(base, stale, stale)[0])
        for tag in (base, active):
            tag[key].append("everlit:kindling_artisan_t1")
        self.assertFalse(check(base, active, active)[0])

    def test_expert_artisan_worlds(self):
        rows = everlit_gen.tiered_recipes(ci_inputs.ROOT / "design/sheets")
        ordinary = {r["id"]: r for r in everlit_gen.world_recipes(rows, "ordinary")}
        expert = {r["id"]: r for r in everlit_gen.world_recipes(rows, "expert")}
        short = {"kindling_blank_artisan_t1", "kindling_artisan_t1"}
        long = {f"expert_{part}_t1" for part in ("ring", "cut", "gear", "blank", "paste", "cured", "kindling")}
        short |= {"kindling_nexus_t1", "kindling_blank_arcane_t1", "kindling_blank_expedition_t1",
                  "kindling_blank_harvest_t1", "kindling_blank_builder_t1"}
        long |= {"expert_" + k for k in short if "artisan" not in k}
        short.update(ci_inputs.HIGHER_COSTS)
        long.update("expert_" + key for key in ci_inputs.HIGHER_COSTS)
        self.assertEqual(ordinary.keys() - expert.keys(), short)
        self.assertEqual(expert.keys() - ordinary.keys(), long)
        self.assertEqual({k: ordinary[k] for k in ordinary.keys() & expert.keys()},
                         {k: expert[k] for k in ordinary.keys() & expert.keys()})
        ring = expert["expert_ring_t1"]
        for bad in [dict(ring, world="expertt"), dict(ring, type="gtceu"), dict(ring, world="ordinary"),
                    dict(ring, id="kindling_builder_t1"), dict(ring, replaces=["minecraft:iron_ingot"])]:
            with self.assertRaises(ValueError):
                everlit_gen.build_recipes([bad])
        with self.assertRaises(ValueError):
            everlit_gen.world_recipes(rows, "both")
        with tempfile.TemporaryDirectory() as td:
            folder = Path(td)
            ci_inputs.write_recipe_tests(folder)
            normal = json.loads((folder / "machines_expected.json").read_text())["runs"]
            only = json.loads((folder / "expert_expected.json").read_text())
            actual = {r["id"]: r for r in only["runs"]}
            expected = json.loads((folder / "recipes_expected.json").read_text())
            self.assertEqual(set(only["present"]), {everlit_gen.recipe_id(expert[i]) for i in long})
            self.assertEqual(set(only["absent"]), {everlit_gen.recipe_id(ordinary[i]) for i in short} |
                             {"everlit:expert_marker"})
            self.assertIn("everlit:alloy_smelter/expert_kindling_nexus_t1", only["present"])
            self.assertTrue(set(only["present"]) <= set(expected["absent"]))
            self.assertTrue("everlit:expert_marker" in expected["absent"])
            self.assertEqual(only["higher"], ci_inputs.higher_cases())
            self.assertEqual((len(only["runs"]), len(only["crafts"])), ci_inputs.expert_sizes())
            self.assertEqual(set(actual), {k for k in long if expert[k]["type"] != "shapeless"})
            self.assertEqual(sum(c["negative"] for c in only["crafts"]),
                             7 + sum(c["crafts"] - 4 for c in only["higher"] if c["crafts"]))
            for sample in json.loads((ci_inputs.ROOT / "tools/ci/material_runs.json").read_text()):
                self.assertIn(sample, normal)
            self.assertTrue({k for k in short if ordinary[k]["type"] != "shapeless"} <= {r["id"] for r in normal})
            self.assertFalse(long & {r["id"] for r in normal})
        def step(table, name, machine, ingredients, products):
            self.assertEqual(table[name]["kind"], machine)
            self.assertCountEqual(table[name]["inputs"], [[part, 1] for part in ingredients])
            self.assertEqual(table[name]["outputs"], products)
            self.assertFalse(table[name].get("heat"))
        plate, flint = "gtceu:iron_plate", "minecraft:flint"
        blank, fire = "everlit:kindling_blank_artisan_t1", "everlit:kindling_artisan_t1"
        ring, cut, gear, paste, cured = ("everlit:expert_" + k + "_t1" for k in ("ring", "cut", "gear", "paste", "cured"))
        finish = [[fire, 4], ["gtceu:ash_dust", 1]]
        base = {r["id"]: r for r in normal}
        step(base, blank[8:], "create:compacting", [plate, plate, flint, flint, "create:andesite_alloy"], [[blank, 4]])
        step(base, fire[8:], "create:mixing", [blank] * 4 + ["minecraft:charcoal"] * 2, finish)
        step(actual, ring[8:], "create:compacting", [plate, plate, "create:cogwheel"], [[ring, 1]])
        step(actual, cut[8:], "create:cutting", [ring], [[cut, 1]])
        step(actual, gear[8:], "create:splashing", [cut], [[gear, 1], ["minecraft:iron_nugget", 1]])
        step(actual, "expert_blank_t1", "create:compacting", [gear, flint, flint], [[blank, 4]])
        step(actual, paste[8:], "create:mixing", ["gtceu:charcoal_dust"] * 2 + ["minecraft:clay_ball"], [[paste, 1]])
        step(actual, cured[8:], "minecraft:smelting", [blank], [[cured, 1]])
        self.assertEqual(actual[cured[8:]]["ticks"], 200)
        step(actual, "expert_kindling_t1", "create:mixing", [cured] * 4 + [paste], finish)
        self.assertEqual(self.quests["ch1_tribute_artisan"]["tasks"], [{"submit": fire, "count": 16}])

    def test_expert_batch_costs(self):
        # 额外的耗材必须来自原配方，设备、回收、证件、产量和前置不变。
        rows = everlit_gen.tiered_recipes(ci_inputs.ROOT / "design/sheets")
        snapshot = copy.deepcopy(rows)
        ordinary, expert = [{r["id"]: r for r in everlit_gen.world_recipes(rows, mode)}
                            for mode in ("ordinary", "expert")]
        self.assertEqual(rows, snapshot)
        costs = {"nexus": ("gtceu:coke_gem", 1, 2), "arcane": ("botania:livingrock", 2, 4),
                 "expedition": ("minecraft:bone", 2, 3), "harvest": ("farmersdelight:canvas", 1, 2),
                 "builder": ("everlit:builder_panel_t1", 4, 6)}
        totals = {}
        for guild, (item, old, new) in costs.items():
            key = "kindling_nexus_t1" if guild == "nexus" else f"kindling_blank_{guild}_t1"
            a, b = ordinary[key], expert["expert_" + key]
            expected = dict(a, world="expert", id=b["id"])
            if guild == "harvest":
                pot = a["json"]
                self.assertEqual(pot["ingredients"].count({"item": item}), old)
                expected["json"] = dict(pot, ingredients=pot["ingredients"] + [{"item": item}])
                self.assertEqual(len(b["json"]["ingredients"]), 6)
                self.assertEqual(b["json"]["result"]["count"], 4)
            else:
                field = "inputs" if guild == "nexus" else "ingredients"
                token = item if old == 1 else f"{old}x {item}"
                self.assertEqual(everlit_gen.expand(a[field]).count(item), old)
                expected[field] = [f"{new}x {item}" if x == token else x for x in a[field]]
                self.assertEqual(everlit_gen.expand(b[field]).count(item), new)
                if guild == "nexus":
                    self.assertEqual((b["machine"], b["eut"], b["duration"], b["outputs"]),
                                     ("alloy_smelter", 8, 200, ["4x everlit:kindling_nexus_t1"]))
                else:
                    self.assertEqual(b["count"], 4)
                    self.assertEqual(len(ci_inputs._grid(b)), 9)
            self.assertEqual(b, expected)
            totals[guild] = new * 4
        self.assertEqual(totals, {"nexus": 8, "arcane": 16, "expedition": 12, "harvest": 8, "builder": 24})
        groups = list(combinations(["artisan", *costs], 3))
        self.assertEqual(len(groups), 20)
        self.assertIn(("arcane", "expedition", "harvest"), groups)
        for group in groups:
            for guild in group:
                self.assertEqual(self.quests["ch1_tribute_" + guild]["tasks"],
                                 [{"submit": f"everlit:kindling_{guild}_t1", "count": 16}])

    def test_expert_higher_costs(self):
        rows = everlit_gen.tiered_recipes(ci_inputs.ROOT / "design/sheets")
        original = copy.deepcopy(rows)
        base = {r["id"]: r for r in everlit_gen.world_recipes(rows, "ordinary")}
        active = {r["id"]: r for r in everlit_gen.world_recipes(rows, "expert")}
        self.assertEqual(rows, original)
        self.assertEqual({r["id"] for r in rows if "expert_cost" in r and not r["id"].endswith("_t1")},
                         set(ci_inputs.HIGHER_COSTS))
        self.assertEqual(ci_inputs.expert_sizes(), (37, 83))
        self.assertEqual(len(ci_inputs.HIGHER_COSTS), 38)
        for rid, (station, item, normal, target) in ci_inputs.HIGHER_COSTS.items():
            with self.subTest(rid=rid):
                src = next(r for r in rows if r["id"] == rid)
                self.assertEqual(base[rid], dict({k: v for k, v in src.items() if k != "expert_cost"}, world="ordinary"))
                expected = copy.deepcopy(base[rid])
                expected.update(world="expert", id="expert_" + rid)
                self.assertEqual(expected.get("machine", expected.get("json", expected)["type"]), station)
                self.assertGreater(target, normal)
                if item == "cookingtime":
                    pot = expected["json"]
                    self.assertEqual((len(pot["ingredients"]), pot["cookingtime"]), (6, normal))
                    pot["cookingtime"] = target
                    wrong = [{"cookingtime": n} for n in (normal, normal - 1, 601, True, 500.0)]
                else:
                    self.assertNotIn(item, expected.get("keep", []))
                    if expected["type"] == "custom":
                        token = {"tag": item[1:]} if item.startswith("#") else {"item": item}
                        if station == "pneumaticcraft:pressure_chamber":
                            inputs = expected["json"]["inputs"]
                            stack = dict(token, type="pneumaticcraft:stacked_item", count=normal)
                            self.assertEqual(inputs.count(stack), 1)
                            inputs[inputs.index(stack)]["count"] = target
                        else:
                            field = "input" if station == "industrialforegoing:dissolution_chamber" else "ingredients"
                            inputs = expected["json"][field]
                            self.assertEqual(inputs.count(token), normal)
                            inputs.extend([token] * (target - normal))
                            if field == "input":
                                self.assertLessEqual(len(inputs), 8)
                    else:
                        field = "inputs" if expected["type"] == "gtceu" else "ingredients"
                        inputs = expected[field]
                        self.assertEqual(everlit_gen.expand(inputs).count(item), normal)
                        inputs[inputs.index(item if normal == 1 else f"{normal}x {item}")] = f"{target}x {item}"
                        if field == "ingredients":
                            self.assertLessEqual(len(everlit_gen.expand(inputs)), 9)
                    wrong = [{"item": item, "count": normal}, {"item": "minecraft:barrier", "count": target}]
                self.assertEqual(active["expert_" + rid], expected)
                for cost in [*wrong, {"item": item, "count": target, "cookingtime": 500}, {}]:
                    with self.assertRaises(ValueError):
                        everlit_gen.build_recipes([dict(src, expert_cost=cost)])
        for key, item, count in [
                ("kindling_artisan_t3", "pneumaticcraft:turbine_rotor", 2),
                ("kindling_artisan_t4", "industrialforegoing:plastic", 6),
                ("kiln_batch_t4", "everlit:permit_t4", 2),
                ("kiln_batch_t4", "everlit:builder_panel_t4", 7),
                ("kindling_builder_t6", "everlit:builder_panel_t6", 7),
                ("kindling_expedition_t5", "everlit:hunt_license_ch5", 2),
                ("press_artisan_t7", "minecraft:gold_ingot", 2),
                ("press_arcane_t7", "minecraft:quartz_block", 2),
                ("press_expedition_t7", "minecraft:bone_block", 2),
                ("press_builder_t7", "minecraft:stone_bricks", 2),
                ("press_nexus_t7", "everlit:kindling_nexus_t6", 4),
                ("hearth_batch_t7", "everlit:kindling_harvest_t6", 4),
                ("hearth_batch_t7", "everlit:kindling_expedition_t6", 2)]:
            with self.assertRaises(ValueError):
                everlit_gen.expert_batch(next(r for r in rows if r["id"] == key), dict(item=item, count=count))
        for key, yield_ in (("kindling_blank_builder_t2", 4), ("kindling_blank_builder_t2_bread", 2),
                            ("kindling_blank_harvest_t2", 4), ("kindling_blank_harvest_t2_straw", 2)):
            r = active["expert_" + key]
            self.assertEqual((r["count"] if r["type"] == "shapeless" else r["json"]["result"]["count"]), yield_)
        self.assertIn("kindling_blank_arcane_t2_rune", active)
        self.assertEqual(active["expert_rune_socket_t2"]["test_remains"], ["botania:manasteel_nugget"] * 2)

    def test_expert_final_reserves(self):
        """逐条追七阶的投料，每家六阶供给两家，不能漏算本家或重复加第六章交差。"""
        from collections import Counter
        rows = everlit_gen.tiered_recipes(ci_inputs.ROOT / "design/sheets")
        partners = {
            "artisan": ("nexus", "arcane"), "nexus": ("artisan", "expedition"),
            "arcane": ("nexus", "harvest"), "expedition": ("arcane", "builder"),
            "harvest": ("expedition", "builder"), "builder": ("artisan", "harvest"),
        }
        self.assertCountEqual(self.quests["outbound_7_2"]["tasks"],
                              [{"have": f"everlit:kindling_{g}_t6", "count": 4} for g in partners])
        auxiliary = {"artisan": "minecraft:gold_ingot", "arcane": "minecraft:quartz_block",
                     "expedition": "minecraft:bone_block"}
        tags = {"#" + t["tag"]: t["members"] for t in everlit_gen.read_csv(ci_inputs.ROOT / "design/sheets/tags.csv")}
        self.assertEqual(tags["#everlit:export_arcane_t6"], "botania:life_essence")
        self.assertEqual(tags["#everlit:export_expedition_t7"], "botania:gaia_ingot")
        upstream = {}
        for world, own, due in (("ordinary", 2, 256), ("expert", 3, 320)):
            active = everlit_gen.world_recipes(rows, world)
            by_id = {r["id"].removeprefix("expert_"): r for r in active}
            runs = {r["id"].removeprefix("expert_"): r for r in ci_inputs.machine_runs(active, include_materials=False)}
            def inputs(rid):
                if rid in runs:
                    return [item for item, n in runs[rid]["inputs"] for _ in range(n)]
                return everlit_gen.expand(by_id[rid]["ingredients"])
            def output(rid):
                if rid in runs:
                    return runs[rid]["outputs"][0][1]
                return by_id[rid]["count"]
            total = Counter()
            for guild, others in partners.items():
                split = f"press_{guild}_t7"
                last = f"kindling_{guild}_t7"
                finish = {"artisan": "boiler_batch_t7", "arcane": "kindling_blank_arcane_t7",
                          "harvest": "hearth_batch_t7", "builder": "kiln_batch_t7"}.get(guild, last)
                stages = [finish] if guild == "harvest" else [split, finish]
                parts = [item for stage in stages for item in inputs(stage)]
                if guild != "harvest":
                    self.assertEqual(inputs(finish).count("everlit:" + split), 1)
                    self.assertEqual(output(split), 1)
                if last != finish:
                    self.assertEqual(inputs(last), ["everlit:" + finish])
                yields = output(last) * (output(finish) if finish != last else 1)
                self.assertEqual(yields, 16)
                self.assertEqual(self.quests["final_tribute_" + guild]["tasks"][0]["count"], yields * 64)
                sixth = [x for x in parts if re.fullmatch(r"everlit:kindling_[a-z]+_t6", x)]
                if guild in auxiliary:
                    self.assertEqual(inputs(split).count(auxiliary[guild]), 1)
                expect = [f"everlit:kindling_{g}_t6" for g in [guild] * own + list(others)]
                self.assertCountEqual(sixth, expect)
                total.update(sixth * 64)
            self.assertEqual(total, {f"everlit:kindling_{g}_t6": due for g in partners})
            self.assertEqual(sum(total.values()), 1536 if world == "ordinary" else 1920)
            # 只算终章交差。各家六阶库存从零起算，散魂与七阶魂锭单独记账。
            souls = batches = 0
            for guild in partners:
                final = f"kindling_{guild}_t6"
                step = {"artisan": "boiler_batch_t6", "arcane": "kindling_blank_arcane_t6"}.get(guild, final)
                size = output(final) * (output(step) if final != step else 1)
                self.assertEqual(size, 16)
                pieces = [tags.get(item, item) for item in inputs(step)].count("botania:life_essence")
                self.assertEqual(pieces, int(guild in auxiliary), guild)
                runs_needed, remainder = divmod(total["everlit:" + final], size)
                self.assertEqual(remainder, 0)
                batches += runs_needed
                souls += pieces * runs_needed
            self.assertEqual((batches, souls), (96, 48) if world == "ordinary" else (120, 60))
            upstream[world] = souls
            self.assertEqual(inputs("kindling_blank_arcane_t7").count("#everlit:export_expedition_t7"), 1)
            self.assertEqual(by_id["kindling_expedition_t7"]["keep"], ["everlit:hunt_license_ch6"])
            self.assertEqual(inputs("kindling_expedition_t7").count("minecraft:nether_star"), 1)
            self.assertEqual(by_id["kiln_batch_t7"]["keep"], ["everlit:permit_t7"])
            cap = runs["nexus_part_cap_t6"]
            self.assertEqual((cap["block"], cap["eut"], cap["ticks"]), ("gtceu:iv_assembler", 7680, 100))
            self.assertEqual(cap["fluids"], [["gtceu:soldering_alloy", 144]])

        self.assertEqual(upstream["expert"] - upstream["ordinary"], 12)

    def test_expert_bad_batch(self):
        rows = {r["id"]: r for r in everlit_gen.tiered_recipes(ci_inputs.ROOT / "design/sheets")}
        sample = rows["kindling_blank_builder_t1"]
        for edit in (dict(world="ordinary"), dict(replaces=["minecraft:iron_ingot"]),
                     dict(id="kindling_blank_builder_t2"), dict(type="gtceu"),
                     *(dict(expert_cost={"item": item, "count": count}) for item, count in (
                         ("everlit:builder_panel_t1", 4), ("everlit:builder_panel_t1", 9),
                         ("everlit:permit_t1", 2), ("minecraft:bone", 2), ("everlit:builder_panel_t1", 4.5)))):
            with self.assertRaises(ValueError):
                everlit_gen.build_recipes([{**sample, **edit}])
        for key, item in [("kindling_blank_harvest_t1", "farmersdelight:canvas"),
                          ("kindling_blank_arcane_t1", "botania:manasteel_ingot")]:
            with self.assertRaises(ValueError):
                everlit_gen.build_recipes([dict(rows[key], expert_cost={"item": item, "count": 3})])
        with self.assertRaises(ValueError):
            everlit_gen.build_recipes([sample, {"id": "expert_" + sample["id"]}])

    def test_expert_task_quantities(self):
        for loc, marker, expected in [
                ("zh_cn", "专家档", ("专家档加 2 块", "专家档 4 块", "专家档放 3 根", "2 块，分放两格", "专家档用 6 个")),
                ("en_us", "Expert", ("2 in Expert", "4 in Expert", "3 in Expert", "separate slots", "6 in Expert"))]:
            lang = everlit_lang(loc)
            for key, qty in zip(("nexus_kindling", "arcane_blank", "expedition_blank", "harvest_blank", "builder_blank"), expected):
                line = lang[everlit_quests.client_key(f"everlit.quest.{key}.text0")]
                self.assertIn(qty, line)
                self.assertIn(marker, line)
            for key in ("expedition_pair", "builder_gravel", "nexus_coke", "arcane_livingrock", "harvest_canvas",
                        "ch1_harvest_first", "ch1_builder_first", "auto1_builder_8", "auto1_harvest_8"):
                self.assertIn(marker, lang[everlit_quests.client_key(f"everlit.quest.{key}.text0")])
            self.assertIn("五家" if loc == "zh_cn" else "five guilds", lang["everlit.expert.line"])
            self.assertIn("六家" if loc == "zh_cn" else "six Tier I", lang["everlit.expert.started"])

    def test_expert_tier_guidance(self):
        # 核对实际客户端双语键。背包登记和交差阈值不随同一世界的投料变化。
        cards = {
            "artisan2_kindling": (0, "专家档加 2 块", "2 in Expert"),
            "artisan2_done": (0, "专家档 48 块", "48 in Expert"),
            "builder2_brick": (0, "专家档压 3 次", "3 in Expert"),
            "nexus2_plates": (0, "专家档 3 块", "3 in Expert"),
            "nexus2_done": (0, "专家档 24 块", "24 in Expert"),
            "arcane2_kindling": (0, "专家档 3 块", "3 in Expert"),
            "arcane2_done": (0, "48 或 64", "48 or 64"),
            "expedition2_kindling": (0, "专家档 3 根", "3 in Expert"),
            "expedition2_done": (0, "专家档 24 根", "24 in Expert"),
            "harvest2_kindling": (2, "专家档 25 秒", "25 in Expert"),
            "harvest2_straw": (0, "专家档 400 秒", "400 in Expert"),
            "builder2_kindling": (0, "专家档 6 个", "6 in Expert"),
            "builder2_bread": (0, "专家档 6 个", "6 in Expert"),
            "artisan3_kindling": (0, "专家档 3 锭", "3 in Expert"),
            "nexus3_kindling": (2, "专家档 3 锭", "3 in Expert"),
            "arcane3_blank": (2, "专家档 3 块", "3 in Expert"),
            "expedition3_kindling": (0, "专家档 3 颗", "3 in Expert"),
            "harvest3_kindling": (0, "专家档 25 秒", "25 in Expert"),
            "harvest3_panel": (0, "专家档 400 秒", "400 in Expert"),
            "builder3_kindling": (0, "专家档 6 个", "6 in Expert"),
            "builder3_rail": (0, "专家档 3 件", "3 in Expert"),
            "builder4_planks": (0, "专家档 6 块", "6 in Expert"),
            "builder3_supply": (0, "专家档 96 个", "96 in Expert"),
            "artisan4_plastic": (2, "普通档用 2 片塑料，专家档用 3 片", "2 sheets of Plastic per batch in Standard or 3 in Expert"),
            "artisan4_kindling": (0, "专家档 3 片", "3 in Expert"),
            "artisan4_done": (0, "专家档 96 片", "96 in Expert"),
            "nexus4_shield": (0, "专家档 6 根", "6 in Expert"),
            "nexus4_done": (0, "专家档 192 根", "192 in Expert"),
            "arcane4_blank": (0, "专家档 2 块", "2 in Expert"),
            "expedition4_kindling": (0, "专家档 2 块", "2 in Expert"),
            "harvest4_kindling": (0, "专家档 2 份", "2 in Expert"),
            "harvest4_panel": (0, "成品过滤", "Basin filter"),
            "builder4_kindling": (0, "专家档 6 个", "6 in Expert"),
            "builder4_wine": (0, "专家档 192 个", "192 in Expert"),
            "artisan5_pcb": (4, "普通档用 2 块成品板，专家档用 3 块", "2 Finished PCBs per batch of Boiler Kindling in Standard or 3 in Expert"),
            "artisan5_kindling": (0, "专家档 3 块", "3 in Expert"),
            "artisan5_recover": (0, "专家档 48 块", "48 in Expert"),
            "nexus5_kindling": (2, "专家档 3 块", "3 in Expert"),
            "nexus5_shield": (0, "专家档 48 块", "48 in Expert"),
            "arcane5_kindling": (0, "专家档 2 块", "2 in Expert"),
            "expedition3_block": (0, "四、六阶用 2 个，三、五、七阶用 1 个", "2 at IV and VI and 1 at III, V and VII"),
            "expedition5_kindling": (2, "专家档 3 个", "3 in Expert"),
            "harvest5_kindling": (0, "专家档 3 份", "3 in Expert"),
            "builder5_kindling": (0, "专家档 6 个", "6 in Expert"),
            "builder5_wine": (0, "专家档 96 个", "96 in Expert"),
            "artisan6_desh": (2, "普通档用 2 块戴斯板，专家档用 3 块", "2 Desh Plates in Standard or 3 in Expert"),
            "artisan6_kindling": (0, "专家档 3 块", "3 in Expert"),
            "artisan6_batch": (0, "专家档 96 块", "96 in Expert"),
            "nexus6_kindling": (2, "专家档 3 块", "3 in Expert"),
            "nexus6_shield": (0, "专家档 96 块", "96 in Expert"),
            "arcane6_kindling": (0, "专家档 2 块", "2 in Expert"),
            "expedition6_kindling": (0, "专家档 2 块", "2 in Expert"),
            "harvest6_kindling": (0, "专家档 3 块", "3 in Expert"),
            "builder6_kindling": (0, "专家档 6 个", "6 in Expert"),
            "builder6_cheese": (0, "专家档 192 个", "192 in Expert"),
            "harvest7_kiln": (0, "普通档 2 个，专家档 3 个", "2 Hearth Kindling VI in Standard or 3 in Expert"),
            "builder7_base": (0, "专家档 3 个", "3 in Expert"),
            "outbound_7_2": (0, "专家档 5 个", "5 in Expert"),
            "shift5_harvest_sample": (0, "专家档 3 份", "3 in Expert"),
            "shift6_artisan_sample": (0, "专家档 3 块", "3 in Expert"),
            "final_start": (4, "专家档留 3 个", "3 in Expert"),
            "final_supply": (7, "专家档 320 个", "320 in Expert"),
        }
        for loc in ("zh_cn", "en_us"):
            lang = everlit_lang(loc)
            def text(key, n):
                return lang[everlit_quests.client_key(f"everlit.quest.{key}.text{n}")]
            for key, (n, zh, en) in cards.items():
                self.assertIn(zh if loc == "zh_cn" else en, text(key, n), key)
            for guild, card in (("artisan", "stock"), ("nexus", "stock"), ("arcane", "stock"),
                                ("expedition", "reserve"), ("harvest", "pair"), ("builder", "pair")):
                key = f"{guild}7_{card}"
                self.assertEqual(self.quests[key]["tasks"], [{"have": f"everlit:kindling_{guild}_t6", "count": 2}])
                for name in (key, f"{guild}7_kindling"):
                    self.assertIn("专家档 3 个" if loc == "zh_cn" else "3 in Expert", text(name, 0), name)
                self.assertIn("128 或 192" if loc == "zh_cn" else "128 or 192", text(key, 0))
            self.assertIn("六阶狩猎和窑炉火种两档都各用 1 个" if loc == "zh_cn"
                          else "Both modes use 1 Hunt and 1 Kiln Kindling VI", text("harvest7_kiln", 0))
            self.assertIn("普通档 48 份，专家档 60 份" if loc == "zh_cn"
                          else "48 Gaia Spirits in Standard or 60 in Expert", text("final_supply", 7))
            for number in ("1,536", "1,920", "512"):
                self.assertIn(number, text("final_supply", 7))
            self.assertIn("另算" if loc == "zh_cn" else "separately", text("final_supply", 7))
            for tier in (2, 3, 4):
                for key, n in [(f"harvest{tier}_intro", 2), (f"builder{tier}_kindling", 6 if tier == 2 else 2),
                               (f"ch{tier}_fuel", 0)]:
                    amount = 20 * 2 ** (tier - 1)
                    for prefix in (str(amount), str(amount // 2)):
                        self.assertIn(prefix + (" 分钟" if loc == "zh_cn" else " min"), text(key, n))
                    self.assertIn("再减半" if loc == "zh_cn" else "halves", text(key, n))
        for key, item, count in (("nexus2_plates", "gtceu:steel_plate", 2), ("expedition2_drops", "minecraft:bone", 2),
                                 ("builder2_brick", "minecraft:nether_bricks", 6), ("builder2_iron", "lightmanscurrency:coin_iron", 4),
                                 ("artisan3_invar", "gtceu:invar_ingot", 2), ("arcane3_otherstone", "occultism:otherstone", 2),
                                 ("nexus3_alloy", "enderio:conductive_alloy_ingot", 2), ("expedition3_swet", "aether:swet_ball", 2),
                                 ("builder3_supply", "everlit:builder_panel_t3", 4), ("builder4_gold", "lightmanscurrency:coin_gold", 4),
                                 ("artisan4_plastic", "industrialforegoing:plastic", 4),
                                 ("artisan5_pcb", "pneumaticcraft:printed_circuit_board", 2),
                                 ("expedition5_popped", "minecraft:popped_chorus_fruit", 2),
                                 ("harvest5_essence", "mysticalagriculture:supremium_essence", 2),
                                 ("builder5_diamond", "lightmanscurrency:coin_diamond", 4),
                                 ("artisan6_batch", "ad_astra:desh_plate", 2), ("harvest6_cheese", "ad_astra:cheese", 2),
                                 ("builder6_coins", "lightmanscurrency:coin_netherite", 2)):
            self.assertIn({"have": item, "count": count}, self.quests[key]["tasks"])
        for tier in range(2, 8):
            for guild in ("artisan", "nexus", "arcane", "expedition", "harvest", "builder"):
                chapter = "final" if tier == 7 else f"ch{tier}"
                self.assertEqual(self.quests[f"{chapter}_tribute_{guild}"]["tasks"],
                                 [{"submit": f"everlit:kindling_{guild}_t{tier}", "count": 8 * 2 ** tier}])

    def test_expert_optional_card(self):
        q = self.quests["artisan_expert"]
        self.assertTrue(q["optional"])
        self.assertEqual(q["deps"], ["artisan_intro"])
        self.assertEqual(q["tasks"], [{"check": True}])
        self.assertFalse(q.get("rewards"))
        self.assertFalse(any("artisan_expert" in other.get("deps", []) for other in self.quests.values()))
        for loc, words in [("zh_cn", ["研钵", "出染料", "两块铁板", "一粒铁", "十六个", "重启专服"]),
                           ("en_us", ["Mortar", "dye", "two iron plates", "iron nugget", "16 kindling", "restart"])]:
            lang = everlit_lang(loc)
            text = " ".join(lang[everlit_quests.client_key(f"everlit.quest.artisan_expert.text{i}")]
                            for i, line in enumerate(q["text"]) if line)
            for word in words + ["/everlit_expert", "1–4", "5–7", "8–10", "11–13", "14–15"]:
                self.assertIn(word, text)
            for key in ("pending", "unavailable", "started", "on", "off", "owner", "late"):
                self.assertTrue(lang["everlit.expert." + key])

    def test_tier_guide(self):
        # 醒来只指路，三档的差别、期限和入口写在旁边的选读里。
        wake, q = self.quests["ch0_wake"], self.quests["ch0_tier"]
        self.assertFalse(wake["deps"])
        self.assertEqual((q["deps"], q["tasks"], q["optional"]), (["ch0_wake"], [{"check": True}], True))
        self.assertFalse(q.get("rewards"))
        self.assertFalse(any("ch0_tier" in other.get("deps", []) for other in self.quests.values()))
        for loc, title, words in [
                ("zh_cn", "三档难度", ("首日", "登记首塔前", "查询不会改档", "不能撤销", "减半", "少四分之一", "重启专服")),
                ("en_us", "Three Tiers", ("day one", "before registering", "Looking changes nothing", "permanent",
                                          "halved", "a quarter less", "server restarts"))]:
            lang = everlit_lang(loc)
            lines = {key: [lang[everlit_quests.client_key(f"everlit.quest.{key}.text{i}")]
                           for i, line in enumerate(self.quests[key]["text"]) if line] for key in ("ch0_wake", "ch0_tier")}
            pointer, = [i for i, line in enumerate(lines["ch0_wake"]) if title in line]
            self.assertLess(pointer, next(i for i, line in enumerate(lines["ch0_wake"]) if "/everlit_cycle" in line))
            text = " ".join(lines["ch0_tier"])
            for word in words + ("/everlit_tier", "/everlit_expert", "/everlit_danger"):
                self.assertIn(word, text)
            self.assertNotIn("/everlit_expert start", text)
            info = {key: lang["everlit.expert." + key] for key in
                    ("off", "line", "threat", "fuel", "ready", "owner", "late", "unavailable", "on", "pending", "traveler", "live")}
            self.assertEqual([k for k, v in info.items() if "/everlit_expert start" in v], ["ready"])
            self.assertEqual(info["fuel"].count("%s"), 2)
            for amount in ("7", "15", "16"):
                self.assertIn(amount, info["line"])
            for factor in ("×1.20", "×1.10"):
                self.assertIn(factor, info["threat"])

    def test_expert_fuel_guidance(self):
        # 同一份任务书供所有世界使用。核对实际输出的中英文本与油网回执。
        for loc, words, reference in [
                ("zh_cn", ("1–9 级", "20 分钟", "专家档", "10 分钟", "新周目", "减半"), ("1–9 级", "灶台", "窑炉")),
                ("en_us", ("1–9", "20 min", "Expert", "10 min", "new cycle", "halves"), ("1–9", "Hearth", "Kiln"))]:
            lang = everlit_lang(loc)
            for quest, line in [("ch1_fuel", 5), ("harvest_fuel", 2), ("builder_fuel", 2), ("relay_25", 0)]:
                text = lang[everlit_quests.client_key(f"everlit.quest.{quest}.text{line}")]
                for word in words:
                    self.assertIn(word, text, (loc, quest, word))
            receipt = lang["everlit.grid.balance"]
            self.assertEqual(receipt.count("%s"), 4)
            for word in reference:
                self.assertIn(word, receipt)
            self.assertNotIn("20", receipt)
            self.assertIn("8+" if loc == "en_us" else "八级及以上", lang["everlit.grid.source"])
            self.assertIn("above 9" if loc == "en_us" else "十级起", receipt)
            self.assertIn("level 9" if loc == "en_us" else "本局九级", lang["everlit.grid.more"])

    def test_expert_boot_phases(self):
        # KubeJS 的同优先级脚本顺序不固定。首次生效时必须先由产品代码处理待重启状态。
        base = ci_inputs.ROOT
        ci = base / "tools/ci"
        def priority(path):
            match = re.search(r"^// priority: (-?\d+)", path.read_text(), re.M)
            return int(match[1]) if match else 0
        start = priority(base / "pack/kubejs/server_scripts/everlit_expert.js")
        self.assertLess(priority(ci / "everlit_ci_selftest.js"), start)
        self.assertLess(priority(ci / "everlit_ci_world_recipes.js"), start)
        # JsonIO.write 不创建父目录。登记夹具时先创建三份独立的输出位置。
        boot = (ci / "boot_test.sh").read_text().split("run_server first")[0]
        mkdir = {arg for line in boot.splitlines() if line.startswith("mkdir -p ") for arg in line.split()[2:]}
        dump = (ci / "everlit_ci_dump.js").read_text()
        for path in ("everlit", "everlit-second", "everlit-expert"):
            out = "kubejs/exported/" + path
            self.assertIn(out, mkdir)
            self.assertIn("'" + out + "/'", dump)
        self.assertLess(dump.index("expert_round.json"), dump.index("second_round.json"))

    def test_expert_failure_evidence(self):
        rows = everlit_gen.tiered_recipes(ci_inputs.ROOT / "design/sheets")
        def example(which):
            details = {everlit_gen.recipe_id(r): r for r in everlit_gen.world_recipes(rows, which)}
            return list(details), details
        ordinary, active = example("ordinary"), example("expert")
        def check(ordinary, active, restart):
            return verify_boot.expert_switch(rows, ordinary, active, restart)[0]
        self.assertTrue(check(ordinary, active, active))
        self.assertFalse(check(ordinary, ordinary, active))
        self.assertFalse(check(ordinary, active, ordinary))
        for k in ["everlit:expert_marker", *(ordinary[1].keys() - active[1].keys())]:
            contaminated = active[0] + [k], {**active[1], k: {}}
            self.assertFalse(check(ordinary, contaminated, contaminated))
        self.assertFalse(check(ordinary, (active[0][:-1], active[1]), active))
        for rid in ("everlit:expert_blank_t1", "everlit:kindling_builder_t1"):
            damaged = copy.deepcopy(active)
            damaged[1][rid]["count"] = 40
            self.assertFalse(check(ordinary, active, damaged))
            if rid in ordinary[1]:
                self.assertFalse(check(ordinary, damaged, damaged))
        exclusive = [r for r in active[1].values() if r.get("world") == "expert"]
        runs = ci_inputs.machine_runs(exclusive, include_materials=False)
        crafts = ci_inputs.expert_crafts(exclusive, ordinary[1].values())
        entries = [dict(name=k, ok=True, detail="") for k in
                   ("机器实跑：读到了清单", "第 0 刻专家档只有长配方且没有标记", "合成：读到了测试清单")]
        for craft in crafts:
            detail = "做不出任何东西" if craft["negative"] else "配方 everlit:" + craft["name"].split("（")[0]
            entries.append(dict(name="合成：" + craft["name"], ok=True, detail=detail))
        offset = len(entries)
        for run in runs:
            n = 8 if run["id"] == "expert_cured_t1" else 2
            detail = "堵料 220 刻"
            kind = run["kind"]
            if "changed" in run:
                stock = [item + "×" + str(n * qty) for item, qty in run["outputs"]]
                if "bowls" in run:
                    stock.append("minecraft:bowl×" + str(n * run["bowls"]))
                if kind == "industrialforegoing:dissolution_chamber":
                    detail = "普通投料 220 刻未启动，出口堵料 220 刻未扣原料，第 1 批后污泥 250 mB，第 2 批后污泥 500 mB"
                elif kind == "farmersdelight:cooking":
                    detail = "出口堵料 220 刻未扣原料，第 1 锅用 510 刻，第 2 锅用 500 刻"
                elif kind == "gtceu":
                    kind += " " + run["block"]
                    detail = "普通投料 220 刻未启动，出口堵料 220 刻未扣原料，"
                    detail += "".join(f"第 {i} 批命中 {run['verify_recipe']}" for i in range(1, n + 1))
                else:
                    detail = "普通投料 220 刻未启动，工作盆 220 刻，原料未扣，取出堵料"
                    if run["id"] == "expert_kindling_harvest_t4":
                        detail += "，首批无过滤，用实际成品设过滤，第二批成品过滤有效"
                    if kind == "pneumaticcraft:pressure_chamber":
                        waste = run["outputs"][1][0]
                        detail += f"，达到 {run['pressure']:g} 巴后九格塞满 {waste} 220 刻，原料未扣，取出堵料，同室续料"
                detail = f"第 1230 刻出来了：{', '.join(stock)}；{detail}"
            elif kind in ("gtceu", "farmersdelight:cooking"):
                n = 4
                items = run["outputs"][0][0] + "×16"
                detail = "普通投料 220 刻未启动，出口堵料 220 刻未扣原料，"
                if kind == "gtceu":
                    kind += " " + run["block"]
                    detail += "".join(f"第 {i} 批命中 {run['verify_recipe']}" for i in range(1, 5))
                else:
                    items += ", minecraft:bowl×16"
                    detail += "粗布同格 220 刻未启动"
                detail = f"第 1460 刻出来了：{items}；{detail}"
            entries.append(dict(name="机器实跑：" + run["id"] + "（" + kind + "，测试）", ok=True,
                                detail=f"{detail}，同机连续 {n} 批，含全部副产物"))
        def batches(items, finished=True):
            return verify_boot.expert_batches({"finished": finished, "results": items}, runs, crafts)[0]
        self.assertTrue(batches(entries))
        self.assertFalse(batches(entries, False))
        for i, entry in enumerate(entries):
            self.assertFalse(batches(entries[:i] + entries[i + 1:]))
            self.assertFalse(batches(entries[:i] + [{**entry, "ok": False}] + entries[i + 1:]))
            self.assertFalse(batches(entries[:i] + [entries[i - 1]] + entries[i + 1:]))
            if i >= offset:
                self.assertFalse(batches(entries[:i] + [{**entry, "detail": "220 刻"}] + entries[i + 1:]))
                if runs[i - offset]["kind"] not in ("create:cutting", "create:splashing"):
                    self.assertFalse(batches(entries[:i] + [{**entry, "detail": entry["detail"].replace("220", "20")}] +
                                             entries[i + 1:]))
        for old, new in (("第 1 锅用 510 刻", "第 1 锅用 410 刻"), ("第 2 锅用 500 刻", "第 1 锅用 500 刻"),
                         ("首批无过滤", ""), ("第二批成品过滤有效", ""), ("同室续料", ""),
                         ("达到 3 巴", "达到 2 巴"), ("塞满 immersiveengineering:slag", "塞满 minecraft:stone"),
                         ("immersiveengineering:slag 220 刻", "immersiveengineering:slag 20 刻"),
                         ("达到 4.5 巴", "达到 3 巴"), ("塞满 pneumaticcraft:failed_pcb", "塞满 minecraft:stone"),
                         ("第 2 批后污泥 500 mB", "第 2 批后污泥 250 mB"), ("第 1 批后污泥 250 mB", ""),
                         ("minecraft:bowl×8", "minecraft:bowl×7"), ("immersiveengineering:slag×2", "immersiveengineering:slag×1"),
                         ("minecraft:bowl×6", "minecraft:bowl×5"), ("gtceu:brass_nugget×2", "gtceu:brass_nugget×3"),
                         ("第 2 批命中 everlit:assembler/expert_", "第 2 批命中 everlit:assembler/")):
            self.assertFalse(batches([{**e, "detail": e["detail"].replace(old, new)} for e in entries]), old)
        def bowls(stacks):
            return batches([{**e, "detail": e["detail"].replace("minecraft:bowl×16", stacks)} for e in entries])
        # 实机首轮在取样时看到 12 只已经合堆，最后一锅的 4 只仍分散在地上。
        split = "minecraft:bowl×12" + ", minecraft:bowl×1" * 4
        self.assertTrue(bowls(split))
        self.assertTrue(bowls(", ".join(["minecraft:bowl×1"] * 16)))
        for bad in (split.replace("×12", "×11"), split.replace("×12", "×13"), "minecraft:bowl×160",
                    "minecraft:bowl×16, minecraft:stone×1", "minecraft:bowl×16, minecraft:bowl×1",
                    "minecraft:bowl×15；备注 minecraft:bowl×16", "minecraft:bowl×16, minecraft:bowl×0"):
            self.assertFalse(bowls(bad), bad)
        for marker in ("minecraft:bowl×16", "普通投料", "粗布同格", "第 4 批命中", "配方 everlit:", "出口堵料"):
            self.assertFalse(batches([{**e, "detail": e["detail"].replace(marker, "")} for e in entries]))

    def test_artisan_tier_pages(self):
        outputs = self.assert_guild_pages("artisan", 48, [17, 16, 17, 13, 13, 10, 8])
        self.assertTrue({"pneumaticcraft:empty_pcb", "pneumaticcraft:transistor",
                         "pneumaticcraft:capacitor", "ad_astra:ostrum_plate",
                         "everlit:press_artisan_t7", "create:mechanical_mixer"} <= outputs)

    def test_nexus_tier_pages(self):
        outputs = self.assert_guild_pages("nexus", 53, [18, 20, 22, 19, 13, 15, 8])
        self.assertTrue({"gtceu:mv_circuit_assembler", "gtceu:iv_assembler",
                         "gtceu:iv_field_generator", "gtceu:hot_hssg_ingot",
                         "gtceu:micro_processor_computer", "gtceu:nano_processor_computer"} <= outputs)
        self.assertTrue({f"everlit:press_nexus_t{n}" for n in range(3, 8)} <= outputs)

    def test_arcane_tier_pages(self):
        outputs = self.assert_guild_pages("arcane", 52, [18, 12, 17, 17, 9, 12, 7])
        self.assertTrue({"botania:alfheim_portal", "botania:gaia_ingot", "botania:natura_pylon",
                         "bloodmagic:etherealslate", "botania:mana_pool"} <= outputs)
        self.assertTrue({f"everlit:kindling_blank_arcane_t{n}" for n in (1, 3, 4, 5, 6, 7)} <= outputs)
        self.assertEqual(self.quests["arcane4_first"]["deps"], ["arcane4_spark"])
        self.assertEqual(self.quests["arcane4_diamond"]["deps"], ["arcane4_intro"])
        rows = {r["id"]: r for r in everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])}
        for n, cost, tier in [(3, 1000, 2), (4, 2000, 3), (5, 4000, 4), (6, 8000, 4), (7, 12000, 4)]:
            infusion = rows[f"kindling_arcane_t{n}"]["json"]
            self.assertEqual((infusion["altarSyphon"], infusion["upgradeLevel"] + 1), (cost, tier))
            if n >= 5:
                self.assertEqual(self.quests[f"arcane{n}_blanks"]["tasks"][0]["count"], 16)

    def test_expedition_tier_pages(self):
        outputs = self.assert_guild_pages("expedition", 59, [18, 15, 20, 18, 13, 12, 8])
        self.assertTrue({"farmersdelight:cutting_board", "farmersdelight:flint_knife",
                         "minecraft:leather", "minecraft:bone_meal", "minecraft:bone_block",
                         "create:mechanical_press", "create:basin", "botania:runic_altar"} <= outputs)
        self.assertTrue({f"everlit:hunt_license_ch{n}" for n in range(1, 7)} <= outputs)
        rows = {r["id"]: r for r in everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])}
        for n, (key, raw) in enumerate([("swet", "aether:swet_ball"), ("shards", "undergarden:utheric_shard"),
                                        ("pearls", "minecraft:ender_pearl"), ("metal", "ad_astra:calorite_ingot"),
                                        ("reserve", "everlit:kindling_expedition_t6")], 3):
            self.assertEqual(self.quests[f"expedition{n}_{key}"]["tasks"], [{"have": raw, "count": 2}])
            press = f"press_expedition_t{n}"
            self.assertIn("everlit:" + press, outputs)
            self.assertEqual([v["item"] for v in rows[press]["json"]["ingredients"]], [raw, raw, "minecraft:bone_block"])
            self.assertEqual([v["item"] for v in rows[press]["json"]["results"]], ["everlit:" + press, "minecraft:bone_meal"])
            craft = rows[f"kindling_expedition_t{n}"]
            self.assertIn(f"everlit:hunt_license_ch{min(n, 6)}", craft["ingredients"])
            self.assertEqual(craft["count"], 4 if n < 5 else 16)
        self.assertEqual(self.quests["expedition7_reserve"]["deps"], ["expedition6_kindling", "final_start"])

    def test_harvest_tier_pages(self):
        outputs = self.assert_guild_pages("harvest", 34, [18, 15, 11, 15, 11, 7, 6])
        self.assertTrue({"bakery:baguette", "bakery:baker_station", "bakery:brick_stove",
                         "farmersdelight:organic_compost", "create:blaze_cake", "ad_astra:cheese_block",
                         "mysticalagriculture:inferium_essence", "farmersdelight:cooking_pot"} <= outputs)
        self.assertTrue({f"everlit:builder_panel_t{n}" for n in range(2, 7)} <= outputs)
        rows = {r["id"]: r for r in everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])}
        for suffix, count in [("", 4), ("_straw", 2)]:
            pot = rows["kindling_blank_harvest_t2" + suffix]["json"]
            self.assertEqual(pot["result"]["count"], count)
            self.assertEqual(pot["ingredients"][-1]["item"], "farmersdelight:straw" if suffix else "everlit:builder_panel_t2")
        for n in range(4, 8):
            mix = rows["hearth_batch_t7" if n == 7 else f"kindling_harvest_t{n}"]["json"]
            self.assertEqual(mix["heatRequirement"], "heated" if n == 4 else "superheated")
            self.assertEqual(mix["results"][0]["count"], {4: 4, 5: 16, 6: 16, 7: 1}[n])
            self.assertEqual(mix["results"][1], {"item": "farmersdelight:organic_compost"} if n == 4 else
                             {"item": "mysticalagriculture:inferium_essence", "count": 4})
        for key, guild, count in (("pair", "harvest", 2), ("hunt", "expedition", 1), ("kiln", "builder", 1)):
            self.assertEqual(self.quests["harvest7_" + key]["tasks"],
                             [{"have": f"everlit:kindling_{guild}_t6", "count": count}])

    def test_builder_tier_pages(self):
        outputs = self.assert_guild_pages("builder", 32, [15, 10, 9, 9, 8, 9, 9])
        self.assertTrue({"create:mechanical_saw", "create:basin", "create:mechanical_press",
                         "lightmanscurrency:coinmint", "lightmanscurrency:coin_diamond",
                         "lightmanscurrency:coin_netherite", "everlit:press_builder_t7"} <= outputs)
        rows = {r["id"]: r for r in everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])}
        for n in range(1, 7):
            cycle = rows[f"builder_panel_t{n}"]["json"]["results"]
            self.assertEqual(cycle[0]["count"], 2)
            self.assertEqual(cycle[1:], [{"item": "minecraft:gravel"}])
        for n, prep in enumerate(["hall", "stone", "warehouse", "rod", "bricks", "pair"], 2):
            permit = self.quests[f"builder{n}_permit"]
            self.assertEqual(self.quests[f"builder{n}_{prep}"]["deps"], permit["deps"])
            self.assertIn(f"builder{n}_permit", self.quests[f"builder{n}_kindling"]["deps"])
            craft_id = "kindling_blank_builder_t2" if n == 2 else f"kindling_builder_t{n}"
            if n in (4, 7):
                craft_id = f"kiln_batch_t{n}"
            craft = rows[craft_id]
            self.assertIn(f"everlit:permit_t{n}", craft["ingredients"])
            self.assertEqual(craft["keep"], [f"everlit:permit_t{n}"])
            self.assertEqual(craft["count"], 1 if n in (4, 7) else 4 if n < 5 else 16)
        self.assertEqual(self.quests["builder7_pair"]["tasks"][0]["count"], 2)

    def test_mortar_and_stonecutter_batches(self):
        rows = everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])
        runs = {r["id"]: r for r in ci_inputs.machine_runs(rows)}
        mortar = runs["builder_mortar_t4"]
        self.assertEqual((mortar["kind"], mortar["heat"]), ("create:mixing", ""))
        self.assertCountEqual(mortar["inputs"], [["minecraft:gravel", 1], ["minecraft:clay_ball", 1],
                                                 ["immersiveengineering:concrete", 1]])
        self.assertEqual(mortar["outputs"], [["everlit:builder_mortar_t4", 2]])
        for tier, n, batches, spare in ((4, 4, 32, 48), (7, 16, 64, 32)):
            rid = f"kindling_builder_t{tier}"
            self.assertEqual(runs[rid]["kind"], "minecraft:stonecutting")
            self.assertEqual(runs[rid]["inputs"], [[f"everlit:kiln_batch_t{tier}", 1]])
            self.assertEqual(runs[rid]["outputs"], [["everlit:" + rid, n]])
            self.assertEqual(n * batches, 2 ** (tier + 3))
            press = runs["builder_panel_t4" if tier == 4 else "press_builder_t7"]
            self.assertEqual(press["outputs"][1], ["minecraft:gravel", 1])
            self.assertEqual((2 if tier == 4 else 1) * batches - batches // 2, spare)

    def test_line_guides_and_machine_load(self):
        english = everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/quests_en.json", {})
        pages = [c for c in everlit_quests.chapter_pages(self.book) if c.get("group") == "guild"]
        self.assertEqual(42, len(pages))
        for page in pages:
            cards = [q for q in page["quests"] if "首批流程" in q["text"]]
            self.assertEqual(1, len(cards), page["key"])
            card = cards[0]
            n = card["text"].index("首批流程")
            zh = card["text"][n:]
            en = [english[f"everlit.quest.{card['key']}.text{i}"] for i in range(n, n + 5)]
            self.assertEqual(en[0], "First batch")
            for part, end in [(zh, "分流 · "), (en, "Outputs · ")]:
                self.assertEqual(len(part), 5)
                self.assertTrue(all(line.startswith("→ ") and len(line) > 5 for line in part[1:4]))
                self.assertTrue(part[-1].startswith(end))
        rows = {r["id"]: r for r in everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])}
        for n, tick in enumerate([2460, 310, 410, 410, 410, 410, 610], 1):
            key = f"ch{n}_start" if n < 7 else "final_start"
            text = self.quests[key]["text"]
            zh = " ".join(text)
            en = " ".join(english.get(f"everlit.quest.{key}.text{i}", "") for i in range(len(text)))
            self.assertIn("估算", zh)
            self.assertIn("estimate", en)
            row = rows["kindling_blank_nexus_t2" if n == 2 else f"kindling_nexus_t{n}"]
            if n == 2:
                last = rows["kindling_nexus_t2"]
                self.assertEqual((last["duration"], last["eut"]), (200, 8))
                for version in (zh, en):
                    self.assertIn("200", version)
                    self.assertIn("8 EU/t", version)
                    self.assertIn("410", version)
            qty = int(row["outputs"][0].split("x ")[0])
            batches = 2 ** (n + 3) // qty
            capacity = 24000 // tick
            count = (batches + capacity - 1) // capacity
            if n > 1:
                self.assertEqual(tick, row["duration"] + 10)
                self.assertIn(f"{batches} 批用 {count} 台", zh)
                self.assertIn(f"{batches} batches", en)
            for version in (zh, en):
                self.assertIn(str(tick), version)
                self.assertIn(f"{count * row['eut'] if n > 1 else 0} EU/t", version)

    def test_added_marks_and_licence_copies(self):
        root = ci_inputs.ROOT
        marks = everlit_gen.read_csv(root / "design/sheets/loot.csv")
        rows = {r["id"]: r for r in everlit_gen.read_json(root / "design/sheets/recipes.json", [])}
        allquests = {q["key"]: q for _, q in everlit_quests.all_quests(self.book)}
        for n in range(1, 7):
            licence = f"everlit:hunt_license_ch{n}"
            originals = [r["item"] for r in marks[:20] if r["chapter"] == str(n)]
            first = rows[f"hunt_license_ch{n}"]
            self.assertCountEqual(first["ingredients"], originals + ["minecraft:paper"] +
                                  (["alexscaves:tectonic_shard"] if n == 4 else []))
            self.assertEqual(first.get("stage"), "everlit_volcano_hunt" if n == 4 else None)
            if n not in (3, 4, 5):
                self.assertNotIn(f"hunt_copy_ch{n}", rows)
                continue
            additional = [r["item"] for r in marks[20:] if r["chapter"] == str(n)]
            copy = rows[f"hunt_copy_ch{n}"]
            self.assertEqual(copy["ingredients"], [licence, "minecraft:paper"] + additional)
            self.assertEqual((copy["output"], copy["count"], copy["keep"]), (licence, 1, [licence]))
            card = allquests[f"expedition{n}_field_copy"]
            self.assertEqual(card["tasks"], [{"have": licence, "count": 2}])
            self.assertIn(f"expedition{n}_license", card["deps"])
            fields = [allquests[k] for k in card["deps"] if "_field_" in k]
            self.assertCountEqual([f["tasks"][0]["have"] for f in fields], additional)
            for q in fields + [card]:
                self.assertTrue(q["optional"])
                self.assertFalse(q.get("rewards"))
                self.assertFalse(any(q["key"] in x.get("deps", []) and not x.get("optional")
                                     for x in allquests.values()))

    def test_volcano_hunt(self):
        quests = self.quests
        hunt = quests["expedition4_volcano"]
        shard = quests["expedition4_shard"]
        atlas = quests["expedition4_atlas"]
        self.assertEqual(hunt["deps"], ["expedition4_intro"])
        self.assertEqual(hunt["tasks"][0]["advancement"], "everlit:expedition/volcano")
        self.assertEqual(shard["tasks"], [{"have": "alexscaves:tectonic_shard", "count": 1}])
        self.assertEqual(atlas["tasks"], hunt["tasks"] + shard["tasks"])
        self.assertTrue(atlas["optional"])
        self.assertFalse(atlas.get("rewards"))
        self.assertIn(atlas, self.pages["atlas1"]["quests"])
        for q in [hunt, shard, atlas]:
            self.assertEqual(reach.quest_chapter(q["key"]), 4)
        for q, dep in [(shard, hunt["key"]), (quests["expedition4_license"], shard["key"])]:
            self.assertIn(dep, q["deps"])
            self.assertEqual(everlit_quests._quest(q)["progression_mode"], "linear")
        self.assertFalse(any(r.get("stage") == "everlit_volcano_hunt"
                             for q in quests.values() for r in q.get("rewards", [])))
        for row in everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", []):
            if row["id"] == "hunt_license_ch4":
                self.assertIn('.stage("everlit_volcano_hunt")', everlit_gen.build_recipes([row]))
            else:
                self.assertNotIn("alexscaves:tectonic_shard", row.get("ingredients", []))
                self.assertNotEqual(row.get("stage"), "everlit_volcano_hunt")

    def test_dimension_atlas_criteria(self):
        import re
        root = ci_inputs.ROOT
        hooks = (root / "pack/kubejs/startup_scripts/everlit_forge_hooks.js").read_text(encoding="utf-8")
        gates = set(re.findall(r"'([^']+:[^']+)': 'everlit_lit_ch[1-5]'", hooks))
        pages = self.book["dimension_atlas"]
        self.assertEqual(len(pages), 18)
        # 旧城有自己的一章，不进地图集
        gates.discard("lostcities:lostcity")
        self.assertEqual({p["dimension"] for p in pages}, gates | {self.book["hive_dimension"]})
        registered = {kind: set(json.loads((root / "registry-snapshot" / (kind + ".json")).read_text())["ids"])
                      for kind in ("structures", "entity_types", "dimensions")}
        self.assertLessEqual(gates, registered["dimensions"])
        new_keys = set()
        for page in pages:
            dim = page["dimension"]
            quests = self.pages["travel_" + page["key"]]["quests"]
            expected = {x["key"]: x["id"] for kind in ("sites", "bosses") for x in page[kind]}
            self.assertEqual(len(quests), 2 + len(expected))
            for q in quests:
                new_keys.add(q["key"])
                self.assertTrue(q["optional"])
                self.assertFalse(q.get("rewards"))
                self.assertEqual(len(q["tasks"]), 1)
                path = q["tasks"][0]["advancement"]
                self.assertTrue(path.startswith(f"everlit:atlas/{page['key']}/"))
                key = path.split("/")[-1]
                adv = root / "pack/kubejs/data/everlit/advancements" / (path.split(":")[1] + ".json")
                condition = json.loads(adv.read_text())["criteria"]["survey"]
                c = condition["conditions"]
                if key == "leave":
                    self.assertEqual((condition["trigger"], c), ("minecraft:changed_dimension", {"from": dim}))
                    continue
                loc = c["player"][0]["predicate"]["location"]
                self.assertEqual(loc["dimension"], dim)
                if key.startswith("hunt_"):
                    self.assertEqual(condition["trigger"], "minecraft:player_killed_entity")
                    self.assertEqual(c["entity"], {"type": expected[key], "location": {"dimension": dim}})
                    self.assertIn(expected[key], registered["entity_types"])
                else:
                    self.assertEqual(condition["trigger"], "minecraft:location")
                    if key != "enter":
                        self.assertEqual(loc["structure"], expected[key])
                        self.assertIn(expected[key], registered["structures"])
        self.assertEqual(len(new_keys), 87)
        for q in self.quests.values():
            if q["key"] not in new_keys:
                self.assertFalse(new_keys.intersection(q.get("deps", [])))

    def test_saved_progress_baseline(self):
        before = json.loads(Path(__file__).with_name("quest_compat.json").read_text(encoding="utf-8"))
        self.assertEqual(sum(n for n, digest in before.values()), 1402)
        for page, (n, digest) in before.items():
            with self.subTest(page=page):
                original = copy.deepcopy(self.pages[page])
                if page in ("ch5", "ch6"):
                    end = next(q for q in original["quests"] if q["key"] == page + "_done")
                    self.assertEqual(end["deps"].pop(), page + "_dock_8")
                # Only the two chapter entries and six final deliveries gain linear gates.
                for q in original["quests"]:
                    restore_legacy_prices(page, q)
                    if q["key"] == "expedition4_license":
                        # 只投影掉新增的火山分支，原证任务的四个前置、ID 和奖励仍须吻合。
                        self.assertEqual(q["deps"].pop(), "expedition4_shard")
                    if q["key"] in ("ch6_start", "final_start") or q["key"].startswith("final_tribute_"):
                        self.assertTrue(q.pop("hide_until_deps_complete"))
                    if q["key"].startswith("final_tribute_"):
                        self.assertEqual(q["deps"].pop(), "ch6_done")
                    # 第二章加的建造路线只多给一种选法。去掉它，原三行、签收和留念须与旧档逐字吻合。
                    if q["key"] in ("ch2_project", "ch2_keepsake"):
                        self.assertEqual(q["deps"].pop(), "ch2_route_d3")
                    if q["key"] == "ch2_keepsake":
                        self.assertEqual(q.pop("min_deps"), 3)
                self.assertEqual(legacy_page(original, n), digest)

    def test_party_payouts(self):
        seen = set()
        for key, q in self.quests.items():
            for reward in everlit_quests._quest(q).get("rewards", []):
                shared = key.startswith("shop_") or reward.get("item", "").startswith(COIN) or reward.get("item") == SEAL
                self.assertEqual(reward.get("team_reward", False), shared, key)
                if shared:
                    self.assertNotIn(reward["id"], seen)
                    seen.add(reward["id"])
                    self.assertEqual(reward["type"], "item")
        self.assertGreaterEqual(len(seen), 119 + 271 + 48 + 13)
        for k in ("ch1_light", "final_light", "master_nexus_pack"):
            self.assertFalse(any(r.get("team_reward") for r in everlit_quests._quest(self.quests[k])["rewards"]))

        self.assertFalse(everlit_quests._quest(self.quests["builder_permit"])["rewards"][0].get("team_reward"))

    def test_currencies_and_seals(self):
        allowed = {COIN + g for g in reach.GUILDS}
        for key, q in self.quests.items():
            for entry in q["tasks"] + q.get("rewards", []):
                item = entry.get("item", entry.get("submit", ""))
                if item.startswith("everlit:guild_coin"):
                    self.assertIn(item, allowed, key)
            if key.startswith("shop_") and key != "shop_intro":
                self.assertIn(q["tasks"][0]["submit"], allowed, key)
            if key.startswith("master_") and not key.endswith("_desk"):
                self.assertEqual(q["tasks"][0]["submit"], COIN + key.split("_")[1])
        for guild in reach.GUILDS:
            finishes = {f"{guild}{n if n > 1 else ''}_kindling" for n in range(1, 8)}
            self.assertTrue(finishes <= self.quests.keys())
            for q in self.pages[guild]["quests"]:
                if q["key"] in GUILD_READING:
                    self.assertFalse(q.get("rewards"))
                    continue
                finish = q["key"] in finishes
                payout = [dict(item=COIN + guild, count=10 if finish else 1)]
                if finish:
                    payout.append(dict(item=SEAL, count=1))
                if q.get("repeatable"):
                    self.assertTrue(q["key"].endswith("_permit_reissue"))
                    payout = []
                self.assertEqual([r for r in q.get("rewards", []) if r.get("item") in allowed | {SEAL}],
                                 payout, q["key"])
        page = self.pages["challenge"]["quests"]
        goals = [q["key"] for q in page if q["key"] != "challenge_intro" and not q["key"].startswith("challenge_seal_")]
        self.assertEqual(45, len(goals))
        self.assertEqual(33, sum(not k.startswith(("challenge_race_", "challenge_strike_", "challenge_rate_")) for k in goals))
        for prefix, n in [("rate", 6), ("strike", 3), ("race", 3)]:
            tasks = [self.quests[k] for k in goals if k.startswith("challenge_" + prefix + "_")]
            self.assertEqual(n, len(tasks))
            for task in tasks:
                self.assertTrue(task["optional"])
                self.assertEqual(task["deps"], ["challenge_intro"])
                self.assertEqual(task["tasks"][0]["advancement"], "everlit:trial/" + task["key"][10:])
        for k in goals:
            rewards = [r["count"] for r in self.quests[k]["rewards"] if r.get("item") in allowed]
            self.assertEqual(len(rewards), 1)
            self.assertIn(rewards[0], (5, 10, 15, 20))
        for n in range(5, len(goals) + 1, 5):
            q = self.quests[f"challenge_seal_{n}"]
            self.assertCountEqual(q["deps"], goals)
            self.assertEqual(q["rewards"], [dict(item=SEAL, count=1)])
            obj = everlit_quests._quest(q)
            self.assertEqual(obj["progression_mode"], "linear")
            if n == len(goals):
                self.assertNotIn("min_required_dependencies", obj)
                self.assertEqual(len(obj["dependencies"]), 45)
            else:
                self.assertEqual(obj["min_required_dependencies"], n)
            self.assertFalse(obj.get("can_repeat"))
        recipes = (ci_inputs.ROOT / "design/sheets/recipes.json").read_text(encoding="utf-8")
        self.assertTrue(all(item not in recipes for item in allowed | {SEAL, "everlit:guild_coin"}))

    def test_station_ledger(self):
        sites = self.book["stations"]
        self.assertEqual(len(sites), 14)
        self.assertEqual(len({s["item"] for s in sites}), len(sites))
        dims, blocks, effects = (set(everlit_check._snapshot_ids(ci_inputs.ROOT, k))
                                 for k in ("dimensions", "blocks", "mob_effects"))
        for site in sites:
            key = site["key"]
            ch, kind = key.split("_")
            n = reach.quest_chapter(key)
            hall = kind == "hall"
            self.assertEqual(hall, site["tower"])
            self.assertIn(site["dim"], dims)
            self.assertIn(site["effect"], effects)
            self.assertEqual(len(set(site["fixtures"]) & blocks), 2)
            self.assertGreater(site["count"], 0)
            self.assertLessEqual(site["count"], 64)
            if hall:
                self.assertEqual(site["dim"], "minecraft:overworld")
            self.assertEqual(site["stage"], "everlit_lit_" + ch if hall else
                             (f"everlit_lit_ch{n-1}" if n > 1 else ""))
            first = 4 if hall else 0
            prev = ch + ("_post3" if hall else "_start")
            steps = []
            for j in range(first, first + 4):
                q = self.quests[key + str(j)]
                self.assertEqual(q["deps"], [prev])
                self.assertTrue(q["optional"] and q["hide_until_deps_complete"])
                steps.append(q["tasks"])
                prev = q["key"]
            self.assertEqual([t["have"] for t in steps[1]], site["fixtures"])
            self.assertEqual(steps[2], [{"have": site["item"], "count": site["count"]}])
            self.assertEqual(steps[3][0]["advancement"], "everlit:station/" + key)

    def test_night_shift_terms_and_upgrades(self):
        root = ci_inputs.ROOT / "design/sheets"
        for name in ("quests_en", "lang_extra"):
            self.assertNotIn("’", (root / (name + ".json")).read_text(encoding="utf-8"))
        self.assertNotIn("搅拌盆", (root / "quests.json").read_text(encoding="utf-8"))
        for desk in self.book["dispatch"]:
            base = "master_" + desk["guild"] + "_"
            self.assertIn("8000", self.quests[base + "desk"]["text"][0])
            self.assertIn("合计三枚", self.quests[base + "lead"]["text"][0])
            for skill in ("pack", "rest"):
                q = self.quests[base + skill]
                self.assertEqual(q["deps"], [base + "lead"])
                self.assertEqual(q["tasks"], [{"submit": COIN + desk["guild"], "count": 24},
                                              {"submit": SEAL, "count": 1}])
                self.assertEqual(q["rewards"][0]["stage"], "everlit_" + base + skill)

    def test_dispatch_budget(self):
        totals = {}
        for page in self.book["chapters"]:
            for q in page["quests"]:
                for reward in q.get("rewards", []):
                    if reward.get("item", "").startswith(COIN):
                        self.assertEqual(bool(q.get("repeatable")), page["key"] == "board")
                        name = page["key"]
                        totals[name] = totals.get(name, 0) + reward["count"]
        for g in reach.GUILDS:
            normal = sum(not q.get("repeatable") and q["key"] not in GUILD_READING for q in self.pages[g]["quests"])
            if g == "artisan":
                self.assertEqual(totals[g], 156)
            if g == "expedition":
                self.assertEqual(totals[g], 165)
            self.assertEqual(totals.pop(g), normal + 7 * 9)
        trial = {name: sum(reward["count"] for key, q in self.quests.items()
                           if key.startswith("challenge_" + name + "_")
                           for reward in q["rewards"] if reward.get("item", "").startswith(COIN))
                 for name in ("race", "rate", "strike")}
        self.assertEqual(trial, dict(race=45, rate=60, strike=15))
        self.assertEqual(totals["challenge"] - sum(trial.values()), 425)
        self.assertEqual(totals, dict(challenge=545, auto1=164, ch5=4, ch6=8, final=12, board=336))
        for desk in self.book["dispatch"]:
            guild = desk["guild"]
            prefix = "master_" + guild + "_"
            prices = {k: q["tasks"][0]["count"] for k, q in self.quests.items()
                      if k.startswith(prefix) and q["tasks"][0].get("submit") == COIN + guild}
            self.assertEqual(sum(prices.values()), 600)
            line = next(r["stage"][8:] for r in self.book["tower_work"]
                        if r["stage"].startswith("everlit_" + prefix) and r["level"] == 1)
            base = sum(prices[prefix + k] for k in ("pay", "choice", "aid", "lead")) + prices[line + "open"]
            self.assertEqual((base, base + prices[line + "trim"]), (80, 96))
            for n in range(1, 7):
                key = f"auto1_{guild}_24" if n == 1 else f"shift{n}_{guild}_stock"
                self.assertFalse(self.quests[key].get("rewards"))
                self.assertEqual(self.quests[key]["tasks"][0]["count"], 24 if n == 1 else 16 << (n - 1))

    def test_ore_sources(self):
        import subprocess
        subprocess.run(["node", "tools/ci/test_ore_sources.cjs"], cwd=ci_inputs.ROOT, check=True)

    def test_mineral_policy(self):
        root = ci_inputs.ROOT / "pack/kubejs/data"
        for mod, rules in (("thermal", ("ore_tin", "ore_lead", "ore_silver", "ore_nickel")),
                           ("immersiveengineering", ("lead", "silver", "uranium")),
                           ("bigreactors", ("yellorite", "yellorite_deepslate"))):
            for rule in rules:
                path = root / mod / "forge/biome_modifier" / (rule + ".json")
                self.assertEqual(json.loads(path.read_text(encoding="utf-8")), {"type": "forge:none"})

        # 冰与火的同一修改器也负责龙洞、龙巢等，不能整体设为 forge:none。
        silver = root / "everlit/forge/biome_modifier/remove_iceandfire_silver.json"
        self.assertEqual(json.loads(silver.read_text(encoding="utf-8")), {
            "type": "forge:remove_features", "biomes": "#minecraft:is_overworld",
            "features": "iceandfire:silver_ore", "steps": "underground_ores",
        })
        self.assertFalse((root / "iceandfire/forge/biome_modifier/iaf_features.json").exists())
        self.assertFalse((root / "iceandfire/tags/blocks/dragon_cave_uncommon_ores.json").exists())

        # D-68 还需要有可采的来源。锁定版中以下修改器都由模组提供，不应被包内数据覆盖。
        for mod, rules in (("mekanism", ("tin", "lead", "uranium", "osmium")),
                           ("immersiveengineering", ("nickel", "deep_nickel", "bauxite")),
                           ("occultism", ("add_ore_silver", "add_ore_silver_deepslate")),
                           ("create", ("zinc_ore",))):
            for rule in rules:
                path = root / mod / "forge/biome_modifier" / (rule + ".json")
                self.assertFalse(path.exists(), f"请复核保留矿源 {mod}:{rule} 的覆盖")

    def test_tin_to_first_boiler(self):
        for key, item, count in (("dust", "bronze_dust", 3), ("bronze", "bronze_ingot", 8),
                                 ("boiler", "lp_steam_solid_boiler", 1)):
            self.assertEqual(self.quests["nexus_" + key]["tasks"], [{"have": "gtceu:" + item, "count": count}])
        for lang, terms in (("zh_cn", ("4 份粗锡或 2 份粗锡石", "遇水回撤", "12 份铜粉", "4 份锡粉", "5 块青铜板")),
                            ("en_us", ("4 Raw Tin or 2 Raw Cassiterite", "tunnel floods", "12 copper dust", "4 tin dust", "five Bronze Plates"))):
            lines = everlit_lang(lang)
            guide = " ".join(v for k, v in lines.items() if k.startswith(
                ("everlit.quest.guide_gt_tin.", "everlit.quest.nexus_bronze.", "everlit.quest.nexus_boiler.")))
            for term in (*terms, "EMI", "−20", "94", "−32", "72"):
                self.assertIn(term, guide)

    def test_mod_guide_coverage(self):
        book = everlit_quests.load(ci_inputs.ROOT)
        cards = {q["key"]: q for c in book["chapters"] if c["key"].startswith("start_") for q in c["quests"]}
        self.assertTrue(cards)
        for card in cards.values():
            self.assertTrue(card["optional"])
            self.assertEqual(card["deps"], ["ch0_questbook"])
            self.assertEqual(card["tasks"], [{"check": True}])
            self.assertFalse(card.get("rewards"))
            self.assertRegex(card["text"][0], r"^第[1-6]章 · (工匠|枢机|营造|秘法|丰饶|远征)会$")
            self.assertGreaterEqual(len(card["text"]), 3)
        cited = {k for f in book["facts"] for k in f.get("quests", [])}
        self.assertGreaterEqual(len(cited.intersection(cards)), 11)
        index = ci_inputs.ROOT / "docs/MOD-GUIDES.md"
        if index.exists():
            md = index.read_text(encoding="utf-8")
            entries = re.findall(r"^[|] (.*?) [|] `([^`]+)` [|] .*? [|] `(start_[^`]+)` [|]$", md, re.M)
            unused = re.findall(r"^- `([^`]+)`$", md, re.M)
            self.assertCountEqual([slug for _, slug, _ in entries] + unused,
                                  [p.name[:-8] for p in (ci_inputs.ROOT / "pack/mods").glob("*.pw.toml")])
            self.assertEqual({key for _, _, key in entries}, set(cards))
            for name, _, key in entries:
                self.assertIn(name.replace(" & ", " and "), cards[key]["text"][1])

    def test_early_quest_handoffs_in_both_languages(self):
        hints = {
            "ch0_campfire.text0": (("背包里留一堆", "额外做一堆"), ("Keep one campfire", "make an extra")),
            "watch_camp.text1": (("额外做一堆", "留一堆用来制作火盆"), ("extra campfire", "for the brazier")),
            "ch0_iron.text4": (("露头", "阶梯", "通用机械"), ("exposed iron", "staircase", "Mekanism")),
            "nexus_dust.text0": (("锡石样本", "通用机械", "熔炉"), ("cassiterite", "Mekanism", "furnace")),
            "nexus_dust.text2": (("出四份", "按三份算"), ("show four", "Plan for three")),
            "nexus_bronze.text2": (("8 个锭", "10 个锭", "4 批"), ("Eight ingots", "ten ingots", "Four batches")),
            "nexus_boiler.text6": (("拿到背包", "枢机会入门", "都已登记", "再摆放"),
                                  ("Hold the boiler", "both", "Nexus Guild", "register it", "then place it")),
        }
        for i, lang in enumerate(("zh_cn", "en_us")):
            lines = everlit_lang(lang)
            for key, terms in hints.items():
                with self.subTest(language=lang, quest=key):
                    for term in terms[i]:
                        self.assertIn(term, lines["everlit.quest." + key])

    def test_current_status_counts(self):
        import status_counts
        source = ci_inputs.ROOT
        actual = status_counts.counts(source)
        sheet = everlit_quests.load(source)
        self.assertEqual(actual["pages"], len(sheet["chapters"]))
        self.assertEqual(actual["rendered"], len(list(everlit_quests.chapter_pages(sheet))))
        self.assertEqual(actual["quests"], len(list(everlit_quests.all_quests(sheet))))
        self.assertEqual(actual["files"], sum(s.startswith('file = "mods/') and s.endswith('.pw.toml"')
                         for s in (source / 'pack/index.toml').read_text().splitlines()))
        with tempfile.TemporaryDirectory() as temp, patch.object(status_counts, "counts", return_value=actual):
            root = Path(temp)
            (root / "docs").mkdir()
            self.assertFalse(status_counts.errors(root))  # 发布仓没有内部状态记录
            (root / "docs/PRODUCTION.md").touch()
            self.assertEqual(len(status_counts.errors(root)), len(status_counts.PAGES))
            line = status_counts.summary(actual) + status_counts.MARK
            for name in status_counts.PAGES:
                (root / name).write_text(line)
            self.assertFalse(status_counts.errors(root))
            for key in ("pages", "rendered", "quests", "files", "items", "projects", "main"):
                wrong = dict(actual)
                wrong[key] += 1
                (root / "README.md").write_text(status_counts.summary(wrong) + status_counts.MARK)
                self.assertEqual(len(everlit_check.rule_status_counts(root)), 1)
            (root / "README.md").write_text(line + "\n" + line)
            self.assertEqual(len(status_counts.errors(root)), 1)

    def test_field_tools_use_pinned_references(self):
        root = ci_inputs.ROOT
        rows = {r["slug"]: r for r in everlit_gen.read_csv(root / "design/sheets/mods.csv")}
        locked = json.loads((root / "design/mods.lock.json").read_text(encoding="utf-8"))
        for slug, project in (("exposure", 871755), ("redstone-pen", 461710)):
            path = "mods/" + slug + ".pw.toml"
            self.assertEqual([path], locked["cf:" + slug]["files"])
            meta = tomllib.loads((root / "pack" / path).read_text(encoding="utf-8"))
            self.assertEqual("both", meta["side"])
            self.assertEqual("metadata:curseforge", meta["download"]["mode"])
            self.assertEqual("cf", rows[slug]["source"])
            self.assertEqual({"project-id": project, "file-id": int(rows[slug]["pin"])},
                             meta["update"]["curseforge"])
        names = json.loads((root / "pack/kubejs/assets/redstonepen/lang/zh_cn.json").read_text(encoding="utf-8"))
        for control in ("basic_button", "basic_lever", "basic_pulse_button"):
            for suffix in ("", ".help"):
                self.assertRegex(names["block.redstonepen." + control + suffix], "[一-龥]")

    def test_emi_resolved_version_respects_pin(self):
        import csv
        with (ci_inputs.ROOT / "design/sheets/mods.csv").open(encoding="utf-8") as source:
            pin = next(r["pin"] for r in csv.DictReader(source) if r["slug"] == "emi")
        resolved = ci_inputs.ROOT / "pack/mods/emi.pw.toml"
        if pin and resolved.is_file():
            data = tomllib.loads(resolved.read_text(encoding="utf-8"))
            self.assertEqual(data["update"]["modrinth"]["version"], pin)
            self.assertIn("/versions/" + pin + "/", data["download"]["url"])


    def test_site_gates(self):
        sites = {s["key"]: s for s in self.book["inspections"]}
        self.assertEqual(set(sites), {str(n) + r for n in range(2, 7) for r in "ac"} | {"2d"})
        checks = [(key, t["advancement"]) for key, q in self.quests.items()
                  for t in q["tasks"] if t.get("advancement", "").startswith("everlit:quay/")]
        self.assertCountEqual(checks, [(f"ch{k[0]}_route_{k[1]}3", "everlit:quay/" + k) for k in sites])
        for k, s in sites.items():
            self.assertEqual(s["stage"], "everlit_lit_ch" + str(int(k[0]) - 1))
            self.assertEqual(len(set(s["fixtures"])), 2)
            q = self.quests[f"ch{k[0]}_route_{k[1]}3"]
            self.assertEqual(q["tasks"][-1]["advancement"], "everlit:quay/" + k)
            self.assertEqual(everlit_quests._quest(q)["progression_mode"], "linear")
        # 建造路线要真的搭出来。前两步备的料必须够铺末步的码头，各种样式都按标签算。
        self.assertEqual(["2d"], [k for k, s in sites.items() if "build" in s])
        build = dict(sites["2d"]["build"])
        have = {t["have"][1:]: t["count"] for step in "12"
                for t in self.quests["ch2_route_d" + step]["tasks"] if t["have"].startswith("#")}
        cut = have["minecraft:stairs"] + have["minecraft:slabs"] // 2
        self.assertGreaterEqual(have["minecraft:stone_bricks"] - cut, build["minecraft:stone_bricks"])
        for tag in ("minecraft:stairs", "minecraft:slabs", "minecraft:fences"):
            self.assertGreaterEqual(have[tag], build[tag])
        lang = json.loads((ci_inputs.ROOT / "design/sheets/lang_extra.json").read_text(encoding="utf-8"))
        text = "".join(self.quests["ch2_route_d3"]["text"])
        for tag, count in build.items():
            for locale in ("zh_cn", "en_us"):
                self.assertTrue(lang[locale]["everlit.quay.part." + tag.split(":")[1]])
            self.assertRegex(text, lang["zh_cn"]["everlit.quay.part." + tag.split(":")[1]] + f" {count} ")
        # 两个手艺条件不加材料：架在水上的台阶、灯柱用的栅栏和灯笼，都从前两步备的数里出。开工前的文字要写明。
        site = sites["2d"]
        slab, wet = site["over_water"]
        lantern, lamps, post = site["lamps"]
        self.assertLess(wet, build[slab])
        self.assertLessEqual(lamps * 2, build[post])
        self.assertIn({"have": lantern, "count": lamps}, self.quests["ch2_route_d2"]["tasks"])
        en = json.loads((ci_inputs.ROOT / "design/sheets/quests_en.json").read_text(encoding="utf-8"))
        for words, key in (((f"至少 {wet} 块", "正下方那一格必须是水"), "text1"), ((f"{lamps} 盏灯笼", "两格栅栏"), "text2")):
            for word in words:
                self.assertIn(word, self.quests["ch2_route_d3"]["text"][int(key[4:])])
            self.assertIn(str(wet if key == "text1" else lamps), en["everlit.quest.ch2_route_d3." + key])
        self.assertIn(f"{wet} 格水面", "".join(self.quests["ch2_route_d1"]["text"]))
        for part in ("over_water", "lamps"):
            for locale in ("zh_cn", "en_us"):
                self.assertTrue(lang[locale]["everlit.quay.part." + part])

    def test_build_route_avoids_combat_and_cooking(self):
        # 加这条路是给不想冒险、不想下厨的人。只用原版建材，不要科技机器、首领掉落、料理和魔法物品。
        site = next(s for s in self.book["inspections"] if s["key"] == "2d")
        needed = {t["have"] for step in "123" for t in self.quests["ch2_route_d" + step]["tasks"] if "have" in t}
        needed |= {*site["fixtures"], site["cargo"], *("#" + tag for tag, _ in site["build"])}
        self.assertEqual(needed, {
            "minecraft:stonecutter", "#minecraft:stone_bricks", "#minecraft:planks", "#minecraft:slabs",
            "#minecraft:stairs", "#minecraft:fences", "minecraft:lantern", "minecraft:hopper", "minecraft:stone_bricks"})

    def test_freight_and_loose_leaves(self):
        dimensions = set(everlit_check._snapshot_ids(ci_inputs.ROOT, "dimensions"))
        routes = self.book["freight"]
        self.assertEqual(len({r["item"] for r in routes}), 6)
        self.assertEqual(len(routes), 6)
        for route in routes:
            key = route["key"]
            self.assertIn(route["dim"], dimensions - {"minecraft:overworld"})
            n = reach.quest_chapter(key)
            self.assertEqual(route["stage"], f"everlit_lit_ch{n - 1}")
            self.assertEqual(self.quests[key + "_gather"]["tasks"],
                             [{"have": route["item"], "count": route["count"]}])
            prev = key + "_gather"
            for step in ("_load", "_land"):
                q = self.quests[key + step]
                self.assertTrue(q["optional"] and q["hide_until_deps_complete"])
                self.assertEqual(q["deps"], [prev])
                self.assertEqual(q["tasks"][0]["advancement"], "everlit:freight/" + q["key"])
                prev = q["key"]
        pages = self.book["leaves"]
        self.assertEqual(len(pages), 80)
        self.assertEqual(len({t["table"] for t in pages}), 80)
        self.assertEqual([t["item"] for t in pages], [f"everlit:leaf_{n}" for n in range(1, 81)])
        for i, leaf in enumerate(pages, 1):
            key = f"leaf_{i}"
            q = self.quests[key]
            self.assertEqual(q["tasks"], [{"have": leaf["item"], "count": 1}])
            self.assertRegex(leaf["table"], r"^[a-z0-9_]+:chests?/[a-z0-9_/]+$")
            if i > 18:
                self.assertTrue(q["optional"] and q["hide_until_deps_complete"])
                self.assertRegex(q["deps"][0], r"^ch[1-6]_start$")
                self.assertFalse(q.get("rewards"))
                self.assertTrue(q["text"][0])
        for q in self.quests.values():
            if q["key"] != "honor_archive":
                self.assertFalse(set(q.get("deps", [])) & {f"leaf_{i}" for i in range(19, 81)})
        self.assertCountEqual([t["item"] for t in pages[:18]],
                              [self.quests[key]["tasks"][0]["have"] for k in ("leaf_return","journal_end_0","journal_end_1") for key in self.quests[k]["deps"]])

    def test_trophy_sources_and_honor(self):
        items = everlit_gen.read_csv(ci_inputs.ROOT / "design/sheets/items.csv")
        marks = {r["id"] for r in items if r["family"] == "mark"}
        trophies = {r["id"] for r in items if r["family"] == "trophy" and r["kind"] == "block"}
        self.assertEqual((len(marks), len(trophies)), (28, 41))
        sources = {"trophy_" + k: f"ch{r['chapter']}_start"
                   for r in items if (k := r["id"]) in marks}
        sources.update({f"trophy_lit_{i}": f"ch{i}_light" if i < 7 else "final_light" for i in range(1, 8)})
        sources.update({"trophy_guild_" + g: g + "7_kindling" for g in reach.GUILDS})
        self.assertEqual(trophies, set(sources))
        folder = ci_inputs.ROOT / "pack/kubejs/assets/everlit/textures/block"
        self.assertEqual(len({(folder / (k + ".png")).read_bytes() for k in trophies}), 41)
        for k, dep in sources.items():
            q = self.quests[k]
            self.assertEqual(q["deps"], [dep])
            task = {"have": "everlit:" + k[7:], "count": 1} if k.startswith("trophy_mark_") else {"check": True}
            self.assertEqual(q["tasks"], [task])
            self.assertEqual(q["rewards"], [{"item": "everlit:" + k, "count": 1}])
            self.assertTrue(q["optional"] and not q.get("repeatable"))
            self.assertEqual(everlit_quests._quest(q)["progression_mode"], "linear")
        archive = self.quests["honor_archive"]
        self.assertCountEqual(archive["deps"], [f"leaf_{i}" for i in range(1, 81)])
        self.assertNotIn("min_deps", archive)
        self.assertEqual(archive["rewards"][0]["stage"], "everlit_title_archive")
        self.assertTrue(archive["optional"])
        self.assertEqual(everlit_quests._quest(archive)["progression_mode"], "linear")
        for g in reach.GUILDS:
            for price in (100, 300, 500):
                self.assertIn(f"/everlit_title buy {g} {price}", self.quests["honor_" + g]["text"])

    def test_final_gates_cannot_be_skipped(self):
        for k, previous in (("ch6_start", "ch5_done"), ("final_start", "ch6_done")):
            self.assertEqual(self.quests[k]["deps"], [previous])
            self.assertEqual(everlit_quests._quest(self.quests[k])["progression_mode"], "linear")
        end = self.quests["final_light"]
        self.assertNotIn("min_deps", end)
        self.assertEqual(len(set(end["deps"])), 6)
        for k in end["deps"]:
            q = self.quests[k]
            self.assertEqual(q["deps"], ["final_ignite", "ch6_done"])
            self.assertEqual(everlit_quests._quest(q)["progression_mode"], "linear")
            self.assertEqual(q["tasks"][0]["count"], 1024)

    def test_hive_round_trip(self):
        root = ci_inputs.ROOT / "pack/kubejs/data/everlit/advancements/hive"
        self.assertEqual(self.quests["hive_enter"]["deps"], ["ch0_wake"])
        self.assertEqual(self.quests["hive_leave"]["deps"], ["hive_enter"])
        for key, side in [("enter", "to"), ("leave", "from")]:
            q = self.quests["hive_" + key]
            self.assertTrue(q["optional"])
            self.assertEqual(q["tasks"][0]["advancement"], "everlit:hive/" + key)
            criterion = json.loads((root / (key + ".json")).read_text())["criteria"]["travel"]
            self.assertEqual(criterion, {"trigger": "minecraft:changed_dimension",
                                         "conditions": {side: "the_bumblezone:the_bumblezone"}})

    def test_station_fit_out(self):
        branches = {"beam": ("copycats:copycat_beam", 4, 2), "slab": ("copycats:copycat_slab", 2, 2),
                    "seat": ("interiors:red_chair", 2, 2), "rails": ("bellsandwhistles:andesite_grab_rails", 8, 3),
                    "steps": ("bellsandwhistles:brass_bogie_steps", 6, 3),
                    "gadget": ("buildinggadgets2:gadget_building", 1, 4)}
        for key, (item, count, tier) in branches.items():
            q = self.quests["platform_" + key]
            self.assertTrue(q["optional"])
            self.assertFalse(q.get("rewards"))
            self.assertEqual(q["tasks"], [{"have": item, "count": count}])
            self.assertIn(item, self.book["trace_only"])
            deps = self.quests["platform_beam"]["deps"] if key == "slab" else q["deps"]
            self.assertIn(f"ch{tier - 1}_light", deps)
        self.assertIn("platform_beam", self.quests["platform_slab"]["deps"])

    def test_rail_client_fixture(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(ci_inputs, "ROOT", Path(temp).resolve()):
            run = ci_inputs.ROOT / "run"
            out = run / "kubejs/exported/everlit"
            out.mkdir(parents=True)
            file = run / "options.txt"
            starter = b"lang:zh_cn\n"
            file.write_bytes(starter)
            with patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}):
                ci_inputs.configure_client_fixture(out)
                self.assertEqual(file.read_bytes(), starter)
                script = run / "kubejs/startup_scripts/zz_everlit_ci_screens.js"
                script.parent.mkdir()
                script.touch()
                ci_inputs.configure_client_fixture(ci_inputs.ROOT / "build/server/kubejs/exported/everlit")
                self.assertEqual(file.read_bytes(), starter)
                file.write_bytes(starter + b"renderDistance:12\n")
                ci_inputs.configure_client_fixture(out)
                self.assertEqual(file.read_bytes(), starter + b"renderDistance:12\n")
                file.write_bytes(starter)
                with patch.dict(os.environ, {"GITHUB_ACTIONS": "false"}):
                    ci_inputs.configure_client_fixture(out)
                    self.assertEqual(file.read_bytes(), starter)
                ci_inputs.configure_client_fixture(out)
                self.assertEqual(file.read_bytes(), starter + b"renderDistance:3\nsimulationDistance:5\nmaxFps:30\nmipmapLevels:0\n")
                fix = run / "config/modernfix-mixins.properties"
                self.assertEqual(fix.read_bytes(), b"mixin.perf.dynamic_resources=true\n")
                fix.write_bytes(b"mixin.perf.dynamic_resources=false\n")
                file.write_bytes(starter)
                ci_inputs.configure_client_fixture(out)
                self.assertEqual(fix.read_bytes(), b"mixin.perf.dynamic_resources=false\n")
                fix.unlink()
                file.write_bytes(starter)
                with patch.dict(os.environ, {"GITHUB_ACTIONS": "false"}):
                    ci_inputs.configure_client_fixture(out)
                    self.assertFalse(fix.exists())
                file.write_bytes(starter + b"renderDistance:12\n")
                ci_inputs.configure_client_fixture(out)
                self.assertFalse(fix.exists())

    def test_client_player_profile(self):
        """client_profile.txt 写着 player 时，测试实例不缩视距，也不补 ModernFix 设置。"""
        with tempfile.TemporaryDirectory() as temp, patch.object(ci_inputs, "ROOT", Path(temp).resolve()):
            run = ci_inputs.ROOT / "run"
            out = run / "kubejs/exported/everlit"
            out.mkdir(parents=True)
            script = run / "kubejs/startup_scripts/zz_everlit_ci_screens.js"
            script.parent.mkdir()
            script.touch()
            options = run / "options.txt"
            fix = run / "config/modernfix-mixins.properties"
            profile = ci_inputs.ROOT / "tools/ci/client_profile.txt"
            profile.parent.mkdir(parents=True)
            with patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}):
                profile.write_text("player\n")
                options.write_bytes(b"lang:zh_cn\n")
                ci_inputs.configure_client_fixture(out)
                self.assertEqual(options.read_bytes(), b"lang:zh_cn\n")
                self.assertFalse(fix.exists())
                profile.write_text("fixture\n")
                ci_inputs.configure_client_fixture(out)
                self.assertIn(b"renderDistance:3", options.read_bytes())
                self.assertTrue(fix.exists())

    def test_pack_ships_dynamic_resources(self):
        """整合包自带的 ModernFix 设置里要有模型按需加载，而且这个文件不标 preserve：升级时要能送到已有的实例里。"""
        import tomllib
        text = (ci_inputs.ROOT / "pack/config/modernfix-mixins.properties").read_text(encoding="utf-8")
        lines = [line.strip() for line in text.splitlines() if line.strip() and not line.startswith("#")]
        self.assertEqual(lines, ["mixin.perf.dynamic_resources=true"])
        index = tomllib.loads((ci_inputs.ROOT / "pack/index.toml").read_text(encoding="utf-8"))
        entry = [e for e in index["files"] if e["file"] == "config/modernfix-mixins.properties"]
        self.assertEqual(len(entry), 1)
        self.assertIsNot(entry[0].get("preserve"), True)

    def test_quest_lines_miss_other_quests(self):
        """按实际显示页检查所有可见连线，包括横排和擦过非端点图标的斜线。"""
        for page in everlit_quests.chapter_pages(self.book):
            with self.subTest(page=page["key"]):
                self.lines_miss(page)

    def test_shop_shelves(self):
        """四排散货与五排出口件保持分区，散货不能靠关掉线来通过检查。"""
        shop = self.pages["shop"]["quests"]
        goods = [q for q in shop if q["key"] != "shop_intro" and not q["key"].startswith("shop_export_")]
        exports = [q for q in shop if q["key"].startswith("shop_export_")]
        self.assertEqual(len(goods), 25)
        self.assertTrue(all(q.get("hide_dependency_lines") for q in exports))
        rows = []
        for tier, count in enumerate((9, 7, 6, 3), start=1):
            row = [q for q in goods if f"ch{tier}_light" in q["deps"]]
            self.assertEqual(len(row), count)
            self.assertTrue(all("shop_intro" in q["deps"] and not q.get("hide_dependency_lines") for q in row))
            self.assertEqual(len({q["pos"][1] for q in row}), 1)
            self.assertTrue(all(a["pos"][0] < b["pos"][0] for a, b in zip(row, row[1:])))
            rows.append(row[0]["pos"][1])
        rows.extend(sorted({q["pos"][1] for q in exports}))
        self.assertEqual(len(rows), 9)
        self.assertTrue(all(a < b for a, b in zip(rows, rows[1:])))

    def lines_miss(self, page):
        radii = {q["key"]: q.get("size", 1) / 2 for q in page["quests"]}
        spots = {q["key"]: q["pos"] for q in page["quests"]}
        for quest in page["quests"]:
            if quest.get("hide_dependency_lines"):
                continue
            for dep in quest.get("deps", []):
                if dep not in spots:
                    continue
                (ax, ay), (bx, by) = spots[dep], quest["pos"]
                for key, (x, y) in spots.items():
                    if key in (dep, quest["key"]):
                        continue
                    t = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)
                    if 0 < t < 1:
                        away = ((ax + t * (bx - ax) - x) ** 2 + (ay + t * (by - ay) - y) ** 2) ** 0.5
                        with self.subTest(edge=(dep, quest["key"]), card=key):
                            self.assertGreater(away, radii[key])

    def test_visible_dlc_routes(self):
        """守夜和旧城保留所有线，水平线也不能穿过其他卡片。"""
        for name in ("vigil", "oldtown"):
            with self.subTest(page=name):
                page = self.pages[name]
                self.lines_miss(page)
                points = {q["key"]: q["pos"] for q in page["quests"]}
                self.assertFalse(any(q.get("hide_dependency_lines") for q in page["quests"]))
                edges = [(dep, q["key"]) for q in page["quests"] for dep in q["deps"] if dep in points]

                def side(a, b, c):
                    (x, y), (u, v), (w, z) = points[a], points[b], points[c]
                    return (u - x) * (z - y) - (v - y) * (w - x)

                for (a, b), (c, d) in combinations(edges, 2):
                    with self.subTest(pair=(a, b, c, d)):
                        self.assertFalse(side(a, b, c) * side(a, b, d) < 0 and side(c, d, a) * side(c, d, b) < 0)
                for a, b in combinations(points, 2):
                    with self.subTest(cards=(a, b)):
                        self.assertGreaterEqual(math.dist(points[a], points[b]), 1.2)

    def test_quest_text_lines(self):
        """中文正文的换行：数字和量词不分家，标点不放行首，英文词不拆开，每行放得进任务面板。"""
        wrap, width = everlit_quests.wrap_zh, everlit_quests.text_width
        self.assertEqual(width("锅炉 MV，·I"), 9 * 3 + 4 + 12 + 2 + 4)
        self.assertEqual(wrap("21 种设备或部件要用第二章工艺核心。只选本队要用的。"), "21 种设备或部件要用第二章工艺核心。只选本\n队要用的。")
        self.assertEqual(wrap("四、电压升到 MV。GregTech 这一步要先搭电力高炉炼铝。"),
                         "四、电压升到 MV。GregTech 这一步要先搭电\n力高炉炼铝。")
        self.assertEqual(wrap("短的一行 24 个。"), "短的一行 24 个。")
        self.assertEqual(wrap("第一层：二十五格铺满二档外壳，一条边正中间换。"), "第一层：二十五格铺满二档外壳，一条边正\n中间换。")
        for ref in ("github.com/TaoXiaoBai/everlit-releases/issues",
                    "create_connected:crafting/kinetics/fluid_vessel。",
                    "moredelight:diced_potatoes_with_egg_and_tomato。"):
            parts = wrap(ref).split("\n")
            self.assertGreater(len(parts), 1)
            self.assertEqual("".join(parts), ref)
            self.assertTrue(all(line[-1] in ":/_-" for line in parts[:-1]))
            self.assertTrue(all(width(line) <= 194 for line in parts))
        self.assertEqual(wrap("minecraft:iron_ingot"), "minecraft:iron_ingot")
        wrapped = 0
        for quest in self.quests.values():
            for text in filter(str.strip, quest.get("text", [])):
                lines = wrap(text).split("\n")
                wrapped += len(lines) > 1
                for index, line in enumerate(lines):
                    self.assertTrue(line.strip(), text)
                    self.assertLessEqual(width(line), 194, (text, line))
                    if index:
                        self.assertNotIn(line[0], "，。、；：！？）」』》”· ", text)
                        self.assertNotRegex(lines[index - 1], r"\d$" if not line[0].isascii() else "$^", text)
        self.assertGreater(wrapped, 5000)

    def test_login_names_fit(self):
        """四万多个物品的名单超过原版 1 MiB 的单包上限。少了这个模组或这份配置，谁都进不了独立服务器。"""
        import tomllib
        root = ci_inputs.ROOT / "pack"
        mod = tomllib.loads((root / "mods/packet-fixer.pw.toml").read_text(encoding="utf-8"))
        self.assertEqual(mod["side"], "both")
        rows = dict(line.split("=", 1) for line in (root / "config/packetfixer.properties").read_text(encoding="utf-8").splitlines()
                    if line and not line.startswith("#"))
        self.assertEqual(rows["allSizesUnlimited"], "false")
        self.assertEqual(int(rows["packetSize"]), 8 * 1024 * 1024)
        self.assertEqual((rows["varInt21"], rows["varInt"], rows["varLong"]), ("3", "5", "10"))
        # 其余上限和原版一样。只有时限不是：登录总时长 600 刻变 2,400 刻，心跳 15 秒变 120 秒，一个数同时管两处，拆不开（D-99）
        self.assertEqual((int(rows["nbtMaxSize"]), int(rows["stringSize"]), int(rows["chunkPacketData"])), (2097152, 32767, 2097152))
        self.assertEqual((rows["forceUnlimitedNbtEnabled"], rows["timeout"], int(rows["decoderSize"])), ("false", "120", 8388608))

    def test_main_menu_assets(self):
        """主菜单：冰与火自带的菜单关掉，原版菜单的贴图由本包顶替，尺寸和原版画的区域对得上。"""
        import struct
        import tomllib
        root = ci_inputs.ROOT / "pack"
        config = tomllib.loads((root / "config/iceandfire-client.toml").read_text(encoding="utf-8"))
        self.assertIs(config["general"]["Custom main menu"], False)
        title = root / "kubejs/assets/minecraft/textures/gui/title"

        def size(path):
            head = path.read_bytes()[:24]
            self.assertEqual(head[:8], b"\x89PNG\r\n\x1a\n")
            return struct.unpack(">II", head[16:24])

        for index in range(6):
            self.assertEqual(size(title / "background" / f"panorama_{index}.png"), (1024, 1024))
        # 原版按 256×64 和 128×16 的比例取图，放大四倍
        self.assertEqual(size(title / "minecraft.png"), (1024, 256))
        self.assertEqual(size(title / "edition.png"), (512, 64))
        splashes = (root / "kubejs/assets/minecraft/texts/splashes.txt").read_text(encoding="utf-8").splitlines()
        self.assertGreaterEqual(len(splashes), 8)
        self.assertTrue(all(line.strip() and len(line) <= 40 for line in splashes))

    def test_main_menu_check_needs_evidence(self):
        """主菜单判定：没有界面记录、记录到别的菜单，都不算通过；只有实际看到原版主菜单才算。"""
        import inspect_client
        vanilla = inspect_client.VANILLA_MENU
        self.assertFalse(inspect_client.menu_check([])[0])
        self.assertFalse(inspect_client.menu_check(["null -> some.mod.LoadingScreen"])[0])
        self.assertFalse(inspect_client.menu_check(
            ["null -> com.github.alexthe666.iceandfire.client.gui.IceAndFireMainMenu"])[0])
        self.assertFalse(inspect_client.menu_check(
            [f"null -> {vanilla}", f"{vanilla} -> com.github.alexthe666.iceandfire.client.gui.IceAndFireMainMenu"])[0])
        self.assertTrue(inspect_client.menu_check(
            [f"null -> {vanilla}", f"{vanilla} -> net.minecraft.client.gui.screens.worldselection.SelectWorldScreen"])[0])

    def test_client_profile_not_left_on_player(self):
        """量内存和截图用的开关不能留在主干上：留着的话每一轮都不再测功能。"""
        profile = ci_inputs.ROOT / "tools/ci/client_profile.txt"
        self.assertFalse(profile.is_file() and profile.read_text().strip() in ("player", "tour"))

    def test_tour_replaces_selftest_only_on_request(self):
        """写着 tour 才换成截图脚本，而且只动测试机上的临时目录。"""
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            out = root / "run/kubejs/exported/everlit"
            out.mkdir(parents=True)
            screens = root / "run/kubejs/startup_scripts/zz_everlit_ci_screens.js"
            player = root / "run/kubejs/server_scripts/zz_everlit_ci_playertest.js"
            for path in (screens, player):
                path.parent.mkdir(parents=True)
                path.touch()
            (root / "tools/ci").mkdir(parents=True)
            names = ["everlit_ci_tour.js", "everlit_ci_tour_client.js", "everlit_ci_tour_server.js"]
            for name in names:
                (root / "tools/ci" / name).write_bytes((ci_inputs.ROOT / "tools/ci" / name).read_bytes())
            profile = root / "tools/ci/client_profile.txt"
            with patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}):
                self.assertFalse(ci_inputs.install_tour(root, out))
                profile.write_text("player\n")
                self.assertFalse(ci_inputs.install_tour(root, out))
                self.assertTrue(screens.exists() and player.exists())
                profile.write_text("tour\n")
                with patch.dict(os.environ, {"GITHUB_ACTIONS": "false"}):
                    self.assertFalse(ci_inputs.install_tour(root, out))
                self.assertTrue(ci_inputs.install_tour(root, out))
            self.assertFalse(screens.exists() or player.exists())
            self.assertEqual(sorted(p.name for p in (root / "run/kubejs").glob("*_scripts/*")), ["zz_" + n for n in names])

    def test_flawless_encounters(self):
        import subprocess
        path = ci_inputs.ROOT / "tools/ci/test_flawless.cjs"
        events = json.loads(subprocess.check_output(["node", str(path)], cwd=ci_inputs.ROOT))
        for mob, goal in (("wither", "wither"), ("elder_guardian", "guardian"), ("warden", "warden")):
            cases = events["minecraft:" + mob]
            award = "/flawless_" + goal
            self.assertEqual(cases["clean"], ["a" + award])
            self.assertEqual(cases["hurt"], [])
            self.assertEqual(cases["first"], [])
            self.assertEqual(cases["team"], ["b" + award])
            self.assertEqual(cases["blocked"], ["a" + award])
            self.assertEqual(cases["rejoin"], [])
            quest = self.quests["flawless_" + goal]
            self.assertEqual(quest["tasks"][0]["advancement"], "everlit:trial" + award)
            self.assertTrue(quest["optional"])
            self.assertFalse(quest.get("rewards"))

    def test_menu_timing(self):
        start = "[20Dec2026 23:59:12.999] [main/INFO] [Launcher/]: ModLauncher running: args"
        log = "[00:02:12] [KubeJS/]: [everlit-ci] screen: 无 -> "
        vanilla = log + "net.minecraft.client.gui.screens.TitleScreen"
        ice = log.replace("02:12", "02:13") + "com.github.alexthe666.iceandfire.client.gui.IceAndFireMainMenu"
        other = log + "net.minecraft.client.gui.screens.ConfirmScreen"
        self.assertEqual(inspect_client.menu_timing([start, other, vanilla, ice]), ("记录", "180 秒，告警线 180 秒"))
        self.assertEqual(inspect_client.menu_timing([start, ice]), ("**告警**", "181 秒，告警线 180 秒"))
        for lines in ([], [vanilla, start], [start, other], [start, vanilla + " -> 无"]):
            self.assertIn("无法计时", inspect_client.menu_timing(lines)[1])

    def test_recipe_yield_claims(self):
        data = json.loads(Path("design/sheets/quests.json").read_text())
        recipes = json.loads(Path("design/sheets/recipes.json").read_text())
        lookup = {q["key"]: q for _, q in everlit_quests.all_quests(data)}
        self.assertEqual(everlit_quests.validate_yields(data, recipes), [])
        for key, before, after in (
            ("ch5_arcane_first", "火种胚一次合成出十六个", "最后一步每做一次出十六个"),
            ("arcane2_kindling", "一次只出两个", "一次只出四个"),
            ("harvest5_kindling", "多出四个", "多出五个"),
            ("artisan3_invar", "出三个殷钢锭", "出两个殷钢锭"),
            ("ch3_arcane_first", "得到 1 个", "得到 4 个"),
        ):
            original = lookup[key]["text"]
            lookup[key]["text"] = [x.replace(before, after) for x in original]
            self.assertIn(key, str(everlit_quests.validate_yields(data, recipes)))
            lookup[key]["text"] = original
        for recipe in recipes:
            if recipe["id"] == "kindling_nexus_t5":
                recipe["outputs"] = ["8x everlit:kindling_nexus_t5"]
                break
        self.assertIn("ch5_nexus_first", str(everlit_quests.validate_yields(data, recipes)))
        new = {"chapters": [{"quests": [{"key": "new", "text": ["工作台一次出三块。"]}]}]}
        self.assertIn("Q-09", str(everlit_quests.validate_yields(new, [])))
        new["chapters"][0]["quests"][0]["text"] = ["分出两个作备用，留出一格。"]
        self.assertEqual(everlit_quests.validate_yields(new, []), [])

    def test_mod_recipe_batch(self):
        fact = {"output": "a:ingot", "batch_count": 3, "batch_tags": {"iron": 2, "nickel": 1}}
        sample = {"result": [{"item": "a:ingot", "count": 3}],
                  "ingredients": [{"value": [{"tag": "iron"}, {"tag": "dust"}], "count": 2},
                                  {"tag": "nickel"}]}
        self.assertTrue(verify_boot.batch_matches(sample, fact))
        for prop in ({"chance": 0.5}, {"count": 1}, {"item": "b:ingot"}):
            other = copy.deepcopy(sample)
            other["result"][0].update(prop)
            self.assertFalse(verify_boot.batch_matches(other, fact))
        sample["ingredients"][0]["count"] = 1
        self.assertFalse(verify_boot.batch_matches(sample, fact))

    def test_river_kitchen(self):
        path = ci_inputs.ROOT / "pack/kubejs/data/everlit/advancements/harvest/river_catch.json"
        catch = json.loads(path.read_text())["criteria"]["catch"]
        self.assertEqual(catch["trigger"], "minecraft:fishing_rod_hooked")
        self.assertEqual(set(catch["conditions"]["item"]["items"]),
                         {"aquaculture:bluegill", "aquaculture:smallmouth_bass", "aquaculture:brown_trout"})
        self.assertEqual(self.quests["river_catch"]["tasks"][0]["advancement"], "everlit:harvest/river_catch")
        self.assertEqual(self.quests["river_meal"]["tasks"], [{"have": "aquaculture:fish_fillet_cooked", "count": 4}])
        for key, prereq in {"rod": "ch1_light", "catch": "river_rod", "knife": "river_catch", "meal": "river_knife",
                            "cellar": "ch2_light", "kitchen": "ch3_light"}.items():
            q = self.quests["river_" + key]
            self.assertIn(prereq, q["deps"])
            self.assertTrue(q["optional"])
            self.assertFalse(q.get("rewards"))

    def test_rail_manifests(self):
        root = ci_inputs.ROOT
        routes = self.book["rail_freight"]
        self.assertEqual([r["key"] for r in routes], ["supply", "heavy"])
        for r, chapter, task in zip(routes, (1, 3), ("rail_load", "rail_machinery")):
            self.assertEqual(r["stage"], f"everlit_lit_ch{chapter}")
            self.assertEqual([[t["have"], t["count"]] for t in self.quests[task]["tasks"]], r["cargo"])
            proof = self.quests["rail_" + r["key"]]
            self.assertEqual(proof["deps"], [task])
            self.assertEqual(proof["tasks"][0]["advancement"], "everlit:rail/" + r["key"])
            self.assertFalse(proof.get("repeatable"))
        self.assertTrue(all(q["optional"] for q in self.pages["rail"]["quests"]))
        self.assertFalse(any(d.startswith("rail_") for c in self.pages.values() if c["group"] == "main"
                             for q in c["quests"] for d in q.get("deps", [])))
        pins = {r["slug"]: r["pin"] for r in everlit_gen.read_csv(root / "design/sheets/mods.csv")}
        for slug in ("create-steam-n-rails", "create-ore-excavation", "create-diesel-generators",
                     "create-new-age", "create-big-cannons", "ritchies-projectile-library"):
            meta = tomllib.loads((root / "pack/mods" / (slug + ".pw.toml")).read_text())
            self.assertEqual(str(meta["update"]["curseforge"]["file-id"]), pins[slug])

    def test_rail_recipe_gates(self):
        root = ci_inputs.ROOT
        sheets = root / "design/sheets"
        expected = {
            2: {"railways:semaphore", "railways:track_coupler"},
            3: {"createoreexcavation:" + k for k in ("vein_finder", "vein_atlas", "sample_drill",
                                                    "drilling_machine", "extractor")} | {"create_new_age:generator_coil"},
            4: {"createdieselgenerators:diesel_engine", "createdieselgenerators:huge_diesel_engine",
                "createbigcannons:cannon_mount"},
        }
        anchors = {v["item"]: int(v["chapter"]) for v in everlit_gen.read_csv(sheets / "homing.csv")
                   if v["category"] == "锚点件"}
        recipes = json.loads((sheets / "recipes.json").read_text())
        runs = {r["id"]: r for r in ci_inputs.machine_runs(recipes)}
        facts = {(f["output"], i) for f in self.book["facts"] for i in f.get("input_any", [])}
        for tier, items in expected.items():
            core = f"everlit:tech_core_ch{tier - 1}"
            for item in items:
                self.assertEqual(anchors[item], tier)
                row, = [r for r in recipes if r.get("output") == item]
                self.assertIn((item, core), facts)
                self.assertEqual(len(row["replaces"]), 1)
                self.assertEqual(row["replaces"][0].split(":")[0], item.split(":")[0])
                if row["type"] == "shaped":
                    grid = ci_inputs._grid(row)
                    self.assertEqual(row["count"], 4 if item == "railways:semaphore" else 1)
                else:
                    run = runs[row["id"]]
                    grid = run["grid"]
                    self.assertEqual(run["kind"], "create:mechanical_crafting")
                    self.assertEqual(len(grid), 9 if item.endswith(":sample_drill") else 25)
                    self.assertNotIn("", grid)
                    self.assertEqual(run["outputs"], [[item, 1]])
                self.assertEqual(grid.count(core), 1)
                self.assertEqual(sum(i.startswith("everlit:tech_core_") for i in grid), 1)

    def test_rail_veins_and_cargo(self):
        root = ci_inputs.ROOT
        rail = json.loads((root / "design/sheets/rail_recipes.json").read_text())
        self.assertEqual(set(rail["veins"]), {"coal", "iron", "copper", "zinc"})
        self.assertCountEqual(rail["closed"], ["diamond", "emerald", "glowstone", "gold", "hardened_diamond",
                                                "lapis", "nether_gold", "netherite", "quartz", "redstone"])
        for ore, vein in rail["veins"].items():
            path = root / f"pack/kubejs/data/createoreexcavation/recipes/ore_vein_type/{ore}.json"
            self.assertEqual(vein, json.loads(path.read_text()))
            self.assertEqual(vein["type"], "createoreexcavation:vein")
            self.assertIs(vein["alwaysFinite"], True)
            self.assertNotIn("neverFinite", vein)
            self.assertGreater(vein["amountMin"], 0)
            self.assertGreaterEqual(vein["amountMax"], vein["amountMin"])
        blocked = set(rail["disabled"])
        self.assertEqual(len(blocked), 101)
        self.assertIn("enderio:smelting/createbigcannons/hardened_nitro", blocked)
        for name in ("log_cannon_chamber", "ap_shell", "he_shell", "powder_charge", "cannon_drill",
                     "cutting/large_cast_mould", "sequenced_assembly/pressing_big_cartridge"):
            self.assertIn("createbigcannons:" + name, blocked)
        self.assertNotIn("createbigcannons:mixing/alloy_steel", blocked)
        configs = root / "pack/defaultconfigs"
        mining = tomllib.loads((configs / "createoreexcavation-server.toml").read_text())
        artillery = tomllib.loads((configs / "createbigcannons-server.toml").read_text())
        self.assertIs(mining["defaultInfinite"], False)
        self.assertEqual(artillery["munitions"]["damageRestriction"], "NO_DAMAGE")
        self.assertEqual(artillery["failure"]["failureExplosionPower"], 0)

    def test_registry_snapshot_includes_workshops(self):
        root = ci_inputs.ROOT / "registry-snapshot"
        mods = json.loads((root / "mods.json").read_text())
        items = json.loads((root / "items.json").read_text())
        self.assertEqual(items["count"], len(set(items["ids"])))
        spaces = {item.split(":")[0] for item in items["ids"]}
        for mod in ("laserio iceandfire exposure createoreexcavation railways redstonepen aquaculture "
                    "relics aquamirae alexscaves the_bumblezone powah bigreactors draconicevolution "
                    "computercraft copycats l2hostility rechiseled modularrouters").split():
            with self.subTest(mod=mod):
                self.assertIn(mod, mods)
                self.assertIn(mod, spaces)

    def test_workshop_inputs(self):
        root = ci_inputs.ROOT
        added = json.loads((root / "design/sheets/workshop_items.json").read_text())
        base = set(json.loads((root / "registry-snapshot/items.json").read_text())["ids"])
        wanted = {v for _, v in everlit_quests.item_refs(self.book) if not v.startswith(("#", "everlit:"))}
        # 货场还有未让玩家逐件登记的替代机型和活塞，也要核对真实注册与配方。
        for row in json.loads((root / "design/sheets/recipes.json").read_text()):
            if row["id"].startswith("home_rail_"):
                wanted.add(row["output"])
                wanted.update(v for v in everlit_check._recipe_refs(row) if not v.startswith(("#", "everlit:")))
        self.assertEqual(added, sorted(wanted - base))
        # 工匠花纹在凿子界面选择。整鱼另按实装钓鱼表逐条验证。
        patterns = {"rechiseled:" + k for k in ("iron_block_sheets", "oak_planks_mosaic", "stone_tiles")}
        traced = set(self.book["trace_only"]) | {f["output"] for f in self.book["facts"]}
        collection = json.loads((root / "design/sheets/collections.json").read_text())
        fish = {r["tasks"][0]["have"] for r in self.pages["fishes"]["quests"]}
        self.assertEqual(fish, set(collection["fish"]))
        self.assertEqual(len(fish), 29)
        self.assertTrue(all(x.startswith("aquaculture:") for x in fish))
        drops = {d["item"] for d in self.book["drops"] if d.get("entity") == "alexscaves:luxtructosaurus"}
        self.assertEqual(drops, {"alexscaves:tectonic_shard"})
        # 快照刷新后，补充表会清空。用任务和货场的实际输入找工坊物品，
        # 仍要逐一验证来源。热力另有手工作品和归位机器，共用 thermal 命名空间。
        sheets = root / "design/sheets"
        machines = {v[1] for v in everlit_gen.machine_tiers(sheets).values()}
        machines.update(v[1] for v in everlit_gen.capability_gates(sheets).values())
        machine_added = json.loads((sheets / "machine_items.json").read_text())
        self.assertEqual(machine_added, sorted(machines - base))
        workshop_mods = set((
            "advanced_ae ae2wtlib alexscaves appmek aquaculture aquamirae bellsandwhistles "
            "bigreactors botanicalmachinery buildinggadgets2 computercraft copycats create_central_kitchen "
            "create_new_age createbigcannons createdieselgenerators createoreexcavation draconicevolution "
            "exposure interiors laserio modularrouters nethervinery oceansdelight powah railways rechiseled "
            "redstonepen the_bumblezone thermal"
        ).split())
        workshop = {item for item in wanted if item.split(":")[0] in workshop_mods}
        bench = {q["bench"]["output"] for q in self.quests.values() if "bench" in q}
        thermal = {item for item in machines | bench if item.startswith("thermal:")}
        self.assertEqual(((workshop - thermal) | set(added)) - traced - fish - drops, patterns)
        self.assertTrue((fish | drops | patterns) <= wanted)
        self.assertFalse((fish | drops | patterns) - base - set(added))
        self.assertIn("rechiseled:chisel", traced)
        files = [tomllib.loads(p.read_text())["filename"].casefold() for p in (root / "pack/mods").glob("*.pw.toml")]
        self.assertEqual(len(files), len(set(files)), "同一 JAR 不能由两个平台重复引入")
        recipes = json.loads((root / "design/sheets/recipes.json").read_text())
        altar = next(r for r in recipes if "botanicalmachinery:runic_altar" in r.get("replaces", []))
        self.assertEqual(altar["output"], "botania:runic_altar")
        self.assertTrue({"#everlit:kindling_t1", "everlit:tech_core_ch1", "botanicalmachinery:mana_emerald"}
                        <= set(altar["key"].values()))

    def test_material_routes(self):
        runs = ci_inputs.machine_runs([])
        self.assertEqual(36, len(runs))
        by_id = {r["id"]: r for r in runs}
        self.assertEqual(len(runs), len(by_id))
        self.assertEqual(['minecraft:smooth_quartz'], [r['id'] for r in runs if r['kind'] == 'minecraft:smelting'])
        self.assertEqual(31, sum(r["kind"] == "gtceu" for r in runs))
        self.assertEqual(3, sum(r["kind"] == "pneumaticcraft:pressure_chamber" for r in runs))
        products = set()
        consumed = set()
        for run in runs:
            ins = {i for i, n in run["inputs"]} | {"fluid/" + i for i, n in run.get("fluids", [])}
            outs = {i for i, n in run["outputs"]}
            self.assertTrue(outs)
            self.assertTrue(all(n > 0 for i, n in run["outputs"]))
            self.assertFalse((ins & outs) - {"minecraft:bucket"})
            products.update(outs)
            consumed.update(ins)
        for item in "sulfuric_naphtha naphtha severely_steam_cracked_naphtha ethylene polyethylene".split():
            self.assertIn("fluid/gtceu:" + item, products & consumed)
        for item in ("polyethylene_plate plastic_circuit_board plastic_printed_circuit_board silicon_wafer "
                     "ilc_wafer ilc_chip ram_wafer ram_chip cpu_wafer cpu_chip nano_cpu_wafer nano_cpu_chip "
                     "epoxy_circuit_board epoxy_printed_circuit_board micro_processor micro_processor_assembly "
                     "nano_processor nano_processor_assembly").split():
            self.assertIn("gtceu:" + item, products & consumed)
        for tier, part in enumerate(("advanced_integrated_circuit", "micro_processor_computer",
                                     "nano_processor_computer"), 4):
            self.assertIn("gtceu:" + part, products)
            self.assertIn(part, str(self.quests[f"nexus{tier}_circuit" if tier == 4 else f"nexus{tier}_computer"]))
        self.assertEqual({k.split("/")[-1] for k, v in by_id.items() if v.get("cleanroom") == "cleanroom"},
                         {"workstation_ev", "nano_cpu_wafer", "cut_nano_cpu_water", "nano_processor_hv",
                          "nano_processor_assembly_ev", "nano_computer_iv"})
        for key in ["nexus5_computer", "nexus6_cpu", "nexus6_assembly", "nexus6_computer"]:
            self.assertIn("超净间", self.quests[key]["text"][-1])
        fuel = by_id["ad_astra:refining/fuel_from_refining_oil"]
        self.assertEqual("ad_astra:fuel_refinery", fuel["block"])
        self.assertEqual([["ad_astra:oil_bucket", 1], ["minecraft:bucket", 1]], fuel["inputs"])
        self.assertEqual([["ad_astra:fuel_bucket", 1], ["minecraft:bucket", 1]], fuel["outputs"])
        for key, dep, item in (("ch5_oil_reserve", "ch5_dock_8", "ad_astra:oil_bucket"),
                               ("ch6_launch_fuel", "ch6_rocket", "ad_astra:fuel_bucket")):
            row = self.quests[key]
            self.assertTrue(row["optional"])
            self.assertEqual([dep], row["deps"])
            self.assertEqual([{"have": item, "count": 1}], row["tasks"])
            self.assertFalse(any(key in q.get("deps", []) for q in self.quests.values()))

    def test_optional_collection(self):
        items = json.loads((ci_inputs.ROOT / "design/sheets/collections.json").read_text())
        keys = set()
        for name, number in [("bee_book", 24), ("cookbook", 24), ("fishes", 29)]:
            page = self.pages[name]
            self.assertEqual(page["group"], "collection")
            self.assertEqual(len(page["quests"]), number)
            for row in page["quests"]:
                self.assertTrue(row["optional"])
                self.assertEqual(row["deps"], ["ch0_wake"])
                self.assertNotIn("rewards", row)
                self.assertNotIn("submit", row["tasks"][0])
                keys.add(row["key"])
        for quest in self.quests.values():
            self.assertTrue(keys.isdisjoint(quest.get("deps", [])), quest["key"])
        self.assertEqual({r["output"] for r in items["cooking"].values()},
                         {r["tasks"][0]["have"] for r in self.pages["cookbook"]["quests"]})
        self.assertEqual({"everlit:bee_book/" + r["offspring"][0].split(":")[1] for r in items["bees"].values()},
                         {r["tasks"][0]["advancement"] for r in self.pages["bee_book"]["quests"]})

    def test_nexus_grid_anchors(self):
        import csv
        sheets = ci_inputs.ROOT / "design/sheets"
        expected = {
            "computercraft:computer_normal": 2, "powah:dielectric_casing": 3,
            "thermal:energy_duct": 3, "thermal:fluid_duct": 3, "thermal:fluid_duct_windowed": 3,
            "bigreactors:basic_reactorcontroller": 4, "bigreactors:reinforced_reactorcontroller": 4,
            "appmek:chemical_cell_housing": 4, "advanced_ae:reaction_chamber": 5,
            "draconicevolution:crafting_core": 6,
        }
        with (sheets / "homing.csv").open(encoding="utf-8") as f:
            anchors = {r["item"]: int(r["chapter"]) for r in csv.DictReader(f) if r["category"] == "锚点件"}
        recipes = json.loads((sheets / "recipes.json").read_text(encoding="utf-8"))
        removed = [rid for r in recipes for rid in r.get("replaces", [])]
        # The native upgrade consumes the original PC and preserves its data. No direct gold shortcut.
        self.assertIn("computercraft:computer_advanced", removed)
        self.assertNotIn("computercraft:computer_advanced_upgrade", removed)
        self.assertFalse(any(r.get("output") == "computercraft:computer_advanced" for r in recipes))
        for item, chapter in expected.items():
            self.assertEqual(anchors[item], chapter)
            direct = [r for r in recipes if r.get("output") == item]
            self.assertEqual(len(direct), 1, item)
            r = direct[0]
            self.assertEqual(r["count"], 4 if item.startswith("thermal:") else 1)
            self.assertEqual(ci_inputs._grid(r).count(f"everlit:tech_core_ch{chapter - 1}"), 1)
            if item.startswith("bigreactors:"):
                tier = item.split(":")[1].split("_")[0]
                self.assertEqual(set(r["replaces"]), {
                    f"bigreactors:reactor/{tier}/controller_ingots_{m}" for m in ("uranium", "yellorium")
                })
            pages = [q for k, q in self.quests.items() if k.startswith("gridkit_")
                     and any(t.get("have") == item for t in q["tasks"])]
            self.assertEqual(len(pages), 1)
            self.assertTrue(pages[0]["optional"])
            self.assertIn(f"ch{chapter - 1}_light", pages[0]["deps"])

    def test_chapter_anchor_cards_follow_assembled_grids(self):
        # 按归位后真正写给游戏的配方计数。原稿里第三块反应堆外壳已让位给 EV 零件。
        import csv
        sheets = ci_inputs.ROOT / 'design/sheets'
        with (sheets / 'homing.csv').open(encoding='utf-8') as f:
            anchors = {r['item']: int(r['chapter']) for r in csv.DictReader(f)
                       if r['category'] == '锚点件' and 2 <= int(r['chapter']) <= 6}
        recipes = everlit_gen.tiered_recipes(sheets)
        active = {r['id']: r for r in recipes}
        english = json.loads((sheets / 'quests_en.json').read_text(encoding='utf-8'))

        def card(key):
            lines = self.quests[key]['text']
            return (' '.join(lines), ' '.join(english[f'everlit.quest.{key}.text{i}']
                                               for i, line in enumerate(lines) if line))

        for chapter in range(2, 7):
            zh, en = card(f'ch{chapter}_anchors')
            n = sum(c == chapter for c in anchors.values())
            self.assertIn(f'{n} 种', zh)
            self.assertIn(f'{n} items', en)
            self.assertNotIn('照旧', zh)
            for voltage in {v[2] for v in everlit_gen.machine_tiers(sheets).values()
                            if anchors.get(v[1]) == chapter}:
                name = 'LuV' if voltage == 'luv' else voltage.upper()
                self.assertIn(name, zh)
                self.assertIn(name, en)

        for grade in ('basic', 'reinforced'):
            recipe = active[f'home_bigreactors_{grade}_reactorcontroller']
            grid = ci_inputs._grid(recipe)
            self.assertEqual(grid.count(f'bigreactors:{grade}_reactorcasing'), 2)
            self.assertEqual(grid.count('gtceu:ev_machine_hull'), 1)
            self.assertEqual(grid.count('#gtceu:circuits/ev'), 1)
            zh, en = card(f'gridkit_{grade}_case')
            self.assertIn('同档外壳 2 块', zh)
            self.assertIn('2 matching casings', en)
        nasa = ci_inputs._grid(active['home6_nasa_workbench'])
        pad = ci_inputs._grid(active['home6_launch_pad'])
        self.assertEqual(nasa.count('gtceu:luv_machine_hull'), 1)
        self.assertEqual(nasa.count('#gtceu:circuits/luv'), 1)
        self.assertEqual(pad.count('gtceu:luv_machine_hull'), 0)
        core = 'everlit:tech_core_ch5'
        self.assertEqual([g.count(core) for g in (nasa, pad)], [1, 1])
        self.assertEqual(ci_inputs._grid(active['home6_luv_machine_hull']).count(core), 1)
        self.assertEqual(self.quests['ch6_cores']['tasks'], [{'have': core, 'count': 4}])
        zh, en = card('ch6_anchors')
        self.assertIn('从零备这两件共用 3 枚', zh)
        self.assertIn('3 cores from scratch', en)

    def test_single_dock_chain(self):
        import csv
        import graphlib
        from collections import Counter

        order = graphlib.TopologicalSorter({key: quest.get("deps", []) for key, quest in self.quests.items()})
        self.assertEqual(set(order.static_order()), set(self.quests))
        sheets = ci_inputs.ROOT / "design/sheets"
        recipes = json.loads((sheets / "recipes.json").read_text())
        runs = [r for r in ci_inputs.machine_runs(recipes) if r["id"].startswith("dock_")]
        self.assertEqual([r["eut"] for r in runs], [7680, 30720, 122880, 491520])
        self.assertEqual([r["ticks"] for r in runs], [200] * 4)
        self.assertEqual([r["fluids"] for r in runs], [[["gtceu:polyethylene", 288]]] +
                         [[["gtceu:soldering_alloy", n]] for n in (288, 432, 576)])
        with (sheets / "tags.csv").open(encoding="utf-8") as f:
            tag = next(row for row in csv.DictReader(f) if row["tag"] == "everlit:luv_assembly")
        self.assertEqual(set(tag["members"].split(";")), {"gtceu:luv_machine_hull", "gtceu:luv_assembler"})
        for chapter in (5, 6):
            page = f"ch{chapter}_"
            self.assertEqual(self.quests[page + "light"]["min_deps"], 5)
            self.assertEqual(self.quests[page + "project"]["min_deps"], 2)
            self.assertEqual(self.quests[page + "start"]["deps"], [f"ch{chapter-1}_done"])
            card = "".join(self.quests[page + "start"]["text"])
            for label in ("先登记", "下步保留", "实际消耗"):
                self.assertIn(label, card)
        # 从第一枚五章核心做外壳开始。只备一条配方链的原料，不动在役设备。
        for proof in tag["members"].split(";"):
            bag = Counter({"everlit:tech_core_ch5": 2, "everlit:tech_core_ch6": 1,
                           "minecraft:end_stone_bricks": 1, "minecraft:purpur_block": 2,
                           "gtceu:epoxy_plate": 2, "gtceu:silicon_wafer": 1, "ae2:engineering_processor": 1,
                           "ae2:pattern_provider": 1, "mekanismgenerators:fission_reactor_port": 1,
                           "ad_astra:desh_plate": 2, "ad_astra:moon_stone_bricks": 1, "ae2:quantum_ring": 1,
                           "gtceu:nano_cpu_chip": 1, "ad_astra:mars_sand": 4,
                           "mekanism:quantum_entangloporter": 1, "mekanismgenerators:fusion_reactor_frame": 1})
            bag["everlit:tech_core_ch5"] -= 1
            bag[proof] += 1
            build = dict(zip(("ch5_dock_3", "ch5_dock_8", "ch6_dock_4", "ch6_dock_8"), runs, strict=True))
            for chapter in (5, 6):
                for i in range(9):
                    key = f"ch{chapter}_dock_{i}"
                    if key in build:
                        for item, count in build[key]["inputs"]:
                            self.assertGreaterEqual(bag[item], count, (key, item))
                            bag[item] -= count
                        (output, count), = build[key]["outputs"]
                        self.assertEqual(count, 1)
                        bag[output] += count
                    for task in self.quests[key]["tasks"]:
                        item = task["have"]
                        if item == "#everlit:luv_assembly":
                            item = proof
                        self.assertGreaterEqual(bag[item], task["count"], (key, item))
                    if key == "ch5_dock_6":
                        bag[proof] -= 1
            self.assertEqual(+bag, Counter({"minecraft:end_stone_bricks": 1, "ad_astra:mars_sand": 4,
                                            "ad_astra:moon_stone_bricks": 1, "everlit:dock_star": 1}))

    def test_dock_production_and_skills(self):
        root = ci_inputs.ROOT
        recipes = json.loads((root / "design/sheets/recipes.json").read_text())
        runs = [r for r in ci_inputs.machine_runs(recipes) if r["id"].startswith("dock_")]
        self.assertEqual([r["block"] for r in runs], [f"gtceu:{t}_assembler" for t in ("iv", "luv", "zpm", "uv")])
        previous = None
        for run, key in zip(runs, ("5_dock_3", "5_dock_8", "6_dock_4", "6_dock_8")):
            if previous:
                self.assertIn(previous, run["inputs"])
            previous, = run["outputs"]
            self.assertEqual(self.quests["ch" + key]["tasks"], [{"have": previous[0], "count": previous[1]}])
        work = self.book["tower_work"]
        self.assertEqual(len({(r["stamp"], r["input"]) for r in work}), 36)
        self.assertEqual(len(work), 36)
        ids = set(json.loads((root / "registry-snapshot/items.json").read_text())["ids"])
        for desk in self.book["dispatch"]:
            guild = "master_" + desk["guild"] + "_"
            rows = [r for r in work if r["stage"].startswith("everlit_" + guild)]
            self.assertEqual(sorted(r["level"] for r in rows), list(range(1, 7)))
            self.assertEqual(len({r["stamp"] for r in rows}), 1)
            for r in rows:
                self.assertGreater(r["cost"], 1)
                self.assertTrue({r[k] for k in ("stamp", "input", "output", "bonus")} <= ids)
                dep = guild + "lead"
                for suffix, cost in zip(("open", "trim", "batch", "save"), (8, 16, 24, 32)):
                    key = r["stage"][8:] + suffix
                    q = self.quests[key]
                    self.assertTrue(q["optional"] and q["hide_until_deps_complete"])
                    self.assertEqual(q["deps"], [dep])
                    self.assertEqual(q["rewards"][0]["stage"], "everlit_" + key)
                    self.assertEqual(q["tasks"], [{"submit": COIN + desk["guild"], "count": cost}])
                    dep = key

    def test_postgame_assembly(self):
        recipes = json.loads((ci_inputs.ROOT / "design/sheets/recipes.json").read_text(encoding="utf-8"))
        runs = [r for r in ci_inputs.machine_runs(recipes) if r["id"].startswith("relay_")]
        self.assertEqual([r["block"] for r in runs if r["kind"] == "gtceu"],
                         [f"gtceu:{tier}_assembler" for tier in ("iv", "luv", "zpm", "uv")])
        self.assertEqual(reach.quest_chapter("relay_1"), 7)
        self.assertTrue(all(q.get("optional") for q in self.pages["relay"]["quests"]))
        self.assertFalse(any(dep.startswith("relay_") for q in self.pages["final"]["quests"] for dep in q["deps"]))

    def test_mastery_and_reserves(self):
        desks = self.book["dispatch"]
        self.assertEqual(len({s["block"] for s in desks}), 6)
        self.assertEqual(len({s["guild"] for s in desks}), 6)
        for desk in desks:
            g = desk["guild"]
            self.assertEqual(len({i for i, n in desk["orders"]}), 3)
            self.assertTrue(all(0 < n <= 16 for i, n in desk["orders"]))
            prefix = "master_" + g + "_"
            for tier, cost, deps in (("pay", 8, ["desk"]), ("choice", 16, ["pay"]),
                                     ("aid", 16, ["pay"]), ("lead", 32, ["aid", "choice"])):
                q = self.quests[prefix + tier]
                self.assertEqual(q["deps"], [prefix + dep for dep in deps])
                expected = [{"submit": COIN + g, "count": cost}]
                if tier == "lead":
                    expected.append({"submit": SEAL, "count": 1})
                self.assertEqual(q["tasks"], expected)
                self.assertEqual(q["rewards"][0]["stage"], "everlit_" + prefix + tier)
                obj = everlit_quests._quest(q)
                self.assertEqual(obj["progression_mode"], "linear")
                self.assertEqual(obj["rewards"][0]["auto"], "enabled")
            for n in range(2, 8):
                prefix = f"shift{n}_{g}_"
                for key in ("sample", "trial", "stock"):
                    q = self.quests[prefix + key]
                    self.assertTrue(q["optional"] and all("have" in t for t in q["tasks"]))
                    self.assertEqual(reach.quest_chapter(q["key"]), n)
                self.assertEqual(q["tasks"][0]["count"], 16 << (n - 1))



class NodeChecks(unittest.TestCase):
    def test_every_script_check_passes(self):
        """脚本规则的检查都在这里跑一遍。以前只点名跑九份，其余要靠人记得。"""
        import subprocess
        found = sorted((ci_inputs.ROOT / "tools/ci").glob("test_*.cjs"))
        self.assertGreater(len(found), 35)
        for path in found:
            with self.subTest(path=path.name):
                done = subprocess.run(["node", str(path)], cwd=ci_inputs.ROOT, capture_output=True, text=True, encoding="utf-8")
                self.assertEqual(done.returncode, 0, done.stderr[-1500:])


class JoinReport(unittest.TestCase):
    def test_join_arrival(self):
        import subprocess
        subprocess.run(["node", "tools/ci/test_join_arrival.cjs"], cwd=ci_inputs.ROOT, check=True)

    def test_every_step_must_be_seen(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("join_report", ci_inputs.ROOT / "tools/ci/join/report.py")
        report = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(report)
        script = (ci_inputs.ROOT / "tools/ci/join/startup.js").read_text(encoding="utf-8")
        for name in report.EXPECTED:
            # 带轮次的名字在脚本里是拼出来的
            text = re.sub(r"^第 \d 次", "", name)
            self.assertIn(text.strip(), script, name)
        full = [f"[12:00:00] [Render thread/INFO]: [everlit-join] ok {name} | 详情" for name in report.EXPECTED]
        full.append("[everlit-join] complete")
        self.assertTrue(report.judge(full)[0])
        self.assertFalse(report.judge(full[:-1])[0])
        self.assertEqual(report.judge(full[1:])[3], [report.EXPECTED[0]])
        self.assertFalse(report.judge(full + ["[everlit-join] bad 走到底 | 1 connect Error: timeout"])[0])
        # 测试机这一侧：监听地址、测试脚本、登录身份、登录超时，各有反例。缺记录也算不过。
        login = "[03:47:30] [Server thread/INFO]: {}[/{}:38050] logged in with entity id 846 at (0, 0, 0)"
        good = {"listen": ["tcp [::ffff:127.0.0.1]:25565"], "leaked": [], "server": [login.format("EverlitJoin", "127.0.0.1")] * 2,
                "silent": ["seconds=31.0 bytes=9"], "drip": ["seconds=120.4 bytes=9"], "frozen": ["23:59:50"]}
        good["server"].append("[00:00:21] [Server thread/INFO]: EverlitJoin lost connection: Timed out")
        self.assertTrue(report.judge(full, report.host(**good))[0])
        for key, wrong in (("listen", ["tcp *:25565"]), ("listen", ["tcp 0.0.0.0:25565"]), ("listen", ["tcp 127.0.0.1:25565", "udp 0.0.0.0:24454"]),
                           ("listen", ["udp 127.0.0.1:25565"]), ("listen", ["tcp 127.0.0.1:12345", "udp [::1]:25565"]),
                           ("leaked", ["发行内容扫描失败"]),
                           ("listen", ["tcp 10.1.0.4:25565"]), ("listen", []), ("listen", None), ("leaked", ["kubejs/server_scripts/a.js"]), ("leaked", None),
                           ("server", good["server"][1:]), ("server", good["server"] + [login.format("Visitor", "127.0.0.1")]),
                           ("server", good["server"][1:] + [login.format("EverlitJoin", "10.0.0.8")]),
                           ("server", good["server"] + ["[everlit-join] stranger Visitor"]),
                           ("silent", ["seconds=120.0 bytes=9"]), ("silent", None), ("drip", ["seconds=30.1 bytes=9"]), ("drip", ["seconds=-1 bytes=9"]),
                           ("frozen", None), ("frozen", ["23:58:00"]), ("server", good["server"][:2])):
            self.assertFalse(report.judge(full, report.host(**{**good, key: wrong}))[0], (key, wrong))
        runner = (ci_inputs.ROOT / "tools/ci/join/run.sh").read_text(encoding="utf-8")
        self.assertIn("server-ip=127.0.0.1 online-mode=false", runner)
        self.assertLess(runner.index("everlit_ci|everlit-join"), runner.index("zz_everlit_ci_join.js"))
        # 发行内容的身份校验没有改，两份导出只从 pack/ 取文件，那里没有测试脚本
        for path in (ci_inputs.ROOT / "pack/kubejs").rglob("*.js"):
            self.assertNotRegex(path.read_text(encoding="utf-8"), r"everlit_ci\b|everlit-join", str(path))


class ClientAssets(unittest.TestCase):
    def test_real_font_is_placed_before_dummy_assets(self):
        import client_assets
        body = {name: name.encode() for name in client_assets.WANTED}
        objects = {name: {"hash": hashlib.sha1(data).hexdigest()} for name, data in body.items()}
        web = {client_assets.MANIFEST: json.dumps({"versions": [{"id": "1.20.1", "url": "v"}]}),
               "v": json.dumps({"assetIndex": {"url": "i"}}), "i": json.dumps({"objects": objects})}
        for name, data in body.items():
            sha = objects[name]["hash"]
            web[f"{client_assets.OBJECTS}{sha[:2]}/{sha}"] = data
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(client_assets.install(tmp, web.__getitem__), list(client_assets.WANTED))
            for name, data in body.items():
                sha = objects[name]["hash"]
                self.assertEqual((Path(tmp) / "assets/objects" / sha[:2] / sha).read_bytes(), data)
            web[f"{client_assets.OBJECTS}{sha[:2]}/{sha}"] = b"broken"
            with self.assertRaises(ValueError):
                client_assets.install(tmp, web.__getitem__)
        flow = (ci_inputs.ROOT / ".github/workflows/client.yml").read_text(encoding="utf-8")
        self.assertLess(flow.index("client_assets.py"), flow.index("mc-runtime-test@"))


class ClientLeafSamples(unittest.TestCase):
    def test_exact_tables_and_ticks(self):
        leaves = [{"table": f"test:chest_{i}"} for i in range(80)]

        def sample(i, **changes):
            d = dict(tick=i + 200, ms=2, capacity=54, dirty=0, inserted=2, used=2, count=1)
            d.update(changes)
            return {"name": "散页入箱 " + leaves[i]["table"], "ok": True, "detail": json.dumps(d)}

        rows = [sample(i) for i in range(80)]

        def verify(results, done=True, table=leaves):
            return inspect_client.leaf_samples({"results": results, "leaf_done": done}, table)[0]

        self.assertTrue(verify(rows))
        rhino = sample(0, dirty=0.0, inserted=40.0, used=40.0, capacity=54, count=1.0, tick=21, ms=28.0)
        self.assertTrue(verify([rhino] + rows[1:]))
        self.assertFalse(verify(rows, False))
        self.assertFalse(verify(rows, table=leaves[:-1] + leaves[:1]))
        self.assertFalse(verify(rows[:-1]))
        self.assertFalse(verify(rows + rows[:1]))
        self.assertFalse(verify(rows[:-1] + rows[:1]))
        for bad in (sample(79, tick=278), sample(79, ms=-1), sample(79, count=2),
                    sample(79, dirty=1), sample(79, used=0, inserted=0), sample(79, capacity=27),
                    sample(79, count=True), sample(79, tick=279.5), sample(79, ms=float("inf")),
                    sample(79, inserted=1.5, used=1.5), dict(sample(79), ok=False), dict(sample(79), detail="{}"),
                    dict(sample(79), detail="bad"), dict(sample(79), name="散页入箱 test:wrong")):
            self.assertFalse(verify(rows[:-1] + [bad]), bad)


class ClientRollover(unittest.TestCase):
    def setUp(self):
        from datetime import datetime
        folder = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(contextlib.chdir(folder))
        self.out = Path("build/client")
        self.logs = Path("run/logs")
        self.out.mkdir(parents=True)
        self.logs.mkdir(parents=True)
        mark = self.out / "memory.txt"
        mark.touch()
        t = datetime(2026, 12, 31, 23, 58, 58).timestamp()
        os.utime(mark, (t, t))
        self.version = tomllib.loads((ci_inputs.ROOT / "pack/pack.toml").read_text())["versions"]["forge"]
        self.start = ("[31Dec2026 23:59:17.859] [main/INFO] [Launcher/]: ModLauncher running: "
                      f"args [--version, 1.20.1-forge-{self.version}]\n")
        self.tail = ("[01Jan2027 00:00:03.965] [main/INFO] [Forge/]: loading\n"
                     "[01Jan2027 00:00:50.235] [main/INFO] [KubeJS/]: [everlit-ci] screen: none -> "
                     "net.minecraft.client.gui.screens.TitleScreen\n")
        self.part = self.logs / "2026-12-31-1.log.gz"
        self.debug = self.logs / "debug.log"
        (self.out / "latest.log").write_text(self.tail)
        self.write_prefix(self.start)

    def write_prefix(self, prefix):
        self.part.write_bytes(gzip.compress(prefix.encode()))
        self.debug.write_text(prefix + "[main/DEBUG] debug only\n" + self.tail)

    def report(self):
        # 只核对指定行。夹具没有进世界，不能把整份报告判作通过。
        with contextlib.redirect_stdout(io.StringIO()) as buf:
            self.assertEqual(inspect_client.main(["inspect", str(self.out), "success"]), 1)
        return buf.getvalue()

    def test_midnight_checks_both_parts(self):
        self.write_prefix(self.start + "[31Dec2026 23:59:55.000] [main/ERROR] [Test/]: Missing model everlit:x\n")
        report = self.report()
        self.assertIn("实际启动的 Forge 与 pack.toml 一致 | 通过", report)
        self.assertIn("93 秒，告警线", report)
        self.assertIn("本包资源的加载报错 | **不符** | 1 行", report)
        self.assertEqual((self.out / "latest.log").read_text(), self.tail)

    def test_midnight_never_substitutes_expected_or_old_version(self):
        wrong = self.start.replace(self.version, "0.0.0")
        self.write_prefix(wrong)
        self.assertIn("**不符** | 实际 1.20.1-forge-0.0.0", self.report())
        self.write_prefix(self.start)
        (self.out / "latest.log").write_text(wrong + self.tail)
        self.assertIn("**不符** | 实际 1.20.1-forge-0.0.0", self.report())

    def test_midnight_missing_stale_ambiguous_or_damaged(self):
        for prefix in (self.start.replace("23:59", "23:57"), self.start * 2, "",
                       self.start.replace("31Dec2026 23:59:17", "01Jan2027 00:00:01")):
            with self.subTest(prefix=prefix):
                self.write_prefix(prefix)
                self.assertIn("实际 没查到", self.report())
        self.write_prefix(self.start)
        for witness in (self.start, self.tail, self.start * 2 + self.tail):
            with self.subTest(witness=witness):
                self.debug.write_text(witness)
                self.assertIn("实际 没查到", self.report())
        self.write_prefix(self.start)
        duplicate = self.logs / "2026-12-31-2.log.gz"
        duplicate.write_bytes(self.part.read_bytes())
        self.assertIn("实际 没查到", self.report())
        duplicate.unlink()
        self.part.write_bytes(self.part.read_bytes()[:-4])
        self.assertIn("实际 没查到", self.report())
        self.part.unlink()
        self.assertIn("实际 没查到", self.report())

    def test_later_version_argument_cannot_replace_missing_launch(self):
        # LaunchServiceHandler 会重复打印 --version，但这时前面的启动日志可能已经丢失。
        later = ("[01Jan2027 00:00:00.497] [main/INFO] [LaunchServiceHandler/]: Launching target "
                 f"'forgeclient' with arguments [--version, 1.20.1-forge-{self.version}]\n")
        (self.out / "latest.log").write_text(later + self.tail)
        self.part.unlink()
        self.assertIn("实际 没查到", self.report())


class ServerWait(unittest.TestCase):
    def test_restart_ignores_first_boot_and_partial_json(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "selftest.json").write_text('{"finished": true, "results": [{}]}')
            second = root / "selftest_second.json"
            self.assertEqual(wait_selftest.snapshot(second), (0, False))
            second.write_text('{"finished": true, "results": [')
            self.assertEqual(wait_selftest.snapshot(second), (0, False))
            # Completed does not mean passed. The verifier still sees every failure.
            second.write_text('{"finished": true, "results": [{"ok": false}]}')
            self.assertEqual(wait_selftest.snapshot(second), (1, True))

    def test_wait_for_progress_with_both_deadlines(self):
        def simulate(probe):
            now = 0

            def advance(seconds):
                nonlocal now
                now += seconds

            with patch.object(wait_selftest, "snapshot", side_effect=lambda path: probe(now)), \
                    contextlib.redirect_stdout(io.StringIO()):
                ok = wait_selftest.wait(Path("selftest.json"), os.getpid(),
                                        clock=lambda: now, sleep=advance)
            return ok, now

        # Based on the 400 s cloud boot. Partial output must not end the wait.
        def boot(t):
            if t >= 400:
                return 596, True
            if t >= 265:
                return 561, False
            return (475 if t >= 60 else 0), False

        self.assertEqual(simulate(boot), (True, 402))
        self.assertEqual(simulate(lambda t: (0, False)), (False, 300))
        self.assertEqual(simulate(lambda t: (1 if t >= 30 else 0, False)), (False, 330))
        self.assertEqual(simulate(lambda t: (t + 1, False)), (False, 600))
        self.assertEqual(simulate(lambda t: (0, True)), (False, 300))


class PhaseOne(unittest.TestCase):
    def test_anchor_cards_need_real_client_text(self):
        keys = {f"ch{n}_anchors" for n in range(2, 7)} | {"gridkit_basic_case", "gridkit_reinforced_case"}
        source = everlit_quests.load(ci_inputs.ROOT)
        wrap = everlit_quests.wrap_zh
        cards = [[q["key"], [q["title"], *(wrap(t) if t.strip() else t for t in q["text"])]] for page in source["chapters"]
                 for q in page["quests"] if q["key"] in keys]

        def check(rows):
            return inspect_client.anchor_cards(["[everlit-ci] anchor-card: " + json.dumps(row) for row in rows])

        self.assertEqual(check(cards), (True, "7/7，标题与 50 行说明一致"))
        self.assertTrue(check(cards[::-1])[0])
        for i in range(7):
            self.assertFalse(check(cards[:i] + cards[i + 1:])[0])
            self.assertFalse(check(cards + [cards[i]])[0])
            edited = copy.deepcopy(cards)
            edited[i][1][-1] = "everlit.quest." + cards[i][0]
            self.assertFalse(check(edited)[0])
        unspaced = copy.deepcopy(cards)
        next(c[1] for c in unspaced if c[0] == "ch6_anchors").remove("")
        self.assertFalse(check(unspaced)[0])
        self.assertFalse(check(cards + [["ch7_anchors", []]])[0])
        self.assertFalse(check(cards + [[]])[0])
        self.assertFalse(inspect_client.anchor_cards(["[everlit-ci] anchor-card: {"])[0])

    def test_client_error_report_uses_source_stack_and_count(self):
        report = inspect_client.new_errors
        def error(logger, msg):
            return f"[00:04] [main/ERROR] [{logger}]: {msg}"
        fuel = next(key for key in inspect_client.ERROR_BASELINE if key[0] == "pneumaticcraft/")
        raw = error(*fuel)
        self.assertFalse(report([raw] * 24))
        self.assertEqual(sum(report([raw] * 25).values()), 1)
        self.assertEqual(sum(report([raw + "!", raw.replace("ERROR", "FATAL"), raw.replace("pneumaticcraft/", "other/")]).values()), 3)
        emi = [error("EMI/", "Exception thrown registering repair recipes"),
               "java.lang.ArrayIndexOutOfBoundsException: Index 0 out of bounds for length 0",
               "at dev.emi.emi.VanillaPlugin.addRepair(VanillaPlugin.java:498)"]
        self.assertFalse(report(emi * 17))
        self.assertEqual(sum(report(emi * 18).values()), 1)
        self.assertTrue(report(emi[:1] + ["new cause"] + emi))
        self.assertTrue(report(emi[:2] + [emi[2].replace("498", "501")]))
        for name in ("industrialforegoing:transporter#inventory", "supplementaries:block/hanging_flower_pot_rope"):
            lines = [error("ModernFix/", "Exception baking " + name + ": missing")]
            self.assertTrue(report(lines))
            self.assertEqual(inspect_client.model_errors(lines), [name])

    def test_world_probe_isolation(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}):
            root = Path(tmp).resolve()
            run = root / "run"
            scripts = run / "kubejs"
            output = scripts / "exported/everlit"
            for kind, name in (("server", "playertest"), ("startup", "screens")):
                file = scripts / (kind + "_scripts") / f"zz_everlit_ci_{name}.js"
                file.parent.mkdir(parents=True)
                file.touch()
            source = root / "tools/ci"
            source.mkdir(parents=True)
            (scripts / "client_scripts").mkdir()
            for file in ["everlit_ci_worlds.js", "everlit_ci_world_pack.js", "everlit_ci_world_recipes.js",
                         "everlit_ci_world_switch.js", "everlit_ci_world_inputs.js"]:
                (source / file).write_text("// test")
            with patch.dict(os.environ, {"GITHUB_ACTIONS": "false"}):
                self.assertFalse(world_probe.install(root, output))
            self.assertFalse(world_probe.install(root, output.parent))
            self.assertFalse((run / "saves").exists())
            other = root / "elsewhere"
            other.mkdir()
            (run / "saves").symlink_to(other, target_is_directory=True)
            with self.assertRaises(FileExistsError):
                world_probe.install(root, output)
            self.assertFalse(list(other.iterdir()))
            (run / "saves").unlink()
            fixture = scripts / "everlit-expert-fixture"
            fixture.symlink_to(other, target_is_directory=True)
            with self.assertRaises(FileExistsError):
                world_probe.install(root, output)
            self.assertFalse(list(other.iterdir()))
            fixture.unlink()
            flat = scripts / "everlit-flat-fixture"
            flat.symlink_to(other, target_is_directory=True)
            with self.assertRaises(FileExistsError):
                world_probe.install(root, output)
            self.assertFalse(list(other.iterdir()))
            flat.unlink()
            self.assertTrue(world_probe.install(root, output))
            terrain, = flat.rglob("*.json")
            self.assertEqual(terrain.relative_to(flat).as_posix(), "data/minecraft/dimension/overworld.json")
            self.assertEqual(json.loads(terrain.read_text())["generator"]["type"], "minecraft:flat")
            self.assertTrue((scripts / "server_scripts/zz_everlit_ci_world_inputs.js").is_file())
            self.assertFalse((run / "saves").exists())
            self.assertTrue((scripts / "startup_scripts/zz_everlit_ci_world_pack.js").is_file())
            self.assertTrue((scripts / "client_scripts/zz_everlit_ci_world_switch.js").is_file())
            marker, = fixture.rglob("*.json")
            self.assertEqual(json.loads(marker.read_text())["ingredients"], [{"item": "minecraft:barrier"}])
            with self.assertRaises(FileExistsError):
                world_probe.install(root, output)

    def test_world_probe_evidence_order(self):
        lines = []
        for c, expert, dye in [("A", False, "lime"), ("B", True, "orange"), ("C", False, "lime")]:
            mode = "expert" if expert else "normal"
            recipe = f"everlit_test:world_probe_{mode} minecraft:{dye}_dye"
            lines.extend([f"[everlit-world] marker={str(expert).lower()}",
                          f"[everlit-world] loaded={c} tick=0 {recipe} ores=176",
                          "[everlit-opening] start", "[everlit-opening] light", "[everlit-opening] end frames=45"])
            if c == "C":
                lines.append("[everlit-world] tier=auto traveler,standard,expert,later")
            lines.append(f"[everlit-world] render={c} frames=2 {recipe} category=minecraft:smelting")
            if c == "B":
                lines.append("[everlit-world] render=B frames=2 everlit:expert_cured_t1 everlit:expert_cured_t1 category=minecraft:smelting")
            if c != "C":
                lines.append("[everlit-world] unloaded=" + c)
        lines.extend(["[everlit-world] tier=confirm go,back", "[everlit-world] marker=false",
                      "[everlit-world] loaded=D tick=0 everlit_test:world_probe_normal minecraft:lime_dye ores=176",
                      "[everlit-world] toast=held,shown", "[everlit-world] reopened=C tier=expert",
                      "[everlit-world] complete ms=135013"])
        ok, detail = world_probe.verify(lines)
        self.assertTrue(ok, detail)
        self.assertTrue(detail.endswith("锁定专家档后自动重进，切档 135013 ms"))
        for i in range(len(lines)):
            self.assertFalse(world_probe.verify(lines[:i] + lines[i + 1:])[0])
        for i, before, after in [(6, "=A", "=B"), (7, "true", "false"), (8, "tick=0", "tick=1"), (12, "orange", "lime"),
                                 (21, "normal", "expert"), (13, "cured", "blank"), (11, "45", "0"), (8, "ores=176", "ores=175"),
                                 (20, "expert", ""), (22, "go,back", "go"), (24, "loaded=D", "loaded=C"),
                                 (25, "held,shown", "held"), (26, "tier=expert", "tier=open"), (27, "135013", "360001")]:
            record = lines.copy()
            record[i] = record[i].replace(before, after)
            self.assertFalse(world_probe.verify(record)[0])
        self.assertFalse(world_probe.verify(lines + ["[everlit-world] failure=C"])[0])
        self.assertFalse(world_probe.verify(lines[:7] + lines[:7] + lines[14:])[0])

    def test_client_requires_unambiguous_completion(self):
        ready = "放行。EMI 载入完=true，真玩家自测结束=true，超时=false，等了约 228 秒"
        late = "放行。EMI 载入完=true，真玩家自测结束=false，超时=true，等了约 240 秒"
        self.assertTrue(inspect_client.hold_complete([ready]))
        for history in ([], [late], [late, ready], [ready.replace("超时=false", "超时=true")]):
            self.assertFalse(inspect_client.hold_complete(history))

    def test_lock_tracks_installed_metadata_including_ftb_chunks(self):
        root = ci_inputs.ROOT
        lock = json.loads((root / "design/mods.lock.json").read_text(encoding="utf-8"))
        self.assertIn("mods/ftb-chunks-forge.pw.toml", lock["cf:ftb-chunks-forge"]["files"])
        tracked = {rel for entry in lock.values() for rel in entry["files"]}
        # A dependency may be owned by a different row. Only the union must cover the files.
        self.assertFalse(resolve_mods.meta_files() - tracked)

    def test_cached_curseforge_pin_and_missing_file(self):
        with tempfile.TemporaryDirectory() as directory, contextlib.redirect_stdout(io.StringIO()):
            root = Path(directory)
            (root / "mods").mkdir()
            sheet = root / "mods.csv"
            sheet.write_text("slug,source,pin\nftb-chunks-forge,cf,10218557\nlibrary,cf,\n", encoding="utf-8")
            lock = root / "mods.lock.json"
            path = "mods/ftb-chunks-forge.pw.toml"
            lock.write_text(json.dumps({"cf:ftb-chunks-forge": {"files": [path]},
                                        "cf:library": {"files": []}}), encoding="utf-8")
            mod = root / path
            calls = []

            def install(file_id):
                mod.write_text(f'[update.curseforge]\nproject-id = 314906\nfile-id = {file_id}\n', encoding="utf-8")

            def packwiz(*args):
                if args != ("refresh",):
                    calls.append(args)
                    self.assertEqual(args, ("curseforge", "add", "ftb-chunks-forge", "--category",
                                            "mc-mods", "-y", "--file-id", "10218557"))
                    install(10218557)
                return 0, "ok"

            with patch.multiple(resolve_mods, PACK=root, SHEET=sheet, LOCK=lock,
                                REPORT=root / "report.md", packwiz=packwiz, audit=lambda rows: []), patch("time.sleep"):
                self.assertEqual(resolve_mods.main(), 0)  # Absent metadata is installed at the pinned version.
                self.assertEqual(len(calls), 1)
                self.assertEqual(resolve_mods.main(), 0)
                self.assertEqual(len(calls), 1)
                install(10218558)
                self.assertEqual(resolve_mods.main(), 1)
                self.assertIn("10218557", (root / "report.md").read_text(encoding="utf-8"))
                self.assertEqual(len(calls), 1)
                mod.unlink()
                lock.write_text(json.dumps({"cf:ftb-chunks-forge": {"files": []},
                                            "cf:library": {"files": []}}), encoding="utf-8")
                self.assertEqual(resolve_mods.main(), 1)  # Earlier, the empty list passed vacuously.

    def test_clean_resolution_keeps_emi_pin_and_updates_dependencies(self):
        with tempfile.TemporaryDirectory() as directory, contextlib.redirect_stdout(io.StringIO()):
            root = Path(directory)
            mods = root / "mods"
            mods.mkdir()
            sheet = root / "mods.csv"
            sheet.write_text("slug,source,pin\nemi,mr,WtJS5tVw\n", encoding="utf-8")

            def install(project, version):
                (mods / (project + ".pw.toml")).write_text(
                    f'[update.modrinth]\nmod-id = "{project}"\nversion = "{version}"\n',
                    encoding="utf-8")

            def packwiz(*args):
                if args != ("refresh",):
                    project = args[args.index("--project-id") + 1]
                    if project == "emi":
                        install("dependency", "old")
                        project = "fRiHVvU7"
                    install(project, args[args.index("--version-id") + 1])
                return 0, ""

            with patch.multiple(resolve_mods, PACK=root, SHEET=sheet, LOCK=root / "lock.json",
                                REPORT=root / "report.md", packwiz=packwiz, audit=lambda rows: [],
                                modrinth_versions=lambda project: [{"id": "latest"}]), patch("time.sleep"):
                self.assertEqual(resolve_mods.main(), 0)
                self.assertEqual(resolve_mods.modrinth_meta("mods/fRiHVvU7.pw.toml")[1], "WtJS5tVw")
                self.assertEqual(resolve_mods.modrinth_meta("mods/dependency.pw.toml")[1], "latest")
                self.assertEqual(resolve_mods.main(), 0)
                install("fRiHVvU7", "latest")
                self.assertEqual(resolve_mods.main(), 1)

    def test_player_settings_preserved_in_packwiz(self):
        pack = ci_inputs.ROOT / "pack"
        index = (pack / "index.toml").read_bytes()
        manifest = tomllib.loads((pack / "pack.toml").read_text(encoding="utf-8"))
        self.assertEqual(manifest["index"]["hash"], hashlib.sha256(index).hexdigest())
        entries = tomllib.loads(index.decode())["files"]
        for name in ("config/embeddium-options.json", "config/entityculling.json"):
            matches = [row for row in entries if row["file"] == name]
            self.assertEqual(len(matches), 1)
            self.assertIs(matches[0].get("preserve"), True)
            self.assertEqual(matches[0]["hash"], hashlib.sha256((pack / name).read_bytes()).hexdigest())

    def test_export_rejects_broken_references_even_with_same_total(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            plain, release = root / "dev.zip", root / "release.zip"
            original = {"projectID": 1, "fileID": 100, "required": True}
            converted = {"projectID": 2, "fileID": 200, "required": True}

            def archive(path, refs, jar=False):
                with zipfile.ZipFile(path, "w") as z:
                    z.writestr("manifest.json", json.dumps({"files": refs}))
                    if jar:
                        z.writestr("overrides/mods/converted.jar", b"")

            archive(plain, [original], jar=True)
            for refs, expected in (([converted, original], "0"),
                                   ([original, original], "?"),
                                   ([original, dict(converted, fileID=0)], "?"),
                                   ([dict(original, fileID=101), converted], "?"),
                                   ([dict(original, required=False), converted], "?"),
                                   ([original, dict(converted, projectID=True)], "?"),
                                   ([original, dict(converted, required="true")], "?"),
                                   (None, "?")):
                with self.subTest(refs=refs), contextlib.redirect_stdout(io.StringIO()) as output:
                    archive(release, refs)
                    cf_export.report(root, plain, release)
                    self.assertEqual(output.getvalue().splitlines()[-1], "embedded=" + expected)

    def test_kindling_budget(self):
        # 按首塔图纸的方块数折算整批，不能用平均产量或把余料算作本次消耗。
        recipes = {r["id"]: r for r in everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])}

        def cost(key, amount):
            recipe = recipes[key]
            batches = math.ceil(amount / recipe.get("count", 1))
            return batches * ci_inputs._grid(recipe).count("#everlit:kindling_t1")

        tower = (cost("beacon_casing_t1", 33) + cost("beacon_lens_t1", 8)
                 + cost("beacon_core", 1) + cost("wick_l1", 1))
        self.assertEqual(tower, 17)
        self.assertEqual(cost("tech_core_ch1", 1), 3)
        sheet = everlit_quests.load(ci_inputs.ROOT)
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(sheet)}
        for n, (guilds, quantity) in enumerate(((3, 16), (3, 32), (4, 64), (4, 128)), 1):
            light = quests[f"ch{n}_light"]
            self.assertEqual(light["min_deps"], guilds)
            self.assertEqual(len(set(light["deps"])), 6)
            for dep in light["deps"]:
                guild = dep.removeprefix(f"ch{n}_tribute_")
                self.assertEqual(quests[dep]["tasks"], [{"submit": f"everlit:kindling_{guild}_t{n}", "count": quantity}])

    def test_first_wick_replacement(self):
        root = ci_inputs.ROOT
        rows = {r["id"]: r for r in everlit_gen.read_json(root / "design/sheets/recipes.json", [])}
        self.assertCountEqual(ci_inputs._grid(rows["wick_l1"]),
                              ["#everlit:kindling_t1"] * 4 + ["minecraft:string"] * 4 + ["minecraft:charcoal"])
        self.assertEqual(rows["wick_l1"].get("count", 1), 1)
        self.assertEqual(ci_inputs._grid(rows["wick_l2"]).count("everlit:wick_l1"), 1)
        self.assertNotIn("everlit:wick_l1", rows["wick_l2"].get("keep", []))
        pack = root / "pack/kubejs"
        self.assertIs(json.loads((pack / "config/everlit.json").read_text())["beaconConsumesWick"], False)
        for locale, first, second in (
            ("zh_cn", ("普通档默认", "专家档", "首次点亮", "4 个一阶火种", "4 根线", "1 块木炭"),
             ("补做", "一级灯芯", "升级", "保留二级灯芯", "新塔", "专家档")),
            ("en_us", ("Standard", "Expert", "first time", "4 tier I kindling", "4 string", "1 charcoal"),
             ("another Wick I", "upgrading", "keep Wick II", "new beacon", "Expert")),
        ):
            lang = everlit_lang(locale)
            for chapter, words in enumerate((first, second), 1):
                line = lang[everlit_quests.client_key(f"everlit.quest.ch{chapter}_wick.text2")]
                for word in words:
                    self.assertIn(word, line)

    def test_curseforge_excludes_player_settings(self):
        with tempfile.TemporaryDirectory() as directory, contextlib.redirect_stdout(io.StringIO()) as output:
            root = Path(directory)
            pack = root / "pack"
            (pack / "config").mkdir(parents=True)
            files = {"config/embeddium-options.json": b'{"personal":true}',
                     "config/entityculling.json": b'{"sleepDelay":23}',
                     "config/gtceu.yaml": b"keep", "kubejs/test.js": b"// keep"}
            plain, release = root / "dev.zip", root / "release.zip"
            with zipfile.ZipFile(plain, "w", zipfile.ZIP_DEFLATED) as z:
                z.writestr("manifest.json", '{"files":[]}')
                for name, content in files.items():
                    (pack / name).parent.mkdir(parents=True, exist_ok=True)
                    (pack / name).write_bytes(content)
                    z.writestr("overrides/" + name, content)
            original = plain.read_bytes()
            self.assertEqual(inspect_export.main(["inspect", str(plain)]), 1)
            self.assertEqual(plain.read_bytes(), original)
            cf_export.report(root, plain, plain)
            self.assertIn("embedded=?", output.getvalue())
            inspect_export.strip_player_files(plain)
            self.assertEqual(inspect_export.main(["inspect", str(plain)]), 0)
            self.assertEqual(cf_export.prepare(pack, root / "jars"), 0)
            with zipfile.ZipFile(release, "w") as z:
                z.writestr("manifest.json", '{"files":[]}')
                for path in pack.rglob("*"):
                    if path.is_file():
                        z.write(path, "overrides/" + path.relative_to(pack).as_posix())
            for archive in (plain, release):
                with zipfile.ZipFile(archive) as z:
                    self.assertEqual(set(z.namelist()), {"manifest.json", "overrides/config/gtceu.yaml",
                                                         "overrides/kubejs/test.js"})
                    self.assertEqual(z.read("overrides/config/gtceu.yaml"), b"keep")
                    self.assertEqual(z.read("overrides/kubejs/test.js"), b"// keep")
            cf_export.report(root, plain, release)
            self.assertTrue(output.getvalue().strip().endswith("embedded=0"))

    def test_structure_errors_are_not_silenced_by_client_startup(self):
        lines = [
            "[worker/ERROR] [minecraft/HangingEntity]: Hanging entity at invalid position: BlockPos{x=700, y=85, z=0}",
            "[worker/ERROR] [minecraft/SculkSensorBlockEntity]: No key selector in MapLike[{}]",
            "[worker/INFO] [minecraft/HangingEntity]: Hanging entity at invalid position: example",
            "[worker/ERROR] [other]: No key selector in MapLike[{}]",
        ]
        self.assertEqual(inspect_client.structure_errors(lines), {"anchor": 1, "sensor": 1})

    def test_hanging_processors_are_scoped_to_affected_structures(self):
        data = ci_inputs.ROOT / "pack/kubejs/data"
        modifiers = data / "everlit/lithostitched/worldgen_modifier"
        named = json.loads((modifiers / "structure_lists.json").read_text(encoding="utf-8"))
        pools = json.loads((modifiers / "structure_pools.json").read_text(encoding="utf-8"))
        anchor = {"processors": [{"processor_type": "everlit:structure_anchors"}]}
        own = data / "everlit/worldgen/processor_list/structure_anchors.json"
        self.assertEqual(json.loads(own.read_text(encoding="utf-8")), anchor)
        self.assertEqual(named["type"], "lithostitched:add_processor_list_processors")
        self.assertEqual(named["processors"], anchor["processors"])
        self.assertEqual(pools["type"], "lithostitched:set_pool_element_processors")
        self.assertEqual(pools["processor_list"], "everlit:structure_anchors")
        self.assertIs(pools["append"], True)
        # 不覆盖上游文件，也不改所有使用原版空列表或雪地街道的建筑。
        for folder, keys in (("processor_list", named["processor_lists"] + ["minecraft:empty"]),
                             ("template_pool", pools["template_pools"])):
            for resource in keys:
                namespace, name = resource.split(":")
                self.assertFalse((data / namespace / "worldgen" / folder / (name + ".json")).exists(), resource)
        self.assertFalse(any(n.startswith("minecraft:") for n in named["processor_lists"]))
        self.assertIn("betterdeserttemples:main", named["processor_lists"])
        self.assertIn("dungeons_arise:mechanical_nest_main", named["processor_lists"])
        self.assertIn("dungeons_arise:keep_kayra/keep_kayra_main_0", pools["locations"])
        self.assertIn("dungeons_arise:keep_kayra/keep_kayra_start", pools["template_pools"])
        for key, values in (("processor_lists", named["processor_lists"]),
                            ("template_pools", pools["template_pools"]), ("locations", pools["locations"])):
            self.assertEqual(values, sorted(set(values)), key)
        self.assertEqual({x.split("/")[-1] for x in pools["locations"] if x.startswith("nova_structures:")},
                         {"underground_house_1", "underground_house_5", "underground_house_trap_1",
                          "underground_house_trap_5"})

    def test_hive_and_nether_structure_targets(self):
        path = ci_inputs.ROOT / "pack/kubejs/data/everlit/lithostitched/worldgen_modifier/structure_pools.json"
        rules = json.loads(path.read_text())
        locations = [n for n in rules["locations"] if n.startswith(("incendium:", "the_bumblezone:"))]
        pools = [n for n in rules["template_pools"] if n.startswith(("incendium:", "the_bumblezone:"))]
        self.assertEqual((61, 34), (len(locations), len(pools)))
        self.assertIn("incendium:castle/rooms/2x1/pyro", locations)
        self.assertIn("incendium:castle/house_2x1", pools)
        self.assertIn("incendium:castle/house_2x1_base", pools)
        self.assertIn("the_bumblezone:subway/end_sugar_cane", locations)
        self.assertIn("the_bumblezone:subway/end", pools)

    def test_structure_inventory_uses_each_entity_and_template_position(self):
        def string(text):
            return struct.pack(">H", len(text)) + text.encode()

        def entity(kind, x):
            pos = b"\x09" + string("blockPos") + struct.pack(">Biiii", 3, 3, 1, 2, 3)
            name = b"\x08" + string("id") + string("minecraft:" + kind)
            tile = b"".join(b"\x03" + string("Tile" + k) + struct.pack(">i", v)
                            for k, v in zip("XYZ", (x, 2, 3)))
            return pos + b"\x0a" + string("nbt") + name + tile + b"\x00\x00"

        raw = b"\x0a\x00\x00\x09" + string("entities") + struct.pack(">Bi", 10, 5)
        raw += entity("item_frame", 1) + entity("armor_stand", -88)
        raw += entity("item_frame", 19) + entity("painting", -21) + entity("glow_item_frame", 7) + b"\x00"
        hits, sensors = structure_inventory.inspect_template(raw)
        self.assertEqual([e["tile"][0] for e in hits], [19, -21, 7])
        self.assertEqual(sensors, [])
        with tempfile.TemporaryDirectory() as tmp:
            mods = Path(tmp)
            with zipfile.ZipFile(mods / "sample.jar", "w") as z:
                z.writestr("data/sample/structures/room.nbt", gzip.compress(raw))
                z.writestr("data/sample/structures/bad.nbt", b"\x1f\x8b")
                z.writestr("data/sample/worldgen/template_pool/room.json",
                           '{"elements": [// 包含嵌套和注释\n{"element":{"delegate":'
                           '{"location":"sample:room","processors":"dungeons_arise:mechanical_nest_main"}}}]}')
            report = structure_inventory.inventory(mods)
            self.assertEqual(report["templates"], 2)
            self.assertEqual(len(report["errors"]), 1)
            self.assertIn("bad.nbt", report["errors"][0])
            self.assertEqual(len(report["targets"]), 1)
            self.assertEqual(report["targets"][0]["entities"], hits)
            self.assertTrue(report["targets"][0]["configured"])

    def test_export_does_not_unpack_mod_structures(self):
        # Ordinary exports may contain mod JARs. Only the CurseForge gate checks
        # that the final release contains none; neither step parses their NBT.
        with tempfile.TemporaryDirectory() as directory, contextlib.redirect_stdout(io.StringIO()) as output:
            root = Path(directory)
            archive = root / "Everlit-dev.zip"
            nested = io.BytesIO()
            with zipfile.ZipFile(nested, "w") as mod:
                mod.writestr("data/test/structures/broken.nbt", b"\x1f\x8b")
            with zipfile.ZipFile(archive, "w") as zf:
                zf.writestr("manifest.json", '{"files":[]}')
                zf.writestr("overrides/kubejs/test.js", "// sample")
                zf.writestr("overrides/mods/test.jar", nested.getvalue())
                zf.writestr("overrides/mods/not-a-zip.jar", b"unreadable")
            args = ["inspect", str(archive), str(root / "export.log")]
            self.assertEqual(inspect_export.main(args), 0)
            cf_export.report(root, archive, archive)
            self.assertTrue(output.getvalue().strip().endswith("embedded=2"))
            archive.write_bytes(b"broken outer ZIP")
            self.assertEqual(inspect_export.main(args), 1)

    def test_generated_book_and_test_inputs(self):
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory)
            ci_inputs.main(out)
            wanted = json.loads((out / "recipes_wanted.json").read_text(encoding="utf-8"))
            outputs = {f["output"] for f in everlit_quests.load(ci_inputs.ROOT)["facts"]}
            self.assertEqual(sorted(outputs), wanted["fact_outputs"])
            self.assertTrue(outputs.issubset(wanted["items"]))
            expected = json.loads((out / "quests_expected.json").read_text(encoding="utf-8"))
            runs = json.loads((out / "machines_expected.json").read_text(encoding="utf-8"))["runs"]
            crafts = json.loads((out / "crafts_expected.json").read_text(encoding="utf-8"))["crafts"]
        bronze = [c for c in crafts if c["out"] == "gtceu:bronze_dust" and not c["negative"]]
        self.assertEqual(1, len(bronze))
        self.assertEqual(bronze[0]["stage"], "")
        self.assertEqual([(c["name"], c["stage"]) for c in crafts if c["stage"]],
                         [("hunt_license_ch4", "everlit_volcano_hunt")])
        self.assertCountEqual(["gtceu:copper_dust"] * 3 + ["gtceu:tin_dust"] + [""] * 5, bronze[0]["grid"])
        self.assertEqual((3, []), (bronze[0]["count"], bronze[0]["remains"]))
        # 真实上交会据任务键生成章节阶段和碎片编号，只有六座灯塔和终章能走这条路径。
        beacons = {f"ch{i}_light" for i in range(1, 7)} | {"final_light"}
        self.assertEqual(set(expected["light"]), beacons)
        self.assertTrue(all(expected["light"].values()))
        self.assertIn("salvage_floodlight", expected["ids"])
        self.assertIn("everlit:salvage/light", expected["other_advancements"])
        cases = expected["light"]["ch1_light"]
        self.assertEqual(20, len({frozenset(t[1] for t in case["tributes"]) for case in cases}))
        for case in cases:
            self.assertEqual([16, 16, 16], [t[2] for t in case["tributes"]])
            self.assertEqual([expected["ids"]["ch1_ignite"]], case["deps"])
        recipes = json.loads((ci_inputs.ROOT / "design/sheets/recipes.json").read_text(encoding="utf-8"))
        ordinary = everlit_gen.world_recipes(recipes, "ordinary")
        required = {r["id"] for r in ordinary if r["type"] in ("custom", "gtceu") and r["id"].endswith("_t1")}
        self.assertEqual(required, {r["id"] for r in runs if r["id"].endswith("_t1")})
        self.assertEqual(11, len(required))
        sheet = everlit_quests.load(ci_inputs.ROOT)
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(sheet)}
        for key in ["ch0_done", "ch1_done", "ch1_light", *quests["ch1_light"]["deps"]]:
            self.assertEqual("linear", everlit_quests._quest(quests[key])["progression_mode"])
        self.assertIn("ch1_light", quests["ch1_done"]["deps"])
        self.assertEqual(3, quests["ch1_light"]["min_deps"])
        self.assertEqual(164, sum(r["count"] for key, quest in quests.items()
                                  if key.startswith("auto1_") for r in quest.get("rewards", [])))
        for key in quests["ch1_light"]["deps"]:
            guild = key.removeprefix("ch1_tribute_")
            item = quests[key]["tasks"][0]["submit"]
            for name, n in (("first", 4), ("stock", 16)):
                q = quests[f"ch1_{guild}_{name}"]
                self.assertTrue(q["optional"])
                self.assertEqual([{"have": item, "count": n}], q["tasks"])
            for n in (8, 24):
                q = quests[f"auto1_{guild}_{n}"]
                self.assertFalse(q.get("rewards"))
                self.assertEqual([{"have": item, "count": n}], q["tasks"])

    def test_first_chapter_layout(self):
        sheet = everlit_quests.load(ci_inputs.ROOT)
        for chapter in sheet["chapters"]:
            if chapter["key"] in ("board", "shop", "challenge"):
                continue
            quests = {q["key"]: q for q in chapter["quests"] if reach.quest_chapter(q["key"]) == 1}
            edges = []
            def side(a, b, c):
                return (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0])
            for key, q in quests.items():
                if q.get("hide_dependency_lines"):
                    self.assertEqual(key, "auto1_all64")
                    self.assertEqual(len(everlit_quests._quest(q)["dependencies"]), 6)
                    continue
                for dep in q.get("deps", []):
                    if dep not in quests:
                        continue
                    a, b = quests[dep]["pos"], q["pos"]
                    dx, dy = b[0]-a[0], b[1]-a[1]
                    for name, node in quests.items():
                        if name in (key, dep):
                            continue
                        x, y = node["pos"]
                        t = max(0, min(1, ((x-a[0])*dx + (y-a[1])*dy) / (dx*dx+dy*dy)))
                        d2 = (x-a[0]-t*dx)**2 + (y-a[1]-t*dy)**2
                        self.assertGreaterEqual(d2, (.55 * node.get("size", 1))**2, (key, dep, name))
                    for u, v in edges:
                        self.assertFalse(side(a,b,u)*side(a,b,v) < 0 and side(u,v,a)*side(u,v,b) < 0,
                                         (chapter["key"], dep, key, u, v))
                    edges.append((a, b))

    def test_optional_crossing_log(self):
        sheet = everlit_quests.load(ci_inputs.ROOT)
        notes = next(c for c in sheet["chapters"] if c["key"] == "watch1")["quests"]
        keys = {q["key"] for q in notes}
        actions = {
            "watch_camp": "farmersdelight:main/place_campfire",
            "watch_market": "minecraft:adventure/trade",
            "watch_garden": "minecraft:husbandry/plant_seed",
            "watch_yard": "minecraft:husbandry/breed_an_animal",
        }
        self.assertTrue(actions.keys() <= keys)
        for q in notes:
            self.assertTrue(q.get("optional") and not q.get("rewards"))
            if q["key"] in actions:
                self.assertEqual([t.get("advancement") for t in q["tasks"]], [actions[q["key"]]])
                self.assertFalse(any("submit" in t or "check" in t for t in q["tasks"]))
            else:
                self.assertTrue(all("have" in t or t.get("check") for t in q["tasks"]))
        for _, q in everlit_quests.all_quests(sheet):
            if q["key"] not in keys:
                self.assertFalse(keys.intersection(q.get("deps", [])), q["key"])

    def test_chinese_item_names(self):
        root = ci_inputs.ROOT
        items = set(json.loads((root / "registry-snapshot/items.json").read_text(encoding="utf-8"))["ids"])
        blocks = set(json.loads((root / "registry-snapshot/blocks.json").read_text(encoding="utf-8"))["ids"])
        for ns in ("pneumaticcraft", "bloodmagic", "thermal", "nethersdelight"):
            lang = root / f"pack/kubejs/assets/{ns}/lang/zh_cn.json"
            translations = json.loads(lang.read_text(encoding="utf-8"))
            for item in items:
                namespace, path = item.split(":")
                if namespace != ns:
                    continue
                if ns == "thermal" and not path.startswith(("dynamo_", "machine_", "press_", "chiller_", "device_")):
                    continue
                kind = "block" if item in blocks else "item"
                self.assertRegex(translations[f"{kind}.{ns}.{path}"], "[一-龥]")

    def test_mod_language_overlays(self):
        root = ci_inputs.ROOT / "pack/kubejs/assets"

        def unique(pairs):
            self.assertEqual(len(pairs), len(dict(pairs)), "重复语言键")
            return dict(pairs)

        for path in root.glob("*/lang/zh_cn.json"):
            mod = path.parents[1].name
            if mod == "everlit":
                continue
            names = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique)
            for key, label in names.items():
                with self.subTest(key=key):
                    if mod == "ftblibrary":
                        self.assertTrue(key.startswith("ftblibrary.gui."))
                    elif mod == "iceandfire" and key == "bestiary_gui":
                        self.assertEqual(label, "龙之研究")
                    else:
                        # 有些库把模组名放在开头，或放在两段界面名后。只认原版文件实际使用的前缀。
                        extra = {
                            "ae2addonlib": "gui.tooltips.ae2addonlib.", "bettercombat": "text.autoconfig.bettercombat.",
                            "create_new_age": "create.tooltip.create_new_age.", "createdieselgenerators": "createdieselgenerators.ponder.",
                            "exposure": "exposure.configuration.", "incendium": "incendium.book.", "neruina": "neruina.",
                            "obscure_api": "obscure_api.tooltip.", "the_bumblezone": "the_bumblezone.midnightconfig.",
                            "zerocore": "zerocore:",
                        }
                        if mod not in extra or not key.startswith(extra[mod]):
                            self.assertEqual(mod, key.split(".")[1])
                    if key == "entity.productivebees.bee_configurable":
                        self.assertEqual(label, "%s")
                    else:
                        self.assertRegex(label, "[一-龥]")
        bees = json.loads((root / "productivebees/lang/zh_cn.json").read_text(encoding="utf-8"))
        self.assertEqual(bees["item.productivebees.bee_cage"], "蜂笼")
        self.assertEqual(sum("%s" in v for v in bees.values()), 4)
        library = json.loads((root / "ftblibrary/lang/zh_cn.json").read_text(encoding="utf-8"))
        self.assertEqual(library["ftblibrary.gui.key_reference"], "按键说明")

    def test_translated_interface_formats(self):
        # 与锁定版本英文原值逐项比过，保留参数顺序、换行、颜色、私用字形和思索的强调标记。
        sizes = {
            "ae2addonlib": 3,
            "aquamirae": 21,
            "bettercombat": 19,
            "bigreactors": 254,
            "brandonscore": 90,
            "create_new_age": 3,
            "createbigcannons": 34,
            "createdieselgenerators": 1,
            "draconicevolution": 19,
            "exposure": 1,
            "iceandfire": 1,
            "incendium": 1,
            "neruina": 20,
            "obscure_api": 3,
            "relics": 52,
            "structure_layout_optimizer": 2,
            "the_bumblezone": 8,
            "zerocore": 28,
        }
        formats = {
            "book.aquamirae.pillager_outpost_logbook.page_1": ["\n", "\n"],
            "book.aquamirae.pillager_outpost_logbook.page_2": ["\n", "\n"],
            "book.aquamirae.pillager_outpost_logbook.page_3.start": ["\n", "\n"],
            "book.aquamirae.pillager_outpost_logbook.page_4": ["\n", "\n"],
            "book.aquamirae.pillager_shelter_logbook.page_1": ["\n", "\n"],
            "book.aquamirae.pillager_shelter_logbook.page_2": ["\n", "\n"],
            "book.aquamirae.pillager_shelter_logbook.page_3": ["\n", "\n", "\n", "\n"],
            "book.aquamirae.pillager_ship_logbook.page_1": ["\n", "\n"],
            "config.structure_layout_optimizer.deduplicate_shuffled_template_pool_element_list.desc": ["\n", "\n", "\n", "\n"],
            "gui.bigreactors.reactor.controller.coreheatbar.tooltip.body": ["\n", "\n"],
            "gui.bigreactors.reactor.controller.energyratio.tooltip.body": ["\n", "\n"],
            "gui.bigreactors.reactor.controller.fuelbar.tooltip.value1": ["@0"],
            "gui.bigreactors.reactor.controller.fuelbar.tooltip.value2": ["@1"],
            "gui.bigreactors.reactor.controller.fuelbar.tooltip.value3": ["@5"],
            "gui.bigreactors.reactor.controller.fuelbar.tooltip.value4": ["@6"],
            "gui.bigreactors.reactor.controller.fuelbar.tooltip.value5": ["@2"],
            "gui.bigreactors.reactor.controller.fuelbar.tooltip.value6": ["@3"],
            "gui.bigreactors.reactor.controller.fuelbar.tooltip.value7": ["@4"],
            "gui.bigreactors.reactor.controller.wasteeject.tooltip.body": ["\n", "\n"],
            "gui.bigreactors.reactor.controlrod.insertion.input.tooltip.body": ["\n", "\n", "\n", "\n"],
            "gui.bigreactors.reactor.fluidaccessport.item.fuel": ["%1$s", "%2$d", "%3$d"],
            "gui.bigreactors.reactor.fluidaccessport.item.waste": ["%1$s", "%2$d", "%3$d"],
            "gui.bigreactors.reactor_turbine.controller.energybar.tooltip.body": ["\n", "\n"],
            "gui.bigreactors.turbine.controller.energyratio.tooltip.body": ["\n", "\n"],
            "gui.bigreactors.turbine.controller.flowrate.tooltip.body": ["\n", "\n", "\n", "\n", "\n", "\n"],
            "gui.bigreactors.turbine.controller.inductor.tooltip.body": ["\n", "\n", "\n", "\n"],
            "gui.bigreactors.turbine.controller.rotorstatus.tooltip.body": ["\n", "\n"],
            "gui.bigreactors.turbine.controller.rotorstatus.tooltip.value2": ["%1$d"],
            "gui.bigreactors.turbine.controller.rotorstatus.tooltip.value3": ["@1"],
            "gui.bigreactors.turbine.controller.rpmbar.tooltip.body": ["\n", "\n", "\n", "\n"],
            "gui.draconicevolution.entity_detector.pulse_mode.info": ["\n", "\n"],
            "gui.draconicevolution.grinder.xp_value": ["%s"],
            "gui.draconicevolution.item_config.preset_applied.msg": ["%s"],
            "hud.brandonscore.block_hud.info": ["\n"],
            "hud.brandonscore.item_hud.info": ["\n"],
            "incendium.book.altar.page1": ["\u00a7k", "\u00a7r", "\u00a7k", "\u00a7r", "\u00a7k", "\u00a7r", "\u00a7k", "\u00a7r", "\n", "\n", "\u00a7k", "\u00a7r", "\u00a7k", "\u00a7r", "\n", "\n", "\u00a7k", "\u00a7r", "\u00a7k", "\u00a7r", "\u00a7k", "\u00a7r", "\n", "\n", "\u00a7k", "\u00a7r", "\u00a7k", "\u00a7r", "\u00a7k", "\u00a7r"],
            "item.createbigcannons.block_armor_inspection_tool.tooltip.action1": ["_", "_"],
            "item.createbigcannons.block_armor_inspection_tool.tooltip.summary": ["_", "_", "_", "_", "_", "_", "_", "_"],
            "item.createbigcannons.delayed_impact_fuze.tooltip.shell_info": ["_", "%s", "%s", "_"],
            "item.createbigcannons.delayed_impact_fuze.tooltip.shell_info.item": ["%s", "%s"],
            "item.createbigcannons.delayed_inertia_fuze.tooltip.behaviour1": ["_", "_"],
            "item.createbigcannons.delayed_inertia_fuze.tooltip.chance.value": ["_", "%s", "%%", "_"],
            "item.createbigcannons.delayed_inertia_fuze.tooltip.durability.value": ["_", "%s", "_"],
            "item.createbigcannons.delayed_inertia_fuze.tooltip.shell_info": ["_", "%s", "%s", "_"],
            "item.createbigcannons.delayed_inertia_fuze.tooltip.shell_info.chance": ["_", "%s", "%%", "_"],
            "item.createbigcannons.delayed_inertia_fuze.tooltip.shell_info.item": ["%s", "%s"],
            "item.createbigcannons.delayed_inertia_fuze.tooltip.summary": ["_", "_", "_", "_", "_", "_", "_", "_"],
            "item.createbigcannons.inertia_fuze.tooltip.behaviour1": ["_", "_", "_", "_"],
            "item.createbigcannons.inertia_fuze.tooltip.chance.value": ["_", "%s", "%%", "_"],
            "item.createbigcannons.inertia_fuze.tooltip.durability.value": ["_", "%s", "_"],
            "item.createbigcannons.inertia_fuze.tooltip.shell_info.chance": ["_", "%s", "%%", "_"],
            "item.createbigcannons.inertia_fuze.tooltip.summary": ["_", "_", "_", "_", "_", "_", "_", "_"],
            "mod_gui.brandonscore.entity_filter.item.fuzzy.info": ["\n"],
            "mod_gui.brandonscore.entity_filter.item.tag_matches": ["%s"],
            "mod_gui.brandonscore.entity_filter.player.info": ["\n"],
            "mod_gui.brandonscore.entity_filter.set_stack": ["\n"],
            "obscure_api.tooltip.collapse": ["\u00a7f", "\uea17", "\u00a78"],
            "obscure_api.tooltip.expand": ["\u00a7f", "\uea16", "\u00a78"],
            "obscure_api.tooltip.knowledge": ["\u00a7f", "\uea21", "\u00a79"],
            "tooltip.relics.amphibian_boot.ability.slipping.stat.duration.value": ["%1$s"],
            "tooltip.relics.drowned_belt.ability.slots.stat.charm.value": ["%1$s"],
            "tooltip.relics.holy_locket.ability.belief.stat.amount.value": ["%1$s", "%%"],
            "tooltip.relics.holy_locket.ability.belief.stat.capacity.value": ["%1$s"],
            "tooltip.relics.holy_locket.ability.belief.stat.count.value": ["%1$s"],
            "tooltip.relics.holy_locket.ability.belief.stat.radius.value": ["%1$s"],
            "tooltip.relics.holy_locket.ability.blessing.stat.consumption.value": ["%1$s"],
            "tooltip.relics.holy_locket.ability.repentance.stat.damage.value": ["%1$s"],
            "tooltip.relics.holy_locket.ability.repentance.stat.radius.value": ["%1$s"],
            "tooltip.relics.hunter_belt.ability.slots.stat.charm.value": ["%1$s"],
            "tooltip.relics.leather_belt.ability.slots.stat.charm.value": ["%1$s"],
            "tooltip.relics.researching.info": ["%1$s"],
            "tooltip.relics.researching.relic.card.low_level": ["%1$s"],
            "zerocore:debugTool.block.tooltip2": ["%1$s"],
            "zerocore:debugTool.block.tooltip3": ["%1$s", "%2$s"],
        }
        actual = {}
        for ns, n in sizes.items():
            path = ci_inputs.ROOT / "pack/kubejs/assets" / ns / "lang/zh_cn.json"
            values = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(len(values), n, ns)
            for key, value in values.items():
                self.assertNotIn(key, actual)
                actual[key] = re.findall(r"%(?:\d+\$)?[.\d]*[dsf%]|§.|@\d+|[\ue000-\uf8ff]|\{\d+\}|\n|_", value)
        self.assertEqual({k: t for k, t in actual.items() if t}, formats)

    def test_passive_cooling_page(self):
        path = ci_inputs.ROOT / "pack/kubejs/assets/bigreactors/patchouli_books/erguide/zh_cn/entries/reactor/passive.json"
        page = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(page["name"], "被动冷却")
        self.assertEqual(page["category"], "bigreactors:reactor-operational_mode")
        self.assertEqual(page["icon"], "bigreactors:graphite_block")
        self.assertEqual(page["sortnum"], 1)
        self.assertIs(page["read_by_default"], True)
        self.assertEqual(len(page["pages"]), 1)
        self.assertEqual(page["pages"][0]["type"], "patchouli:text")
        body = page["pages"][0]["text"]
        self.assertIn("被动冷却的反应堆", body)
        self.assertEqual(re.findall(r"\$\(([^)]+)\)", body),
                         ["l:bigreactors:reactor/innerworking", "/l", "br2", "l:bigreactors:intro/first", "/l"])

    def test_default_recipe_namespace(self):
        item = "sereneseasons:calendar"
        fact = {"output": item, "type": "minecraft:crafting_shaped", "input_any": ["minecraft:clock"]}
        recipe = {"id": item, "type": "crafting_shaped", "json": {"key": {"C": {"item": "minecraft:clock"}}}}
        trace = {item: [recipe]}
        self.assertTrue(verify_boot.check_fact(fact, trace)[0])
        recipe["type"] = "other:crafting_shaped"
        self.assertFalse(verify_boot.check_fact(fact, trace)[0])
        recipe["type"] = "minecraft:crafting_shaped"
        recipe["json"] = {"result": {"item": "minecraft:clock"}}
        self.assertFalse(verify_boot.check_fact(fact, trace)[0])

    def test_shop_excludes_progression_materials(self):
        root = ci_inputs.ROOT
        sheet = everlit_quests.load(root)
        recipes = json.loads((root / "design/sheets/recipes.json").read_text(encoding="utf-8"))
        materials = {item for recipe in recipes for item in everlit_check._recipe_refs(recipe)}
        stock = {}
        exports = {}
        for chapter, quest in everlit_quests.all_quests(sheet):
            if chapter["group"] in ("main", "guild"):
                for task in quest["tasks"]:
                    materials.update(task[k] for k in ("have", "submit") if k in task)
            if chapter["key"] == "shop" and quest.get("rewards"):
                for reward in quest["rewards"]:
                    self.assertFalse(reward["item"].startswith(("everlit:kindling_", "everlit:beacon_shard_",
                                                               "everlit:tech_core_", "everlit:wick_")))
                if quest["key"].startswith("shop_export_"):
                    exports[quest["key"]] = quest
                else:
                    for reward in quest["rewards"]:
                        stock[reward["item"]] = quest["key"]
        self.assertFalse(materials.intersection(stock), sorted(materials.intersection(stock)))
        tags = {row["tag"]: row["members"] for row in everlit_gen.read_csv(root / "design/sheets/tags.csv")
                if row["kind"] == "item" and row["tag"].startswith("everlit:export_")}
        self.assertEqual(len(exports), 30)
        self.assertEqual(len(tags), 30)
        self.assertEqual(len(set(tags.values())), 30)
        for tier in range(3, 8):
            for g in reach.GUILDS:
                name = f"export_{g}_t{tier}"
                q = exports["shop_" + name]
                item = tags["everlit:" + name]
                self.assertNotIn(";", item)
                self.assertTrue(q["repeatable"] and q["optional"])
                self.assertEqual(q["tasks"], [dict(submit=COIN + g, count=3 * tier)])
                self.assertEqual(q["rewards"], [dict(item=item, count=1)])
                self.assertEqual(q["deps"], ["shop_intro", f"ch{tier}_light" if tier < 7 else "final_light"])
                self.assertNotIn("min_deps", q)
                obj = everlit_quests._quest(q)
                self.assertEqual(obj["progression_mode"], "linear")
                self.assertTrue(obj["tasks"][0]["consume_items"])
                self.assertTrue(obj["rewards"][0]["team_reward"])
        # The two legacy keys identify slots in existing saves.
        self.assertEqual("shop_ender_pearl", stock["minecraft:glow_item_frame"])
        self.assertEqual("shop_shulker_shell", stock["minecraft:spore_blossom"])

    def test_export_shop_needs_lighting_and_renewable_currency(self):
        sheet = everlit_quests.load(ci_inputs.ROOT)
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(sheet)}
        for desk in sheet["dispatch"]:
            needs = {"i:minecraft:book", "i:" + desk["block"]}
            needs.update("i:" + item for item, _ in desk["orders"])
            for tier in range(3, 8):
                q = quests[f"shop_export_{desk['guild']}_t{tier}"]
                self.assertIsNone(reach.shop_export(q, desk, tier, False, needs))
                for missing in needs:
                    self.assertIsNone(reach.shop_export(q, desk, tier, True, needs - {missing}))
                self.assertEqual(reach.shop_export(q, desk, tier, True, needs), "i:" + q["icon"])
                wrong = dict(q, tasks=[dict(submit="everlit:guild_coin", count=3 * tier)])
                self.assertIsNone(reach.shop_export(wrong, desk, tier, True, needs))

    def test_waste_lines_and_machine_runs(self):
        rows = everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])
        stages = {r["id"]: r for r in rows}
        runs = {r["id"]: r for r in ci_inputs.machine_runs(rows)}
        groups = {
            "nexus": ("minecraft:iron_ingot", "minecraft:iron_nugget"),
            "arcane": ("minecraft:quartz_block", "minecraft:quartz"),
            "expedition": ("minecraft:bone_block", "minecraft:bone_meal"),
            "builder": ("minecraft:stone_bricks", "minecraft:gravel"),
            "artisan": ("minecraft:gold_ingot", "minecraft:gold_nugget"),
        }
        checked = set()
        for guild, (binder, waste) in groups.items():
            tiers = (2, 6, 7) if guild == "artisan" else range(2 if guild in ("nexus", "builder") else 3, 8)
            for tier in tiers:
                if guild == "artisan":
                    binder, waste = (("#forge:plates/brass", "gtceu:brass_nugget") if tier == 2
                                     else groups[guild])
                panel = guild == "builder" and tier < 7
                key = f"builder_panel_t{tier}" if panel else f"press_{guild}_t{tier}"
                checked.add(key)
                run = runs[key]
                self.assertEqual(run["kind"], "create:compacting")
                part = "everlit:" + key
                self.assertEqual(stages[key]["output"], part)
                self.assertEqual(run["outputs"], [[part, 2 if panel else 1], [waste, 1]])
                if not panel:
                    self.assertEqual(run["inputs"][-1], [binder, 1])
                    self.assertNotIn(waste, [i for i, count in run["inputs"]])
                self.assertEqual(len([r for r in rows if r.get("output") == part]), 1)
        self.assertEqual(len(checked), 25)
        self.assertEqual({k for k in stages if k.startswith("press_")}, {k for k in checked if k.startswith("press_")})

    def test_high_batch_machines(self):
        recipes = everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])
        runs = {r["id"]: r for r in ci_inputs.machine_runs(recipes)}
        rows = {r["id"]: r for r in recipes}
        for tier in (6, 7):
            batch = f"boiler_batch_t{tier}"
            run = runs[batch]
            self.assertEqual((run["kind"], run["pressure"]), ("pneumaticcraft:pressure_chamber", 4.5))
            self.assertEqual(run["outputs"], [["everlit:" + batch, 1]] +
                             ([["pneumaticcraft:failed_pcb", 1]] if tier == 6 else []))
            split = runs[f"kindling_artisan_t{tier}"]
            self.assertEqual(split["kind"], "create:pressing")
            self.assertEqual(split["inputs"], [["everlit:" + batch, 1]])
            self.assertEqual(split["outputs"], [[f"everlit:kindling_artisan_t{tier}", 16]])
        self.assertEqual(runs["press_artisan_t6"]["inputs"], [["ad_astra:desh_plate", 1]] * 2 +
                         [["minecraft:gold_ingot", 1]])
        sleeve = runs["ostrum_sleeve_t7"]
        self.assertEqual((sleeve["kind"], sleeve["pressure"]), ("pneumaticcraft:pressure_chamber", 4.5))
        self.assertEqual(sleeve["inputs"], [["#everlit:export_nexus_t7", 2], ["minecraft:gold_nugget", 1]])
        self.assertEqual(sleeve["outputs"], [["everlit:ostrum_sleeve_t7", 1]])
        # 任务取证保留标签原文。机台会把标签展开成紫金板，配方采样不会。
        facts = everlit_quests.load(ci_inputs.ROOT)["facts"]
        claim, = [f for f in facts if f.get("output") == "everlit:ostrum_sleeve_t7"]
        self.assertEqual(claim["input_any"], ["everlit:export_nexus_t7"])
        trace = {claim["output"]: [{"id": sleeve["id"], "type": sleeve["kind"],
                                    "json": rows[sleeve["id"]]["json"]}]}
        self.assertTrue(verify_boot.check_fact(claim, trace)[0])
        smoke = runs["smoked_cheese_t7"]
        self.assertEqual((smoke["kind"], smoke["ticks"]), ("minecraft:smoking", 100))
        self.assertEqual(smoke["inputs"], [["ad_astra:cheese_block", 1]])
        self.assertEqual(smoke["outputs"], [["everlit:smoked_cheese_t7", 1]])
        self.assertEqual(runs["hearth_batch_t7"]["outputs"], [["everlit:hearth_batch_t7", 1],
                                                             ["mysticalagriculture:inferium_essence", 4]])
        cut = runs["kindling_harvest_t7"]
        self.assertEqual(cut["kind"], "farmersdelight:cutting")
        self.assertEqual(cut["inputs"], [["everlit:hearth_batch_t7", 1]])
        self.assertEqual(cut["outputs"], [["everlit:kindling_harvest_t7", 16]])
        self.assertEqual(rows[cut["id"]]["json"]["tool"], rows["kindling_harvest_t2"]["json"]["tool"])

    def assert_nexus_parts(self, tier, metal, grade, eut, chain):
        source = everlit_gen.read_json(ci_inputs.ROOT / "design/sheets/recipes.json", [])
        rows = {r["id"]: r for r in source}
        machines = {r["id"]: r for r in ci_inputs.machine_runs(source)}
        expected_ids = {f"nexus_part_{part}_t{tier}" for part, *_ in chain}
        self.assertEqual({k for k in rows if k.startswith("nexus_part_") and k.endswith(f"_t{tier}")}, expected_ids)
        previous = None
        for name, machine, ticks, extras, fluid, secondary in chain:
            key = f"nexus_part_{name}_t{tier}"
            recipe, rig = rows[key], machines[key]
            result = "everlit:" + key
            self.assertEqual(recipe["inputs"], ([previous] if previous else []) + extras)
            self.assertEqual(recipe["outputs"], [result] + ([f"gtceu:small_{metal}_dust"] if machine == "cutter" else []))
            self.assertEqual(recipe.get("fluid_inputs", []), [fluid] if fluid else [])
            self.assertEqual(recipe.get("fluid_outputs", []), [secondary] if secondary and " " in secondary else [])
            self.assertEqual(recipe.get("not_consumable", []), [secondary] if machine == "laser_engraver" else [])
            self.assertEqual((rig["eut"], rig["ticks"], rig["block"]), (eut, ticks, f"gtceu:{grade}_{machine}"))
            self.assertEqual(rig["verify_recipe"], f"everlit:{machine}/{key}")
            previous = result
        final = machines[f"kindling_nexus_t{tier}"]
        self.assertEqual(final["inputs"][2], [previous, 1])
        self.assertEqual(final["outputs"], [[f"everlit:kindling_nexus_t{tier}", 4 if tier == 4 else 16]])
        self.assertEqual((final["ticks"], final["eut"]), (400, eut))
        pack = machines[f"gtceu:packer/package_{metal}_small_dust"]
        self.assertEqual((pack["inputs"], pack["outputs"], pack["circuit"]),
                         ([[f"gtceu:small_{metal}_dust", 4]], [[f"gtceu:{metal}_dust", 1]], 1))

    def test_nexus_packaging_tier_4(self):
        self.assert_nexus_parts(4, "stainless_steel", "hv", 480, [
            ("pierced", "cutter", 100, ["2x gtceu:stainless_steel_plate"], "gtceu:lubricant 4", None),
            ("lined", "chemical_bath", 80, [], "gtceu:rubber 144", None),
            ("contact", "assembler", 100, ["4x gtceu:fine_electrum_wire"], None, None),
            ("sealed", "chemical_bath", 80, [], "gtceu:sulfuric_acid 100", "gtceu:diluted_sulfuric_acid 100"),
        ])
        machines = {r["id"]: r for r in ci_inputs.machine_runs([])}
        still = machines["gtceu:distillery/distill_dilute_sulfuric_to_sulfuric_acid"]
        self.assertEqual(still["fluids"], [["gtceu:diluted_sulfuric_acid", 60]])
        self.assertEqual(still["outputs"], [["fluid/gtceu:sulfuric_acid", 40]])
        self.assertEqual((still["block"], still["circuit"]), ("gtceu:hv_distillery", 1))

    def test_nexus_packaging_tier_5(self):
        self.assert_nexus_parts(5, "titanium", "ev", 1920, [
            ("fin", "cutter", 100, ["2x gtceu:titanium_plate"], "gtceu:lubricant 4", None),
            ("washed", "chemical_bath", 80, [], "gtceu:hydrochloric_acid 100", "gtceu:diluted_hydrochloric_acid 100"),
            ("grooved", "laser_engraver", 120, [], None, "gtceu:blue_glass_lens"),
            ("film", "assembler", 100, ["2x gtceu:polyethylene_plate"], None, None),
            ("potted", "fluid_solidifier", 80, [], "gtceu:polyethylene 144", None),
            ("heatsink", "electric_furnace", 100, [], None, None),
        ])
        machines = {r["id"]: r for r in ci_inputs.machine_runs([])}
        still = machines["gtceu:distillery/distill_dilute_hcl_to_hydrochloric_acid"]
        self.assertEqual(still["fluids"], [["gtceu:diluted_hydrochloric_acid", 80]])
        self.assertEqual(still["outputs"], [["fluid/gtceu:hydrochloric_acid", 40]])
        self.assertEqual((still["block"], still["circuit"]), ("gtceu:ev_distillery", 1))

    def test_nexus_packaging_tier_6(self):
        self.assert_nexus_parts(6, "hssg", "iv", 7680, [
            ("blend", "mixer", 80, ["gtceu:hssg_dust", "gtceu:carbon_dust"], None, None),
            ("green", "compressor", 80, [], None, None),
            ("sintered", "arc_furnace", 120, [], "gtceu:oxygen 100", None),
            ("annealed", "autoclave", 120, [], "gtceu:nitrogen 100", None),
            ("liner", "cutter", 100, [], "gtceu:lubricant 4", None),
            ("drilled", "laser_engraver", 120, [], None, "gtceu:red_glass_lens"),
            ("cap", "assembler", 100, ["2x gtceu:hssg_plate"], "gtceu:soldering_alloy 144", None),
        ])

    def test_exports_keep_inputs_and_quantities(self):
        root = ci_inputs.ROOT / "design/sheets"
        tags = {row["tag"]: row["members"] for row in everlit_gen.read_csv(root / "tags.csv")
                if row["tag"].startswith("everlit:export_")}
        recipes = json.loads((root / "recipes.json").read_text(encoding="utf-8"))
        # 用实际生效的普通配方比对旧指纹。专家差额及各工位由 test_expert_higher_costs 逐条核对。
        recipes = everlit_gen.world_recipes(recipes, "ordinary")
        for row in recipes:
            self.assertNotIn("expert_cost", row)
            if "world" in row:
                self.assertEqual(row.pop("world"), "ordinary")
        presses = {r["id"]: r for r in recipes if re.fullmatch(r"press_[a-z]+_t[3-7]", r["id"])}
        rows = {r["id"]: r for r in recipes}
        expanded = set()
        restored = []
        used = set()
        packages = {
            "4": ("nexus_part_sealed_t4", "nexus_part_pierced_t4", 0, "。板材先加工为封装框。"),
            "5": ("nexus_part_heatsink_t5", "nexus_part_fin_t5", 0, "。板材先加工为散热件。"),
            "6": ("nexus_part_cap_t6", "nexus_part_cap_t6", 1, "。板材先加工为封装盖。"),
        }
        batch_keys = {
            "kindling_artisan_t6": ("boiler_batch_t6", "。戴斯板先压机芯，压力室出一个大胚和废板。"),
            "kindling_artisan_t7": ("boiler_batch_t7", "。紫金板先压衬套，压力室再出一个大胚。"),
            "kindling_harvest_t7": ("hearth_batch_t7", "。奶酪块先烟熏，搅拌出一个大胚和四份下级精华。"),
        }
        for recipe in recipes:
            m = re.fullmatch("kindling_(?:blank_)?([a-z]+)_t([3-7])", recipe["id"])
            if not m:
                continue
            if m[1] == "nexus" and m[2] in packages:
                # 逐件拆回真实的板材投料。板材数来自切割或焊合配方，不可直接填原来的常数。
                finished, board, slot, suffix = packages[m[2]]
                self.assertEqual(recipe["inputs"][2], "everlit:" + finished)
                recipe["inputs"][2] = rows[board]["inputs"][slot]
                recipe["source"] = recipe["source"].removesuffix(suffix)
            # 分切不再耗别的料。把大胚、衬套和熏制还原，再让下方统一展开机芯并比对原指纹。
            if recipe["id"] in batch_keys:
                split = recipe
                batch, suffix = batch_keys[recipe["id"]]
                recipe = rows[batch]
                self.assertEqual(recipe["output"], "everlit:" + batch)
                self.assertEqual(split["json"]["ingredients"], [{"item": recipe["output"]}])
                self.assertEqual(split["refs"], [recipe["output"]])
                self.assertEqual(recipe["json"]["results"][0], {"item": recipe["output"], "count": 1})
                slot = recipe["refs"].index(recipe["output"])
                recipe["refs"][slot] = split["output"]
                recipe["json"]["results"][0] = split["json"]["result" if m[1] == "harvest" else "results"][0]
                recipe.update(id=split["id"], output=split["output"])
                recipe["source"] = recipe["source"].removesuffix(suffix)
                if m[1] == "harvest":
                    cheese = rows["smoked_cheese_t7"]["json"]
                    self.assertEqual(recipe["json"]["ingredients"][4], {"item": cheese["result"]})
                    self.assertEqual(recipe["refs"][3], cheese["result"])
                    recipe["json"]["ingredients"][4] = cheese["ingredient"]
                    recipe["refs"][3] = cheese["ingredient"]["item"]
                elif m[2] == "7":
                    sleeve = rows["ostrum_sleeve_t7"]
                    self.assertEqual(recipe["json"]["inputs"][3], {"item": sleeve["output"]})
                    self.assertEqual(recipe["refs"][3], sleeve["output"])
                    recipe["json"]["inputs"][3] = sleeve["json"]["inputs"][0]
                    recipe["refs"][3] = "#" + recipe["json"]["inputs"][3]["tag"]
            if m[1] == "builder" and m[2] in ("4", "7"):
                # 把切石的一整批折回持证工作台，仅扣掉逐项核过的新增灰浆。
                batch_id = "kiln_batch_t" + m[2]
                cut = recipe
                recipe = rows[batch_id]
                self.assertEqual(recipe["output"], "everlit:" + batch_id)
                self.assertEqual(recipe["count"], 1)
                self.assertEqual(cut["json"]["ingredient"], {"item": recipe["output"]})
                self.assertEqual(recipe["ingredients"].pop(-2), "everlit:builder_mortar_t4")
                recipe.update(id=cut["id"], count=cut["json"]["count"], output=cut["output"])
                recipe["source"] = recipe["source"].removesuffix("。另加一份砌筑灰浆，持证合一个大胚。")
            # 拆开牧场点心，扣除逐项断言的两份新增蜜脾。保留原版供料指纹。
            if recipe["id"] == "kindling_harvest_t3":
                treat = next(r for r in recipes if r["id"] == "rancher_treat")
                self.assertEqual((treat["type"], treat["output"], treat["count"]),
                                 ("shapeless", "everlit:rancher_treat", 1))
                self.assertCountEqual(treat["ingredients"], ["productivebees:honeycomb_milky", "productivebees:honey_treat"])
                self.assertEqual(recipe["json"]["ingredients"][1], {"item": "everlit:rancher_treat"})
                self.assertEqual(recipe["refs"][1], "everlit:rancher_treat")
                recipe["json"]["ingredients"][1]["item"] = recipe["refs"][1] = "productivebees:honey_treat"
            if recipe["id"] == "kindling_harvest_t4":
                self.assertEqual(recipe["json"]["ingredients"].pop(), {"item": "productivebees:honeycomb_milky"})
                self.assertEqual(recipe["refs"].pop(), "productivebees:honeycomb_milky")
            # 先把冲压件展开为原来的原料。新增辅料和废料另有逐项断言。
            # 下方沿用 2.0.1 供料指纹，任何旧材料、数量、工时或电压改变都仍会失败。
            key = f"press_{m[1]}_t{m[2]}"
            if key in presses and not (m[1] == "arcane" and recipe["type"] == "custom"):
                self.assertNotIn(key, expanded)
                expanded.add(key)
                part = "everlit:" + key
                inputs = presses[key]["json"]["ingredients"][:-1]
                self.assertIn(len(inputs), (1, 2))
                original = inputs[0]["item"]
                self.assertEqual(inputs, [{"item": original}] * len(inputs))
                if m[1] == "artisan":
                    self.assertEqual(recipe["json"]["inputs"][0], {"item": part})
                    self.assertEqual(recipe["refs"][0], part)
                    recipe["json"]["inputs"][0] = dict(type="pneumaticcraft:stacked_item",
                                                         count=len(inputs), item=original)
                    recipe["refs"][0] = original
                else:
                    slots = recipe["inputs" if m[1] == "nexus" else "ingredients"]
                    self.assertEqual(slots[0], part)
                    slots[0] = ("2x " if len(inputs) == 2 else "") + original
            # Reverse only actual ingredient tags (and the custom-recipe reference list).
            def restore(text):
                count, sep, ref = text.rpartition("x ")
                if not ref.startswith("#everlit:export_"):
                    return text
                tag = ref[1:]
                self.assertTrue(tag.endswith("_t" + m[2]))
                self.assertNotIn("_" + m[1] + "_", tag)
                used.add(tag)
                return count + sep + tags[tag]

            for key in ("ingredients", "inputs"):
                if key in recipe:
                    recipe[key] = [restore(x) for x in recipe[key]]
            if "json" in recipe:
                for key in ("ingredients", "inputs", "input"):
                    inputs = recipe["json"].get(key)
                    if isinstance(inputs, list):
                        for ing in inputs:
                            if ing.get("tag") in tags:
                                ing["item"] = restore("#" + ing.pop("tag"))
                recipe["refs"] = [tags.get(x[1:], x) if x.startswith("#") else x for x in recipe["refs"]]
            restored.append(recipe)
        self.assertEqual(expanded, set(presses))
        self.assertEqual(used, set(tags))
        # 2.0.1: all 35 final/blank recipes, including quantities, byproducts, LP and EU/t.
        digest = hashlib.sha256(json.dumps(restored, sort_keys=True).encode()).hexdigest()
        self.assertEqual(digest, "ba19f2b451667444403b38f930c13e8dda6d8b9ecdcd7c9e1ebd3d1fbd3de6b9")

    def test_weekly_order_materials_and_cooldown(self):
        sheet = everlit_quests.load(ci_inputs.ROOT)
        rules = sheet["weekly_orders"]
        self.assertEqual(rules["cooldown_seconds"], 20 * 60 * 60)
        self.assertEqual(rules["joint_tiers"], [1, 3, 5, 7])
        self.assertEqual(set(rules["pools"]), set(reach.GUILDS))
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(sheet)}
        samples = {t["have"] for q in quests.values() for t in q["tasks"] if "have" in t}
        for guild, pools in rules["pools"].items():
            self.assertEqual(len(pools), 7)
            for n, rows in enumerate(pools, 1):
                self.assertEqual(len(rows), 3)
                self.assertEqual(len({k for k, _ in rows}), 3)
                for item, count in rows:
                    self.assertIn(item, samples)
                    self.assertGreater(count, 0)
                    self.assertFalse(item.startswith(("everlit:guild_coin", "everlit:mastery_seal")))
                order = quests[f"board_{guild}_t{n}"]
                self.assertEqual(everlit_quests._quest(order)["repeat_cooldown"], 72000)
                self.assertIn(f"/everlit_order {guild} {n}", order["text"])
        self.assertEqual(sum("repeat_cooldown" in q for q in quests.values()), 42)

    def test_commissions_and_full_stores(self):
        sheet = everlit_quests.load(ci_inputs.ROOT)
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(sheet)}
        for guild in reach.GUILDS:
            for tier in range(1, 8):
                order = quests[f"board_{guild}_t{tier}"]
                self.assertTrue(order["repeatable"])
                self.assertEqual([{"submit": f"everlit:kindling_{guild}_t{tier}", "count": 8}], order["tasks"])
                self.assertEqual([{"item": COIN + guild, "count": 2 * tier}], order["rewards"])
            stock = quests[f"challenge_stock_{guild}"]
            self.assertTrue(stock["optional"])
            self.assertEqual([{"have": f"everlit:kindling_{guild}_t5", "count": 1024}], stock["tasks"])
        summary = quests["challenge_all_stock"]
        self.assertCountEqual([f"challenge_stock_{g}" for g in reach.GUILDS], summary["deps"])
        self.assertNotIn("min_deps", summary)
        self.assertEqual("linear", everlit_quests._quest(summary)["progression_mode"])
        marks = [q["have"] for q in quests["challenge_marks"]["tasks"]]
        self.assertEqual(len(marks), 20)
        extra = quests["expedition5_extra_marks"]
        self.assertTrue(extra["optional"])
        self.assertFalse(extra.get("rewards"))
        self.assertEqual(len(extra["tasks"]), 8)
        marks += [q["have"] for q in extra["tasks"]]
        self.assertCountEqual([x["id"] for x in everlit_gen.read_csv(
            ci_inputs.ROOT / "design/sheets/items.csv") if x["id"].startswith("mark_")],
            [m.removeprefix("everlit:") for m in marks])

    def test_expedition_targets(self):
        root = ci_inputs.ROOT
        loot = everlit_gen.read_csv(root / "design/sheets/loot.csv")
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(everlit_quests.load(root))}
        targets = {r["entity"]: r["item"] for r in loot}
        self.assertEqual(28, len(targets))
        self.assertEqual(28, len(set(targets.values())))
        new = {"iceandfire:" + name for name in ("fire_dragon", "ice_dragon", "lightning_dragon",
                                                "cyclops", "gorgon", "hydra")}
        new.update(("alexscaves:luxtructosaurus", "aquamirae:captain_cornelia"))
        self.assertEqual(new, {r["entity"] for r in loot[20:] if r["count"] == "2"})
        self.assertCountEqual([dict(have=targets[e], count=1) for e in new],
                              quests["expedition5_extra_marks"]["tasks"])
        for kind, field in (("structures", "structure"), ("entity_types", "entity")):
            actual = json.loads((root / f"registry-snapshot/{kind}.json").read_text())["ids"]
            self.assertTrue({r[field] for r in loot[20:] if r[field]} <= set(actual))
        for row in loot:
            js = everlit_gen.build_loot([row])
            self.assertEqual("entity.isTame()" in js, row["entity"].endswith("_dragon"))
            self.assertIn("everlit_drop_done", js)
        p = root / "pack"
        rules = p / "kubejs/data/everlit/lithostitched/worldgen_modifier/structure_lists.json"
        self.assertCountEqual([name for name in json.loads(rules.read_text())["processor_lists"]
                               if name.startswith("aquamirae:")],
                              ["aquamirae:pillager_outpost", "aquamirae:pillager_ship"])
        tags = p / "kubejs/data/l2hostility/tags/entity_types"
        blocked = json.loads((tags / "blacklist.json").read_text())
        allowed = json.loads((tags / "whitelist.json").read_text())
        self.assertTrue(allowed["replace"])
        self.assertFalse(blocked["replace"])
        self.assertTrue(set(targets) <= set(blocked["values"]))
        self.assertTrue(set(targets).isdisjoint(x if isinstance(x, str) else x["id"] for x in allowed["values"]))
        config = tomllib.loads((p / "config/l2_configs/l2hostility-common.toml").read_text())
        for key in ("enableAdaptiveLeveling", "allowSectionDifficulty", "allowExtraEnchantments",
                    "healthFactor", "damageFactor", "expDropFactor", "dimensionFactor", "distanceFactor"):
            self.assertFalse(config["scaling"][key], key)
        level = p / "kubejs/data/l2hostility/l2hostility_config/difficulty/overworld.json"
        self.assertEqual(0, json.loads(level.read_text())["levelMap"]["minecraft:overworld"]["apply_chance"])

    def test_fifth_chapter_entries(self):
        sheet = everlit_quests.load(ci_inputs.ROOT)
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(sheet)}
        gates = {"ch5_start": "ch4_done"}
        gates.update({g + "5_intro": "ch5_start" for g in ("artisan", "nexus", "arcane", "expedition")})
        for key, dep in gates.items():
            quest = everlit_quests._quest(quests[key])
            self.assertEqual([everlit_quests.object_id("quest", dep)], quest["dependencies"])
            self.assertTrue(quest["hide_until_deps_complete"])
            self.assertEqual("linear", quest["progression_mode"])
        for n in (5, 6):
            for boss in quests[f"expedition{n}_license"]["deps"]:
                self.assertFalse(quests[boss].get("optional"), boss)

    def test_bone_meal_late_or_missing(self):
        output = "minecraft:bone_meal"
        fact, = [f for f in everlit_quests.load(ci_inputs.ROOT)["facts"] if f["output"] == output
                 and f["type"] == "minecraft:crafting_shapeless" and "minecraft:bone" in f["input_any"]]
        def recipe(name, item, kind=fact["type"]):
            return {"type": kind, "id": name, "json": {"ingredients": [{"item": item}],
                    "result": {"item": output, "count": 3}}}
        trace = {output: [recipe(f"test:alt{i}", "minecraft:bone_block") for i in range(6)]}
        self.assertFalse(verify_boot.check_fact(fact, trace)[0])
        trace[output].append(recipe("test:wrong_type", "minecraft:bone", "test:grinding"))
        self.assertFalse(verify_boot.check_fact(fact, trace)[0])
        trace[output].append(recipe(output, "minecraft:bone"))
        self.assertEqual((True, output), verify_boot.check_fact(fact, trace))
        self.assertFalse(verify_boot.check_fact(fact, {output: []})[0])

    def test_bronze_dust_overlapping_recipes(self):
        fact, = [f for f in everlit_quests.load(ci_inputs.ROOT)["facts"] if "craft_inputs" in f
                 and f["output"] == "gtceu:bronze_dust"]
        output = fact["output"]
        def recipe(name, count):
            return {"type": "minecraft:crafting_shapeless", "id": name,
                    "json": {"ingredients": [{"tag": "forge:dusts/copper"}] * 3 + [{"tag": "forge:dusts/tin"}],
                             "result": {"item": output, "count": count}}}
        trace = {output: [recipe("thermal:bronze_dust_4", 4)]}
        self.assertFalse(verify_boot.check_fact(fact, trace)[0])
        trace[output].append(recipe("gtceu:shapeless/dust_bronze", 3))
        self.assertEqual((True, "gtceu:shapeless/dust_bronze"), verify_boot.check_fact(fact, trace))

    def test_first_boiler_hand_cost(self):
        facts = {f["output"]: f for f in everlit_quests.load(ci_inputs.ROOT)["facts"] if "pattern_counts" in f}
        for item, pattern, tags in (
            ("gtceu:bronze_plate", ["h", "I", "I"], {"I": "forge:ingots/bronze", "h": "gtceu:tools/crafting_hammers"}),
            ("gtceu:lp_steam_solid_boiler", ["PPP", "PwP", "BFB"],
             {"P": "forge:plates/bronze", "w": "gtceu:tools/crafting_wrenches"}),
        ):
            keys = {k: {"tag": v} for k, v in tags.items()}
            if "B" in pattern[-1]:
                keys.update(B={"item": "minecraft:bricks"}, F={"item": "minecraft:furnace"})
            raw = {"pattern": pattern, "key": keys, "result": {"item": item}}
            trace = {item: [{"type": "minecraft:crafting_shaped", "id": "test", "json": raw}]}
            self.assertTrue(verify_boot.check_fact(facts[item], trace)[0])
            raw["result"]["count"] = 2
            self.assertFalse(verify_boot.check_fact(facts[item], trace)[0])
            raw["result"]["count"] = 1
            raw["pattern"] = pattern[:-1]
            self.assertFalse(verify_boot.check_fact(facts[item], trace)[0])

    def test_cassiterite_counts(self):
        sheet = everlit_quests.load(ci_inputs.ROOT)
        item = "gtceu:crushed_cassiterite_ore"
        facts = {f["type"]: f for f in sheet["facts"] if f["output"] == item}
        for kind, count in (("gtceu:forge_hammer", 2), ("gtceu:macerator", 4)):
            fact = facts[kind]
            raw = {"content": {"count": 1, "ingredient": {"tag": "forge:raw_materials/cassiterite"}}}
            crushed = {"content": {"count": count, "ingredient": {"item": item}}}
            recipe = {"inputs": {"item": [raw]}, "outputs": {"item": [crushed]}}
            trace = {item: [{"type": kind, "id": "test", "json": recipe}]}
            self.assertTrue(verify_boot.check_fact(fact, trace)[0])
            raw["content"]["count"] = 2
            self.assertFalse(verify_boot.check_fact(fact, trace)[0])
            raw["content"]["count"] = 1
            crushed["chance"] = 1400
            self.assertFalse(verify_boot.check_fact(fact, trace)[0])
            crushed.pop("chance")
            crushed["content"]["count"] = 1
            self.assertFalse(verify_boot.check_fact(fact, trace)[0])

    def test_bilingual_prompts_and_guide_labels(self):
        root = ci_inputs.ROOT
        lang = json.loads((root / "design/sheets/lang_extra.json").read_text(encoding="utf-8"))
        zh, en = lang["zh_cn"], lang["en_us"]
        for key in ("everlit.welcome", "everlit.beacon.status", "everlit.beacon.mismatch",
                    "everlit.beacon.wrong", "everlit.beacon.lit", "everlit.beacon.unlit"):
            self.assertNotEqual(zh[key], en[key])
            self.assertEqual(zh[key].count("%s"), en[key].count("%s"))
        sheet = everlit_quests.load(root)
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(sheet)}
        for key in ("guide_tc_station", "guide_tc_gold", "guide_ars_book",
                    "guide_ars_starby", "guide_ars_magebloom"):
            self.assertIn(quests[key]["title"], quests[key]["tasks"][0]["name"])

    def test_story_contract(self):
        sheet = everlit_quests.load(ci_inputs.ROOT)
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(sheet)}
        for n in reach.CHAPTERS:
            prefix = f"ch{n}" if n < 7 else "final"
            light = quests[prefix + "_light"]
            self.assertEqual(n, reach.quest_chapter(light["key"]))
            self.assertIn({"stage": "everlit_lit_" + prefix}, [
                {"stage": r["stage"]} for r in light["rewards"] if "stage" in r])
            self.assertEqual(reach.TRIBUTES[n], light.get("min_deps", len(light["deps"])))
            self.assertEqual({(f"everlit:kindling_{g}_t{n}", 16 << (n-1)) for g in reach.GUILDS},
                             {(t["submit"], t["count"]) for key in light["deps"] for t in quests[key]["tasks"]})
            if n > 1:
                self.assertIn(f"ch{n-1}_done", quests[prefix + "_start"]["deps"])
        for n in range(5, 8):
            self.assertIn(f"builder{n-1}_permit", quests[f"builder{n}_permit"]["deps"])
        zh, en, missing = everlit_quests.lang_entries(sheet, json.loads(
            (ci_inputs.ROOT / "design/sheets/quests_en.json").read_text(encoding="utf-8")))
        self.assertFalse(missing)
        for n, tier in enumerate(("I", "II", "III", "IV"), 2):
            keys = [k for k in zh if k.startswith(f"everlit.quest.ch{n}_anchors.text")]
            self.assertTrue(any("任意行会" in zh[k] and f"tier {tier} kindling from any guild" in en[k]
                                for k in keys))
            self.assertFalse(any("符文火种" in zh[k] or "Rune Kindling" in en[k] for k in keys))

    def test_harbor(self):
        root = ci_inputs.ROOT
        sheet = everlit_quests.load(root)
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(sheet)}
        sites = sheet["harbor"]
        self.assertEqual(list(range(1, 8)), [s["id"] for s in sites])
        self.assertEqual(7, len(set(s["block"] for s in sites)))
        blocks, items = [set(json.loads((root / f"registry-snapshot/{k}.json").read_text(encoding="utf-8"))["ids"])
                         for k in ("blocks", "items")]
        extra = json.loads((root / "design/sheets/lang_extra.json").read_text(encoding="utf-8"))
        self.assertEqual(["harbor_" + str(n) + "_round" for n in range(1, 8)], quests["harbor_feast"]["deps"])
        self.assertEqual("linear", everlit_quests._quest(quests["harbor_feast"])["progression_mode"])
        for s in sites:
            n = s["id"]
            chapter = f"ch{n}" if n < 7 else "final"
            self.assertEqual("everlit_lit_" + chapter, s["stage"])
            fixtures = {s["block"], *s["fixtures"]}
            self.assertEqual(4, len(fixtures))
            self.assertTrue(fixtures <= blocks, fixtures - blocks)
            self.assertEqual(2, len(s["orders"]))
            self.assertNotEqual(s["orders"][0][0], s["orders"][1][0])
            for goods, count, pay, amount in s["orders"]:
                self.assertTrue({goods, pay} <= items)
                self.assertNotEqual(goods, pay)
                self.assertTrue(0 < count <= 64 and 0 < amount <= 64)
            last = chapter + "_light"
            for step in ("open", "first", "round"):
                key = f"harbor_{n}_{step}"
                self.assertEqual([last], quests[key]["deps"])
                self.assertEqual(f"everlit:harbor/{n}_{step}", quests[key]["tasks"][0]["advancement"])
                last = key
            for locale in ("zh_cn", "en_us"):
                for msg in ("ask0", "ask1", "story0", "story1", "locked", "service", "build"):
                    self.assertTrue(extra[locale][f"everlit.harbor.{n}.{msg}"])
        for c, q in everlit_quests.all_quests(sheet):
            if c["group"] == "harbor":
                self.assertTrue(q["optional"])
                self.assertFalse(any(t.get("submit") for t in q["tasks"]))
            else:
                self.assertFalse(any(d.startswith(("harbor_", "outbound_")) for d in q.get("deps", [])))

    def test_crossing_routes(self):
        sheet = everlit_quests.load(ci_inputs.ROOT)
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(sheet)}
        pages = {c["key"]: c for c in sheet["chapters"] if c["group"] == "crossing"}
        self.assertEqual({f"crossing{n}" for n in range(2, 7)}, set(pages))

        def check(key, deps, minimum=None):
            q = quests[key]
            self.assertEqual(deps, q["deps"], key)
            out = everlit_quests._quest(q)
            self.assertEqual("linear", out.get("progression_mode"), key)
            self.assertEqual(minimum, out.get("min_required_dependencies"), key)
            return q

        memories = []
        for n in range(2, 7):
            prefix = f"ch{n}_"
            ends = []
            page = {q["key"] for q in pages[f"crossing{n}"]["quests"]}
            for row in "abcd" if n == 2 else "abc":
                last = f"ch{n-1}_done"
                for step in range(1, 4):
                    key = f"{prefix}route_{row}{step}"
                    self.assertIn(key, page)
                    q = check(key, [last])
                    self.assertTrue(q["tasks"])
                    for t in q["tasks"]:
                        self.assertTrue(t.get("have") or t.get("advancement"))
                        self.assertFalse(t.get("submit") or t.get("check"))
                    last = key
                ends.append(last)
            seal = prefix + "project"
            self.assertEqual([{"check": True}], check(seal, ends, 2)["tasks"])
            if n == 2:
                # 只做过原三行的旧档，签收和留念的开放条件必须和改动前一模一样。
                for done in range(8):
                    count = bin(done).count("1")
                    old = [f"{prefix}route_{r}3" for i, r in enumerate("abc") if done >> i & 1]
                    for key, before in ((seal, count >= 2), (prefix + "keepsake", count == 3)):
                        q = quests[key]
                        self.assertEqual(before, len(set(old) & set(q["deps"])) >= q["min_deps"], (key, old))
            memories.append(prefix + "keepsake")
            self.assertTrue(check(memories[-1], ends, 3 if n == 2 else None)["optional"])
            self.assertTrue({seal, memories[-1]} <= page)
            light = prefix + "light"
            self.assertEqual(6, len(quests[light]["deps"]))
            for key in quests[light]["deps"]:
                check(key, [prefix + "ignite", seal])
            end_deps = [prefix + "tech_core", light]
            if n >= 5:
                dep = prefix + "tech_core"
                for index in range(9):
                    key = prefix + "dock_" + str(index)
                    step = check(key, [dep] if index else [dep, light])
                    self.assertFalse(step.get("optional"))
                    self.assertTrue(all(t.get("have") for t in step["tasks"]))
                    dep = key
                end_deps.append(dep)
            check(prefix + "done", end_deps)
        self.assertTrue(check("crossing_epilogue", memories + ["final_light"])["optional"])

    def test_nether_harvest_starts_after_first_light(self):
        source = ci_inputs.ROOT / "design/sheets"
        goods = ("minecraft:soul_sand", "minecraft:soul_soil", "minecraft:twisting_vines")
        rows = [row for row in reach.read_csv(source / "manual_edges.csv") if row["output"] in goods]
        self.assertCountEqual([(row["output"], row["inputs"], row["chapter"]) for row in rows],
                              [(item, "", "2") for item in goods])
        with tempfile.TemporaryDirectory() as directory, patch.object(reach, "ROOT", Path(directory)):
            root = Path(directory)
            reg, sheets = root / "registry", root / "design/sheets"
            reg.mkdir()
            sheets.mkdir(parents=True)
            # 排除掉落和配方，只测手工登记的采集时点。
            (sheets / "manual_edges.csv").write_bytes((source / "manual_edges.csv").read_bytes())
            quests = [{"key": f"ch{n}_harvest", "tasks": [{"have": item} for item in goods]} for n in (1, 2)]
            (sheets / "quests.json").write_text(json.dumps({"chapters": [{"quests": quests}]}))
            for name in ("recipes_all_obj", "recipes_all_json", "items", "tags_all"):
                (reg / (name + ".json")).write_text("{}")
            for expert in (False, True):
                with contextlib.redirect_stdout(io.StringIO()):
                    reach.main(root, expert=expert)
                out = json.loads((root / "reach.json").read_text(encoding="utf-8"))
                self.assertEqual({row[0] for row in out["1"]["unreachable"]}, {"i:" + item for item in goods})
                self.assertEqual(out["2"]["required"], 3)
                self.assertFalse(out["2"]["unreachable"])

    def test_oil_well_supplies_one_early_bucket_without_unlocking_planets(self):
        source = ci_inputs.ROOT / "design/sheets"
        goal = next(q for _, q in everlit_quests.all_quests(everlit_quests.load(ci_inputs.ROOT))
                    if q["key"] == "ch5_oil_reserve")
        self.assertTrue(goal["optional"])
        self.assertEqual([i["have"] for i in goal["tasks"]], ["ad_astra:oil_bucket"])
        with tempfile.TemporaryDirectory() as directory, patch.object(reach, "ROOT", Path(directory)):
            root = Path(directory)
            reg, sheets = root / "registry", root / "design/sheets"
            reg.mkdir()
            sheets.mkdir(parents=True)
            for filename in ("manual_edges.csv", "reach_gates.csv"):
                (sheets / filename).write_bytes((source / filename).read_bytes())
            # Only the oil and moon probes matter here. No other mods provide ingredients.
            tasks = [goal, dict(goal, key="ch4_oil_probe"),
                     dict(goal, key="ch5_moon_probe", tasks=[{"have": "ad_astra:moon_stone"}])]
            (sheets / "quests.json").write_text(json.dumps({"chapters": [{"quests": tasks}]}))
            for filename in ("tags_all", "recipes_all_obj", "recipes_all_json"):
                (reg / (filename + ".json")).write_text("{}")
            for bucket in (True, False):
                items = ["ad_astra:oil_bucket", "ad_astra:moon_stone"]
                if bucket:
                    items.append("minecraft:bucket")
                (reg / "items.json").write_text(json.dumps({"ids": items}))
                for expert in (False, True):
                    with contextlib.redirect_stdout(io.StringIO()):
                        reach.main(root, expert=expert)
                    result = json.loads((root / "reach.json").read_text(encoding="utf-8"))
                    self.assertIn("i:ad_astra:oil_bucket", {item for item, _ in result["4"]["unreachable"]})
                    missing = {item for item, _ in result["5"]["unreachable"]}
                    self.assertEqual("i:ad_astra:oil_bucket" not in missing, bucket)
                    self.assertIn("i:ad_astra:moon_stone", missing)

    def test_late_game_deadlocks(self):
        # 同一份任务源表，替换成最小配方图。只检查主线点灯，不要求可选任务都可达。
        with tempfile.TemporaryDirectory() as directory, patch.object(reach, "ROOT", Path(directory)):
            root = Path(directory)
            reg, sheets = root / "registry", root / "design/sheets"
            reg.mkdir()
            sheets.mkdir(parents=True)
            sheet = everlit_quests.load(ci_inputs.ROOT)
            # 为三行分别造一个来源。可使其中一项依赖本章碎片，检验会不会提前放行。
            for _, q in everlit_quests.all_quests(sheet):
                if "_dock_" in q["key"]:
                    q["tasks"] = [{"have": "everlit:commission_" + q["key"][:3]}]
                    if q["key"] == "ch5_dock_6":
                        q["tasks"] = [{"have": "#everlit:luv_assembly"}]
                if "_route_" in q["key"]:
                    q["tasks"] = [{"have": "everlit:kit_" + q["key"][:-1]}]
                    # 建造路线认标签，核对时也要按标签成员算。
                    if "_route_d" in q["key"]:
                        q["tasks"] = [{"have": "#everlit:kits"}]
            (sheets / "quests.json").write_text(json.dumps(sheet))
            (sheets / "loot.csv").write_text("entity,item,chapter\nminecraft:wither,everlit:mark_wither,2\n")
            ingredients = ["stone", "obsidian", "flint_and_steel", "soul_sand", "wither_skeleton_skull"]
            (reg / "tags_all.json").write_text("{}")
            (reg / "recipes_all_obj.json").write_text("{}")
            recipes = {}

            def make(name, item="i:minecraft:stone"):
                recipes[name] = ["minecraft:crafting_shaped", ["i:everlit:" + name], [[item]]]

            def result():
                (reg / "items.json").write_text(json.dumps({"ids": ["minecraft:" + i for i in ingredients]}))
                (reg / "recipes_all_json.json").write_text(json.dumps(recipes))
                with contextlib.redirect_stdout(io.StringIO()):
                    reach.main(root)
                return json.loads((root / "reach.json").read_text(encoding="utf-8"))

            for name in ("beacon_core", "beacon_brazier", "beacon_casing_t1", "beacon_casing_t2", "wick_l7"):
                make(name)
            for n in range(1, 7):
                make(f"tech_core_ch{n}", f"i:everlit:beacon_shard_ch{n}")
                make(f"wick_l{n}")
                make(f"beacon_lens_t{n}")
                if n > 1:
                    for row in "abc":
                        make(f"kit_ch{n}_route_{row}")
                    make(f"beacon_coil_t{n}")
                    make(f"beacon_brazier_t{n}")
            for n in range(1, 8):
                for guild in reach.GUILDS[:reach.TRIBUTES[n]]:
                    make(f"kindling_{guild}_t{n}")
            make("everlit_lamp", "i:minecraft:nether_star")
            for n in (1, 2):
                make(f"kindling_harvest_t{n}")
                make(f"kindling_expedition_t{n}")
            (reg / "tags_all.json").write_text(json.dumps({"items": {"everlit:luv_assembly": ["everlit:commission_ch5"]}}))
            for n in (5, 6):
                self.assertTrue(result()[str(n)]["lit"])
                self.assertFalse(result()[str(n)]["complete"])
                self.assertFalse(result()["7"]["complete"])
                make(f"commission_ch{n}", f"i:everlit:tech_core_ch{n}")
            # 投产验收按标签的任一可达成员登记。空标签或所有成员都不可达时，不得放行。
            (reg / "tags_all.json").write_text("{}")
            self.assertFalse(result()["5"]["complete"])
            for members, allowed in ((["missing"], False), (["missing", "commission_ch5"], True)):
                (reg / "tags_all.json").write_text(json.dumps({
                    "items": {"everlit:luv_assembly": ["everlit:" + item for item in members]}
                }))
                self.assertEqual(result()["7"]["complete"], allowed)
            self.assertTrue(result()["7"]["complete"])
            # 即使仍有另外三家能交，指定组合也不能借第四家做塔、借首领掉落或漏算下界门。
            make("kindling_builder_t1")
            routes = result()["phase1"]
            self.assertTrue(routes["no_boss"]["complete"])
            self.assertTrue(routes["no_tech"]["complete"])
            (sheets / "loot.csv").write_text("entity,item,chapter\nmowziesmobs:umvuthi,everlit:mark_umvuthi,1\n")
            make("kindling_nexus_t1", "i:everlit:mark_umvuthi")
            self.assertFalse(result()["phase1"]["no_boss"]["complete"])
            make("kindling_nexus_t1")
            (sheets / "loot.csv").write_text("entity,item,chapter\nminecraft:wither,everlit:mark_wither,2\n")
            make("wick_l1", "i:everlit:kindling_builder_t1")
            self.assertFalse(result()["phase1"]["no_tech"]["complete"])
            make("wick_l1")
            ingredients.remove("obsidian")
            self.assertTrue(all("i:minecraft:obsidian" in route["missing"] for route in result()["phase1"].values()))
            ingredients.append("obsidian")
            del recipes["kindling_builder_t1"]
            make("kit_ch2_route_a", "i:everlit:beacon_shard_ch2")
            pair = result()
            self.assertTrue(pair["7"]["complete"])
            self.assertEqual(["b", "c"], pair["2"]["project_routes"])
            self.assertTrue(pair["no_tech"]["2"]["enough"])
            make("kit_ch2_route_c", "i:everlit:beacon_shard_ch2")
            one = result()
            self.assertFalse(one["no_tech"]["2"]["enough"])
            self.assertFalse(one["2"]["lit"])
            self.assertFalse(one["7"]["complete"])
            # 机械和料理都做不出时，建造路线能和下界凑成两条。标签里没有做得出的成员就不行。
            tags = json.loads((reg / "tags_all.json").read_text())
            for member, allowed in (("missing", False), ("kit_build", True)):
                make("kit_build")
                (reg / "tags_all.json").write_text(json.dumps({
                    "items": {**tags.get("items", {}), "everlit:kits": ["everlit:" + member]}}))
                built = result()
                self.assertEqual(allowed, built["no_tech"]["2"]["enough"])
                self.assertEqual(["b", "d"] if allowed else ["b"], built["2"]["project_routes"])
            (reg / "tags_all.json").write_text(json.dumps(tags))
            make("kit_ch2_route_c")
            ingredients.remove("wither_skeleton_skull")
            self.assertFalse(result()["7"]["complete"])
            ingredients.append("wither_skeleton_skull")
            del recipes["kindling_builder_t7"]
            self.assertFalse(result()["7"]["lit"])
            make("kindling_builder_t7")
            make("kindling_harvest_t6", "i:everlit:beacon_shard_ch6")
            blocked = result()
            self.assertFalse(blocked["6"]["lit"])
            self.assertFalse(blocked["7"]["previous_complete"])
            make("kindling_harvest_t6")
            make("wick_l3", "i:everlit:tech_core_ch3")
            blocked = result()
            self.assertTrue(blocked["2"]["complete"])
            self.assertFalse(blocked["3"]["lit"])
            self.assertFalse(blocked["6"]["complete"])

    def test_infusion_requires_conversion(self):
        conversion = "mekanism:infusion_conversion"
        infuser = "mekanism:metallurgic_infusing"
        name = "mekanism:refined_obsidian"
        raw = {"recipes": [
            {"id": "dust", "type": conversion, "json": {"output": {"infuse_type": name}}},
            {"id": "atomic", "type": infuser, "json": {"chemicalInput": {"tag": name}}}]}
        dust = ("dust", conversion, ["i:" + name], [["i:mekanism:dust_refined_obsidian"]])
        alloy = ("atomic", infuser, ["i:mekanism:alloy_atomic"],
                 [["#i:" + name], ["#i:mekanism:alloys/reinforced"]])
        converted, crafted = reach.infusion_recipes([dust, alloy], raw)
        self.assertEqual(["infusion:" + name], converted[2])
        self.assertEqual(converted[2], crafted[3][0])
        self.assertEqual(alloy[3][1], crafted[3][1])
        self.assertEqual([alloy], list(reach.infusion_recipes([alloy], raw)))

    def test_optional_tool_in_sample_cannot_create_a_natural_source(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(reach, "ROOT", Path(directory)):
            root = Path(directory)
            reg, sheets = root / "registry", root / "design/sheets"
            reg.mkdir()
            sheets.mkdir(parents=True)
            base, upgrade = "test:diamond_tool", "test:netherite_tool"
            ore, block = "test:raw_ore", "test:raw_block"
            ids = [base, upgrade, ore, block]
            (reg / "items.json").write_text(json.dumps({"ids": ids}))
            (reg / "tags_all.json").write_text("{}")
            (reg / "recipes_all_obj.json").write_text("{}")
            quests = [{"key": "ch1_tools", "tasks": [{"have": item} for item in ids]}]
            (sheets / "quests.json").write_text(json.dumps({"chapters": [{"quests": quests}]}))
            recipes = {
                "upgrade": ["minecraft:smithing_transform", ["i:" + upgrade], [["i:" + base]]],
                "tool": ["test:craft", ["i:" + base], []],
                "pack": ["test:pack", ["i:" + block], [["i:" + ore]] * 9],
                "unpack": ["test:unpack", ["i:" + ore], [["i:" + block]]],
            }
            # 导出最多 64 个备选。没有原料时，抽到升级工具、抽不到或换顺序都不能凭空开工。
            tools = ["i:test:other_" + str(i) for i in range(64)]
            for options in (tools, ["i:" + upgrade] + tools[1:], tools[1:] + ["i:" + upgrade]):
                recipes["tool"][2] = [options]
                (reg / "recipes_all_json.json").write_text(json.dumps(recipes))
                with contextlib.redirect_stdout(io.StringIO()):
                    reach.main(root)
                result = json.loads((root / "reach.json").read_text(encoding="utf-8"))["1"]
                self.assertEqual(result["required"], 4)
                self.assertEqual(result["natural"], 2)
                self.assertEqual({t[0] for t in result["unreachable"]}, {"i:" + base, "i:" + upgrade})

    def test_only_mandatory_slots_can_prove_a_reversible_source(self):
        a, b, c = "i:test:a", "i:test:b", "i:test:c"
        forward = [[[b, a]], [[b], [c]]]
        reverse = [[[a]]]
        self.assertEqual(reach.reversible_sources({a: forward, b: reverse}), {a, b})
        # 同一格有独立替代项、另有独立配方，或缺少回程，都不能证明是可逆压缩。
        for inputs in ([[[b, c]]], [[[b, "#i:test:alternatives"]]], forward + [[[c]]],
                       [[[a], [b]]], [[[]]], []):
            with self.subTest(inputs=inputs):
                self.assertFalse(reach.reversible_sources({a: inputs, b: reverse}))
        self.assertFalse(reach.reversible_sources({a: forward}))
        for internal in ("i:everlit:kindling_artisan_t1", "infusion:test"):
            self.assertFalse(reach.reversible_sources({internal: [[[a]]], a: [[[internal]]]}))

    def test_missing_recipe_is_not_natural(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(reach, "ROOT", Path(directory)):
            root = Path(directory)
            reg, sheets = root / "registry", root / "design/sheets"
            reg.mkdir()
            sheets.mkdir(parents=True)
            needed = ["beacon_brazier", "beacon_casing_t1", "beacon_lens_t1", "beacon_core", "wick_l1",
                      "kindling_arcane_t1", "kindling_expedition_t1", "kindling_harvest_t1"]
            shard = "everlit:beacon_shard_ch1"
            quests = [{"key": "ch1_light", "tasks": [], "rewards": [{"item": shard}]},
                      {"key": "ch1_tribute_harvest", "tasks": [{"submit": "everlit:kindling_harvest_t1"}]}]
            (sheets / "quests.json").write_text(json.dumps({"chapters": [{"quests": quests}]}))
            ids = ["minecraft:stone", shard, "everlit:tech_core_ch1"] + ["everlit:" + name for name in needed]
            (reg / "items.json").write_text(json.dumps({"ids": ids}))
            (reg / "tags_all.json").write_text("{}")
            (reg / "recipes_all_obj.json").write_text("{}")
            recipes = {name: ["minecraft:crafting_shaped", ["i:everlit:" + name], [["i:minecraft:stone"]]]
                       for name in needed}
            recipes["core"] = ["minecraft:crafting_shapeless", ["i:everlit:tech_core_ch1"], [["i:" + shard]]]

            def report():
                (reg / "recipes_all_json.json").write_text(json.dumps(recipes))
                with contextlib.redirect_stdout(io.StringIO()):
                    reach.main(root)
                return json.loads((root / "reach.json").read_text(encoding="utf-8"))

            self.assertTrue(report()["no_tech"]["1"]["enough"])
            entry = recipes["kindling_harvest_t1"]
            entry[0] = "create:compacting"
            self.assertFalse(report()["no_tech"]["1"]["enough"])
            entry[0] = "minecraft:crafting_shaped"
            entry[2] = [["i:" + shard]]
            circular = report()
            self.assertFalse(circular["no_tech"]["1"]["enough"])
            self.assertIn("i:everlit:kindling_harvest_t1", [x[0] for x in circular["1"]["unreachable"]])
            # 第四家可以先交差时，同一配方就不会死锁。
            recipes["builder"] = ["minecraft:crafting_shaped", ["i:everlit:kindling_builder_t1"], [["i:minecraft:stone"]]]
            self.assertFalse(report()["1"]["unreachable"])
            del recipes["builder"]
            del recipes["kindling_harvest_t1"]
            result = report()
            self.assertFalse(result["no_tech"]["1"]["enough"])
            self.assertEqual("i:everlit:kindling_harvest_t1", result["1"]["unreachable"][0][0])


class ItemArtTests(unittest.TestCase):
    def test_placeholder_has_to_be_replaced(self):
        for kind in ("item", "block"):
            row = dict(id="new_workpiece", kind=kind, color="6789ab")
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as tmp, \
                    patch.object(everlit_check, "_items", return_value=[row]):
                root = Path(tmp)
                path = everlit_gen.texture_path(root, row)
                path.parent.mkdir(parents=True)
                path.write_bytes(everlit_gen.placeholder_texture(kind, row["color"]))
                errors = everlit_check.rule_textures(root)
                self.assertEqual([p[:2] for p in errors], [("FAIL", "I-02")])
                self.assertIn(row["id"], errors[0][2])

    def test_kindling_trays_show_all_seven_tiers(self):
        import everlit_textures as art
        rows = {r["id"]: r for r in everlit_gen.read_csv(art.SHEET)}
        self.assertEqual(len(set(art.TIER_METAL.values())), 7)
        for family in art.FLAMES:
            for tier in range(1, 8):
                row = rows[f"kindling_{family}_t{tier}"]
                with self.subTest(item=row["id"]):
                    image = art.draw(row)
                    self.assertEqual(image.bytes(), everlit_gen.texture_path(ci_inputs.ROOT, row).read_bytes())
                    self.assertEqual(image.px[12].count((255, 248, 220, 255)), tier)
                    self.assertIn((*art.TIER_METAL[tier][2], 255), image.px[11])

    def test_registered_textures_match_generator(self):
        import everlit_textures as art
        rows = everlit_gen.read_csv(art.SHEET)
        stamps = set()
        for row in rows:
            item = row["id"]
            with self.subTest(item=item):
                image = art.draw(row)
                self.assertIsNotNone(image)
                self.assertEqual(image.bytes(), everlit_gen.texture_path(ci_inputs.ROOT, row).read_bytes())
                self.assertNotEqual(image.bytes(), everlit_gen.placeholder_texture(row["kind"], row["color"] or "888888"))
                if item.startswith("press_"):
                    self.assertEqual(image.px[13].count((255, 248, 220, 255)), art.number_at_end(item))
                    self.assertNotIn(image.bytes(), stamps)
                    stamps.add(image.bytes())
                if item == "everlit_lamp":
                    self.assertTrue(all(p[3] == 255 for line in image.px for p in line))
                    for i in range(6):
                        x, y = (1 if i < 3 else 13), 3 + 4 * (i % 3)
                        self.assertEqual((*art.TIER_METAL[i + 1][2], 255), image.get(x, y))
        self.assertGreaterEqual(len(stamps), 17)

class ReleaseWorkflowTests(unittest.TestCase):
    """Exercise the actual release steps without GitHub credentials, an installer or network access."""

    def test_release_requires_all_six_statuses_on_one_sha(self):
        import release_gate
        import subprocess
        sha = "d" * 40
        required = ("源表校验", "模组解析", "启动测试", "导出测试", "客户端启动", "联机进服")
        rows = [{"context": name, "state": "success"} for name in required]
        self.assertEqual(set(release_gate.REQUIRED_STATUSES), set(required))

        def check(statuses, actual=sha, *, rc=0, local=0, bad_json=False):
            def run(command, **kwargs):
                if command[:2] == ["gh", "api"]:
                    self.assertEqual(command[2].split("?")[0], f"repos/owner/repo/commits/{sha}/status")
                    data = json.dumps({"sha": actual, "statuses": statuses, "state": "success"})
                    return subprocess.CompletedProcess(command, rc, "{" if bad_json else data)
                self.assertEqual(command[-1], "check")
                return subprocess.CompletedProcess(command, local, "local test")

            out = io.StringIO()
            with tempfile.TemporaryDirectory() as tmp, patch.object(release_gate, "ROOT", Path(tmp)), \
                    patch.dict(os.environ, GITHUB_REPOSITORY="owner/repo"), \
                    patch.object(release_gate.subprocess, "run", side_effect=run), contextlib.redirect_stdout(out):
                (Path(tmp) / "pack").mkdir()
                (Path(tmp) / "pack/pack.toml").write_text('version = "9.8.7-rc.1"\n')
                (Path(tmp) / "docs/releases").mkdir(parents=True)
                (Path(tmp) / "docs/releases/9.8.7-rc.1.md").write_text("notes")
                ok = release_gate.main(["gate", "9.8.7-rc.1", sha]) == 0
            self.assertIn("version=9.8.7-rc.1", out.getvalue())
            self.assertEqual(ok, "desc=检查通过" in out.getvalue())
            return ok

        self.assertTrue(check(rows))
        self.assertFalse(check(rows, "e" * 40))
        self.assertFalse(check(rows, rc=1))
        self.assertFalse(check(rows, local=1))
        self.assertFalse(check(rows, bad_json=True))
        self.assertFalse(check(rows + [{"context": "联机进服", "state": "pending"}]))
        for i, name in enumerate(required):
            with self.subTest(name=name):
                self.assertFalse(check(rows[:i] + rows[i + 1:]))
                for state in ("pending", "failure", "error"):
                    changed = rows.copy()
                    changed[i] = dict(rows[i], state=state)
                    self.assertFalse(check(changed))
        with patch.object(release_gate.subprocess, "run") as run:
            self.assertIsNone(release_gate.commit_statuses("owner/repo", "d" * 7))
            run.assert_not_called()

    def step(self, name):
        import textwrap
        source = (ci_inputs.ROOT / ".github/workflows/release.yml").read_text(encoding="utf-8")
        block, = (s for s in re.split(r"^      - ", source, flags=re.M) if f"\n        id: {name}\n" in s)
        header, script = block.split("        run: |\n", 1)
        if name == "publish":
            for gate in ("gate", "export", "embedded"):
                self.assertIn(f"steps.{gate}.outputs.ok == 'yes'", header)
        return textwrap.dedent(script)

    def shell(self, root, step, stubs, **env):
        import shutil
        import subprocess
        # Only expose the utilities used in the fixture. Real gh, packwiz and Python are absent.
        commands = root / "bin"
        commands.mkdir()
        for name in ("cat", "cut", "grep", "rm", "sha256sum"):
            (commands / name).symlink_to(shutil.which(name))
        subprocess.run([shutil.which("bash"), "-ec", stubs + "\n" + self.step(step)], cwd=root,
                       env=dict(PATH=str(commands), HOME=str(root), GITHUB_OUTPUT="result",
                                GITHUB_STEP_SUMMARY="summary", GITHUB_SHA="a" * 40,
                                GITHUB_SERVER_URL="https://example.invalid", GITHUB_REPOSITORY="org/repo",
                                **env), check=True, capture_output=True, text=True, timeout=10)
        return (root / "result").read_text().strip()

    @unittest.skipUnless(os.name == "posix" and Path("/usr/bin/sha256sum").is_file(), "Linux release runner")
    def test_release_requires_two_verified_archives(self):
        stubs = r'''
packwiz() { :; }
python() {
  if [[ $1 == tools/ci/server_export.py ]]; then
    [[ $FAIL != export ]] || return 1
    local name="Everlit-$VERSION-server.zip"
    (cd "$2" && echo server > "$name" && sha256sum "$name" > "$name.sha256")
    if [[ $FAIL == checksum ]]; then echo changed >> "$2/$name"; fi
  fi
}
bash() {
  echo "embedded=0" > "$3/cf-export.md"
  if [[ $FAIL != missing ]]; then echo client > "$3/$4"; fi
  if [[ $FAIL == unknown ]]; then echo "embedded=?"; elif [[ $FAIL != report ]]; then echo "embedded=0"; fi
}
'''
        for failure in ("", "export", "checksum", "missing", "report", "unknown", "write"):
            with self.subTest(failure=failure), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                (root / "pack").mkdir()
                out = root / "build/release"
                out.mkdir(parents=True)
                if failure == "write":
                    (out / "Everlit-1.2.3.zip.sha256").mkdir()
                result = self.shell(root, "export", stubs, VERSION="1.2.3", FAIL=failure)
                self.assertEqual(result, "ok=no" if failure else "ok=yes")
                if not failure:
                    for name in ("Everlit-1.2.3.zip", "Everlit-1.2.3-server.zip"):
                        digest = hashlib.sha256((out / name).read_bytes()).hexdigest()
                        self.assertEqual((out / (name + ".sha256")).read_text(), f"{digest}  {name}\n")

    @unittest.skipUnless(os.name == "posix" and Path("/usr/bin/sha256sum").is_file(), "Linux release runner")
    def test_release_create_and_update_send_exactly_four_assets(self):
        stubs = r'''
gh() {
  if [[ $2 == view ]]; then [[ $EXISTS == yes ]]; return; fi
  printf '%s\n' "$@" > args
  return "$RC"
}
'''
        for version, action, rc in (("1.2.3-rc.1", "create", 0), ("1.2.3", "create", 0),
                                    ("1.2.3", "upload", 0), ("1.2.3", "upload", 1)):
            with self.subTest(version=version, action=action, rc=rc), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                (root / "docs/releases").mkdir(parents=True)
                (root / f"docs/releases/{version}.md").write_text("Original notes\n")
                (root / "build/release").mkdir(parents=True)
                names = [f"Everlit-{version}{s}" for s in (".zip", ".zip.sha256", "-server.zip", "-server.zip.sha256")]
                for name in names + ["plain.zip", "internal.log"]:
                    (root / "build/release" / name).touch()
                result = self.shell(root, "publish", stubs, VERSION=version, RC=str(rc),
                                    EXISTS="yes" if action == "upload" else "no")
                self.assertEqual(result, "ok=no" if rc else "ok=yes")
                args = (root / "args").read_text().splitlines()
                self.assertEqual(args[:3], ["release", action, "v" + version])
                self.assertEqual(args[3:7], ["build/release/" + n for n in names])
                if action == "upload":
                    self.assertEqual(args[7:], ["--clobber"])
                else:
                    notes = args[args.index("--notes-file") + 1]
                    self.assertEqual(args[7:], ["--target", "a" * 40, "--title", "Everlit " + version,
                                                "--notes-file", notes] + (["--prerelease"] if "-rc." in version else []))
                    body = (root / notes).read_text()
                    self.assertIn("Original notes", body)
                    for name in names:
                        self.assertIn(f"](https://example.invalid/org/repo/releases/download/v{version}/{name})", body)


class ServerPackageTests(unittest.TestCase):
    def test_server_archive_is_deterministic_and_contains_no_mod_binary(self):
        with tempfile.TemporaryDirectory() as temp:
            target = Path(temp)
            package = server_export.export(target)
            raw = package.read_bytes()
            self.assertEqual(raw, server_export.export(target).read_bytes())
            self.assertEqual(package.with_suffix(".zip.sha256").read_text().split()[0],
                             hashlib.sha256(raw).hexdigest())
            with zipfile.ZipFile(package) as archive:
                self.assertFalse(any(name.endswith((".jar", ".class", ".zip")) for name in archive.namelist()))
                self.assertFalse(any(name.startswith(("docs/", "design/", ".github/")) for name in archive.namelist()))
                self.assertNotIn("eula.txt", archive.namelist())
                self.assertEqual({n for n in archive.namelist() if not n.startswith("pack/")}, set(server_export.EXTRAS))
                props = archive.read("server.properties").decode().splitlines()
                for setting in ("online-mode=true", "enforce-secure-profile=true", "view-distance=8",
                                "simulation-distance=6", "enable-rcon=false",
                                # 喷气背包、鞘翅类装备不被当成作弊踢出；长卡顿三分钟内不自杀；存区块不卡主线程
                                "allow-flight=true", "max-tick-time=180000", "sync-chunk-writes=false"):
                    self.assertIn(setting, props)
                flags = archive.read("user_jvm_args.txt").decode().split()
                self.assertEqual(flags[:2], ["-Xms2G", "-Xmx8G"])
                self.assertIn("-XX:+UseG1GC", flags)
                self.assertEqual(len(flags), len(set(flags)))
                self.assertTrue(all(flag.startswith("-X") for flag in flags))
                self.assertEqual(archive.read("pack/pack.toml"), (ci_inputs.ROOT / "pack/pack.toml").read_bytes())

    def test_server_only_includes_indexed_modernfix_properties(self):
        with tempfile.TemporaryDirectory() as temp:
            pack = Path(temp)
            content = b"mixin.perf.dynamic_resources=true"
            for key in ["config/modernfix-mixins.properties", "config/private.properties",
                        "defaultconfigs/modernfix-mixins.properties"]:
                file = pack / key
                file.parent.mkdir(exist_ok=True)
                file.write_bytes(content)
                index = f'[[files]]\nfile = "{key}"\nhash = "{hashlib.sha256(content).hexdigest()}"\n'
                (pack / "index.toml").write_text(index)
                sha = hashlib.sha256(index.encode()).hexdigest()
                (pack / "pack.toml").write_text(
                    f'version="test"\n[index]\nfile="index.toml"\nhash-format="sha256"\nhash="{sha}"\n')
                if key == "config/modernfix-mixins.properties":
                    self.assertEqual(server_export.inputs(pack)[1]["pack/" + key], content)
                    file.write_bytes(b"updated")
                    with self.assertRaisesRegex(ValueError, "不符合索引"):
                        server_export.inputs(pack)
                else:
                    with self.assertRaisesRegex(ValueError, "不支持的专服文件"):
                        server_export.inputs(pack)

    def test_server_export_rejects_loose_paths_jars_and_mismatched_index(self):
        with tempfile.TemporaryDirectory() as temp:
            pack = Path(temp)
            jar = pack / "mods/old.jar"
            jar.parent.mkdir()
            jar.write_bytes(b"PK")
            for key in ["mods/old.jar", "kubejs/../secrets.js", "/tmp/escape.toml", "config/stale.json"]:
                stale = pack / "config/stale.json"
                stale.parent.mkdir(exist_ok=True)
                stale.write_text("updated")
                index = f'[[files]]\nfile = "{key}"\nhash = "{hashlib.sha256(b"PK").hexdigest()}"\n'
                (pack / "index.toml").write_text(index)
                sha = hashlib.sha256(index.encode()).hexdigest()
                (pack / "pack.toml").write_text(
                    f'version="test"\n[index]\nfile="index.toml"\nhash-format="sha256"\nhash="{sha}"\n')
                with self.assertRaises(ValueError, msg=key):
                    server_export.inputs(pack)
            (pack / "index.toml").write_text("")
            with self.assertRaises(ValueError):
                server_export.inputs(pack)

    def test_server_backup_is_offline_and_preserves_world(self):
        import runpy
        kit = runpy.run_path(str(ci_inputs.ROOT / "tools/server/everlit_server.py"))
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            world = root / "world"
            self.assertIsNone(kit["backup"](root, world))
            (world / "data").mkdir(parents=True)
            (world / "level.dat").write_bytes(b"level")
            (world / "data/team.dat").write_bytes(b"team")
            (world / "session.lock").write_bytes(b"lock")
            backup = kit["backup"](root, world)
            with zipfile.ZipFile(backup) as archive:
                self.assertEqual(set(archive.namelist()), {"world/data/team.dat", "world/level.dat"})
                self.assertEqual(archive.read("world/data/team.dat"), b"team")
            self.assertEqual((world / "level.dat").read_bytes(), b"level")

    def test_tick_costs_require_complete_windows_and_count_outliers(self):
        samples = [50] * ci_inputs.TICK_SAMPLES
        def check(values):
            return list(verify_boot.tick_costs(dict(idle=values, towers=samples, danger=samples)))
        self.assertEqual(len(list(verify_boot.tick_costs(None))), 3)
        self.assertFalse(any(row[1] for row in verify_boot.tick_costs(None)))
        self.assertTrue(all(row[1] for row in check(samples)))
        for bad in ([], samples[:-1], samples + [0], None):
            self.assertFalse(check(bad)[0][1])
        self.assertTrue(check([50.0] * len(samples))[0][1])  # JsonIO 导出为双精度
        for ms in (51, -1, 0.2, float("inf"), float("nan"), True, "0"):
            self.assertFalse(check(samples[1:] + [ms])[0][1])
        worst = check([0] * (len(samples) - 1) + [40002])
        self.assertFalse(worst[0][1])
        self.assertIn("最慢 40002 ms", worst[0][2])
        self.assertTrue(worst[1][1] and worst[2][1])

    def test_server_verifies_side_and_hash(self):
        import runpy
        verify = runpy.run_path(str(ci_inputs.ROOT / "tools/server/everlit_server.py"))["verify_mods"]
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            specs = root / "pack/mods"
            specs.mkdir(parents=True)
            (root / "mods").mkdir()
            for side in ("both", "server", "client"):
                digest = hashlib.sha256(side.encode()).hexdigest()
                (specs / (side + ".pw.toml")).write_text(
                    f'side="{side}"\nfilename="{side}.jar"\n[download]\nhash-format="sha256"\nhash="{digest}"')
                if side != "client":
                    (root / "mods" / (side + ".jar")).write_bytes(side.encode())
            verify(root)
            installed = root / "mods.txt"
            check = inspect_client.client_mod_errors
            self.assertTrue(check(specs, installed))
            installed.write_text("both.jar\nclient.jar\n")
            self.assertEqual(check(specs, installed), [])
            installed.write_text("both.jar\nserver.jar\n")
            self.assertEqual(check(specs, installed), ["少装 client.jar", "多装 server.jar"])
            (root / "mods/both.jar").write_bytes(b"wrong")
            with self.assertRaises(ValueError):
                verify(root)
            (root / "mods/client.jar").write_bytes(b"client")
            with self.assertRaises(ValueError):
                verify(root)


if __name__ == "__main__":
    unittest.main()
