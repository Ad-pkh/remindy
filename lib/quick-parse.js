import {formatLocal, parseLocal} from './schedule.js';

// Deliberately small grammar: reject ambiguous input instead of guessing.
export function parseQuickReminder(input, now = new Date()) {
    const text = input.trim().replace(/\s+/g, ' ');
    if (!text || text.length > 1900) return null;
    // Share calendar-day parsing with clipboard suggestions while keeping the
    // trigger word optional for text typed directly into Remindy.
    if (/\b(?:in|after)\s+\d{1,4}\s*(?:d|days?)\b/i.test(text)) {
        const parsed = parseClipboardReminder(`remind ${text}`, now);
        return parsed?.due ? {title: parsed.title, due: parsed.due} : null;
    }
    let match = /\b(?:in)\s+(\d{1,4})\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\b/i.exec(text);
    let date;
    if (match) {
        const amount = Number(match[1]);
        if (!amount) return null;
        const minutes = amount * (/^h/i.test(match[2]) ? 60 : 1);
        if (minutes > 525600) return null;
        date = new Date(Math.ceil((now.getTime() + minutes * 60000) / 60000) * 60000);
    } else {
        const pattern = /\b(today|tomorrow|(?:\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+\d{4})?))\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i;
        match = pattern.exec(text);
        if (!match) {
            // Also accept "2 pm 30 dec".
            const reverse = /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s+(?:on\s+)?(\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+\d{4})?)\b/i.exec(text);
            if (!reverse) {
                // A clock without a date means the next occurrence. Do not
                // discard an explicit but unsupported or incomplete date.
                if (/\b(?:today|tomorrow|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i.test(text)) return null;
                const parsed = parseClipboardReminder(`remind ${text}`, now);
                return parsed?.due && parsed.title !== 'Reminder' ? {title: parsed.title, due: parsed.due} : null;
            }
            match = [reverse[0], reverse[4], reverse[1], reverse[2], reverse[3]];
            match.index = reverse.index;
        }
        const hour = Number(match[2]), minute = Number(match[3] ?? 0);
        if (hour < 1 || hour > 12 || minute > 59) return null;
        const dayText = match[1].toLowerCase();
        const hour24 = hour % 12 + (match[4].toLowerCase() === 'pm' ? 12 : 0);
        date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour24, minute);
        if (dayText === 'tomorrow') date.setDate(date.getDate() + 1);
        else if (dayText !== 'today') {
            const [dayString, monthString, yearString] = dayText.split(/\s+/);
            const month = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(monthString.slice(0, 3));
            const day = Number(dayString);
            const year = yearString ? Number(yearString) : now.getFullYear();
            date = new Date(year, month, day, hour24, minute);
            if (date.getMonth() !== month || date.getDate() !== day) return null;
            if (!yearString && date <= now) date.setFullYear(date.getFullYear() + 1);
            if (date.getMonth() !== month || date.getDate() !== day) return null;
        }
        if (date <= now || date.getHours() !== hour24 || date.getMinutes() !== minute) return null;
    }
    const due = formatLocal(date);
    if (!parseLocal(due)) return null;
    const title = (text.slice(0, match.index) + text.slice(match.index + match[0].length)).replace(/\s+/g, ' ').trim().replace(/\s+(?:at|on|in)$/i, '').trim();
    if (!title || title.length > 200) return null;
    return {title, due};
}

