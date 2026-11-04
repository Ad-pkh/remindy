import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {ShortcutPreferences} from './lib/shortcut-prefs.js';

export default class RemindyPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        new ShortcutPreferences(window, settings);
        const page = new Adw.PreferencesPage({title: 'Notifications', icon_name: 'preferences-system-notifications-symbolic'});
        const group = new Adw.PreferencesGroup({title: 'Reminder alerts', description: 'When enabled, due reminders remain on screen until completed or snoozed.'});
        const row = new Adw.SwitchRow({title: 'Desktop notifications'});
        settings.bind('notifications-enabled', row, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(row);
        page.add(group);
        window.add(page);
        const capture = new Adw.PreferencesPage({title: 'Clipboard and timers', icon_name: 'edit-paste-symbolic'});
        const clipboardGroup = new Adw.PreferencesGroup({title: 'Clipboard suggestions', description: 'Suggest a draft when newly copied text contains “remind” or “reminder”. Review and save it yourself.'});
        const clipboard = new Adw.SwitchRow({title: 'Suggest from clipboard'});
        settings.bind('clipboard-suggestions', clipboard, 'active', Gio.SettingsBindFlags.DEFAULT);
        clipboardGroup.add(clipboard);
        capture.add(clipboardGroup);
        const timerGroup = new Adw.PreferencesGroup({title: 'Timer presets', description: 'Choose preset durations in minutes.'});
        for (const [key, label] of [['focus-minutes', 'Focus'], ['short-break-minutes', 'Short break'], ['long-break-minutes', 'Long break']]) {
            const preset = new Adw.ActionRow({title: label});
            const spin = Gtk.SpinButton.new_with_range(1, 180, 1);
            spin.valign = Gtk.Align.CENTER;
            settings.bind(key, spin, 'value', Gio.SettingsBindFlags.DEFAULT);
            preset.add_suffix(spin);
            timerGroup.add(preset);
        }
        capture.add(timerGroup);
        window.add(capture);
    }
}
