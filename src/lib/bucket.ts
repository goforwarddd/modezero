// Pictures the crew upload in the admin, kept in a private Supabase Storage bucket and served from
// the site's own address. On a try-out server they are kept in memory.
// A picture gets a name of its own and never changes under it, so it may be kept for a year.
import { getDB } from './db';
import { tryOut } from './store';

const TYPES: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
const FILE = /^[\w-]{8,40}\.(webp|jpg|png)$/;
const tryOutFiles = new Map<string, { type: string; bytes: Uint8Array }>();

export type Kept = { ok: true; file: string } | { ok: false; message: string };

/** Keeps a picture that was sent as a data URL (made smaller in the browser first). */
export async function keepPicture(request: Request, bucket: string, dataUrl: unknown): Promise<Kept> {
  const m = String(dataUrl ?? '').match(/^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return { ok: false, message: 'That is not a picture the site can use. Take a JPG, PNG or WebP.' };
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (bytes.length > 3 * 1024 * 1024) return { ok: false, message: 'That picture is too large.' };
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const file = `${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}.${ext}`;
  const db = getDB();
  if (tryOut(request)) tryOutFiles.set(`${bucket}/${file}`, { type: TYPES[ext], bytes });
  else if (!db) return { ok: false, message: 'There is no database connected yet.' };
  else {
    const { error } = await db.storage.from(bucket).upload(file, bytes, { contentType: TYPES[ext], cacheControl: '31536000', upsert: false });
    if (error) {
      console.error('picture', bucket, error.message);
      return { ok: false, message: 'The picture could not be kept. Try again.' };
    }
  }
  return { ok: true, file };
}

export async function dropPicture(request: Request, bucket: string, file: string) {
  if (!FILE.test(file)) return;
  const db = getDB();
  if (tryOut(request) || !db) tryOutFiles.delete(`${bucket}/${file}`);
  else await db.storage.from(bucket).remove([file]);
}

/** One picture as a response, or undefined when there is none under that name. */
export async function servePicture(request: Request, bucket: string, file: string): Promise<Response | undefined> {
  const ext = file.match(FILE)?.[1];
  if (!ext) return undefined;
  const headers = { 'content-type': TYPES[ext], 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' };
  const db = getDB();
  if (tryOut(request) || !db) {
    const kept = tryOutFiles.get(`${bucket}/${file}`);
    return kept ? new Response(kept.bytes.slice().buffer as ArrayBuffer, { headers }) : undefined;
  }
  const edge = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const key = new Request(new URL(`/_kept/${bucket}/${file}`, request.url).toString());
  const cached = edge ? await edge.match(key) : undefined;
  if (cached) return cached;
  const { data, error } = await db.storage.from(bucket).download(file);
  if (error || !data) return undefined;
  const res = new Response(await data.arrayBuffer(), { headers });
  if (edge) await edge.put(key, res.clone()).catch(() => {});
  return res;
}
