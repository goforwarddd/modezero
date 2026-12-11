// Paying for the course: one amount to start, then an amount every month (src/data/teaching.ts),
// through Stripe.
//
// How it goes:
//   1. A member presses "Get access". We make them a customer at Stripe, then a Checkout Session
//      (the start amount once, the monthly amount as a subscription) and send them to Stripe's page.
//   2. They pay there. Stripe sends them back, and tells this site what happened through the
//      webhook (/api/stripe-webhook/). Either of the two opens their access.
//   3. Every month Stripe collects the monthly amount by itself. If that fails or the member
//      stops, the webhook tells us and the access follows.
//   4. The dashboard has a billing part: how they pay, the next charge, their invoices as PDF,
//      and stopping (at the end of the paid month) or carrying on after all. Changing the card
//      itself happens on Stripe's own page for customers.
//
// What we keep: per member their Stripe customer, their subscription and its status
// (member_access), and one line per payment for the sales page (payments). Never card details.
// The products and prices at Stripe are made by this code from the amounts in the site.
import { orderPaid } from './shop';
import { site } from '~/data/site';
import { sendAuto } from './emails';
import { getEnv } from './env';
import { memberById, type Answer, type Member } from './members';
import { offerOf } from './offer';
import { stored, table } from './store';
import { liveMode, stripe, stripeReady, StripeError, type Obj } from './stripe';
import { shortDate } from './time';

export interface AccessRow extends Record<string, unknown> {
  member_id: string;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  status?: string | null;
  paid?: boolean;
  current_period_end?: string | null;
  cancel_at?: string | null;
  started_at?: string | null;
  failed_invoice?: string | null;
  livemode?: boolean;
  updated_at?: string;
}
export interface PaymentRow extends Record<string, unknown> {
  id: string;
  paid_at: string;
  member_id?: string | null;
  stripe_customer_id?: string | null;
  email?: string | null;
  kind: 'start' | 'monthly' | 'refund';
  amount: number;
  currency: string;
  number?: string | null;
  url?: string | null;
  livemode: boolean;
}

const byMember = (request: Request) => table<AccessRow>(request, 'member_access', 'member_id');
const byCustomer = (request: Request) => table<AccessRow>(request, 'member_access', 'stripe_customer_id');
const payments = (request: Request) => table<PaymentRow>(request, 'payments', 'id');

