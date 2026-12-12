import type { APIRoute } from 'astro';
import { bannerPicture, upcomingEvents } from '~/lib/cm';

export const prerender = false;

// The banner of an edition, as CM.com keeps it, served from our own address:
//   /api/cm-banner/?e=<the event's id>&v=<changes when the picture changes>   (&k=poster for the poster)
// The page never loads a picture from elsewhere (the content policy only allows our own address), and
// only a banner that CM.com names for one of our own coming events can be asked for here.
export const GET: APIRoute = async ({ request, url }) => {
  const id = url.searchParams.get('e') ?? '';
  const event = /^[\w-]{1,80}$/.test(id) ? (await upcomingEvents(request)).find((e) => e.id === id) : undefined;
  // k=poster: the upright picture the shop names for sharing, in place of the wide one across its top
  const wanted = url.searchParams.get('k') === 'poster' ? event?.poster : event?.banner;
  const picture = wanted ? await bannerPicture(wanted) : undefined;
  return picture ?? new Response('There is no banner for this event.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
};
