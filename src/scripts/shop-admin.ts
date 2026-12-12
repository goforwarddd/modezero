// The shop's admin page (/admin/shop/): the list of products, the form to add or change one (with
// its pictures, made smaller here in the browser before they are sent), and the orders.
export {};

interface Product {
  id: string;
  slug: string;
  name: string;
  price: number;
  description: string;
  details: string;
  sizes: string[];
  pictures: string[];
  status: 'hidden' | 'soon' | 'on';
  sample?: boolean;
}
interface Order {
  id: string;
  created_at?: string;
  paid_at?: string | null;
  status: 'paid' | 'sent';
  items: { name: string; size: string; qty: number; price: number }[];
  total: number;
  email?: string | null;
  name?: string | null;
  address?: Record<string, string> | null;
  code?: string | null;
  discount?: number;
}
interface Code {
  code: string;
  kind: 'percent' | 'amount';
  value: number;
  active: boolean;
  uses: number;
}

const root = document.querySelector<HTMLElement>('[data-shop-admin]');
const data = JSON.parse(document.getElementById('shop-data')?.textContent ?? '{}') as { products: Product[]; orders: Order[]; codes: Code[]; labels: Record<string, string>; demo: boolean };
let products = data.products ?? [];
let orders = data.orders ?? [];
let codes = data.codes ?? [];
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = root ?? document) => r.querySelector<T>(s);
const money = (cents: number) => `€${(cents / 100).toLocaleString('en-GB', { minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function act(label: string, run: (b: HTMLButtonElement) => void) {
  const b = el('button', '', label);
  b.type = 'button';
  b.addEventListener('click', () => run(b));
  return b;
}

async function ask(body: Record<string, unknown>): Promise<Record<string, any>> {
  try {
    const res = await fetch('/api/shop-admin/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return (await res.json()) as Record<string, any>;
  } catch {
    return { ok: false, message: 'No connection. Try again.' };
  }
}

/* ── tabs ── */
const tabs = [...(root?.querySelectorAll<HTMLAnchorElement>('[data-tab]') ?? [])];
function show(tab: string) {
  tabs.forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  root?.querySelectorAll<HTMLElement>('[data-pane]').forEach((pane) => (pane.hidden = pane.dataset.pane !== tab));
}
tabs.forEach((a) =>
  a.addEventListener('click', (e) => {
    e.preventDefault();
    history.replaceState(null, '', a.hash);
    show(a.dataset.tab!);
  }),
);
if (location.hash === '#orders') show('orders');
if (location.hash === '#codes') show('codes');

/* ── the list of products ── */
const list = $('[data-products]');
function drawProducts() {
  if (!list) return;
  list.replaceChildren(
    ...products.map((p, i) => {
      const li = el('li', 'sadm-row');
      const thumb = el('span', 'sadm-thumb');
      if (p.pictures[0]) {
        const img = el('img');
        img.src = p.pictures[0];
        img.alt = '';
        thumb.append(img);
      }
      const words = el('div');
      const name = el('p', '', p.name);
      const state = el('span', `sadm-state ${p.status}`, data.labels[p.status] ?? p.status);
      const sub = el('p', 'quiet', `${money(p.price)}${p.sizes.length ? `, sizes ${p.sizes.join(' ')}` : ''} `);
      sub.append(state);
      words.append(name, sub);
      const acts = el('div', 'sadm-acts');
      const up = act('Up', () => move(p.id, -1));
      const down = act('Down', () => move(p.id, 1));
      up.disabled = i === 0;
      down.disabled = i === products.length - 1;
      up.setAttribute('aria-label', `Move ${p.name} up`);
      down.setAttribute('aria-label', `Move ${p.name} down`);
      acts.append(
        act('Change', () => edit(p)),
        up,
        down,
        act('Remove', (b) => {
          // a second press removes: the first only asks
          if (b.dataset.sure) return void drop(p.id);
          b.dataset.sure = '1';
          b.textContent = 'Sure? Remove';
          setTimeout(() => {
            delete b.dataset.sure;
            b.textContent = 'Remove';
          }, 4000);
        }),
      );
      li.append(thumb, words, acts);
      return li;
    }),
  );
  const none = $('[data-no-products]');
  if (none) none.hidden = products.length > 0;
}
async function move(id: string, by: number) {
  const answer = await ask({ action: 'product-move', id, by });
  if (answer.products) products = answer.products;
  else if (answer.demo) {
    const at = products.findIndex((p) => p.id === id);
    const to = at + by;
    if (to >= 0 && to < products.length) [products[at], products[to]] = [products[to], products[at]];
  }
  drawProducts();
}
async function drop(id: string) {
  const answer = await ask({ action: 'product-drop', id });
  if (answer.products) products = answer.products;
  else if (answer.demo) products = products.filter((p) => p.id !== id);
  drawProducts();
}

/* ── the form ── */
const form = $<HTMLFormElement>('[data-edit]');
const say = $('[data-say]');
const pics = $('[data-pics]');
let editing: Product | undefined;
let pictures: string[] = [];
const field = <T extends HTMLElement = HTMLInputElement>(name: string) => form!.elements.namedItem(name) as unknown as T;

function drawPictures() {
  if (!pics) return;
  const items = pictures.map((src, i) => {
    const li = el('li');
    const img = el('img');
    img.src = src;
    img.alt = `Picture ${i + 1}`;
    const acts = el('div', 'sadm-acts');
    if (i > 0)
      acts.append(
        act('First', () => {
          pictures = [src, ...pictures.filter((p) => p !== src)];
          drawPictures();
        }),
      );
    acts.append(
      act('Remove', () => {
        pictures = pictures.filter((p) => p !== src);
        drawPictures();
      }),
    );
    li.append(img, acts);
    return li;
  });
  const add = el('li');
  const label = el('label', 'sadm-add', 'Add pictures');
  const input = el('input');
  input.type = 'file';
  input.accept = 'image/jpeg,image/png,image/webp';
  input.multiple = true;
  input.addEventListener('change', () => input.files && upload([...input.files]));
  label.append(input);
  add.append(label);
  pics.replaceChildren(...items, ...(pictures.length < 8 ? [add] : []));
}

// a photo straight from a phone is far larger than the shop needs: it is drawn again at most
// 1600 px on its long side and sent as WebP (JPEG where the browser cannot make WebP)
async function smaller(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const webp = canvas.toDataURL('image/webp', 0.86);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.88);
}
async function upload(files: File[]) {
  for (const file of files.slice(0, 8 - pictures.length)) {
    if (say) say.textContent = `Sending ${file.name}…`;
    let picture = '';
    try {
      picture = await smaller(file);
    } catch {
      if (say) say.textContent = `${file.name} is not a picture the shop can use.`;
      continue;
    }
    const answer = await ask({ action: 'picture-add', picture });
    if (answer.ok && answer.url) pictures.push(answer.url);
    // the demo keeps nothing: the picture shows here, from this browser only
    else if (answer.demo) pictures.push(picture);
    else {
      if (say) say.textContent = answer.message ?? 'That picture could not be kept.';
      drawPictures();
      return;
    }
    drawPictures();
  }
  if (say) say.textContent = '';
}

function edit(p?: Product) {
  if (!form) return;
  editing = p;
  pictures = [...(p?.pictures ?? [])];
  field('name').value = p?.name ?? '';
  field('price').value = p ? String(p.price / 100).replace('.', ',') : '';
  field<HTMLTextAreaElement>('description').value = p?.description ?? '';
  field<HTMLTextAreaElement>('details').value = p?.details ?? '';
  field('sizes').value = (p?.sizes ?? []).join(', ');
  field<HTMLSelectElement>('status').value = p?.status ?? 'hidden';
  const title = $('[data-edit-title]');
  if (title) title.textContent = p ? p.name : 'New product';
  if (say) say.textContent = '';
  drawPictures();
  form.hidden = false;
  form.scrollIntoView({ block: 'start', behavior: 'smooth' });
  field('name').focus({ preventScroll: true });
}
$('[data-new]')?.addEventListener('click', () => edit());
$('[data-cancel]')?.addEventListener('click', () => form && (form.hidden = true));
form?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (say) say.textContent = 'Saving…';
  const product = {
    id: editing?.id ?? '',
    name: field('name').value,
    price: field('price').value,
    description: field<HTMLTextAreaElement>('description').value,
    details: field<HTMLTextAreaElement>('details').value,
    sizes: field('sizes').value,
    status: field<HTMLSelectElement>('status').value,
    pictures,
  };
  const answer = await ask({ action: 'product-save', product });
  if (say) say.textContent = answer.message ?? '';
  if (answer.products) products = answer.products;
  if (answer.ok && !answer.demo) form.hidden = true;
  drawProducts();
});

/* ── the orders ── */
const orderList = $('[data-orders]');
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
function drawOrders() {
  if (!orderList) return;
  orderList.replaceChildren(
    ...orders.map((o) => {
      const li = el('li', 'sadm-order');
      const what = el('div');
      o.items.forEach((l) => what.append(el('p', '', `${l.qty} × ${l.name}${l.size ? `, size ${l.size}` : ''}`)));
      if (o.code) what.append(el('p', 'quiet', `Discount code ${o.code}: ${money(o.discount ?? 0)} off`));
      what.append(el('p', 'quiet', `${money(o.total)}, paid ${day(o.paid_at ?? o.created_at)}`));
      const who = el('div');
      const a = o.address ?? {};
      [o.name, a.line1, a.line2, [a.postal_code, a.city].filter(Boolean).join(' '), a.state, a.country, o.email].filter(Boolean).forEach((line) => who.append(el('p', '', String(line))));
      const acts = el('div', 'sadm-acts');
      const state = el('span', `sadm-state ${o.status === 'sent' ? '' : 'on'}`, o.status === 'sent' ? 'Sent' : 'To send');
      acts.append(
        state,
        act(o.status === 'sent' ? 'Not sent after all' : 'Mark as sent', async () => {
          const answer = await ask({ action: 'order-sent', id: o.id, sent: o.status !== 'sent' });
          if (answer.orders) orders = answer.orders;
          drawOrders();
        }),
      );
      li.append(what, who, acts);
      return li;
    }),
  );
  const none = $('[data-no-orders]');
  if (none) none.hidden = orders.length > 0;
  const count = $('[data-order-count]');
  const open = orders.filter((o) => o.status === 'paid').length;
  if (count) count.textContent = open ? `(${open} to send)` : '';
}

/* ── the discount codes ── */
const codeList = $('[data-codes]');
const codeForm = $<HTMLFormElement>('[data-code-form]');
const codeSay = $('[data-code-say]');
function drawCodes() {
  if (!codeList) return;
  codeList.replaceChildren(
    ...codes.map((c) => {
      const li = el('li', 'sadm-code');
      const words = el('div');
      const state = el('span', `sadm-state ${c.active ? 'on' : ''}`, c.active ? 'On' : 'Off');
      const sub = el('p', 'quiet', `${c.kind === 'percent' ? `${c.value}% off` : `${money(c.value)} off`}, used ${c.uses} ${c.uses === 1 ? 'time' : 'times'} `);
      sub.append(state);
      words.append(el('p', '', c.code), sub);
      const acts = el('div', 'sadm-acts');
      acts.append(
        act(c.active ? 'Switch off' : 'Switch on', async () => {
          const answer = await ask({ action: 'code-switch', code: c.code, active: !c.active });
          if (answer.codes) codes = answer.codes;
          else if (answer.demo) c.active = !c.active;
          drawCodes();
        }),
        act('Remove', async () => {
          const answer = await ask({ action: 'code-drop', code: c.code });
          if (answer.codes) codes = answer.codes;
          else if (answer.demo) codes = codes.filter((x) => x !== c);
          drawCodes();
        }),
      );
      li.append(words, acts);
      return li;
    }),
  );
  const none = $('[data-no-codes]');
  if (none) none.hidden = codes.length > 0;
}
codeForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const get = (name: string) => (codeForm.elements.namedItem(name) as HTMLInputElement).value;
  const answer = await ask({ action: 'code-save', code: { code: get('code'), kind: get('kind'), value: get('value') } });
  if (codeSay) codeSay.textContent = answer.message ?? '';
  if (answer.codes) {
    codes = answer.codes;
    codeForm.reset();
  }
  drawCodes();
});

drawProducts();
drawOrders();
drawCodes();
