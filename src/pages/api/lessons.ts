import type { APIRoute } from 'astro';
import { course } from '~/data/teaching';
import { saveLesson } from '~/lib/lessons';
import { viewerOf } from '~/lib/members';
import { accessOf } from '~/lib/pay';

export const prerender = false;

// A member's own marks in the lessons: a lesson done or not, how far a film was watched, and the
// notes they write with a lesson. Only for members with access; the demo keeps nothing.
export const POST: APIRoute = async ({ request }) => {
  const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
  const member = await viewerOf(request, course.demo);
  if (!member) return json({ ok: false, message: 'Log in first.' }, 401);
  if (member.demo) return json({ ok: true, demo: true, message: 'This is the demo, so nothing is kept.' });
  const form = await request.formData().catch(() => undefined);
  if (!form) return json({ ok: false, message: 'That did not work. Please try again.' }, 400);
  try {
    if (!(await accessOf(request, member)).has) return json({ ok: false, message: 'The lessons come with your access.' }, 403);
    const done = form.get('done');
    const at = form.get('at');
    const note = form.get('note');
    const state = await saveLesson(request, member.id, {
      lesson: form.get('lesson'),
      done: done === '1' ? true : done === '0' ? false : undefined,
      at: typeof at === 'string' && at !== '' ? Number(at) : undefined,
      note: typeof note === 'string' ? note : undefined,
    });
    if (!state) return json({ ok: false, message: 'That lesson does not exist.' }, 400);
    return json({ ok: true, message: 'Saved.' });
  } catch (err) {
    console.error('lessons', err);
    return json({ ok: false, message: 'That was not saved. Please try again in a moment.' }, 500);
  }
};
