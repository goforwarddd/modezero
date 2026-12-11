// The shop in the browser: the bag (kept in this browser, under "mz-bag"), the product page's
// size, amount and "Add to bag", and the way to Stripe's payment page.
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

const KEY = 'mz-bag';
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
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

const dialog = $<HTMLDialogElement>('#bag');
const opener = $<HTMLButtonElement>('[data-bag-open]');
const lines = $('[data-bag-lines]');
const say = $('[data-bag-say]');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function draw() {
  const list = bag();
  const count = list.reduce((n, l) => n + l.qty, 0);
  if (opener) {
    opener.hidden = count === 0;
    const c = $('[data-bag-count]', opener);
    if (c) c.textContent = String(count);
    opener.setAttribute('aria-label', count === 1 ? 'Your bag: 1 piece' : `Your bag: ${count} pieces`);
  }
  if (!dialog || !lines) return;
  lines.replaceChildren(
    ...list.map((l, i) => {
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
      words.append(el('p', 'bag-name', l.name), el('p', 'bag-size', [l.size ? `Size ${l.size}` : '', money(l.price)].filter(Boolean).join(', ')));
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
      const row = el('div', 'bag-row');
      row.append(qty, out);
      words.append(row);
      li.append(pic, words, el('p', 'bag-amount', money(l.qty * l.price)));
      return li;
    }),
  );
  const empty = $('[data-bag-empty]', dialog);
  const foot = $('[data-bag-foot]', dialog);
  const total = $('[data-bag-total]', dialog);
  if (empty) empty.hidden = list.length > 0;
  if (foot) foot.hidden = list.length === 0;
  if (total) total.textContent = money(list.reduce((sum, l) => sum + l.qty * l.price, 0));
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
opener?.addEventListener('click', open);
$('[data-bag-close]')?.addEventListener('click', () => dialog?.close());
// a click next to the sheet closes it
dialog?.addEventListener('click', (e) => e.target === dialog && dialog.close());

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

/* ── paying ── */
const pay = $<HTMLButtonElement>('[data-bag-pay]');
pay?.addEventListener('click', async () => {
  pay.disabled = true;
  if (say) say.textContent = 'Opening the payment page…';
  try {
    const res = await fetch('/api/shop/checkout/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lines: bag().map(({ id, size, qty }) => ({ id, size, qty })) }),
    });
    const answer = (await res.json()) as { ok: boolean; url?: string; message?: string };
    if (answer.ok && answer.url) {
      location.href = answer.url;
      return;
    }
    if (say) say.textContent = answer.message ?? 'That did not work. Try again.';
  } catch {
    if (say) say.textContent = 'No connection. Try again.';
  }
  pay.disabled = false;
});

// back from Stripe without paying: the bag opens again; after paying it is emptied
if (new URLSearchParams(location.search).get('bag') === 'open') {
  history.replaceState(null, '', location.pathname);
  draw();
  open();
}
if ($('[data-bag-clear]')) keep([]);
draw();
// the bag may change in another tab
addEventListener('storage', (e) => e.key === KEY && draw());
