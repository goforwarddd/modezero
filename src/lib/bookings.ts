// Booking requests for Avi (the form on /teaching/) and the course waiting list.
// A request is saved in Supabase when a project is connected (booking_requests, course_waitlist)
// and emailed through Resend when RESEND_API_KEY is set. With neither, the form tells the visitor
// to send an email instead, so nothing is lost silently.

import { getDB, must } from './db';
import { getEnv } from './env';
import { sendLogged } from './emails';
import { esc, layout } from './mail';

export interface BookingInput {
  name: string;
  email: string;
  kind: string | null;
  organisation: string | null;
  place: string | null;
  event_date: string | null;
  message: string | null;
}

/** A one-way fingerprint of the sender's IP address, only to slow down floods. */
async function senderOf(request: Request, salt: string) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  const day = new Date().toISOString().slice(0, 10);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${day}:${ip}`));
  return [...new Uint8Array(hash)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Without a database: a small in-memory count per Worker instance. It is not exact, only a brake.
const recent = new Map<string, number[]>();
function tooManyInMemory(sender: string, max: number) {
  const now = Date.now();
  const list = (recent.get(sender) ?? []).filter((t) => now - t < 3600_000);
  list.push(now);
  recent.set(sender, list);
  if (recent.size > 500) recent.clear();
  return list.length > max;
}

// From everyone together per hour. Far above a busy hour, and a brake on a flood from many addresses
// at once: every request also sends email in the site's name.
const ALL_PER_HOUR = { booking_requests: 40, course_waitlist: 200 };

export async function tooManyRequests(request: Request, table: 'booking_requests' | 'course_waitlist', max = 5) {
  const sender = await senderOf(request, table);
  const db = getDB();
  if (!db) return tooManyInMemory(sender, max) || tooManyInMemory(`all:${table}`, ALL_PER_HOUR[table]);
  const since = new Date(Date.now() - 3600_000).toISOString();
  const [mine, all] = await Promise.all([
    db.from(table).select('id', { count: 'exact', head: true }).eq('sender', sender).gt('created_at', since),
    db.from(table).select('id', { count: 'exact', head: true }).gt('created_at', since),
  ]);
  return (mine.count ?? 0) >= max || (all.count ?? 0) >= ALL_PER_HOUR[table];
}

/**
 * The name for the greeting of the confirmation. That email goes to whatever address was typed
 * in, so it only carries a name that reads as a name: no links, no sentences.
 */
const greetingName = (name: string) => (/^[\p{L}\p{M}][\p{L}\p{M} .'’-]{0,39}$/u.test(name) ? name : '');

const row = (label: string, value: string | null) =>
  value ? `<tr><td style="padding:6px 16px 6px 0;color:#8d8a84;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:6px 0">${esc(value).replace(/\n/g, '<br>')}</td></tr>` : '';

/** Saves the request and emails it. Returns whether it was saved and whether it was emailed. */
export async function saveBooking(request: Request, b: BookingInput) {
  let saved = false;
  const db = getDB();
  if (db) {
    try {
      must(await db.from('booking_requests').insert({ ...b, sender: await senderOf(request, 'booking_requests') }));
      saved = true;
    } catch (err) {
      console.error('booking save', err);
    }
  }

  const to = getEnv('BOOKINGS_TO') ?? 'bookings@modezero.nl';
  const origin = new URL(request.url).origin;
  const lines = [
    ['Name', b.name],
    ['Email', b.email],
    ['For', b.kind],
    ['Organisation', b.organisation],
    ['Where', b.place],
    ['When', b.event_date],
    ['Message', b.message],
  ] as [string, string | null][];
  const emailed = await sendLogged(request, 'booking', {
    to: [to],
    replyTo: b.email,
    subject: `Booking request for Avi from ${b.name}`,
    html: layout('New booking request for Avi', `<table role="presentation" cellpadding="0" cellspacing="0">${lines.map(([l, v]) => row(l, v)).join('')}</table><p style="margin:22px 0 0">Reply to this email to answer ${esc(b.name)} directly.</p>`, origin),
    text: lines.filter(([, v]) => v).map(([l, v]) => `${l}: ${v}`).join('\n'),
  });

  if (emailed) {
    // a short confirmation to the person who asked
    const known = greetingName(b.name);
    const hi = known ? `Hi ${known}` : 'Hi';
    await sendLogged(request, 'booking-confirmation', {
      to: [b.email],
      replyTo: to,
      subject: 'We got your request for Avi',
      html: layout('Thanks, your request is in', `<p style="margin:0 0 14px">${esc(hi)},</p><p style="margin:0 0 14px">We received your booking request for Avi and will get back to you by email.</p><p style="margin:0">Mode Zero</p>`, origin),
      text: `${hi},\n\nWe received your booking request for Avi and will get back to you by email.\n\nMode Zero`,
    });
  }
  return { saved, emailed };
}

/** Adds an address to the course waiting list. */
export async function joinWaitlist(request: Request, email: string) {
  let saved = false;
  let already = false;
  const db = getDB();
  if (db) {
    try {
      const res = await db
        .from('course_waitlist')
        .upsert({ email, sender: await senderOf(request, 'course_waitlist') }, { onConflict: 'email', ignoreDuplicates: true })
        .select('id');
      if (res.error) throw new Error(res.error.message);
      saved = true;
      // an address that is on the list already adds no row, and the crew is not told again
      already = (res.data ?? []).length === 0;
    } catch (err) {
      console.error('waitlist save', err);
    }
  }
  if (already) return { saved, emailed: false };
  const emailed = await sendLogged(request, 'waitlist', {
    to: [getEnv('CONTACT_TO') ?? 'info@modezero.nl'],
    replyTo: email,
    subject: 'Course waiting list: new address',
    html: layout('Someone wants to hear about the course', `<p style="margin:0">${esc(email)}</p>`, new URL(request.url).origin),
    text: `New address for the course waiting list: ${email}`,
  });
  return { saved, emailed };
}
