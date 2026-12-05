// Teaching: Avi, bookings, and the online course that is being filmed.

export const avi = {
  name: 'Avinash',
  short: 'Avi',
  // Facts from the old site's artist page. TODO (Avi): replace with his own words.
  facts: [
    'Started dancing kizomba in early 2015',
    'Teaching since late 2017',
    'Has taught in Russia, Ukraine, Norway, Sweden and the Netherlands',
    'Urban kiz, tarraxa and Douceur',
  ],
  portraits: ['avi/7578', 'avi/7611', 'avi/7553'],
};

export const bookingKinds = ['Workshop', 'Festival', 'Weekly classes', 'Private class', 'Something else'];

export const course = {
  // Whether people sign in (email, then six digits) before they get to the courses.
  // When false, the login page is one button that leads straight to /courses/.
  signIn: true,
  // For showing the site around: an extra "Go in" button on the login page that opens the
  // dashboard without an account. Set it to false before the site goes public.
  demo: true,
  // Names taken from the lesson files filmed so far.
  inside: [
    { part: 'Module 2', lessons: ['Breathing together'] },
    { part: 'Module 3', lessons: ['Grounding: feet, knees, the floor', 'The basic counting'] },
    { part: 'Dictionary', lessons: ['Box breath', 'Reset step', 'Croissant'] },
  ],
  // What can be bought, in euros. Paying itself (Stripe) is not connected yet.
  // The course: all lessons, paid once. The membership: new lessons as they are filmed and the chat with Avi, per month.
  once: 200,
  monthly: 45,
  // Whether the prices also show on the public Teaching page.
  showPrices: false,
};
