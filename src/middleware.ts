import { defineMiddleware } from 'astro:middleware';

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

export const onRequest = defineMiddleware((context, next) => {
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

  return next();
});
