// Teaching: Avi and bookings (/teaching/), and his online course (/courses/, /account/).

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
  // Whether people sign in (email, then six digits) to get to the lessons.
  // When false, nobody can join yet: the Courses page says the course opens soon, and the login
  // page is one button that leads back to it.
  signIn: true,
  // For showing the site around: an extra "Go in" button on the login page that opens the
  // dashboard without an account. Set it to false before the site goes public.
  demo: true,
  // The lessons filmed so far, named after the films themselves (8 December 2026: six films).
  // `still` is a frame from the film, shown on the lesson's tile also while it is locked:
  // media-src/lessons/<still>.jpg, made by tools/lesson_stills.py.
  inside: [
    {
      part: 'Module 2',
      lessons: [
        { name: 'Breathing together', still: 'lessons/breathing-together' },
        { name: 'Recap', still: 'lessons/module-2-recap' },
      ],
    },
    {
      part: 'Module 3',
      lessons: [
        { name: 'Grounding: feet, knees, the floor', still: 'lessons/grounding' },
        { name: 'The basic counting', still: 'lessons/basic-counting' },
      ],
    },
    {
      part: 'Dictionary',
      lessons: [
        { name: 'Box breath', still: 'lessons/box-breath' },
        { name: 'Reset step', still: 'lessons/reset-step' },
      ],
    },
  ],
  // What the public Courses page shows of the lessons. No names and no number there, because
  // lessons keep being added (Jurgen, 8 December 2026).
  // `film`: ten seconds cut from the lessons, without sound, playing in a loop in the large frame
  // (public/video/course-promo.mp4 and its first picture, both made by tools/course_promo.py).
  film: {
    src: '/video/course-promo.mp4',
    poster: 'posters/course-promo',
    alt: 'Film from the lessons: two dancers take hands, step into a close embrace and turn',
  },
  // `peek`: two frames next to the film, dim and with a padlock: the lessons themselves.
  peek: [
    { still: 'lessons/breathing-together', alt: 'Two dancers stand side by side and smile' },
    { still: 'lessons/grounding', alt: 'Two dancers in a close embrace' },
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
