// The theme nights on the Afterworkz page: Halloween, Christmas, birthdays… Each is a folder of
// photos the crew fill in the admin (/admin/photos/). The page shows a few of them at random and
// picks again every hour, so adding photos to a folder (or taking some out) is all it takes.
//   the nights the site came with   src/data/afterworkz.ts (`vibes`), photos from the site's media
//   a night that was changed or added   table afterworkz_themes, photos in the bucket "afterworkz"
// A night the site came with counts as it is in the code until someone saves it in the admin.
import { afterworkz } from '~/data/afterworkz';
import { LIGHTS, type LightName } from '~/data/lights';
import { dropPicture, keepPicture } from './bucket';
import { media, srcset } from './media';
import { stored, table } from './store';
import type { Obj } from './stripe';

export const BUCKET = 'afterworkz';
const isLight = (v: unknown): v is LightName => typeof v === 'string' && Object.hasOwn(LIGHTS, v);
/** The lights a night can take, by the name the admin shows. */
export const THEME_LIGHTS: { light: LightName; label: string }[] = [
  { light: 'hal', label: 'Halloween: plum, magenta and yellow' },
  { light: 'xmas', label: 'Christmas: pine green, red and gold' },
  { light: 'bday', label: 'Birthday: gold and pink' },
  { light: 'ball', label: 'Mirror ball: deep blue, violet and pink' },
  { light: 'cafe', label: 'Red room: dark red, red and blue' },
  { light: 'aw', label: 'Afterworkz: amber' },
];
/** A night shows from this many photos: one behind and three in the row. */
export const FEWEST = 4;
/** A folder holds at most this many. */
export const MOST = 80;
/** The row shows at most this many at a time. */
const IN_ROW = 6;

export interface ThemePhoto {
  src: string;
  w: number;
  h: number;
}
export interface Theme extends Record<string, unknown> {
  id: string;
  title: string;
  line: string;
  light: LightName;
  status: 'shown' | 'hidden' | 'removed';
  sort: number;
  photos: ThemePhoto[];
  /** The src of the wide photo behind. */
  cover: string;
  tint: boolean;
  created_at?: string;
  /** It came with the site and nobody changed it yet. */
  builtin?: boolean;
}

/* ── the nights the site came with ── */
const said = new Map<string, { alt: string; at?: string }>();
function fromMedia(photo: { key: string; alt: string; at?: string }): ThemePhoto[] {
  const entry = media(photo.key);
  if (!entry) return [];
  const src = srcset(entry).largest;
  said.set(src, { alt: photo.alt, at: photo.at });
  return [{ src, w: entry.width, h: entry.height }];
}
const BUILTIN: Theme[] = afterworkz.vibes.map((v, i) => {
  const back = fromMedia(v.back);
  return {
    id: v.id,
    title: v.title,
    line: v.line,
    light: v.light,
    status: 'shown',
    sort: i,
    photos: [...back, ...v.photos.flatMap(fromMedia)],
    cover: back[0]?.src ?? '',
    tint: Boolean((v as { tint?: boolean }).tint),
    builtin: true,
  };
});

const rowsOf = (request: Request) => table<Theme>(request, 'afterworkz_themes', 'id');
const UPLOADED = /^\/api\/photo\/\?p=([\w-]{8,40}\.(?:webp|jpg|png))$/;
const OURS = /^\/media\/afterworkz\/[\w-]+\.webp$/;

const tidy = (row: Theme): Theme => ({
  ...row,
  light: isLight(row.light) ? row.light : 'aw',
  status: row.status === 'hidden' || row.status === 'removed' ? row.status : 'shown',
  sort: Number(row.sort) || 0,
  photos: (Array.isArray(row.photos) ? row.photos : []).filter((p) => p && typeof p.src === 'string'),
  cover: String(row.cover ?? ''),
  tint: Boolean(row.tint),
  builtin: false,
});

/** Every night that is not removed, in the crew's order. For the admin. */
export async function allThemes(request: Request): Promise<Theme[]> {
  let rows: Theme[] = [];
  if (stored(request)) {
    try {
      rows = (await rowsOf(request).all({ order: 'created_at' })).map(tidy);
    } catch (err) {
      console.error('themes', err);
    }
  }
  const saved = new Map(rows.map((r) => [r.id, r]));
  const list = [...BUILTIN.map((b) => saved.get(b.id) ?? b), ...rows.filter((r) => !BUILTIN.some((b) => b.id === r.id))];
  return list.filter((t) => t.status !== 'removed').sort((a, b) => a.sort - b.sort);
}

/* ── what the page shows ── */
export interface ShownPhoto {
  src: string;
  srcset?: string;
  href: string;
  w: number;
  h: number;
  alt: string;
  at?: string;
}
export interface ShownTheme {
  id: string;
  light: LightName;
  title: string;
  line: string;
  flip: boolean;
  tint: boolean;
  back: ShownPhoto;
  photos: ShownPhoto[];
}

// a photo of the site's own media comes in several sizes; an uploaded one in the size it was sent in
function shown(photo: ThemePhoto, title: string): ShownPhoto {
  const words = said.get(photo.src);
  const key = photo.src.match(/^\/media\/(.+)-\d+\.webp$/)?.[1];
  const entry = media(key);
  const set = entry ? srcset(entry) : undefined;
  return { src: set?.src ?? photo.src, srcset: set?.srcset, href: photo.src, w: photo.w, h: photo.h, alt: words?.alt ?? `Afterworkz, ${title}`, at: words?.at };
}