// Stripe's words for a subscription that still gives access: in its first month, running, or
// running with a payment that Stripe is still trying to collect.
const OPEN = ['trialing', 'active', 'past_due'];
const iso = (seconds?: number | null) => (seconds ? new Date(seconds * 1000).toISOString() : null);
const idOf = (v: unknown): string | undefined => (typeof v === 'string' ? v : v && typeof v === 'object' ? (v as Obj).id : undefined);
export const euros = (cents: number) => {
  const whole = Math.abs(cents) % 100 === 0;
  return `${cents < 0 ? '-' : ''}€${(Math.abs(cents) / 100).toLocaleString('en-GB', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
};

/* ── Does this member have access? ───────────────────────────────────────────────────────────── */
export interface Access {
  has: boolean;
  /** on: running. stopping: stopped, access until `until`. late: a payment failed, Stripe is retrying. waiting: the bank has not confirmed the first payment yet. */
  state: 'none' | 'on' | 'stopping' | 'late' | 'waiting';
  /** When the next monthly amount is collected. */
  next?: string | null;
  until?: string | null;
}

export async function accessOf(request: Request, member: Member): Promise<Access> {
  const none: Access = { has: false, state: 'none' };
  if (member.demo || !stored(request)) return none;
  let row: AccessRow | undefined;
  try {
    row = await byMember(request).one(member.id);
  } catch (err) {
    console.error('access', err);
    return none;
  }
  // a payment made with Stripe's test cards never opens the real course, and the other way round
  if (!row?.stripe_subscription_id || Boolean(row.livemode) !== liveMode(request) || !OPEN.includes(row.status ?? '')) return none;
  if (!row.paid) return { has: false, state: 'waiting' };
  return { has: true, state: row.status === 'past_due' ? 'late' : row.cancel_at ? 'stopping' : 'on', next: row.current_period_end, until: row.cancel_at };
}

/* ── What is for sale, as Stripe knows it ────────────────────────────────────────────────────── */
const PRODUCT = 'mz_douceur';
let catalog: { key: string; start: string; monthly: string } | undefined;

/** The two prices at Stripe, found by a key that carries the amount; made when they are not there yet. */
async function prices(request: Request) {
  // the amounts as the owner set them in the admin (Subscription); another amount is another price at Stripe
  const offer = await offerOf(request);
  const keys = { start: `mz_douceur_start_${offer.once * 100}`, monthly: `mz_douceur_monthly_${offer.monthly * 100}` };
  const cacheKey = `${liveMode(request)}:${keys.start}:${keys.monthly}`;
  if (catalog?.key === cacheKey) return catalog;
  const find = async () => {
    const list = await stripe(request, 'GET', '/v1/prices', { lookup_keys: [keys.start, keys.monthly], active: true, limit: 10 });
    const of = (key: string) => (list.data as Obj[]).find((p) => p.lookup_key === key)?.id as string | undefined;
    return { start: of(keys.start), monthly: of(keys.monthly) };
  };
  let found = await find();
  if (!found.start || !found.monthly) {
    try {
      await stripe(request, 'GET', `/v1/products/${PRODUCT}`);
    } catch (err) {
      if (!(err instanceof StripeError) || err.status !== 404) throw err;
      await stripe(request, 'POST', '/v1/products', { id: PRODUCT, name: 'Douceur by Avi', description: 'All lessons, every new lesson and the chat with Avi.' }, `mz-product-${PRODUCT}`);
    }
    const make = (key: string, amount: number, nickname: string, monthly: boolean) =>
      stripe(request, 'POST', '/v1/prices', { currency: 'eur', unit_amount: amount * 100, product: PRODUCT, lookup_key: key, nickname, tax_behavior: 'inclusive', ...(monthly ? { recurring: { interval: 'month' } } : {}) }, `mz-price-${key}`).catch(
        (err) => console.warn('stripe price', key, err instanceof Error ? err.message : err),
      );
    if (!found.start) await make(keys.start, offer.once, 'To start', false);
    if (!found.monthly) await make(keys.monthly, offer.monthly, 'Every month', true);
    found = await find();
  }
  if (!found.start || !found.monthly) throw new StripeError('The prices could not be set up at Stripe.');
  catalog = { key: cacheKey, start: found.start, monthly: found.monthly };
  return catalog;
}

/** The member as a customer at Stripe; made the first time they go to pay. */
async function customerFor(request: Request, member: Member) {
  const live = liveMode(request);
  const row = await byMember(request).one(member.id);
  if (row?.stripe_customer_id && Boolean(row.livemode) === live) return row.stripe_customer_id;
  const customer = await stripe(request, 'POST', '/v1/customers', { email: member.email, name: (member.name ?? '').trim() || undefined, metadata: { member_id: member.id } }, `mz-customer-${member.id}-${live ? 'live' : 'test'}`);
  // a customer from the other mode (test or live) is of no use here: start clean
  await byMember(request).put({ member_id: member.id, stripe_customer_id: customer.id, stripe_subscription_id: null, status: null, paid: false, current_period_end: null, cancel_at: null, livemode: live, updated_at: new Date().toISOString() });
  return customer.id as string;
}

const monthLater = (from = new Date()) => {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + 1);
  if (d.getUTCDate() !== day) d.setUTCDate(0); // 31 January goes to the last day of February
  return d;
};

/* ── Step 1: to Stripe's payment page ────────────────────────────────────────────────────────── */
export async function startCheckout(request: Request, member: Member): Promise<Answer & { url?: string }> {
  if (member.demo) return { ok: false, status: 400, message: 'This is the demo: paying is switched off here.' };
  if (!stripeReady(request) || !stored(request)) return { ok: false, status: 503, message: 'Paying opens soon. Nothing has been charged.' };
  if ((await accessOf(request, member)).state !== 'none') return { ok: false, status: 400, message: 'You already have access.' };
  const origin = new URL(request.url).origin;
  const [customer, price] = [await customerFor(request, member), await prices(request)];
  const offer = await offerOf(request);
  const later = offer.monthlyStarts === 'later';
  const first = monthLater();
  const session = await stripe(request, 'POST', '/v1/checkout/sessions', {
    mode: 'subscription',
    customer,
    client_reference_id: member.id,
    line_items: [
      { price: price.start, quantity: 1 },
      { price: price.monthly, quantity: 1 },
    ],
    subscription_data: {
      description: 'Douceur by Avi',
      metadata: { member_id: member.id },
      // the first month is covered by the start amount: the monthly amount starts a month later
      ...(later ? { trial_end: Math.floor(first.getTime() / 1000) } : {}),
    },
    custom_text: {
      submit: {
        message: later
          ? `You pay ${euros(offer.once * 100)} today. The first ${euros(offer.monthly * 100)} follows on ${shortDate(first.toISOString())} and then every month, until you stop.`
          : `You pay ${euros((offer.once + offer.monthly) * 100)} today and then ${euros(offer.monthly * 100)} every month, until you stop.`,
      },
    },
    metadata: { member_id: member.id },
    success_url: `${origin}/account/?paid={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/account/#subscription`,
  });
  return session.url ? { ok: true, message: 'On to the payment page.', url: session.url as string } : { ok: false, status: 502, message: 'The payment page could not be opened. Please try again.' };
}

