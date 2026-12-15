import type { APIRoute } from 'astro';
import { AUTOMATIONS, isEmailKind, type EmailSetup } from '~/data/emails';
import { crewList, crewOf, dropCrew, may, saveCrew, type Part } from '~/lib/admin';
import { isDay, noteNight, pickedNights, setNight } from '~/lib/agenda';
import { emailLog, emailSetup, loggedEmail, saveEmailSetup, sendAuto, senderDomain } from '~/lib/emails';
import { eventTickets, renewEvents, savePriceUnit, ticketsOverview } from '~/lib/cm';
import { analyticsOverview, forgetAnalytics, isPeriod } from '~/lib/ga';
import { conversations, markRead, postMessage, saveWelcome, threadOf, unreadFrom } from '~/lib/inbox';
import { allMembers, cleanEmail, memberById } from '~/lib/members';
import { saveModules } from '~/lib/lessons';
import { saveOffer } from '~/lib/offer';
import { payOut, salesOverview, syncSales } from '~/lib/pay';
import { addDays, today } from '~/lib/time';

export const prerender = false;

// Everything the admin page does goes through here: one address, with the action named in the
// request. Each action belongs to a part of the admin, and the role decides who may use that part.
const PART: Record<string, Part> = {
  night: 'agenda',
  nights: 'agenda',
  note: 'agenda',
  'lessons-save': 'lessons',
  'email-save': 'emails',
  'email-test': 'emails',
  'email-view': 'emails',
  'email-log': 'emails',
  inbox: 'inbox',
  'inbox-thread': 'inbox',
  'inbox-send': 'inbox',
  'welcome-save': 'inbox',
  tickets: 'tickets',
  'tickets-event': 'tickets',
  'tickets-unit': 'tickets',
  'tickets-refresh': 'tickets',
  analytics: 'analytics',
  'analytics-refresh': 'analytics',
  sales: 'sales',
  'sales-sync': 'sales',
  payout: 'sales',
  'offer-save': 'offer',
  'user-save': 'users',
  'user-drop': 'users',
};

const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const line = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .trim()
    .slice(0, max);
const text = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u0009\u000b-\u001f]/g, '')
    .replace(/\r/g, '')
    .trim()
    .slice(0, max);

