// Turns the originals in media-src/ into web-ready WebP files in public/media/
// and writes src/data/media.json (sizes per image, so pages never jump while loading).
//
//   npm run media
//
// Add a photo: drop it into the matching media-src/ folder
// (Invite editions go in media-src/invite/<year-month>/), run the command, commit.

import { readdir, mkdir, writeFile, stat } from 'node:fs/promises';
import { join, parse } from 'node:path';
import sharp from 'sharp';

const SRC = 'media-src';
const OUT = 'public/media';
const MANIFEST = 'src/data/media.json';

// widths per folder; the largest is capped at the original's own width
const SIZES = {
  hero: [800, 1280, 1920, 2400],
  afterworkz: [640, 1280, 1800],
  nabrasa: [640, 1280, 1800],
  shop: [480, 960, 1200],
  invite: [640, 1280, 1920],
  avi: [480, 960, 1600],
  'avi-demos': [360, 720],
  archive: [480, 960],
  frames: [360, 580, 810],
  posters: [360, 720],
  covers: [160, 480],
  lessons: [360, 640, 853],
};

const IMAGE = /\.(jpe?g|png|webp|avif|tiff?)$/i;

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(p)));
    else if (IMAGE.test(entry.name)) out.push(p);
  }
  return out;
}

const manifest = {};
const files = await walk(SRC);

for (const file of files) {
  const rel = file.slice(SRC.length + 1); // flyers/x.webp or gallery/slug/x.jpg
  const folder = rel.split('/')[0];
  const sizes = SIZES[folder] ?? [800];
  const { dir, name } = parse(rel);
  const key = `${dir}/${name}`;
  const img = sharp(file, { failOn: 'none' }).rotate();
  const meta = await img.metadata();
  const width = meta.autoOrient?.width ?? meta.width;
  const height = meta.autoOrient?.height ?? meta.height;
  await mkdir(join(OUT, dir), { recursive: true });

  const variants = {};
  for (const w of sizes) {
    const target = Math.min(w, width);
    const outName = `${name}-${target}.webp`;
    const outPath = join(OUT, dir, outName);
    const exists = await stat(outPath).then(() => true, () => false);
    if (!exists) {
      await sharp(file, { failOn: 'none' })
        .rotate()
        .resize({ width: target, withoutEnlargement: true })
        .webp({ quality: folder === 'hero' ? 84 : 78, effort: 5 })
        .toFile(outPath);
    }
    variants[target] = `/media/${dir}/${outName}`;
    if (target === width) break;
  }

  // a tiny blurred placeholder colour: the image's average
  const { dominant } = await sharp(file).stats();
  manifest[key] = {
    width,
    height,
    ratio: +(width / height).toFixed(4),
    color: `rgb(${dominant.r} ${dominant.g} ${dominant.b})`,
    src: variants,
  };
}

await writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
console.log(`media: ${files.length} images → ${OUT}, manifest → ${MANIFEST}`);
