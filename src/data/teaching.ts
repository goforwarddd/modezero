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
  // What access costs, in euros: one amount to start and then an amount every month. It is one
  // thing, not two: all lessons, every new lesson and the chat with Avi. Paid through Stripe (src/lib/pay.ts).
  once: 200,
  monthly: 45,
  // When the monthly amount starts. 'later': the start amount today and the first monthly amount
  // one month after. 'now': both together on the first day.
  monthlyStarts: 'later' as 'later' | 'now',
  // Whether the prices also show on the public Teaching page.
  showPrices: false,
};
