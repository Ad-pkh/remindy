import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import {FileStorage} from './lib/storage-file.js';
import {parseDocument, validateReminder} from './lib/model.js';
import {complete, dueForAlert, groupFor, isOverdue, parseLocal} from './lib/schedule.js';
import {ShortcutManager, SHORTCUT_KEY} from './lib/shortcut.js';
import {CalendarIntegration} from './lib/calendar.js';
import {DatePicker} from './lib/date-picker.js';
import {Timers} from './lib/timers.js';
import {verticalBox} from './lib/shell-compat.js';
import {ClipboardMonitor} from './lib/clipboard.js';
import {SelectionBackend} from './lib/selection.js';
import {parseQuickReminder, parseClipboardReminder} from './lib/quick-parse.js';
import {todaySummary, timeUntil} from './lib/today.js';

export default class RemindyExtension extends Extension {
    enable() {
        this._active = true;
        this._generation = (this._generation ?? 0) + 1;
        this._ready = false;
        this._saving = false;
        this._items = [];
        this._editing = null;
        this._repeat = 'none';
        this._notificationQueue = Promise.resolve();
        this._reminderNotifications = new Map();
        this._draftStack = [];
        this._approvingSuggestion = null;
        this._storage = new FileStorage();
        this._clipboardSuggestion = null;
        this._button = new PanelMenu.Button(0.0, 'Remindy', false);
        try {
            this._button.accessible_name = 'Remindy';
            const panelBox = new St.BoxLayout({style_class: 'panel-status-menu-box'});
            this._panelIcon = new St.Icon({
                gicon: new Gio.FileIcon({file: Gio.File.new_for_path(`${this.path}/icons/remindy-symbolic.svg`)}),
                style_class: 'system-status-icon',
            });
            panelBox.add_child(this._panelIcon);
            this._badge = new St.Label({style_class: 'reminder-badge', visible: false, y_align: 2});
            panelBox.add_child(this._badge);
            this._panelTimer = new St.Label({style_class: 'reminder-panel-timer', visible: false, y_align: 2});
            panelBox.add_child(this._panelTimer);
            this._panelStopwatch = new St.Label({style_class: 'reminder-panel-timer', visible: false, y_align: 2});
            panelBox.add_child(this._panelStopwatch);
            this._button.add_child(panelBox);
            const container = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
            const content = verticalBox({style_class: 'reminder-content'});
            this._outerScroll = new St.ScrollView({hscrollbar_policy: St.PolicyType.NEVER,
                vscrollbar_policy: St.PolicyType.AUTOMATIC, overlay_scrollbars: true});
            this._outerScroll.set_child(content);
            container.add_child(this._outerScroll);
            this._button.menu.addMenuItem(container);
            const today = verticalBox({style_class: 'reminder-today'});
            today.add_child(new St.Label({text: 'Today', style_class: 'reminder-heading'}));
            this._todayNext = new St.Label({text: 'Up next: loading…', style_class: 'reminder-today-text'});
            this._todayOverdue = new St.Label({text: 'Overdue: 0', style_class: 'reminder-today-text'});
            this._todayFocus = new St.Label({text: 'In focus: none', style_class: 'reminder-today-text'});
            this._todayDone = new St.Label({text: 'Done today: 0', style_class: 'reminder-today-text'});
            for (const label of [this._todayNext, this._todayOverdue, this._todayFocus, this._todayDone]) {
                label.clutter_text.line_wrap = true;
                today.add_child(label);
            }
            content.add_child(today);
            content.add_child(new St.Label({text: 'Quick add', style_class: 'reminder-heading'}));
            this._title = this._entry('Reminder title — try “review PR in 30 min”');
            this._note = this._entry('Note (optional)');
            for (const entry of [this._title, this._note]) content.add_child(entry);
            this._datePicker = new DatePicker();
            content.add_child(this._datePicker.actor);
            const actions = new St.BoxLayout({style_class: 'reminder-actions'});
            content.add_child(actions);
            this._save = this._action(actions, 'Add reminder', () => this._saveForm());
            this._repeatButton = this._action(actions, 'Repeat: none', () => {
                const options = ['none', 'daily', 'weekly', 'weekdays', 'monthly', 'custom'];
                this._repeat = options[(options.indexOf(this._repeat) + 1) % options.length];
                this._updateRepeatControls();
            });
            const secondaryActions = new St.BoxLayout({style_class: 'reminder-actions'});
            content.add_child(secondaryActions);
            this._cancel = this._action(secondaryActions, 'Clear form', () => this._clearForm());
            const repeatDetails = new St.BoxLayout({style_class: 'reminder-actions'});
            content.add_child(repeatDetails);
            this._interval = this._entry('Every N days (1–365)');
            this._repeatUntil = this._entry('Ends YYYY-MM-DD (optional)');
            repeatDetails.add_child(this._interval);
            repeatDetails.add_child(this._repeatUntil);
            this._updateRepeatControls();
            this._action(secondaryActions, 'Settings', () => { this._button.menu.close(); this.openPreferences(); });
            this._quickPreview = new St.Label({text: '', style_class: 'reminder-hint', visible: false});
            this._quickPreview.clutter_text.line_wrap = true;
            content.add_child(this._quickPreview);
            this._title.clutter_text.connect('text-changed', () => this._updateQuickPreview());
            this._title.clutter_text.connect('activate', () => this._saveForm());
            this._clipboardBox = verticalBox({visible: false, style_class: 'reminder-clipboard-suggestion'});
            this._clipboardSummary = new St.Label({text: 'Copied text may contain a reminder.'});
            this._clipboardSummary.clutter_text.line_wrap = true;
            this._clipboardBox.add_child(this._clipboardSummary);
            const suggestionActions = new St.BoxLayout({style_class: 'reminder-actions'});
            this._clipboardBox.add_child(suggestionActions);
            this._clipboardApprove = this._action(suggestionActions, 'Approve', () => this._approveClipboard());
            this._action(suggestionActions, 'Review', () => this._reviewClipboard());
            this._action(suggestionActions, 'Dismiss', () => { this._clipboardSuggestion = null; this._clipboardNotification?.destroy(); this._clipboardBox.hide(); });
            content.add_child(this._clipboardBox);
            this._status = new St.Label({text: 'Loading reminders…', style_class: 'reminder-status'});
            this._status.clutter_text.line_wrap = true;
            content.add_child(this._status);
            this._settings = this.getSettings();
            this._timers = new Timers(focus => this._showTimerNotification(focus), state => {
                this._focusState = state;
                const label = state.focus ? 'Focus' : 'Timer';
                this._panelTimer.text = `${state.running ? label : `${label} paused`} ${state.text}`;
                this._panelTimer.visible = state.remaining > 0;
                this._updatePanelAccessibleName();
                this._updateToday();
            }, state => {
                this._panelStopwatch.text = `${state.running ? 'Watch' : 'Watch paused'} ${state.text}`;
                this._panelStopwatch.visible = state.visible;
                this._updatePanelAccessibleName();
            }, this._settings);
            content.add_child(this._timers.actor);
            content.add_child(new St.Label({text: 'Your reminders', style_class: 'reminder-heading'}));
            const searchRow = new St.BoxLayout({style_class: 'reminder-actions'});
            this._searchEntry = this._entry('Search titles and notes…');
            this._searchEntry.accessible_name = 'Search reminders by title or note';
            searchRow.add_child(this._searchEntry);
            this._clearSearch = this._action(searchRow, 'Clear', () => {
                this._searchEntry.set_text('');
                this._searchEntry.clutter_text.grab_key_focus();
            });
            this._clearSearch.hide();
            this._searchEntry.clutter_text.connect('text-changed', () => {
                this._clearSearch.visible = !!this._searchEntry.get_text();
                if (this._ready) this._render();
            });
            content.add_child(searchRow);
            const scroll = new St.ScrollView({hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC, style_class: 'reminder-scroll'});
            this._list = verticalBox();
            scroll.set_child(this._list);
            content.add_child(scroll);
            Main.panel.addToStatusArea(this.uuid, this._button);
            this._button.menu.connect('open-state-changed', (_menu, open) => {
                if (open && this._ready) {
                    const monitor = Main.layoutManager.monitors[global.display.get_current_monitor()] ?? Main.layoutManager.primaryMonitor;
                    if (monitor) this._outerScroll.style = `max-height: ${Math.max(240, monitor.height - 100)}px;`;
                    this._render();
                    this._title.clutter_text.grab_key_focus();
                }
            });
            this._calendarUnavailable = false;
            try {
                this._calendarIntegration = new CalendarIntegration(Main.panel.statusArea.dateMenu, () => this._items);
            } catch (error) {
                this._calendarUnavailable = true;
                console.warn(`Remindy calendar integration unavailable: ${error.message}`);
            }
            this._shortcut = new ShortcutManager(this._settings, {
                add: handler => Main.wm.addKeybinding(SHORTCUT_KEY, this._settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, Shell.ActionMode.NORMAL | Shell.ActionMode.POPUP, handler) !== Meta.KeyBindingAction.NONE,
                remove: () => Main.wm.removeKeybinding(SHORTCUT_KEY),
            }, () => this._button?.menu.toggle(), () => {
                if (this._shortcut?.getDiagnostics().state === 'unavailable')
                    this._status.text = 'Shortcut unavailable; choose another in Settings.';
            });
            this._shortcut.start();
            this._settingsSignal = this._settings.connect('changed::notifications-enabled', () => {
                if (this._settings.get_boolean('notifications-enabled')) this._checkDue();
                else this._clearReminderNotifications();
            });
            this._clipboardSettingsSignal = this._settings.connect('changed::clipboard-suggestions', () => this._syncClipboard());
            this._sessionSignal = Main.sessionMode.connect('updated', () => {
                this._syncClipboard();
                if (Main.sessionMode.isLocked || Main.sessionMode.isGreeter) this._clearReminderNotifications();
                else this._checkDue();
            });
            this._syncClipboard();
            this._load();
            this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => {
                this._checkDue();
                return GLib.SOURCE_CONTINUE;
            });
        } catch (error) {
            this.disable();
            throw error;
        }
    }

    disable() {
        this._active = false;
        this._generation++;
        if (this._sessionSignal) Main.sessionMode.disconnect(this._sessionSignal);
        this._sessionSignal = 0;
        if (this._clipboardSettingsSignal) this._settings.disconnect(this._clipboardSettingsSignal);
        this._clipboardSettingsSignal = 0;
        this._clipboardMonitor?.stop();
        this._clipboardMonitor = null;
        this._clipboardSuggestion = null;
        this._timers?.destroy();
        this._timers = null;
        this._clearReminderNotifications();
        this._notificationSource?.destroy();
        this._notificationSource = null;
        this._calendarIntegration?.destroy();
        this._calendarIntegration = null;
        this._shortcut?.destroy();
        this._shortcut = null;
        if (this._settingsSignal) this._settings.disconnect(this._settingsSignal);
        this._settingsSignal = 0;
        if (this._timer) GLib.source_remove(this._timer);
        this._timer = 0;
        this._button?.destroy();
        this._button = null;
    }

    _entry(hint) {
        return new St.Entry({hint_text: hint, accessible_name: hint, can_focus: true, x_expand: true});
    }

    _action(parent, label, handler) {
        const button = new St.Button({label, reactive: true, can_focus: true, style_class: 'button'});
        button.connect('clicked', handler);
        parent.add_child(button);
        return button;
    }

    async _load() {
        const generation = this._generation;
        try {
            if (this._pendingWrite) await this._pendingWrite.catch(() => {});
            const items = parseDocument(await this._storage.read());
            if (!this._active || generation !== this._generation) return;
            this._items = items;
            this._calendarIntegration?.refresh();
            this._ready = true;
            this._status.text = this._calendarUnavailable
                ? 'Calendar integration is unavailable; reminders still work.'
                : 'Reminders are saved on this laptop.';
            this._render();
            this._checkDue();
        } catch (error) {
            if (this._active && generation === this._generation) this._status.text = 'Could not load reminders. Existing data has not been overwritten.';
            console.error(error);
        }
    }

    _updateQuickPreview() {
        const parsed = parseQuickReminder(this._title.get_text());
        this._quickPreview.visible = !!parsed && !this._datePicker.getDate();
        this._quickPreview.text = parsed ? `Detected: ${parsed.due}. Press Enter or Add to review.` : '';
    }

    _saveForm() {
        if (!this._ready || this._saving) return;
        if (this._datePicker.hasIncompleteTime()) {
            this._status.text = 'Type an hour (1–12), minute (0–59), and select AM or PM.';
            return;
        }
        const quick = !this._editing && !this._datePicker.getDate() ? parseQuickReminder(this._title.get_text()) : null;
        if (quick) {
            this._title.set_text(quick.title);
            this._datePicker.setValue(quick.due);
            this._quickPreview.hide();
            this._status.text = `Review ${quick.due}, then press Add reminder to save.`;
            return;
        }
        const item = {id: this._editing ?? GLib.uuid_string_random(), title: this._title.get_text().trim(),
            note: this._note.get_text().trim(), due: this._datePicker.getValue(),
            completed: this._items.find(entry => entry.id === this._editing)?.completed ?? false,
            repeat: this._repeat, notified: false, lastNotifiedAt: 0, snoozeUntil: 0,
            repeatInterval: this._repeat === 'custom' ? Number(this._interval.get_text().trim()) : 1,
            repeatUntil: this._repeat !== 'none' ? this._repeatUntil.get_text().trim() : '',
            repeatAnchor: 1, pinned: this._items.find(entry => entry.id === this._editing)?.pinned ?? false,
            completedAt: this._items.find(entry => entry.id === this._editing)?.completedAt ?? 0};
        const previous = this._items.find(entry => entry.id === this._editing);
        const selectedDate = item.due ? item.due.slice(0, 10) : '';
        item.repeatAnchor = previous?.repeat === 'monthly' && item.repeat === 'monthly' && previous.due.slice(0, 10) === selectedDate
            ? previous.repeatAnchor : Number(selectedDate.slice(8, 10)) || 1;
        if (!item.title) {
            this._status.text = 'Please enter a reminder title.';
            this._title.clutter_text.grab_key_focus();
            return;
        }
        if (item.due && !parseLocal(item.due)) {
            this._status.text = 'That time is unavailable on this date. Please choose another time.';
            return;
        }
        if (item.repeat !== 'none' && !item.due) {
            this._status.text = 'Choose a date and time for a repeating reminder.';
            return;
        }
        if (item.repeat === 'weekdays' && [0, 6].includes(parseLocal(item.due).getDay())) {
            this._status.text = 'Choose a Monday–Friday start date for a weekday reminder.';
            return;
        }
        if (item.repeat === 'custom' && (!Number.isInteger(item.repeatInterval) || item.repeatInterval < 1 || item.repeatInterval > 365)) {
            this._status.text = 'Enter a repeat interval from 1 to 365 days.';
            return;
        }
        if (item.repeatUntil && (!/^\d{4}-\d{2}-\d{2}$/.test(item.repeatUntil) || !parseLocal(`${item.repeatUntil} 12:00`) || item.repeatUntil < item.due.slice(0, 10))) {
            this._status.text = 'Enter an end date as YYYY-MM-DD on or after the start date.';
            return;
        }
        if (!validateReminder(item)) {
            this._status.text = 'Title or note is too long; shorten it and try again.';
            return;
        }
        if (!this._editing && this._items.length >= 1000) {
            this._status.text = 'Reminder limit reached (1,000).';
            return;
        }
        const items = this._editing ? this._items.map(entry => entry.id === item.id ? item : entry) : [...this._items, item];
        this._commit(items, true);
    }

    async _commit(items, clearForm = false, afterSave = null) {
        if (!this._ready || this._saving) return false;
        this._saving = true;
        const generation = this._generation;
        this._status.text = 'Saving…';
        try {
            const bytes = new TextEncoder().encode(JSON.stringify({version: 1, items}));
            const write = this._storage.write(bytes);
            this._pendingWrite = write;
            await write;
            if (!this._active || generation !== this._generation) return;
            this._items = items;
            this._syncReminderNotifications();
            this._calendarIntegration?.refresh();
            if (clearForm) this._clearForm();
            this._status.text = 'Saved on this laptop.';
            this._render();
            afterSave?.();
            return true;
        } catch (error) {
            if (this._active && generation === this._generation) this._status.text = 'Could not save. Your changes were not applied; please try again.';
            console.error(error);
            return false;
        } finally {
            if (generation === this._generation) this._saving = false;
        }
    }

    _updateRepeatControls() {
        this._repeatButton.label = `Repeat: ${this._repeat}`;
        if (this._interval) this._interval.visible = this._repeat === 'custom';
        if (this._repeatUntil) this._repeatUntil.visible = this._repeat !== 'none';
    }

    _resetForm() {
        this._editing = null;
        this._repeat = 'none';
        this._updateRepeatControls();
        this._interval.set_text('');
        this._repeatUntil.set_text('');
        for (const entry of [this._title, this._note]) entry.set_text('');
        this._datePicker.setValue('');
        this._save.label = 'Add reminder';
        this._cancel.label = 'Clear form';
    }

    _clearForm() {
        const draft = this._draftStack.pop();
        this._resetForm();
        if (!draft) return;
        this._editing = draft.editing;
        this._repeat = draft.repeat;
        this._updateRepeatControls();
        this._interval.set_text(draft.interval);
        this._repeatUntil.set_text(draft.repeatUntil);
        this._title.set_text(draft.title);
        this._note.set_text(draft.note);
        this._datePicker.restore(draft.date);
        this._updateQuickPreview();
        this._save.label = draft.editing ? 'Save changes' : 'Add reminder';
        this._cancel.label = this._draftStack.length ? 'Return to draft' : draft.editing ? 'Cancel edit' : 'Clear form';
    }

    _checkDue() {
        if (!this._active || !this._ready) return;
        this._updateBadge();
        this._updateToday();
        if (this._saving || Main.sessionMode.isLocked || Main.sessionMode.isGreeter || !this._settings.get_boolean('notifications-enabled')) return;
        const now = Date.now();
        for (const item of this._items) {
            if (item.notified && !this._reminderNotifications.has(item.id) && dueForAlert({...item, notified: false}, now))
                this._showReminderNotification(item);
        }
        const due = this._items.filter(item => dueForAlert(item, now));
        if (!due.length) return;
        const ids = new Set(due.map(item => item.id));
        this._commit(this._items.map(item => ids.has(item.id) ? {...item, notified: true, lastNotifiedAt: now} : item), false, () => {
            for (const item of due)
                this._showReminderNotification(item);
        });
    }

    _syncClipboard() {
        if (!this._active || !this._settings) return;
        if (!this._settings.get_boolean('clipboard-suggestions') || Main.sessionMode.isLocked || Main.sessionMode.isGreeter) {
            this._clipboardMonitor?.stop();
            this._clipboardSuggestion = null;
            this._clipboardNotification?.destroy();
            this._clipboardNotification = null;
            this._clipboardBox?.hide();
            return;
        }
        if (!this._clipboardMonitor) {
            const backend = new SelectionBackend(global.display.get_selection(), Meta.SelectionType.SELECTION_CLIPBOARD);
            this._clipboardMonitor = new ClipboardMonitor(backend, {onCaptured: text => this._suggestClipboard(text)});
        }
        try { this._clipboardMonitor.start(); }
        catch { this._status.text = 'Clipboard suggestions are unavailable.'; }
    }

    _suggestClipboard(text) {
        const parsed = parseClipboardReminder(text);
        if (!parsed || !this._ready) return;
        this._clipboardNotification?.destroy();
        this._clipboardNotification = null;
        this._clipboardSuggestion = null;
        this._clipboardBox.hide();
        const suggestion = {id: GLib.uuid_string_random(), parsed, original: text.trim().replace(/\s+/g, ' ').slice(0, 1900)};
        this._clipboardSuggestion = suggestion;
        const when = parsed.due ? parseLocal(parsed.due).toLocaleString() : parsed.date ? `${parsed.date} — choose time` : 'Choose date and time';
        this._clipboardSummary.text = `${parsed.title} — ${when}`;
        this._clipboardApprove.visible = !!parsed.due;
        this._clipboardBox.show();
        const source = this._ensureNotificationSource();
        const notification = new MessageTray.Notification({source, title: 'Possible reminder copied', body: `${parsed.title}\n${when}`, isTransient: false});
        const suggestionId = suggestion.id;
        this._clipboardNotification = notification;
        notification.connect('destroy', () => { if (this._clipboardNotification === notification) this._clipboardNotification = null; });
        if (parsed.due) notification.addAction('Approve', () => {
            if (this._active && this._clipboardSuggestion?.id === suggestionId) this._approveClipboard(true);
        });
        notification.addAction('Review', () => {
            if (!this._active || this._clipboardSuggestion?.id !== suggestionId) return;
            this._button.menu.open();
            this._reviewClipboard(true);
        });
        notification.addAction('Dismiss', () => {
            if (this._clipboardSuggestion?.id === suggestionId) {
                this._clipboardSuggestion = null;
                this._clipboardBox.hide();
            }
        });
        source.addNotification(notification);
    }

    async _approveClipboard(fromNotification = false) {
        const suggestion = this._clipboardSuggestion;
        if (!suggestion || !suggestion.parsed.due || this._approvingSuggestion) return;
        if (parseLocal(suggestion.parsed.due).getTime() <= Date.now()) {
            this._button.menu.open();
            this._reviewClipboard(fromNotification);
            this._status.text = 'The suggested time has passed. Choose a new time before saving.';
            return;
        }
        const generation = this._generation;
        this._approvingSuggestion = suggestion.id;
        try {
            if (this._saving && this._pendingWrite) await this._pendingWrite.catch(() => {});
            if (!this._active || generation !== this._generation || !this._ready) return;
            if (this._items.length >= 1000) throw new Error('Reminder limit reached');
            const item = {id: GLib.uuid_string_random(), title: suggestion.parsed.title,
                note: `Source: clipboard — ${suggestion.original}`, due: suggestion.parsed.due,
                completed: false, repeat: 'none', repeatInterval: 1, repeatUntil: '',
                repeatAnchor: Number(suggestion.parsed.due.slice(8, 10)), pinned: false,
                notified: false, lastNotifiedAt: 0, snoozeUntil: 0};
            if (!validateReminder(item)) throw new Error('Invalid clipboard reminder');
            const saved = await this._commit([...this._items, item]);
            if (!saved) throw new Error('Reminder could not be saved');
            Main.notify('Reminder saved', `${item.title} — ${item.due}`);
            if (this._clipboardSuggestion?.id === suggestion.id) {
                this._clipboardSuggestion = null;
                if (!fromNotification) this._clipboardNotification?.destroy();
                this._clipboardNotification = null;
                this._clipboardBox.hide();
            }
        } catch (error) {
            console.error(error);
            if (this._active && generation === this._generation) {
                this._status.text = 'Could not save the clipboard reminder. Review and try again.';
                Main.notify('Reminder could not be saved', 'Open Remindy to review and retry.');
            }
        } finally {
            if (generation === this._generation) this._approvingSuggestion = null;
        }
    }

    _reviewClipboard(fromNotification = false) {
        const suggestion = this._clipboardSuggestion;
        if (!suggestion || !this._ready) return;
        if (this._editing || this._title.get_text().trim() || this._note.get_text().trim() || this._datePicker.getDate()) {
            this._draftStack.push({editing: this._editing, title: this._title.get_text(), note: this._note.get_text(),
                date: this._datePicker.snapshot(), repeat: this._repeat, interval: this._interval.get_text(),
                repeatUntil: this._repeatUntil.get_text()});
        }
        this._clipboardSuggestion = null;
        if (!fromNotification) this._clipboardNotification?.destroy();
        this._clipboardNotification = null;
        this._clipboardBox.hide();
        this._resetForm();
        this._title.set_text(suggestion.parsed.title);
        this._note.set_text(`Source: clipboard — ${suggestion.original}`);
        if (suggestion.parsed.due) this._datePicker.setValue(suggestion.parsed.due);
        else if (suggestion.parsed.date) this._datePicker.setDateOnly(suggestion.parsed.date);
        this._cancel.label = this._draftStack.length ? 'Return to draft' : 'Clear form';
        this._quickPreview.hide();
        this._status.text = suggestion.parsed.due
            ? `Review ${suggestion.parsed.due}, then choose Add reminder.`
            : suggestion.parsed.reason;
    }

    _ensureNotificationSource() {
        if (!this._notificationSource) {
            const source = new MessageTray.Source({title: 'Remindy', iconName: 'alarm-symbolic'});
            this._notificationSource = source;
            source.connect('destroy', () => {
                if (this._notificationSource === source) this._notificationSource = null;
            });
            Main.messageTray.add(source);
        }
        return this._notificationSource;
    }

    _focusItem(focus) {
        const item = this._items.find(entry => entry.id === focus.id);
        return item && !item.completed && item.due === focus.due &&
            (item.repeat ?? 'none') === (focus.repeat ?? 'none') &&
            (item.repeatInterval ?? 1) === (focus.repeatInterval ?? 1) &&
            (item.repeatUntil ?? '') === (focus.repeatUntil ?? '') &&
            (item.repeatAnchor ?? 0) === (focus.repeatAnchor ?? 0) &&
            (item.snoozeUntil ?? 0) === (focus.snoozeUntil ?? 0) ? item : null;
    }

    _showTimerNotification(focus = null) {
        const source = this._ensureNotificationSource();
        const notification = new MessageTray.Notification({
            source, title: focus ? `Focus finished: ${focus.title}` : 'Timer finished',
            body: focus ? 'Complete this reminder or keep working.' : 'Your countdown is complete.',
            sound: new MessageTray.Sound(null, 'message-new-instant'), isTransient: false,
            resident: !!focus,
        });
        if (focus) {
            let live = true;
            notification.connect('destroy', () => { live = false; });
            notification.addAction('Complete', () => {
                const generation = this._generation;
                this._notificationQueue = this._notificationQueue.then(async () => {
                    if (this._saving && this._pendingWrite) await this._pendingWrite.catch(() => {});
                    if (!this._active || generation !== this._generation) return;
                    const item = this._focusItem(focus);
                    if (!item) {
                        Main.notify('Reminder changed', 'Open Remindy to review it.');
                        if (live) notification.destroy();
                        return;
                    }
                    const saved = await this._commit(this._items.map(entry => entry.id === item.id ? complete(entry, Date.now()) : entry));
                    if (saved && live) notification.destroy();
                    else if (!saved) Main.notify('Reminder could not be updated', 'Try again in Remindy.');
                }).catch(error => {
                    console.error(error);
                    if (this._active && generation === this._generation)
                        Main.notify('Reminder could not be updated', 'Try again in Remindy.');
                });
            });
            notification.addAction('Keep working', () => { if (live) notification.destroy(); });
        }
        source.addNotification(notification);
    }

    _showReminderNotification(item) {
        if (this._reminderNotifications.has(item.id)) return;
        // A separate source avoids GNOME's per-source notification limit hiding
        // outstanding reminders when several become due together.
        const source = new MessageTray.Source({title: 'Remindy', iconName: 'alarm-symbolic'});
        Main.messageTray.add(source);
        const notification = new MessageTray.Notification({
            source,
            title: `Due: ${item.title}`,
            body: [`Scheduled: ${item.due}`, item.note].filter(Boolean).join('\n'),
            sound: new MessageTray.Sound(null, 'message-new-instant'),
            urgency: MessageTray.Urgency.CRITICAL,
            resident: true,
            isTransient: false,
        });
        const occurrence = {id: item.id, due: item.due, snoozeUntil: item.snoozeUntil || 0};
        notification.addAction('Complete', () => this._queueNotificationAction(occurrence, 'complete'));
        notification.addAction('Snooze 15 minutes', () => this._queueNotificationAction(occurrence, 'snooze'));
        this._reminderNotifications.set(item.id, {notification, occurrence});
        notification.connect('destroy', () => {
            if (this._reminderNotifications.get(item.id)?.notification !== notification) return;
            this._reminderNotifications.delete(item.id);
            // Closing the banner is not completion; restore an outstanding alert.
            if (this._active) GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                if (this._active) this._checkDue();
                return GLib.SOURCE_REMOVE;
            });
        });
        source.addNotification(notification);
    }

    _clearReminderNotifications() {
        for (const entry of this._reminderNotifications.values())
            entry.notification.destroy();
        this._reminderNotifications.clear();
    }

    _syncReminderNotifications() {
        for (const [id, entry] of this._reminderNotifications) {
            const item = this._items.find(candidate => candidate.id === id);
            if (!item || item.completed || !item.notified || item.due !== entry.occurrence.due ||
                (item.snoozeUntil || 0) !== entry.occurrence.snoozeUntil)
                entry.notification.destroy();
        }
    }

    _queueNotificationAction(occurrence, action) {
        const generation = this._generation;
        this._notificationQueue = this._notificationQueue.then(async () => {
            if (this._saving && this._pendingWrite) await this._pendingWrite.catch(() => {});
            if (!this._active || generation !== this._generation || !this._ready) return;
            const item = this._items.find(entry => entry.id === occurrence.id);
            // An old notification must never modify an edited, completed or snoozed occurrence.
            if (!item || item.completed || !item.notified || item.due !== occurrence.due ||
                (item.snoozeUntil || 0) !== occurrence.snoozeUntil) return;
            const updated = action === 'complete' ? complete(item, Date.now()) :
                {...item, snoozeUntil: Date.now() + 15 * 60000, notified: false, lastNotifiedAt: 0};
            const saved = await this._commit(this._items.map(entry => entry.id === item.id ? updated : entry));
            if (!saved && this._active && generation === this._generation)
                Main.notify('Reminder could not be updated', 'Open Remindy and try the action again.');
        }).catch(error => {
            console.error(error);
            if (this._active && generation === this._generation)
                Main.notify('Reminder could not be updated', 'Open Remindy and try the action again.');
        });
    }

    _updatePanelAccessibleName() {
        const labels = ['Remindy'];
        if (this._panelTimer.visible) labels.push(this._panelTimer.text);
        if (this._panelStopwatch.visible) labels.push(this._panelStopwatch.text);
        this._button.accessible_name = labels.join(', ');
    }

    _updateBadge() {
        const count = this._items.filter(item => isOverdue(item, Date.now())).length;
        this._badge.text = String(count);
        this._badge.visible = count > 0;
    }

    _updateToday() {
        if (!this._todayNext) return;
        const now = Date.now();
        const summary = todaySummary(this._items, now);
        this._todayNext.text = summary.next ? `Up next: ${summary.next.title} — ${timeUntil(summary.nextTime, now)}` : 'Up next: none scheduled';
        this._todayOverdue.text = `Overdue: ${summary.overdue}`;
        this._todayDone.text = `Done today: ${summary.completed}`;
        const focus = this._focusState?.focus;
        const focusItem = focus ? this._focusItem(focus) : null;
        this._todayFocus.text = focus && focusItem ? `In focus: ${focusItem.title} — ${this._focusState.text}${this._focusState.running ? '' : ' (paused)'}` :
            focus ? 'In focus: reminder changed or completed' : 'In focus: none';
    }

    _render() {
        this._updateBadge();
        this._updateToday();
        this._list.destroy_all_children();
        if (!this._items.length) {
            this._list.add_child(new St.Label({text: 'No reminders yet.'}));
            return;
        }
        const query = this._searchEntry.get_text().trim().toLocaleLowerCase();
        const visibleItems = query ? this._items.filter(item =>
            item.title.toLocaleLowerCase().includes(query) || item.note.toLocaleLowerCase().includes(query)) : this._items;
        if (!visibleItems.length) {
            this._list.add_child(new St.Label({text: 'No reminders match your search.'}));
            return;
        }
        const groups = ['Pinned', 'Overdue', 'Today', 'Upcoming', 'No date', 'Completed'];
        const now = Date.now();
        for (const group of groups) {
            const entries = visibleItems.filter(item => group === 'Pinned' ? item.pinned && !item.completed : !(item.pinned && !item.completed) && groupFor(item, now) === group).sort((a, b) => a.due.localeCompare(b.due));
            if (!entries.length) continue;
            this._list.add_child(new St.Label({text: group, style_class: 'reminder-heading'}));
            for (const item of entries) {
            const row = verticalBox({style_class: item.due && !item.completed ? 'reminder-row reminder-row-scheduled' : 'reminder-row'});
            const description = [item.completed ? `✓ ${item.title}` : item.title, item.due, item.repeat === 'custom' ? `every ${item.repeatInterval} days` : item.repeat !== 'none' ? item.repeat : '', item.snoozeUntil ? `Snoozed until ${new Date(item.snoozeUntil).toLocaleString()}` : '', item.note].filter(Boolean).join(' · ');
            const label = new St.Label({text: description, x_expand: true, style_class: item.due && !item.completed ? 'reminder-scheduled-text' : ''});
            label.clutter_text.line_wrap = true;
            row.add_child(label);
            const actions = new St.BoxLayout({style_class: 'reminder-actions'});
            row.add_child(actions);
            this._action(actions, item.completed ? 'Restore' : 'Complete', () => this._commit(this._items.map(entry => entry.id === item.id ? (entry.completed ? {...entry, completed: false, completedAt: 0, notified: false, lastNotifiedAt: 0} : complete(entry, Date.now())) : entry)));
            this._action(actions, 'Edit', () => {
                this._editing = item.id;
                this._repeat = item.repeat; this._updateRepeatControls();
                this._interval.set_text(String(item.repeatInterval ?? 1)); this._repeatUntil.set_text(item.repeatUntil ?? '');
                this._title.set_text(item.title); this._note.set_text(item.note); this._datePicker.setValue(item.due);
                this._save.label = 'Save changes'; this._cancel.label = 'Cancel edit';
                this._title.clutter_text.grab_key_focus();
            });
            this._action(actions, item.pinned ? 'Unpin' : 'Pin', () => this._commit(this._items.map(entry => entry.id === item.id ? {...entry, pinned: !entry.pinned} : entry)));
            this._action(actions, 'Delete', () => {
                if (this._editing === item.id) this._clearForm();
                this._commit(this._items.filter(entry => entry.id !== item.id));
            });
            if (!item.completed) {
                const focusActions = new St.BoxLayout({style_class: 'reminder-actions'});
                row.add_child(focusActions);
                this._action(focusActions, 'Start focus', () => {
                    const current = this._items.find(entry => entry.id === item.id);
                    if (!current || current.completed) return;
                    if (!this._timers.startFocus(current))
                        this._status.text = 'Reset the current timer before starting a focus session.';
                    else
                        this._status.text = `Focus started: ${current.title}`;
                });
            }
            const link = `${item.title} ${item.note}`.match(/https?:\/\/[^\s<>\"']+/i)?.[0]?.replace(/[),.;!?]+$/, '');
            if (link) {
                const linkActions = new St.BoxLayout({style_class: 'reminder-actions'});
                row.add_child(linkActions);
                this._action(linkActions, 'Open link', () => {
                    try { Gio.AppInfo.launch_default_for_uri(link, global.create_app_launch_context(0, -1)); }
                    catch { this._status.text = 'Could not open the link.'; }
                });
            }
            if (!item.completed && item.due) {
                const snoozeActions = new St.BoxLayout({style_class: 'reminder-actions'});
                row.add_child(snoozeActions);
                snoozeActions.add_child(new St.Label({text: 'Snooze:', y_align: 2, style_class: 'reminder-scheduled-text'}));
                for (const [name, minutes] of [['5 min', 5], ['15 min', 15], ['1 hour', 60]])
                    this._action(snoozeActions, name, () => this._commit(this._items.map(entry => entry.id === item.id ? {...entry, snoozeUntil: Date.now() + minutes * 60000, notified: false, lastNotifiedAt: 0} : entry)));
            }
            this._list.add_child(row);
            }
        }
    }
}
