// Afterworkz, the Tuesday social. The next date is worked out by src/lib/afterworkz.ts.
// Empty values are left off the page, so nothing unconfirmed is shown.

export interface Special {
  /** The Tuesday it is about, YYYY-MM-DD. */
  date: string;
  /** A name for a special edition, for example "Na Brasa edition". */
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
  // TODO (Reza): confirm the current venue, times and entry, then fill these in.
  venue: { name: '', address: '', mapUrl: '' },
  doors: '',
  until: '',
  entry: '',
  specials: [] as Special[],
  // Photo sets on the page, newest first (keys from src/data/media.json, made by `npm run media`).
  galleries: [
    {
      title: 'October 2026',
      keys: ['oct-001', 'oct-003', 'oct-014', 'oct-020', 'oct-027', 'oct-029', 'oct-033', 'oct-035', 'oct-039', 'oct-046', 'oct-057'],
    },
    {
      title: 'September 2026',
      keys: ['sep-001', 'sep-008', 'sep-016', 'sep-021', 'sep-026', 'sep-036', 'sep-041', 'sep-053', 'sep-061', 'sep-066', 'sep-068'],
    },
  ],
  nabrasa: {
    shot: '1 July 2025',
    keys: ['004', '006', '008', '001', '035', '036', '039', '050', '045', '044'],
  },
};
