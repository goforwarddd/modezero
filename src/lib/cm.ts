// CM.com ticketing: Mode Zero's events, ticket types and shop links.
// API reference: https://docs.cm.com/live/event-ticketing/v1/api-reference
//
// Set in Cloudflare (Settings → Variables and secrets) or .dev.vars:
//   CM_PRODUCT_TOKEN   the product token of the Mode Zero account (header X-CM-ProductToken)
//   CM_PRICE_UNIT      "euros" or "cents": how the account gives prices. The crew can also set this
//                      in the admin (Tickets), which goes first. Until one of the two is set, prices stay hidden.
// Optional: CM_API_BASE (defaults to production).
//
// Without a token the site still works: Invite shows "next edition to be announced",
// or the edition typed into src/data/invite.ts.
//
// The banner of an edition is not in this API. It is read from the shop's own public page: the
// wide picture across its top (the header image of the shop's design), or else the picture the
// page names for when the shop is shared.

import { buyable, type TicketState } from '~/data/tickets';
import { getEnv } from './env';
import { kept, renew, type Keeping } from './kept';
import { stored, table } from './store';
import { fetchAs } from './timing';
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
  /** CM.com's own status of the ticket: ONLINE, NOT_IN_SALE, DOOR_SALE, IN_RESERVATION, SOLD_OUT, OFFLINE or HIDDEN. */
  ticket_status_type_id?: string;
}

export type Brand = 'invite' | 'afterworkz' | 'other';

export interface Ticket {
  id: string;
  name: string;
  note?: string;
  /** In euros; undefined while CM_PRICE_UNIT is not set. */
  price?: number;
  state: TicketState;
}

/** The picture CM.com shows for an edition's shop. */
export interface Banner {
  /** Where CM.com keeps it. A page never loads this address: it asks our own /api/cm-banner/. */
  src: string;
  /** Its size in pixels, when the file says so. */
  width?: number;
  height?: number;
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
  /** For an event that comes with its ticket types, when its shop has a picture: the wide one across the top of the shop. */
  banner?: Banner;
  /** The upright picture the shop names for sharing (the poster), when it has one. */
  poster?: Banner;
  tickets: Ticket[];
  soldOut: boolean;
  /** Can anything be bought in the shop now? True too while CM.com names no ticket types. */
  onSale: boolean;
}

const DEFAULT_BASE = 'https://api.cm.com/ticketing/v1';
const CACHE_SECONDS = 300;
/** "Last tickets" shows below this share of a ticket type's capacity (or below 10 tickets). */
const LOW_SHARE = 0.1;

const cachedUrls = new Set<string>();
/** How long a copy of the events may still be shown while a new one is made (src/lib/kept.ts). */
const GOOD_HOURS = 6;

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

/** How CM.com gives its prices. '' means nobody has said yet, and prices stay hidden. */
export type PriceUnit = 'euros' | 'cents' | '';
const asUnit = (v: unknown): PriceUnit => (v === 'euros' || v === 'cents' ? v : '');
// the crew's choice from the admin, read from the settings at most once a minute
let chosen: { at: number; unit: PriceUnit } | undefined;
interface KeptUnit extends Record<string, unknown> {
  key: string;
  value: { unit?: string };
  updated_at?: string;
}
const unitSetting = (request: Request) => table<KeptUnit>(request, 'settings', 'key');

/** The unit in force: what the crew set in the admin, or else the CM_PRICE_UNIT variable. */
export async function priceUnit(request?: Request): Promise<PriceUnit> {
  if (request && stored(request) && !(chosen && Date.now() - chosen.at < 60_000)) {
    try {
      chosen = { at: Date.now(), unit: asUnit((await unitSetting(request).one('cm:unit'))?.value?.unit) };
    } catch (err) {
      console.error('price unit setting', err);
    }
  }
  return chosen?.unit || asUnit(getEnv('CM_PRICE_UNIT'));
}

export async function savePriceUnit(request: Request, unit: unknown) {
  const value = asUnit(unit);
  await unitSetting(request).put({ key: 'cm:unit', value: { unit: value }, updated_at: new Date().toISOString() });
  chosen = { at: Date.now(), unit: value };
  await renewEvents(request);
  return value;
}

const inEuros = (price: number | undefined, unit: PriceUnit) => (typeof price !== 'number' || !unit ? undefined : unit === 'cents' ? price / 100 : price);
function euros(price: number | undefined): number | undefined {
  return inEuros(price, chosen?.unit || asUnit(getEnv('CM_PRICE_UNIT')));
}

