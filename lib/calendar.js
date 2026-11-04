import * as Calendar from 'resource:///org/gnome/shell/ui/calendar.js';
import {nextOccurrence, parseLocal} from './schedule.js';

// GNOME Shell owns the underlying source; augment it without replacing it,
// so events from existing calendars remain present and unchanged.
export class CalendarIntegration {
    constructor(dateMenu, reminders) {
        if (!dateMenu || typeof dateMenu._setEventSource !== 'function' ||
            typeof Calendar.DBusEventSource !== 'function')
            throw new Error('GNOME calendar integration is unavailable');
        this._menu = dateMenu;
        this._reminders = reminders;
        this._originalSet = dateMenu._setEventSource;
        const integration = this;
        this._wrappedSet = function (source) {
            integration._detach();
            integration._originalSet.call(this, source);
            integration._attach(source);
        };
        dateMenu._setEventSource = this._wrappedSet;
        try {
            this._attach(dateMenu._eventSource);
        } catch (error) {
            dateMenu._setEventSource = this._originalSet;
            try { this._detach(); } catch { /* Preserve the original startup error. */ }
            throw error;
        }
    }

    _attach(source) {
        if (!(source instanceof Calendar.DBusEventSource)) return;
        this._source = source;
        this._originalGetEvents = source.getEvents;
        this._originalHasEvents = source.hasEvents;
        this._hasCalendarsOwn = Object.getOwnPropertyDescriptor(source, 'hasCalendars');
        const inheritedHasCalendars = source.hasCalendars;
        const integration = this;
        this._getEvents = function (begin, end) {
            return [...integration._originalGetEvents.call(this, begin, end), ...integration._events(begin, end)]
                .sort((a, b) => a.date - b.date);
        };
        this._hasEvents = function (day) {
            const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
            const begin = new Date(day.getFullYear(), day.getMonth(), day.getDate());
            return integration._originalHasEvents.call(this, day) || integration._events(begin, end).length > 0;
        };
        source.getEvents = this._getEvents;
        source.hasEvents = this._hasEvents;
        // Read the real source's changing getter, not its value at installation.
        let prototype = Object.getPrototypeOf(source);
        let descriptor;
        while (prototype && !descriptor) {
            descriptor = Object.getOwnPropertyDescriptor(prototype, 'hasCalendars');
            prototype = Object.getPrototypeOf(prototype);
        }
        this._hasCalendars = () => (descriptor?.get ? descriptor.get.call(source) : inheritedHasCalendars) || integration._reminders().some(item => !item.completed && item.due);
        Object.defineProperty(source, 'hasCalendars', {configurable: true, get: this._hasCalendars});
        this.refresh();
    }

    _events(begin, end) {
        if (!(begin instanceof Date) || !(end instanceof Date)) return [];
        const events = [];
        for (const item of this._reminders()) {
            if (item.completed || !item.due) continue;
            const first = parseLocal(item.due);
            if (!first || first >= end) continue;
            let date = first;
            if (date < begin) date = nextOccurrence(item, begin.getTime() - 1);
            while (date && date < end) {
                const start = new Date(date);
                events.push({id: `reminder-${item.id}-${start.getTime()}`, date: start, end: start, summary: item.title});
                date = nextOccurrence(item, date.getTime());
            }
        }
        return events;
    }

    refresh() {
        if (!this._source) return;
        this._source.notify('has-calendars');
        this._source.emit('changed');
    }

    _detach() {
        const source = this._source;
        if (!source) return;
        if (source.getEvents === this._getEvents) source.getEvents = this._originalGetEvents;
        if (source.hasEvents === this._hasEvents) source.hasEvents = this._originalHasEvents;
        if (Object.getOwnPropertyDescriptor(source, 'hasCalendars')?.get === this._hasCalendars) {
            if (this._hasCalendarsOwn) Object.defineProperty(source, 'hasCalendars', this._hasCalendarsOwn);
            else delete source.hasCalendars;
        }
        this._source = null;
        source.notify('has-calendars');
        source.emit('changed');
    }

    destroy() {
        if (this._menu._setEventSource === this._wrappedSet)
            this._menu._setEventSource = this._originalSet;
        this._detach();
        this._menu = null;
    }
}
