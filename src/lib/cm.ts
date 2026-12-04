// CM.com ticketing: Mode Zero's events, ticket types and shop links.
// API reference: https://docs.cm.com/live/event-ticketing/v1/api-reference
//
// Set in Cloudflare (Settings → Variables and secrets) or .dev.vars:
//   CM_PRODUCT_TOKEN   the product token of the Mode Zero account (header X-CM-ProductToken)
//   CM_PRICE_UNIT      "euros" or "cents": how the account gives prices. Until it is set, prices stay hidden.
// Optional: CM_API_BASE (defaults to production).
//
// Without a token the site still works: Invite shows "next edition to be announced",
// or the edition typed into src/data/invite.ts.

import { getEnv } from './env';
import { localParts } from './time';

interface CmList<T> {
  items?: T[];
}
interface CmEvent {
  id: string;
  name: string;
  start_at?: string;
  end_at?: string;
  timezone?: { name?: string };
  venue?: { name?: string; address?: string; city?: string; zipcode?: string; country_code?: string };
}
interface CmChannel {
  uuid: string;
  slug?: string;
  url?: string;
  online_from?: string;
  online_till?: string;
}
type Translations = Record<string, string> | string | undefined;
interface CmProduct {
  uuid: string;
  name?: Translations;
  subtitle?: Translations;
  price?: number;
  stock?: number;
  capacity?: number;
  has_unlimited_stock?: boolean;
  is_visible?: boolean;
  sales_from?: string;
  sales_until?: string;
}

export type Brand = 'invite' | 'afterworkz' | 'other';

export interface Ticket {
  id: string;
  name: string;
  note?: string;
  /** In euros; undefined while CM_PRICE_UNIT is not set. */
  price?: number;
  state: 'on-sale' | 'last' | 'sold-out' | 'not-yet' | 'closed';
}

export interface LiveEvent {
  id: string;
  brand: Brand;
  name: string;
  /** Local date YYYY-MM-DD and time HH:MM in the event's time zone. */
  date?: string;
  time?: string;
  endTime?: string;
  startAt?: string;
  endAt?: string;
  venue?: string;
  address?: string;
  city?: string;
  country?: string;
  shopUrl?: string;
  tickets: Ticket[];
  soldOut: boolean;
}

const DEFAULT_BASE = 'https://api.cm.com/ticketing/v1';
const CACHE_SECONDS = 300;
/** "Last tickets" shows below this share of a ticket type's capacity (or below 10 tickets). */
const LOW_SHARE = 0.1;

let memo: { at: number; data: LiveEvent[] } | undefined;
const cachedUrls = new Set<string>();

export const cmConfigured = () => Boolean(getEnv('CM_PRODUCT_TOKEN'));

const text = (t: Translations) => {
  if (!t) return '';
  if (typeof t === 'string') return t;
  return t.en ?? t['en-GB'] ?? t.nl ?? Object.values(t)[0] ?? '';
};

export function brandOf(name: string): Brand {
  if (/invite/i.test(name)) return 'invite';
  if (/after\s*work/i.test(name)) return 'afterworkz';
  return 'other';
}

function euros(price: number | undefined): number | undefined {
  if (typeof price !== 'number') return undefined;
  const unit = getEnv('CM_PRICE_UNIT');
  if (unit === 'cents') return price / 100;
  if (unit === 'euros') return price;
  return undefined;
}

async function get<T>(path: string): Promise<T> {
  const base = (getEnv('CM_API_BASE') ?? DEFAULT_BASE).replace(/\/$/, '');
  const url = `${base}${path}`;
  const edge = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const cacheKey = new Request(url);
  let res = edge ? await edge.match(cacheKey) : undefined;
  if (!res) {
    const live = await fetch(url, {
      headers: { accept: 'application/json', 'X-CM-ProductToken': getEnv('CM_PRODUCT_TOKEN') ?? '' },
      signal: AbortSignal.timeout(6000),
    });
    if (!live.ok) {
      const detail = (await live.text().catch(() => '')).slice(0, 300);
      throw new Error(`CM.com ${live.status} for ${path}: ${detail}`);
    }
    const body = await live.text();
    res = new Response(body, {
      headers: { 'content-type': 'application/json', 'cache-control': `public, s-maxage=${CACHE_SECONDS}` },
    });
    if (edge) {
      await edge.put(cacheKey, res.clone()).catch(() => {});
      cachedUrls.add(url);
    }
  }
  return (await res.json()) as T;
}

const list = <T,>(answer: CmList<T> | T[]): T[] => (Array.isArray(answer) ? answer : (answer.items ?? []));

function ticketState(p: CmProduct, now: number): Ticket['state'] {
  if (p.sales_from && Date.parse(p.sales_from) > now) return 'not-yet';
  if (p.sales_until && Date.parse(p.sales_until) < now) return 'closed';
  if (p.has_unlimited_stock) return 'on-sale';
  if (typeof p.stock === 'number') {
    if (p.stock <= 0) return 'sold-out';
    const low = Math.max(10, Math.round((p.capacity ?? 0) * LOW_SHARE));
    if (p.stock <= low) return 'last';
  }
  return 'on-sale';
}

