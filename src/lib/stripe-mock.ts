// Stripe's stand-in for trying the site out on your own machine (STRIPE_MOCK=1, only on
// 127.0.0.1 or localhost). It keeps customers, a subscription per customer, invoices, a balance
// and payouts in memory, and answers the few requests this site makes in the shape Stripe uses.
// Its "payment page" is /api/pay/mock/, where you press Pay instead of typing a card.
import type { Obj } from './stripe';

const now = () => Math.floor(Date.now() / 1000);
let n = 0;
// the coupons the shop made for its discount codes
const coupons = new Map<string, Obj>();
export const mockCoupon = (couponId: string) => coupons.get(couponId);
const id = (prefix: string) => `${prefix}_mock${String(++n).padStart(4, '0')}`;

export const mock = {
  products: new Map<string, Obj>(),
  prices: [] as Obj[],
  customers: new Map<string, Obj>(),
  sessions: new Map<string, Obj>(),
  subscriptions: new Map<string, Obj>(),
  invoices: new Map<string, Obj>(),
  payouts: [] as Obj[],
  available: 0,
  pending: 0,
};

class Refused extends Error {
  status = 404;
}

const invoice = (customer: Obj, subscription: Obj, amount: number, reason: string, status = 'paid') => {
  const inv = {
    id: id('in'),
    object: 'invoice',
    status,
    amount_paid: status === 'paid' ? amount : 0,
    amount_due: amount,
    currency: 'eur',
    customer: customer.id,
    customer_email: customer.email,
    billing_reason: reason,
    created: now(),
    number: `MZ-${String(mock.invoices.size + 1).padStart(4, '0')}`,
    hosted_invoice_url: 'https://invoice.stripe.com/i/mock',
    invoice_pdf: 'https://pay.stripe.com/invoice/mock/pdf',
    status_transitions: { paid_at: status === 'paid' ? now() : null },
    parent: { type: 'subscription_details', subscription_details: { subscription: subscription.id } },
    livemode: false,
  };
  mock.invoices.set(inv.id, inv);
  if (status === 'paid') mock.available += amount;
  return inv;
};

/** Pressing "Pay" on the stand-in payment page. Returns the events Stripe would send. */
export function mockPay(sessionId: string) {
  const session = mock.sessions.get(sessionId);
  if (!session || session.status === 'complete') return [];
  if (session.metadata?.demo === '1') {
    // the demo's payment: no customer, no invoice, nothing to tell the site
    const sub = { id: id('sub'), object: 'subscription', status: 'trialing', metadata: { demo: '1' }, livemode: false };
    mock.subscriptions.set(sub.id, sub);
    Object.assign(session, { status: 'complete', payment_status: 'paid', subscription: sub.id });
    return [];
  }
  const customer = mock.customers.get(session.customer)!;
  const trialEnd = session.subscription_data?.trial_end ? Number(session.subscription_data.trial_end) : null;
  const periodEnd = trialEnd ?? now() + 30 * 86400;
  const sub = {
    id: id('sub'),
    object: 'subscription',
    customer: customer.id,
    status: trialEnd ? 'trialing' : 'active',
    cancel_at_period_end: false,
    cancel_at: null,
    default_payment_method: { id: 'pm_mock', object: 'payment_method', type: 'card', card: { brand: 'visa', last4: '4242', exp_month: 8, exp_year: 2028 } },
    trial_end: trialEnd,
    start_date: now(),
    created: now(),
    metadata: session.subscription_data?.metadata ?? {},
    items: { data: [{ current_period_end: periodEnd, price: { ...session.line_items.at(-1), unit_amount: mock.prices.find((p) => p.id === session.line_items.at(-1)?.price)?.unit_amount } }] },
    livemode: false,
  };
  mock.subscriptions.set(sub.id, sub);
  const amount = session.line_items
    .map((item: Obj) => mock.prices.find((p) => p.id === item.price))
    .filter((p: Obj | undefined) => p && !(p.recurring && trialEnd))
    .reduce((sum: number, p: Obj) => sum + p.unit_amount, 0);
  const inv = invoice(customer, sub, amount, 'subscription_create');
  Object.assign(session, { status: 'complete', payment_status: 'paid', subscription: sub.id });
  return [
    { type: 'checkout.session.completed', data: { object: session } },
    { type: 'invoice.paid', data: { object: inv } },
    { type: 'customer.subscription.created', data: { object: sub } },
  ];
}

