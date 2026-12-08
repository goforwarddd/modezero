// The crew's side of the site: who may come into /admin/, and as what.
//
// The crew sign in like every member: an email address, then six digits. What they may do inside
// depends on their role (the table admin_users). The addresses in the Worker variable OWNER_EMAIL
// are always owners, so there is always someone who can let the others in.
//
// While `course.demo` is on, the "Go in" button shows the admin as well: with made-up people, and
// nothing is read from or written to the database.
import { AUTOMATIONS, renderEmail, type EmailKind } from '~/data/emails';
import { afterworkz } from '~/data/afterworkz';
import { course } from '~/data/teaching';
import { sendAuto, type LogRow } from './emails';
import { getEnv } from './env';
import { cleanEmail, viewerOf, type Answer, type Listed, type Member } from './members';
import type { Night } from './agenda';
import type { AdminTicket, TicketsOverview } from './cm';
import type { Sales } from './pay';
import { stored, table } from './store';
import { addDays, today } from './time';
import { PERIODS, sampleAnalytics, type AnalyticsOverview, type Period } from './ga';

export type Role = 'owner' | 'admin' | 'crew';
export const ROLES: Record<Role, { label: string; can: string }> = {
  owner: { label: 'Owner', can: 'Everything: also the sales, the transfer to the bank, and who else comes in' },
  admin: { label: 'Admin', can: 'The agenda, the members, the inbox, the tickets, the emails and the analytics' },
  crew: { label: 'Crew', can: 'The agenda' },
};
export const isRole = (v: unknown): v is Role => v === 'owner' || v === 'admin' || v === 'crew';

export type Part = 'agenda' | 'members' | 'inbox' | 'tickets' | 'emails' | 'analytics' | 'sales' | 'users';
const MAY: Record<Part, Role[]> = {
  agenda: ['crew', 'admin', 'owner'],
  members: ['admin', 'owner'],
  inbox: ['admin', 'owner'],
  tickets: ['admin', 'owner'],
  emails: ['admin', 'owner'],
  analytics: ['admin', 'owner'],
  sales: ['owner'],
  users: ['owner'],
};
export const may = (role: Role, part: Part) => MAY[part].includes(role);

export interface CrewUser extends Record<string, unknown> {
  email: string;
  name?: string | null;
  role: Role;
  added_by?: string | null;
  created_at?: string;
  /** Set in Cloudflare (OWNER_EMAIL): cannot be changed in the admin. */
  fixed?: boolean;
}

/** The addresses in OWNER_EMAIL: always owners. */
export const fixedOwners = () =>
  (getEnv('OWNER_EMAIL') ?? '')
    .toLowerCase()
    .split(/[\s,;]+/)
    .filter((e) => e.includes('@'));

const users = (request: Request) => table<CrewUser>(request, 'admin_users', 'email');

export async function roleOf(request: Request, email: string): Promise<Role | undefined> {
  if (fixedOwners().includes(email)) return 'owner';
  if (!stored(request)) return undefined;
  const row = await users(request).one(email);
  return row && isRole(row.role) ? row.role : undefined;
}

export interface Crew {
  member: Member;
  role: Role;
  /** The sample owner behind the "Go in" button: sees made-up people, changes nothing. */
  demo: boolean;
}

/** Who is in the admin on this request, if they may be there. `signedIn` tells a member without a role from a stranger. */
export async function crewOf(request: Request): Promise<{ crew?: Crew; signedIn: boolean }> {
  const member = await viewerOf(request, course.demo);
  if (!member) return { signedIn: false };
  if (member.demo) return { crew: { member, role: 'owner', demo: true }, signedIn: true };
  try {
    const role = await roleOf(request, member.email);
    return { crew: role ? { member, role, demo: false } : undefined, signedIn: true };
  } catch (err) {
    console.error('admin role', err);
    return { signedIn: true };
  }
}

/** Everyone who may come in: the fixed owners first, then the others in the order they were added. */
export async function crewList(request: Request): Promise<CrewUser[]> {
  const rows = stored(request) ? await users(request).all({ order: 'created_at' }) : [];
  const fixed = fixedOwners();
  return [
    ...fixed.map((email) => ({ email, name: rows.find((r) => r.email === email)?.name ?? null, role: 'owner' as Role, fixed: true })),
    ...rows.filter((r) => !fixed.includes(r.email) && isRole(r.role)),
  ];
}

