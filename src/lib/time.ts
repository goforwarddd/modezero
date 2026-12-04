// Dates as people in the Netherlands read them, whatever time zone the Worker runs in.

const TZ = 'Europe/Amsterdam';
const DAY = 86400_000;

/** Today's date in Amsterdam as YYYY-MM-DD, plus the weekday (0 = Sunday). */
export function today(now = new Date(), timeZone = TZ) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const weekday = new Date(`${parts}T12:00:00Z`).getUTCDay();
  return { iso: parts, weekday };
}

export function addDays(iso: string, days: number) {
  return new Date(Date.parse(`${iso}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** "Tuesday 8 December" for a YYYY-MM-DD date. */
export function longDate(iso: string, withYear = false) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long' }).format(d);
  const month = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long' }).format(d);
  return `${weekday} ${d.getUTCDate()} ${month}${withYear ? ` ${d.getUTCFullYear()}` : ''}`;
}

/** "21 November 2026" for a YYYY-MM-DD date. */
export function shortDate(iso: string) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  const month = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long' }).format(d);
  return `${d.getUTCDate()} ${month} ${d.getUTCFullYear()}`;
}

/** The local date (YYYY-MM-DD) and time ("22:00") of a moment, in the event's own time zone. */
export function localParts(moment: string | number | Date, timeZone = TZ) {
  const d = new Date(moment);
  if (Number.isNaN(d.getTime())) return undefined;
  const date = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return { date, time };
}
