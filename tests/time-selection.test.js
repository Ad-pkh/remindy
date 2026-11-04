import {from24Hour, to24Hour} from '../lib/time-selection.js';
function assert(value, message) { if (!value) throw new Error(message); }
assert(to24Hour({hour: 12, minute: 0, period: 'AM'}) === '00:00', 'midnight');
assert(to24Hour({hour: 12, minute: 5, period: 'PM'}) === '12:05', 'noon');
assert(to24Hour({hour: 6, minute: 37, period: 'PM'}) === '18:37', 'evening');
assert(from24Hour('00:15').hour === 12 && from24Hour('00:15').period === 'AM', 'midnight display');
assert(from24Hour('23:59').hour === 11 && from24Hour('23:59').period === 'PM', 'late night display');
assert(from24Hour('24:00') === null && to24Hour({hour: 13, minute: 0, period: 'AM'}) === null, 'reject invalid times');
print('Time selection checks passed');
