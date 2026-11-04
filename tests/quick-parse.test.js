import {parseQuickReminder} from '../lib/quick-parse.js';
function assert(v,m) { if (!v) throw new Error(m); }
const now = new Date(2026, 10, 3, 10, 15);
assert(parseQuickReminder('Review PR in 30 min', now)?.due === '2026-11-03 10:45', 'relative minutes');
assert(parseQuickReminder('Standup tomorrow 9am', now)?.due === '2026-11-04 09:00', 'tomorrow');
assert(parseQuickReminder('Schedule meeting in 2 pm 30 dec', now)?.due === '2026-12-30 14:00', 'date after time');
assert(parseQuickReminder('Schedule meeting in 2 pm 30 dec', now)?.title === 'Schedule meeting', 'remove date phrase from title');
assert(parseQuickReminder('Meet 30 dec 2 pm', now)?.title === 'Meet', 'title extraction');
assert(parseQuickReminder('Review 30 dec 2', now) === null, 'ambiguous time rejected');
assert(parseQuickReminder('Review in 0 min', now) === null, 'zero rejected');
assert(parseQuickReminder('Meeting 31 feb 2pm', now) === null, 'invalid date rejected');
assert(parseQuickReminder('Use antigravity after 20 days at 12 pm', now)?.due === '2026-11-23 12:00', 'typed day offset and time');
print('Quick reminder parsing checks passed');
