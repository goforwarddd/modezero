// Counting visits with Google Analytics 4, only after a yes.
//
// Nothing is loaded from Google and none of its cookies are set until the visitor says yes in the
// small card (Consent.astro). The answer is kept in this browser for half a year. "Cookies" in the
// footer, and under Settings in the dashboard, shows the card again to change it; a no after a yes
// switches the counting off and removes Google's cookies.
//
// What is sent: page views and what GA4 measures by itself (scrolls, clicks to other sites). No
// advertising features. On the dashboard and the login page the address is sent without what
// follows the "?", because an email address or a payment number can stand there.

const id = document.documentElement.dataset.ga;
const card = document.querySelector<HTMLElement>('#consent');
const KEY = 'mz-consent';
const KEEP = 180 * 24 * 3600 * 1000; // ask again after half a year
type Answer = { say: 'yes' | 'no'; at: number };

function read(): Answer | undefined {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) || 'null') as Answer | null;
    if (a && (a.say === 'yes' || a.say === 'no') && Date.now() - a.at < KEEP) return a;
  } catch {
    // a browser that keeps nothing: the question comes back on the next page
  }
  return undefined;
}
function write(say: Answer['say']) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ say, at: Date.now() }));
  } catch {
    // see above
  }
}

/* ── Google's tag ────────────────────────────────────────────────────────── */
type Tagged = Window & { dataLayer?: unknown[] } & Record<string, unknown>;
const w = window as unknown as Tagged;
// Google's tag reads what was pushed as the `arguments` of a call, so this cannot be an arrow function
function gtag(..._args: unknown[]) {
  // eslint-disable-next-line prefer-rest-params
  w.dataLayer!.push(arguments);
}
const priv = /^\/(account|login)(\/|$)/;
/** The address that is counted: without the part after "?" where that can say who someone is. */
const address = () => (priv.test(location.pathname) ? location.origin + location.pathname : location.href.split('#')[0]);
/** Where the visitor came from; a page of our own goes without its "?" for the same reason. */
function cameFrom() {
  try {
    const from = new URL(document.referrer);
    return from.origin === location.origin ? from.origin + from.pathname : document.referrer;
  } catch {
    return '';
  }
}

let started = false;
function start() {
  // only a real measurement ID loads anything (the click-through preview carries a stand-in word, so the card can be shown there)
  if (!id || started || !/^G-[A-Z0-9]+$/.test(id)) return;
  started = true;
  w[`ga-disable-${id}`] = false;
  w.dataLayer = w.dataLayer || [];
  // analytics only: everything for advertising stays off
  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
  gtag('js', new Date());
  gtag('config', id, {
    page_location: address(),
    page_referrer: cameFrom(),
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_expires: 395 * 24 * 3600, // thirteen months, not Google's two years
    cookie_flags: 'SameSite=Lax;Secure',
  });
  const tag = document.createElement('script');
  tag.async = true;
  tag.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.append(tag);
}

function stop() {
  if (!id) return;
  w[`ga-disable-${id}`] = true;
  if (started) gtag('consent', 'update', { analytics_storage: 'denied' });
  // let go of Google's cookies, on this address and on the domain above it
  const parts = location.hostname.split('.');
  const domains = ['', ...parts.map((_, i) => parts.slice(i).join('.')).filter((d) => d.includes('.'))];
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0].trim();
    if (name !== '_ga' && !name.startsWith('_ga_')) continue;
    for (const d of domains) document.cookie = `${name}=; Max-Age=0; Path=/${d ? `; Domain=.${d}` : ''}`;
  }
}

/* ── The card ────────────────────────────────────────────────────────────── */
if (id && card) {
  const title = card.querySelector<HTMLElement>('h2')!;
  const now = card.querySelector<HTMLElement>('[data-consent-now]')!;
  let opener: HTMLElement | null = null;

  const show = (asked: boolean) => {
    const a = read();
    now.hidden = !a;
    if (a) now.textContent = `You said ${a.say} on ${new Date(a.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}. You can change it here.`;
    card.hidden = false;
    if (asked) title.focus({ preventScroll: true });
  };

  card.addEventListener('click', (e) => {
    const say = (e.target as HTMLElement).closest<HTMLElement>('[data-consent]')?.dataset.consent;
    if (say !== 'yes' && say !== 'no') return;
    write(say);
    if (say === 'yes') start();
    else stop();
    card.hidden = true;
    opener?.focus({ preventScroll: true });
    opener = null;
  });

  // "Cookies" in the footer and under Settings
  document.addEventListener('click', (e) => {
    const link = (e.target as HTMLElement).closest<HTMLElement>('[data-consent-open]');
    if (!link) return;
    e.preventDefault();
    opener = link;
    show(true);
  });

  const answer = read();
  if (answer?.say === 'yes') start();
  else if (!answer) {
    // the question waits for the opening of the home page to finish, and never takes the focus by itself
    const body = document.body;
    const ask = () => setTimeout(() => !read() && show(false), 700);
    if (!body.classList.contains('home') || body.classList.contains('intro-done')) ask();
    else {
      const watch = new MutationObserver(() => {
        if (!body.classList.contains('intro-done')) return;
        watch.disconnect();
        ask();
      });
      watch.observe(body, { attributes: true, attributeFilter: ['class'] });
    }
  }
}

export {};
