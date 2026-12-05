import type { APIRoute } from 'astro';
import { site } from '~/data/site';
import { course } from '~/data/teaching';
import { sendAuto } from '~/lib/emails';
import { getEnv } from '~/lib/env';
import { markRead, postMessage, threadOf, unreadFrom } from '~/lib/inbox';
import { viewerOf } from '~/lib/members';
import { accessOf } from '~/lib/pay';

export const prerender = false;

// A member's inbox: opening it marks the crew's messages as read; writing back is for members
// with access (the chat with Avi comes with it).
export const POST: APIRoute = async ({ request }) => {
  const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
  const member = await viewerOf(request, course.demo);
  if (!member) return json({ ok: false, message: 'Log in first.' }, 401);
  if (member.demo) return json({ ok: true, demo: true, message: 'This is the demo, so nothing is sent.' });
  const form = await request.formData().catch(() => undefined);
  try {
    if (form?.get('read')) {
      await markRead(request, member.id, 'crew');
      return json({ ok: true, message: '' });
    }
    if (!(await accessOf(request, member)).has) return json({ ok: false, message: 'Writing back comes with your access.' }, 403);
    // one note to the crew per batch of messages: not again while the last ones still wait to be read
    const waiting = unreadFrom(await threadOf(request, member.id), 'member');
    if (waiting >= 20) return json({ ok: false, message: 'That is a lot of messages in a row. Give Avi a moment to answer first.' }, 429);
    const sent = await postMessage(request, member.id, 'member', form?.get('body'));
    if (!sent) return json({ ok: false, message: 'Write something first.' }, 400);
    if (!waiting) await sendAuto(request, 'question', getEnv('CONTACT_TO') ?? site.email, { name: (member.name ?? '').trim() || member.email, email: member.email }).catch((err) => console.error('inbox note', err));
    return json({ ok: true, message: 'Sent.', sent });
  } catch (err) {
    console.error('inbox', err);
    return json({ ok: false, message: 'That did not work. Please try again in a moment.' }, 500);
  }
};
