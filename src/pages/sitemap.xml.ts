import { course } from '~/data/teaching';
import type { APIRoute } from 'astro';

export const prerender = true;

// Every public page. Add a line when a page is added.
const PAGES = [
  { loc: '/', changefreq: 'weekly', priority: '1.0' },
  { loc: '/afterworkz/', changefreq: 'weekly', priority: '0.9' },
  { loc: '/invite/', changefreq: 'weekly', priority: '0.9' },
  { loc: '/tickets/', changefreq: 'daily', priority: '0.8' },
  { loc: '/teaching/', changefreq: 'monthly', priority: '0.8' },
  // only while the page is on as written in src/data/teaching.ts (this list is made when the site is built)
  ...(course.pageOn ? [{ loc: '/courses/', changefreq: 'monthly', priority: '0.8' }] : []),
  { loc: '/code-of-conduct/', changefreq: 'yearly', priority: '0.2' },
  { loc: '/privacy/', changefreq: 'yearly', priority: '0.2' },
  { loc: '/terms/', changefreq: 'yearly', priority: '0.2' },
];

export const GET: APIRoute = ({ site }) => {
  const base = site!.toString().replace(/\/$/, '');
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    PAGES.map((p) => `  <url><loc>${base}${p.loc}</loc><changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`).join('\n') +
    '\n</urlset>\n';
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
};
