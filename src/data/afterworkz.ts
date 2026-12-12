// Afterworkz, the Tuesday social. The next date is worked out by src/lib/afterworkz.ts.
// Empty values are left off the page, so nothing unconfirmed is shown.

import type { LightName } from './lights';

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

interface VibePhoto {
  key: string;
  alt: string;
  at?: string;
}
export interface Vibe {
  id: string;
  light: LightName;
  title: string;
  line: string;
  flip?: boolean;
  tint?: boolean;
  back: VibePhoto;
  photos: VibePhoto[];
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
  // The line above the theme nights (Reza, 12 December 2026; his words were "Unwind your Tuesday in
  // the evening with a dance and delight").
  quote: 'Unwind your Tuesday evening with a dance and delight.',
  // The theme nights the site came with, each a part of the page with its own light
  // (src/components/Vibe.astro). The crew change them, hide them and add others in the admin
  // (/admin/photos/, src/lib/themes.ts): from the first save a night counts as it is there.
  // The page names no venue, and neither do the file names. Photos in which a venue's name can be
  // read are left out. `back` is the wide photo behind, `photos` the row that travels past.
  // `at` says which part of a photo stays in view where it is cut upright (a phone).
  vibes: [
    {
      id: 'halloween',
      light: 'hal',
      title: 'Halloween',
      line: 'Tape across the windows, masks on the dance floor.',
      back: { key: 'afterworkz/hal-back', alt: 'Yellow tape that reads do not enter, crossed over a window with warm lights behind it' },
      photos: [
        { key: 'afterworkz/hal-1', alt: 'A couple dancing close, he with a red devil mask pushed up on his head', at: '58% 50%' },
        { key: 'afterworkz/hal-3', alt: 'A woman laughs while she dances with someone in a hood and a white mask', at: '62% 50%' },
        { key: 'afterworkz/hal-4', alt: 'A couple dancing forehead to forehead in pink light, she with a mask over her eyes', at: '40% 50%' },
        { key: 'afterworkz/hal-2', alt: 'A woman in a blue top smiles at the camera while she dances', at: '84% 50%' },
        { key: 'afterworkz/hal-5', alt: 'A couple dancing, he with devil horns and a red bandana', at: '40% 50%' },
      ],
    },
    {
      id: 'mirror-ball',
      light: 'ball',
      title: 'Under the mirror ball',
      line: 'A full floor in pink and violet light.',
      flip: true,
      tint: true,
      back: { key: 'afterworkz/ball-back', alt: 'A full dance floor under a mirror ball, in black and white', at: '50% 30%' },
      photos: [
        { key: 'afterworkz/ball-1', alt: 'A couple dancing cheek to cheek in pink light', at: '55% 50%' },
        { key: 'afterworkz/ball-2', alt: 'A woman smiles with her eyes closed while she dances in an embrace', at: '45% 50%' },
        { key: 'afterworkz/ball-3', alt: 'A couple dancing close in violet light', at: '50% 50%' },
        { key: 'afterworkz/ball-4', alt: 'A man in a cap grins while he dances', at: '45% 50%' },
        { key: 'afterworkz/ball-5', alt: 'A woman looks down and smiles while she dances with a man in a green jersey', at: '50% 50%' },
      ],
    },
    {
      id: 'up-close',
      light: 'cafe',
      title: 'Up close',
      line: 'A small room, red light and the DJ within reach.',
      back: { key: 'afterworkz/cafe-back', alt: 'A small room full of dancing couples in red light' },
      photos: [
        { key: 'afterworkz/cafe-3', alt: 'A couple dancing forehead to forehead in the middle of a full floor', at: '48% 50%' },
        { key: 'afterworkz/cafe-2', alt: 'A DJ with headphones on, seen from behind, with the dance floor in green and blue light in front of him', at: '25% 50%' },
        { key: 'afterworkz/cafe-1', alt: 'A couple dancing palm to palm in red light', at: '50% 50%' },
        { key: 'afterworkz/cafe-4', alt: 'A woman in a red top smiles while she dances, green light on her partner', at: '38% 50%' },
        { key: 'afterworkz/cafe-5', alt: 'A woman laughs in a close embrace', at: '55% 50%' },
      ],
    },
  ] satisfies Vibe[],
  nabrasa: {
    // the few that show on the page, in one row (044 is the wide photo above them; more are in media-src/nabrasa/)
    best: ['001', '008', '039', '035', '006'],
  },
};
