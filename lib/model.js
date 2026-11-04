import {parseLocal} from './schedule.js';

export function validateDate(value) {
    if (!value) return true;
    return parseLocal(value) !== null;
}

export function validateReminder(item) {
    return item && typeof item.id === 'string' && item.id.length > 0 &&
        typeof item.title === 'string' && item.title.trim().length > 0 && item.title.length <= 200 &&
        typeof item.note === 'string' && item.note.length <= 2000 &&
        typeof item.due === 'string' && validateDate(item.due) && typeof item.completed === 'boolean' &&
        (item.repeat === undefined || ['none', 'daily', 'weekly', 'weekdays', 'monthly', 'custom'].includes(item.repeat)) &&
        (item.repeat === undefined || item.repeat === 'none' || !!item.due) &&
        (item.repeatInterval === undefined || (Number.isInteger(item.repeatInterval) && item.repeatInterval >= 1 && item.repeatInterval <= 365)) &&
        (item.repeatAnchor === undefined || (Number.isInteger(item.repeatAnchor) && item.repeatAnchor >= 1 && item.repeatAnchor <= 31)) &&
        (item.repeatUntil === undefined || item.repeatUntil === '' || (typeof item.repeatUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.repeatUntil) && validateDate(`${item.repeatUntil} 12:00`) && item.repeat !== 'none' && !!item.due && item.repeatUntil >= item.due.slice(0, 10))) &&
        (item.repeat !== 'weekdays' || ![0, 6].includes(parseLocal(item.due).getDay())) &&
        (item.pinned === undefined || typeof item.pinned === 'boolean') &&
        (item.completedAt === undefined || (Number.isSafeInteger(item.completedAt) && item.completedAt >= 0)) &&
        (item.notified === undefined || typeof item.notified === 'boolean') &&
        (item.lastNotifiedAt === undefined || (Number.isSafeInteger(item.lastNotifiedAt) && item.lastNotifiedAt >= 0)) &&
        (item.snoozeUntil === undefined || (Number.isSafeInteger(item.snoozeUntil) && item.snoozeUntil >= 0));
}

export function parseDocument(bytes) {
    if (bytes === null) return [];
    const doc = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
    if (doc.version !== 1 || !Array.isArray(doc.items) || doc.items.length > 1000 ||
        !doc.items.every(validateReminder) || new Set(doc.items.map(item => item.id)).size !== doc.items.length)
        throw new Error('Invalid reminder data');
    return doc.items.map(item => ({...item, pinned: item.pinned ?? false, completedAt: item.completedAt ?? 0, repeat: item.repeat ?? 'none', notified: item.notified ?? false, lastNotifiedAt: item.lastNotifiedAt ?? 0, snoozeUntil: item.snoozeUntil ?? 0, repeatInterval: item.repeatInterval ?? 1, repeatUntil: item.repeatUntil ?? '', repeatAnchor: item.repeatAnchor ?? (item.due ? parseLocal(item.due).getDate() : 1)}));
}