async function get<T>(path: string): Promise<T> {
  const base = (getEnv('CM_API_BASE') ?? DEFAULT_BASE).replace(/\/$/, '');
  const url = `${base}${path}`;
  const edge = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const cacheKey = new Request(url);
  let res = edge ? await edge.match(cacheKey) : undefined;
  if (!res) {
    const live = await fetchAs('cm')(url, {
      headers: { accept: 'application/json', 'X-CM-ProductToken': getEnv('CM_PRODUCT_TOKEN') ?? '' },
      signal: AbortSignal.timeout(4000),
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

// What CM.com itself says about a ticket goes first: the site never says "Last tickets" of one that
// CM.com shows as not on sale or sold out. Then its sale dates, then what is left of it.
const STATUS: Record<string, TicketState> = { SOLD_OUT: 'sold-out', NOT_IN_SALE: 'not-on-sale', DOOR_SALE: 'door', IN_RESERVATION: 'reserved' };
/** A ticket CM.com keeps off the shop (hidden or offline) stays off the site too. */
const offShop = (p: CmProduct) => p.is_visible === false || /^(HIDDEN|OFFLINE)$/i.test(p.ticket_status_type_id ?? '');

function ticketState(p: CmProduct, now: number): TicketState {
  const said = STATUS[(p.ticket_status_type_id ?? '').toUpperCase()];
  if (said) return said;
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

/* ── The shop's page: is it CM.com's, may it open inside our pages, and which picture does it show ── */

/**
 * Is this one of CM.com's own addresses? Only those open in a window on our pages (the site's
 * content policy lets a frame load nothing else) and only those are read for a banner.
 * On a try-out server the stand-in that plays the API counts too.
 */
export function onCm(address?: string): boolean {
  try {
    const u = new URL(address ?? '');
    if (u.protocol === 'https:' && (u.hostname === 'cm.com' || u.hostname.endsWith('.cm.com'))) return true;
    const base = new URL(getEnv('CM_API_BASE') ?? DEFAULT_BASE);
    return (base.hostname === '127.0.0.1' || base.hostname === 'localhost') && u.origin === base.origin;
  } catch {
    return false;
  }
}

/** Does "Get tickets" open the shop in a window on the page? CM_SHOP_EMBED=1, and only for CM.com's own shop. */
export const shopInPage = (address?: string) => getEnv('CM_SHOP_EMBED') === '1' && onCm(address);

const PICTURE = /^image\/(jpeg|png|webp|avif|gif)\b/i;
const BANNER_MAX = 8 * 1024 * 1024;

/** At most the first `max` bytes of an answer; the rest is not downloaded. */
async function firstBytes(res: Response, max: number): Promise<Uint8Array> {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    parts.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  const out = new Uint8Array(Math.min(size, max));
  let at = 0;
  for (const part of parts) {
    const room = out.length - at;
    if (room <= 0) break;
    out.set(room < part.length ? part.subarray(0, room) : part, at);
    at += Math.min(room, part.length);
  }
  return out;
}

const unescape = (t: string) => t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/gi, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** The attributes of one HTML tag, names in lower case. */
function attrsOf(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) attrs[m[1].toLowerCase()] = unescape(m[2] ?? m[3] ?? m[4] ?? '');
  return attrs;
}

/** A picture's address as a page wrote it, made whole; only https (or the try-out stand-in). */
function pictureAddress(named: string | undefined, pageUrl: string): string | undefined {
  if (!named?.trim()) return undefined;
  try {
    const u = new URL(named.trim(), pageUrl);
    return u.protocol === 'https:' || onCm(u.href) ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The main banner of a shop: the wide picture across the top of its page (the "header image" of
 * the shop's design, the one for a computer screen; else the one for a phone).
 */
export function headerPicture(html: string, pageUrl: string): string | undefined {
  let phone: string | undefined;
  for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
    const attrs = attrsOf(tag);
    const kinds = (attrs.class ?? '').split(/\s+/);
    if (!kinds.includes('header-image') || !attrs.src) continue;
    if (!kinds.includes('mobile')) return pictureAddress(attrs.src, pageUrl);
    phone ??= attrs.src;
  }
  return pictureAddress(phone, pageUrl);
}

/** The picture a page names for sharing (og:image, or else twitter:image or itemprop image). */
export function sharePicture(html: string, pageUrl: string): string | undefined {
  const found: Record<string, string> = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attrsOf(tag);
    const key = (attrs.property || attrs.name || attrs.itemprop || '').toLowerCase();
    if (attrs.content?.trim() && !(key in found)) found[key] = attrs.content.trim();
  }
  return pictureAddress(found['og:image'] ?? found['og:image:secure_url'] ?? found['twitter:image'] ?? found.image, pageUrl);
}

/** Width and height from the first bytes of a JPEG, PNG, WebP, GIF or AVIF file. */
export function pictureSize(b: Uint8Array): { width: number; height: number } | undefined {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const word = (at: number, n = 4) => String.fromCharCode(...b.subarray(at, at + n));
  const ok = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : undefined);
  if (b.length >= 24 && v.getUint32(0) === 0x89504e47) return ok(v.getUint32(16), v.getUint32(20));
  if (b.length >= 10 && word(0, 3) === 'GIF') return ok(v.getUint16(6, true), v.getUint16(8, true));
  if (b.length >= 30 && word(0) === 'RIFF' && word(8) === 'WEBP') {
    const kind = word(12);
    if (kind === 'VP8X') return ok(1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16)));
    if (kind === 'VP8 ') return ok(v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff);
    if (kind === 'VP8L') {
      const n = v.getUint32(21, true);
      return ok((n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1);
    }
    return undefined;
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const mark = b[i + 1];
      if (mark === 0xff) {
        i++;
        continue;
      }
      // a "start of frame" block carries the size (all of C0 to CF except the three table blocks)
      if (mark >= 0xc0 && mark <= 0xcf && mark !== 0xc4 && mark !== 0xc8 && mark !== 0xcc) return ok(v.getUint16(i + 7), v.getUint16(i + 5));
      if (mark === 0xd8 || mark === 0x01 || (mark >= 0xd0 && mark <= 0xd7)) {
        i += 2;
        continue;
      }
      i += 2 + v.getUint16(i + 2);
    }
    return undefined;
  }
  // AVIF: the "ispe" box
  for (let i = 4; i + 16 <= b.length && i < 4096; i++) {
    if (b[i] === 0x69 && b[i + 1] === 0x73 && b[i + 2] === 0x70 && b[i + 3] === 0x65) return ok(v.getUint32(i + 8), v.getUint32(i + 12));
  }
  return undefined;
}

const edgeCache = () => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
// what a look at a shop's page gave, kept under a name of our own (never asked over the network)
const bannerKey = (shopUrl: string) => `https://cm-banner.invalid/?look=2&shop=${encodeURIComponent(shopUrl)}`;

/** What a shop's own page says: is the shop there, and which picture does it show. */
interface ShopLook {
  there: boolean;
  banner?: Banner;
  poster?: Banner;
}

/**
 * A look at a shop's public page, once per five minutes. CM.com sends a shop that does not exist
 * (or is not published) on to its "not found" page: that is the only thing read as "not there".
 * When the page cannot be read at all the answer is undefined: we cannot tell.
 * The shop's banner is fetched for its size (it shows on the invitation and on the Tickets page).
 */
async function lookAtShop(shopUrl: string): Promise<ShopLook | undefined> {
  if (!onCm(shopUrl)) return undefined;
  const edge = edgeCache();
  const key = bannerKey(shopUrl);
  const kept = edge ? await edge.match(new Request(key)).catch(() => undefined) : undefined;
  if (kept) return (await kept.json().catch(() => undefined)) as ShopLook | undefined;

  let look: ShopLook;
  try {
    const page = await fetchAs('cm')(shopUrl, { headers: { accept: 'text/html', 'accept-language': 'en-GB,en;q=0.8' }, signal: AbortSignal.timeout(3500) });
    if (!onCm(page.url)) {
      await page.body?.cancel().catch(() => {});
      return undefined;
    }
    if (/^\/not-found(\/|$)/.test(new URL(page.url).pathname)) {
      await page.body?.cancel().catch(() => {});
      look = { there: false };
    } else if (!page.ok) {
      await page.body?.cancel().catch(() => {});
      return undefined;
    } else {
      look = { there: true };
      // the main banner across the top of the shop; a shop without one: the picture it names for sharing
      const html = new TextDecoder().decode(await firstBytes(page, 300_000));
      // and apart from it the picture the shop names for sharing: the poster of the edition
      const sized = async (src: string | undefined): Promise<Banner | undefined> => {
        if (!src) return undefined;
        const head = await fetchAs('cm')(src, { headers: { accept: 'image/*', range: 'bytes=0-262143' }, signal: AbortSignal.timeout(3500) });
        if (head.ok && PICTURE.test(head.headers.get('content-type') ?? '')) return { src, ...pictureSize(await firstBytes(head, 262_144)) };
        await head.body?.cancel().catch(() => {});
        return undefined;
      };
      const share = sharePicture(html, page.url);
      const header = headerPicture(html, page.url);
      const [banner, poster] = await Promise.all([sized(header ?? share), header && share && share !== header ? sized(share) : Promise.resolve(undefined)]);
      look.banner = banner;
      look.poster = poster ?? (header ? undefined : banner);
    }
  } catch (err) {
    console.error('CM.com shop page', err);
    return undefined;
  }
  if (edge) {
    const answer = new Response(JSON.stringify(look), { headers: { 'content-type': 'application/json', 'cache-control': `public, s-maxage=${CACHE_SECONDS}` } });
    await edge.put(new Request(key), answer).catch(() => {});
    cachedUrls.add(key);
  }
  return look;
}

/**
 * Which shop does "Get tickets" open, and what is its banner?
 * An event can have several sales channels at CM.com, and not every one of them is a shop a visitor
 * can open. So the channels are tried in order (the ones that are online now first) and the first
 * whose page is really there wins. Only when CM.com says of every one that it is not there, the
 * event has no shop link. When we cannot tell, the first one stays, as before.
 */
async function pickShop(channels: CmChannel[], now: number): Promise<{ shopUrl?: string; banner?: Banner; poster?: Banner }> {
  const online = (c: CmChannel) => (!c.online_from || Date.parse(c.online_from) <= now) && (!c.online_till || Date.parse(c.online_till) >= now);
  const withUrl = channels.filter((c) => c.url);
  const urls = [...new Set([...withUrl.filter(online), ...withUrl].map((c) => c.url!))].slice(0, 3);
  if (urls.length === 0) return {};
  const looks = await Promise.all(urls.map((u) => lookAtShop(u)));
  const at = looks.findIndex((l) => l?.there);
  if (at >= 0) return { shopUrl: urls[at], banner: looks[at]?.banner, poster: looks[at]?.poster };
  if (looks.every((l) => l && !l.there)) return {};
  return { shopUrl: urls[0] };
}

/**
 * Where a page finds an event's banner: our own /api/cm-banner/, with a short mark of the picture's
 * address at CM.com, so a new banner gets a new address of its own.
 */
export function bannerUrl(event?: LiveEvent, which: 'banner' | 'poster' = 'banner'): string | undefined {
  const picture = event?.[which];
  if (!event || !picture) return undefined;
  let h = 5381;
  for (let i = 0; i < picture.src.length; i++) h = ((h << 5) + h + picture.src.charCodeAt(i)) >>> 0;
  return `/api/cm-banner/?e=${encodeURIComponent(event.id)}${which === 'poster' ? '&k=poster' : ''}&v=${h.toString(36)}`;
}

/** The banner itself, for /api/cm-banner/: fetched from CM.com, checked to be a picture, kept at the edge for an hour. */
export async function bannerPicture(banner: Banner): Promise<Response | undefined> {
  const edge = edgeCache();
  const key = new Request(banner.src);
  const kept = edge ? await edge.match(key).catch(() => undefined) : undefined;
  if (kept) return kept;
  try {
    const res = await fetch(banner.src, { headers: { accept: 'image/*' }, signal: AbortSignal.timeout(8000) });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !PICTURE.test(type) || Number(res.headers.get('content-length') ?? 0) > BANNER_MAX) {
      await res.body?.cancel().catch(() => {});
      return undefined;
    }
    const body = await res.arrayBuffer();
    if (body.byteLength === 0 || body.byteLength > BANNER_MAX) return undefined;
    const out = new Response(body, {
      headers: { 'content-type': type.split(';')[0].trim().toLowerCase(), 'cache-control': 'public, max-age=3600', 'x-content-type-options': 'nosniff' },
    });
    if (edge) await edge.put(key, out.clone()).catch(() => {});
    return out;
  } catch (err) {
    console.error('CM.com banner picture', err);
    return undefined;
  }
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
    onSale: true,
  };
  if (!withTickets) return out;

  const [channels, products] = await Promise.all([
    get<CmList<CmChannel>>(`/events/${encodeURIComponent(e.id)}/channels?sort=created_at&order=desc`).then(list).catch(() => []),
    get<CmList<CmProduct>>(`/events/${encodeURIComponent(e.id)}/products`).then(list).catch(() => []),
  ]);
  // the list gives names and prices; stock and sale dates come from each ticket's own record
  const [details, shop] = await Promise.all([
    Promise.all(
      products.slice(0, 8).map((p) =>
        get<CmProduct>(`/events/${encodeURIComponent(e.id)}/products/${encodeURIComponent(p.uuid)}`).catch(() => p),
      ),
    ),
    pickShop(channels, now),
  ]);
  out.shopUrl = shop.shopUrl;
  out.banner = shop.banner;
  out.poster = shop.poster;
  out.tickets = details
    .filter((p) => !offShop(p))
    .map((p) => ({
      id: p.uuid,
      name: text(p.name) || 'Ticket',
      note: text(p.subtitle) || undefined,
      price: euros(p.price),
      state: ticketState(p, now),
    }));
  out.soldOut = out.tickets.length > 0 && out.tickets.every((t) => t.state === 'sold-out' || t.state === 'closed');
  out.onSale = out.tickets.length === 0 || out.tickets.some((t) => buyable(t.state));
  return out;
}

