import type { APIRoute } from 'astro';
import { crewOf, may } from '~/lib/admin';
import { addPhoto, allThemes, dropTheme, moveTheme, saveTheme } from '~/lib/themes';

export const prerender = false;

// Everything the admin's Photos page (/admin/photos/) does goes through here, with the action named
// in the request. Owners and admins only. The demo shows everything and keeps nothing.
const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export const POST: APIRoute = async ({ request }) => {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, message: 'That did not come from the admin.' }, 403);
  const { crew } = await crewOf(request);
  if (!crew) return json({ ok: false, message: 'You are logged out. Log in again.' }, 401);
  if (!may(crew.role, 'photos')) return json({ ok: false, message: 'Your role does not cover this.' }, 403);
  const body = (await request.json().catch(() => undefined)) as Record<string, unknown> | undefined;
  const action = String(body?.action ?? '');
  if (!body || !['theme-save', 'theme-drop', 'theme-move', 'photo-add'].includes(action)) return json({ ok: false, message: 'That is not something the admin can do.' }, 400);
  if (crew.demo) return json({ ok: true, demo: true, message: 'This is the demo, so nothing is saved.' });

  try {
    switch (action) {
      case 'photo-add': {
        const kept = await addPhoto(request, body.photo);
        return kept.ok ? json({ ok: true, message: '', url: kept.url }) : json(kept, 400);
      }
      case 'theme-save': {
        const saved = await saveTheme(request, (body.theme ?? {}) as Record<string, unknown>);
        return saved.ok ? json({ ok: true, message: 'Saved.', theme: saved.theme, themes: await allThemes(request) }) : json(saved, 400);
      }
      case 'theme-drop': {
        const gone = await dropTheme(request, String(body.id ?? ''));
        return json(gone ? { ok: true, message: 'Removed.', themes: await allThemes(request) } : { ok: false, message: 'That night is gone already.' }, gone ? 200 : 400);
      }
      case 'theme-move': {
        await moveTheme(request, String(body.id ?? ''), body.by === -1 ? -1 : 1);
        return json({ ok: true, message: '', themes: await allThemes(request) });
      }
    }
  } catch (err) {
    console.error('photos admin', action, err);
    return json({ ok: false, message: 'That did not work. Try again.' }, 500);
  }
  return json({ ok: false, message: 'That is not something the admin can do.' }, 400);
};
