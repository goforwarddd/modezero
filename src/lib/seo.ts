// Structured data (schema.org JSON-LD) for search engines.
import { site } from '~/data/site';
import type { LiveEvent } from './cm';

const abs = (path: string) => new URL(path, site.url).toString();

export const ORG_ID = `${site.url}/#organization`;

export function organizationLd() {
  return {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: site.name,
    alternateName: ['Mode Zéro', 'MODE zero', 'Modezero'],
    url: site.url,
    logo: abs('/favicon.svg'),
    image: abs('/og.jpg'),
    description: site.description,
    email: site.email,
    sameAs: [
      site.social.instagram,
      site.social.afterworkzInstagram,
      site.social.afterworkzFacebook,
      site.social.inviteInstagram,
      site.social.soundcloud,
    ],
  };
}

export function websiteLd() {
  return {
    '@type': 'WebSite',
    '@id': `${site.url}/#website`,
    url: site.url,
    name: site.name,
    publisher: { '@id': ORG_ID },
    inLanguage: 'en',
  };
}

/** An edition that is on sale at CM.com, as a DanceEvent. */
export function eventLd(e: LiveEvent | undefined, path: string) {
  if (!e?.startAt) return undefined;
  return {
    '@type': 'DanceEvent',
    name: e.name,
    startDate: e.startAt,
    endDate: e.endAt,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: abs(path),
    image: abs('/og.jpg'),
    organizer: { '@id': ORG_ID },
    location: e.venue
      ? {
          '@type': 'Place',
          name: e.venue,
          address: {
            '@type': 'PostalAddress',
            streetAddress: e.address,
            addressLocality: e.city,
            addressCountry: e.country ?? 'NL',
          },
        }
      : undefined,
    offers: e.shopUrl
      ? e.tickets
          .filter((t) => typeof t.price === 'number')
          .map((t) => ({
            '@type': 'Offer',
            name: t.name,
            price: t.price,
            priceCurrency: 'EUR',
            url: e.shopUrl,
            availability: t.state === 'sold-out' ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
          }))
      : undefined,
  };
}

export function graph(...nodes: (object | undefined)[]) {
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes.filter(Boolean) }).replace(/</g, '\\u003c');
}
