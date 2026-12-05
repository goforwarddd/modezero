// The emails the site sends by itself, and how they look.
//
// Each one is an automation: something happens (the trigger) and an email goes out. The crew can
// change the subject, the sender, the heading, the message and the button of each one in /admin/.
// What stands here is how they start out.
//
// This file has no secrets and no server code in it, so the admin page can use the very same
// template in the browser to show an email while it is being written.

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

const CHALK = '#F2EEE6';
const QUIET = '#8d8a84';
const RULE = '#2a2927';
const FONT = "Jost,Futura,'Century Gothic','Avenir Next','Helvetica Neue',Arial,sans-serif";

export interface Shell {
  heading: string;
  /** The inside of the email, as HTML. */
  body: string;
  /** Where the site lives (https://modezero.nl), for the logo. Without it the name is set in letters. */
  origin?: string;
  button?: { label: string; href: string };
}

/**
 * One look for every email the site sends: the room with the lights off. Black, chalk white,
 * light lettering, the logo on top, square corners.
 */
export function emailShell({ heading, body, origin, button }: Shell) {
  const name = `<span style="font-size:13px;letter-spacing:.32em;color:${CHALK}">MODE ZERO</span>`;
  const logo = origin
    ? `<img src="${esc(origin)}/email/mode-zero-symbol.png" width="56" height="84" alt="Mode Zero" style="display:block;border:0;width:56px;height:84px;color:${CHALK};font-size:15px;letter-spacing:.2em">`
    : name;
  // the site's own typeface, for the mail programs that load one (Apple Mail does, Gmail falls back to the next in line)
  const face = origin ? `<style>@font-face{font-family:Jost;font-style:normal;font-weight:300 500;src:url(${esc(origin)}/email/jost.woff2) format('woff2')}</style>` : '';
  const cta = button?.label
    ? `<tr><td style="padding-top:26px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${CHALK}" style="background:${CHALK}"><a href="${esc(button.href)}" style="display:inline-block;padding:15px 28px;font-family:${FONT};font-size:16px;font-weight:500;line-height:1.2;color:#000000;text-decoration:none">${esc(button.label)}</a></td></tr></table></td></tr>`
    : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(heading)}</title>${face}</head>