/** What a member can do on the stand-in of Stripe's own page, or what time does to a subscription. */
export function mockMove(customerId: string, move: 'stop' | 'month' | 'fail' | 'end') {
  const sub = [...mock.subscriptions.values()].reverse().find((s) => s.customer === customerId);
  const customer = mock.customers.get(customerId);
  if (!sub || !customer) return [];
  const item = sub.items.data[0];
  if (move === 'stop') {
    Object.assign(sub, { cancel_at_period_end: true, cancel_at: item.current_period_end });
    return [{ type: 'customer.subscription.updated', data: { object: sub } }];
  }
  if (move === 'end') {
    Object.assign(sub, { status: 'canceled', canceled_at: now() });
    return [{ type: 'customer.subscription.deleted', data: { object: sub } }];
  }
  const monthly = mock.prices.find((p) => p.id === item.price?.price)?.unit_amount ?? 4500;
  if (move === 'fail') {
    sub.status = 'past_due';
    const inv = invoice(customer, sub, monthly, 'subscription_cycle', 'open');
    return [
      { type: 'invoice.payment_failed', data: { object: inv } },
      { type: 'customer.subscription.updated', data: { object: sub } },
    ];
  }
  Object.assign(sub, { status: 'active', trial_end: null });
  item.current_period_end += 30 * 86400;
  const inv = invoice(customer, sub, monthly, 'subscription_cycle');
  return [
    { type: 'invoice.paid', data: { object: inv } },
    { type: 'customer.subscription.updated', data: { object: sub } },
  ];
}

export function mockStripe(request: Request, method: string, path: string, params: Obj): Obj {
  const origin = new URL(request.url).origin;
  const parts = path.replace(/^\/v1\//, '').split('/');
  const two = parts[0] === 'checkout' || parts[0] === 'billing_portal';
  const resource = two ? `${parts[0]}/${parts[1]}` : parts[0];
  const rid = (two ? parts[2] : parts[1]) ?? '';
  const found = <T>(value: T | undefined) => {
    if (!value) throw new Refused(`No such ${resource}`);
    return value;
  };
  switch (`${method} ${resource}${rid ? '/:id' : ''}`) {
    case 'GET products/:id':
      return found(mock.products.get(rid));
    case 'POST products': {
      const product = { id: params.id ?? id('prod'), object: 'product', ...params };
      mock.products.set(product.id, product);
      return product;
    }
    case 'GET prices':
      return { object: 'list', data: mock.prices.filter((p) => (params.lookup_keys ?? []).includes(p.lookup_key)) };
    case 'POST prices': {
      const price = { id: id('price'), object: 'price', active: true, ...params };
      mock.prices.push(price);
      return price;
    }
    case 'POST customers': {
      const customer = { id: id('cus'), object: 'customer', ...params };
      mock.customers.set(customer.id, customer);
      return customer;
    }
    case 'POST coupons': {
      const coupon = { id: id('coupon'), object: 'coupon', valid: true, ...params };
      coupons.set(coupon.id, coupon);
      return coupon;
    }
    case 'POST checkout/sessions': {
      const session = { id: id('cs_test'), object: 'checkout.session', status: 'open', payment_status: 'unpaid', subscription: null, livemode: false, ...params, url: '' };
      session.url = `${origin}/api/pay/mock/?session=${session.id}`;
      mock.sessions.set(session.id, session);
      return session;
    }
    case 'GET checkout/sessions/:id':
      return found(mock.sessions.get(rid));
    case 'DELETE subscriptions/:id': {
      // the demo's test subscription, stopped again when the visitor comes back
      const sub = found(mock.subscriptions.get(rid));
      Object.assign(sub, { status: 'canceled', canceled_at: now() });
      return sub;
    }
    case 'GET subscriptions/:id':
      return found(mock.subscriptions.get(rid));
    case 'POST subscriptions/:id': {
      // stopping at the end of the paid month, or carrying on after all
      const sub = found(mock.subscriptions.get(rid));
      const stop = String(params.cancel_at_period_end) === 'true';
      Object.assign(sub, { cancel_at_period_end: stop, cancel_at: stop ? sub.items.data[0].current_period_end : null });
      return sub;
    }
    case 'GET customers/:id':
      return found(mock.customers.get(rid));
    case 'GET invoices/:id':
      return found(mock.invoices.get(rid));
    case 'GET invoices':
      return { object: 'list', data: [...mock.invoices.values()].filter((i) => i.status === 'paid').reverse() };
    case 'POST billing_portal/configurations':
      return { id: id('bpc'), object: 'billing_portal.configuration' };
    case 'POST billing_portal/sessions':
      return { id: id('bps'), url: `${origin}/api/pay/mock/?portal=${params.customer}` };
    case 'GET balance':
      return { object: 'balance', available: [{ amount: mock.available, currency: 'eur' }], pending: [{ amount: mock.pending, currency: 'eur' }], livemode: false };
    case 'GET balance_settings':
      return { object: 'balance_settings', payments: { payouts: { schedule: { interval: 'manual' } } } };
    case 'GET payouts':
      return { object: 'list', data: [...mock.payouts].reverse() };
    case 'POST payouts': {
      const amount = Number(params.amount);
      if (!(amount > 0) || amount > mock.available) throw new Refused('You have insufficient funds in your Stripe account for this transfer.');
      mock.available -= amount;
      const payout = { id: id('po'), object: 'payout', amount, currency: 'eur', status: 'in_transit', created: now(), arrival_date: now() + 2 * 86400, method: 'standard' };
      mock.payouts.push(payout);
      return payout;
    }
  }
  throw new Refused(`The stand-in for Stripe does not know ${method} ${path}`);
}
