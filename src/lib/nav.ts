// The pages in the menu: the fixed ones, and the shop while it has something to show.
import { site } from '~/data/site';
import { shopOpen } from './shop';

export async function menuOf(request: Request) {
  const open = await shopOpen(request).catch(() => false);
  return open ? [...site.nav, { href: '/shop/', label: 'Shop', about: 'Mode Zero to wear' }] : site.nav;
}
