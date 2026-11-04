export function from24Hour(value) {
    const match = /^(\d{2}):(\d{2})$/.exec(value);
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return null;
    return {hour: hour % 12 || 12, minute, period: hour >= 12 ? 'PM' : 'AM'};
}

export function to24Hour({hour, minute, period}) {
    if (!Number.isInteger(hour) || hour < 1 || hour > 12 || !Number.isInteger(minute) || minute < 0 || minute > 59 || !['AM', 'PM'].includes(period)) return null;
    const h = hour % 12 + (period === 'PM' ? 12 : 0);
    return `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
