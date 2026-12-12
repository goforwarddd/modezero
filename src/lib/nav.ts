// The pages in the menu: the fixed ones and the shop. The shop is always in the menu (Jurgen,
// 11 December 2026), also while it has no products yet: the page then says it opens soon.
// Courses is in it only while the page is switched on (the admin, under Subscription).
import { site } from '~/data/site';
import { coursesOn } from './offer';

export async function menuOf(request: Request) {
  const courses = await coursesOn(request);
  return [...site.nav.filter((item) => courses || item.href !== '/courses/'), { href: '/shop/', label: 'Shop', about: 'Mode Zero to wear' }];
}
