"""用服务器载入的矿物配方、加工批量和配置核对各章最高主产量。"""
import json
import math
import re
import tomllib
from collections import Counter

LIMIT = (0, 2, 2, 2, 3, 4, 5, 5)
# 首次解锁章节，最低配方覆盖数。换模组后不能把漏读当作产量下降。
MACHINES = {
    'gtceu:macerator': (1, 1760), 'tconstruct:ore_melting': (1, 84),
    'immersiveengineering:hammer_crushing': (1, 26),
    'immersiveengineering:crusher': (2, 48), 'immersiveengineering:arc_furnace': (2, 40),
    'create:crushing': (2, 96), 'thermal:smelter': (3, 36), 'thermal:pulverizer': (3, 31),
    'enderio:sag_milling': (3, 9), 'powah:energizing': (3, 3), 'occultism:crushing': (3, 59),
    'bloodmagic:arc': (4, 19), 'mekanism:enriching': (4, 30), 'mekanism:crushing': (4, 1),
    'mekanism:purifying': (4, 21), 'mekanism:injecting': (5, 21), 'mekanism:dissolution': (6, 21)
}
GATES = {
    2: ('brass_casing', 'light_engineering', 'heavy_engineering'),
    3: ('machine_frame', 'void_chassis', 'powah_dielectric_casing', 'golden_sacrificial_bowl'),
    4: ('steel_casing', 'alchemical_reaction_chamber', 'summon_djinni_crusher'),
    5: ('chemical_injection_chamber', 'summon_afrit_crusher'),
    6: ('chemical_dissolution_chamber', 'summon_marid_crusher'),
}
REQUIRES = {
    'thermal:machine_smelter': 'thermal:machine_frame', 'thermal:machine_pulverizer': 'thermal:machine_frame',
    'enderio:sag_mill': 'enderio:void_chassis', 'powah:crafting/energizing_orb': 'powah:dielectric_casing',
    'mekanism:enrichment_chamber': 'mekanism:steel_casing', 'mekanism:crusher': 'mekanism:steel_casing',
    'mekanism:purification_chamber': 'mekanism:enrichment_chamber',
    'everlit:home_chemical_injection_chamber': 'mekanism:purification_chamber',
    'everlit:home_chemical_dissolution_chamber': 'mekanism:steel_casing'
}
for mode, chamber in [('purifying', 'purification_chamber'), ('injecting', 'chemical_injection_chamber')]:
    for grade in ('basic', 'advanced', 'elite', 'ultimate'):
        REQUIRES[f'mekanism:factory/{grade}/{mode}'] = 'mekanism:' + chamber
        chamber = f'{grade}_{mode}_factory'
ORE = re.compile(r'forge:(?:ores/|raw_materials/|storage_blocks/raw_)|immersiveengineering:(deepslate_)?ore_|'
                 r':ancient_debris"|_ore"|powah:(deepslate_)?uraninite_ore')


def item(stack):
    return stack.get('base_ingredient', stack).get('item')


def count(stack):
    return stack.get('count', 1)


