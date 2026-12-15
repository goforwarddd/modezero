import type { APIRoute } from 'astro';
import { waitUntil } from 'cloudflare:workers';
import { renewEvents } from '~/lib/cm';
import { getEnv } from '~/lib/env';

export const prerender = false;

// CM.com calls this address when an order is completed or cancelled. The site then reads the events
// and tickets again right away and keeps that as its new copy (src/lib/kept.ts), so the ticket block
// shows fresh stock without any visitor waiting for CM.com. CM.com gets its answer at once; the
// reading goes on behind it.
//
// In the CM.com dashboard, add a webhook for order.completed, order.canceled and
// customer_product.canceled that points to:
//   https://modezero.nl/api/cm-webhook/?key=<the value of the secret CM_WEBHOOK_KEY>
//
// It stores nothing about the order. CM.com expects an answer within ten seconds and may call twice.
export const POST: APIRoute = async ({ request, url }) => {
  const key = getEnv('CM_WEBHOOK_KEY');
  if (!key) return Response.json({ ok: false, error: 'The webhook key is not set.' }, { status: 503 });
  if (!sameText(url.searchParams.get('key') ?? '', key)) return Response.json({ ok: false }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { event_id?: unknown };
  const eventId = typeof body.event_id === 'string' && /^[\w-]{1,80}$/.test(body.event_id) ? body.event_id : undefined;
  waitUntil(renewEvents(request, eventId));
  console.log('CM.com webhook', request.headers.get('x-message-type') ?? 'unknown', eventId ?? '');
  return Response.json({ ok: true });
};

/** Compares two strings without stopping at the first difference. */
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