async function loadEvent(e: CmEvent, withTickets: boolean, now: number): Promise<LiveEvent> {
  const zone = e.timezone?.name || 'Europe/Amsterdam';
  const start = e.start_at ? localParts(e.start_at, zone) : undefined;
  const end = e.end_at ? localParts(e.end_at, zone) : undefined;
  const out: LiveEvent = {
    id: e.id,
    brand: brandOf(e.name),
    name: e.name,
    date: start?.date,
    time: start?.time,
    endTime: end?.time,
    startAt: e.start_at,
    endAt: e.end_at,
    venue: e.venue?.name || undefined,
    address: e.venue?.address || undefined,
    city: e.venue?.city || undefined,
    country: e.venue?.country_code || undefined,
    tickets: [],
    soldOut: false,
  };
  if (!withTickets) return out;

  const [channels, products] = await Promise.all([
    get<CmList<CmChannel>>(`/events/${encodeURIComponent(e.id)}/channels?sort=created_at&order=desc`).then(list).catch(() => []),
    get<CmList<CmProduct>>(`/events/${encodeURIComponent(e.id)}/products`).then(list).catch(() => []),
  ]);
  const open = channels.find(
    (c) => c.url && (!c.online_from || Date.parse(c.online_from) <= now) && (!c.online_till || Date.parse(c.online_till) >= now),
  );
  out.shopUrl = (open ?? channels.find((c) => c.url))?.url;

  // the list gives names and prices; stock and sale dates come from each ticket's own record
  const details = await Promise.all(
    products.slice(0, 8).map((p) =>
      get<CmProduct>(`/events/${encodeURIComponent(e.id)}/products/${encodeURIComponent(p.uuid)}`).catch(() => p),
    ),
  );
  out.tickets = details
    .filter((p) => p.is_visible !== false)
    .map((p) => ({
      id: p.uuid,
      name: text(p.name) || 'Ticket',
      note: text(p.subtitle) || undefined,
      price: euros(p.price),
      state: ticketState(p, now),
    }));
  out.soldOut = out.tickets.length > 0 && out.tickets.every((t) => t.state === 'sold-out' || t.state === 'closed');
  return out;
}

/**
 * Events that have not ended yet, soonest first. The first Invite and the first Afterworkz event
 * come with their ticket types; the rest with name, date and place only.
 * Cached for five minutes, in this Worker's memory and in Cloudflare's edge cache.
 */
export async function upcomingEvents(): Promise<LiveEvent[]> {
  if (!cmConfigured()) {
    return import.meta.env.DEV && getEnv('CM_MOCK') === '1' ? mockEvents() : [];
  }
  if (memo && Date.now() - memo.at < CACHE_SECONDS * 1000) return memo.data;
  try {
    const now = Date.now();
    const events = list(await get<CmList<CmEvent>>('/events/?take=100'))
      .filter((e) => !e.end_at || Date.parse(e.end_at) > now)
      .sort((a, b) => Date.parse(a.start_at ?? '') - Date.parse(b.start_at ?? ''));
    const seen = new Set<Brand>();
    const data = await Promise.all(
      events.slice(0, 12).map((e) => {
        const brand = brandOf(e.name);
        const first = !seen.has(brand);
        seen.add(brand);
        return loadEvent(e, first, now);
      }),
    );
    memo = { at: Date.now(), data };
    return data;
  } catch (err) {
    console.error('CM.com request failed', err);
    return memo?.data ?? [];
  }
}

export async function nextEvent(brand: Brand): Promise<LiveEvent | undefined> {
  return (await upcomingEvents()).find((e) => e.brand === brand);
}

/**
 * Called by the webhook: forget what is cached, so the next visitor sees fresh stock.
 * With the id of the event the order was for, that event's tickets are forgotten too.
 */
export async function forgetCmCache(eventId?: string) {
  memo = undefined;
  const edge = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  if (!edge) return;
  const base = (getEnv('CM_API_BASE') ?? DEFAULT_BASE).replace(/\/$/, '');
  const urls = new Set(cachedUrls);
  urls.add(`${base}/events/?take=100`);
  if (eventId) {
    const event = `${base}/events/${encodeURIComponent(eventId)}`;
    urls.add(`${event}/channels?sort=created_at&order=desc`);
    urls.add(`${event}/products`);
    // each ticket type has its own record; their addresses come from the list, read before it is forgotten
    const cached = await edge.match(new Request(`${event}/products`)).catch(() => undefined);
    const products = cached ? list((await cached.json().catch(() => ({}))) as CmList<CmProduct>) : [];
    products.forEach((p) => urls.add(`${event}/products/${encodeURIComponent(p.uuid)}`));
  }
  await Promise.all([...urls].map((u) => edge.delete(new Request(u)).catch(() => false)));
  cachedUrls.clear();
}

/** Local preview only (npm run dev with CM_MOCK=1): one sample Invite edition. */
function mockEvents(): LiveEvent[] {
  const d = new Date(Date.now() + 40 * 86400_000).toISOString().slice(0, 10);
  return [
    {
      id: 'mock-invite',
      brand: 'invite',
      name: '[Sample] Invite',
      date: d,
      time: '22:00',
      endTime: '04:00',
      venue: 'Sample venue',
      city: 'Rotterdam',
      shopUrl: 'https://www.cm.com/ticketing/',
      tickets: [
        { id: 'm1', name: 'Early bird', price: 15, state: 'sold-out' },
        { id: 'm2', name: 'Regular', price: 20, state: 'last' },
        { id: 'm3', name: 'Door', price: 25, state: 'not-yet' },
      ],
      soldOut: false,
    },
  ];
}