/** Asks CM.com for the events that have not ended yet, with the tickets of the first Invite and the first Afterworkz. */
async function loadEvents(request?: Request): Promise<LiveEvent[]> {
  // the crew's choice for the prices decides how they are read
  await priceUnit(request);
  const now = Date.now();
  const events = list(await get<CmList<CmEvent>>('/events/?take=100'))
    .filter((e) => !e.end_at || Date.parse(e.end_at) > now)
    .sort((a, b) => Date.parse(a.start_at ?? '') - Date.parse(b.start_at ?? ''));
  const seen = new Set<Brand>();
  return Promise.all(
    events.slice(0, 12).map((e) => {
      const brand = brandOf(e.name);
      const first = !seen.has(brand);
      seen.add(brand);
      return loadEvent(e, first, now);
    }),
  );
}
const keptEvents = (request?: Request): Keeping<LiveEvent[]> => ({
  key: 'cm:events',
  freshFor: CACHE_SECONDS * 1000,
  goodFor: GOOD_HOURS * 3600_000,
  make: () => loadEvents(request),
});

/**
 * Events that have not ended yet, soonest first. The first Invite and the first Afterworkz event
 * come with their ticket types; the rest with name, date and place only.
 * A page does not wait for CM.com: it gets the kept copy (src/lib/kept.ts), which is renewed every
 * five minutes behind the scenes while people visit, and at once when CM.com reports an order.
 */
