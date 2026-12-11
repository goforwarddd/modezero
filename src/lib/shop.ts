// The shop: products the crew adds in the admin, their pictures, the bag's checkout at Stripe and
// the orders that follow.
//   products   table shop_products (in memory on a try-out server)
//   pictures   Supabase Storage, bucket "shop", served by /api/shop-picture/ from our own address
//   checkout   one Stripe Checkout per bag: Stripe asks for the address and takes the payment
//   orders     table shop_orders: a row when the checkout starts, an order once it is paid
// Who makes and sends the pieces is not part of this: an order shows in the admin, and an email
// goes to the crew.
import { SAMPLES, shop as setup } from '~/data/shop';
import { course } from '~/data/teaching';
import { getDB } from './db';
import { getEnv } from './env';
import { mailConfigured, sendMail, esc, layout } from './mail';
import { media, srcset } from './media';
import { DEMO_COOKIE_NAME } from './members';
import { stored, table, tryOut } from './store';
import { stripe, stripeReady, type Obj } from './stripe';

export type Status = 'hidden' | 'soon' | 'on';
export const STATUS: Record<Status, string> = { hidden: 'Hidden', soon: 'Coming soon', on: 'For sale' };
export const isStatus = (v: unknown): v is Status => v === 'hidden' || v === 'soon' || v === 'on';

export interface Product extends Record<string, unknown> {
  id: string;
  slug: string;
  name: string;
  /** In cents, btw included. */
  price: number;
  description: string;
  details: string;
  sizes: string[];
  /** Addresses of the pictures, the first is the one the shop shows. */
  pictures: string[];
  status: Status;
  sort: number;
  created_at?: string;
  /** An example product: shown around, never sold. */
  sample?: boolean;
}
export interface Line {
  id: string;
  name: string;
  size: string;
  qty: number;
  price: number;
}
export interface Order extends Record<string, unknown> {
  id: string;
  created_at?: string;
  status: 'open' | 'paid' | 'sent';
  items: Line[];
  total: number;
  shipping: number;
  email?: string | null;
  name?: string | null;
  address?: Obj | null;
  paid_at?: string | null;
  sent_at?: string | null;
}

