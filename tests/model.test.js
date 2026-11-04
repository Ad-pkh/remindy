import {validateDate, validateReminder, parseDocument} from '../lib/model.js';
function assert(value, message) { if (!value) throw new Error(message); }
assert(validateDate('2028-02-29 09:30'), 'leap date');
assert(!validateDate('2027-02-29 09:30'), 'invalid date');
assert(!validateDate('2026-01-01 25:00'), 'invalid time');
assert(validateDate(''), 'optional date');
const item = {id: 'one', title: 'Pay bill', note: '', due: '2026-11-05 09:00', completed: false};
assert(validateReminder(item), 'valid reminder');
assert(!validateReminder({...item, title: ' '}), 'empty title');
const bytes = new TextEncoder().encode(JSON.stringify({version: 1, items: [item]}));
assert(parseDocument(bytes)[0].title === item.title, 'round trip');
let rejected = false;
try { parseDocument(new TextEncoder().encode('{"version":2,"items":[]}')); } catch { rejected = true; }
assert(rejected, 'unknown version must be rejected');
assert(!validateReminder({...item, repeat: 'custom', repeatInterval: 0}), 'invalid interval');
assert(!validateReminder({...item, repeat: 'daily', repeatUntil: '2026-02-30'}), 'invalid end date');
assert(!validateReminder({...item, due: '2026-11-07 09:00', repeat: 'weekdays'}), 'weekday start cannot be weekend');
assert(!validateReminder({...item, pinned: 'yes'}), 'invalid pin value');
assert(parseDocument(bytes)[0].pinned === false, 'legacy reminder defaults to unpinned');
assert(!validateReminder({...item, lastNotifiedAt: -1}), 'invalid last notification timestamp');
const notifiedDoc = new TextEncoder().encode(JSON.stringify({version: 1, items: [{...item, notified: true, lastNotifiedAt: 123456}]}));
assert(parseDocument(notifiedDoc)[0].lastNotifiedAt === 123456, 'notification timestamp survives reload');
const completionDoc = new TextEncoder().encode(JSON.stringify({version: 1, items: [{...item, completed: true, completedAt: 123456}]}));
assert(parseDocument(completionDoc)[0].completedAt === 123456, 'completion time survives reload');
assert(!validateReminder({...item, completedAt: -1}), 'invalid completion time rejected');
print('Reminder model checks passed');