export async function upcomingEvents(request?: Request): Promise<LiveEvent[]> {
  if (!cmConfigured()) {
    return import.meta.env.DEV && getEnv('CM_MOCK') === '1' ? mockEvents() : [];
  }
  const events = (await kept(request, keptEvents(request))) ?? [];
  // a copy can be a few hours old: a night that has ended since is not coming any more
  const now = Date.now();
  return events.filter((e) => !e.endAt || Date.parse(e.endAt) > now);
}

/**
 * Reads the events from CM.com again, now, and keeps that as the new copy (after an order, after
 * the crew changed how prices are read, or with "Read again" in the admin). With the id of the
 * event an order was for, what Cloudflare's cache holds of that event is forgotten first.
 */
export async function renewEvents(request: Request, eventId?: string): Promise<void> {
  if (!cmConfigured()) return;
  await forgetCmCache(eventId);
  await renew(request, keptEvents(request)).catch(() => {});
}

export async function nextEvent(brand: Brand, request?: Request): Promise<LiveEvent | undefined> {
  return (await upcomingEvents(request)).find((e) => e.brand === brand);
}

/* ── For the admin (Tickets): what CM.com says, coming and past ────────────────────────────── */
export interface AdminEvent {
  id: string;
  brand: Brand;
  name: string;
  date?: string;
  time?: string;
  venue?: string;
  city?: string;
}
export interface AdminTicket {
  name: string;
  note?: string;
  /** The price as CM.com gives it, and in euros once the unit is known. */
  raw?: number;
  price?: number;
  state: Ticket['state'];
  left?: number;
  capacity?: number;
  unlimited: boolean;
}
export interface TicketsOverview {
  /** Is there a token at all, and does CM.com accept it? */
  configured: boolean;
  ok: boolean;
  problem?: string;
  unit: PriceUnit;
  /** Where the unit comes from: the admin, the Cloudflare variable, or nowhere yet. */
  unitFrom: 'admin' | 'variable' | 'none';
  coming: AdminEvent[];
  past: AdminEvent[];
  /** One price as CM.com gives it, to show what the unit does. */
  sample?: { name: string; raw: number };
}

