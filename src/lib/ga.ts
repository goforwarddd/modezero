// What Google Analytics counted, for the Analytics tab in the admin.
//
// The site reads its own GA4 property through Google's Data API as a service account: a robot
// address that an owner of the property adds to it as a Viewer. Three settings in Cloudflare:
//
//   GA_MEASUREMENT_ID   G-…, a plain variable: puts the tag on the site (after a visitor's yes)
//   GA_PROPERTY_ID      the number of the property, a plain variable: which property to read
//   GA_SERVICE_ACCOUNT  a secret: the whole key file (JSON) of the service account
//
// How a read goes: a short note is signed with the key, Google swaps it for a pass that lasts an
// hour, and five small reports are asked for in one request. The answer is kept for ten minutes,
// because Google only allows so many questions a day and the numbers do not move faster than that.
import { getEnv } from './env';
import { gaId } from './analytics';
import { local } from './store';
import { addDays, today } from './time';

export interface AnalyticsTotals {
  visitors: number;
  visits: number;
  views: number;
  /** The share of visits that did more than open a page and leave, from 0 to 1. */
  engaged: number;
  /** The average length of a visit, in seconds. */
  seconds: number;
}
export interface AnalyticsOverview {
  /** A measurement ID is set: the site asks visitors and counts those who say yes. */
  tagged: boolean;
  /** Everything needed to read the numbers is there. */
  configured: boolean;
  /** The settings that are still missing, by name. */
  missing: string[];
  ok: boolean;
  /** What went wrong, in a sentence. */
  problem?: string;
  /** The address of the service account: the one to add to the property as a Viewer. */
  robot?: string;
  days: number;
  now: AnalyticsTotals;
  before: AnalyticsTotals;
  perDay: { date: string; visitors: number; views: number }[];
  pages: { path: string; views: number; visitors: number }[];
  sources: { name: string; visits: number }[];
  devices: { name: string; visitors: number }[];
  readAt?: string;
}
export const PERIODS = [7, 28, 90] as const;
export type Period = (typeof PERIODS)[number];
export const isPeriod = (v: unknown): v is Period => PERIODS.includes(v as Period);

const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const ZERO: AnalyticsTotals = { visitors: 0, visits: 0, views: 0, engaged: 0, seconds: 0 };
const nothing = (days: number): Omit<AnalyticsOverview, 'tagged' | 'configured' | 'missing' | 'ok'> => ({ days, now: ZERO, before: ZERO, perDay: [], pages: [], sources: [], devices: [] });

/** Where Google is. On your own machine GA_TEST_BASE can point at a stand-in (see the README). */
function places(request: Request) {
  const test = local(request) ? getEnv('GA_TEST_BASE') : undefined;
  return { token: test ? `${test}/token` : 'https://oauth2.googleapis.com/token', api: test ? `${test}/v1beta` : 'https://analyticsdata.googleapis.com/v1beta' };
}

/** The service account from the key file: its address and its private key. */
function account(): { email: string; key: string } | 'unreadable' | undefined {
  const raw = getEnv('GA_SERVICE_ACCOUNT');
  if (!raw) return undefined;
  try {
    const file = JSON.parse(raw) as { client_email?: unknown; private_key?: unknown };
    if (typeof file.client_email !== 'string' || typeof file.private_key !== 'string') return 'unreadable';
    return { email: file.client_email, key: file.private_key };
  } catch {
    return 'unreadable';
  }
}
function propertyId() {
  const id = getEnv('GA_PROPERTY_ID')?.replace(/^properties\//, '');
  return id && /^\d{4,14}$/.test(id) ? id : undefined;
}

/* ── The pass ─────────────────────────────────────────────────────────────── */
const b64url = (bytes: Uint8Array | string) => {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let text = '';
  for (const b of data) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** The note that asks Google for a pass: who is asking, for what, signed with the account's key. */
export async function signedNote(email: string, key: string, audience: string, at = Math.floor(Date.now() / 1000)) {
  // the key as it stands in the file, where line breaks may be written as \n
  const body = key
    .replace(/\\n/g, '\n')
    .replace(/-----[A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  const signer = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: email, scope: SCOPE, aud: audience, iat: at, exp: at + 3600 }));
  const mark = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, new TextEncoder().encode(`${head}.${claims}`));
  return `${head}.${claims}.${b64url(new Uint8Array(mark))}`;
}