/* ── Step 2: back from Stripe, and what the webhook tells us ─────────────────────────────────── */
/** Reads a subscription at Stripe and writes where it stands with the member. */
async function syncSubscription(request: Request, subscriptionId: string, hint: { memberId?: string | null; paid?: boolean } = {}) {
  const sub = await stripe(request, 'GET', `/v1/subscriptions/${subscriptionId}`);
  const customer = idOf(sub.customer);
  const row = hint.memberId ? await byMember(request).one(hint.memberId) : customer ? await byCustomer(request).one(customer) : undefined;
  const memberId = row?.member_id ?? hint.memberId ?? (sub.metadata?.member_id as string | undefined);
  if (!memberId) return console.warn('stripe: a subscription without a member', subscriptionId);
  // news about an older subscription that ended must not close a newer one that runs
  const other = row?.stripe_subscription_id && row.stripe_subscription_id !== sub.id;
  if (other && OPEN.includes(row?.status ?? '') && !OPEN.includes(sub.status)) return;
  // newer Stripe versions keep the period on the item, older ones on the subscription itself
  const periodEnd = sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end ?? sub.trial_end;
  const cancelAt = sub.cancel_at ?? (sub.cancel_at_period_end ? periodEnd : null);
  await byMember(request).put({
    member_id: memberId,
    stripe_customer_id: customer ?? row?.stripe_customer_id ?? null,
    stripe_subscription_id: sub.id,
    status: sub.status,
    current_period_end: iso(periodEnd),
    cancel_at: iso(cancelAt),
    started_at: iso(sub.start_date ?? sub.created),
    livemode: Boolean(sub.livemode),
    updated_at: new Date().toISOString(),
    ...(hint.paid ? { paid: true } : !row || other ? { paid: false } : {}),
  });
}

/** A member comes back from Stripe's page: look at their session there, so they do not have to wait for the webhook. */
export async function confirmCheckout(request: Request, member: Member, sessionId: string): Promise<Access> {
  try {
    if (!member.demo && stripeReady(request) && /^cs_[A-Za-z0-9_]{6,200}$/.test(sessionId)) {
      const session = await stripe(request, 'GET', `/v1/checkout/sessions/${sessionId}`);
      const subscription = idOf(session.subscription);
      if (session.client_reference_id === member.id && session.status === 'complete' && subscription) {
        await syncSubscription(request, subscription, { memberId: member.id, paid: session.payment_status === 'paid' });
      }
    }
  } catch (err) {
    console.error('confirm checkout', err);
  }
  return accessOf(request, member);
}