/** Adds someone to the crew or changes their name or role. A new crew member gets the invitation email. */
export async function saveCrew(request: Request, by: Crew, input: { email?: unknown; name?: unknown; role?: unknown }): Promise<Answer & { user?: CrewUser }> {
  const email = cleanEmail(input.email);
  if (!email) return { ok: false, message: 'Check the email address.' };
  if (!isRole(input.role)) return { ok: false, message: 'Pick a role.' };
  if (fixedOwners().includes(email)) return { ok: false, message: 'This owner is set in Cloudflare and stays as it is.' };
  if (email === by.member.email) return { ok: false, message: 'You cannot change your own role. Ask another owner.' };
  const name = String(input.name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80) || null;
  const before = await users(request).one(email);
  const user: CrewUser = { email, name, role: input.role, ...(before ? {} : { added_by: by.member.email }) };
  await users(request).put(user);
  if (!before) {
    const who = (by.member.name ?? '').trim() || by.member.email;
    await sendAuto(request, 'crew', email, { name: name ?? 'there', role: ROLES[input.role].label.toLowerCase(), by: who }).catch((err) => console.error('crew invitation', err));
  }
  return { ok: true, message: before ? 'Saved.' : `${name ?? email} is on the crew.`, user: { ...before, ...user } };
}

export async function dropCrew(request: Request, by: Crew, value: unknown): Promise<Answer> {
  const email = cleanEmail(value);
  if (!email) return { ok: false, message: 'Check the email address.' };
  if (fixedOwners().includes(email)) return { ok: false, message: 'This owner is set in Cloudflare and stays as it is.' };
  if (email === by.member.email) return { ok: false, message: 'You cannot remove yourself. Ask another owner.' };
  await users(request).drop(email);
  return { ok: true, message: 'Removed from the crew.' };
}

