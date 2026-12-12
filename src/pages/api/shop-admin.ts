import type { APIRoute } from 'astro';
import { crewOf, may } from '~/lib/admin';
import { allCodes, allProducts, dropCode, dropProduct, markSent, moveProduct, paidOrders, saveCode, savePicture, saveProduct, switchCode } from '~/lib/shop';

export const prerender = false;

// Everything the shop's admin page (/admin/shop/) does goes through here, with the action named
// in the request. Owners and admins only. The demo shows everything and keeps nothing.
const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export const POST: APIRoute = async ({ request }) => {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, message: 'That did not come from the admin.' }, 403);
  const { crew } = await crewOf(request);
  if (!crew) return json({ ok: false, message: 'You are logged out. Log in again.' }, 401);
  if (!may(crew.role, 'shop')) return json({ ok: false, message: 'Your role does not cover this.' }, 403);
  const body = (await request.json().catch(() => undefined)) as Record<string, unknown> | undefined;
  const action = String(body?.action ?? '');
  if (!body || !['product-save', 'product-drop', 'product-move', 'picture-add', 'order-sent', 'code-save', 'code-drop', 'code-switch'].includes(action)) return json({ ok: false, message: 'That is not something the admin can do.' }, 400);
  if (crew.demo) return json({ ok: true, demo: true, message: 'This is the demo, so nothing is saved.' });

  try {
    switch (action) {
      case 'picture-add': {
        const kept = await savePicture(request, body.picture);
        return kept.ok ? json({ ok: true, message: '', url: kept.url }) : json(kept, 400);
      }
      case 'product-save': {
        const saved = await saveProduct(request, (body.product ?? {}) as Record<string, unknown>);
        return saved.ok ? json({ ok: true, message: 'Saved.', product: saved.product, products: await allProducts(request) }) : json(saved, 400);
      }
      case 'product-drop': {
        const gone = await dropProduct(request, String(body.id ?? ''));
        return json(gone ? { ok: true, message: 'Removed.', products: await allProducts(request) } : { ok: false, message: 'That product is gone already.' }, gone ? 200 : 400);
      }
      case 'product-move': {
        await moveProduct(request, String(body.id ?? ''), body.by === -1 ? -1 : 1);
        return json({ ok: true, message: '', products: await allProducts(request) });
      }
      case 'code-save': {
        const saved = await saveCode(request, (body.code ?? {}) as Record<string, unknown>);
        return saved.ok ? json({ ok: true, message: 'The code counts from now on.', codes: await allCodes(request) }) : json(saved, 400);
      }
      case 'code-switch': {
        const done = await switchCode(request, body.code, body.active === true);
        return json(done ? { ok: true, message: '', codes: await allCodes(request) } : { ok: false, message: 'That code is gone.' }, done ? 200 : 400);
      }
      case 'code-drop': {
        const gone = await dropCode(request, body.code);
        return json(gone ? { ok: true, message: 'Removed.', codes: await allCodes(request) } : { ok: false, message: 'That code is gone already.' }, gone ? 200 : 400);
      }
      case 'order-sent': {
        const done = await markSent(request, String(body.id ?? ''), body.sent !== false);
        return json(done ? { ok: true, message: body.sent !== false ? 'Marked as sent.' : 'Back to open.', orders: await paidOrders(request) } : { ok: false, message: 'That order is not there.' }, done ? 200 : 400);
      }
    }
  } catch (err) {
    console.error('shop admin', action, err);
    return json({ ok: false, message: 'That did not work. Try again.' }, 500);
  }
  return json({ ok: false, message: 'That is not something the admin can do.' }, 400);
};