/** A paid invoice: one line for the sales page, the access opened, and the first time an email to the member and a note to the crew. */
async function recordInvoice(request: Request, invoiceId: string, tell = true) {
  const inv = await stripe(request, 'GET', `/v1/invoices/${invoiceId}`);
  const amount = Number(inv.amount_paid ?? 0);
  if (inv.status !== 'paid' || amount <= 0) return;
  const customer = idOf(inv.customer);
  const before = customer ? await byCustomer(request).one(customer) : undefined;
  const subscription = idOf(inv.parent?.subscription_details?.subscription ?? inv.subscription);
  const first = inv.billing_reason === 'subscription_create';
  // Stripe may tell us about the same invoice more than once: the emails only go out the first time
  const seen = await payments(request).one(inv.id);
  await payments(request).put({
    id: inv.id,
    paid_at: iso(inv.status_transitions?.paid_at ?? inv.created) ?? new Date().toISOString(),
    member_id: before?.member_id ?? null,
    stripe_customer_id: customer ?? null,
    email: inv.customer_email ?? null,
    kind: first ? 'start' : 'monthly',
    amount,
    currency: inv.currency ?? 'eur',
    number: inv.number ?? null,
    url: inv.hosted_invoice_url ?? null,
    livemode: Boolean(inv.livemode),
  });
  if (subscription) await syncSubscription(request, subscription, { memberId: before?.member_id, paid: true });
  if (tell && first && before?.member_id && !seen) {
    const member = await memberById(request, before.member_id);
    if (member) {
      const vars = { name: (member.name ?? '').trim().split(/\s+/)[0] || 'there', email: member.email, amount: euros(amount) };
      await sendAuto(request, 'paid', member.email, vars).catch((err) => console.error('paid email', err));
      await sendAuto(request, 'sale', getEnv('CONTACT_TO') ?? site.email, vars).catch((err) => console.error('sale email', err));
    }
  }
}

/** A monthly payment that did not go through: tell the member once per invoice. Stripe keeps trying by itself. */
async function failedInvoice(request: Request, invoiceId: string) {
  const inv = await stripe(request, 'GET', `/v1/invoices/${invoiceId}`);
  const customer = idOf(inv.customer);
  const row = customer ? await byCustomer(request).one(customer) : undefined;
  const subscription = idOf(inv.parent?.subscription_details?.subscription ?? inv.subscription);
  if (subscription) await syncSubscription(request, subscription, { memberId: row?.member_id });
  if (!row || row.failed_invoice === inv.id || inv.billing_reason === 'subscription_create') return;
  await byMember(request).put({ member_id: row.member_id, failed_invoice: inv.id });
  const member = await memberById(request, row.member_id);
  if (member) await sendAuto(request, 'failed', member.email, { name: (member.name ?? '').trim().split(/\s+/)[0] || 'there', amount: euros(Number(inv.amount_due ?? (await offerOf(request)).monthly * 100)) }).catch((err) => console.error('failed email', err));
}

/**
 * One event from Stripe. Events can come twice and out of order, so each one only says what to
 * look at: the facts are then read from Stripe itself, and writing them twice changes nothing.
 */
export async function handleStripeEvent(request: Request, event: Obj) {
  const object = (event?.data?.object ?? {}) as Obj;
  switch (event?.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      // a bag from the shop, not the course
      if (object.metadata?.shop === '1') {
        await orderPaid(request, event.type === 'checkout.session.async_payment_succeeded' ? { ...object, payment_status: 'paid' } : object);
        break;
      }
      const subscription = idOf(object.subscription);
      const paid = object.payment_status === 'paid' || event.type === 'checkout.session.async_payment_succeeded';
      if (subscription) await syncSubscription(request, subscription, { memberId: object.client_reference_id, paid });
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      if (object.id) await syncSubscription(request, object.id);
      break;
    case 'invoice.paid':
      if (object.id) await recordInvoice(request, object.id);
      break;
    case 'invoice.payment_failed':
      if (object.id) await failedInvoice(request, object.id);
      break;
    case 'charge.refunded': {
      // the amount on the charge is everything given back so far, so a second refund updates the same line
      const customer = idOf(object.customer);
      const row = customer ? await byCustomer(request).one(customer) : undefined;
      if (object.id && Number(object.amount_refunded) > 0) {
        await payments(request).put({
          id: `refund:${object.id}`,
          paid_at: new Date().toISOString(),
          member_id: row?.member_id ?? null,
          stripe_customer_id: customer ?? null,
          email: object.billing_details?.email ?? object.receipt_email ?? null,
          kind: 'refund',
          amount: -Number(object.amount_refunded),
          currency: object.currency ?? 'eur',
          number: null,
          url: object.receipt_url ?? null,
          livemode: Boolean(object.livemode),
        });
      }
      break;
    }
  }
}

/* ── Stripe's own page for customers: card, invoices, stopping ───────────────────────────────── */
interface Kept extends Record<string, unknown> {
  key: string;
  value: { id: string; origin: string };
  updated_at?: string;
}

