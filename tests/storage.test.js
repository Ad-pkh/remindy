import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import {FileStorage} from '../lib/storage-file.js';
import {parseDocument} from '../lib/model.js';
const root = GLib.dir_make_tmp('remindy-test-XXXXXX');
const storage = new FileStorage(root);
const loop = new GLib.MainLoop(null, false);
let failed = false;
(async () => {
    try {
        if (await storage.read() !== null) throw new Error('Missing file should be empty');
        const items = [{id: '1', title: 'Test', note: '', due: '', completed: false}];
        await storage.write(new TextEncoder().encode(JSON.stringify({version: 1, items})));
        if (parseDocument(await storage.read())[0].title !== 'Test') throw new Error('Round trip failed');
        const file = Gio.File.new_for_path(`${root}/remindy/reminders.json`);
        const mode = file.query_info('unix::mode', Gio.FileQueryInfoFlags.NONE, null).get_attribute_uint32('unix::mode');
        if ((mode & 0o777) !== 0o600) throw new Error('File permissions are not private');
        file.delete(null);
        Gio.File.new_for_path(`${root}/remindy`).delete(null);
        Gio.File.new_for_path(root).delete(null);
        print('Reminder storage checks passed');
    } catch (error) { failed = true; logError(error); }
    finally { loop.quit(); }
})();
loop.run();
if (failed) throw new Error('Storage checks failed');
