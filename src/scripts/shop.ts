// The shop in the browser: the bag (kept in this browser, under "mz-bag"), a discount code
// ("mz-bag-code"), the product page's size, amount and "Add to bag", and the checkout page that
// sends the bag and where it goes to the site, which hands over to Stripe's payment page.
export {};

interface Line {
  id: string;
  slug: string;
  name: string;
  size: string;
  qty: number;
  price: number;
  picture: string;
  most: number;
}
interface Code {
  code: string;
  kind: 'percent' | 'amount';
  value: number;
  says: string;
}

const KEY = 'mz-bag';
const CODE = 'mz-bag-code';
const DETAILS = 'mz-checkout';
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
const money = (cents: number) => `€${(cents / 100).toLocaleString('en-GB', { minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;

function read(): Line[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((l) => l && typeof l.id === 'string' && Number(l.qty) > 0 && Number(l.price) >= 0) : [];
  } catch {
    return [];
  }
}
// a browser that keeps nothing (private mode with storage off) still gets a bag for this page
let fallback: Line[] | undefined;
const bag = () => fallback ?? read();
function keep(list: Line[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    fallback = list;
  }
  draw();
}

let codeHere: Code | undefined;
function code(): Code | undefined {
  if (codeHere) return codeHere;
  try {
    const c = JSON.parse(localStorage.getItem(CODE) ?? 'null');
    return c && typeof c.code === 'string' && (c.kind === 'percent' || c.kind === 'amount') && Number(c.value) > 0 ? c : undefined;
  } catch {
    return undefined;
  }
}
function keepCode(c: Code | undefined) {
  codeHere = c;
  try {
    if (c) localStorage.setItem(CODE, JSON.stringify(c));
    else localStorage.removeItem(CODE);
  } catch {
    /* it stays for this page */
  }
  draw();
}
/** What the bag comes to: its lines together, what a code takes off, and what is left to pay. */
function sums() {
  const list = bag();
  const sub = list.reduce((sum, l) => sum + l.qty * l.price, 0);
  const c = code();
  const off = c ? Math.min(sub, c.kind === 'percent' ? Math.round((sub * c.value) / 100) : c.value) : 0;
  return { list, sub, code: c, off, total: sub - off };
}

const dialog = $<HTMLDialogElement>('#bag');
const lines = $('[data-bag-lines]');
const say = $('[data-bag-say]');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function row(l: Line, i: number, change?: (i: number, by: number) => void) {
  const li = el('li', 'bag-line');
  const pic = el('a', 'bag-pic');
  pic.href = `/shop/${l.slug}/`;
  if (l.picture) {
    const img = el('img');
    img.src = l.picture;
    img.alt = '';
    pic.append(img);
  }
  const words = el('div', 'bag-words');
  words.append(el('p', 'bag-name', l.name), el('p', 'bag-size', [l.size ? `Size ${l.size}` : '', change ? money(l.price) : `${l.qty} × ${money(l.price)}`].filter(Boolean).join(', ')));
  if (change) {
    const qty = el('div', 'qty small');
    const less = el('button', '', '−');
    const more = el('button', '', '+');
    less.type = more.type = 'button';
    less.setAttribute('aria-label', `One less of ${l.name}`);
    more.setAttribute('aria-label', `One more of ${l.name}`);
    more.disabled = l.qty >= (l.most || 10);
    less.addEventListener('click', () => change(i, -1));
    more.addEventListener('click', () => change(i, 1));
    qty.append(less, el('span', '', String(l.qty)), more);
    const out = el('button', 'bag-out', 'Take out');
    out.type = 'button';
    out.addEventListener('click', () => change(i, -l.qty));
    const acts = el('div', 'bag-row');
    acts.append(qty, out);
    words.append(acts);
  }
  li.append(pic, words, el('p', 'bag-amount', money(l.qty * l.price)));
  return li;
}

function draw() {
  const { list, sub, code: c, off, total } = sums();
  const count = list.reduce((n, l) => n + l.qty, 0);
  // the bag in the bar at the top of every page (src/scripts/site.ts)
  dispatchEvent(new CustomEvent('mz-bag', { detail: count }));

  if (dialog && lines) {
    lines.replaceChildren(...list.map((l, i) => row(l, i, change)));
    const empty = $('[data-bag-empty]', dialog);
    const foot = $('[data-bag-foot]', dialog);
    if (empty) empty.hidden = list.length > 0;
    if (foot) foot.hidden = list.length === 0;
  }
  // the checkout page shows the same bag, without the buttons
  const summary = $('[data-checkout-lines]');
  if (summary) {
    summary.replaceChildren(...list.map((l, i) => row(l, i)));
    const cols = $('[data-checkout-cols]');
    const none = $('[data-checkout-empty]');
    if (cols) cols.hidden = list.length === 0;
    if (none) none.hidden = list.length > 0;
  }
  // the amounts, wherever they stand
  $$('[data-bag-sub]').forEach((p) => (p.hidden = !c));
  $$('[data-bag-off]').forEach((p) => (p.hidden = !c));
  $$('[data-bag-sub-amount]').forEach((n) => (n.textContent = money(sub)));
  $$('[data-bag-off-label]').forEach((n) => (n.textContent = c ? `Code ${c.code}, ${c.says}` : ''));
  $$('[data-bag-off-amount]').forEach((n) => (n.textContent = `−${money(off)}`));
  $$('[data-bag-total]').forEach((n) => (n.textContent = money(total)));
  const codeForm = $<HTMLFormElement>('[data-bag-code]');
  if (codeForm) codeForm.hidden = Boolean(c);
}

function change(i: number, by: number) {
  const list = bag();
  const l = list[i];
  if (!l) return;
  l.qty = Math.min(l.most || 10, l.qty + by);
  keep(list.filter((x) => x.qty > 0));
  if (say) say.textContent = '';
}

const open = () => dialog && !dialog.open && typeof dialog.showModal === 'function' && dialog.showModal();
$('[data-bag-close]')?.addEventListener('click', () => dialog?.close());
// a click next to the sheet closes it
dialog?.addEventListener('click', (e) => e.target === dialog && dialog.close());
// the bag in the bar opens the sheet where you are, on a page that has one
$('[data-bag-link]')?.addEventListener('click', (e) => {
  if (!dialog || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  open();
});

/* ── a discount code ── */
const codeForm = $<HTMLFormElement>('[data-bag-code]');
codeForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const field = codeForm.elements.namedItem('code') as HTMLInputElement;
  const typed = field.value.trim();
  if (!typed) return;
  if (say) say.textContent = 'Checking the code…';
  try {
    const res = await fetch('/api/shop/code/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: typed }) });
    const answer = (await res.json()) as { ok: boolean; message?: string } & Partial<Code>;
    if (answer.ok && answer.code && answer.kind && answer.value) {
      field.value = '';
      if (say) say.textContent = '';
      keepCode({ code: answer.code, kind: answer.kind, value: answer.value, says: answer.says ?? '' });
    } else if (say) say.textContent = answer.message ?? 'That code does not count.';
  } catch {
    if (say) say.textContent = 'No connection. Try again.';
  }
});
$('[data-bag-code-out]')?.addEventListener('click', () => {
  keepCode(undefined);
  if (say) say.textContent = '';
});

/* ── the product page ── */
const form = $<HTMLFormElement>('form[data-product]');
if (form) {
  const product = JSON.parse(form.dataset.product ?? '{}') as Omit<Line, 'size' | 'qty'>;
  const qty = $<HTMLInputElement>('input[name="qty"]', form);
  const told = $('[data-product-say]', form);
  form.querySelectorAll<HTMLButtonElement>('[data-qty]').forEach((b) =>
    b.addEventListener('click', () => {
      if (qty) qty.value = String(Math.min(product.most, Math.max(1, (Number(qty.value) || 1) + Number(b.dataset.qty))));
    }),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const size = String(new FormData(form).get('size') ?? '');
    const n = Math.min(product.most, Math.max(1, Math.floor(Number(qty?.value) || 1)));
    const list = bag();
    const same = list.find((l) => l.id === product.id && l.size === size);
    if (same) same.qty = Math.min(product.most, same.qty + n);
    else list.push({ ...product, size, qty: n });
    keep(list);
    if (told) told.textContent = 'In your bag.';
    open();
  });
}

/* ── the checkout page: who it is for and where it goes, then on to paying ── */
const checkout = $<HTMLFormElement>('form[data-checkout]');
if (checkout) {
  const told = $('[data-checkout-say]', checkout);
  const fields = ['email', 'country', 'name', 'line1', 'line2', 'postal', 'city', 'state'] as const;
  const field = (name: string) => checkout.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
  const details = () => Object.fromEntries(fields.map((f) => [f, field(f).value.trim()]));
  // what was typed stays while this tab is open, so coming back from the payment page costs no typing
  try {
    const kept = JSON.parse(sessionStorage.getItem(DETAILS) ?? '{}');
    fields.forEach((f) => typeof kept[f] === 'string' && !field(f).value && (field(f).value = kept[f]));
  } catch {
    /* nothing kept */
  }
  checkout.addEventListener('input', () => {
    try {
      sessionStorage.setItem(DETAILS, JSON.stringify(details()));
    } catch {
      /* not kept */
    }
  });
  checkout.addEventListener('submit', async (e) => {
    e.preventDefault();
    // the browser's own check first: it points at the field that is missing
    if (!checkout.checkValidity()) {
      checkout.reportValidity();
      return;
    }
    const button = $<HTMLButtonElement>('button[type=submit]', checkout);
    if (button) button.disabled = true;
    if (told) told.textContent = 'Opening the payment page…';
    try {
      const { list, code: c } = sums();
      const res = await fetch('/api/shop/checkout/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lines: list.map(({ id, size, qty }) => ({ id, size, qty })), code: c?.code ?? '', details: details() }),
      });
      const answer = (await res.json()) as { ok: boolean; url?: string; message?: string };
      if (answer.ok && answer.url) {
        location.href = answer.url;
        return;
      }
      if (told) told.textContent = answer.message ?? 'That did not work. Try again.';
    } catch {
      if (told) told.textContent = 'No connection. Try again.';
    }
    if (button) button.disabled = false;
  });
}

// asked for in the address (the bag in the bar on another page, "Change the bag" on the checkout page): the bag opens
if (new URLSearchParams(location.search).get('bag') === 'open') {
  history.replaceState(null, '', location.pathname);
  draw();
  open();
}
// after paying, the bag, the code and what was typed are emptied
if ($('[data-bag-clear]')) {
  try {
    sessionStorage.removeItem(DETAILS);
  } catch {
    /* nothing kept */
  }
  codeHere = undefined;
  try {
    localStorage.removeItem(CODE);
  } catch {
    /* nothing kept */
  }
  keep([]);
}
draw();
// the bag may change in another tab
addEventListener('storage', (e) => (e.key === KEY || e.key === CODE) && draw());