export async function portalUrl(request: Request, member: Member): Promise<Answer & { url?: string }> {
  if (member.demo) return { ok: false, status: 400, message: 'This is the demo: there is nothing to manage here.' };
  if (!stripeReady(request) || !stored(request)) return { ok: false, status: 503, message: 'Paying is not open yet.' };
  const row = await byMember(request).one(member.id);
  const live = liveMode(request);
  if (!row?.stripe_customer_id || Boolean(row.livemode) !== live) return { ok: false, status: 400, message: 'There is no payment on this account yet.' };
  const origin = new URL(request.url).origin;
  // how that page is set up (what a member may do there) is made once and remembered
  const settings = table<Kept>(request, 'settings', 'key');
  const key = `stripe:portal:${live ? 'live' : 'test'}`;
  let configuration: string | undefined;
  try {
    const kept = await settings.one(key);
    if (kept?.value?.origin === origin) configuration = kept.value.id;
    else {
      const made = await stripe(request, 'POST', '/v1/billing_portal/configurations', {
        business_profile: { headline: 'Mode Zero: your access to Douceur by Avi', privacy_policy_url: `${origin}/privacy/`, terms_of_service_url: `${origin}/terms/` },
        default_return_url: `${origin}/account/`,
        features: {
          payment_method_update: { enabled: true },
          invoice_history: { enabled: true },
          subscription_cancel: { enabled: true, mode: 'at_period_end' },
        },
      });
      configuration = made.id;
      await settings.put({ key, value: { id: made.id, origin }, updated_at: new Date().toISOString() });
    }
  } catch (err) {
    // without it Stripe uses the setup from its own dashboard
    console.warn('stripe portal setup', err instanceof Error ? err.message : err);
  }
  const session = await stripe(request, 'POST', '/v1/billing_portal/sessions', { customer: row.stripe_customer_id, return_url: `${origin}/account/#subscription`, ...(configuration ? { configuration } : {}) });
  return session.url ? { ok: true, message: 'On to your payment page.', url: session.url as string } : { ok: false, status: 502, message: 'That page could not be opened. Please try again.' };
}

/* ── A member's own billing ──────────────────────────────────────────────────────────────────── */
/** The member's own row, when it has a subscription in the mode (test or live) the site runs in. */
async function ownRow(request: Request, member: Member) {
  if (member.demo || !stripeReady(request) || !stored(request)) return undefined;
  const row = await byMember(request).one(member.id);
  return row?.stripe_customer_id && Boolean(row.livemode) === liveMode(request) ? row : undefined;
}

/** A member's own payments, the newest first. */
export async function invoicesOf(request: Request, member: Member): Promise<PaymentRow[]> {
  if (member.demo || !stored(request)) return [];
  const live = liveMode(request);
  return (await payments(request).all({ where: ['member_id', member.id], order: 'paid_at', newestFirst: true, limit: 60 })).filter((p) => Boolean(p.livemode) === live);
}

/** Where one of the member's own invoices can be downloaded as a PDF. Never someone else's. */
export async function invoicePdf(request: Request, member: Member, id: string): Promise<string | undefined> {
  if (member.demo || !stored(request) || !/^in_[A-Za-z0-9_]+$/.test(id)) return undefined;
  const row = await payments(request).one(id);
  if (!row || row.member_id !== member.id) return undefined;
  const inv = await stripe(request, 'GET', `/v1/invoices/${id}`);
  return (inv.invoice_pdf as string | undefined) || (inv.hosted_invoice_url as string | undefined) || row.url || undefined;
}

const BRANDS: Record<string, string> = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', maestro: 'Maestro', discover: 'Discover', diners: 'Diners Club', jcb: 'JCB', unionpay: 'UnionPay', cartes_bancaires: 'Cartes Bancaires' };
const KINDS: Record<string, string> = { ideal: 'iDEAL', bancontact: 'Bancontact', paypal: 'PayPal', link: 'Link', sofort: 'Sofort', klarna: 'Klarna', revolut_pay: 'Revolut Pay' };

