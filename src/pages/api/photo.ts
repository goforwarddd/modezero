import type { APIRoute } from 'astro';
import { servePicture } from '~/lib/bucket';
import { BUCKET } from '~/lib/themes';

export const prerender = false;

// A photo of a theme night that was uploaded in the admin, served from our own address:
//   /api/photo/?p=<file>
export const GET: APIRoute = async ({ request, url }) => {
  const photo = await servePicture(request, BUCKET, url.searchParams.get('p') ?? '').catch(() => undefined);
  return photo ?? new Response('There is no such photo.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
};