<body style="margin:0;padding:0;background:#000000;color:${CHALK};font-family:${FONT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#000000" style="background:#000000"><tr><td align="center" style="padding:44px 22px 40px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
<tr><td style="padding-bottom:38px">${logo}</td></tr>
<tr><td style="font-family:${FONT};font-size:32px;line-height:1.12;font-weight:300;letter-spacing:-.01em;color:${CHALK};padding-bottom:20px">${esc(heading)}</td></tr>
<tr><td style="font-family:${FONT};font-size:17px;line-height:1.55;font-weight:300;color:${CHALK}">${body}</td></tr>
${cta}
<tr><td style="padding-top:44px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="border-top:1px solid ${RULE};padding-top:18px;font-family:${FONT};font-size:13px;line-height:1.6;color:${QUIET}">Kizomba made me do it<br>Mode Zero, Rotterdam<br><a href="https://modezero.nl" style="color:${QUIET};text-decoration:underline">modezero.nl</a></td></tr></table></td></tr>
</table></td></tr></table></body></html>`;
}

/** What the crew can change about one email. */
export interface EmailSetup {
  on: boolean;
  subject: string;
  heading: string;
  /** Plain text. An empty line starts a new paragraph. */
  message: string;
  /** The words on the button. Empty: no button. */
  button: string;
  fromName: string;
  /** Empty: the site's usual sender address. */
  fromEmail: string;
  /** Where an answer to the email goes. Empty: the site's contact address. */
  replyTo: string;
}

interface Automation {
  /** What has to happen. */
  trigger: string;
  /** What goes out, in a few words. */
  email: string;
  /** Who gets it. */
  to: string;
  /** Cannot be switched off: without it nobody can sign in. */
  always: boolean;
  /** Words that are filled in when the email is sent, with what each one becomes. */
  words: Record<string, string>;
  /** Where the button leads, as a path on the site. */
  link?: string;
  /** What the words become in the example shown in the admin. */
  sample: Record<string, string>;
  setup: EmailSetup;
}

const base = {
  on: true,
  button: '',
  fromName: 'Mode Zero',
  fromEmail: '',
  replyTo: '',
};

export const AUTOMATIONS = {
  code: {
    trigger: 'Someone asks to log in',
    email: 'The six digits',
    to: 'The person logging in',
    always: true,
    words: { '{code}': 'the six digits' },
    sample: { code: '482913' },
    setup: {
      ...base,
      subject: '{code} is your code for Mode Zero',
      heading: 'Come in',
      message: 'Type these six digits on the page where you asked for them. They work once, for ten minutes.\n\nDid you not ask for this? Then you can leave this email alone.',
    },
  },
  welcome: {
    trigger: 'Someone signs in for the first time',
    email: 'The welcome',
    to: 'The new member',
    always: false,
    words: { '{email}': 'their email address' },
    link: '/account/',
    sample: { email: 'alex@example.com' },
    setup: {
      ...base,
      subject: 'Welcome to Mode Zero',
      heading: 'Good to have you',
      message: "Your account is ready. In your dashboard you find Avi's lessons and everything that comes with them.\n\nSee you inside, and on the floor.",
      button: 'Go to your dashboard',
    },
  },
  paid: {
    trigger: 'Someone pays and gets access',
    email: 'You are in',
    to: 'The new subscriber',
    always: false,
    words: { '{name}': 'their first name', '{amount}': 'what they paid' },
    link: '/account/',
    sample: { name: 'Noor', amount: '€200', email: 'noor@example.com' },
    setup: {
      ...base,
      subject: 'You are in: Douceur by Avi',
      heading: 'You are in, {name}',
      message: 'Your payment of {amount} came in and your access is open: all the lessons, every new one as Avi films it, and the chat with Avi.\n\nYour invoice comes from Stripe in a separate email. You can change your payment method or stop any time from your dashboard.',
      button: 'Go to your lessons',
    },
  },
  failed: {
    trigger: 'A monthly payment does not go through',
    email: 'The payment reminder',
    to: 'The member',
    always: false,
    words: { '{name}': 'their first name', '{amount}': 'the amount' },
    link: '/account/#subscription',
    sample: { name: 'Noor', amount: '€45' },
    setup: {
      ...base,
      subject: 'Your payment for Mode Zero did not go through',
      heading: 'Your payment did not go through',
      message: 'Hi {name}, the {amount} for this month could not be collected. It happens: a new card, a limit, an empty account.\n\nWe try again in a few days. To be sure you keep your access, check your payment method in your dashboard.',
      button: 'Check your payment method',
    },
  },
  sale: {
    trigger: 'Someone pays and gets access',
    email: 'A note to the crew',
    to: 'The crew',
    always: false,
    words: { '{email}': 'who paid', '{amount}': 'what they paid' },
    link: '/admin/#sales',
    sample: { name: 'Noor', amount: '€200', email: 'noor@example.com' },
    setup: {
      ...base,
      subject: 'New subscriber: {email}',
      heading: 'Someone just got access',
      message: '{email} paid {amount} and is in.',
      button: 'Open the sales',
    },
  },
  answer: {
    trigger: "The crew writes in a member's inbox",
    email: 'You have a message',
    to: 'The member',
    always: false,
    words: { '{name}': 'their first name', '{from}': 'who wrote' },
    link: '/account/#inbox',
    sample: { name: 'Noor', from: 'Avi' },
    setup: {
      ...base,
      subject: 'A message from {from} is waiting for you',
      heading: 'You have a message',
      message: 'Hi {name}, {from} wrote to you. The message is in your inbox at Mode Zero.',
      button: 'Open your inbox',
    },
  },
  question: {
    trigger: 'A member writes in their inbox',
    email: 'A note to the crew',
    to: 'The crew',
    always: false,
    words: { '{name}': 'who wrote', '{email}': 'their email address' },
    link: '/admin/#inbox',
    sample: { name: 'Noor', email: 'noor@example.com' },
    setup: {
      ...base,
      subject: '{name} wrote in the inbox',
      heading: 'A member wrote',
      message: '{name} ({email}) wrote in their inbox. The message waits for an answer in the admin.',
      button: 'Open the inbox',
    },
  },
  crew: {
    trigger: 'Someone is added to the crew',
    email: 'The invitation',
    to: 'The new crew member',
    always: false,
    words: {
      '{name}': 'their name',
      '{role}': 'their role',
      '{by}': 'who added them',
    },
    link: '/admin/',
    sample: { name: 'Robin', role: 'crew', by: 'Alex Dancer' },
    setup: {
      ...base,
      subject: 'You are on the Mode Zero crew',
      heading: 'Welcome to the crew, {name}',
      message: '{by} added you to the Mode Zero admin as {role}.\n\nLog in with this email address. We send you six digits, there is no password.',
      button: 'Open the admin',
    },
  },
} satisfies Record<string, Automation>;

export type EmailKind = keyof typeof AUTOMATIONS;
export const EMAIL_KINDS = Object.keys(AUTOMATIONS) as EmailKind[];
export const isEmailKind = (v: unknown): v is EmailKind => typeof v === 'string' && v in AUTOMATIONS;

/** Emails the site also sends, with a fixed text. They are in the log, and shown in the admin as they are. */
export const FIXED = [
  {
    kind: 'booking',
    trigger: 'Someone asks to book Avi',
    steps: ['The request, to the crew', 'A confirmation, to the sender'],
  },
  {
    kind: 'waitlist',
    trigger: 'Someone joins the course waiting list',
    steps: ['Their address, to the crew'],
  },
] as const;

/** What a kind of email is called in the log. */
export const KIND_LABELS: Record<string, string> = {
  code: 'Login code',
  welcome: 'Welcome',
  crew: 'Crew invitation',
  paid: 'Access opened',
  failed: 'Payment reminder',
  sale: 'New sale',
  answer: 'New message',
  question: 'Member wrote',
  test: 'Test',
  booking: 'Booking request',
  'booking-confirmation': 'Booking confirmation',
  waitlist: 'Waiting list',
};

const fill = (text: string, vars: Record<string, string>) => text.replace(/\{(\w+)\}/g, (all, word: string) => vars[word] ?? all);

/** The email of an automation as it goes out: subject, HTML and a plain-text copy. */
export function renderEmail(kind: EmailKind, setup: EmailSetup, vars: Record<string, string>, origin = '') {
  const heading = fill(setup.heading, vars);
  const paragraphs = fill(setup.message, vars)
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const digits = kind === 'code' ? `<p style="margin:6px 0 26px;font-size:44px;line-height:1;font-weight:300;letter-spacing:.2em;color:${CHALK}">${esc(vars.code ?? '')}</p>` : '';
  const body = digits + paragraphs.map((p, i) => `<p style="margin:${i ? '14px' : '0'} 0 0">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const link = (AUTOMATIONS[kind] as Automation).link;
  const button = setup.button.trim() && link ? { label: fill(setup.button.trim(), vars), href: `${origin}${link}` } : undefined;
  return {
    subject: fill(setup.subject, vars),
    html: emailShell({ heading, body, origin, button }),
    text: [heading, kind === 'code' ? `Your code: ${vars.code}` : '', ...paragraphs, button ? `${button.label}: ${button.href}` : '', 'Mode Zero\nmodezero.nl']
      .filter(Boolean)
      .join('\n\n'),
  };
}
