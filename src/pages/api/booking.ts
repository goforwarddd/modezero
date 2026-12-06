import type { APIRoute } from 'astro';
import { bookingKinds } from '~/data/teaching';
import { saveBooking, tooManyRequests } from '~/lib/bookings';
import { backWith } from '~/lib/note';

export const prerender = false;

const clean = (v: FormDataEntryValue | null, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u0009\u000b-\u001f]/g, '')
    .trim()
    .slice(0, max);
/** The same, for a field of one line: a line break becomes a space. */
const line = (v: FormDataEntryValue | null, max: number) => clean(v, max * 2).replace(/\s+/g, ' ').slice(0, max);

// JSON for the form on the page; a redirect back to the form when JavaScript is off.
function reply(request: Request, ok: boolean, message: string, status = ok ? 200 : 400) {
  if ((request.headers.get('accept') ?? '').includes('application/json')) return Response.json({ ok, message }, { status });
  const to = new URL('/teaching/', request.url);
  if (ok) to.searchParams.set('sent', '1');
  else to.searchParams.set('error', '1');
  to.hash = 'book';
  return ok ? Response.redirect(to.toString(), 303) : backWith(to, 'booking', message);
}

const FAILED = 'Sending failed. Please email bookings@modezero.nl instead.';

// Booking requests for Avi, from the form on /teaching/.
export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData().catch(() => undefined);
  if (!form) return reply(request, false, 'The form could not be read. Please try again.');

  // bots fill in the hidden field
  if (clean(form.get('website'), 100)) return reply(request, true, 'Thanks, your request is in.');

  const name = line(form.get('name'), 120);
  const email = line(form.get('email'), 200);
  const kind = line(form.get('kind'), 40);
  if (!name) return reply(request, false, 'Add your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(request, false, 'Check your email address.');
  if (await tooManyRequests(request, 'booking_requests')) {
    return reply(request, false, 'We already got a few requests from you. We will be in touch.', 429);
  }

  try {
    const { saved, emailed } = await saveBooking(request, {
      name,
      email,
      kind: bookingKinds.includes(kind) ? kind : null,
      organisation: line(form.get('organisation'), 160) || null,
      place: line(form.get('place'), 160) || null,
      event_date: line(form.get('date'), 120) || null,
      message: clean(form.get('message'), 3000) || null,
    });
    if (!saved && !emailed) return reply(request, false, FAILED, 503);
    return reply(request, true, 'Thanks, your request is in. We will get back to you by email.');
  } catch (err) {
    console.error('booking', err);
    return reply(request, false, FAILED, 500);
  }
};
