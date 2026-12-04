import { afterworkz, type Special } from '~/data/afterworkz';
import { addDays, longDate, today } from './time';

export interface NextNight {
  /** YYYY-MM-DD */
  date: string;
  /** "Tuesday 8 December", or "Tonight, Tuesday 8 December". */
  label: string;
  tonight: boolean;
  special?: Special;
}

/** The coming Afterworkz: today when it is that weekday, skipping weeks marked as cancelled. */
export function nextAfterworkz(now = new Date()): NextNight {
  const t = today(now);
  let date = addDays(t.iso, (afterworkz.weekday - t.weekday + 7) % 7);
  for (let i = 0; i < 8; i++) {
    const special = afterworkz.specials.find((s) => s.date === date);
    if (!special?.cancelled) {
      const tonight = date === t.iso;
      return { date, label: `${tonight ? 'Tonight, ' : ''}${longDate(date)}`, tonight, special };
    }
    date = addDays(date, 7);
  }
  return { date, label: longDate(date), tonight: false };
}
