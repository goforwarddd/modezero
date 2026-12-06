import type { APIRoute } from 'astro';
import { cleanEmail, sendCode } from '~/lib/members';
import { backWith } from '~/lib/note';

export const prerender = false;

// Step one of signing in: send six digits to the email address. From the form on /login/.
export const POST: APIRoute = async ({ request }) => {
  const json = (request.headers.get('accept') ?? '').includes('application/json');
  const form = await request.formData().catch(() => undefined);
  const email = cleanEmail(form?.get('email'));
  let answer = { ok: false, message: 'Check your email address.', status: 400 } as Awaited<ReturnType<typeof sendCode>>;
  if (email) {
    try {
      answer = await sendCode(request, email);
    } catch (err) {
      console.error('login start', err);
      answer = { ok: false, status: 500, message: 'That did not work. Please try again in a moment.' };
    }
  }
  if (json) return Response.json(answer, { status: answer.ok ? 200 : (answer.status ?? 400) });
  // without JavaScript: back to the page, on to the second step or with what went wrong
  const to = new URL('/login/', request.url);
  if (email) to.searchParams.set('email', email);
  if (form?.get('next') === '/admin/') to.searchParams.set('next', '/admin/');
  if (answer.ok) to.searchParams.set('sent', '1');
  else to.searchParams.set('error', '1');
  return answer.ok ? Response.redirect(to.toString(), 303) : backWith(to, 'login', answer.message);
};