const brief = (e: CmEvent): AdminEvent => {
  const start = e.start_at ? localParts(e.start_at, e.timezone?.name || 'Europe/Amsterdam') : undefined;
  return { id: e.id, brand: brandOf(e.name), name: e.name, date: start?.date, time: start?.time, venue: e.venue?.name || undefined, city: e.venue?.city || undefined };
};

export async function ticketsOverview(request: Request): Promise<TicketsOverview> {
  const unit = await priceUnit(request);
  const unitFrom = chosen?.unit ? 'admin' : unit ? 'variable' : 'none';
  const base = { unit, unitFrom, coming: [], past: [] } as Pick<TicketsOverview, 'unit' | 'unitFrom' | 'coming' | 'past'>;
  if (!cmConfigured()) return { ...base, configured: false, ok: false, problem: 'There is no CM.com key on the site yet (CM_PRODUCT_TOKEN in Cloudflare).' };
  try {
    const now = Date.now();
    const all = list(await get<CmList<CmEvent>>('/events/?take=100'));
    const ended = (e: CmEvent) => Boolean(e.end_at ? Date.parse(e.end_at) <= now : e.start_at && Date.parse(e.start_at) < now - 86400_000);
    const by = (dir: 1 | -1) => (a: CmEvent, b: CmEvent) => dir * (Date.parse(a.start_at ?? '') - Date.parse(b.start_at ?? ''));
    const coming = all.filter((e) => !ended(e)).sort(by(1));
    const past = all.filter(ended).sort(by(-1));
    // one price as an example, from the first coming event (or else the latest past one)
    let sample: TicketsOverview['sample'];
    const first = coming[0] ?? past[0];
    if (first) {
      const products = await get<CmList<CmProduct>>(`/events/${encodeURIComponent(first.id)}/products`).then(list).catch(() => []);
      const priced = products.find((p) => typeof p.price === 'number' && p.price > 0);
      if (priced) sample = { name: text(priced.name) || 'Ticket', raw: priced.price! };
    }
    return { ...base, configured: true, ok: true, coming: coming.slice(0, 30).map(brief), past: past.slice(0, 30).map(brief), sample };
  } catch (err) {
    const status = /CM\.com (\d{3})/.exec(String(err))?.[1];
    const problem = status === '401' || status === '403' ? `CM.com refuses the key (it answered ${status}). Check CM_PRODUCT_TOKEN in Cloudflare.` : status ? `CM.com answered ${status}.` : 'CM.com did not answer.';
    console.error('CM.com overview', err);
    return { ...base, configured: true, ok: false, problem };
  }
}

