"""Run from the repository root with python3 tools/ci/test_phase1.py."""
import contextlib
import copy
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
import everlit_check
import everlit_gen
import everlit_quests
import reach
import verify_boot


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


class Expansion(unittest.TestCase):
    def setUp(self):
        self.book = everlit_quests.load(ci_inputs.ROOT)
        self.pages = {c["key"]: c for c in self.book["chapters"]}
        self.quests = {q["key"]: q for c in self.pages.values() for q in c["quests"]}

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
                    if q["key"] in ("ch6_start", "final_start") or q["key"].startswith("final_tribute_"):
                        self.assertTrue(q.pop("hide_until_deps_complete"))
                    if q["key"].startswith("final_tribute_"):
                        self.assertEqual(q["deps"].pop(), "ch6_done")
                self.assertEqual(legacy_page(original, n), digest)

    def test_party_payouts(self):
        seen = set()
        for key, q in self.quests.items():
            for reward in everlit_quests._quest(q).get("rewards", []):
                shared = key.startswith("shop_") or reward.get("item") == "everlit:guild_coin"
                self.assertEqual(reward.get("team_reward", False), shared, key)
                if shared:
                    self.assertNotIn(reward["id"], seen)
                    seen.add(reward["id"])
                    self.assertEqual(reward["type"], "item")
        self.assertGreaterEqual(len(seen), 119)
        for k in ("ch1_light", "final_light", "builder_permit", "master_nexus_pack"):
            self.assertFalse(any(r.get("team_reward") for r in everlit_quests._quest(self.quests[k])["rewards"]))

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
                self.assertEqual(q["tasks"], [{"submit": "everlit:guild_coin", "count": 24}])
                self.assertEqual(q["rewards"][0]["stage"], "everlit_" + base + skill)

    def test_mineral_policy(self):
        root = ci_inputs.ROOT / "pack/kubejs/data"
        for mod, rules in (("thermal", ("ore_tin", "ore_lead", "ore_silver", "ore_nickel")),
                           ("immersiveengineering", ("lead", "silver", "uranium"))):
            for rule in rules:
                path = root / mod / "forge/biome_modifier" / (rule + ".json")
                self.assertEqual(json.loads(path.read_text(encoding="utf-8")), {"type": "forge:none"})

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
        self.assertEqual(set(sites), {str(n) + r for n in range(2, 7) for r in "ac"})
        checks = [(key, t["advancement"]) for key, q in self.quests.items()
                  for t in q["tasks"] if t.get("advancement", "").startswith("everlit:quay/")]
        self.assertCountEqual(checks, [(f"ch{k[0]}_route_{k[1]}3", "everlit:quay/" + k) for k in sites])
        for k, s in sites.items():
            self.assertEqual(s["stage"], "everlit_lit_ch" + str(int(k[0]) - 1))
            self.assertEqual(len(set(s["fixtures"])), 2)
            q = self.quests[f"ch{k[0]}_route_{k[1]}3"]
            self.assertEqual(q["tasks"][-1]["advancement"], "everlit:quay/" + k)
            self.assertEqual(everlit_quests._quest(q)["progression_mode"], "linear")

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
        self.assertEqual(len({t["table"] for t in pages}), 18)
        self.assertCountEqual([t["item"] for t in pages],
                              [self.quests[key]["tasks"][0]["have"] for k in ("leaf_return","journal_end_0","journal_end_1") for key in self.quests[k]["deps"]])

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

    def test_workshop_inputs(self):
        root = ci_inputs.ROOT
        added = json.loads((root / "design/sheets/workshop_items.json").read_text())
        base = set(json.loads((root / "registry-snapshot/items.json").read_text())["ids"])
        wanted = {v for _, v in everlit_quests.item_refs(self.book) if not v.startswith(("#", "everlit:"))}
        self.assertEqual(added, sorted(wanted - base))
        # Rechiseled patterns are selected in the chisel UI. Everything else in
        # these new references must also be checked by the live recipe dump.
        patterns = {"rechiseled:" + k for k in ("iron_block_sheets", "oak_planks_mosaic", "stone_tiles")}
        traced = set(self.book["trace_only"]) | {f["output"] for f in self.book["facts"]}
        self.assertEqual(set(added) - traced, patterns)
        self.assertIn("rechiseled:chisel", traced)
        files = [tomllib.loads(p.read_text())["filename"].casefold() for p in (root / "pack/mods").glob("*.pw.toml")]
        self.assertEqual(len(files), len(set(files)), "同一 JAR 不能由两个平台重复引入")
        recipes = json.loads((root / "design/sheets/recipes.json").read_text())
        altar = next(r for r in recipes if "botanicalmachinery:runic_altar" in r.get("replaces", []))
        self.assertEqual(altar["output"], "botania:runic_altar")
        self.assertTrue({"#everlit:kindling_t1", "everlit:tech_core_ch1", "botanicalmachinery:mana_emerald"}
                        <= set(altar["key"].values()))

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
                    self.assertEqual(q["tasks"], [{"submit": "everlit:guild_coin", "count": cost}])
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
                self.assertEqual(q["tasks"], [{"submit": "everlit:guild_coin", "count": cost}])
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

    def test_shop_excludes_progression_materials(self):
        root = ci_inputs.ROOT
        sheet = everlit_quests.load(root)
        recipes = json.loads((root / "design/sheets/recipes.json").read_text(encoding="utf-8"))
        materials = {item for recipe in recipes for item in everlit_check._recipe_refs(recipe)}
        stock = {}
        for chapter, quest in everlit_quests.all_quests(sheet):
            if chapter["group"] in ("main", "guild"):
                for task in quest["tasks"]:
                    materials.update(task[k] for k in ("have", "submit") if k in task)
            if chapter["key"] == "shop" and quest.get("rewards"):
                for reward in quest["rewards"]:
                    stock[reward["item"]] = quest["key"]
        self.assertFalse(materials.intersection(stock), sorted(materials.intersection(stock)))
        # The two legacy keys identify slots in existing saves.
        self.assertEqual("shop_ender_pearl", stock["minecraft:glow_item_frame"])
        self.assertEqual("shop_shulker_shell", stock["minecraft:spore_blossom"])

    def test_commissions_and_full_stores(self):
        sheet = everlit_quests.load(ci_inputs.ROOT)
        quests = {q["key"]: q for _, q in everlit_quests.all_quests(sheet)}
        for guild in reach.GUILDS:
            for tier in range(1, 8):
                order = quests[f"board_{guild}_t{tier}"]
                self.assertTrue(order["repeatable"])
                self.assertEqual([{"submit": f"everlit:kindling_{guild}_t{tier}", "count": 8}], order["tasks"])
                self.assertEqual([{"item": "everlit:guild_coin", "count": 2 ** tier}], order["rewards"])
            stock = quests[f"challenge_stock_{guild}"]
            self.assertTrue(stock["optional"])
            self.assertEqual([{"have": f"everlit:kindling_{guild}_t5", "count": 1024}], stock["tasks"])
        summary = quests["challenge_all_stock"]
        self.assertCountEqual([f"challenge_stock_{g}" for g in reach.GUILDS], summary["deps"])
        self.assertNotIn("min_deps", summary)
        self.assertEqual("linear", everlit_quests._quest(summary)["progression_mode"])
        marks = [q["have"] for q in quests["challenge_marks"]["tasks"]]
        self.assertCountEqual([x["id"] for x in everlit_gen.read_csv(
            ci_inputs.ROOT / "design/sheets/items.csv") if x["id"].startswith("mark_")],
            [m.removeprefix("everlit:") for m in marks])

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
            for row in "abc":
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
            memories.append(prefix + "keepsake")
            self.assertTrue(check(memories[-1], ends)["optional"])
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
                if "_route_" in q["key"]:
                    q["tasks"] = [{"have": "everlit:kit_" + q["key"][:-1]}]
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
            for n in (5, 6):
                self.assertTrue(result()[str(n)]["lit"])
                self.assertFalse(result()[str(n)]["complete"])
                self.assertFalse(result()["7"]["complete"])
                make(f"commission_ch{n}", f"i:everlit:tech_core_ch{n}")
            self.assertTrue(result()["7"]["complete"])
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
