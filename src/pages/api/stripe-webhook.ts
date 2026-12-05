import type { APIRoute } from 'astro';
import { getEnv } from '~/lib/env';
import { handleStripeEvent } from '~/lib/pay';
import { liveMode, signedByStripe } from '~/lib/stripe';

export const prerender = false;

// Where Stripe tells the site what happened: someone paid, a monthly payment came in or failed,
// someone stopped, a payment was given back. Add this address in Stripe (Workbench, Webhooks) and
// put the signing secret it gives in Cloudflare as STRIPE_WEBHOOK_SECRET.
// Only requests signed with that secret are believed.
export const POST: APIRoute = async ({ request }) => {
  const secrets = (getEnv('STRIPE_WEBHOOK_SECRET') ?? '').split(/[\s,]+/).filter(Boolean);
  if (!secrets.length) return new Response('The webhook secret is not set yet.', { status: 503 });
  const raw = await request.text();
  const header = request.headers.get('stripe-signature');
  let signed = false;
  // more than one secret is allowed (separated by a comma), for the days a secret is being replaced
  for (const secret of secrets) signed ||= await signedByStripe(raw, header, secret);
  if (!signed) return new Response('This was not signed by Stripe.', { status: 400 });

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response('That is not an event.', { status: 400 });
  }
  // test events are for a site running on a test key, real ones for a live key
  if (typeof event.livemode === 'boolean' && event.livemode !== liveMode(request)) return new Response('For the other mode: left alone.');
  try {
    await handleStripeEvent(request, event);
  } catch (err) {
    // a failure here makes Stripe send the event again later
    console.error('stripe webhook', event.type, err);
    return new Response('Could not be handled now.', { status: 500 });
  }
  return new Response('Thanks.');
};

export const GET: APIRoute = () => new Response('This address is for Stripe.', { status: 405 });