/** How the member pays, in words: "Visa ending in 4242" and "Expires 08/28". Read from Stripe; we keep no card details. */
export async function paymentMethodOf(request: Request, member: Member): Promise<{ label: string; detail?: string; monthly?: number } | undefined> {
  const row = await ownRow(request, member);
  if (!row) return undefined;
  let pm: Obj | undefined;
  // what this member pays every month, in cents: their own subscription knows, also after the price for new members changed
  let monthly: number | undefined;
  if (row.stripe_subscription_id) {
    const sub = await stripe(request, 'GET', `/v1/subscriptions/${row.stripe_subscription_id}`, { expand: ['default_payment_method'] });
    if (sub.default_payment_method && typeof sub.default_payment_method === 'object') pm = sub.default_payment_method;
    const amount = sub.items?.data?.[0]?.price?.unit_amount;
    if (typeof amount === 'number' && amount > 0) monthly = amount;
  }
  if (!pm) {
    const customer = await stripe(request, 'GET', `/v1/customers/${row.stripe_customer_id}`, { expand: ['invoice_settings.default_payment_method'] });
    const kept = customer.invoice_settings?.default_payment_method;
    if (kept && typeof kept === 'object') pm = kept;
  }
  if (!pm) return monthly ? { label: 'On file at Stripe', monthly } : undefined;
  if (pm.type === 'card' && pm.card) {
    const brand = BRANDS[pm.card.brand] ?? 'Card';
    const expires = pm.card.exp_month && pm.card.exp_year ? `Expires ${String(pm.card.exp_month).padStart(2, '0')}/${String(pm.card.exp_year).slice(-2)}` : undefined;
    return { label: `${brand} ending in ${pm.card.last4}`, detail: expires, monthly };
  }
  if (pm.type === 'sepa_debit' && pm.sepa_debit) return { label: `Bank account ending in ${pm.sepa_debit.last4}`, detail: 'Collected by direct debit', monthly };
  const kind = String(pm.type ?? '');
  return { label: KINDS[kind] ?? (kind ? kind.charAt(0).toUpperCase() + kind.slice(1).replace(/_/g, ' ') : 'On file at Stripe'), monthly };
}

/**
 * Stop, or carry on after all. Stopping never cuts anything off: the access runs until the end of
 * the month that is paid for, and nothing more is collected. Until that day it can be undone.
 */
export async function setStopping(request: Request, member: Member, stop: boolean): Promise<Answer> {
  if (member.demo) return { ok: false, status: 400, message: 'This is the demo, so nothing changes.' };
  const row = await ownRow(request, member);
  if (!row?.stripe_subscription_id || !OPEN.includes(row.status ?? '')) return { ok: false, status: 400, message: 'There is no running membership on this account.' };
  await stripe(request, 'POST', `/v1/subscriptions/${row.stripe_subscription_id}`, { cancel_at_period_end: stop });
  await syncSubscription(request, row.stripe_subscription_id, { memberId: member.id });
  return { ok: true, message: stop ? 'Your membership stops at the end of the month you paid for.' : 'Your membership carries on.' };
}

/* ── The sales page in the admin ─────────────────────────────────────────────────────────────── */
const soft = async <T>(what: string, get: () => Promise<T>): Promise<T | undefined> => {
  try {
    return await get();
  } catch (err) {
    console.warn('stripe', what, err instanceof Error ? err.message : err);
    return undefined;
  }
};
const eur = (list?: Obj[]) => (list ?? []).filter((b) => b.currency === 'eur').reduce((sum, b) => sum + Number(b.amount ?? 0), 0);

