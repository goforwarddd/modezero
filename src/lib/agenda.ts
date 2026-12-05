// The Afterworkz agenda: the nights the crew picked in /admin/. The site shows the next one.
// While no coming night is picked, the site keeps its own rhythm: the next Tuesday
// (src/lib/afterworkz.ts), so the page is never without a date.
import { afterworkz } from '~/data/afterworkz';
import { nextAfterworkz, type NextNight } from './afterworkz';
import { stored, table } from './store';
import { longDate, today } from './time';

export interface Night extends Record<string, unknown> {
  /** YYYY-MM-DD */
  date: string;
  /** A few words for that night, for example a special edition. Shown under the date. */
  note?: string | null;
  added_by?: string | null;
  created_at?: string;
}

const nights = (request: Request) => table<Night>(request, 'afterworkz_dates', 'date');

/** A real calendar day, written as YYYY-MM-DD. */
export const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;

// The pages ask for the next night on every visit; one answer serves half a minute of visits.
let kept: { at: number; rows: Night[] } | undefined;
const FRESH = 30_000;

/** The nights the crew picked, from today on, soonest first. */
export async function pickedNights(request: Request, fresh = false): Promise<Night[]> {
  if (!stored(request)) return [];
  const from = today().iso;
  if (!fresh && kept && Date.now() - kept.at < FRESH) return kept.rows.filter((r) => r.date >= from);
  const rows = (await nights(request).all({ order: 'date', from: ['date', from], limit: 200 })).map((r) => ({ ...r, date: String(r.date).slice(0, 10) }));
  kept = { at: Date.now(), rows };
  return rows;
}

/** Puts a night on the agenda, or takes it off. */
export async function setNight(request: Request, date: string, on: boolean, by: string) {
  if (on) await nights(request).put({ date, added_by: by });
  else await nights(request).drop(date);
  kept = undefined;
}

/** A few words for a night that is on the agenda. Returns false when that night is not picked. */
export async function noteNight(request: Request, date: string, note: string) {
  if (!(await nights(request).one(date))) return false;
  await nights(request).put({ date, note: note || null });
  kept = undefined;
  return true;
}

/** What the site shows: the next night the crew picked, or the next Tuesday while they picked none. */
export async function comingAfterworkz(request: Request, now = new Date()): Promise<{ night: NextNight; coming: Night[] }> {
  let rows: Night[] = [];
  try {
    rows = await pickedNights(request);
  } catch (err) {
    console.error('agenda', err);
  }
  const first = rows[0];
  if (!first) return { night: nextAfterworkz(now), coming: [] };
  const tonight = first.date === today(now).iso;
  const special = first.note ? { date: first.date, title: first.note } : afterworkz.specials.find((s) => s.date === first.date);
  return { night: { date: first.date, label: `${tonight ? 'Tonight, ' : ''}${longDate(first.date)}`, tonight, special }, coming: rows.slice(0, 6) };
}
