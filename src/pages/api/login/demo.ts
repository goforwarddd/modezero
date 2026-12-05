import type { APIRoute } from 'astro';
import { course } from '~/data/teaching';
import { demoCookie } from '~/lib/members';

export const prerender = false;

// The "Go in" button on the login page: opens the dashboard as a sample member, for showing the
// site around. It only works while `course.demo` is true (src/data/teaching.ts). From the admin's
// door it opens the admin, with made-up people.
export const GET: APIRoute = ({ request }) =>
  course.demo
    ? new Response(null, { status: 303, headers: { 'set-cookie': demoCookie, location: new URL(new URL(request.url).searchParams.get('next') === '/admin/' ? '/admin/' : '/account/', request.url).toString() } })
    : Response.redirect(new URL('/login/', request.url).toString(), 303);
