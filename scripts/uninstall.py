"""Uninstall Remindy, optionally removing its saved data and settings."""
import argparse
import errno
import json
import os
from pathlib import Path
import subprocess

project = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--all', action='store_true', help='Also remove saved reminders and reset settings')
args = parser.parse_args()
metadata = json.loads((project / 'metadata.json').read_text())
uuid = metadata['uuid']
schema = metadata['settings-schema']
if not isinstance(uuid, str) or not uuid or '/' in uuid or '\\' in uuid:
    raise SystemExit('Invalid extension UUID in metadata.json')
if not isinstance(schema, str) or not schema or '/' in schema or '\\' in schema:
    raise SystemExit('Invalid settings schema in metadata.json')

# Never follow a symlink for the extension's data directory.
data_home = os.environ.get('XDG_DATA_HOME', '')
data_root = Path(data_home) if data_home and Path(data_home).is_absolute() else Path.home() / '.local' / 'share'
directory = data_root / 'remindy'
reminders = directory / 'reminders.json'
if args.all and directory.is_symlink():
    raise SystemExit(f'Refusing to remove data through a symbolic-link directory: {directory}')

try:
    if args.all:
        # Prepare the project schema before changing the installed extension.
        subprocess.run(['glib-compile-schemas', '--strict', str(project / 'schemas')], check=True)
    subprocess.run(['gnome-extensions', 'uninstall', uuid], check=True)
    if args.all:
        subprocess.run(['gsettings', '--schemadir', str(project / 'schemas'), 'reset-recursively', schema], check=True)
        # Remove only the known reminder file; preserve unrelated files in the directory.
        reminders.unlink(missing_ok=True)
        try:
            directory.rmdir()
        except FileNotFoundError:
            pass
        except OSError as error:
            if error.errno not in (errno.ENOTEMPTY, errno.EEXIST):
                raise
except FileNotFoundError as error:
    raise SystemExit(f'Required command or file missing: {error.filename}')
except subprocess.CalledProcessError as error:
    raise SystemExit(f'Command failed ({error.returncode}): {error.cmd[0]}. Some uninstall steps may already have completed.')
except OSError as error:
    raise SystemExit(f'Could not remove saved reminder data: {error}. Some uninstall steps may already have completed.')

if args.all:
    print('Extension uninstalled, reminder data removed, and settings reset. Project files remain.')
else:
    print('Extension uninstalled. Saved reminders, settings, and project files remain.')
