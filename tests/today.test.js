import {todaySummary, timeUntil} from '../lib/today.js';
import {complete} from '../lib/schedule.js';
function assert(value, message) { if (!value) throw new Error(message); }
const now = new Date(2026, 10, 4, 10, 0).getTime();
const active = {id: '1', title: 'Review PR', due: '2026-11-04 11:00', completed: false, repeat: 'none', snoozeUntil: 0};
const overdue = {...active, id: '2', due: '2026-11-04 09:00'};
const snoozed = {...overdue, id: '3', snoozeUntil: now + 30 * 60000};
const done = complete({...active, id: '4', due: ''}, now - 5000);
const yesterday = {...done, id: '5', completedAt: new Date(2026, 10, 3, 23, 59).getTime()};
const summary = todaySummary([active, overdue, snoozed, done, yesterday], now);
assert(summary.overdue === 1, 'snoozed reminder is not overdue');
assert(summary.next.id === '3' && summary.nextTime === snoozed.snoozeUntil, 'next uses snooze time');
assert(summary.completed === 1, 'completed count uses local day');
assert(timeUntil(now + 61 * 60000, now) === 'in 1h 1m', 'up next time');
const repeated = complete({...active, repeat: 'daily'}, now);
assert(!repeated.completed && repeated.completedAt === now, 'repeating completion records time');
assert(todaySummary([repeated], now).completed === 1, 'repeating reminder counted today');
assert(todaySummary([{...active, completedAt: now + 1000}], now).completed === 0, 'future completion ignored');
print('Today view checks passed');