export const money = (cents: number) => {
  const whole = cents % 100 === 0;
  return `€${(cents / 100).toLocaleString('en-GB', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
};

const productsOf = (request: Request) => table<Product>(request, 'shop_products', 'id');
const ordersOf = (request: Request) => table<Order>(request, 'shop_orders', 'id');

const demoVisitor = (request: Request) => course.demo && new RegExp(`(?:^|;\\s*)${DEMO_COOKIE_NAME}=1`).test(request.headers.get('cookie') ?? '');

/** The example products, with their pictures from the site's own media. */
export function samples(): Product[] {
  return SAMPLES.map((s, i) => ({
    ...s,
    sizes: [...s.sizes],
    pictures: s.pictures.flatMap((key) => {
      const entry = media(key);
      return entry ? [srcset(entry).largest] : [];
    }),
    status: s.status as Status,
    sort: i,
    sample: true,
  }));
}

const tidy = (row: Product): Product => ({
  ...row,
  sizes: Array.isArray(row.sizes) ? row.sizes.map(String) : [],
  pictures: Array.isArray(row.pictures) ? row.pictures.map(String) : [],
  status: isStatus(row.status) ? row.status : 'hidden',
  price: Number(row.price) || 0,
  sort: Number(row.sort) || 0,
});

/** Every product, in the order the crew gave them. For the admin. */
export async function allProducts(request: Request): Promise<Product[]> {
  if (!stored(request)) return [];
  const rows = (await productsOf(request).all({ order: 'created_at' })).map(tidy);
  return rows.sort((a, b) => a.sort - b.sort);
}

/**
 * What the shop shows: the products that are for sale or coming soon. While there are none, someone
 * looking around in the demo (and a try-out server) gets the example products.
 */
export async function shopProducts(request: Request): Promise<Product[]> {
  let real: Product[] = [];
  try {
    real = (await allProducts(request)).filter((p) => p.status !== 'hidden');
  } catch (err) {
    console.error('shop products', err);
  }
  if (real.length) return real;
  return demoVisitor(request) || (tryOut(request) && getEnv('SHOP_SAMPLES') === '1') ? samples() : [];
}

export const productBySlug = async (request: Request, slug: string) => (await shopProducts(request)).find((p) => p.slug === slug);

// whether the menu shows "Shop": asked on every page, so the answer is kept for a minute
let open: { at: number; yes: boolean } | undefined;
export async function shopOpen(request: Request): Promise<boolean> {
  if (demoVisitor(request) || tryOut(request)) return (await shopProducts(request)).length > 0;
  if (open && Date.now() - open.at < 60_000) return open.yes;
  const yes = (await shopProducts(request)).length > 0;
  open = { at: Date.now(), yes };
  return yes;
}

/* ── The admin's side: products ──────────────────────────────────────────────────────────────── */
const slugOf = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ø/g, 'o')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
const line = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .trim()
    .slice(0, max);
const text = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u0009\u000b-\u001f]/g, '')
    .replace(/\r/g, '')
    .trim()
    .slice(0, max);
const PICTURE = /^\/api\/shop-picture\/\?p=[\w-]{8,40}\.(webp|jpg|png)$/;

export type Saved = { ok: true; product: Product } | { ok: false; message: string };

export async function saveProduct(request: Request, input: Obj): Promise<Saved> {
  if (!stored(request)) return { ok: false, message: 'There is no database connected yet.' };
  const name = line(input.name, 80);
  if (!name) return { ok: false, message: 'Give the product a name.' };
  const euro = String(input.price ?? '').replace(',', '.').replace(/[^\d.]/g, '');
  const price = Math.round(Number(euro) * 100);
  if (!euro || !Number.isFinite(price) || price < 50 || price > 500_000) return { ok: false, message: 'Give a price in euros, for example 30 or 29,95.' };
  const status: Status = isStatus(input.status) ? input.status : 'hidden';
  const sizes = [...new Set((Array.isArray(input.sizes) ? input.sizes : String(input.sizes ?? '').split(/[,\n]/)).map((s: unknown) => line(s, 12)).filter(Boolean))].slice(0, 12);
  const pictures = (Array.isArray(input.pictures) ? input.pictures : []).map(String).filter((p: string) => PICTURE.test(p)).slice(0, 8);
  if (status !== 'hidden' && !pictures.length) return { ok: false, message: 'Add a picture before the product goes on the shop.' };

  const all = await allProducts(request);
  const id = line(input.id, 40);
  const before = id ? all.find((p) => p.id === id) : undefined;
  if (id && !before) return { ok: false, message: 'That product is gone. Load the page again.' };
  // the address keeps the name it was made with, so a link that was shared keeps working
  let slug = before?.slug ?? (slugOf(name) || 'product');
  if (!before) for (let n = 2; all.some((p) => p.slug === slug); n++) slug = `${slugOf(name) || 'product'}-${n}`;
  const product: Product = {
    id: before?.id ?? `p_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
    slug,
    name,
    price,
    description: text(input.description, 1200),
    details: text(input.details, 600).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8).join('\n'),
    sizes,
    pictures,
    status,
    sort: before?.sort ?? (all.length ? Math.max(...all.map((p) => p.sort)) + 1 : 0),
  };
  await productsOf(request).put(product);
  // pictures that were taken off this product are thrown away
  for (const gone of (before?.pictures ?? []).filter((p) => !pictures.includes(p))) await dropPicture(request, gone).catch(() => {});
  open = undefined;
  return { ok: true, product };
}

export async function dropProduct(request: Request, id: string) {
  const product = await productsOf(request).one(id);
  if (!product) return false;
  await productsOf(request).drop(id);
  for (const p of tidy(product).pictures) await dropPicture(request, p).catch(() => {});
  open = undefined;
  return true;
}

/** A product moves one place up or down in the shop. */
export async function moveProduct(request: Request, id: string, by: -1 | 1) {
  const all = await allProducts(request);
  const at = all.findIndex((p) => p.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= all.length) return;
  [all[at], all[to]] = [all[to], all[at]];
  for (const [i, p] of all.entries()) if (p.sort !== i) await productsOf(request).put({ ...p, sort: i });
}

/* ── Pictures ────────────────────────────────────────────────────────────────────────────────── */
const BUCKET = 'shop';
const TYPES: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
const tryOutPictures = new Map<string, { type: string; bytes: Uint8Array }>();
const fileOf = (address: string) => address.match(/\?p=([\w-]{8,40}\.(?:webp|jpg|png))$/)?.[1];

