// A kept copy of something that takes long to get because it comes from elsewhere: CM.com's events
// and tickets, YouTube's list of films. A page never waits for those any more. It answers with the
// copy and, when the copy is past its time, a new one is made behind the scenes for the next visitor.
//
//   fresh     (younger than `freshFor`)   the copy is the answer
//   good      (younger than `goodFor`)    the copy is the answer, and a new one is made behind the scenes
//   too old, or none yet                  made now, while the visitor waits (the very first time, or
//                                         after hours without anyone on the site)
//
// The copy lives in this Worker's memory and in the database (table settings, key "kept:<name>"),
// because a Worker runs as many short-lived instances that share no memory: without the database
// almost every visitor would meet an instance that has to ask CM.com again.
// When making a new one fails, the old copy stays, and for a minute nobody else waits for a new try.
import { waitUntil } from 'cloudflare:workers';
import { stored, table } from './store';
import { mark } from './timing';

interface Copy<T> {
  at: number;
  data: T;
}
interface Row extends Record<string, unknown> {
  key: string;
  value: Copy<unknown>;
  updated_at?: string;
}
const rows = (request: Request) => table<Row>(request, 'settings', 'key');

export interface Keeping<T> {
  /** Its name, also the name of its row in the database. */
  key: string;
  /** Milliseconds a copy is simply used. */
  freshFor: number;
  /** Milliseconds a copy may still be shown while a new one is made. */
  goodFor: number;
  make: () => Promise<T>;
}

const memory = new Map<string, Copy<unknown>>();
const making = new Map<string, Promise<unknown>>();
const failed = new Map<string, number>();

/** Work that goes on after the answer has left. Outside a request (a test) it simply runs. */
function behind(work: Promise<unknown>) {
  const quiet = work.catch(() => {});
  try {
    waitUntil(quiet);
  } catch {
    /* no request to hold on to */
  }
}

/** Makes a new copy now and keeps it. One at a time: a second call gets the one that is being made. */
export function renew<T>(request: Request | undefined, k: Keeping<T>): Promise<T> {
  const running = making.get(k.key) as Promise<T> | undefined;
  if (running) return running;
  const run = (async () => {
    try {
      const data = await k.make();
      const copy: Copy<T> = { at: Date.now(), data };
      memory.set(k.key, copy);
      failed.delete(k.key);
      if (request && stored(request)) {
        await rows(request)
          .put({ key: `kept:${k.key}`, value: copy, updated_at: new Date().toISOString() })
          .catch((err) => console.error('kept copy not saved', k.key, err));
      }
      return data;
    } catch (err) {
      failed.set(k.key, Date.now());
      console.error('kept copy not made', k.key, err);
      throw err;
    } finally {
      making.delete(k.key);
    }
  })();
  making.set(k.key, run);
  return run;
}

/** The copy, by the rules on top. Undefined only when there is none and none could be made. */
export async function kept<T>(request: Request | undefined, k: Keeping<T>): Promise<T | undefined> {
  const now = Date.now();
  let copy = memory.get(k.key) as Copy<T> | undefined;
  if (copy && now - copy.at < k.freshFor) return copy.data;
  // another instance may have made a newer one: it is in the database
  if (request && stored(request)) {
    try {
      const found = (await rows(request).one(`kept:${k.key}`))?.value as Copy<T> | undefined;
      if (found && typeof found.at === 'number' && 'data' in found && (!copy || found.at > copy.at)) {
        copy = found;
        memory.set(k.key, found);
      }
    } catch (err) {
      console.error('kept copy not read', k.key, err);
    }
  }
  if (copy && now - copy.at < k.freshFor) {
    mark(`${k.key.split(':')[0]}-copy`);
    return copy.data;
  }
  if (copy && now - copy.at < k.goodFor) {
    // (after a failed try the next one waits a minute, so a source that is down is not asked by every visitor)
    if (now - (failed.get(k.key) ?? 0) >= 60_000) {
      mark(`${k.key.split(':')[0]}-copy-renewing`);
      behind(renew(request, k));
    } else mark(`${k.key.split(':')[0]}-copy`);
    return copy.data;
  }
  // nothing to show: make it now, unless that failed a moment ago
  if (now - (failed.get(k.key) ?? 0) < 60_000) return copy?.data;
  try {
    return await renew(request, k);
  } catch {
    return copy?.data;
  }
}

/** For the try-out on your own machine and the tests: start without any copy in memory. */
export const forgetKept = (key: string) => {
  memory.delete(key);
  failed.delete(key);
};
