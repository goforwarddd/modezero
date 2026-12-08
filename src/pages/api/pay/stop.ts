import type { APIRoute } from 'astro';
import { course } from '~/data/teaching';
import { viewerOf } from '~/lib/members';
import { setStopping } from '~/lib/pay';

export const prerender = false;

// "Stop membership" and "Keep my membership" in the dashboard. Stopping takes effect at the end of
// the month that is paid for; until that day it can be undone.
export const POST: APIRoute = async ({ request }) => {
  const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
  const member = await viewerOf(request, course.demo);
  if (!member) return json({ ok: false, message: 'Log in first.' }, 401);
  const form = await request.formData().catch(() => undefined);
  const stop = form?.get('stop');
  if (stop !== '1' && stop !== '0') return json({ ok: false, message: 'That did not work. Please try again.' }, 400);
  try {
    const answer = await setStopping(request, member, stop === '1');
    return json(answer, answer.ok ? 200 : (answer.status ?? 400));
  } catch (err) {
    console.error('stop', err);
    return json({ ok: false, message: 'That did not work. Please try again in a moment, or write to us.' }, 502);
  }
};
