// The pages in the menu: the fixed ones and the shop. The shop is always in the menu (Jurgen,
// 11 December 2026), also while it has no products yet: the page then says it opens soon.
import { site } from '~/data/site';

export async function menuOf(_request: Request) {
  return [...site.nav, { href: '/shop/', label: 'Shop', about: 'Mode Zero to wear' }];
}
