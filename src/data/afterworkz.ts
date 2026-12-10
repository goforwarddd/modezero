// Afterworkz, the Tuesday social. The next date is worked out by src/lib/afterworkz.ts.
// Empty values are left off the page, so nothing unconfirmed is shown.

export interface Special {
  /** The Tuesday it is about, YYYY-MM-DD. */
  date: string;
  /** A name for a special edition, for example "Summer edition". */
  title?: string;
  /** Another place than usual, for that night only. */
  venue?: string;
  /** No Afterworkz that week. */
  cancelled?: boolean;
  note?: string;
}

export const afterworkz = {
  /** 0 = Sunday … 2 = Tuesday. */
  weekday: 2,
  city: 'Rotterdam',
  // The address is from Reza (9 December 2026). Times and entry are not confirmed yet: left empty, they stay off the page.
  venue: { name: '', address: 'Stadhuisplein 17, 3012 AR Rotterdam', mapUrl: 'https://www.google.com/maps/search/?api=1&query=Stadhuisplein+17%2C+3012+AR+Rotterdam' },
  doors: '',
  until: '',
  entry: '',
  specials: [] as Special[],
  // The best photos of the Tuesdays, in the four rows that drift past by themselves
  // (keys under media-src/afterworkz/).
  best: [
    ['oct-057', 'sep-008', 'sep-001', 'oct-014'],
    ['sep-041', 'oct-003', 'sep-053', 'oct-027'],
    ['oct-001', 'oct-033', 'sep-036', 'oct-020'],
    ['sep-061', 'oct-039', 'sep-068', 'sep-026'],
  ],
  // oct-… is October 2026, sep-… is September 2026. A few more of both nights are in the folder, ready to swap in.
  // Afterworkz away from its own floor (the page names no other venue). The folder keeps its old name.
  nabrasa: {
    // the few that show on the page, in one row (044 is the wide photo above them; more are in media-src/nabrasa/)
    best: ['001', '008', '039', '035', '006'],
  },
};
