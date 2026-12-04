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
  // Shown in the header and footer, in this order.
  nav: [
    { href: '/afterworkz/', label: 'Afterworkz' },
    { href: '/invite/', label: 'Invite' },
    { href: '/teaching/', label: 'Teaching' },
  ],
  // Named in the photo files themselves.
  photoCredit: 'RH-Fotografie',
  portraitCredit: 'Michel Klink Fotografie',
} as const;

export type Site = typeof site;
