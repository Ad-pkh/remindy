import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import Gtk from 'gi://Gtk?version=4.0';
import {SHORTCUT_KEY} from './shortcut.js';

export class ShortcutPreferences {
    constructor(window, settings) {
        this._settings = settings;
        this._capturing = false;
        const page = new Adw.PreferencesPage({title: 'Keyboard shortcut', icon_name: 'input-keyboard-symbolic'});
        const group = new Adw.PreferencesGroup({
            title: 'Open reminders',
            description: 'Choose an unused combination with Ctrl, Alt, or Super. Changes apply immediately. No shortcut is assigned by default.',
        });
        page.add(group);
        window.add(page);
        this._row = new Adw.ActionRow({title: 'Reminder shortcut'});
        group.add(this._row);
        this._setButton = new Gtk.Button({label: 'Set shortcut', valign: Gtk.Align.CENTER});
        this._clearButton = new Gtk.Button({label: 'Clear', valign: Gtk.Align.CENTER});
        this._row.add_suffix(this._setButton);
        this._row.add_suffix(this._clearButton);
        this._setButton.connect('clicked', () => {
            this._capturing = true;
            this._setButton.label = 'Press keys…';
            this._row.subtitle = 'Press your shortcut now. Escape cancels.';
            this._setButton.grab_focus();
        });
        this._clearButton.connect('clicked', () => this._save([]));
        this._controller = new Gtk.EventControllerKey({propagation_phase: Gtk.PropagationPhase.CAPTURE});
        this._controller.connect('key-pressed', (_controller, key, _code, state) => this.captureKey(key, state));
        window.add_controller(this._controller);
        this._changed = settings.connect(`changed::${SHORTCUT_KEY}`, () => {
            this._capturing = false;
            this._update();
        });
        window.connect('close-request', () => {
            this._capturing = false;
            settings.disconnect(this._changed);
            this._changed = 0;
            return false;
        });
        this._update();
    }

    _update() {
        try {
            const values = this._settings.get_strv(SHORTCUT_KEY);
            const [valid, key, modifiers] = Gtk.accelerator_parse(values[0] ?? '');
            this._setButton.label = valid ? Gtk.accelerator_get_label(key, modifiers) : 'Set shortcut';
            this._clearButton.sensitive = values.length > 0;
            this._row.subtitle = values.length === 0 ? 'Not assigned' :
                valid ? 'Click the shortcut to change it.' : 'Invalid shortcut. Choose another combination.';
        } catch {
            this._row.subtitle = 'Could not read the shortcut setting.';
        }
    }

    _save(values) {
        this._capturing = false;
        try {
            if (!this._settings.set_strv(SHORTCUT_KEY, values))
                throw new Error('Settings write failed');
            this._update();
        } catch {
            this._update();
            this._row.subtitle = 'Could not save shortcut. Try again.';
        }
    }

    captureKey(key, state) {
        if (!this._capturing)
            return false;
        if (key === Gdk.KEY_Escape) {
            this._capturing = false;
            this._update();
            return true;
        }
        const modifiers = state & Gtk.accelerator_get_default_mod_mask();
        const required = Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK |
            Gdk.ModifierType.SUPER_MASK | Gdk.ModifierType.META_MASK | Gdk.ModifierType.HYPER_MASK;
        const lower = Gdk.keyval_to_lower(key);
        if (!(modifiers & required) || !Gtk.accelerator_valid(lower, modifiers)) {
            this._row.subtitle = 'Use Ctrl, Alt, or Super together with another key. Escape cancels.';
            return true;
        }
        this._save([Gtk.accelerator_name(lower, modifiers)]);
        return true;
    }
}
