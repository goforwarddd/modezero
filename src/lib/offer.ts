// What access costs: an amount to start, an amount every month, when the first monthly amount is
// collected, and whether the prices show on the public Courses page. The owner sets it in the
// admin (Subscription); it is kept as one setting, "course:offer". Until someone saves there, it
// is what is written in src/data/teaching.ts.
//
// A change counts for people who pay from then on. Someone who already pays keeps the amount they
// started with: their subscription at Stripe stays on its own price.
import { course } from '~/data/teaching';
import { stored, table } from './store';

export interface Offer {
  /** euros, once, on the first day */
  once: number;
  /** euros, every month */
  monthly: number;
  /** 'later': the first monthly amount a month after the start. 'now': together with the start amount. */
  monthlyStarts: 'later' | 'now';
  /** also show the amounts on the public Courses page */
  showPrices: boolean;
  /** the Courses page is on the site: in the menu, at /courses/ and behind the buttons that lead to it */
  pageOn: boolean;
}
interface Kept extends Record<string, unknown> {
  key: string;
  value: Partial<Offer>;
  updated_at?: string;
}
const settings = (request: Request) => table<Kept>(request, 'settings', 'key');
const KEY = 'course:offer';

export const writtenOffer = (): Offer => ({ once: course.once, monthly: course.monthly, monthlyStarts: course.monthlyStarts, showPrices: course.showPrices, pageOn: course.pageOn });

const whole = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};

// pages ask on every visit; one answer serves half a minute of visits
let kept: { at: number; offer: Offer } | undefined;

export async function offerOf(request: Request, fresh = false): Promise<Offer> {
  if (!stored(request)) return writtenOffer();
  if (!fresh && kept && Date.now() - kept.at < 30_000) return kept.offer;
  let offer = writtenOffer();
  try {
    const value = (await settings(request).one(KEY))?.value;
    if (value) {
      offer = {
        once: whole(value.once, 1, 5000) ?? offer.once,
        monthly: whole(value.monthly, 1, 1000) ?? offer.monthly,
        monthlyStarts: value.monthlyStarts === 'now' || value.monthlyStarts === 'later' ? value.monthlyStarts : offer.monthlyStarts,
        showPrices: typeof value.showPrices === 'boolean' ? value.showPrices : offer.showPrices,
        pageOn: typeof value.pageOn === 'boolean' ? value.pageOn : offer.pageOn,
      };
    }
  } catch (err) {
    console.error('offer', err);
  }
  kept = { at: Date.now(), offer };
  return offer;
}

/** Saves the offer as the owner set it. Whole euros; the start amount from 1 to 5000, the monthly amount from 1 to 1000. */
export async function saveOffer(request: Request, input: Record<string, unknown>): Promise<{ ok: true; offer: Offer } | { ok: false; message: string }> {
  const once = whole(input.once, 1, 5000);
  const monthly = whole(input.monthly, 1, 1000);
  if (once === undefined) return { ok: false, message: 'The start amount is a whole number of euros, from 1 to 5000.' };
  if (monthly === undefined) return { ok: false, message: 'The monthly amount is a whole number of euros, from 1 to 1000.' };
  const offer: Offer = { once, monthly, monthlyStarts: input.monthlyStarts === 'now' ? 'now' : 'later', showPrices: input.showPrices === true, pageOn: input.pageOn === true };
  await settings(request).put({ key: KEY, value: offer, updated_at: new Date().toISOString() });
  kept = { at: Date.now(), offer };
  return { ok: true, offer };
}

/** Is the Courses page on the site? Asked by the menu and by every button that leads to it. */
export const coursesOn = async (request: Request) => (await offerOf(request).catch(() => writtenOffer())).pageOn;
