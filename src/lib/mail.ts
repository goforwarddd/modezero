// Sending email through Resend (secret RESEND_API_KEY), from CONTACT_FROM (website@modezero.nl).
// If modezero.nl is not verified in Resend yet, Resend refuses that sender; the mail is then sent
// again from Resend's own test sender, which only delivers to the address that owns the Resend account.

import { emailShell, esc } from '~/data/emails';
import { getEnv } from './env';

export interface Mail {
  to: string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** "Name <address>", when it is not the site's usual sender. */
  from?: string;
}

const FALLBACK_FROM = 'Mode Zero website <onboarding@resend.dev>';

async function post(key: string, from: string, mail: Mail) {
  return fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from,
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
    }),
  }).catch(() => undefined);
}

export const mailConfigured = () => Boolean(getEnv('RESEND_API_KEY'));

/** Sends the mail; returns whether Resend accepted it. */
export async function sendMail(mail: Mail, label = 'mail'): Promise<boolean> {
  const key = getEnv('RESEND_API_KEY');
  if (!key) return false;
  let from = mail.from ?? getEnv('CONTACT_FROM') ?? 'Mode Zero <website@modezero.nl>';
  let res = await post(key, from, mail);
  if (res && res.status === 403) {
    const body = await res.text();
    if (!/not verified/i.test(body)) {
      console.error(label, res.status, body);
      return false;
    }
    console.warn(label, 'modezero.nl is not verified in Resend yet; sending from the Resend test sender');
    from = FALLBACK_FROM;
    res = await post(key, from, mail);
  }
  if (!res) return false;
  if (!res.ok) {
    console.error(label, res.status, await res.text().catch(() => ''));
    return false;
  }
  return true;
}

export { esc };

/** One look for every email the site sends (src/data/emails.ts). Pass the site's address to get the logo on top. */
export const layout = (heading: string, bodyHtml: string, origin?: string) => emailShell({ heading, body: bodyHtml, origin });
