import type { APIRoute } from 'astro';
import { signOut } from '~/lib/members';

export const prerender = false;

// Ends the session and goes back to the home page.
export const POST: APIRoute = async ({ request }) => {
  const headers = new Headers({ location: new URL('/', request.url).toString() });
  for (const cookie of await signOut(request)) headers.append('set-cookie', cookie);
  return new Response(null, { status: 303, headers });
};
