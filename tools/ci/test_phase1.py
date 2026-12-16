"""Run from the repository root with python3 tools/ci/test_phase1.py."""
import contextlib
import hashlib
import tomllib
import zipfile
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import cf_export
import ci_inputs
import inspect_export
import everlit_quests
import reach
import verify_boot


class PhaseOne(unittest.TestCase):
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

    def test_generated_book_and_test_inputs(self):
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory)
            ci_inputs.main(out)
            expected = json.loads((out / "quests_expected.json").read_text(encoding="utf-8"))
            runs = json.loads((out / "machines_expected.json").read_text(encoding="utf-8"))["runs"]
        cases = expected["light"]["ch1_light"]
        self.assertEqual(20, len({frozenset(t[1] for t in case["tributes"]) for case in cases}))
        for case in cases:
            self.assertEqual([16, 16, 16], [t[2] for t in case["tributes"]])
            self.assertEqual([expected["ids"]["ch1_ignite"]], case["deps"])
        recipes = json.loads((ci_inputs.ROOT / "design/sheets/recipes.json").read_text(encoding="utf-8"))
        required = {r["id"] for r in recipes if r["type"] in ("custom", "gtceu") and r["id"].endswith("_t1")}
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
        for ns in ("pneumaticcraft", "bloodmagic", "thermal"):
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
                    self.assertEqual(mod, key.split(".")[1])
                    if key == "entity.productivebees.bee_configurable":
                        self.assertEqual(label, "%s")
                    else:
                        self.assertRegex(label, "[一-龥]")
        bees = json.loads((root / "productivebees/lang/zh_cn.json").read_text(encoding="utf-8"))
        self.assertEqual(bees["item.productivebees.bee_cage"], "蜂笼")
        self.assertEqual(sum("%s" in v for v in bees.values()), 4)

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


if __name__ == "__main__":
    unittest.main()
