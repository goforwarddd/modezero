export const site = {
  name: 'Mode Zero',
  url: 'https://modezero.nl',
  description:
    'Mode Zero makes places to dance kizomba: Afterworkz, the Tuesday social in Rotterdam, Invite, a party four times a year, and Douceur classes with Avi.',
  email: 'info@modezero.nl',
  bookings: 'bookings@modezero.nl',
  events: 'events@modezero.nl',
  social: {
    instagram: 'https://www.instagram.com/modezero/',
    afterworkzInstagram: 'https://www.instagram.com/afterworkzrotterdam',
    afterworkzFacebook: 'https://www.facebook.com/afterworkzrotterdam/',
    inviteInstagram: 'https://www.instagram.com/thepartyinvite/',
    soundcloud: 'https://soundcloud.com/modezero',
    facebook: 'https://www.facebook.com/modezerogroup',
    youtube: 'https://www.youtube.com/c/modezero',
  },
  // The names people look us up by on Instagram, shown next to the link on the home page.
  handles: {
    afterworkz: '@afterworkzrotterdam',
    invite: '@thepartyinvite',
  },
  // Shown in the bar, in the menu on a phone and at the foot of every page, in this order.
  // `about` is the one line under the name where the names stand large (menu and foot).
  nav: [
    { href: '/afterworkz/', label: 'Afterworkz', about: 'Every Tuesday' },
    { href: '/invite/', label: 'Invite', about: 'Four nights a year' },
    { href: '/teaching/', label: 'Teaching', about: 'Book us for a class' },
    { href: '/courses/', label: 'Courses', about: 'Learn Douceur at home' },
  ],
  // Named in the photo files themselves.
  photoCredit: 'RH-Fotografie',
  // not shown on the site (Jurgen, 8 December 2026); kept here so it is known who made Avi's portraits
  portraitCredit: 'Michel Klink Fotografie',
} as const;

export type Site = typeof site;
