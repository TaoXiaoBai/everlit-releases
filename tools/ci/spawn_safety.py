"""从锁定的原始结构组提取权重、盐和互斥参数。默认只校验，--write 更新覆盖。"""
import argparse
import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / 'pack/kubejs/data'
GROUPS = {
    'minecraft': 'woodland_mansions ancient_cities ocean_monuments pillager_outposts',
    'mowziesmobs': 'frostmaw_spawns monasteries umvuthana_groves wrought_chambers',
    'cataclysm': ('abandoned_structures acropolis amethyst_nest ancient_factory '
                  'cursed_pyramid desert_structures frosted_prison sunken_city'),
    'iceandfire': 'gorgon_temple graveyard mausoleum',
    'aquamirae': 'outpost ship',
    'alexscaves': 'volcano licowitch_tower acid_pit forlorn_canyon',
    'ars_nouveau': 'wilden_den_set',
    'irons_spellbooks': 'catacombs evoker_fort ice_spider_den impaled_icebreaker mountain_tower pyromancer_tower',
    'betteroceanmonuments': 'ocean_monument',
    'betterdungeons': 'skeleton_dungeons small_dungeons spider_dungeons zombie_dungeons',
    'betterwitchhuts': 'witch_circle',
    'dungeons_arise': 'major_structures',
    'minecolonies': 'amazon_camp barbarian_camp desert_camp',
    'nova_structures': 'creeping_crypt illager_camp illager_hideout stray_fort undead_crypt witch_villa',
    'terralith': 'rare_dungeon underground_dungeon',
    'towns_and_towers': 'towers',
}


def guarded(original):
    placement = original['placement']
    if placement['type'] not in ('minecraft:random_spread', 'cataclysm:cataclysm_random_spread'):
        raise ValueError(placement)
    return {**original, 'placement': {'type': 'everlit:spawn_zone', 'original': placement}}


def check(server, write=False):
    missing = {f'data/{ns}/worldgen/structure_set/{key}.json'
               for ns, keys in GROUPS.items() for key in keys.split()}
    mods = sorted((server / 'mods').glob('*.jar'))
    vanilla = sorted((server / 'libraries/net/minecraft/server').glob('*/*-extra.jar'))
    if not mods or len(vanilla) != 1:
        raise ValueError('需要已安装的 Forge 专服')
    seen = set()
    for jar in vanilla + mods:
        with zipfile.ZipFile(jar) as archive:
            for name in sorted(missing.intersection(archive.namelist())):
                # Dungeons and Taverns 已覆盖原版林地府邸，保留生效的版本。
                if jar in vanilla and name == 'data/minecraft/worldgen/structure_set/woodland_mansions.json':
                    continue
                if name in seen:
                    raise ValueError(f'多个来源 {name}')
                seen.add(name)
                target = DATA.parent / name
                raw = re.sub(rb'//[^\n]*', b'', archive.read(name))
                expected = guarded(json.loads(raw))
                if write:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_text(json.dumps(expected, indent=2) + '\n', encoding='utf-8')
                if json.loads(target.read_text(encoding='utf-8')) != expected:
                    raise ValueError(f'结构组与锁定版本不一致 {name}')
    if seen != missing:
        raise ValueError(sorted(missing - seen))
    print(f'出生区结构组 {len(seen)}/{len(missing)}，原权重、布局和互斥区一致')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('server', type=Path)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    check(args.server, args.write)