/** Keeps a picture the admin sent (made smaller in the browser first) and gives its address on the site. */
export async function savePicture(request: Request, dataUrl: unknown): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const m = String(dataUrl ?? '').match(/^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return { ok: false, message: 'That is not a picture the shop can use. Take a JPG, PNG or WebP.' };
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (bytes.length > 3 * 1024 * 1024) return { ok: false, message: 'That picture is too large.' };
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const file = `${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}.${ext}`;
  const db = getDB();
  if (!db || tryOut(request)) {
    if (!tryOut(request)) return { ok: false, message: 'There is no database connected yet.' };
    tryOutPictures.set(file, { type: TYPES[ext], bytes });
  } else {
    const { error } = await db.storage.from(BUCKET).upload(file, bytes, { contentType: TYPES[ext], cacheControl: '31536000', upsert: false });
    if (error) {
      console.error('shop picture', error.message);
      return { ok: false, message: 'The picture could not be kept. Try again.' };
    }
  }
  return { ok: true, url: `/api/shop-picture/?p=${file}` };
}

async function dropPicture(request: Request, address: string) {
  const file = fileOf(address);
  if (!file) return;
  const db = getDB();
  if (!db || tryOut(request)) tryOutPictures.delete(file);
  else await db.storage.from(BUCKET).remove([file]);
}

