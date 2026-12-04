// Sending email through Resend (secret RESEND_API_KEY), from CONTACT_FROM (website@modezero.nl).
// If modezero.nl is not verified in Resend yet, Resend refuses that sender; the mail is then sent
// again from Resend's own test sender, which only delivers to the address that owns the Resend account.

import { getEnv } from './env';

export interface Mail {
  to: string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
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
  let from = getEnv('CONTACT_FROM') ?? 'Mode Zero <website@modezero.nl>';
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

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** One plain layout for every email the site sends: black, chalk white, the wordmark as text. */
export function layout(heading: string, bodyHtml: string) {
  return `<!doctype html><html><body style="margin:0;background:#000;color:#F2EEE6;font-family:Futura,'Century Gothic','Helvetica Neue',Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#000"><tr><td align="center" style="padding:36px 20px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
<tr><td style="font-size:13px;letter-spacing:.32em;color:#F2EEE6;padding-bottom:28px">MODE ZERO</td></tr>
<tr><td style="font-size:26px;line-height:1.2;font-weight:300;color:#F2EEE6;padding-bottom:18px">${esc(heading)}</td></tr>
<tr><td style="font-size:16px;line-height:1.55;color:#F2EEE6">${bodyHtml}</td></tr>
<tr><td style="font-size:13px;line-height:1.5;color:#8d8a84;padding-top:32px;border-top:1px solid #2a2927">modezero.nl</td></tr>
</table></td></tr></table></body></html>`;
}
