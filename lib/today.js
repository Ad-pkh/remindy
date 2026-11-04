import {alertTime, isOverdue} from './schedule.js';

export function todaySummary(items, now) {
    const current = new Date(now);
    const start = new Date(current.getFullYear(), current.getMonth(), current.getDate()).getTime();
    let next = null;
    let nextTime = Infinity;
    let overdue = 0;
    let completed = 0;
    for (const item of items) {
        if (isOverdue(item, now)) overdue++;
        if (item.completedAt >= start && item.completedAt <= now && item.completedAt > 0) completed++;
        if (item.completed || !item.due) continue;
        const time = alertTime(item);
        if (time > now && time < nextTime) {
            next = item;
            nextTime = time;
        }
    }
    return {next, nextTime: next ? nextTime : null, overdue, completed};
}

export function timeUntil(time, now) {
    const minutes = Math.max(1, Math.ceil((time - now) / 60000));
    if (minutes < 60) return `in ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours < 24) return rest ? `in ${hours}h ${rest}m` : `in ${hours}h`;
    return new Date(time).toLocaleString();
}
