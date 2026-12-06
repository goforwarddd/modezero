import type { APIRoute } from 'astro';
import { checkCode, cleanEmail } from '~/lib/members';
import { noteCookie } from '~/lib/note';

export const prerender = false;

// Step two of signing in: check the six digits, then set the session cookie.
export const POST: APIRoute = async ({ request }) => {
  const json = (request.headers.get('accept') ?? '').includes('application/json');
  const form = await request.formData().catch(() => undefined);
  const email = cleanEmail(form?.get('email'));
  const code = String(form?.get('code') ?? '').replace(/\D/g, '');
  // the crew come in through the same door; only this one other place can be asked for
  const home = form?.get('next') === '/admin/' ? '/admin/' : '/account/';
  let answer = { ok: false, message: 'Type the six digits from the email.', status: 400 } as Awaited<ReturnType<typeof checkCode>>;
  if (email && code.length === 6) {
    try {
      answer = await checkCode(request, email, code);
    } catch (err) {
      console.error('login check', err);
      answer = { ok: false, status: 500, message: 'That did not work. Please try again in a moment.' };
    }
  }
  const { cookie, ...body } = answer;
  const headers = new Headers(cookie ? { 'set-cookie': cookie } : {});
  if (json) return Response.json({ ...body, to: body.ok ? home : undefined }, { status: body.ok ? 200 : (body.status ?? 400), headers });
  const to = new URL(body.ok ? home : '/login/', request.url);
  if (!body.ok) {
    if (email) to.searchParams.set('email', email);
    to.searchParams.set('sent', '1');
    to.searchParams.set('error', '1');
    headers.append('set-cookie', noteCookie('login', body.message));
    if (home === '/admin/') to.searchParams.set('next', home);
  }
  headers.set('location', to.toString());
  return new Response(null, { status: 303, headers });
};
