// The crew's side of the site: who may come into /admin/, and as what.
//
// The crew sign in like every member: an email address, then six digits. What they may do inside
// depends on their role (the table admin_users). The addresses in the Worker variable OWNER_EMAIL
// are always owners, so there is always someone who can let the others in.
//
// While `course.demo` is on, the "Go in" button shows the admin as well: with made-up people, and
// nothing is read from or written to the database.
import { AUTOMATIONS, renderEmail, type EmailKind } from '~/data/emails';
import { course } from '~/data/teaching';
import { sendAuto, type LogRow } from './emails';
import { getEnv } from './env';
import { cleanEmail, viewerOf, type Answer, type Listed, type Member } from './members';
import type { Sales } from './pay';
import { stored, table } from './store';
import { addDays, today } from './time';
import { PERIODS, sampleAnalytics, type AnalyticsOverview, type Period } from './ga';

export type Role = 'owner' | 'admin' | 'crew';
export const ROLES: Record<Role, { label: string; can: string }> = {
  owner: { label: 'Owner', can: 'Everything: also the sales, the transfer to the bank, what the subscription costs, and who else comes in' },
  admin: { label: 'Admin', can: 'The agenda, the lessons, the members, the inbox, the tickets, the emails, the analytics, the shop and the photos' },
  crew: { label: 'Crew', can: 'The agenda' },
};
export const isRole = (v: unknown): v is Role => v === 'owner' || v === 'admin' || v === 'crew';

export type Part = 'agenda' | 'lessons' | 'members' | 'inbox' | 'tickets' | 'emails' | 'analytics' | 'sales' | 'offer' | 'users' | 'shop' | 'photos';
const MAY: Record<Part, Role[]> = {
  agenda: ['crew', 'admin', 'owner'],
  lessons: ['admin', 'owner'],
  members: ['admin', 'owner'],
  inbox: ['admin', 'owner'],
  tickets: ['admin', 'owner'],
  emails: ['admin', 'owner'],
  analytics: ['admin', 'owner'],
  sales: ['owner'],
  offer: ['owner'],
  users: ['owner'],
  shop: ['admin', 'owner'],
  photos: ['admin', 'owner'],
};
export const may = (role: Role, part: Part) => MAY[part].includes(role);

/** The parts of /admin/ in the order of its menu (src/components/AdminSide.astro), each with its icon. Photos and Shop are pages of their own and follow them. */
export const ADMIN_TABS: { id: Part; label: string; long?: string; icon: string }[] = [
    { id: 'agenda', label: 'Agenda', icon: 'M5 6.5h14v13H5zM5 10.6h14M8.6 4v4M15.4 4v4' },
    { id: 'lessons', label: 'Lessons', icon: 'M8.5 5.8v12.4l9.8-6.2z' },
    { id: 'members', label: 'Members', icon: 'M9.3 11.4c1.9 0 3.3-1.5 3.3-3.4S11.2 4.6 9.3 4.6 6 6.1 6 8s1.4 3.4 3.3 3.4ZM3.2 19.4c.4-3.1 2.8-5 6.1-5s5.7 1.9 6.1 5M15.8 11.2c1.5-.2 2.6-1.5 2.6-3.1 0-1.5-1-2.8-2.4-3.1M17.6 14.7c1.8.6 3 2.2 3.2 4.4' },
    { id: 'inbox', label: 'Inbox', icon: 'M4 6.5h16v11H4zM4 13.5h4.5l1.2 2h4.6l1.2-2H20' },
    { id: 'tickets', label: 'Tickets', icon: 'M4 8.2h16v2.4a1.9 1.9 0 0 0 0 3.8v2.4H4v-2.4a1.9 1.9 0 0 0 0-3.8zM14.5 8.6v7.8' },
    { id: 'emails', label: 'Emails', icon: 'M4 6.5h16v11H4zM4.5 7l7.5 6.1L19.5 7' },
    { id: 'analytics', label: 'Analytics', icon: 'M4.5 19.5h15M5.5 15.5l4.2-4.6 3.4 2.6 5.4-6.4' },
    { id: 'sales', label: 'Sales', icon: 'M4.5 19.5h15M7 16.5v-5M12 16.5V5.5M17 16.5V9' },
    { id: 'offer', label: 'Subscription', icon: 'M12 4.6l2.2 4.7 5.1.7-3.7 3.6.9 5.1-4.5-2.4-4.5 2.4.9-5.1L4.7 10l5.1-.7z' },
    { id: 'users', label: 'Users', long: 'Users and roles', icon: 'M12 4.2l6.6 2.4v5c0 3.9-2.6 6.7-6.6 8.3-4-1.6-6.6-4.4-6.6-8.3v-5zM9.3 12.2l2 2 3.6-3.9' },
];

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
  // the agenda: nothing made up. The demo shows the real one (it is what the site shows anyway) and cannot change it.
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
  // the made-up people only play in the made-up conversations and payments further down
  const cast: Listed[] = people.map(([name, email, joined, seen], i) => ({ id: `demo-${i}`, email, name: name || null, created_at: at(joined, 9 + (i % 9)), last_login: at(seen, 10 + (i % 8)) }));
  // Members: nobody made up. One member, as Jurgen asked: Forwarddd's own address, signed up on 7 December 2026.
  const members: Listed[] = [{ id: 'demo-forwarddd', email: 'info@forwarddd.com', name: null, created_at: '2026-12-07T10:00:00Z', last_login: at(0, 10) }];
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
    .map(([member_id, list]) => ({ member_id, name: cast.find((m) => m.id === member_id)?.name ?? '', email: cast.find((m) => m.id === member_id)?.email ?? '', last: list.at(-1)!, unread: list.filter((m) => m.sender === 'member' && !m.read_at).length, count: list.length }))
    .sort((a, b) => (a.last.created_at < b.last.created_at ? 1 : -1));
  // tickets: nothing made up. The Tickets part reads the real events from CM.com, also in the demo.
  // analytics: made-up visits for each period the tab can show
  const analytics = Object.fromEntries(PERIODS.map((days) => [days, sampleAnalytics(days, t.iso)])) as Record<Period, AnalyticsOverview>;
  return { members, crew, log, sales, inbox, threads, analytics };
}
