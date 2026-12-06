import type { APIRoute } from 'astro';
import { course } from '~/data/teaching';
import { viewerOf } from '~/lib/members';
import { backWith } from '~/lib/note';
import { startCheckout } from '~/lib/pay';

export const prerender = false;

// The "Get access" button: makes the payment at Stripe and answers with the address of Stripe's
// payment page. Without JavaScript it sends the member straight there.
export const POST: APIRoute = async ({ request }) => {
  const json = (request.headers.get('accept') ?? '').includes('application/json');
  const back = (message: string) => {
    const to = new URL('/account/', request.url);
    to.searchParams.set('pay', '1');
    to.hash = 'subscription';
    return backWith(to, 'pay', message);
  };
  const member = await viewerOf(request, course.demo);
  if (!member) return json ? Response.json({ ok: false, message: 'Log in first.' }, { status: 401 }) : Response.redirect(new URL('/login/', request.url).toString(), 303);
  try {
    const answer = await startCheckout(request, member);
    if (json) return Response.json(answer, { status: answer.ok ? 200 : (answer.status ?? 400) });
    return answer.ok && answer.url ? Response.redirect(answer.url, 303) : back(answer.message);
  } catch (err) {
    console.error('pay start', err);
    const message = 'The payment page could not be opened. Please try again in a moment.';
    return json ? Response.json({ ok: false, message }, { status: 502 }) : back(message);
  }
};