def max_output(key, r, recipes, rates):
    """主产品同种抽取全中时的数量。粗矿块、批次和浆液另按实际单位折算。"""
    kind = r['type']
    if kind == 'gtceu:macerator':
        hammer = key.replace('macerator/macerate_', 'forge_hammer/hammer_')
        base = recipes[hammer]
        if base['inputs'] != r['inputs']:
            raise ValueError(f'{key} 与锻造锤输入不同')
        product, *extra = [s['content'] for s in r['outputs']['item']]
        material = product['ingredient']['item'].split(':')[1].removeprefix('crushed_').removesuffix('_ore')
        bonus = sum(count(s) for s in extra if s.get('item', '').split(':')[-1] in
                    (material, material + '_dust', material + '_gem'))
        return (count(product) + bonus) / count(base['outputs']['item'][0]['content'])
    ing = r.get('input', r.get('ingredient', r.get('ingredients', r.get('itemInput'))))
    text = json.dumps(ing)
    if not ORE.search(text):
        return None
    units = 9 if 'forge:storage_blocks/raw_' in text else 1
    if kind.startswith('mekanism:'):
        units *= ing.get('amount', 1)
        if kind == 'mekanism:dissolution':
            metal = r['output']['slurry'].split('dirty_')[1]
            crystal = recipes[f'mekanism:processing/{metal}/crystal/from_slurry']
            return r['output']['amount'] * count(crystal['output']) / (units * crystal['input']['amount'])
        return count(r['output']) / units
    if kind.startswith('thermal:'):
        main = r['result'][0]
        if not main.get('locked') or 'chance' not in main:
            raise ValueError(f'{key} 仍可通过催化剂叠乘')
        return math.ceil(main['chance']) * count(main) / units
    if kind == 'enderio:sag_milling':
        if r.get('bonus') != 'none':
            raise ValueError(f'{key} 仍接受研磨球加成')
        # 前两项包括同种粉末，第三、四项为异种副产品。
        return sum(count(x['item']) for x in r['outputs'][:2]) / units
    if kind == 'create:crushing':
        name = item(r['results'][0])
        factor = 9 if name == 'minecraft:gold_nugget' else 1
        total = sum(count(x) for x in r['results'] if item(x) == name)
        if ':raw_' in name and total > units:
            raise ValueError(f'{key} 粗矿可以重复送入增产机')
        return total / (factor * units)
    if kind.startswith('immersiveengineering:'):
        main = r['results'][0] if 'results' in r else r['result']
        return (count(main) + sum(count(x['output']) for x in r.get('secondaries', [])
                                  if item(x['output']) == item(main))) / units
    if kind == 'tconstruct:ore_melting':
        # 比较熔化炉、冶炼炉和铸造炉，1 锭 90 mB、1 宝石 100 mB。
        factors = {'metal': ('nuggetsPerMetal', 90 * 9), 'gem': ('shardsPerGem', 100 * 4)}
        field, scale = factors[r['rate']]
        return max(v[field] for v in rates.values()) * r['result']['amount'] / (scale * units)
    if kind == 'bloodmagic:arc':
        main = r['output']
        return (count(main) + sum(count(x['type']) for x in r.get('addedoutput', [])
                                  if item(x['type']) == item(main))) / r['inputsize']
    if kind == 'powah:energizing':
        # 不用时运挖出贫、普通、富矿分别给 1、2、4 份粗矿。
        units = 4 if key.endswith('_dense') else 1 if key.endswith('_poor') else 2
    return count(r['result']) / units


def verify(recipes, loaded, server):
    try:
        rates = tomllib.loads((server / 'config/tconstruct-common.toml').read_text())['recipes']['ore_rates']
        jobs = tomllib.loads((server / 'world/serverconfig/occultism-server.toml').read_text())['spirit_job']
        scales = [jobs[f'tier{i}CrusherOutputMultiplier'] for i in range(1, 5)]
        for chapter, gates in GATES.items():
            for name in gates:
                key = 'everlit:home_' + name
                recipe = recipes[key]
                uses = json.dumps(recipe.get('key', recipe.get('ingredients')))
                if key not in loaded or f'"everlit:tech_core_ch{chapter - 1}"' not in uses:
                    return False, f'{key} 未载入或少工艺核心'
                if name.startswith('summon_'):
                    if 'occultism:ritual/' + name in loaded or recipe['spirit_job_type'] != f'occultism:crush_tier{chapter - 2}':
                        return False, f'{key} 旧仪式仍在或粉碎灵等级不符'
        for key, required in REQUIRES.items():
            if key not in loaded or not any(x.get('item') == required for x in recipes[key]['key'].values()):
                return False, f'{key} 缺少 {required}'
        counts = Counter()
        highest = [0] * len(LIMIT)
        for key, r in recipes.items():
            kind = r.get('type')
            if kind not in MACHINES:
                continue
            chapter = MACHINES[kind][0]
            ratio = max_output(key, r, recipes, rates)
            if ratio is None:
                continue
            if key not in loaded:
                return False, key + ' 未注册'
            counts[kind] += 1
            multipliers = scales if kind == 'occultism:crushing' and not r['ignore_crushing_multiplier'] else [1]
            for tier, multiplier in enumerate(multipliers, chapter):
                value = ratio * multiplier
                if not 0 < value <= LIMIT[tier]:
                    return False, f'{key} 第{tier}章 {value:g} 倍，上限 {LIMIT[tier]}'
                highest[tier] = max(highest[tier], value)
        for kind, (_, minimum) in MACHINES.items():
            if counts[kind] < minimum:
                return False, f'{kind} 只读到 {counts[kind]}/{minimum} 条'
        for chapter in range(1, len(LIMIT)):
            highest[chapter] = max(highest[chapter - 1], highest[chapter])
        return True, f'{sum(counts.values())} 条，第一至七章最高 ' + '、'.join(f'{x:g}' for x in highest[1:]) + ' 倍'
    except (OSError, KeyError, ValueError, TypeError, IndexError, ZeroDivisionError) as error:
        return False, f'无法核对 {error}'
