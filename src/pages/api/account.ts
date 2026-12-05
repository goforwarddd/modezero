import type { APIRoute } from 'astro';
import { course } from '~/data/teaching';
import { saveProfile, viewerOf } from '~/lib/members';

export const prerender = false;

// A member saves their own name and picture, from the Account part of the dashboard.
export const POST: APIRoute = async ({ request }) => {
  const member = await viewerOf(request, course.demo);
  if (!member) return Response.json({ ok: false, message: 'Please log in again.' }, { status: 401 });
  const form = await request.formData().catch(() => undefined);
  if (!form) return Response.json({ ok: false, message: 'The form could not be read. Please try again.' }, { status: 400 });
  const input: { name?: string; avatar?: string } = {};
  if (form.has('name')) input.name = String(form.get('name'));
  if (form.has('avatar')) input.avatar = String(form.get('avatar'));
  try {
    const answer = await saveProfile(request, member, input);
    return Response.json(answer, { status: answer.ok ? 200 : (answer.status ?? 400) });
  } catch (err) {
    console.error('account', err);
    return Response.json({ ok: false, message: 'Saving did not work. Please try again in a moment.' }, { status: 500 });
  }
};
