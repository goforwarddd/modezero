import manifest from '~/data/media.json';

export interface MediaEntry {
  width: number;
  height: number;
  ratio: number;
  color: string;
  src: Record<string, string>;
}

const entries = manifest as Record<string, MediaEntry>;

export function media(key: string | undefined): MediaEntry | undefined {
  return key ? entries[key] : undefined;
}

/** Keys under a folder, e.g. mediaIn('invite/2026-08') */
export function mediaIn(prefix: string): string[] {
  return Object.keys(entries)
    .filter((k) => k.startsWith(prefix + '/'))
    .sort();
}

/** srcset string and the best fallback src for an entry. */
export function srcset(entry: MediaEntry) {
  const widths = Object.keys(entry.src).map(Number).sort((a, b) => a - b);
  return {
    srcset: widths.map((w) => `${entry.src[w]} ${w}w`).join(', '),
    src: entry.src[widths[Math.min(1, widths.length - 1)]],
    largest: entry.src[widths[widths.length - 1]],
    smallest: entry.src[widths[0]],
  };
}
