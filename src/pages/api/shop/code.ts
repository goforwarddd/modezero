import type { APIRoute } from 'astro';
import { codeFor, codeSays } from '~/lib/shop';

export const prerender = false;

// The bag's "Apply" button: is the code that was typed one that counts now, and what does it do?
// What it is worth is worked out again when paying starts.
export const POST: APIRoute = async ({ request }) => {
  const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, message: 'That did not come from the shop.' }, 403);
  const body = (await request.json().catch(() => undefined)) as { code?: unknown } | undefined;
  try {
    const code = await codeFor(request, body?.code);
    if (code === 'slow') return json({ ok: false, message: 'That is a lot of tries. Wait a few minutes.' }, 429);
    if (!code) return json({ ok: false, message: 'That code does not count.' }, 404);
    return json({ ok: true, code: code.code, kind: code.kind, value: code.value, says: codeSays(code) });
  } catch (err) {
    console.error('shop code', err);
    return json({ ok: false, message: 'The code could not be checked. Try again.' }, 502);
  }
};
