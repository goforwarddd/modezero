// The films of one YouTube playlist, read from the playlist's public feed (no key needed):
//   https://www.youtube.com/feeds/videos.xml?playlist_id=<id>
// The page shows them in its own look. Nothing is loaded from YouTube in the visitor's browser
// until they press play: the pictures come by way of /api/yt-thumb/ on our own address.
// Kept for half an hour, in this Worker's memory and in Cloudflare's edge cache; while YouTube
// cannot be reached the last good answer stays.
import { films as setup } from '~/data/films';
import { getEnv } from './env';

export interface Film {
  id: string;
  /** The first part of YouTube's title: the name of the film. */
  title: string;
  /** The rest of YouTube's title: who dances, and what. */
  sub: string;
  year: string;
}
export interface FilmList {
  playlist: string;
  /** The playlist's own name on YouTube. */
  name: string;
  films: Film[];
}

const KEEP_SECONDS = 30 * 60;
// A stand-in for YouTube while testing on this machine (feed and pictures); never set on the live site.
const base = () => getEnv('YT_BASE')?.replace(/\/$/, '');
const feedUrl = (playlist: string) => `${base() ?? 'https://www.youtube.com'}/feeds/videos.xml?playlist_id=${playlist}`;
const edgeCache = () => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;

const plain = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const tag = (xml: string, name: string) => plain(xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? '');

/** "Loved By You - Lorenzo & Graziana - Urban Kizomba - by Mode Zéro" → the name, and the rest without our own name. */
function split(full: string): Pick<Film, 'title' | 'sub'> {
  const parts = full
    .split(/\s[-–|]\s/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return { title: full, sub: '' };
  const rest = parts.slice(1).filter((p) => !/^by mode z[eé]ro$/i.test(p));
  return { title: parts[0], sub: rest.join(', ') };
}

export function readFeed(xml: string, playlist: string): FilmList | undefined {
  const entries = xml.split('<entry>').slice(1);
  const list = entries.flatMap((entry): Film[] => {
    const id = tag(entry, 'yt:videoId');
    const full = tag(entry, 'title');
    if (!/^[\w-]{11}$/.test(id) || !full) return [];
    return [{ id, ...split(full), year: tag(entry, 'published').slice(0, 4) }];
  });
  if (!list.length) return undefined;
  return { playlist, name: tag(xml.split('<entry>')[0], 'title'), films: list.slice(0, setup.max) };
}

let kept: { at: number; list: FilmList } | undefined;

/** The films of the playlist in src/data/films.ts, or undefined while there is nothing to show. */
export async function filmList(): Promise<FilmList | undefined> {
  const playlist = setup.playlist;
  if (!/^[\w-]{10,64}$/.test(playlist)) return undefined;
  if (kept && kept.list.playlist === playlist && Date.now() - kept.at < KEEP_SECONDS * 1000) return kept.list;
  const url = feedUrl(playlist);
  try {
    const edge = edgeCache();
    const key = new Request(url);
    let res = edge ? await edge.match(key) : undefined;
    if (!res) {
      const fresh = await fetch(url, { headers: { accept: 'application/atom+xml, application/xml' }, signal: AbortSignal.timeout(4000) });
      if (!fresh.ok) throw new Error(`YouTube answered ${fresh.status}`);
      res = new Response(await fresh.text(), { headers: { 'content-type': 'application/xml', 'cache-control': `public, s-maxage=${KEEP_SECONDS}` } });
      if (edge) await edge.put(key, res.clone()).catch(() => {});
    }
    const list = readFeed(await res.text(), playlist);
    if (list) kept = { at: Date.now(), list };
    return list ?? kept?.list;
  } catch (err) {
    console.error('youtube feed', err);
    return kept?.list.playlist === playlist ? kept.list : undefined;
  }
}

/** The picture of one film of our playlist, as YouTube keeps it: the large one, or the smaller one every film has. */
export async function filmPicture(id: string): Promise<Response | undefined> {
  const list = await filmList();
  if (!list?.films.some((f) => f.id === id)) return undefined;
  const host = base() ?? 'https://i.ytimg.com';
  for (const size of ['maxresdefault', 'sddefault', 'hqdefault']) {
    try {
      const res = await fetch(`${host}/vi/${id}/${size}.jpg`, { signal: AbortSignal.timeout(5000), cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit);
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || !type.startsWith('image/')) continue;
      return new Response(res.body, {
        headers: { 'content-type': type.split(';')[0], 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' },
      });
    } catch {
      /* the next size */
    }
  }
  return undefined;
}

export const watchUrl = (id: string, playlist: string) => `https://www.youtube.com/watch?v=${id}&list=${playlist}`;
