import type { APIRoute } from 'astro';
import { filmPicture } from '~/lib/youtube';

export const prerender = false;

// The picture of a film, as YouTube keeps it, served from our own address:
//   /api/yt-thumb/?v=<the film's id>
// So the page loads nothing from YouTube before someone presses play (and the content policy only
// allows pictures from our own address). Only films of the playlist on the home page can be asked for.
export const GET: APIRoute = async ({ url, request }) => {
  const id = url.searchParams.get('v') ?? '';
  const picture = /^[\w-]{11}$/.test(id) ? await filmPicture(id, request) : undefined;
  return picture ?? new Response('There is no picture for this film.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
};
