"""Build a source-verified extension bundle and optionally install it."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
from zipfile import ZipFile

project = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--install', action='store_true')
args = parser.parse_args()
if not all(shutil.which(tool) for tool in ('gnome-extensions', 'glib-compile-schemas')):
    raise SystemExit('Required tool missing: gnome-extensions')
metadata = json.loads((project / 'metadata.json').read_text())
uuid = metadata['uuid']
if not isinstance(uuid, str) or not uuid or '/' in uuid or '\\' in uuid:
    raise SystemExit('Invalid extension UUID')
sources = {'extension.js', 'metadata.json', 'stylesheet.css', 'prefs.js', 'LICENSE'}
sources.update(str(path.relative_to(project)) for path in (project / 'schemas').glob('*.gschema.xml'))
sources.update(str(path.relative_to(project)) for path in (project / 'lib').glob('*.js'))
sources.update(str(path.relative_to(project)) for path in (project / 'icons').glob('*.svg'))
for name in sources:
    if not (project / name).is_file() or (project / name).is_symlink():
        raise SystemExit(f'Missing or symlinked source: {name}')
subprocess.run(['glib-compile-schemas', '--strict', 'schemas'], cwd=project, check=True)
(project / 'dist').mkdir(exist_ok=True)
subprocess.run(['gnome-extensions', 'pack', '--force', '--out-dir=dist', '--extra-source=lib', '--extra-source=icons', '--extra-source=LICENSE', '.'], cwd=project, check=True)
archive = project / 'dist' / f'{uuid}.shell-extension.zip'
with ZipFile(archive) as bundle:
    files = [entry.filename for entry in bundle.infolist() if not entry.is_dir()]
    if bundle.testzip() is not None or len(files) != len(set(files)) or set(files) != sources:
        raise SystemExit('Archive integrity or contents check failed')
    for name in files:
        if bundle.read(name) != (project / name).read_bytes():
            raise SystemExit(f'Archive/source mismatch: {name}')
print(f'Built {archive.relative_to(project)}', flush=True)
if args.install:
    subprocess.run(['gnome-extensions', 'install', '--force', str(archive)], cwd=project, check=True)
    print('Remindy installed. Log out and back in to load it.')
