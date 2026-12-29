"""以 packwiz 索引为准导出专服安装包。公开产物不含安装器、模组或游戏文件。"""
import hashlib
import re
import sys
import tomllib
from pathlib import Path, PurePosixPath
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[2]
EXTRAS = ('everlit_server.py', 'SERVER.md', 'server.properties', 'user_jvm_args.txt')


def inputs(pack):
    spec = (pack / 'pack.toml').read_bytes()
    meta = tomllib.loads(spec.decode())
    index = (pack / 'index.toml').read_bytes()
    expected = {'file': 'index.toml', 'hash-format': 'sha256', 'hash': hashlib.sha256(index).hexdigest()}
    if meta['index'] != expected:
        raise ValueError('索引校验失败')
    files = {'pack/pack.toml': spec, 'pack/index.toml': index}
    for row in tomllib.loads(index.decode())['files']:
        key = row['file']
        path = PurePosixPath(key)
        if (not path.parts or path.parts[0] not in ('mods', 'config', 'defaultconfigs', 'kubejs')
                or '..' in path.parts or str(path) != key or '\\' in key or ':' in key
                or (key not in ('config/modernfix-mixins.properties', 'config/packetfixer.properties',
                                 'kubejs/assets/minecraft/texts/splashes.txt')
                    and path.suffix not in {'.json', '.js', '.toml', '.yaml', '.png', '.snbt', '.mcmeta'})
                or 'pack/' + key in files or (pack / key).resolve() != pack.resolve() / key):
            raise ValueError(f'不支持的专服文件 {key}')
        value = (pack / key).read_bytes()
        if hashlib.sha256(value).hexdigest() != row['hash'] or value.startswith(b'PK\x03\x04'):
            raise ValueError(f'文件内容不符合索引或包含压缩包 {key}')
        files['pack/' + key] = value
    return meta['version'], files


def export(target, root=ROOT):
    version, files = inputs(root / 'pack')
    if not re.fullmatch(r'[0-9A-Za-z][0-9A-Za-z._+-]*', version):
        raise ValueError('不支持的版本号')
    for name in EXTRAS:
        files[name] = (root / 'tools/server' / name).read_bytes()
    target.mkdir(parents=True, exist_ok=True)
    out = target / f'Everlit-{version}-server.zip'
    with ZipFile(out, 'w') as archive:
        for name, data in sorted(files.items()):
            archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
    with ZipFile(out) as archive:
        if archive.testzip() or set(archive.namelist()) != set(files):
            raise ValueError('专服包校验失败')
    digest = hashlib.sha256(out.read_bytes()).hexdigest()
    out.with_suffix('.zip.sha256').write_text(f'{digest}  {out.name}\n', encoding='ascii')
    return out


if __name__ == '__main__':
    print(export(Path(sys.argv[1])))
