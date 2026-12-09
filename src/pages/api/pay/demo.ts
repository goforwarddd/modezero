import type { APIRoute } from 'astro';
import { course } from '~/data/teaching';
import { viewerOf } from '~/lib/members';
import { endDemoCheckout, startDemoCheckout } from '~/lib/pay';

export const prerender = false;

// The demo's "Get access": Stripe's own payment page in Stripe's test mode (see the end of
// src/lib/pay.ts). Only for the visitor behind the "Go in" button; a real member pays through
// /api/pay/start/.
const demoVisitor = async (request: Request) => Boolean((await viewerOf(request, course.demo))?.demo);

export const POST: APIRoute = async ({ request }) => {
  if (!(await demoVisitor(request))) return Response.json({ ok: false, message: 'This is only for the demo.' }, { status: 403 });
  try {
    const answer = await startDemoCheckout(request);
    return Response.json(answer, { status: answer.ok ? 200 : (answer.status ?? 400) });
  } catch (err) {
    console.error('demo pay start', err);
    return Response.json({ ok: false, message: 'The payment page could not be opened. Please try again in a moment.' }, { status: 502 });
  }
};

// Stripe sends the visitor back here after the test payment: tidy up, then on to the dashboard
export const GET: APIRoute = async ({ request, url }) => {
  const to = new URL('/account/', url);
  if (!(await demoVisitor(request))) return Response.redirect(to.toString(), 303);
  let paid = false;
  try {
    paid = await endDemoCheckout(request, url.searchParams.get('done') ?? '');
  } catch (err) {
    console.error('demo pay end', err);
  }
  to.searchParams.set('view', paid ? 'paid' : 'new');
  to.searchParams.set('pay', paid ? 'done' : 'back');
  if (!paid) to.hash = 'subscription';
  return Response.redirect(to.toString(), 303);
};
