import type { APIRoute } from 'astro';
import { signOut } from '~/lib/members';

export const prerender = false;

// Ends the session and goes back to the home page.
export const POST: APIRoute = async ({ request }) =>
  new Response(null, { status: 303, headers: { 'set-cookie': await signOut(request), location: new URL('/', request.url).toString() } });
