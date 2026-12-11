// Member accounts: sign in with six digits sent by email. No passwords.
//
// The Worker makes and checks the codes itself and sends them through Resend, in the site's own
// look. A first sign-in with an email address makes the account. Codes and sessions are kept in
// the database as one-way fingerprints only (supabase/migrations/…_modezero_members.sql).
//
// Until the database is connected there are no accounts, and the login page says so.
// For trying it out on your own machine: MEMBERS_MOCK=1 keeps everything in memory and puts the
// code in the answer and the log. It only ever works on 127.0.0.1 or localhost.
import { getDB, must } from './db';
import { sendAuto } from './emails';
import { sendWelcome } from './inbox';
import { local, tryOut } from './store';

export interface Member {
  id: string;
  email: string;
  name: string | null;
  /** A small square picture as a data address (made in the browser, at most 256 pixels wide). */
  avatar: string | null;
  created_at: string;
  /** True for the sample member behind the "Go in" button: looks signed in, saves nothing. */
  demo?: boolean;
}

const COOKIE = 'mz_member';
const DEMO_COOKIE = 'mz_demo';
/** The demo's cookie, for parts of the site that show examples to someone looking around (the shop). */
export const DEMO_COOKIE_NAME = DEMO_COOKIE;
const CODE_MINUTES = 10;
const TRIES = 5; // guesses per code
const CODES_PER_QUARTER = 4; // codes per address per 15 minutes
const CODES_PER_DAY = 12; // codes per address per 24 hours: what is left of a guessing game is 60 guesses a day in a million
const ASKS_PER_QUARTER = 12; // code requests per visitor per 15 minutes
const CODES_PER_HOUR = 300; // codes for everyone together per hour: a brake on a flood of emails in the site's name
const SESSION_DAYS = 30;

