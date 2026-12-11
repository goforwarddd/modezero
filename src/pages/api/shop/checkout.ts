import type { APIRoute } from 'astro';
import { startCheckout } from '~/lib/shop';

export const prerender = false;

// The bag's "Check out" button: the lines of the bag come in, the address of Stripe's payment page
// goes back. Names and prices are never taken from the browser: every line is looked up in the shop.
export const POST: APIRoute = async ({ request }) => {
  const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, message: 'That did not come from the shop.' }, 403);
  const body = (await request.json().catch(() => undefined)) as { lines?: unknown } | undefined;
  try {
    const started = await startCheckout(request, body?.lines);
    return json(started, started.ok ? 200 : (started.status ?? 400));
  } catch (err) {
    console.error('shop checkout', err);
    return json({ ok: false, message: 'The payment page could not be opened. Try again.' }, 502);
  }
};
