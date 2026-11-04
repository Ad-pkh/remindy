"""Build the Ubuntu package in a temporary directory without copying local data."""
from pathlib import Path
import shutil
import subprocess
import tempfile

project = Path(__file__).resolve().parents[1]
files = ('Makefile', 'README.md', 'LICENSE', 'extension.js', 'prefs.js',
         'metadata.json', 'stylesheet.css')
directories = ('debian', 'icons', 'lib', 'schemas', 'scripts', 'tests')

with tempfile.TemporaryDirectory(prefix='remindy-deb-') as temporary:
    root = Path(temporary)
    source = root / 'remindy'
    source.mkdir()
    for name in files:
        shutil.copy2(project / name, source / name)
    for name in directories:
        shutil.copytree(project / name, source / name,
                        ignore=shutil.ignore_patterns('__pycache__', '*.pyc',
                                                      'gschemas.compiled'))
    subprocess.run(['dpkg-buildpackage', '-us', '-uc', '-b'], cwd=source, check=True)
    packages = list(root.glob('gnome-shell-extension-remindy_*_all.deb'))
    if len(packages) != 1:
        raise SystemExit('Expected exactly one Remindy package')
    destination = project / 'dist'
    destination.mkdir(exist_ok=True)
    shutil.copy2(packages[0], destination / packages[0].name)
    print(f'Built dist/{packages[0].name}')
