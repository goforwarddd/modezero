// What went wrong on a form that was sent without JavaScript. The words travel to the next page
// in a cookie that lasts a minute, never in the address, so a link to the site cannot put words
// of its own on a page. The address only says that something went wrong (?error=1).
import type { AstroCookies } from 'astro';

const NAME = 'mz_note';
export type NoteFor = 'login' | 'pay' | 'booking';

/** The header that carries a note to the page the visitor lands on next. */
export const noteCookie = (kind: NoteFor, message: string) => `${NAME}=${encodeURIComponent(`${kind}:${message.slice(0, 200)}`)}; Path=/; Max-Age=60; HttpOnly; SameSite=Lax`;

/** Sends the visitor back to a page with a note for it. */
export const backWith = (to: URL, kind: NoteFor, message: string) => new Response(null, { status: 303, headers: { location: to.toString(), 'set-cookie': noteCookie(kind, message) } });

/** Reads the note meant for this page and lets go of it. Call it in the page itself, before anything is sent. */
export function takeNote(cookies: AstroCookies, kind: NoteFor) {
  const value = cookies.get(NAME)?.value ?? '';
  if (!value.startsWith(`${kind}:`)) return '';
  cookies.delete(NAME, { path: '/' });
  return value.slice(kind.length + 1, kind.length + 201);
}