/** Everything the Sales tab shows: what came in (from our own lines), and what is at Stripe right now (asked there). */
export async function salesOverview(request: Request) {
  // what is expected is counted at the monthly amount of today; a member on an older amount is off by the difference
  const offer = await offerOf(request);
  const live = liveMode(request);
  const connected = stripeReady(request);
  const rows = stored(request) ? (await payments(request).all({ order: 'paid_at', newestFirst: true, limit: 1000 })).filter((r) => Boolean(r.livemode) === live) : [];
  const members = stored(request) ? (await byMember(request).all({ limit: 2000 })).filter((r) => r.paid && r.stripe_subscription_id && OPEN.includes(r.status ?? '') && Boolean(r.livemode) === live) : [];
  const since = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();
  const sum = (list: PaymentRow[]) => list.reduce((total, r) => total + r.amount, 0);
  // Per month, the newest first: what came in, split into the start amounts, the monthly amounts
  // and what was given back, how many members paid, and how many of them were new.
  const months: { month: string; amount: number; count: number; start: number; monthly: number; refund: number; members: number; fresh: number }[] = [];
  const today = new Date();
  for (let i = 0; i < 12; i++) {
    const month = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1)).toISOString().slice(0, 7);
    const of = rows.filter((r) => r.paid_at.slice(0, 7) === month);
    const kind = (k: PaymentRow['kind']) => of.filter((r) => r.kind === k);
    months.push({
      month,
      amount: sum(of),
      count: of.filter((r) => r.kind !== 'refund').length,
      start: sum(kind('start')),
      monthly: sum(kind('monthly')),
      refund: sum(kind('refund')),
      members: new Set(of.filter((r) => r.kind !== 'refund').map((r) => r.member_id ?? r.email ?? r.id)).size,
      fresh: kind('start').length,
    });
  }
  // What Stripe collects by itself next: every member who has not stopped pays the monthly amount
  // on the day their month is up. A payment that failed is being tried again and has no date.
  const emailOf = (id: string) => rows.find((r) => r.member_id === id)?.email ?? '';
  const due = members.filter((r) => !r.cancel_at);
  const coming = due
    .filter((r) => r.status !== 'past_due' && r.current_period_end && r.current_period_end >= since(1))
    .map((r) => ({ at: r.current_period_end as string, email: emailOf(r.member_id), amount: offer.monthly * 100 }))
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  const retrying = due.filter((r) => r.status === 'past_due').map((r) => ({ email: emailOf(r.member_id), amount: offer.monthly * 100 }));
  const [balance, payouts, settings] = connected
    ? await Promise.all([
        soft('balance', () => stripe(request, 'GET', '/v1/balance')),
        soft('payouts', () => stripe(request, 'GET', '/v1/payouts', { limit: 8 })),
        soft('payout schedule', () => stripe(request, 'GET', '/v1/balance_settings')),
      ])
    : [];
  // older accounts answer the schedule on the account itself
  const schedule = (settings?.payments?.payouts?.schedule?.interval as string | undefined) ?? (connected && !settings ? ((await soft('account', () => stripe(request, 'GET', '/v1/account')))?.settings?.payouts?.schedule?.interval as string | undefined) : undefined);
  return {
    connected,
    hook: Boolean(getEnv('STRIPE_WEBHOOK_SECRET')),
    live,
    last30: sum(rows.filter((r) => r.paid_at >= since(30))),
    allTime: sum(rows),
    subscribers: members.length,
    stopping: members.filter((r) => r.cancel_at).length,
    monthly: members.filter((r) => !r.cancel_at).length * offer.monthly * 100,
    months,
    coming,
    retrying,
    payments: rows.slice(0, 60).map(({ id, paid_at, email, kind, amount, number, url }) => ({ id, paid_at, email: email ?? '', kind, amount, number: number ?? '', url: url ?? '' })),
    available: balance ? eur(balance.available) : null,
    pending: balance ? eur(balance.pending) : null,
    schedule: schedule ?? null,
    payouts: ((payouts?.data ?? []) as Obj[]).map((p) => ({ id: p.id as string, amount: Number(p.amount), status: String(p.status), created: iso(p.created), arrives: iso(p.arrival_date) })),
  };
}
export type Sales = Awaited<ReturnType<typeof salesOverview>>;

/** Reads the latest paid invoices from Stripe again, for when a webhook was missed. Sends no emails. */
export async function syncSales(request: Request): Promise<Answer> {
  if (!stripeReady(request)) return { ok: false, message: 'Stripe is not connected yet.' };
  const list = await stripe(request, 'GET', '/v1/invoices', { status: 'paid', limit: 100 });
  let count = 0;
  for (const inv of (list.data ?? []) as Obj[]) {
    if (Number(inv.amount_paid) > 0) {
      await recordInvoice(request, inv.id, false);
      count++;
    }
  }
  return { ok: true, message: count === 1 ? 'One payment read from Stripe.' : `${count} payments read from Stripe.` };
}

/** The button "Transfer to bank": sends what is ready at Stripe (or part of it) to the bank account. */
export async function payOut(request: Request, cents: unknown, once: string): Promise<Answer> {
  if (!stripeReady(request)) return { ok: false, message: 'Stripe is not connected yet.' };
  try {
    const balance = await stripe(request, 'GET', '/v1/balance');
    const available = eur(balance.available);
    const amount = cents === undefined || cents === null || cents === '' ? available : Number(cents);
    if (!Number.isInteger(amount) || amount <= 0) return { ok: false, message: available > 0 ? 'Fill in an amount.' : 'There is nothing ready for the bank yet.' };
    if (amount > available) return { ok: false, message: `Only ${euros(available)} is ready for the bank right now.` };
    const payout = await stripe(request, 'POST', '/v1/payouts', { amount, currency: 'eur', description: 'From the Mode Zero admin' }, `mz-payout-${once}`);
    const arrives = payout.arrival_date ? ` It should arrive around ${shortDate(iso(payout.arrival_date)!)}.` : '';
    return { ok: true, message: `${euros(amount)} is on its way to the bank.${arrives}` };
  } catch (err) {
    if (err instanceof StripeError) return { ok: false, message: `Stripe says: ${err.message}` };
    throw err;
  }
}

