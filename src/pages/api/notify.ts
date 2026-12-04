import type { APIRoute } from 'astro';
import { joinWaitlist, tooManyRequests } from '~/lib/bookings';

export const prerender = false;

function reply(request: Request, ok: boolean, message: string, status = ok ? 200 : 400) {
  if ((request.headers.get('accept') ?? '').includes('application/json')) return Response.json({ ok, message }, { status });
  const to = new URL('/teaching/', request.url);
  if (ok) to.searchParams.set('joined', '1');
  to.hash = 'course';
  return Response.redirect(to.toString(), 303);
}

const FAILED = 'That did not work. Please email info@modezero.nl and we will add you.';

// The waiting list for the online course, from the form on /teaching/.
export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData().catch(() => undefined);
  if (!form) return reply(request, false, 'The form could not be read. Please try again.');
  if (String(form.get('website') ?? '').trim()) return reply(request, true, 'You are on the list.');

  const email = String(form.get('email') ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(request, false, 'Check your email address.');
  if (await tooManyRequests(request, 'course_waitlist')) return reply(request, false, 'Please try again in an hour.', 429);

  try {
    const { saved, emailed } = await joinWaitlist(request, email);
    if (!saved && !emailed) return reply(request, false, FAILED, 503);
    return reply(request, true, 'You are on the list. We will email you when the course opens.');
  } catch (err) {
    console.error('waitlist', err);
    return reply(request, false, FAILED, 500);
  }
};
