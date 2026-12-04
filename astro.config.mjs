// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

// Addresses of the old WordPress site (and a few obvious guesses) that must keep working.
// thepartyinvite.nl and www are handled in src/middleware.ts.
const redirects = {
  '/artists': '/teaching/',
  '/about': '/',
  '/cod': '/code-of-conduct/',
  '/cookie-policy': '/privacy/',
  '/afterwork': '/afterworkz/',
  '/tickets': '/invite/',
  '/douceur': '/teaching/',
  '/courses': '/teaching/',
  '/contact': '/#contact',
};

export default defineConfig({
  site: 'https://modezero.nl',
  // WordPress used trailing slashes; keeping them means the old URLs keep their shape.
  trailingSlash: 'always',
  build: { format: 'directory' },
  output: 'static',
  adapter: cloudflare({ imageService: 'passthrough' }),
  // No logins on the public site, so no session storage is needed.
  session: false,
  redirects: Object.fromEntries(
    Object.entries(redirects).map(([from, to]) => [from, { status: 301, destination: to }]),
  ),
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
  devToolbar: { enabled: false },
});
