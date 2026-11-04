"""Exercise extension lifecycle inside a disposable GNOME Shell session."""
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from zipfile import ZipFile

UUID = 'remindy@adarshapokharel.com.np'
PROJECT = Path(__file__).resolve().parents[1]

def call(*args):
    return subprocess.run(args, capture_output=True, text=True, timeout=5)

def extension(method):
    return call('gdbus', 'call', '--session', '--dest', 'org.gnome.Shell', '--object-path', '/org/gnome/Shell', '--method', 'org.gnome.Shell.Extensions.' + method, UUID)

def inside():
    for key, value in [('enabled-extensions', '[]'), ('disabled-extensions', '[]'), ('disable-user-extensions', 'false')]:
        subprocess.run(['gsettings', 'set', 'org.gnome.shell', key, value], check=True)
    log = Path(os.environ['REMINDER_TEST_LOG'])
    with log.open('w') as output:
        shell_options = ['gnome-shell', '--headless', '--wayland', '--virtual-monitor=800x600', '--no-x11', '--mode=user']
        if '--sm-disable' in call('gnome-shell', '--help').stdout:
            shell_options.append('--sm-disable')
        shell = subprocess.Popen(shell_options, stdout=output, stderr=subprocess.STDOUT)
        try:
            deadline = time.monotonic() + 25
            while time.monotonic() < deadline:
                if shell.poll() is not None:
                    raise RuntimeError('GNOME Shell exited early')
                info = extension('GetExtensionInfo')
                if info.returncode == 0 and UUID in info.stdout and 'GNOME Shell started' in log.read_text():
                    break
                time.sleep(.2)
            else:
                raise RuntimeError('GNOME Shell startup timed out')
            for action, expected in [('EnableExtension', 1), ('DisableExtension', 2)] * 3:
                result = extension(action)
                if result.returncode or 'true' not in result.stdout:
                    raise RuntimeError(f'{action} failed: {result.stdout} {result.stderr}')
                deadline = time.monotonic() + 5
                while time.monotonic() < deadline:
                    info = extension('GetExtensionInfo')
                    match = re.search(r"'state': <(?:double |uint32 |int32 )?([0-9.]+)>", info.stdout)
                    if match and float(match.group(1)) == expected:
                        break
                    time.sleep(.1)
                else:
                    raise RuntimeError(f'{action} failed: {info.stdout}')
                if action == 'EnableExtension':
                    deadline = time.monotonic() + 25
                    while time.monotonic() < deadline:
                        text = log.read_text()
                        if 'REMINDER_FIXTURE_FAILED' in text:
                            raise RuntimeError('Reminder interface exercise failed')
                        if text.count('REMINDER_FIXTURE_PASSED') >= (cycle := getattr(inside, 'cycle', 0)) + 1:
                            inside.cycle = cycle + 1
                            break
                        time.sleep(.1)
                    else:
                        raise RuntimeError('Reminder interface exercise timed out')
            errors = extension('GetExtensionErrors')
            if errors.returncode or not re.search(r'\[\s*\]', errors.stdout):
                raise RuntimeError(f'Extension errors: {errors.stdout} {errors.stderr}')
            print('GNOME Shell lifecycle checks passed')
        finally:
            shell.terminate()
            try:
                shell.wait(timeout=5)
            except subprocess.TimeoutExpired:
                shell.kill()
                shell.wait()

if len(sys.argv) > 1:
    inside()
else:
    with tempfile.TemporaryDirectory(prefix='remindy-shell-') as temporary:
        root = Path(temporary)
        for name in ('config', 'data', 'cache', 'state', 'runtime'):
            (root / name).mkdir(mode=0o700)
        installed = root / 'data' / 'gnome-shell' / 'extensions' / UUID
        installed.mkdir(parents=True)
        with ZipFile(PROJECT / 'dist' / f'{UUID}.shell-extension.zip') as archive:
            archive.extractall(installed)
        (installed / 'extension.js').rename(installed / 'coordinator.js')
        (installed / 'extension.js').write_text((PROJECT / 'tests' / 'shell-fixture.js').read_text())
        subprocess.run(['glib-compile-schemas', '--strict', str(installed / 'schemas')], check=True)
        env = dict(os.environ)
        for key in ('DISPLAY', 'WAYLAND_DISPLAY', 'GIO_EXTRA_MODULES', 'GIO_MODULE_DIR', 'GTK_PATH', 'GTK_EXE_PREFIX', 'GTK_DATA_PREFIX', 'GTK_IM_MODULE_FILE', 'GDK_PIXBUF_MODULE_FILE', 'GDK_PIXBUF_MODULEDIR'):
            env.pop(key, None)
        for name in ('config', 'data', 'cache', 'state', 'runtime'):
            env[f'XDG_{name.upper()}_HOME' if name != 'runtime' else 'XDG_RUNTIME_DIR'] = str(root / name)
        log = PROJECT / 'dist' / 'shell-test.log'
        env.update({'GSETTINGS_BACKEND': 'keyfile', 'GSETTINGS_SCHEMA_DIR': '/usr/share/glib-2.0/schemas', 'XDG_DATA_DIRS': '/usr/local/share:/usr/share', 'GIO_USE_VFS': 'local', 'LIBGL_ALWAYS_SOFTWARE': '1', 'LC_ALL': 'C', 'REMINDER_TEST_LOG': str(log)})
        result = subprocess.run(['dbus-run-session', '--', sys.executable, __file__, '--inside'], env=env, timeout=55)
        if result.returncode:
            print(f'GNOME Shell test failed; log: {log}', file=sys.stderr)
        sys.exit(result.returncode)