export const POST: APIRoute = async ({ request }) => {
  // only the admin page itself may ask
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, message: 'That did not come from the admin.' }, 403);

  const { crew } = await crewOf(request);
  if (!crew) return json({ ok: false, message: 'You are logged out. Log in again.' }, 401);

  const body = (await request.json().catch(() => undefined)) as Record<string, unknown> | undefined;
  const action = String(body?.action ?? '');
  const part = PART[action];
  if (!body || !part) return json({ ok: false, message: 'That is not something the admin can do.' }, 400);
  if (!may(crew.role, part)) return json({ ok: false, message: 'Your role does not cover this.' }, 403);
  // The demo shows everything and keeps nothing. One part of it is real: the events in Tickets are
  // read from CM.com (they are public anyway), without how many tickets were sold of each.
  if (crew.demo && (action === 'tickets' || action === 'tickets-refresh')) return json({ ok: true, message: '', tickets: await ticketsOverview(request) });
  if (crew.demo && action === 'tickets-event') {
    const id = line(body.id, 80);
    if (!/^[\w-]{1,80}$/.test(id)) return json({ ok: false, message: 'That is not an event.' }, 400);
    const types = (await eventTickets(request, id)).map(({ left: _left, capacity: _capacity, ...type }) => ({ ...type, unlimited: false }));
    return json({ ok: true, message: '', types });
  }
  if (crew.demo) return json({ ok: true, demo: true, message: 'This is the demo, so nothing is saved.' });

  const me = crew.member.email;
  try {
    switch (action) {
      case 'night': {
        const first = addDays(today().iso, -1);
        if (!isDay(body.date) || body.date < first || body.date > addDays(first, 800)) return json({ ok: false, message: 'Pick a day from today on.' }, 400);
        await setNight(request, body.date, body.on !== false, me);
        return json({ ok: true, message: body.on !== false ? 'On the agenda.' : 'Off the agenda.' });
      }
      case 'nights': {
        const first = today().iso;
        const dates = (Array.isArray(body.dates) ? body.dates : []).filter((d): d is string => isDay(d) && d >= first && d <= addDays(first, 800)).slice(0, 60);
        for (const date of dates) await setNight(request, date, true, me);
        return json({ ok: true, message: dates.length === 1 ? 'One night added.' : `${dates.length} nights added.`, nights: await pickedNights(request, true) });
      }
      case 'note': {
        if (!isDay(body.date)) return json({ ok: false, message: 'Pick a day first.' }, 400);
        // a few lines: the workshop, the DJs. Five lines at most, so the page stays a programme
        const words = text(body.note, 300).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 5).join('\n');
        const done = await noteNight(request, body.date, words);
        return json(done ? { ok: true, message: 'Saved.' } : { ok: false, message: 'That night is not on the agenda.' }, done ? 200 : 400);
      }

      // the course: its modules and lessons, as arranged in the Lessons part
      case 'lessons-save': {
        const saved = await saveModules(request, body.modules);
        return saved.ok ? json({ ok: true, message: 'Saved. Members see it within half a minute.', modules: saved.modules }) : json({ ok: false, message: saved.message }, 400);
      }

      case 'email-save': {
        if (!isEmailKind(body.kind)) return json({ ok: false, message: 'Pick an email first.' }, 400);
        const given = (body.setup ?? {}) as Record<string, unknown>;
        const setup: EmailSetup = {
          on: AUTOMATIONS[body.kind].always ? true : given.on !== false,
          subject: line(given.subject, 150),
          heading: line(given.heading, 120),
          message: text(given.message, 3000),
          button: line(given.button, 40),
          fromName: line(given.fromName, 60).replace(/[<>"]/g, ''),
          fromEmail: cleanEmail(given.fromEmail) ?? '',
          replyTo: cleanEmail(given.replyTo) ?? '',
        };
        if (!setup.subject || !setup.heading || !setup.message) return json({ ok: false, message: 'An email needs a subject, a heading and a message.' }, 400);
        if (!setup.fromName) return json({ ok: false, message: 'Say who the email is from.' }, 400);
        // another domain is refused by the mail service, and then nobody gets their login code
        if (!setup.fromEmail.endsWith(`@${senderDomain()}`)) return json({ ok: false, message: `The sender has to be an address at ${senderDomain()}.` }, 400);
        if (String(given.replyTo ?? '').trim() && !setup.replyTo) return json({ ok: false, message: 'Check the address that answers go to.' }, 400);
        await saveEmailSetup(request, body.kind, setup);
        return json({ ok: true, message: 'Saved. The next email goes out like this.', setup: await emailSetup(request, body.kind) });
      }
      case 'email-test': {
        if (!isEmailKind(body.kind)) return json({ ok: false, message: 'Pick an email first.' }, 400);
        const sent = await sendAuto(request, body.kind, me, AUTOMATIONS[body.kind].sample, 'test');
        return json(sent ? { ok: true, message: `A test is on its way to ${me}. It shows the email as it was last saved.` } : { ok: false, message: 'The test could not be sent. It is in the log as failed.' }, sent ? 200 : 502);
      }
      case 'email-view': {
        const row = await loggedEmail(request, Number(body.id));
        return json(row ? { ok: true, message: '', html: row.html } : { ok: false, message: 'That email is no longer in the log.' }, row ? 200 : 404);
      }
      case 'email-log':
        return json({ ok: true, message: '', log: await emailLog(request) });

      case 'inbox': {
        // every conversation, with who it is with
        const people = new Map((await allMembers(request)).map((m) => [m.id, m]));
        const list = (await conversations(request)).map((c) => ({ ...c, name: people.get(c.member_id)?.name ?? '', email: people.get(c.member_id)?.email ?? '' }));
        return json({ ok: true, message: '', inbox: list });
      }
      case 'inbox-thread': {
        const member = await memberById(request, String(body.member ?? ''));
        if (!member) return json({ ok: false, message: 'That member is not there anymore.' }, 404);
        // opening a conversation marks what the member wrote as read
        await markRead(request, member.id, 'member');
        return json({ ok: true, message: '', thread: await threadOf(request, member.id) });
      }
      case 'inbox-send': {
        const member = await memberById(request, String(body.member ?? ''));
        if (!member) return json({ ok: false, message: 'That member is not there anymore.' }, 404);
        const author = (crew.member.name ?? '').trim().split(/\s+/)[0] || 'Mode Zero';
        // one email per batch of messages: not again while the last ones still wait to be read
        const waiting = unreadFrom(await threadOf(request, member.id), 'crew');
        const sent = await postMessage(request, member.id, 'crew', body.body, author);
        if (!sent) return json({ ok: false, message: 'Write something first.' }, 400);
        if (!waiting) await sendAuto(request, 'answer', member.email, { name: (member.name ?? '').trim().split(/\s+/)[0] || 'there', from: author }).catch((err) => console.error('inbox email', err));
        return json({ ok: true, message: 'Sent.', thread: await threadOf(request, member.id) });
      }
      case 'welcome-save': {
        const welcome = await saveWelcome(request, (body.welcome ?? {}) as Record<string, unknown>);
        return welcome ? json({ ok: true, message: 'Saved. New members get this one.', welcome }) : json({ ok: false, message: 'The message is empty.' }, 400);
      }

      // analytics: what Google Analytics counted in the last 7, 28 or 90 days, and a fresh read
      case 'analytics':
      case 'analytics-refresh': {
        if (body.action === 'analytics-refresh') forgetAnalytics();
        const analytics = await analyticsOverview(request, isPeriod(body.days) ? body.days : 28);
        return json({ ok: true, message: body.action === 'analytics-refresh' ? (analytics.ok ? 'Read again from Google Analytics.' : '') : '', analytics });
      }
      // tickets: what CM.com says, one event's ticket types, how prices are read, and a fresh read
      case 'tickets':
        return json({ ok: true, message: '', tickets: await ticketsOverview(request) });
      case 'tickets-event': {
        const id = line(body.id, 80);
        if (!/^[\w-]{1,80}$/.test(id)) return json({ ok: false, message: 'That is not an event.' }, 400);
        return json({ ok: true, message: '', types: await eventTickets(request, id) });
      }
      case 'tickets-unit': {
        await savePriceUnit(request, body.unit);
        return json({ ok: true, message: 'Saved. The site shows prices this way from now on.', tickets: await ticketsOverview(request) });
      }
      case 'tickets-refresh': {
        await renewEvents(request);
        return json({ ok: true, message: 'Read again from CM.com.', tickets: await ticketsOverview(request) });
      }

      // what access costs, for people who pay from now on
      case 'offer-save': {
        const saved = await saveOffer(request, (body.offer ?? {}) as Record<string, unknown>);
        return saved.ok ? json({ ok: true, message: 'Saved. It counts for everyone who pays from now on.', offer: saved.offer }) : json({ ok: false, message: saved.message }, 400);
      }

      case 'sales':
        return json({ ok: true, message: '', sales: await salesOverview(request) });
      case 'sales-sync': {
        const answer = await syncSales(request);
        return json({ ...answer, sales: answer.ok ? await salesOverview(request) : undefined }, answer.ok ? 200 : 400);
      }
      case 'payout': {
        // the page sends a key of its own with every press, so a double click is one transfer
        const answer = await payOut(request, body.amount, line(body.key, 60) || crypto.randomUUID());
        return json({ ...answer, sales: await salesOverview(request) }, answer.ok ? 200 : 400);
      }

      case 'user-save': {
        const answer = await saveCrew(request, crew, body);
        return json({ ...answer, users: answer.ok ? await crewList(request) : undefined }, answer.ok ? 200 : 400);
      }
      case 'user-drop': {
        const answer = await dropCrew(request, crew, body.email);
        return json({ ...answer, users: answer.ok ? await crewList(request) : undefined }, answer.ok ? 200 : 400);
      }
    }
  } catch (err) {
    console.error('admin', action, err);
    return json({ ok: false, message: 'That did not work. Please try again in a moment.' }, 500);
  }
  return json({ ok: false, message: 'That is not something the admin can do.' }, 400);
};