/** The ticket types of one event, with what is left of each. */
export async function eventTickets(request: Request, id: string): Promise<AdminTicket[]> {
  const unit = await priceUnit(request);
  const now = Date.now();
  const event = `/events/${encodeURIComponent(id)}`;
  const products = list(await get<CmList<CmProduct>>(`${event}/products`));
  const details = await Promise.all(products.slice(0, 12).map((p) => get<CmProduct>(`${event}/products/${encodeURIComponent(p.uuid)}`).catch(() => p)));
  return details.map((p) => ({
    name: text(p.name) || 'Ticket',
    note: text(p.subtitle) || undefined,
    raw: p.price,
    price: inEuros(p.price, unit),
    state: ticketState(p, now),
    left: typeof p.stock === 'number' ? p.stock : undefined,
    capacity: typeof p.capacity === 'number' ? p.capacity : undefined,
    unlimited: Boolean(p.has_unlimited_stock),
  }));
}

/**
 * Forgets what Cloudflare's own cache holds of CM.com's answers (it only works on a domain of our own,
 * not on the workers.dev address), so the next reading is CM.com's own. renewEvents() calls it.
 * With the id of the event the order was for, that event's tickets are forgotten too.
 */
export async function forgetCmCache(eventId?: string) {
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
      onSale: true,
    },
  ];
}