/** One picture, for /api/shop-picture/. A picture never changes under its name, so it may be kept for a year. */
export async function pictureOf(request: Request, file: string): Promise<Response | undefined> {
  const ext = file.match(/^[\w-]{8,40}\.(webp|jpg|png)$/)?.[1];
  if (!ext) return undefined;
  const headers = { 'content-type': TYPES[ext], 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' };
  const db = getDB();
  if (!db || tryOut(request)) {
    const kept = tryOutPictures.get(file);
    return kept ? new Response(kept.bytes.slice().buffer as ArrayBuffer, { headers }) : undefined;
  }
  const edge = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const key = new Request(new URL(`/api/shop-picture/?p=${file}`, request.url).toString());
  const cached = edge ? await edge.match(key) : undefined;
  if (cached) return cached;
  const { data, error } = await db.storage.from(BUCKET).download(file);
  if (error || !data) return undefined;
  const res = new Response(await data.arrayBuffer(), { headers });
  if (edge) await edge.put(key, res.clone()).catch(() => {});
  return res;
}

/* ── Checkout ────────────────────────────────────────────────────────────────────────────────── */
export type Started = { ok: true; url: string } | { ok: false; message: string; status?: number };
const tries = new Map<string, number[]>();

/** Starts paying for a bag: checks every line against the shop as it is now and hands over to Stripe. */
export async function startCheckout(request: Request, asked: unknown): Promise<Started> {
  const who = request.headers.get('cf-connecting-ip') ?? 'local';
  const recent = (tries.get(who) ?? []).filter((t) => Date.now() - t < 10 * 60_000);
  if (recent.length >= 12) return { ok: false, message: 'That is a lot of tries. Wait a few minutes.', status: 429 };
  tries.set(who, [...recent, Date.now()]);

  const products = await shopProducts(request);
  const lines: Line[] = [];
  for (const raw of (Array.isArray(asked) ? asked : []).slice(0, 20) as Obj[]) {
    const product = products.find((p) => p.id === String(raw?.id ?? ''));
    const size = line(raw?.size, 12);
    const qty = Math.floor(Number(raw?.qty));
    if (!product) return { ok: false, message: 'Something in your bag is no longer in the shop. Take it out and try again.' };
    if (product.sample) return { ok: false, message: `${product.name} is an example product. It cannot be bought.` };
    if (product.status !== 'on') return { ok: false, message: `${product.name} is not for sale yet.` };
    if (product.sizes.length ? !product.sizes.includes(size) : size) return { ok: false, message: `Pick a size for ${product.name}.` };
    if (!(qty >= 1 && qty <= setup.most)) return { ok: false, message: `Up to ${setup.most} of one product per order.` };
    lines.push({ id: product.id, name: product.name, size, qty, price: product.price });
  }
  if (!lines.length) return { ok: false, message: 'Your bag is empty.' };
  if (!stripeReady(request)) return { ok: false, message: 'Paying is not switched on yet.', status: 503 };

  const origin = new URL(request.url).origin;
  const total = lines.reduce((sum, l) => sum + l.qty * l.price, 0);
  const session = await stripe(request, 'POST', '/v1/checkout/sessions', {
    mode: 'payment',
    line_items: lines.map((l) => {
      const picture = products.find((p) => p.id === l.id)?.pictures[0];
      return {
        quantity: l.qty,
        price_data: {
          currency: 'eur',
          unit_amount: l.price,
          product_data: { name: l.size ? `${l.name}, size ${l.size}` : l.name, ...(picture && origin.startsWith('https://') ? { images: [origin + picture] } : {}) },
        },
      };
    }),
    shipping_address_collection: { allowed_countries: setup.countries },
    ...(setup.shipping !== null ? { shipping_options: [{ shipping_rate_data: { type: 'fixed_amount', display_name: 'Sending', fixed_amount: { amount: setup.shipping, currency: 'eur' } } }] } : {}),
    metadata: { shop: '1' },
    success_url: `${origin}/shop/thanks/?s={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/shop/?bag=open`,
  });
  if (!session?.id || !session.url) return { ok: false, message: 'The payment page could not be opened. Try again.', status: 502 };
  await ordersOf(request).put({ id: session.id, status: 'open', items: lines, total, shipping: setup.shipping ?? 0 });
  return { ok: true, url: session.url };
}

/* ── Orders ──────────────────────────────────────────────────────────────────────────────────── */
/**
 * Stripe says a checkout was paid (the webhook), or the buyer lands on the thanks page: the row that
 * was kept when the checkout started becomes an order. Asked twice, it is done once.
 */
export async function orderPaid(request: Request, session: Obj): Promise<Order | undefined> {
  if (session?.metadata?.shop !== '1' || !session.id) return undefined;
  const order = await ordersOf(request).one(session.id);
  if (!order) return undefined;
  if (order.status !== 'open') return order;
  if (session.payment_status !== 'paid') return undefined;
  const sent = session.collected_information?.shipping_details ?? session.shipping_details ?? session.customer_details ?? {};
  const paid: Order = {
    ...order,
    status: 'paid',
    total: Number(session.amount_total ?? order.total + order.shipping),
    email: session.customer_details?.email ?? null,
    name: sent.name ?? session.customer_details?.name ?? null,
    address: sent.address ?? session.customer_details?.address ?? null,
    paid_at: new Date().toISOString(),
  };
  await ordersOf(request).put(paid);
  await tellCrew(request, paid).catch((err) => console.error('shop order email', err));
  return paid;
}

/** The order of a checkout, for the thanks page: asks Stripe whether it was paid when the site does not know yet. */
export async function orderOf(request: Request, id: string): Promise<Order | undefined> {
  if (!/^cs_[\w]{8,200}$/.test(id) || !stored(request)) return undefined;
  const order = await ordersOf(request).one(id);
  if (!order || order.status !== 'open') return order;
  try {
    return (await orderPaid(request, await stripe(request, 'GET', `/v1/checkout/sessions/${id}`))) ?? order;
  } catch (err) {
    console.error('shop order', err);
    return order;
  }
}

/** The orders that were paid, newest first. For the admin. */
export async function paidOrders(request: Request): Promise<Order[]> {
  if (!stored(request)) return [];
  return (await ordersOf(request).all({ order: 'created_at', newestFirst: true, limit: 300 })).filter((o) => o.status !== 'open');
}

export async function markSent(request: Request, id: string, sent: boolean) {
  const order = await ordersOf(request).one(id);
  if (!order || order.status === 'open') return false;
  await ordersOf(request).put({ ...order, status: sent ? 'sent' : 'paid', sent_at: sent ? new Date().toISOString() : null });
  return true;
}

export const addressLines = (address?: Obj | null) =>
  address ? [address.line1, address.line2, [address.postal_code, address.city].filter(Boolean).join(' '), address.country].map((l) => String(l ?? '').trim()).filter(Boolean) : [];

async function tellCrew(request: Request, order: Order) {
  const to = (getEnv('CONTACT_TO') ?? '').split(',').map((a) => a.trim()).filter(Boolean);
  if (!mailConfigured() || !to.length) return;
  const rows = order.items.map((l) => `${l.qty} × ${l.name}${l.size ? `, size ${l.size}` : ''}`);
  const where = [order.name, ...addressLines(order.address)].filter(Boolean) as string[];
  const origin = new URL(request.url).origin;
  await sendMail(
    {
      to,
      subject: `New order in the shop: ${money(order.total)}`,
      text: [`A new order was paid in the shop (${money(order.total)}).`, '', ...rows, '', 'To:', ...where, order.email ?? '', '', `${origin}/admin/shop/#orders`].join('\n'),
      html: layout(
        'A new order in the shop',
        `<p>${esc(money(order.total))} was paid.</p><p>${rows.map(esc).join('<br>')}</p><p>${[...where, order.email ?? ''].filter(Boolean).map(esc).join('<br>')}</p><p><a href="${origin}/admin/shop/#orders">Open the orders</a></p>`,
        origin,
      ),
      ...(order.email ? { replyTo: order.email } : {}),
    },
    'shop order',
  );
}
