"""Everlit 专服。正常使用先 install，在本机阅读并同意 EULA 后再 start。"""
import argparse
from datetime import datetime, timezone
from functools import partial
import hashlib
import http.server
import os
from pathlib import Path
import shutil
import subprocess
import threading
import tomllib
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent
FORGE = '1.20.1-47.4.10'
INSTALLERS = {
    'forge-installer.jar': (
        f'https://maven.minecraftforge.net/net/minecraftforge/forge/{FORGE}/forge-{FORGE}-installer.jar',
        '1912760b4cb6b803d8a826de603c9076b1da71ec2765e9a1f8c1ca78f65278e3'),
    'packwiz-installer-bootstrap.jar': (
        'https://github.com/packwiz/packwiz-installer-bootstrap/releases/download/v0.0.3/packwiz-installer-bootstrap.jar',
        'a8fbb24dc604278e97f4688e82d3d91a318b98efc08d5dbfcbcbcab6443d116c'),
    'packwiz-installer.jar': (
        'https://github.com/packwiz/packwiz-installer/releases/download/v0.5.14/packwiz-installer.jar',
        'c9f646908d340d84773948a9a7d98bc1dae250d35e1016dc6e2b8459760b5598'),
}


def digest(file, algorithm='sha256'):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream, algorithm).hexdigest()


def fetch(name):
    url, expected = INSTALLERS[name]
    target = ROOT / name
    if not target.exists():
        tmp = target.with_suffix('.jar.part')
        with urllib.request.urlopen(url, timeout=120) as source, tmp.open('wb') as out:
            shutil.copyfileobj(source, out)
        if digest(tmp) != expected:
            raise ValueError(f'安装器校验失败 {url}')
        tmp.replace(target)
    if digest(target) != expected:
        raise ValueError(f'请检查已存在的安装器 {name}')


def verify_mods(root):
    expected = {}
    for spec in (root / 'pack/mods').glob('*.pw.toml'):
        data = tomllib.loads(spec.read_text(encoding='utf-8'))
        if data['side'] in ('both', 'server'):
            expected[data['filename']] = data['download']
    installed = {p.name: p for p in (root / 'mods').glob('*.jar')}
    if not expected or installed.keys() != expected.keys():
        raise ValueError(f'专服模组缺失或多余 {sorted(installed.keys() ^ expected.keys())}')
    for name, entry in expected.items():
        if digest(installed[name], entry['hash-format']) != entry['hash']:
            raise ValueError(f'专服模组校验失败 {name}')
    print(f'专服模组校验通过 {len(expected)}')


def install_mods():
    for name in ('packwiz-installer-bootstrap.jar', 'packwiz-installer.jar'):
        fetch(name)
    handler = partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT / 'pack'))
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            subprocess.run([
                'java', '-jar', 'packwiz-installer-bootstrap.jar', '--bootstrap-no-update',
                '--bootstrap-main-jar', 'packwiz-installer.jar', '-g', '-s', 'server',
                f'http://127.0.0.1:{server.server_port}/pack.toml',
            ], cwd=ROOT, check=True)
        finally:
            server.shutdown()
            thread.join()
    verify_mods(ROOT)


def backup(root, world):
    if not (world / 'level.dat').is_file():
        return None
    target = root / 'backups'
    target.mkdir(exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-%f')
    path = target / f'everlit-{stamp}.zip'
    temp = path.with_suffix('.partial')
    with zipfile.ZipFile(temp, 'x', zipfile.ZIP_DEFLATED) as archive:
        for file in sorted(world.rglob('*')):
            if file.is_symlink():
                raise ValueError(f'请单独备份符号链接 {file}')
            if file.is_file() and file.name != 'session.lock':
                archive.write(file, file.relative_to(root))
    with zipfile.ZipFile(temp) as archive:
        if archive.testzip() is not None:
            raise ValueError('备份校验失败，未启动')
    temp.rename(path)
    print('启动前备份', path)
    return path


def start():
    if not (ROOT / 'eula.txt').exists() or 'eula=true' not in (ROOT / 'eula.txt').read_text().splitlines():
        raise SystemExit('请先阅读 https://aka.ms/MinecraftEULA 并自行决定是否接受，见 SERVER.md')
    settings = (ROOT / 'server.properties').read_text(encoding='utf-8').splitlines()
    name = next((row.split('=', 1)[1] for row in reversed(settings) if row.startswith('level-name=')), 'world')
    world = ROOT / name
    if not name or name in ('.', '..', 'pack', 'backups') or world.resolve().parent != ROOT or world.is_symlink():
        raise ValueError('请使用专服目录下的独立世界文件夹')
    backup(ROOT, world)
    args = 'win_args.txt' if os.name == 'nt' else 'unix_args.txt'
    command = ['java', '@user_jvm_args.txt', f'@libraries/net/minecraftforge/forge/{FORGE}/{args}', 'nogui']
    os.chdir(ROOT)
    os.execvp('java', command)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['install', 'install-mods', 'verify', 'start'])
    action = parser.parse_args().action
    versions = tomllib.loads((ROOT / 'pack/pack.toml').read_text(encoding='utf-8'))['versions']
    if FORGE != versions['minecraft'] + '-' + versions['forge']:
        raise ValueError('Forge 版本与清单不符，请使用配套的服务端包')
    if action == 'start':
        start()
    elif action == 'verify':
        verify_mods(ROOT)
    else:
        if (ROOT / 'world/level.dat').exists() or (ROOT / 'mods').exists():
            raise SystemExit('请在新解压的空白实例安装，保留原世界并按 SERVER.md 迁移。')
        if action == 'install':
            fetch('forge-installer.jar')
            subprocess.run(['java', '-jar', 'forge-installer.jar', '--installServer'], cwd=ROOT, check=True)
        install_mods()


if __name__ == '__main__':
    main()
