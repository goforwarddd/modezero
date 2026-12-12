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
  // Films of Avi dancing a demo, on the Teaching page (Reza, 12 December 2026; from the folder
  // "Avi Demo videos"). The films are public/video/<file>.mp4 (720 wide, made by
  // tools/demo_films.sh), the still each shows first is media-src/avi-demos/<still>.jpg.
  demos: [
    { file: 'avi-demo-1', still: 'avi-demos/demo-1', alt: 'Avi and his partner dance a demo in a studio, the class sitting around them' },
    { file: 'avi-demo-2', still: 'avi-demos/demo-2', alt: 'A demo in a hall with purple light, the class standing in a circle' },
    { file: 'avi-demo-3', still: 'avi-demos/demo-3', alt: 'A demo on a wooden floor, a full room watching' },
    { file: 'avi-demo-4', still: 'avi-demos/demo-4', alt: 'A slow demo in a close embrace, filmed from nearby' },
    { file: 'avi-demo-5', still: 'avi-demos/demo-5', alt: 'A demo at a festival, people watching from the side' },
    { file: 'avi-demo-6', still: 'avi-demos/demo-6', alt: 'A demo in a bright room at a festival' },
  ],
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
  // The lessons filmed so far, per module, named after the films themselves (8 December 2026: six films).
  //   id      the lesson's own key: a member's progress and notes hang on it, so never change one
  //   no      the number Avi gave the lesson in his course ("2.4"), where the film has one
  //   still   a frame from the film, shown with the lesson also while it is locked:
  //           media-src/lessons/<still>.jpg, made by tools/lesson_stills.py
  //   length  of the film, in seconds
  //   about   a few words under the name. First drafts, written from the captions in the films
  //           themselves. TODO (Avi): his own words.
  inside: [
    {
      part: 'Module 2',
      lessons: [
        {
          id: 'breathing-together',
          no: '2.4',
          name: 'Breathing together',
          still: 'lessons/breathing-together',
          length: 19,
          about: 'Breathe together before you move together. Think of the embrace as a box: a shape you share, not a struggle.',
        },
        { id: 'module-2-recap', no: '', name: 'Recap', still: 'lessons/module-2-recap', length: 63, about: 'Module 2 once more, in one minute.' },
      ],
    },
    {
      part: 'Module 3',
      lessons: [
        {
          id: 'grounding',
          no: '3.1',
          name: 'Grounding: feet, knees, the floor',
          still: 'lessons/grounding',
          length: 289,
          about: 'Where the softness starts: your feet, your knees and the floor. Stay upright and keep your intention forward, also when you step back.',
        },
        {
          id: 'basic-counting',
          no: '3.4',
          name: 'The basic counting',
          still: 'lessons/basic-counting',
          length: 428,
          about: 'The basic step on the count, and how sinking the hip stretches a count of four to eight.',
        },
      ],
    },
    {
      part: 'Dictionary',
      lessons: [
        { id: 'box-breath', no: '', name: 'Box breath', still: 'lessons/box-breath', length: 139, about: 'A way of breathing that brings calm into the embrace. Keep the breath through your nose.' },
        {
          id: 'reset-step',
          no: '',
          name: 'Reset step',
          still: 'lessons/reset-step',
          length: 162,
          about: 'A small step to find each other again. Keep it small, about half your foot, and roll through the foot on the last one.',
        },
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
  // Whether the Courses page is on the site at all: in the menu, at /courses/, and in the buttons
  // that lead to it. Off for now (Reza, 12 December 2026: hidden, not deleted). The owner switches
  // it in the admin, under Subscription; this is what counts until someone saves there.
  pageOn: false,
};
