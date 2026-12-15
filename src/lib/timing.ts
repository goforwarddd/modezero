// How long a page waited for the things it asks elsewhere (the database, CM.com, YouTube), per
// request. The middleware puts the sums in the Server-Timing header of the answer, where the
// browser's developer tools show them under "Timing". Only durations and counts, never content.
import { AsyncLocalStorage } from 'node:async_hooks';

interface Mark {
  name: string;
  ms: number;
}
const asked = new AsyncLocalStorage<Mark[]>();

/** Runs one request and gives back what it answered with what it waited for. */
export async function timed<T>(run: () => Promise<T>): Promise<{ out: T; marks: Mark[]; ms: number }> {
  const marks: Mark[] = [];
  const start = Date.now();
  const out = await asked.run(marks, run);
  return { out, marks, ms: Date.now() - start };
}

/** Notes one wait under a short name ("db", "cm", "yt", or "cm-copy" for an answer from the kept copy). */
export const mark = (name: string, ms = 0) => asked.getStore()?.push({ name, ms });

/** fetch, with the time it took noted under `name`. */
export const fetchAs =
  (name: string): typeof fetch =>
  async (input, init) => {
    const start = Date.now();
    try {
      return await fetch(input, init);
    } finally {
      mark(name, Date.now() - start);
    }
  };

/** "db;dur=84;desc="3x", cm;dur=0, app;dur=91": the waits by name (they may overlap), then the whole. */
export function serverTiming(marks: Mark[], ms: number): string {
  const sums = new Map<string, { ms: number; n: number }>();
  for (const m of marks) {
    const s = sums.get(m.name) ?? { ms: 0, n: 0 };
    s.ms += m.ms;
    s.n += 1;
    sums.set(m.name, s);
  }
  return [...[...sums].map(([name, s]) => `${name};dur=${s.ms};desc="${s.n}x"`), `app;dur=${ms}`].join(', ');
}
