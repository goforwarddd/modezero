import type { APIRoute } from 'astro';
import { course } from '~/data/teaching';
import { viewerOf } from '~/lib/members';
import { invoicePdf } from '~/lib/pay';

export const prerender = false;

// "Download" next to an invoice in the dashboard: sends the member on to that invoice as a PDF at
// Stripe. Only their own invoices; anything else is "not found".
export const GET: APIRoute = async ({ request }) => {
  const member = await viewerOf(request, course.demo);
  if (!member) return Response.redirect(new URL('/login/', request.url).toString(), 303);
  try {
    const to = await invoicePdf(request, member, new URL(request.url).searchParams.get('id') ?? '');
    if (to && /^https:\/\//.test(to)) return Response.redirect(to, 303);
  } catch (err) {
    console.error('invoice', err);
  }
  return new Response('That invoice was not found.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
};
