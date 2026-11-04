export function parseLocal(value) {
    if (!value) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(value);
    if (!match) return null;
    const [, year, month, day, hour, minute] = match.map(Number);
    const date = new Date(year, month - 1, day, hour, minute);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day || date.getHours() !== hour || date.getMinutes() !== minute) return null;
    return date;
}

export function formatLocal(date) {
    const pad = value => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function alertTime(item) {
    return item.snoozeUntil || parseLocal(item.due)?.getTime() || 0;
}

export function dueForAlert(item, now) {
    const time = alertTime(item);
    return !item.completed && time > 0 && time <= now && !item.notified;
}

// Returns the first scheduled occurrence strictly after the supplied instant.
export function nextOccurrence(item, after) {
    if (!item.due || item.repeat === 'none') return null;
    const first = parseLocal(item.due);
    if (!first) return null;
    const reference = new Date(after);
    const result = new Date(first);
    const ordinal = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
    if (item.repeat === 'monthly') {
        const anchor = item.repeatAnchor ?? first.getDate();
        const months = Math.max(1, (reference.getFullYear() - first.getFullYear()) * 12 + reference.getMonth() - first.getMonth());
        function monthAt(offset) {
            const date = new Date(first);
            date.setDate(1);
            date.setMonth(date.getMonth() + offset);
            const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
            date.setDate(Math.min(anchor, lastDay));
            return date;
        }
        let offset = months;
        let candidate = monthAt(offset);
        if (candidate.getTime() <= after) candidate = monthAt(++offset);
        if (item.repeatUntil && formatLocal(candidate).slice(0, 10) > item.repeatUntil) return null;
        return candidate;
    }
    const step = item.repeat === 'weekly' ? 7 : item.repeat === 'custom' ? item.repeatInterval : 1;
    const dayDiff = Math.max(0, ordinal(reference) - ordinal(first));
    const leaps = Math.max(1, Math.floor(dayDiff / step));
    result.setDate(result.getDate() + leaps * step);
    while (result.getTime() <= after || (item.repeat === 'weekdays' && [0, 6].includes(result.getDay())))
        result.setDate(result.getDate() + step);
    if (item.repeatUntil && formatLocal(result).slice(0, 10) > item.repeatUntil) return null;
    return result;
}

export function complete(item, now) {
    const next = nextOccurrence(item, now);
    if (!next) return {...item, completed: true, completedAt: now, snoozeUntil: 0, notified: false, lastNotifiedAt: 0};
    return {...item, due: formatLocal(next), completed: false, completedAt: now, snoozeUntil: 0, notified: false, lastNotifiedAt: 0};
}

export function groupFor(item, now) {
    if (item.completed) return 'Completed';
    if (!item.due) return 'No date';
    const date = new Date(alertTime(item));
    if (date.getTime() <= now) return 'Overdue';
    const today = new Date(now);
    const dateKey = formatLocal(date).slice(0, 10);
    const todayKey = formatLocal(today).slice(0, 10);
    if (dateKey === todayKey) return 'Today';
    return 'Upcoming';
}

export function isOverdue(item, now) {
    return !item.completed && !!item.due && alertTime(item) <= now;
}