// Clipboard capture is deliberately opt-in per message: a trigger is required.
// Incomplete or ambiguous schedules are returned as drafts, never guessed.
export function parseClipboardReminder(input, now = new Date()) {
    const text = input.trim().replace(/\s+/g, ' ');
    if (!text || text.length > 1900 || !/\bremind(?:er)?\b/i.test(text)) return null;
    const relative = /\b(?:in|after|at)\s+(\d{1,4})\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\b/i.exec(text);
    const relativeDays = /\b(?:in|after)\s+(\d{1,4})\s*(?:d|days?)\b/i.exec(text);
    const datePattern = /\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?\b/i;
    const dateMatch = datePattern.exec(text);
    const dayMatch = /\b(today|tomorrow)\b/i.exec(text);
    const clockMatch = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(text);
    const used = [];
    let date = null;
    let due = null;
    let reason = 'Choose a date and time.';
    if (relativeDays) {
        const days = Number(relativeDays[1]);
        if (days < 1 || days > 3650 || relative || dateMatch || dayMatch) {
            reason = 'Choose one valid date and time for this reminder.';
        } else {
            const target = new Date(now);
            target.setDate(target.getDate() + days);
            used.push([relativeDays.index, relativeDays.index + relativeDays[0].length]);
            const ambiguousClock = !clockMatch && /\bat\s+\d{1,2}(?::\d{1,2})?\b(?!\s*(?:am|pm)\b)/i.test(text);
            if (clockMatch) {
                const hour = Number(clockMatch[1]);
                const minute = Number(clockMatch[2] ?? 0);
                if (hour >= 1 && hour <= 12 && minute <= 59) {
                    const hour24 = hour % 12 + (clockMatch[3].toLowerCase() === 'pm' ? 12 : 0);
                    target.setHours(hour24, minute, 0, 0);
                    used.push([clockMatch.index, clockMatch.index + clockMatch[0].length]);
                    if (target.getHours() === hour24 && target.getMinutes() === minute) due = formatLocal(target);
                }
                if (!due) {
                    date = formatLocal(target).slice(0, 10);
                    reason = 'Choose a valid time for the detected date.';
                }
            } else if (ambiguousClock) {
                date = formatLocal(target).slice(0, 10);
                reason = 'Choose AM or PM for the detected date.';
            } else {
                due = formatLocal(new Date(Math.ceil(target.getTime() / 60000) * 60000));
            }
            if (due && !parseLocal(due)) {
                due = null;
                reason = 'Choose a valid date and time.';
            }
        }
    } else if (relative) {
        const quantity = Number(relative[1]);
        const minutes = quantity * (/^h/i.test(relative[2]) ? 60 : 1);
        if (quantity > 0 && minutes <= 525600) {
            const target = new Date(Math.ceil((now.getTime() + minutes * 60000) / 60000) * 60000);
            due = formatLocal(target);
            if (!parseLocal(due)) due = null;
            else used.push([relative.index, relative.index + relative[0].length]);
        }
    } else {
        let selected = null;
        let hasYear = false;
        if (dateMatch) {
            const day = Number(dateMatch[1]);
            const month = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(dateMatch[2].slice(0, 3).toLowerCase());
            hasYear = !!dateMatch[3];
            const year = hasYear ? Number(dateMatch[3]) : now.getFullYear();
            selected = new Date(year, month, day, 12, 0);
            if (selected.getFullYear() !== year || selected.getMonth() !== month || selected.getDate() !== day) selected = null;
            if (selected && !hasYear) {
                const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                if (selected < today) selected.setFullYear(selected.getFullYear() + 1);
                if (selected.getMonth() !== month || selected.getDate() !== day) selected = null;
            }
            if (selected) used.push([dateMatch.index, dateMatch.index + dateMatch[0].length]);
        } else if (dayMatch) {
            selected = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0);
            if (dayMatch[1].toLowerCase() === 'tomorrow') selected.setDate(selected.getDate() + 1);
            used.push([dayMatch.index, dayMatch.index + dayMatch[0].length]);
        }
        let clock = null;
        if (clockMatch) {
            const hour = Number(clockMatch[1]);
            const minute = Number(clockMatch[2] ?? 0);
            if (hour >= 1 && hour <= 12 && minute <= 59) {
                clock = {hour: hour % 12 + (clockMatch[3].toLowerCase() === 'pm' ? 12 : 0), minute};
                used.push([clockMatch.index, clockMatch.index + clockMatch[0].length]);
            }
        }
        const invalidDate = !!dateMatch && !selected;
        if (invalidDate) {
            reason = 'The copied date is invalid. Choose a date and time.';
        } else if (selected && !clock) {
            date = formatLocal(selected).slice(0, 10);
            reason = 'Choose a time for the detected date.';
        } else if (clock) {
            const target = selected ?? new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0);
            target.setHours(clock.hour, clock.minute, 0, 0);
            if (!selected && target <= now) target.setDate(target.getDate() + 1);
            else if (dateMatch && !hasYear && target <= now) target.setFullYear(target.getFullYear() + 1);
            if (target > now && target.getHours() === clock.hour && target.getMinutes() === clock.minute &&
                (!dateMatch || target.getMonth() === ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(dateMatch[2].slice(0, 3).toLowerCase())) &&
                (!dateMatch || target.getDate() === Number(dateMatch[1]))) {
                due = formatLocal(target);
                if (!parseLocal(due)) due = null;
            }
            if (!due) reason = 'Choose a future date and time.';
        }
    }
    // Remove only recognized pieces; retain unknown or misspelled text for review.
    let title = text;
    for (const [start, end] of used.sort((a, b) => b[0] - a[0])) title = title.slice(0, start) + ' ' + title.slice(end);
    title = title.replace(/\bremind(?:er)?(?:\s+me)?\b/gi, ' ')
        .replace(/^[\s,;:–-]*(?:(?:to|for|at|on)\b[\s,;:–-]*)+/i, '')
        .replace(/[\s,;:–-]*(?:\b(?:to|for|at|on)\b[\s,;:–-]*)+$/i, '')
        .replace(/\s+/g, ' ').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '').trim();
    if (!title) title = 'Reminder';
    if (title.length > 200) title = title.slice(0, 200).trim();
    return {title, due, date, reason};
}
