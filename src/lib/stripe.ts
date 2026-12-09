// Talking to Stripe: plain requests to its API with the secret key (Cloudflare secret
// STRIPE_SECRET_KEY), and checking that a webhook really comes from Stripe (STRIPE_WEBHOOK_SECRET).
// No Stripe library is needed for that, and no card details ever pass through this site: people
// pay on Stripe's own page.
//
// For trying it out on your own machine: STRIPE_MOCK=1 answers in Stripe's place from memory
// (src/lib/stripe-mock.ts). It only ever works on 127.0.0.1 or localhost.
import { getEnv } from './env';
import { local } from './store';
import { mockStripe } from './stripe-mock';

const API = 'https://api.stripe.com';
// The shape of Stripe's answers is fixed to this version, whatever the account's own default is.
const VERSION = () => getEnv('STRIPE_API_VERSION') ?? '2026-09-30.endive';

export const stripeKey = () => getEnv('STRIPE_SECRET_KEY');
export const stripeMock = (request: Request) => getEnv('STRIPE_MOCK') === '1' && local(request);
/** Whether paying can work at all right now. */
export const stripeReady = (request: Request) => Boolean(stripeKey()) || stripeMock(request);
/** Real money (a live key), as opposed to Stripe's test mode. */
export const liveMode = (request: Request) => !stripeMock(request) && /^(sk|rk)_live_/.test(stripeKey() ?? '');

export class StripeError extends Error {
  constructor(
    message: string,
    public status = 500,
    public code?: string,
  ) {
    super(message);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Obj = Record<string, any>;

/** Stripe wants forms, with nesting written as a[b][0]=value. */
export function encode(params: Obj, into = new URLSearchParams(), prefix = ''): URLSearchParams {
  for (const [name, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const key = prefix ? `${prefix}[${name}]` : name;
    if (Array.isArray(value)) value.forEach((item, i) => (typeof item === 'object' ? encode(item, into, `${key}[${i}]`) : into.append(`${key}[${i}]`, String(item))));
    else if (typeof value === 'object') encode(value, into, key);
    else into.append(key, String(value));
  }
  return into;
}

/**
 * One request to Stripe. `once` makes a repeated request (a double click, a retry) count as one.
 * `as` is another key for this one request: the demo's payment page uses Stripe's test mode.
 */
export async function stripe<T = Obj>(request: Request, method: 'GET' | 'POST' | 'DELETE', path: string, params: Obj = {}, once?: string, as?: string): Promise<T> {
  if (stripeMock(request)) {
    try {
      return mockStripe(request, method, path, params) as T;
    } catch (err) {
      // the stand-in refuses the way Stripe does
      throw new StripeError(err instanceof Error ? err.message : 'Refused', (err as { status?: number }).status ?? 400);
    }
  }
  const key = as ?? stripeKey();
  if (!key) throw new StripeError('Stripe is not connected yet.', 503);
  const form = encode(params);
  const query = method !== 'POST' && form.toString() ? `?${form}` : '';
  const res = await fetch(`${API}${path}${query}`, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      'stripe-version': VERSION(),
      ...(method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
      ...(once ? { 'idempotency-key': once } : {}),
    },
    body: method === 'POST' ? form.toString() : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Obj;
  if (!res.ok) throw new StripeError(data?.error?.message ?? `Stripe answered ${res.status}.`, res.status, data?.error?.code);
  return data as T;
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const same = (a: string, b: string) => {
  // compares all of it, so the time it takes says nothing about where they differ
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

/**
 * Whether a webhook was really sent by Stripe: the Stripe-Signature header carries a time (t) and
 * one or more signatures (v1) of "<time>.<the body exactly as received>", made with the endpoint's
 * signing secret. Anything older than five minutes is refused, so a caught request cannot be replayed.
 */
export async function signedByStripe(raw: string, header: string | null, secret: string, tolerance = 300) {
  if (!header || !secret) return false;
  let time = '';
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    const name = part.slice(0, at).trim();
    if (name === 't') time = part.slice(at + 1).trim();
    else if (name === 'v1') signatures.push(part.slice(at + 1).trim());
  }
  if (!/^\d+$/.test(time) || !signatures.length) return false;
  const text = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', text.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, text.encode(`${time}.${raw}`))));
  return signatures.some((s) => same(s, expected)) && Math.abs(Date.now() / 1000 - Number(time)) <= tolerance;
}
