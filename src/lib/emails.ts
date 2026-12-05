// Sending the site's own emails (src/data/emails.ts): with the crew's settings from /admin/, and
// with a line in the log for every email that goes out, as it went out. A login code is masked in
// the log. Lines older than 90 days are removed.
import { AUTOMATIONS, renderEmail, type EmailKind, type EmailSetup } from '~/data/emails';
import { getDB } from './db';
import { getEnv } from './env';
import { sendMail, type Mail } from './mail';
import { stored, table, tryOut } from './store';

interface Setting extends Record<string, unknown> {
  key: string;
  value: Partial<EmailSetup>;
  updated_at?: string;
}
export interface LogRow extends Record<string, unknown> {
  id?: number;
  created_at?: string;
  kind: string;
  to_email: string;
  subject: string;
  html: string;
  status: 'sent' | 'failed';
}

const KEEP_DAYS = 90;

/** The site's usual sender, split in a name and an address ("Mode Zero <website@modezero.nl>"). */
export function usualSender() {
  const from = getEnv('CONTACT_FROM') ?? 'Mode Zero <website@modezero.nl>';
  const m = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { name: m[1] || 'Mode Zero', email: m[2] } : { name: 'Mode Zero', email: from.trim() };
}
/** The part after the @ that the mail service accepts as a sender. */
export const senderDomain = () => usualSender().email.split('@')[1] ?? 'modezero.nl';
const contact = () => getEnv('CONTACT_TO') ?? 'info@modezero.nl';

/** An email as the crew set it up; whatever they left alone is how it started out. */
export async function emailSetup(request: Request, kind: EmailKind): Promise<EmailSetup> {
  const base: EmailSetup = {
    ...AUTOMATIONS[kind].setup,
    fromEmail: usualSender().email,
    replyTo: contact(),
  };
  if (!stored(request)) return base;
  let saved: Setting | undefined;
  try {
    saved = await table<Setting>(request, 'settings', 'key').one(`email:${kind}`);
  } catch (err) {
    // a login code must still go out when the settings cannot be read
    console.error('email settings', err);
  }
  const merged = { ...base, ...(saved?.value ?? {}) };
  if (!merged.fromEmail.endsWith(`@${senderDomain()}`)) merged.fromEmail = base.fromEmail;
  return AUTOMATIONS[kind].always ? { ...merged, on: true } : merged;
}

export async function saveEmailSetup(request: Request, kind: EmailKind, setup: EmailSetup) {
  await table<Setting>(request, 'settings', 'key').put({
    key: `email:${kind}`,
    value: setup,
    updated_at: new Date().toISOString(),
  });
}

const originOf = (request: Request) => new URL(request.url).origin;

async function log(request: Request, row: LogRow) {
  if (!stored(request)) return;
  try {
    await table<LogRow>(request, 'email_log', 'id').add(row);
    // now and then: let go of what is older than three months
    const db = getDB();
    if (db && !tryOut(request) && Math.random() < 0.05) {
      await db
        .from('email_log')
        .delete()
        .lt('created_at', new Date(Date.now() - KEEP_DAYS * 86400_000).toISOString());
    }
  } catch (err) {
    console.error('email log', err);
  }
}

/** Sends an email and writes it in the log. `kept` is what the log shows when that differs from what was sent. */
export async function sendLogged(request: Request, kind: string, mail: Mail, kept?: { subject: string; html: string }) {
  // on your own machine nothing is really sent; the log shows what would have gone out
  const sent = tryOut(request) ? true : await sendMail(mail, `email ${kind}`);
  await log(request, {
    kind,
    to_email: mail.to.join(', '),
    subject: kept?.subject ?? mail.subject,
    html: kept?.html ?? mail.html,
    status: sent ? 'sent' : 'failed',
  });
  return sent;
}

/** Sends the email of an automation with the crew's settings. Returns whether it went out. */
export async function sendAuto(request: Request, kind: EmailKind, to: string, vars: Record<string, string>, as: string = kind) {
  const setup = await emailSetup(request, kind);
  if (!setup.on && as === kind) return false;
  const origin = originOf(request);
  const mail = renderEmail(kind, setup, vars, origin);
  // the log keeps the email as sent, but never a working login code
  const kept = vars.code && as === kind ? renderEmail(kind, setup, { ...vars, code: '••••••' }, origin) : undefined;
  return sendLogged(
    request,
    as,
    {
      to: [to],
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      from: `${setup.fromName} <${setup.fromEmail}>`,
      replyTo: setup.replyTo || undefined,
    },
    kept,
  );
}

/** The latest emails, newest first, without their HTML. */
export async function emailLog(request: Request, limit = 200) {
  if (!stored(request)) return [];
  const db = getDB();
  if (db && !tryOut(request)) {
    const res = await db.from('email_log').select('id, created_at, kind, to_email, subject, status').order('created_at', { ascending: false }).limit(limit);
    if (res.error) throw new Error(res.error.message);
    return res.data as Omit<LogRow, 'html'>[];
  }
  return (
    await table<LogRow>(request, 'email_log', 'id').all({
      order: 'created_at',
      newestFirst: true,
      limit,
    })
  ).map(({ html: _html, ...row }) => row);
}

/** One email from the log, as it was sent. */
export const loggedEmail = (request: Request, id: number) => table<LogRow>(request, 'email_log', 'id').one(id);