/* ── The demo: made-up people and emails, so the admin can be shown around ───────────────────── */
export function sampleAdmin(origin: string) {
  const t = today();
  const ahead = (afterworkz.weekday - t.weekday + 7) % 7;
  const nights: Night[] = [0, 1, 2, 4, 5].map((week, i) => ({ date: addDays(t.iso, ahead + week * 7), note: i === 0 ? 'Workshop kizomba before the social\nDJs: two of our own' : i === 1 ? 'No Afterworkz\nPublic holiday' : i === 2 ? 'Na Brasa edition' : null }));
  const at = (days: number, hour: number) => `${addDays(t.iso, -days)}T${String(hour).padStart(2, '0')}:${String((days * 17 + hour * 7) % 60).padStart(2, '0')}:00Z`;
  const people = [
    ['Alex Dancer', 'you@example.com', 4, 0],
    ['Noor Bakker', 'noor@example.com', 1, 0],
    ['Daan Visser', 'daan@example.com', 2, 1],
    ['', 'kizlover@example.com', 3, 3],
    ['Maya Fernandes', 'maya@example.com', 6, 2],
    ['Tom de Groot', 'tom@example.com', 9, 9],
    ['Lina Haddad', 'lina@example.com', 12, 4],
    ['', 'j.smit@example.com', 15, 15],
  ] as [string, string, number, number][];
  const members: Listed[] = people.map(([name, email, joined, seen], i) => ({ id: `demo-${i}`, email, name: name || null, created_at: at(joined, 9 + (i % 9)), last_login: at(seen, 10 + (i % 8)) }));
  const crew: CrewUser[] = [
    { email: 'you@example.com', name: 'Alex Dancer', role: 'owner', fixed: true },
    { email: 'robin@example.com', name: 'Robin Floor', role: 'admin', added_by: 'you@example.com' },
    { email: 'sam@example.com', name: 'Sam Doors', role: 'crew', added_by: 'you@example.com' },
  ];
  const sent = (kind: EmailKind, to: string, vars: Record<string, string>, days: number, hour: number, status: 'sent' | 'failed' = 'sent'): LogRow => {
    const mail = renderEmail(kind, { ...AUTOMATIONS[kind].setup, fromEmail: 'website@modezero.nl', replyTo: 'info@modezero.nl' }, vars, origin);
    return { kind, to_email: to, subject: mail.subject, html: mail.html, status, created_at: at(days, hour) };
  };
  const log = [
    sent('code', 'noor@example.com', { code: '••••••' }, 0, 8),
    sent('welcome', 'noor@example.com', { email: 'noor@example.com' }, 1, 21),
    sent('code', 'noor@example.com', { code: '••••••' }, 1, 21),
    sent('crew', 'sam@example.com', { name: 'Sam', role: 'crew', by: 'Alex Dancer' }, 2, 16),
    sent('welcome', 'daan@example.com', { email: 'daan@example.com' }, 2, 12),
    sent('code', 'daan@example.com', { code: '••••••' }, 2, 12),
    sent('code', 'kizlover@example.com', { code: '••••••' }, 3, 19, 'failed'),
    sent('welcome', 'maya@example.com', { email: 'maya@example.com' }, 6, 20),
  ].map((row, i) => ({ ...row, id: 900 - i }));
  // sales: nine members with access, a few months of payments, some of it already at the bank
  const start = course.once * 100;
  const month = course.monthly * 100;
  const paid = [
    ['noor@example.com', 'start', start, 1],
    ['lina@example.com', 'monthly', month, 2],
    ['tom@example.com', 'monthly', month, 4],
    ['daan@example.com', 'start', start, 6],
    ['maya@example.com', 'monthly', month, 9],
    ['j.smit@example.com', 'refund', -month, 11],
    ['kizlover@example.com', 'start', start, 14],
    ['maya@example.com', 'start', start, 39],
    ['tom@example.com', 'start', start, 34],
    ['lina@example.com', 'start', start, 32],
  ] as [string, 'start' | 'monthly' | 'refund', number, number][];
  // per month, the newest first: [new members, monthly payments, given back]
  const shape = [
    [3, 6, 1],
    [3, 4, 0],
    [2, 2, 0],
    [2, 0, 0],
  ];
  const months = Array.from({ length: 12 }, (_, i) => {
    const key = new Date(Date.UTC(+t.iso.slice(0, 4), +t.iso.slice(5, 7) - 1 - i, 1)).toISOString().slice(0, 7);
    const [fresh, monthly, back] = shape[i] ?? [0, 0, 0];
    return { month: key, count: fresh + monthly, amount: fresh * start + monthly * month - back * month, start: fresh * start, monthly: monthly * month, refund: -back * month, members: fresh + monthly, fresh };
  });
  // the monthly payments that are planned: eight members, each on their own day in the coming month
  const coming = [
    ['maya@example.com', 2],
    ['tom@example.com', 5],
    ['lina@example.com', 5],
    ['kizlover@example.com', 12],
    ['daan@example.com', 19],
    ['noor@example.com', 24],
    ['robin@example.com', 24],
    ['sam@example.com', 29],
  ].map(([email, days]) => ({ at: `${addDays(t.iso, days as number)}T08:00:00Z`, email: email as string, amount: month }));
  const sales: Sales = {
    connected: true,
    hook: true,
    live: true,
    last30: months[0].amount + 2 * month,
    allTime: months.reduce((sum, m) => sum + m.amount, 0),
    subscribers: 10,
    stopping: 1,
    monthly: 8 * month,
    months,
    coming,
    retrying: [{ email: 'j.smit@example.com', amount: month }],
    payments: paid.map(([email, kind, amount, days], i) => ({ id: `demo-pay-${i}`, paid_at: at(days, 10 + (i % 9)), email, kind, amount, number: kind === 'refund' ? '' : `MZ-00${42 - i}`, url: '' })),
    available: 2 * start + 3 * month,
    pending: start + month,
    schedule: 'manual',
    payouts: [
      { id: 'demo-po-1', amount: 3 * start + 2 * month, status: 'paid', created: at(12, 9), arrives: at(10, 9) },
      { id: 'demo-po-2', amount: 2 * start, status: 'paid', created: at(40, 9), arrives: at(38, 9) },
    ],
  };
  // inbox: a few conversations, one of them waiting for an answer
  const say = (member: number, sender: 'crew' | 'member', body: string, days: number, hour: number, read = true, author = 'Avi') => ({ id: member * 100 + days * 10 + hour, member_id: `demo-${member}`, sender, author: sender === 'crew' ? author : null, body, created_at: at(days, hour), read_at: read ? at(days, hour + 1) : null });
  const threads: Record<string, ReturnType<typeof say>[]> = {
    'demo-1': [
      say(1, 'crew', 'Welcome in, {name}.\n\nThis is your inbox. Messages from us land here, and this is also where you write with Avi.', 4, 9, true, 'Mode Zero'),
      say(1, 'member', 'Hi Avi! In the box breath lesson: do I breathe in on the step or between the steps?', 1, 20),
      say(1, 'crew', 'Good question. Watch the first minute of the lesson once more and try it slowly. I will show it again in the next one.', 1, 21),
      say(1, 'member', 'That changed everything, thank you. One more: how long should I stay on the reset step?', 0, 8, false),
    ],
    'demo-2': [say(2, 'crew', 'Welcome in, {name}.\n\nThis is your inbox. Messages from us land here, and this is also where you write with Avi.', 2, 12, true, 'Mode Zero'), say(2, 'member', 'Thanks! Looking forward to the next lesson.', 2, 13)],
    'demo-4': [say(4, 'crew', 'Welcome in, {name}.\n\nThis is your inbox. Messages from us land here, and this is also where you write with Avi.', 6, 20, false, 'Mode Zero')],
  };
  const inbox = Object.entries(threads)
    .map(([member_id, list]) => ({ member_id, name: members.find((m) => m.id === member_id)?.name ?? '', email: members.find((m) => m.id === member_id)?.email ?? '', last: list.at(-1)!, unread: list.filter((m) => m.sender === 'member' && !m.read_at).length, count: list.length }))
    .sort((a, b) => (a.last.created_at < b.last.created_at ? 1 : -1));
  // tickets: made-up events as CM.com would give them
  const on = (days: number) => addDays(t.iso, days);
  const tickets: TicketsOverview = {
    configured: true,
    ok: true,
    unit: 'cents',
    unitFrom: 'admin',
    coming: [
      { id: 'demo-e1', brand: 'invite', name: 'Invite, next edition', date: on(48), time: '22:00', venue: 'Sir Winston Club', city: 'Rotterdam' },
      { id: 'demo-e2', brand: 'afterworkz', name: 'Afterworkz at Na Brasa', date: on(201), time: '19:00', venue: 'Na Brasa', city: 'Hoek van Holland' },
    ],
    past: [
      { id: 'demo-e3', brand: 'invite', name: 'Invite, ten years of Mode Zero', date: on(-14), time: '22:00', venue: 'Sir Winston Club', city: 'Rotterdam' },
      { id: 'demo-e4', brand: 'invite', name: 'Invite, summer edition', date: on(-105), time: '22:00', venue: 'Sir Winston Club', city: 'Rotterdam' },
    ],
    sample: { name: 'Early bird', raw: 1750 },
  };
  const ticketTypes: Record<string, AdminTicket[]> = {
    'demo-e1': [
      { name: 'Early bird', raw: 1750, price: 17.5, state: 'sold-out', left: 0, capacity: 100, unlimited: false },
      { name: 'Regular', raw: 2250, price: 22.5, state: 'on-sale', left: 164, capacity: 250, unlimited: false },
      { name: 'At the door', raw: 2750, price: 27.5, state: 'not-yet', left: 60, capacity: 60, unlimited: false },
    ],
    'demo-e2': [{ name: 'Sunset ticket', raw: 1500, price: 15, state: 'on-sale', left: 212, capacity: 300, unlimited: false }],
    'demo-e3': [
      { name: 'Early bird', raw: 1750, price: 17.5, state: 'closed', left: 0, capacity: 100, unlimited: false },
      { name: 'Regular', raw: 2250, price: 22.5, state: 'closed', left: 12, capacity: 300, unlimited: false },
    ],
    'demo-e4': [{ name: 'Regular', raw: 2000, price: 20, state: 'closed', left: 31, capacity: 320, unlimited: false }],
  };
  // analytics: made-up visits for each period the tab can show
  const analytics = Object.fromEntries(PERIODS.map((days) => [days, sampleAnalytics(days, t.iso)])) as Record<Period, AnalyticsOverview>;
  return { nights, members, crew, log, sales, inbox, threads, tickets, ticketTypes, analytics };
}
