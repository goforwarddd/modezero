// Small tables the admin works with (who is on the crew, the Afterworkz nights, the email settings,
// the log of sent emails). In the database when one is connected; in memory for a try-out on your
// own machine (MEMBERS_MOCK=1, which only ever works on 127.0.0.1 or localhost).
import { getDB, must } from './db';
import { getEnv } from './env';

export const local = (request: Request) => ['127.0.0.1', 'localhost'].includes(new URL(request.url).hostname);
/** Whether this request runs against the try-out store in memory. */
export const tryOut = (request: Request) => getEnv('MEMBERS_MOCK') === '1' && local(request);
/** Whether there is anywhere to keep things at all. */
export const stored = (request: Request) => Boolean(getDB()) || tryOut(request);

type Row = Record<string, unknown>;
interface Asked<T> {
  order?: keyof T & string;
  newestFirst?: boolean;
  limit?: number;
  /** Only rows where this column is at least this value. */
  from?: [keyof T & string, string];
  /** Only rows where this column is exactly this value. */
  where?: [keyof T & string, string | number];
}

const memory: Record<string, Row[]> = {};

export function table<T extends Row>(request: Request, name: string, key: keyof T & string) {
  const db = getDB();
  if (!db || tryOut(request)) {
    const list = (memory[name] ??= []) as T[];
    return {
      async all({ order, newestFirst = false, limit = 500, from, where }: Asked<T> = {}) {
        let out = [...list];
        if (from) out = out.filter((r) => String(r[from[0]]) >= from[1]);
        if (where) out = out.filter((r) => String(r[where[0]]) === String(where[1]));
        if (order) out.sort((a, b) => (String(a[order]) < String(b[order]) ? -1 : 1));
        if (newestFirst) out.reverse();
        return out.slice(0, limit);
      },
      async one(value: string | number) {
        return list.find((r) => String(r[key]) === String(value));
      },
      async add(row: T) {
        list.push({ created_at: new Date().toISOString(), ...row, ...(row[key] === undefined ? { [key]: list.length + 1 } : {}) });
      },
      async put(row: T) {
        const i = list.findIndex((r) => r[key] === row[key]);
        if (i >= 0) list[i] = { ...list[i], ...row };
        else list.push({ created_at: new Date().toISOString(), ...row });
      },
      async drop(value: string | number) {
        const i = list.findIndex((r) => String(r[key]) === String(value));
        if (i >= 0) list.splice(i, 1);
      },
    };
  }
  return {
    async all({ order, newestFirst = false, limit = 500, from, where }: Asked<T> = {}) {
      let q = db.from(name).select('*').limit(limit);
      if (from) q = q.gte(from[0] as string, from[1]);
      if (where) q = q.eq(where[0] as string, where[1]);
      if (order) q = q.order(order as string, { ascending: !newestFirst });
      return must(await q) as T[];
    },
    async one(value: string | number) {
      return (
        (must(
          await db
            .from(name)
            .select('*')
            .eq(key as string, value)
            .maybeSingle(),
        ) as T | null) ?? undefined
      );
    },
    /** A new row; the database gives it its number. */
    async add(row: T) {
      must(await db.from(name).insert(row));
    },
    /** A new row, or new values for the row with this key. */
    async put(row: T) {
      must(await db.from(name).upsert(row, { onConflict: key }));
    },
    async drop(value: string | number) {
      must(
        await db
          .from(name)
          .delete()
          .eq(key as string, value),
      );
    },
  };
}
