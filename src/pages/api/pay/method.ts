import type { APIRoute } from 'astro';
import { course } from '~/data/teaching';
import { viewerOf } from '~/lib/members';
import { paymentMethodOf } from '~/lib/pay';

export const prerender = false;

// How a member pays ("Visa ending in 4242"), for the billing part of the dashboard. Asked for when
// that part is opened, so the dashboard itself never waits for Stripe.
export const GET: APIRoute = async ({ request }) => {
  const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
  const member = await viewerOf(request, course.demo);
  if (!member) return json({ ok: false, message: 'Log in first.' }, 401);
  if (member.demo) return json({ ok: true, label: 'Visa ending in 4242', detail: 'Expires 08/28' });
  try {
    const method = await paymentMethodOf(request, member);
    return method ? json({ ok: true, ...method }) : json({ ok: false, message: 'On file at Stripe' });
  } catch (err) {
    console.error('payment method', err);
    return json({ ok: false, message: 'On file at Stripe' }, 502);
  }
};
