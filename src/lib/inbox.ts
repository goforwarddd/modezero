// The inbox: one conversation per member, between the member and the crew.
//
// A new member finds a welcome there the first time they sign in. Its words are a setting the
// crew changes in the admin (Settings). Everyone can read their inbox; writing back is the chat
// with Avi, which comes with paid access. The crew read and answer in the admin (Inbox).
import { WELCOME, type Welcome } from '~/data/inbox';
import { getDB } from './db';
import { stored, table, tryOut } from './store';

export { WELCOME, withName, type Welcome } from '~/data/inbox';

export interface Message extends Record<string, unknown> {
  id?: number;
  created_at?: string;
  member_id: string;
  sender: 'crew' | 'member';
  /** The name shown with a message from the crew. */
  author?: string | null;
  body: string;
  /** When the other side opened it. */
  read_at?: string | null;
}

interface Kept extends Record<string, unknown> {
  key: string;
  value: Partial<Welcome>;
  updated_at?: string;
}
const messages = (request: Request) => table<Message>(request, 'messages', 'id');
const settings = (request: Request) => table<Kept>(request, 'settings', 'key');
const tidy = (text: unknown, max = 2000) =>
  String(text ?? '')
    .replace(/[\u0000-\u0009\u000b-\u001f]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);

export async function welcomeSetup(request: Request): Promise<Welcome> {
  if (!stored(request)) return { ...WELCOME };
  try {
    return { ...WELCOME, ...((await settings(request).one('inbox:welcome'))?.value ?? {}) };
  } catch (err) {
    console.error('welcome setting', err);
    return { ...WELCOME };
  }
}

export async function saveWelcome(request: Request, given: { on?: unknown; from?: unknown; body?: unknown }) {
  const welcome: Welcome = { on: given.on !== false, from: tidy(given.from, 60).replace(/\n/g, ' ') || WELCOME.from, body: tidy(given.body, 3000) };
  if (!welcome.body) return undefined;
  await settings(request).put({ key: 'inbox:welcome', value: welcome, updated_at: new Date().toISOString() });
  return welcome;
}

/** The welcome for someone who just made their account. {name} stays in it: see withName. */
export async function sendWelcome(request: Request, member: { id: string }) {
  const welcome = await welcomeSetup(request);
  if (!welcome.on || !welcome.body.trim()) return;
  await messages(request).add({ member_id: member.id, sender: 'crew', author: welcome.from, body: welcome.body });
}

/** A member's conversation, oldest first (the latest 300 messages of it). */
export async function threadOf(request: Request, memberId: string): Promise<Message[]> {
  if (!stored(request)) return [];
  return (await messages(request).all({ where: ['member_id', memberId], order: 'created_at', newestFirst: true, limit: 300 })).reverse();
}

export const unreadFrom = (thread: Message[], sender: Message['sender']) => thread.filter((m) => m.sender === sender && !m.read_at).length;

/** Marks what one side wrote as read by the other. */
export async function markRead(request: Request, memberId: string, sender: Message['sender']) {
  const now = new Date().toISOString();
  const db = getDB();
  if (db && !tryOut(request)) {
    const res = await db.from('messages').update({ read_at: now }).eq('member_id', memberId).eq('sender', sender).is('read_at', null);
    if (res.error) throw new Error(res.error.message);
    return;
  }
  for (const m of await threadOf(request, memberId)) if (m.sender === sender && !m.read_at) await messages(request).put({ ...m, read_at: now });
}

export async function postMessage(request: Request, memberId: string, sender: Message['sender'], text: unknown, author?: string | null) {
  const body = tidy(text);
  if (!body) return undefined;
  const message: Message = { member_id: memberId, sender, author: author ?? null, body };
  await messages(request).add(message);
  return { ...message, created_at: new Date().toISOString() };
}

/** For the admin: every conversation with its latest message, the newest first, and how many messages wait for an answer. */
export async function conversations(request: Request) {
  if (!stored(request)) return [];
  const rows = await messages(request).all({ order: 'created_at', newestFirst: true, limit: 1000 });
  const seen = new Map<string, { member_id: string; last: Message; unread: number; count: number }>();
  for (const m of rows) {
    const c = seen.get(m.member_id) ?? { member_id: m.member_id, last: m, unread: 0, count: 0 };
    c.count++;
    if (m.sender === 'member' && !m.read_at) c.unread++;
    seen.set(m.member_id, c);
  }
  // the ones that wait for an answer first
  return [...seen.values()].sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0));
}