// the same picks for an hour, then others: a small generator fed by the night's id and the hour
function dice(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** The nights as the Afterworkz page shows them now. */
export async function shownThemes(request: Request, now = Date.now()): Promise<ShownTheme[]> {
  const hour = Math.floor(now / 3_600_000);
  return (await allThemes(request))
    .filter((t) => t.status === 'shown' && t.photos.length >= FEWEST)
    .map((t, i) => {
      const cover = t.photos.find((p) => p.src === t.cover) ?? t.photos.find((p) => p.w > p.h) ?? t.photos[0];
      let rest = t.photos.filter((p) => p !== cover);
      // more than the row holds: a new hand of photos every hour. Fewer: all of them, as they lie
      if (rest.length > IN_ROW) {
        const roll = dice(`${t.id}:${hour}`);
        rest = rest
          .map((p) => ({ p, at: roll() }))
          .sort((a, b) => a.at - b.at)
          .slice(0, IN_ROW)
          .map((x) => x.p);
      }
      return { id: t.id, light: t.light, title: t.title, line: t.line, flip: i % 2 === 1, tint: t.tint, back: shown(cover, t.title), photos: rest.map((p) => shown(p, t.title)) };
    });
}

/* ── the admin's side ── */
const line = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .trim()
    .slice(0, max);
const slugOf = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

export type SavedTheme = { ok: true; theme: Theme } | { ok: false; message: string };

export async function saveTheme(request: Request, input: Obj): Promise<SavedTheme> {
  if (!stored(request)) return { ok: false, message: 'There is no database connected yet.' };
  const title = line(input.title, 40);
  if (!title) return { ok: false, message: 'Give the night a name.' };
  const all = await allThemes(request);
  const id = line(input.id, 60);
  const before = id ? all.find((t) => t.id === id) : undefined;
  if (id && !before) return { ok: false, message: 'That night is gone. Load the page again.' };

  const seen = new Set<string>();
  const photos: ThemePhoto[] = [];
  for (const raw of (Array.isArray(input.photos) ? input.photos : []) as Obj[]) {
    const src = String(raw?.src ?? '');
    const w = Math.round(Number(raw?.w));
    const h = Math.round(Number(raw?.h));
    if (!(UPLOADED.test(src) || OURS.test(src)) || seen.has(src) || !(w > 0 && w < 20000 && h > 0 && h < 20000)) continue;
    seen.add(src);
    photos.push({ src, w, h });
  }
  if (photos.length > MOST) return { ok: false, message: `A night holds up to ${MOST} photos. Take some out.` };
  const cover = photos.some((p) => p.src === input.cover) ? String(input.cover) : (photos.find((p) => p.w > p.h)?.src ?? photos[0]?.src ?? '');
  const theme: Theme = {
    id: before?.id ?? `${slugOf(title) || 'night'}-${crypto.randomUUID().slice(0, 6)}`,
    title,
    line: line(input.line, 140),
    light: isLight(input.light) && THEME_LIGHTS.some((l) => l.light === input.light) ? input.light : (before?.light ?? 'aw'),
    status: input.status === 'hidden' ? 'hidden' : 'shown',
    sort: before?.sort ?? (all.length ? Math.max(...all.map((t) => t.sort)) + 1 : 0),
    photos,
    cover,
    // the tint belongs to the black and white photo the night came with: it goes when that photo is no longer behind
    tint: Boolean(before?.tint && before.cover === cover),
  };
  await rowsOf(request).put(theme);
  // uploaded photos that were taken out of the night are thrown away
  for (const gone of (before?.photos ?? []).filter((p) => !seen.has(p.src))) {
    const file = gone.src.match(UPLOADED)?.[1];
    if (file) await dropPicture(request, BUCKET, file).catch(() => {});
  }
  return { ok: true, theme };
}

export async function dropTheme(request: Request, id: string) {
  const theme = (await allThemes(request)).find((t) => t.id === id);
  if (!theme) return false;
  // a night the site came with leaves a row that says so, or it would come back from the code
  if (BUILTIN.some((b) => b.id === id)) await rowsOf(request).put({ ...theme, builtin: undefined, status: 'removed', photos: [], cover: '' });
  else await rowsOf(request).drop(id);
  for (const p of theme.photos) {
    const file = p.src.match(UPLOADED)?.[1];
    if (file) await dropPicture(request, BUCKET, file).catch(() => {});
  }
  return true;
}

export async function moveTheme(request: Request, id: string, by: -1 | 1) {
  const all = await allThemes(request);
  const at = all.findIndex((t) => t.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= all.length) return;
  [all[at], all[to]] = [all[to], all[at]];
  for (const [i, t] of all.entries()) if (t.sort !== i || t === all[at] || t === all[to]) await rowsOf(request).put({ ...t, builtin: undefined, sort: i });
}

export async function addPhoto(request: Request, dataUrl: unknown) {
  const kept = await keepPicture(request, BUCKET, dataUrl);
  return kept.ok ? { ok: true as const, url: `/api/photo/?p=${kept.file}` } : kept;
}
