import { serverTiming, timed } from '~/lib/timing';
import { defineMiddleware } from 'astro:middleware';
import { counted, gaId } from '~/lib/analytics';

// Whole folders from the old WordPress site, redirected with a 301.
// Single old addresses are listed in astro.config.mjs.
const FOLDERS: [RegExp, string][] = [
  [/^\/(category|tag|author)(\/|$)/, '/'],
  [/^\/(feed|comments\/feed)(\/|$)/, '/'],
  [/^\/wp-content\/uploads(\/|$)/, '/'],
  [/^\/(wp-admin|wp-login\.php|xmlrpc\.php)/, '/'],
  // the old WordPress sitemaps, so a sitemap already known to Google still resolves
  [/^\/(sitemap_index|wp-sitemap|page-sitemap|post-sitemap)\.xml$/, '/sitemap.xml'],
];

/* ── What every answer from the Worker carries ─────────────────────────────────────────────────
   Every page passes here. Files that are built ahead (images, scripts, styles) do not: they get
   the same headers from public/_headers. Keep the two the same (the Google addresses are only
   needed here: they are for pages). */

/** The member's pages, the admin, the door and everything behind /api/: never kept by a browser or in between. */
const PRIVATE = /^\/(account|admin|login|api)(\/|$)/;

/**
 * What a page may load and where it may send things. Scripts only come from the site itself,
 * SoundCloud's player (the sets on the home page) and Cloudflare's visitor count, so a script that
 * someone manages to slip into a page does not run. `here` is named next to 'self' because the
 * email previews in the admin sit in a closed frame that has no address of its own.
 */
function policy(url: URL) {
  const here = url.origin;
  // Google Analytics, only while a measurement ID is set (and it only loads after a visitor's yes)
  const ga = gaId() && counted(url.pathname);
  return [
    "default-src 'self'",
    `script-src 'self' https://w.soundcloud.com https://static.cloudflareinsights.com${ga ? ' https://*.googletagmanager.com' : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' ${here} data: blob:${ga ? ' https://*.google-analytics.com https://*.googletagmanager.com' : ''}`,
    `font-src 'self' ${here} data:`,
    "media-src 'self' blob:",
    `connect-src 'self' https://cloudflareinsights.com${ga ? ' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com' : ''}`,
    // SoundCloud's player, CM.com's ticket shop when it is shown inside the Invite page, and YouTube's player for the films on Home
    "frame-src 'self' https://w.soundcloud.com https://*.cm.com https://www.youtube-nocookie.com",
    "object-src 'none'",
    "base-uri 'self'",
    // forms go to the site itself; without JavaScript the pay buttons pass on to Stripe's pages
    "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
    "frame-ancestors 'self'",
  ].join('; ');
}

function guard(response: Response, url: URL) {
  let out = response;
  try {
    out.headers.set('X-Content-Type-Options', 'nosniff');
  } catch {
    // a ready-made redirect cannot be changed: take a copy that can
    out = new Response(response.body, response);
    out.headers.set('X-Content-Type-Options', 'nosniff');
  }
  const h = out.headers;
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  h.set('X-Frame-Options', 'SAMEORIGIN');
  h.set('Content-Security-Policy', policy(url));
  // browsers remember for a year to only come over https (not said on your own machine)
  if (url.protocol === 'https:') h.set('Strict-Transport-Security', 'max-age=31536000');
  if (PRIVATE.test(url.pathname)) {
    if (!h.has('Cache-Control')) h.set('Cache-Control', 'private, no-store');
    h.set('X-Robots-Tag', 'noindex');
  }
  return out;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { hostname, pathname, search, searchParams } = context.url;

  // one address for the site: www.modezero.nl goes to modezero.nl, same page
  if (hostname === 'www.modezero.nl') return Response.redirect(`https://modezero.nl${pathname}${search}`, 301);
  // if the Invite domain is pointed at this Worker, it lands on the Invite page
  if (hostname === 'thepartyinvite.nl' || hostname === 'www.thepartyinvite.nl') {
    return Response.redirect('https://modezero.nl/invite/', 301);
  }
  for (const [pattern, to] of FOLDERS) {
    if (pattern.test(pathname)) return context.redirect(to, 301);
  }
  // WordPress ?p=123 / ?page_id=123 links
  if (pathname === '/' && (searchParams.has('p') || searchParams.has('page_id'))) return context.redirect('/', 301);

  // what the page waited for (the database, CM.com, YouTube) goes along in the answer's Server-Timing header
  const { out, marks, ms } = await timed(() => next());
  const answer = guard(out, context.url);
  answer.headers.set('Server-Timing', serverTiming(marks, ms));
  return answer;
});
