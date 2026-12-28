"""Attach public previews and link bulk downloads to immutable ordinary Git."""
from pathlib import Path
import hashlib
import json
import os
import re
import shutil
from urllib.parse import quote, unquote, urlsplit

from sphinx.errors import ExtensionError


def _sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(8 << 20), b''):
            digest.update(chunk)
    return digest.hexdigest()


def attach(app, error):
    if error is not None or app.builder.name not in ('html', 'dirhtml', 'singlehtml'):
        return
    release = json.loads((Path(app.confdir).parent / 'public-assets.json').read_text(encoding='utf-8'))
    revision = release.get('revision', '')
    if (release.get('schema') != 'pomvg.public-doc-assets.v1'
            or release.get('repository') != 'pose-only-vision/PoSDK'
            or not re.fullmatch(r'[0-9a-f]{40}', revision)):
        raise ExtensionError('Invalid public documentation asset release')
    source = Path(app.confdir).parent / 'benchmark-assets/eval_data'
    manifest = source / 'manifest.json'
    if _sha256(manifest) != release.get('manifest_sha256'):
        raise ExtensionError('Public benchmark manifest differs from its release')
    data = json.loads(manifest.read_text(encoding='utf-8'))
    if data.get('schema') != 'posdk.benchmark-assets.v1':
        raise ExtensionError('Unrecognized public benchmark asset manifest')
    inventory = data.get('files')
    if not isinstance(inventory, list) or len(inventory) > 20000:
        raise ExtensionError('Invalid public benchmark asset inventory')
    output = Path(app.outdir) / 'eval_data'
    output.mkdir(parents=True, exist_ok=True)
    seen = set()
    external = {}
    base = ('https://raw.githubusercontent.com/pose-only-vision/PoSDK/'
            + revision + '/docs/benchmark-assets/eval_data/')
    for entry in inventory:
        relative = Path(entry['path'])
        if (relative.is_absolute() or '..' in relative.parts or not relative.parts
                or relative.parts[0] != 'public' or str(relative) in seen):
            raise ExtensionError('Invalid public benchmark asset path')
        seen.add(str(relative))
        # Preview videos and figures stay with the documentation. Original
        # recordings and PLY downloads live on the retained assets branch;
        # these URLs use a commit SHA and never use Git LFS.
        if relative.suffix == '.ply' or relative.name == 'video.mp4':
            external[str(relative)] = base + quote(str(relative), safe='/')
            continue
        original = source / relative
        target = output / relative
        if (original.is_symlink() or not original.resolve().is_relative_to(source.resolve())
                or not original.is_file() or original.stat().st_size != entry['bytes']
                or _sha256(original) != entry['sha256']):
            raise ExtensionError('Public benchmark download differs from its manifest: ' + str(relative))
        if not target.resolve().is_relative_to(output.resolve()) or target.is_symlink():
            raise ExtensionError('Public benchmark output path escapes its directory')
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.exists():
            if target.stat().st_size == entry['bytes'] and _sha256(target) == entry['sha256']:
                continue
            target.unlink()
        try:
            os.link(original, target)
        except OSError:
            shutil.copyfile(original, target)
    shutil.copyfile(manifest, output / 'manifest.json')
    (output / 'external-downloads.json').write_text(
        json.dumps(external, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    references = re.compile(r'(?:\.\./)+eval_data/([^\s\"\'<>]+)')
    def replace(match):
        address = urlsplit(match.group(1))
        target = external.get(unquote(address.path))
        if target is None:
            return match.group(0)
        return (target + ('?' + address.query if address.query else '')
                + ('#' + address.fragment if address.fragment else ''))
    for page in Path(app.outdir).rglob('*.html'):
        before = page.read_text(encoding='utf-8')
        after = references.sub(replace, before)
        if after != before:
            page.write_text(after, encoding='utf-8')
    _attach_v300(app, release)
    _attach_v300_glomap_updated(app, release)
    _attach_v300_openmvg_rs(app, release)


def _attach_v300(app, release):
    v3 = release.get('v3_0_0')
    if not isinstance(v3, dict):
        return
    revision = v3.get('revision', '')
    prefix = v3.get('prefix', '')
    if not re.fullmatch(r'[0-9a-f]{40}', revision) or prefix != 'eval_data_v2_2_0':
        raise ExtensionError('Invalid v3.0.0 public documentation asset release')
    manifest = Path(app.confdir).parent / 'benchmark-assets' / prefix / 'manifest.json'
    if not manifest.is_file() or _sha256(manifest) != v3.get('manifest_sha256'):
        raise ExtensionError('v3.0.0 public benchmark manifest differs from its release')
    data = json.loads(manifest.read_text(encoding='utf-8'))
    if data.get('schema') != 'posdk.benchmark-assets.v220.public.v1':
        raise ExtensionError('Unrecognized v3.0.0 public benchmark asset manifest')
    inventory = data.get('files')
    if not isinstance(inventory, list) or len(inventory) > 20000:
        raise ExtensionError('Invalid v3.0.0 public benchmark asset inventory')
    seen = set()
    external = {}
    base = (
        'https://raw.githubusercontent.com/pose-only-vision/PoSDK/'
        + revision + f'/docs/benchmark-assets/{prefix}/'
    )
    for entry in inventory:
        relative = Path(entry['path'])
        if (relative.is_absolute() or '..' in relative.parts or not relative.parts
                or relative.suffix.lower() == '.ply' or str(relative) in seen):
            raise ExtensionError('Invalid v3.0.0 public benchmark asset path')
        seen.add(str(relative))
        external[relative.as_posix()] = base + quote(relative.as_posix(), safe='/')
    references = re.compile(r'(?:\.\./)+eval_data_v2_2_0/([^\s\"\'<>]+)')

    def replace(match):
        address = urlsplit(match.group(1))
        target = external.get(unquote(address.path))
        if target is None:
            return match.group(0)
        return (target + ('?' + address.query if address.query else '')
                + ('#' + address.fragment if address.fragment else ''))

    for page in Path(app.outdir).rglob('*.html'):
        before = page.read_text(encoding='utf-8')
        after = references.sub(replace, before)
        if after != before:
            page.write_text(after, encoding='utf-8')


def _attach_v300_glomap_updated(app, release):
    c4 = release.get('v3_0_0_glomap_updated')
    if not isinstance(c4, dict):
        return
    revision = c4.get('revision', '')
    prefix = c4.get('prefix', '')
    if not re.fullmatch(r'[0-9a-f]{40}', revision) or prefix != 'eval_data_v3_0_0_glomap_updated':
        raise ExtensionError('Invalid v3.0.0 (GLOMAP updated) public documentation asset release')
    manifest = Path(app.confdir).parent / 'benchmark-assets' / prefix / 'manifest.json'
    if not manifest.is_file() or _sha256(manifest) != c4.get('manifest_sha256'):
        raise ExtensionError('v3.0.0 (GLOMAP updated) public benchmark manifest differs from its release')
    data = json.loads(manifest.read_text(encoding='utf-8'))
    if data.get('schema') != 'posdk.benchmark-assets.c421.public.v1':
        raise ExtensionError('Unrecognized v3.0.0 (GLOMAP updated) public benchmark asset manifest')
    inventory = data.get('files')
    if not isinstance(inventory, list) or len(inventory) > 20000:
        raise ExtensionError('Invalid v3.0.0 (GLOMAP updated) public benchmark asset inventory')
    seen = set()
    external = {}
    base = (
        'https://raw.githubusercontent.com/pose-only-vision/PoSDK/'
        + revision + f'/docs/benchmark-assets/{prefix}/'
    )
    for entry in inventory:
        relative = Path(entry['path'])
        if (relative.is_absolute() or '..' in relative.parts or not relative.parts
                or relative.suffix.lower() == '.ply' or str(relative) in seen):
            raise ExtensionError('Invalid v3.0.0 (GLOMAP updated) public benchmark asset path')
        seen.add(str(relative))
        external[relative.as_posix()] = base + quote(relative.as_posix(), safe='/')
    references = re.compile(r'(?:\.\./)+eval_data_v3_0_0_glomap_updated/([^\s\"\'<>]+)')

    def replace(match):
        address = urlsplit(match.group(1))
        target = external.get(unquote(address.path))
        if target is None:
            return match.group(0)
        return (target + ('?' + address.query if address.query else '')
                + ('#' + address.fragment if address.fragment else ''))

    for page in Path(app.outdir).rglob('*.html'):
        before = page.read_text(encoding='utf-8')
        after = references.sub(replace, before)
        if after != before:
            page.write_text(after, encoding='utf-8')



def _attach_v300_openmvg_rs(app, release):
    om = release.get('v3_0_0_openmvg_rs')
    if not isinstance(om, dict):
        return
    revision = om.get('revision', '')
    prefix = om.get('prefix', '')
    if not re.fullmatch(r'[0-9a-f]{40}', revision) or prefix != 'eval_data_v3_0_0_openmvg_rs':
        raise ExtensionError('Invalid v3.0.0 (OpenMVG-rs-Global) public documentation asset release')
    manifest = Path(app.confdir).parent / 'benchmark-assets' / prefix / 'manifest.json'
    if not manifest.is_file() or _sha256(manifest) != om.get('manifest_sha256'):
        raise ExtensionError('v3.0.0 (OpenMVG-rs-Global) public benchmark manifest differs from its release')
    data = json.loads(manifest.read_text(encoding='utf-8'))
    if data.get('schema') != 'posdk.benchmark-assets.openmvg-rs.public.v1':
        raise ExtensionError('Unrecognized v3.0.0 (OpenMVG-rs-Global) public benchmark asset manifest')
    inventory = data.get('files')
    if not isinstance(inventory, list) or len(inventory) > 20000:
        raise ExtensionError('Invalid v3.0.0 (OpenMVG-rs-Global) public benchmark asset inventory')
    seen = set()
    external = {}
    base = (
        'https://raw.githubusercontent.com/pose-only-vision/PoSDK/'
        + revision + f'/docs/benchmark-assets/{prefix}/'
    )
    for entry in inventory:
        relative = Path(entry['path'])
        if (relative.is_absolute() or '..' in relative.parts or not relative.parts
                or relative.suffix.lower() == '.ply' or str(relative) in seen):
            raise ExtensionError('Invalid v3.0.0 (OpenMVG-rs-Global) public benchmark asset path')
        seen.add(str(relative))
        external[relative.as_posix()] = base + quote(relative.as_posix(), safe='/')
    references = re.compile(r'(?:\.\./)+eval_data_v3_0_0_openmvg_rs/([^\s\"\'<>]+)')

    def replace(match):
        address = urlsplit(match.group(1))
        target = external.get(unquote(address.path))
        if target is None:
            return match.group(0)
        return (target + ('?' + address.query if address.query else '')
                + ('#' + address.fragment if address.fragment else ''))

    for page in Path(app.outdir).rglob('*.html'):
        before = page.read_text(encoding='utf-8')
        after = references.sub(replace, before)
        if after != before:
            page.write_text(after, encoding='utf-8')


def setup(app):
    app.connect('build-finished', attach)
    return {'version':'1.0', 'parallel_read_safe':True, 'parallel_write_safe':True}