/* ── The demo: Stripe's own payment page, in Stripe's test mode ──────────────────────────────
   The "Go in" demo has no member and must never take money. So its "Get access" opens the real
   payment page of Stripe with a TEST key (Cloudflare secret STRIPE_TEST_KEY, starts with sk_test_):
   the same page a member gets, the same amounts and words, but only Stripe's test cards work there
   and nothing is ever charged. Nothing is written in our own tables, no customer is made, and the
   test subscription is stopped again as soon as the visitor comes back.
   Without that key the dashboard shows its own short stand-in instead (src/pages/account). */
export const demoPayKey = () => {
  const key = getEnv('STRIPE_TEST_KEY') ?? '';
  // never a live key here: this door is open to anyone
  return /^(sk|rk)_test_/.test(key) ? key : undefined;
};

// the button is open to anyone: no more than twenty payment pages per ten minutes (per running copy of the site)
let demoStarts: number[] = [];

export async function startDemoCheckout(request: Request): Promise<Answer & { url?: string }> {
  const key = demoPayKey();
  if (!key) return { ok: false, status: 503, message: 'The payment page is not connected for the demo.' };
  const now = Date.now();
  demoStarts = demoStarts.filter((t) => now - t < 10 * 60_000);
  if (demoStarts.length >= 20) return { ok: false, status: 429, message: 'The demo opened the payment page many times just now. Try again in a few minutes.' };
  demoStarts.push(now);

  const origin = new URL(request.url).origin;
  const offer = await offerOf(request);
  const later = offer.monthlyStarts === 'later';
  const first = monthLater();
  // what is sold, written out in the request itself: the test account needs no products of its own
  const what = { name: 'Douceur by Avi', description: 'All lessons, every new lesson and the chat with Avi.' };
  const session = await stripe(
    request,
    'POST',
    '/v1/checkout/sessions',
    {
      mode: 'subscription',
      line_items: [
        { price_data: { currency: 'eur', unit_amount: offer.once * 100, tax_behavior: 'inclusive', product_data: what }, quantity: 1 },
        { price_data: { currency: 'eur', unit_amount: offer.monthly * 100, tax_behavior: 'inclusive', recurring: { interval: 'month' }, product_data: what }, quantity: 1 },
      ],
      subscription_data: {
        description: 'Douceur by Avi',
        metadata: { demo: '1' },
        ...(later ? { trial_end: Math.floor(first.getTime() / 1000) } : {}),
      },
      custom_text: {
        submit: {
          message: later
            ? `You pay ${euros(offer.once * 100)} today. The first ${euros(offer.monthly * 100)} follows on ${shortDate(first.toISOString())} and then every month, until you stop.`
            : `You pay ${euros((offer.once + offer.monthly) * 100)} today and then ${euros(offer.monthly * 100)} every month, until you stop.`,
        },
      },
      metadata: { demo: '1' },
      success_url: `${origin}/api/pay/demo/?done={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/account/?view=new&pay=back#subscription`,
    },
    undefined,
    key,
  );
  return session.url ? { ok: true, message: 'On to the payment page.', url: session.url as string } : { ok: false, status: 502, message: 'The payment page could not be opened. Please try again.' };
}

/** Back from the demo's payment page: the test subscription it made is stopped again. Says whether it was paid. */
export async function endDemoCheckout(request: Request, sessionId: string): Promise<boolean> {
  const key = demoPayKey();
  if (!key || !/^cs_test_[A-Za-z0-9]+$/.test(sessionId)) return false;
  const session = await stripe(request, 'GET', `/v1/checkout/sessions/${sessionId}`, {}, undefined, key);
  if (session?.metadata?.demo !== '1') return false;
  const subscription = idOf(session.subscription);
  if (subscription) await stripe(request, 'DELETE', `/v1/subscriptions/${subscription}`, {}, undefined, key).catch((err) => console.warn('demo subscription', err instanceof Error ? err.message : err));
  return session.status === 'complete';
}
