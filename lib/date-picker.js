import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Calendar from 'resource:///org/gnome/shell/ui/calendar.js';
import {formatLocal, parseLocal} from './schedule.js';
import {from24Hour, to24Hour} from './time-selection.js';
import {verticalBox} from './shell-compat.js';

const PickerEventSource = GObject.registerClass(class ReminderPickerEventSource extends Calendar.EventSourceBase {
    get isLoading() { return false; }
    get hasCalendars() { return false; }
    requestRange() {}
    getEvents() { return []; }
    hasEvents() { return false; }
});

export class DatePicker {
    constructor() {
        this.actor = verticalBox({style_class: 'reminder-date-picker'});
        this.actor.add_child(new St.Label({text: 'When should we remind you?', style_class: 'reminder-field-label'}));
        this._dateStatus = new St.Label({text: 'No date set — no notification', style_class: 'reminder-hint'});
        this.actor.add_child(this._dateStatus);
        const shortcuts = new St.BoxLayout({style_class: 'reminder-actions'});
        this.actor.add_child(shortcuts);
        this._today = this._button(shortcuts, 'Today', () => this._selectRelativeDay(0));
        this._tomorrow = this._button(shortcuts, 'Tomorrow', () => this._selectRelativeDay(1));
        this._choose = this._button(shortcuts, 'Calendar', () => this._toggleCalendar());
        this._clear = this._button(shortcuts, 'Clear date', () => this.setValue(''));
        this._calendar = new Calendar.Calendar();
        this._source = new PickerEventSource();
        this._calendar.setEventSource(this._source);
        this._calendar.hide();
        this.actor.add_child(this._calendar);
        this._useDate = this._button(this.actor, 'Use highlighted date', () => {
            this._date = formatLocal(this._calendar._selectedDate).slice(0, 10);
            this._ensureTime(); this._hideCalendar(); this._update();
            this._hourEntry.clutter_text.grab_key_focus();
        });
        this._useDate.hide();
        this._timeRow = new St.BoxLayout({style_class: 'reminder-actions'});
        this.actor.add_child(this._timeRow);
        this._timeRow.add_child(new St.Label({text: 'Time:', y_align: 2}));
        this._hourEntry = new St.Entry({hint_text: 'Hour', accessible_name: 'Hour from 1 to 12', can_focus: true, style_class: 'reminder-time'});
        this._minuteEntry = new St.Entry({hint_text: 'Minute', accessible_name: 'Minute from 00 to 59', can_focus: true, style_class: 'reminder-time'});
        this._timeRow.add_child(this._hourEntry);
        this._timeRow.add_child(new St.Label({text: ':', y_align: 2}));
        this._timeRow.add_child(this._minuteEntry);
        this._periodButton = this._button(this._timeRow, 'AM/PM', () => {
            this._period = this._period === 'AM' ? 'PM' : 'AM';
            this._update();
        });
        this._periodButton.accessible_name = 'Toggle AM or PM';
        this._timeRow.add_child(new St.Label({text: '12-hour time', style_class: 'reminder-hint', y_align: 2}));
        this._date = '';
        this._period = null;
        this._calendar.connect('selected-date-changed', (_calendar, date) => {
            if (this._syncingCalendar) return;
            this._date = formatLocal(new Date(date.to_unix() * 1000)).slice(0, 10);
            this._ensureTime(); this._update(); this._hideCalendar();
            this._choose.grab_key_focus();
        });
        this._update();
    }

    _button(parent, label, callback) {
        const button = new St.Button({label, style_class: 'button', can_focus: true, reactive: true});
        button.connect('clicked', callback);
        parent.add_child(button);
        return button;
    }

    _hideCalendar() { this._calendar.hide(); this._useDate.hide(); }

    _ensureTime() {
        if (this._hourEntry.get_text() || this._minuteEntry.get_text() || this._period) return;
        const now = new Date();
        const next = new Date(now);
        next.setMinutes(next.getMinutes() + 60);
        const crossesMidnight = this._date === formatLocal(now).slice(0, 10) && formatLocal(next).slice(0, 10) !== this._date;
        const time = from24Hour(crossesMidnight ? '23:59' : formatLocal(next).slice(11));
        this._hourEntry.set_text(String(time.hour).padStart(2, '0'));
        this._minuteEntry.set_text(String(time.minute).padStart(2, '0'));
        this._period = time.period;
    }

    _selectRelativeDay(offset) {
        const day = new Date();
        day.setDate(day.getDate() + offset);
        this._date = formatLocal(day).slice(0, 10);
        this._ensureTime(); this._hideCalendar(); this._update();
        this._hourEntry.clutter_text.grab_key_focus();
    }

    _toggleCalendar() {
        if (this._calendar.visible) { this._hideCalendar(); return; }
        const selected = this._date ? parseLocal(`${this._date} 12:00`) : new Date();
        this._syncingCalendar = true;
        try { this._calendar.setDate(selected); } finally { this._syncingCalendar = false; }
        this._calendar.show(); this._useDate.show();
    }

    _update() {
        this._dateStatus.text = this._date ? `Selected date: ${this._date}` : 'No date set — no notification';
        this._clear.visible = !!this._date;
        this._timeRow.visible = !!this._date;
        this._periodButton.label = this._period ?? 'AM/PM';
    }

    setValue(value) {
        const time = value ? from24Hour(value.slice(11)) : null;
        this._date = value ? value.slice(0, 10) : '';
        this._hourEntry.set_text(time ? String(time.hour).padStart(2, '0') : '');
        this._minuteEntry.set_text(time ? String(time.minute).padStart(2, '0') : '');
        this._period = time?.period ?? null;
        this._hideCalendar(); this._update();
    }

    setDateOnly(date) { this.setValue(''); this._date = date; this._update(); }
    getDate() { return this._date; }
    hasIncompleteTime() { return !!this._date && !this.getValue(); }

    getValue() {
        const hour = this._hourEntry.get_text().trim();
        const minute = this._minuteEntry.get_text().trim();
        if (!this._date || !/^\d{1,2}$/.test(hour) || !/^\d{1,2}$/.test(minute)) return '';
        const time = to24Hour({hour: Number(hour), minute: Number(minute), period: this._period});
        return time ? `${this._date} ${time}` : '';
    }

    snapshot() {
        return {date: this._date, hour: this._hourEntry.get_text(), minute: this._minuteEntry.get_text(), period: this._period};
    }

    restore(snapshot) {
        this._date = snapshot.date; this._hourEntry.set_text(snapshot.hour); this._minuteEntry.set_text(snapshot.minute);
        this._period = snapshot.period; this._hideCalendar(); this._update();
    }
}
