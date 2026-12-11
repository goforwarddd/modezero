import type { APIRoute } from 'astro';
import { pictureOf } from '~/lib/shop';

export const prerender = false;

// A product picture, from the shop's own store, served from our own address:
//   /api/shop-picture/?p=<file>
export const GET: APIRoute = async ({ request, url }) => {
  const picture = await pictureOf(request, url.searchParams.get('p') ?? '').catch(() => undefined);
  return picture ?? new Response('There is no such picture.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
};