class Refused extends Error {}
let pass: { for: string; value: string; until: number } | undefined;
async function passFor(request: Request, who: { email: string; key: string }) {
  if (pass && pass.for === who.email && pass.until > Date.now() + 60_000) return pass.value;
  let note: string;
  try {
    // the note names Google's own address as its reader, also when a stand-in answers
    note = await signedNote(who.email, who.key, 'https://oauth2.googleapis.com/token');
  } catch {
    throw new Refused('The key in GA_SERVICE_ACCOUNT cannot be read. Paste the whole key file there, as Google gave it.');
  }
  const res = await fetch(places(request).token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: note }),
  });
  const answer = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!res.ok || !answer.access_token) {
    const why = String(answer.error_description || answer.error || res.status).slice(0, 160);
    throw new Refused(`Google does not accept the key (${why}). Make a new key for the service account and put the whole file in GA_SERVICE_ACCOUNT.`);
  }
  pass = { for: who.email, value: answer.access_token, until: Date.now() + (answer.expires_in ?? 3600) * 1000 };
  return pass.value;
}

/* ── The reports ──────────────────────────────────────────────────────────── */
interface Report {
  rows?: { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[];
}
const num = (row: NonNullable<Report['rows']>[number], i: number) => Number(row.metricValues?.[i]?.value ?? 0) || 0;
const dim = (row: NonNullable<Report['rows']>[number], i = 0) => row.dimensionValues?.[i]?.value ?? '';

function ask(days: Period) {
  const now = { startDate: `${days - 1}daysAgo`, endDate: 'today', name: 'now' };
  const before = { startDate: `${2 * days - 1}daysAgo`, endDate: `${days}daysAgo`, name: 'before' };
  const m = (...names: string[]) => names.map((name) => ({ name }));
  const most = (metricName: string) => [{ metric: { metricName }, desc: true }];
  return {
    requests: [
      { dateRanges: [now, before], metrics: m('activeUsers', 'sessions', 'screenPageViews', 'engagementRate', 'averageSessionDuration') },
      { dateRanges: [now], dimensions: m('date'), metrics: m('activeUsers', 'screenPageViews'), orderBys: [{ dimension: { dimensionName: 'date' } }], limit: 120 },
      { dateRanges: [now], dimensions: m('pagePath'), metrics: m('screenPageViews', 'activeUsers'), orderBys: most('screenPageViews'), limit: 8 },
      { dateRanges: [now], dimensions: m('sessionDefaultChannelGroup'), metrics: m('sessions'), orderBys: most('sessions'), limit: 8 },
      { dateRanges: [now], dimensions: m('deviceCategory'), metrics: m('activeUsers'), orderBys: most('activeUsers'), limit: 6 },
    ],
  };
}

/** Google's five reports, turned into what the Analytics tab shows. */
export function readReports(reports: Report[], days: Period, todayIso = today().iso): Pick<AnalyticsOverview, 'now' | 'before' | 'perDay' | 'pages' | 'sources' | 'devices'> {
  const [totals, daily, pages, sources, devices] = reports;
  const totalsOf = (name: string, fallback: string): AnalyticsTotals => {
    // with two periods in one report, every row says which period it is about
    const row = totals?.rows?.find((r) => r.dimensionValues?.some((d) => d.value === name || d.value === fallback));
    return row ? { visitors: num(row, 0), visits: num(row, 1), views: num(row, 2), engaged: num(row, 3), seconds: num(row, 4) } : ZERO;
  };
  // Google leaves out the days nobody came: every day of the period gets a place
  const counted = new Map((daily?.rows ?? []).map((r) => [dim(r).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'), r]));
  const perDay = Array.from({ length: days }, (_, i) => {
    const date = addDays(todayIso, i - (days - 1));
    const row = counted.get(date);
    return { date, visitors: row ? num(row, 0) : 0, views: row ? num(row, 1) : 0 };
  });
  return {
    now: totalsOf('now', 'date_range_0'),
    before: totalsOf('before', 'date_range_1'),
    perDay,
    pages: (pages?.rows ?? []).map((r) => ({ path: dim(r).slice(0, 120) || '/', views: num(r, 0), visitors: num(r, 1) })),
    sources: (sources?.rows ?? []).map((r) => ({ name: dim(r).slice(0, 60) || 'Unknown', visits: num(r, 0) })),
    devices: (devices?.rows ?? []).map((r) => ({ name: dim(r).slice(0, 40) || 'Unknown', visitors: num(r, 0) })),
  };
}

const kept = new Map<string, { at: number; value: AnalyticsOverview }>();
const KEEP = 10 * 60_000;
/** Lets go of what was read, so the next look asks Google again. */
export const forgetAnalytics = () => kept.clear();

export async function analyticsOverview(request: Request, days: Period = 28): Promise<AnalyticsOverview> {
  const tagged = Boolean(gaId());
  const who = account();
  const property = propertyId();
  const missing = [!property && 'GA_PROPERTY_ID', !who && 'GA_SERVICE_ACCOUNT'].filter(Boolean) as string[];
  const base = { tagged, missing, robot: who && who !== 'unreadable' ? who.email : undefined, ...nothing(days) };
  if (missing.length || !who || !property) return { ...base, configured: false, ok: false };
  if (who === 'unreadable') return { ...base, configured: true, ok: false, problem: 'GA_SERVICE_ACCOUNT is not the key file. Paste the whole file there, as Google gave it (it starts with a curly bracket).' };

  const key = `${property}:${days}`;
  const had = kept.get(key);
  if (had && Date.now() - had.at < KEEP) return { ...had.value, tagged };

  const fail = (problem: string): AnalyticsOverview => ({ ...base, configured: true, ok: false, problem });
  try {
    const token = await passFor(request, who);
    const res = await fetch(`${places(request).api}/properties/${property}:batchRunReports`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(ask(days)),
    });
    const answer = (await res.json().catch(() => ({}))) as { reports?: Report[]; error?: { message?: string; status?: string } };
    if (!res.ok || !answer.reports) {
      const said = String(answer.error?.message ?? '');
      if (res.status === 401) {
        pass = undefined;
        return fail('Google no longer accepts the pass it gave. Press "Read again".');
      }
      if (res.status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(said + (answer.error?.status ?? '')))
        return fail('The key works, but the "Google Analytics Data API" is switched off in its Google Cloud project. Switch it on there and read again in a few minutes.');
      if (res.status === 403) return fail(`The key works, but it may not read this property. In Google Analytics, under Admin and then Property access management, add ${who.email} as a Viewer.`);
      if (res.status === 429) return fail('Google says: that is enough questions for now. Try again in an hour.');
      if (res.status === 400 || res.status === 404) return fail(`Google does not know property ${property}. Check the number in GA_PROPERTY_ID (in Google Analytics: Admin, Property details).`);
      return fail(`Google Analytics answered with an error (${res.status}).`);
    }
    const value: AnalyticsOverview = { ...base, configured: true, ok: true, ...readReports(answer.reports, days), readAt: new Date().toISOString() };
    kept.set(key, { at: Date.now(), value });
    return value;
  } catch (err) {
    if (err instanceof Refused) return fail(err.message);
    console.error('analytics', err);
    return fail('Google Analytics did not answer. Try again in a moment.');
  }
}

/* ── The demo ─────────────────────────────────────────────────────────────── */

/** Made-up numbers for the demo: a small site with a weekly beat, busiest around Tuesday's social. */
export function sampleAnalytics(days: Period, todayIso = today().iso): AnalyticsOverview {
  const beat = [26, 34, 61, 38, 33, 47, 41]; // Sunday to Saturday
  const day = (iso: string) => {
    const d = new Date(`${iso}T12:00:00Z`);
    const n = Math.floor(d.getTime() / 86400_000);
    // a number that looks like chance but is the same every time for the same day
    const wobble = ((n * 2654435761) % 1000) / 1000;
    const visitors = Math.round(beat[d.getUTCDay()] * (0.82 + wobble * 0.4));
    return { date: iso, visitors, views: Math.round(visitors * (2.1 + wobble * 0.7)) };
  };
  const span = (from: number) => Array.from({ length: days }, (_, i) => day(addDays(todayIso, i - from)));
  const perDay = span(days - 1);
  const earlier = span(2 * days - 1);
  const sum = (rows: typeof perDay): AnalyticsTotals => {
    const people = rows.reduce((n, r) => n + r.visitors, 0);
    // someone who comes on three days is one visitor: fewer visitors than the days add up to
    const visitors = Math.round(people * (days === 7 ? 0.86 : days === 28 ? 0.71 : 0.62));
    return { visitors, visits: Math.round(people * 1.08), views: rows.reduce((n, r) => n + r.views, 0), engaged: 0.64, seconds: 96 };
  };
  const now = sum(perDay);
  // the days before were a little quieter, so the comparison has something to say
  const was = sum(earlier);
  const before = { visitors: Math.round(was.visitors * 0.88), visits: Math.round(was.visits * 0.9), views: Math.round(was.views * 0.86), engaged: 0.61, seconds: 88 };
  const part = (total: number, shares: [string, number][]) => shares.map(([name, share]) => [name, Math.round(total * share)] as const);
  return {
    tagged: true,
    configured: true,
    missing: [],
    ok: true,
    days,
    now,
    before,
    perDay,
    pages: part(now.views, [
      ['/', 0.31],
      ['/afterworkz/', 0.22],
      ['/tickets/', 0.14],
      ['/invite/', 0.13],
      ['/teaching/', 0.11],
      ['/account/', 0.05],
      ['/login/', 0.03],
    ]).map(([path, views]) => ({ path, views, visitors: Math.round(views * 0.58) })),
    sources: part(now.visits, [
      ['Organic Social', 0.38],
      ['Direct', 0.27],
      ['Organic Search', 0.21],
      ['Referral', 0.09],
      ['Email', 0.05],
    ]).map(([name, visits]) => ({ name, visits })),
    devices: part(now.visitors, [
      ['mobile', 0.74],
      ['desktop', 0.22],
      ['tablet', 0.04],
    ]).map(([name, visitors]) => ({ name, visitors })),
    readAt: new Date().toISOString(),
  };
}
