import type { APIRoute } from 'astro';
import { handleStripeEvent } from '~/lib/pay';
import { stripeMock } from '~/lib/stripe';
import { mock, mockMove, mockPay, mockCoupon } from '~/lib/stripe-mock';

export const prerender = false;

// The stand-in for Stripe's pages when trying the site out on your own machine (STRIPE_MOCK=1).
// It does not exist anywhere else.
export const GET: APIRoute = async ({ request }) => {
  if (!stripeMock(request)) return new Response('Not found', { status: 404 });
  const url = new URL(request.url);
  const q = url.searchParams;
  const page = (title: string, links: [string, string][]) =>
    new Response(`<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:18px/1.5 system-ui;background:#000;color:#f2eee6;padding:40px"><h1 style="font-weight:300">${title}</h1><p>The stand-in for Stripe, on your own machine.</p>${links.map(([label, href]) => `<p><a style="color:#f2eee6" data-do href="${href}">${label}</a></p>`).join('')}</body>`, {
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  const tell = async (events: Record<string, unknown>[]) => {
    for (const event of events) await handleStripeEvent(request, event);
  };

  const session = q.get('session');
  if (session) {
    const found = mock.sessions.get(session);
    if (!found) return new Response('No such session', { status: 404 });
    if (q.get('do') === 'pay' && found.metadata?.shop === '1') {
      // a bag from the shop: paid, with an address as Stripe would have asked for it
      const lines = Object.values((found.line_items ?? {}) as Record<string, any>);
      const sum = lines.reduce((total: number, l: any) => total + Number(l.quantity) * Number(l.price_data?.unit_amount ?? 0), 0);
      // a discount code: the coupon the shop made for it, taken off as Stripe would
      const coupon = mockCoupon(String((Object.values((found.discounts ?? {}) as Record<string, any>)[0] as any)?.coupon ?? ''));
      const off = coupon ? (coupon.percent_off ? Math.round((sum * Number(coupon.percent_off)) / 100) : Math.min(sum, Number(coupon.amount_off ?? 0))) : 0;
      Object.assign(found, {
        status: 'complete',
        payment_status: 'paid',
        amount_total: sum - off,
        total_details: { amount_discount: off },
        customer_details: { email: 'buyer@example.com', name: 'Sam Example', address: { line1: 'Voorbeeldstraat 1', postal_code: '3011 AA', city: 'Rotterdam', country: 'NL' } },
      });
      return Response.redirect(String(found.success_url).replace('{CHECKOUT_SESSION_ID}', session), 303);
    }
    if (q.get('do') === 'pay') {
      await tell(mockPay(session));
      return Response.redirect(String(found.success_url).replace('{CHECKOUT_SESSION_ID}', session), 303);
    }
    return page('Pay', [
      ['Pay', `?session=${session}&do=pay`],
      ['Go back without paying', String(found.cancel_url)],
    ]);
  }
  const customer = q.get('portal');
  if (customer) {
    const move = q.get('do');
    if (move === 'stop' || move === 'month' || move === 'fail' || move === 'end') {
      await tell(mockMove(customer, move));
      return Response.redirect(new URL('/account/#subscription', url).toString(), 303);
    }
    return page('Your payments', [
      ['Stop at the end of this period', `?portal=${customer}&do=stop`],
      ['A month goes by: the monthly payment comes in', `?portal=${customer}&do=month`],
      ['A month goes by: the monthly payment fails', `?portal=${customer}&do=fail`],
      ['The subscription ends', `?portal=${customer}&do=end`],
      ['Back to the dashboard', '/account/#subscription'],
    ]);
  }
  return new Response('Not found', { status: 404 });
};
