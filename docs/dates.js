// Dates in Israel time. Used by the web page and by the server function.
// A task's due is a date like 2026-12-30, and its time is like 18:00 or null.

const dayAndTime = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' });
const noon = (date) => new Date(`${date}T12:00:00Z`);

export function israelNow(at = new Date()) {
  const [date, time] = dayAndTime.format(at).split(' ');
  return { date, time };
}

export const addDays = (date, days) => new Date(noon(date).getTime() + days * 86400000).toISOString().slice(0, 10);

export const isRealDate = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(noon(date)) && noon(date).toISOString().startsWith(date);

/** late, today, later, or none when there is no date. */
export function urgency({ due, time }, now) {
  if (!due) return 'none';
  if (due < now.date || (due === now.date && time && time < now.time)) return 'late';
  return due === now.date ? 'today' : 'later';
}

/** Overdue first, then by date and time. Tasks without a date come last. */
export function byDue(a, b) {
  const rank = (t) => `${t.due ?? '9999-99-99'} ${t.time ?? '99:99'}`;
  return rank(a).localeCompare(rank(b)) || a.id - b.id;
}

/** For example: יום חמישי, 24 בדצמבר */
export function longDate(date, now) {
  const year = date.slice(0, 4) === now.date.slice(0, 4) ? undefined : 'numeric';
  return new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year, timeZone: 'UTC' }).format(noon(date));
}

export const weekday = (date) => new Intl.DateTimeFormat('he-IL', { weekday: 'long', timeZone: 'UTC' }).format(noon(date));
