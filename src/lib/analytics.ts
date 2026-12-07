// Google Analytics 4 on the site. A visit is only counted after the visitor says yes in the small
// card about cookies (src/components/Consent.astro, src/scripts/consent.ts). The numbers come back
// in the admin under Analytics (src/lib/ga.ts).
import { getEnv } from './env';

/**
 * The measurement ID of the GA4 property (it looks like G-AB12CD34EF), from GA_MEASUREMENT_ID.
 * Without one nothing is counted, and nobody is asked anything.
 */
export function gaId() {
  const id = getEnv('GA_MEASUREMENT_ID')?.toUpperCase();
  return id && /^G-[A-Z0-9]{4,16}$/.test(id) ? id : undefined;
}

/** Pages that are never counted: the admin is the crew at work. */
export const counted = (pathname: string) => !pathname.startsWith('/admin');