const mocked = tryOut;
/** Whether accounts can be used at all right now. */
export const membersReady = (request: Request) => Boolean(getDB()) || mocked(request);

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const fingerprint = async (text: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const ahead = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const past = (iso: string) => Date.parse(iso) <= Date.now();
/** Compares two strings without stopping at the first difference. */
const same = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
/** Six digits, each as likely as the next. */
function digits() {
  const pick = new Uint32Array(1);
  // 4,294,000,000 is the largest multiple of a million that fits: numbers above it would favour the low codes
  do crypto.getRandomValues(pick);
  while (pick[0] >= 4_294_000_000);
  return String(pick[0] % 1_000_000).padStart(6, '0');
}
const visitor = (request: Request) => fingerprint(`mz-members:${new Date().toISOString().slice(0, 10)}:${request.headers.get('cf-connecting-ip') ?? 'local'}`);

/** A member as the crew sees one in the admin list (without the picture, to keep that page light). */
export type Listed = Omit<Member, 'avatar'> & { last_login?: string | null };

interface CodeRow {
  id: number;
  email: string;
  code_hash: string;
  expires_at: string;
  tries: number;
  sender: string;
  created_at: string;
}

/* ── Where it is kept: the database, or memory for a try-out on your own machine ─────────────── */
const memory = { codes: [] as CodeRow[], made: 0, members: [] as Member[], sessions: new Map<string, { member: string; expires_at: string }>() };

const store = (request: Request) => {
  const db = getDB();
  if (!db || mocked(request)) {
    return {
      async asked(field: 'email' | 'sender', value: string, minutes: number) {
        return memory.codes.filter((c) => c[field] === value && c.created_at >= ago(minutes)).length;
      },
      async askedAll(minutes: number) {
        return memory.codes.filter((c) => c.created_at >= ago(minutes)).length;
      },
      async saveCode(row: Omit<CodeRow, 'id' | 'tries' | 'created_at'>) {
        memory.codes.push({ ...row, id: ++memory.made, tries: 0, created_at: new Date().toISOString() });
        return memory.made;
      },
      async dropCode(id: number) {
        memory.codes = memory.codes.filter((c) => c.id !== id);
      },
      async sweep() {
        memory.codes = memory.codes.filter((c) => c.created_at >= ago(2 * 24 * 60));
      },
      async latestCode(email: string) {
        // a copy, as the database gives one: the count is only taken through claimTry
        const row = memory.codes.filter((c) => c.email === email).at(-1);
        return row && { ...row };
      },
      async claimTry(row: CodeRow) {
        const kept = memory.codes.find((c) => c.id === row.id);
        if (!kept || kept.tries !== row.tries) return false;
        kept.tries += 1;
        return true;
      },
      async dropCodes(email: string) {
        memory.codes = memory.codes.filter((c) => c.email !== email);
      },
      async known(email: string) {
        return memory.members.some((x) => x.email === email);
      },
      async byId(id: string) {
        return memory.members.find((x) => x.id === id);
      },
      async everyone() {
        return [...memory.members].reverse().map(({ avatar: _picture, ...m }) => m) as Listed[];
      },
      async member(email: string) {
        let m = memory.members.find((x) => x.email === email);
        if (!m) memory.members.push((m = { id: crypto.randomUUID(), email, name: null, avatar: null, created_at: new Date().toISOString() }));
        return m;
      },
      async saveProfile(id: string, changes: { name?: string | null; avatar?: string | null }) {
        Object.assign(memory.members.find((x) => x.id === id) ?? {}, changes);
      },
      async saveSession(token_hash: string, member: string, expires_at: string) {
        memory.sessions.set(token_hash, { member, expires_at });
      },
      async bySession(token_hash: string) {
        const s = memory.sessions.get(token_hash);
        return s && !past(s.expires_at) ? memory.members.find((m) => m.id === s.member) : undefined;
      },
      async dropSession(token_hash: string) {
        memory.sessions.delete(token_hash);
      },
    };
  }
  return {
    async asked(field: 'email' | 'sender', value: string, minutes: number) {
      const res = await db.from('member_codes').select('id', { count: 'exact', head: true }).eq(field, value).gte('created_at', ago(minutes));
      if (res.error) throw new Error(res.error.message);
      return res.count ?? 0;
    },
    async askedAll(minutes: number) {
      const res = await db.from('member_codes').select('id', { count: 'exact', head: true }).gte('created_at', ago(minutes));
      if (res.error) throw new Error(res.error.message);
      return res.count ?? 0;
    },
    async saveCode(row: Omit<CodeRow, 'id' | 'tries' | 'created_at'>) {
      return (must(await db.from('member_codes').insert(row).select('id').single()) as { id: number }).id;
    },
    async dropCode(id: number) {
      must(await db.from('member_codes').delete().eq('id', id));
    },
    /** Codes nobody used are let go of after two days (the count per day needs one of them). */
    async sweep() {
      must(await db.from('member_codes').delete().lt('created_at', ago(2 * 24 * 60)));
      // and of sessions that ended
      must(await db.from('member_sessions').delete().lt('expires_at', new Date().toISOString()));
    },
    async latestCode(email: string) {
      return must(await db.from('member_codes').select('*').eq('email', email).order('created_at', { ascending: false }).limit(1).maybeSingle()) as CodeRow | null;
    },
    /** Takes one of the code's guesses. Only one request can take each: the row changes only while it still says what we read. */
    async claimTry(row: CodeRow) {
      const taken = must(await db.from('member_codes').update({ tries: row.tries + 1 }).eq('id', row.id).eq('tries', row.tries).select('id')) as { id: number }[];
      return taken.length === 1;
    },
    async dropCodes(email: string) {
      must(await db.from('member_codes').delete().eq('email', email));
    },
    async byId(id: string) {
      return (must(await db.from('members').select('id, email, name, avatar, created_at').eq('id', id).maybeSingle()) as Member | null) ?? undefined;
    },
    async known(email: string) {
      const res = await db.from('members').select('id', { count: 'exact', head: true }).eq('email', email);
      if (res.error) throw new Error(res.error.message);
      return (res.count ?? 0) > 0;
    },
    async everyone() {
      return must(await db.from('members').select('id, email, name, created_at, last_login').order('created_at', { ascending: false }).limit(2000)) as Listed[];
    },
    async member(email: string) {
      return must(await db.from('members').upsert({ email, last_login: new Date().toISOString() }, { onConflict: 'email' }).select('id, email, name, avatar, created_at').single()) as Member;
    },
    async saveProfile(id: string, changes: { name?: string | null; avatar?: string | null }) {
      must(await db.from('members').update(changes).eq('id', id));
    },
    async saveSession(token_hash: string, member: string, expires_at: string) {
      must(await db.from('member_sessions').insert({ token_hash, member_id: member, expires_at }));
    },
    async bySession(token_hash: string) {
      const row = must(
        await db.from('member_sessions').select('expires_at, members(id, email, name, avatar, created_at)').eq('token_hash', token_hash).maybeSingle(),
      ) as { expires_at: string; members: Member | Member[] | null } | null;
      if (!row || past(row.expires_at)) return undefined;
      return (Array.isArray(row.members) ? row.members[0] : row.members) ?? undefined;
    },
    async dropSession(token_hash: string) {
      must(await db.from('member_sessions').delete().eq('token_hash', token_hash));
    },
  };
};

/* ── Step one: send the code ─────────────────────────────────────────────────────────────────── */
export type Answer = { ok: boolean; message: string; status?: number; code?: string };

export async function sendCode(request: Request, email: string): Promise<Answer> {
  if (!membersReady(request)) return { ok: false, status: 503, message: 'Accounts are not open yet. They open together with the online course.' };
  const s = store(request);
  const sender = await visitor(request);
  // which brake is on, if any; `more` is 1 when the code that was just made is already in the count
  const brake = async (more: 0 | 1): Promise<Answer | undefined> => {
    const [quarter, day, mine, all] = await Promise.all([s.asked('email', email, 15), s.asked('email', email, 24 * 60), s.asked('sender', sender, 15), s.askedAll(60)]);
    if (day >= CODES_PER_DAY + more) return { ok: false, status: 429, message: 'That is a lot of codes for one day. Please try again tomorrow.' };
    if (quarter >= CODES_PER_QUARTER + more || mine >= ASKS_PER_QUARTER + more) return { ok: false, status: 429, message: 'That is a lot of codes. Please wait a quarter of an hour and try again.' };
    if (all >= CODES_PER_HOUR + more) return { ok: false, status: 429, message: 'It is busy at the door. Please try again in a little while.' };
    return undefined;
  };
  const held = await brake(0);
  if (held) return held;
  if (Math.random() < 0.05) await s.sweep().catch((err) => console.error('old codes', err));

  const code = digits();
  const made = await s.saveCode({ email, code_hash: await fingerprint(`${email}:${code}`), expires_at: ahead(CODE_MINUTES), sender });
  // requests sent at the same moment all pass the first look, so look again now that this one counts
  const late = await brake(1);
  if (late) {
    await s.dropCode(made);
    return late;
  }

  // through the automation "someone asks to log in", so the crew's own wording goes out and it is logged
  const sent = await sendAuto(request, 'code', email, { code });
  if (mocked(request)) {
    console.log(`[members] try-out code for ${email}: ${code}`);
    return { ok: true, message: 'Your code is on its way.', code };
  }
  if (!sent) return { ok: false, status: 502, message: 'We could not send the email. Please try again in a moment.' };
  return { ok: true, message: 'Your code is on its way.' };
}

/* ── Step two: check the code and open a session ─────────────────────────────────────────────── */
export async function checkCode(request: Request, email: string, code: string): Promise<Answer & { cookie?: string }> {
  if (!membersReady(request)) return { ok: false, status: 503, message: 'Accounts are not open yet.' };
  const s = store(request);
  const row = await s.latestCode(email);
  const stale = { ok: false, status: 400, message: 'That code no longer works. Ask for a new one.' };
  if (!row || past(row.expires_at) || row.tries >= TRIES) return stale;
  // Every guess is counted before it is looked at, and only one request can take each count. So
  // guesses sent all at the same moment get five looks together, the same as guesses sent one by one.
  if (!(await s.claimTry(row))) return { ok: false, status: 429, message: 'That went a little fast. Try once more.' };
  if (!same(row.code_hash, await fingerprint(`${email}:${code}`))) {
    return row.tries + 1 >= TRIES ? stale : { ok: false, status: 400, message: 'Those are not the right digits. Have another look.' };
  }
  await s.dropCodes(email);
  const first = !(await s.known(email));
  const member = await s.member(email);
  // a first sign-in makes the account, and the welcome email goes out (when the crew has it switched on)
  if (first) await sendAuto(request, 'welcome', email, { email }).catch((err) => console.error('welcome email', err));
  // and a welcome waits in their inbox
  if (first) await sendWelcome(request, member).catch((err) => console.error('welcome message', err));
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await s.saveSession(await fingerprint(token), member.id, ahead(SESSION_DAYS * 24 * 60));
  const secure = local(request) ? '' : ' Secure;';
  return { ok: true, message: 'Welcome in.', cookie: `${COOKIE}=${token}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}` };
}

const tokenOf = (request: Request) => (request.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})`))?.[1];

/** The member who is signed in on this request, if any. */
export async function memberOf(request: Request): Promise<Member | undefined> {
  const token = tokenOf(request);
  if (!token || !membersReady(request)) return undefined;
  try {
    return await store(request).bySession(await fingerprint(token));
  } catch (err) {
    console.error('member session', err);
    return undefined;
  }
}

/* ── The demo member: for showing the dashboard around without an account ───────────────────── */
const SAMPLE: Member = { id: 'demo', email: 'you@example.com', name: 'Alex Dancer', avatar: null, created_at: '2026-12-01T12:00:00Z', demo: true };
export const demoCookie = `${DEMO_COOKIE}=1; Path=/; HttpOnly; SameSite=Lax`;

/** Who is looking at the dashboard: the member who is signed in, or the sample member when the demo is on. */
export async function viewerOf(request: Request, demoAllowed: boolean): Promise<Member | undefined> {
  const member = await memberOf(request);
  if (member) return member;
  return demoAllowed && new RegExp(`(?:^|;\\s*)${DEMO_COOKIE}=1`).test(request.headers.get('cookie') ?? '') ? SAMPLE : undefined;
}

/**
 * Does this visitor carry a member's cookie? Not checked against the database, so it is for wording
 * only ("Go to your lessons" in place of "Join the course"): the account page does the real check.
 */
export const seemsSignedIn = (request: Request, demoAllowed: boolean): boolean => {
  const cookie = request.headers.get('cookie') ?? '';
  return new RegExp(`(?:^|;\\s*)${COOKIE}=[^;]`).test(cookie) || (demoAllowed && new RegExp(`(?:^|;\\s*)${DEMO_COOKIE}=1`).test(cookie));
};

/** Saves a member's own name and picture. */
export async function saveProfile(request: Request, member: Member, input: { name?: string; avatar?: string }): Promise<Answer> {
  if (member.demo) return { ok: false, status: 403, message: 'This is the demo. Make your own account to save your details.' };
  const changes: { name?: string | null; avatar?: string | null } = {};
  if (input.name !== undefined) changes.name = input.name.trim().slice(0, 80) || null;
  if (input.avatar !== undefined) {
    if (input.avatar === '') changes.avatar = null;
    else if (/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(input.avatar) && input.avatar.length <= 90_000) changes.avatar = input.avatar;
    else return { ok: false, status: 400, message: 'That picture could not be used. Try another one.' };
  }
  await store(request).saveProfile(member.id, changes);
  return { ok: true, message: 'Saved.' };
}

/** One member by their id (for what Stripe tells us about them). */
export const memberById = (request: Request, id: string): Promise<Member | undefined> => (membersReady(request) ? store(request).byId(id) : Promise.resolve(undefined));

/** Everyone who has an account, newest first: for the crew in /admin/. */
export const allMembers = (request: Request): Promise<Listed[]> => (membersReady(request) ? store(request).everyone() : Promise.resolve([]));

/** Ends the session; returns the header that clears the cookie. */
export async function signOut(request: Request) {
  const token = tokenOf(request);
  if (token && membersReady(request)) await store(request).dropSession(await fingerprint(token)).catch((err) => console.error('sign out', err));
  return [`${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`, `${DEMO_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`];
}

export const cleanEmail = (value: unknown) => {
  const email = String(value ?? '').trim().toLowerCase().slice(0, 200);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined;
};
