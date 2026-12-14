// Everything that moves on the site, in one file:
// the handwriting, the light that changes per mode, the drifting frames, the chalk marks,
// the photo viewer, the playlist player, the pile of old prints and the forms.
// People who ask their device for less motion get the finished states without the movement.

import { LIGHTS, SYMBOL, isLight, rgb, type Light, type LightName } from '~/data/lights';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
const root = document.documentElement;
const body = document.body;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const remember = {
  get: (k: string) => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      sessionStorage.setItem(k, v);
    } catch {
      /* private mode: the intro simply plays again */
    }
  },
};

/* ── The handwriting (home) ──────────────────────────────────────────────────────────────────
   Each centre-line stroke is drawn in turn inside the mask, timed word by word, at about
   100 beats a minute: KIZOMBA, then MADE, ME, DO, IT on the beat. */
const strokes = $$<SVGPathElement>('#hw-mask .hw');
const full = $<SVGRectElement>('#hw-full');
// start and length of each word, in milliseconds
const WORDS = [
  [0, 1900],
  [2050, 560],
  [2660, 500],
  [3300, 500],
  [3850, 420],
];

/* The room lights up by itself while the handwriting is written; scrolling can only open it further.
   Both are a value from 0 (dark) to 1 (open); the larger of the two counts. */
const room = { self: 0, scroll: 0 };
const showRoom = () => $('#zero .dark')?.style.setProperty('--r', lerp(-30, 140, Math.max(room.self, room.scroll)).toFixed(1));
// the photo of the room fades in once it has arrived, so a slow connection never makes it pop in
const roomPhoto = $<HTMLImageElement>('#zero .room');
if (roomPhoto) {
  const arrived = () => roomPhoto.classList.add('in');
  if (roomPhoto.complete) arrived();
  else roomPhoto.addEventListener('load', arrived, { once: true });
}
function lightUp(ms: number, wait = 0) {
  if (reduce) {
    room.self = 1;
    return showRoom();
  }
  let from = 0;
  const step = (now: number) => {
    from ||= now + wait;
    room.self = ease(clamp((now - from) / ms));
    showRoom();
    if (now - from < ms) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function finishHand() {
  if (full) full.style.opacity = '1';
  body.classList.add('intro-done');
  // a later visit: the lettering is simply there, and the light comes up a little quicker
  lightUp(1600, 150);
}

function drawHand() {
  if (!full || !strokes.length) return;
  if (reduce || typeof strokes[0].animate !== 'function') return finishHand();
  const t0 = 500;
  let end = 0;
  WORDS.forEach(([start, dur], w) => {
    const ss = strokes.filter((p) => Number(p.dataset.w) === w);
    const letters = new Set(ss.map((p) => p.dataset.l)).size;
    // a short lift of the pen between letters
    const lift = letters > 1 ? Math.min(70, (dur * 0.1) / (letters - 1)) : 0;
    const total = ss.reduce((a, p) => a + Number(p.dataset.len), 0);
    const drawTime = dur - lift * (letters - 1);
    let t = t0 + start;
    let prev: string | undefined;
    ss.forEach((p) => {
      if (prev !== undefined && p.dataset.l !== prev) t += lift;
      prev = p.dataset.l;
      const d = Math.max(50, drawTime * (Number(p.dataset.len) / total));
      p.animate([{ strokeDashoffset: 1.05 }, { strokeDashoffset: 0 }], {
        duration: d,
        delay: t,
        easing: 'cubic-bezier(.45,.05,.35,1)',
        fill: 'both',
      });
      t += d;
      end = Math.max(end, t);
    });
  });
  // then the mask opens fully, so the finished lettering is exactly the drawn original
  full.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: end + 60, fill: 'both' });
  // the room behind it lights up slowly all the while, and is fully there a moment after the last word
  lightUp(end + 700, 200);
  setTimeout(() => {
    body.classList.add('intro-done');
    remember.set('mz-intro', '1');
  }, end + 180);
}

/* ── The admin's menu on a page of its own (Photos, Shop) ──────────────────────────────────── */
// On a phone the admin's menu is a row to slide through: bring the place of the page that is open into sight.
{
  const menu = $('[data-admin-menu]');
  const open = menu && $('[aria-current]', menu);
  if (menu && open) menu.scrollLeft = open.offsetLeft - (menu.clientWidth - open.offsetWidth) / 2;
}

/* ── The lettering gives way to the mouse ──────────────────────────────────────────────────── */
// Every letter of "Kizomba made me do it" is its own shape (Hand.astro). A mouse that moves across
// the lettering takes the letters near it along a little, the way it is going, and they swing back
// by themselves. Only with a mouse, only once the lettering is written, and not for someone who
// asked for less motion. All sizes are in the drawing's own units (it is 937 wide).
const handLetters = $$<SVGGElement>('#zero .hand .hl');
const handDrawing = $<SVGSVGElement>('#zero .hand svg');
if (handDrawing && handLetters.length && !reduce && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const REACH = 170; // how far from the mouse a letter still feels it
  const PUSH = 0.05; // how much of the mouse's way a letter takes over
  const MOST = 10; // the furthest a letter leaves its place
  const TURN = 0.25; // degrees it leans per unit it has moved sideways
  const moved = handLetters.map((el) => ({ el, cx: Number(el.dataset.x), cy: Number(el.dataset.y), x: 0, y: 0, vx: 0, vy: 0, key: '' }));
  let before: { x: number; y: number; t: number } | null = null;
  let swinging = false;
  let then = 0;
  const swing = (now: number) => {
    const f = Math.min(2.5, (now - then) / 16.7 || 1);
    then = now;
    let alive = false;
    moved.forEach((m) => {
      // a soft spring back to its place
      m.vx = (m.vx - m.x * 0.055 * f) * 0.87 ** f;
      m.vy = (m.vy - m.y * 0.055 * f) * 0.87 ** f;
      m.x += m.vx * f;
      m.y += m.vy * f;
      const far = Math.hypot(m.x, m.y);
      if (far > MOST) {
        m.x *= MOST / far;
        m.y *= MOST / far;
      }
      if (far + Math.hypot(m.vx, m.vy) < 0.03) m.x = m.y = m.vx = m.vy = 0;
      else alive = true;
      const key = `${m.x.toFixed(2)} ${m.y.toFixed(2)}`;
      if (key === m.key) return;
      m.key = key;
      if (m.x || m.y) m.el.setAttribute('transform', `translate(${key}) rotate(${(m.x * TURN).toFixed(2)} ${m.cx} ${m.cy})`);
      else m.el.removeAttribute('transform');
    });
    swinging = alive;
    if (alive) requestAnimationFrame(swing);
  };
  const stage = handDrawing.closest('section') ?? handDrawing;
  stage.addEventListener(
    'pointermove',
    (event) => {
      const e = event as PointerEvent;
      if (e.pointerType !== 'mouse' || !body.classList.contains('intro-done')) return;
      const screen = handDrawing.getScreenCTM();
      if (!screen) return;
      // where the mouse is on the drawing itself, whatever size the drawing has on the screen
      const to = screen.inverse();
      const x = to.a * e.clientX + to.c * e.clientY + to.e;
      const y = to.b * e.clientX + to.d * e.clientY + to.f;
      const was = before;
      before = { x, y, t: e.timeStamp };
      // the first move, or one after a rest, has no way yet
      if (!was || e.timeStamp - was.t > 140) return;
      let dx = x - was.x;
      let dy = y - was.y;
      const way = Math.hypot(dx, dy);
      if (way < 0.2) return;
      // a quick flick counts for no more than a firm stroke
      const firm = Math.min(way, 45) / way;
      dx *= firm;
      dy *= firm;
      moved.forEach((m) => {
        const away = Math.hypot(x - m.cx, y - m.cy);
        if (away >= REACH) return;
        const near = (1 - away / REACH) ** 2;
        m.vx += dx * PUSH * near;
        m.vy += dy * PUSH * near;
      });
      if (!swinging) {
        swinging = true;
        then = performance.now();
        requestAnimationFrame(swing);
      }
    },
    { passive: true },
  );
  stage.addEventListener('pointerleave', () => (before = null));
}

/* ── Scroll: the hero, the light of each mode, the bar and the drift of the frames ─────────── */
const zero = $('#zero');
const hand = $('#zero .hand');
const stage = $('#zero .stage');
const dark = $('#zero .dark');
const say = $('#zero .say');
const words = $$('#zero .say span');
const cue = $('#zero .cue');
const bar = $('#bar');
const lit = $$('[data-light]');
const drifting = reduce ? [] : $$('[data-speed]');
// rows of photos that drift sideways by themselves (for someone who asked for less motion they
// stand still and scroll by hand): set up further down, under "The reels"
const reels = reduce || typeof Element.prototype.animate !== 'function' ? [] : $$('[data-reel]');

// the nights in other rooms (src/components/Vibe.astro): with "vibes" on <html> each is a long
// stretch of page with a stage that stays in view. Not for someone who asked for less motion.
const vibes = reduce ? [] : $$('[data-vibe]');
if (vibes.length) root.classList.add('vibes');

const pageLightName = ((body.dataset.pageLight as LightName) in LIGHTS ? body.dataset.pageLight : 'zero') as LightName;
const pageLight = LIGHTS[pageLightName];
const mix = (A: Light, B: Light, t: number) => A.map((c, i) => c.map((v, j) => lerp(v, B[i][j], t))) as Light;

let vh = innerHeight;
let zeroTop = 0;
let zeroH = 1;
let tops: number[] = [];
let geo: { el: HTMLElement; mid: number; s: number; ty: number }[] = [];
let rooms: { el: HTMLElement; top: number; h: number; key: string }[] = [];
// What moves with the scroll on a page that asks for it (the Teaching page): each element with
// data-flow gets a number in --f that follows the scroll, and the styles do the rest.
//   focus  0 to 1 while it comes onto the screen (then it is marked data-on and left alone)
//   read   0 to 1.1 while a paragraph is read down: its words light up one after the other
//   pass   -1 to 1 while it crosses the screen
//   hero   0 to 1 over the first screen of the page
// Not for someone who asked for less motion: then nothing is hidden and nothing moves.
const flowing = reduce ? [] : $$('[data-flow]');
if (flowing.length) root.classList.add('flowing');
let flows: { el: HTMLElement; kind: string; top: number; h: number; key: string }[] = [];
// a paragraph that lights up word by word: each word becomes a span that knows its place (--i, 0 to 1)
flowing
  .filter((el) => el.dataset.flow === 'read')
  .forEach((el) => {
    const words: HTMLElement[] = [];
    const walk = (node: Node) =>
      [...node.childNodes].forEach((child) => {
        if (child.nodeType === 1) return walk(child);
        if (child.nodeType !== 3) return;
        const parts = document.createDocumentFragment();
        (child.textContent ?? '').split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) return parts.append(part);
          const word = document.createElement('span');
          word.className = 'w';
          word.textContent = part;
          words.push(word);
          parts.append(word);
        });
        child.replaceWith(parts);
      });
    walk(el);
    words.forEach((word, i) => word.style.setProperty('--i', (i / Math.max(1, words.length)).toFixed(4)));
  });
// a night whose photos were asked for already: they wait at the side of the screen, where the
// browser does not fetch them by itself until they are close
const fetched = new WeakSet<HTMLElement>();
let lastKey = '';
let lastY = scrollY;
let barAt: '' | 'ride' | 'away' | 'stuck' = '';
let barH = 96;
let ticking = false;

function measure() {
  vh = innerHeight;
  if (zero) {
    const r = zero.getBoundingClientRect();
    zeroTop = r.top + scrollY;
    zeroH = r.height;
  }
  if (bar) barH = bar.offsetHeight || barH;
  tops = lit.map((m) => m.getBoundingClientRect().top + scrollY);
  rooms = vibes.map((el) => {
    const r = el.getBoundingClientRect();
    return { el, top: r.top + scrollY, h: r.height, key: '' };
  });
  flows = flowing.map((el) => {
    const r = el.getBoundingClientRect();
    return { el, kind: el.dataset.flow ?? '', top: r.top + scrollY, h: r.height, key: '' };
  });
  geo = drifting.map((el) => {
    const r = el.getBoundingClientRect();
    const ty = geo.find((g) => g.el === el)?.ty ?? 0;
    return { el, mid: r.top + scrollY + r.height / 2 - ty, s: Number(el.dataset.speed), ty };
  });
}

function frame() {
  ticking = false;
  const y = scrollY;
  if (y > 8) body.classList.add('scrolled');

  // the bar. At the top of a page it is part of the page ('ride'): it has nothing behind it and
  // leaves with the page, so no wordmark or photo slides under the Ø or the menu. Further down it
  // is out of the way ('away'). On the way back up it returns on a strip you can see through
  // ('stuck') and keeps that strip until the page is at its top again. A page that opens
  // somewhere down (a link to a part of it) starts with the strip, to keep the menu in reach.
  if (bar) {
    const down = y > lastY + 4;
    const up = y < lastY - 4;
    let to = barAt;
    if (y <= 2) to = 'ride';
    else if (!to) to = y < barH ? 'ride' : 'stuck';
    else if (to === 'ride') to = y < barH ? 'ride' : 'away';
    else if (to === 'away') to = up ? 'stuck' : 'away';
    else if (down) to = 'away';
    if (to !== barAt) {
      // gone with the page already: it takes its place above the screen at once, without a slide
      const quiet = barAt === 'ride' && to === 'away';
      if (quiet) bar.style.transition = 'none';
      bar.classList.toggle('stuck', to === 'stuck');
      bar.classList.toggle('away', to === 'away');
      if (quiet) {
        void bar.offsetHeight;
        bar.style.transition = '';
      }
      barAt = to;
    }
  }
  lastY = y;

  // home: the handwriting moves up to make place for the sentence (the room behind it lights up by itself,
  // or with the scroll when someone moves on before that)
  if (zero && dark && say) {
    const p = clamp((y - zeroTop) / Math.max(1, zeroH - vh));
    room.scroll = ease(seg(p, 0.03, 0.5));
    showRoom();
    stage?.style.setProperty('--m', seg(p, 0.2, 0.6).toFixed(3));
    if (hand && !reduce) {
      const k = ease(seg(p, 0.08, 0.58));
      const shrink = innerWidth < 700 ? 0.16 : 0.34;
      hand.style.transform = `translate3d(0,${(-k * vh * 0.21).toFixed(1)}px,0) scale(${(1 - k * shrink).toFixed(4)})`;
    }
    say.style.opacity = seg(p, 0.44, 0.54).toFixed(3);
    const n = words.length;
    words.forEach((w, i) => {
      w.style.opacity = (0.14 + 0.86 * seg(p, 0.5 + (i / n) * 0.38, 0.5 + ((i + 1) / n) * 0.38 + 0.03)).toFixed(3);
    });
    if (cue) cue.style.opacity = (1 - seg(p, 0, 0.06)).toFixed(3);
  }

  // the light: start from the page's own, then mix in each section's as it comes up from below
  // the Ø in the bar changes colour with it
  let st = pageLight;
  let ink = SYMBOL[pageLightName];
  lit.forEach((m, i) => {
    const t = clamp((y + vh - tops[i]) / (vh * 0.6));
    const name = m.dataset.light as LightName;
    const next = LIGHTS[name];
    if (t > 0 && next) {
      st = mix(st, next, ease(t));
      ink = ink.map((v, j) => lerp(v, SYMBOL[name][j], ease(t)));
    }
  });
  const key = [...st.flat(), ...ink].map((v) => Math.round(v)).join();
  if (key !== lastKey) {
    lastKey = key;
    root.classList.toggle('on-light', isLight(st[0]));
    root.style.setProperty('--base', rgb(st[0]));
    root.style.setProperty('--g1', rgb(st[1]));
    root.style.setProperty('--g2', rgb(st[2]));
    root.style.setProperty('--symbol', rgb(ink));
  }

  // the vibes: the window opens while a night comes up, the row of photos travels while it stays,
  // and the window closes again while it leaves
  rooms.forEach((g) => {
    if (!fetched.has(g.el) && y + vh * 2.5 > g.top && y < g.top + g.h + vh) {
      fetched.add(g.el);
      $$<HTMLImageElement>('img', g.el).forEach((img) => (img.loading = 'eager'));
    }
    const run = Math.max(1, g.h - vh);
    const p = clamp((y - g.top) / run);
    const into = clamp((y + vh - g.top) / vh);
    const out = clamp((y - g.top - run) / vh);
    const w = Math.min(ease(seg(into, 0.12, 0.98)), 1 - ease(seg(out, 0.02, 0.88)));
    const key = `${w.toFixed(3)} ${p.toFixed(4)}`;
    if (key === g.key) return;
    g.key = key;
    g.el.style.setProperty('--w', w.toFixed(3));
    g.el.style.setProperty('--p', p.toFixed(4));
    g.el.style.setProperty('--q', seg(p, 0.04, 0.96).toFixed(4));
  });

  // what moves with the scroll (the Teaching page)
  flows.forEach((g) => {
    let v: number;
    if (g.kind === 'focus') v = ease(seg((y + vh - g.top) / vh, 0.03, 0.24));
    else if (g.kind === 'read') v = seg(y + vh * 0.86 - g.top, 0, g.h + vh * 0.38) * 1.1;
    else if (g.kind === 'pass') v = clamp((y + vh / 2 - (g.top + g.h / 2)) / (vh / 2 + g.h / 2), -1, 1);
    else v = clamp(y / (vh * 0.9));
    const key = v.toFixed(3);
    if (key === g.key) return;
    g.key = key;
    g.el.style.setProperty('--f', key);
    // by the number as it is written, so a line that stops a hair short of 1 is still let go
    if (g.kind === 'focus') g.el.toggleAttribute('data-on', key === '1.000');
  });

  // frames drift a little against the scroll
  const c = y + vh / 2;
  geo.forEach((g) => {
    const d = g.mid - c;
    if (Math.abs(d) < vh * 1.6) {
      g.ty = d * g.s;
      g.el.style.transform = `translate3d(0,${g.ty.toFixed(1)}px,0)`;
    }
  });
}

const tick = () => {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(frame);
  }
};
addEventListener('scroll', tick, { passive: true });
addEventListener('resize', () => {
  measure();
  tick();
});
addEventListener('load', () => {
  measure();
  tick();
});
const main = $('main');
if (main && 'ResizeObserver' in window) {
  new ResizeObserver(() => {
    measure();
    tick();
  }).observe(main);
}

/* ── The menu on a phone: the pages by name on a sheet of their own ───────────────────────── */
// "Menu" in the bar is a link to the foot of the page, where the same names stand large: that is
// what it does without this script. With it, the word opens the sheet (src/components/Header.astro).
const menu = $<HTMLDialogElement>('#menu');
const menuOpen = $<HTMLAnchorElement>('[data-menu-open]');
if (menu && menuOpen && typeof menu.showModal === 'function') {
  menuOpen.setAttribute('role', 'button');
  menuOpen.setAttribute('aria-haspopup', 'dialog');
  const open = (e: Event) => {
    e.preventDefault();
    if (!menu.open) menu.showModal();
  };
  menuOpen.addEventListener('click', open);
  // a button also answers to the space bar
  menuOpen.addEventListener('keydown', (e) => e.key === ' ' && open(e));
  // wide enough for the names in the bar again (a phone turned on its side): the sheet is not needed
  matchMedia('(min-width: 720px)').addEventListener('change', (m) => m.matches && menu.open && menu.close());
  // back from another page with the back button: the page returns as it was left, so close the sheet
  addEventListener('pageshow', (e) => e.persisted && menu.open && menu.close());
}

// The course used to be a part of the Teaching page. A link from then lands on its own page now.
if (location.pathname === '/teaching/' && location.hash === '#course') location.replace('/courses/');

/* ── Chalk marks draw when they come into view; film clips play only while visible ─────────── */
// the clips on the home page, and the short film from the lessons on the Courses page
const FILMS = '.frame video, .tile-film video';
if ('IntersectionObserver' in window) {
  const marks = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('on');
          marks.unobserve(e.target);
        }
      }),
    { threshold: 0.9 },
  );
  $$('[data-mark]').forEach((el) => marks.observe(el));

  if (!reduce) {
    const films = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          const v = e.target as HTMLVideoElement;
          if (e.isIntersecting) v.play().catch(() => {});
          else v.pause();
        }),
      { threshold: 0.25 },
    );
    $$<HTMLVideoElement>(FILMS).forEach((v) => films.observe(v));
  }
} else {
  $$('[data-mark]').forEach((el) => el.classList.add('on'));
}
// with reduced motion the clips do not start by themselves: a tap plays or pauses one
if (reduce) {
  $$<HTMLVideoElement>(FILMS).forEach((v) => {
    v.addEventListener('click', () => (v.paused ? v.play().catch(() => {}) : v.pause()));
  });
}

/* ── The reels: rows of photos at an angle that drift sideways by themselves ───────────────── */
// A row holds its photos several times over: one set in front, the photos themselves, and as many
// sets behind as it takes to fill the width. It slides one set's width and starts over, which
// nobody sees. Every other row goes the other way, each at its own slow pace.
// A reel stands still for as long as there is a reason in `stops`: it is not on screen, a photo
// has the keyboard focus, the viewer is open, or someone pressed pause.
// `tabbing`: someone is going through the page with the Tab key. Only then does a photo that gets
// the focus hold its reel (the browser also hands the focus back to a photo after the viewer
// closes, and for someone with a mouse the rows should then simply carry on).
let tabbing = false;
if (reels.length) {
  addEventListener('keydown', (e) => e.key === 'Tab' && (tabbing = true), true);
  addEventListener('pointerdown', () => (tabbing = false), true);
}
reels.forEach((reel) => {
  const tilt = $('.reel-tilt', reel);
  if (!tilt) return;
  reel.classList.add('live');
  const rows = $$('.reel-row', tilt).map((el, i) => ({
    el,
    own: $$<HTMLAnchorElement>('a', el),
    back: i % 2 === 1,
    pace: [1, 0.84, 1.1, 0.92][i % 4],
    start: (i * 0.37) % 1,
    step: 0,
    time: 1,
    anim: null as Animation | null,
  }));
  type Row = (typeof rows)[number];
  const stops = new Set<string>(['away']);
  const still = () => stops.size > 0;

  const copy = (a: HTMLAnchorElement) => {
    const c = a.cloneNode(true) as HTMLAnchorElement;
    c.dataset.copy = '';
    c.tabIndex = -1;
    c.setAttribute('aria-hidden', 'true');
    return c;
  };
  // where a row is in its round, from 0 to 1
  const phase = (r: Row) => (r.anim ? ((Number(r.anim.currentTime) || 0) % r.time) / r.time : r.start);
  const run = (r: Row, at: number) => {
    r.anim?.cancel();
    r.el.style.transform = '';
    r.anim = r.el.animate([{ transform: `translate3d(${-r.step}px,0,0)` }, { transform: `translate3d(${-2 * r.step}px,0,0)` }], {
      duration: r.time,
      iterations: Infinity,
      direction: r.back ? 'reverse' : 'normal',
    });
    r.anim.currentTime = at * r.time;
    if (still()) r.anim.pause();
  };
  const lay = () => {
    const width = tilt.offsetWidth;
    rows.forEach((r) => {
      const first = r.own[0];
      const last = r.own[r.own.length - 1];
      if (!first || !first.offsetHeight) return;
      if (!r.el.querySelector('[data-copy]')) r.el.prepend(...r.own.map(copy));
      const gap = parseFloat(getComputedStyle(r.el).columnGap) || 0;
      const step = last.offsetLeft + last.offsetWidth + gap - first.offsetLeft;
      const sets = 2 + Math.ceil(width / step);
      while (r.el.children.length < sets * r.own.length) r.el.append(...r.own.map(copy));
      if (r.anim && Math.abs(step - r.step) < 0.5) return;
      const at = phase(r);
      r.step = step;
      // a tenth of the row's height a second or so: slow enough to look at a photo as it passes
      r.time = (step / Math.max(14, first.offsetHeight * 0.09 * r.pace)) * 1000;
      if (r.el.dataset.kept === undefined) run(r, at);
    });
  };
  const go = () => rows.forEach((r) => (still() ? r.anim?.pause() : r.anim?.play()));
  const stop = (why: string, on: boolean) => {
    if (on) stops.add(why);
    else stops.delete(why);
    go();
  };

  lay();
  if ('ResizeObserver' in window) new ResizeObserver(lay).observe(reel);
  else addEventListener('resize', lay);

  // only while it is on screen; and its photos are fetched a screen ahead, because most of a row is
  // off to the side, where the browser would leave them for later
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((seen) => seen.forEach((e) => stop('away', !e.isIntersecting)), { rootMargin: '10% 0px' }).observe(reel);
    const near = new IntersectionObserver(
      (seen) => {
        if (!seen.some((e) => e.isIntersecting)) return;
        $$<HTMLImageElement>('img', reel).forEach((img) => (img.loading = 'eager'));
        near.disconnect();
      },
      { rootMargin: '100% 0px' },
    );
    near.observe(reel);
  } else stop('away', false);

  // (the mouse on a photo does not stop it: the photo comes a little closer and the row moves on)
  reel.addEventListener('viewing', (e) => stop('viewer', Boolean((e as CustomEvent).detail)));

  // pause and play
  const button = $<HTMLButtonElement>('[data-reel-pause]', reel);
  if (button) {
    button.hidden = false;
    button.addEventListener('click', () => {
      const paused = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(paused));
      stop('asked', paused);
    });
  }

  // with the keyboard: the photo that has the focus comes to the middle of its row and the reel
  // waits there, until the focus leaves the reel
  const keep = (r: Row, a: HTMLElement) => {
    const most = Math.max(0, r.el.scrollWidth - tilt.offsetWidth);
    const x = Math.min(most, Math.max(0, a.offsetLeft + a.offsetWidth / 2 - tilt.offsetWidth / 2));
    r.anim?.cancel();
    r.anim = null;
    r.el.dataset.kept = String(x);
    r.el.style.transform = `translate3d(${-x}px,0,0)`;
  };
  const release = (r: Row) => {
    if (r.el.dataset.kept === undefined) return;
    // carry on from where it stands: how far into a set's width it is pulled, as a part of the round
    // (a row that goes the other way counts its round backwards)
    const part = ((Number(r.el.dataset.kept) / r.step) % 1 + 1) % 1;
    delete r.el.dataset.kept;
    run(r, r.back ? 1 - part : part);
  };
  reel.addEventListener('focusin', (e) => {
    const a = (e.target as Element).closest<HTMLElement>('.reel-row a');
    const r = rows.find((row) => a && row.el.contains(a));
    if (!a || !r || !r.step || !tabbing) return;
    stops.add('focus');
    rows.forEach((row) => row !== r && release(row));
    go();
    keep(r, a);
  });
  reel.addEventListener('focusout', (e) => {
    const to = e.relatedTarget as Node | null;
    if (to && reel.contains(to) && (to as Element).closest?.('.reel-row')) return;
    stops.delete('focus');
    rows.forEach(release);
    go();
  });
});

/* ── The vibes with the keyboard ───────────────────────────────────────────────────────────── */
// The row moves with the scroll, so a photo reached with Tab can be out of view: the page then
// scrolls to the point in the night where that photo stands in the middle of the screen (the
// first and the last as near to it as the row goes). The sums are those of the row's own travel
// in src/styles/global.css (".vibes .vibe-strip").
vibes.forEach((vibe) => {
  vibe.addEventListener('focusin', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('[data-vibe-strip] a');
    const strip = a?.parentElement;
    const g = rooms.find((room) => room.el === vibe);
    if (!a || !strip || !g || !tabbing) return;
    const vw = root.clientWidth;
    const pad = Math.min(72, Math.max(18, innerWidth * 0.05)); // --gut
    const flip = vibe.classList.contains('flip');
    const from = flip ? 0.36 * vw - strip.offsetWidth : 0.64 * vw;
    const to = flip ? pad : vw - strip.offsetWidth - pad;
    const q = clamp((vw / 2 - a.offsetLeft - a.offsetWidth / 2 - from) / (to - from || 1));
    scrollTo({ top: g.top + (0.04 + 0.92 * q) * Math.max(1, g.h - vh), behavior: 'instant' as ScrollBehavior });
  });
});

/* ── Films of Avi dancing (the Teaching page) ──────────────────────────────────────────────── */
// Each film stands still on its first picture, with a play button of our own in place of the
// browser's bar. A press plays it with sound and gives it the browser's bar; the others stop.
// Without this script each film simply has the browser's own bar.
const demoFilms = $$<HTMLElement>('[data-demo]');
demoFilms.forEach((demo) => {
  const film = $<HTMLVideoElement>('video', demo);
  const play = $<HTMLButtonElement>('.demo-play', demo);
  if (!film || !play) return;
  film.controls = false;
  play.hidden = false;
  play.addEventListener('click', () => {
    demoFilms.forEach((other) => other !== demo && $<HTMLVideoElement>('video', other)?.pause());
    film.controls = true;
    play.hidden = true;
    film.play().catch(() => {
      film.controls = false;
      play.hidden = false;
    });
  });
  film.addEventListener('play', () => demoFilms.forEach((other) => other !== demo && $<HTMLVideoElement>('video', other)?.pause()));
  film.addEventListener('ended', () => {
    film.controls = false;
    play.hidden = false;
    film.load(); // back to the still
  });
});

/* ── The bag in the bar ─────────────────────────────────────────────────────────────────────── */
// The shop keeps its bag in this browser ("mz-bag"). While there is something in it, the bar shows
// a bag with the number of pieces on every page. It leads to the shop with the bag open; on the
// shop's own pages it opens the bag where you are (src/scripts/shop.ts).
const bagLink = $<HTMLAnchorElement>('[data-bag-link]');
if (bagLink) {
  const count = () => {
    try {
      const list = JSON.parse(localStorage.getItem('mz-bag') ?? '[]');
      return Array.isArray(list) ? list.reduce((n: number, l: { qty?: number }) => n + (Number(l?.qty) > 0 ? Number(l.qty) : 0), 0) : 0;
    } catch {
      return 0;
    }
  };
  const show = (n: number) => {
    bagLink.hidden = n === 0;
    $('#bar')?.classList.toggle('has-bag', n > 0);
    const badge = $('[data-bag-n]', bagLink);
    const words = $('[data-bag-words]', bagLink);
    if (badge) badge.textContent = String(n);
    if (words) words.textContent = n === 1 ? 'Your bag: 1 piece' : `Your bag: ${n} pieces`;
  };
  show(count());
  // the shop's script says so when the bag changes; another tab does through the browser's store
  addEventListener('mz-bag', (e) => show(typeof (e as CustomEvent).detail === 'number' ? (e as CustomEvent).detail : count()));
  addEventListener('storage', (e) => e.key === 'mz-bag' && show(count()));
}

/* ── The films ─────────────────────────────────────────────────────────────────────────────── */
// The play button puts YouTube's player in the place of the picture; a film in the row puts itself
// on the screen and plays. Until then nothing is loaded from YouTube (src/components/Films.astro).
const films = $('[data-films]');
const filmFrame = films && $('[data-film-frame]', films);
if (films && filmFrame) {
  const row = $$<HTMLAnchorElement>('[data-film]', films);
  const play = $<HTMLAnchorElement>('[data-film-play]', films);
  let now = row[0]?.dataset.film ?? new URL(play?.href ?? location.href).searchParams.get('v') ?? '';
  const start = () => {
    if (!/^[\w-]{11}$/.test(now)) return;
    let player = $<HTMLIFrameElement>('iframe', filmFrame);
    if (!player) {
      player = document.createElement('iframe');
      player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      player.allowFullscreen = true;
      player.referrerPolicy = 'strict-origin-when-cross-origin';
      filmFrame.append(player);
    }
    player.title = $('[data-film-title]', films)?.textContent ?? 'Film';
    player.src = `https://www.youtube-nocookie.com/embed/${now}?autoplay=1&rel=0&playsinline=1`;
    films.classList.add('is-playing');
  };
  const pick = (a: HTMLAnchorElement) => {
    now = a.dataset.film ?? now;
    row.forEach((other) => (other === a ? other.setAttribute('aria-current', 'true') : other.removeAttribute('aria-current')));
    const picture = $<HTMLImageElement>('img', a)?.src;
    if (picture) $$<HTMLImageElement>('[data-film-poster], [data-film-glow]', films).forEach((img) => (img.src = picture));
    const title = $('[data-film-title]', films);
    const sub = $('[data-film-sub]', films);
    const say = $('[data-film-say]', films);
    if (title) title.textContent = a.dataset.title ?? '';
    if (sub) sub.textContent = a.dataset.sub ?? '';
    if (say) say.textContent = a.dataset.title ?? '';
    if (play) play.href = a.href;
  };
  play?.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    start();
  });
  row.forEach((a) =>
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      pick(a);
      start();
      // the screen may be out of view on a phone: bring it back
      const top = filmFrame.getBoundingClientRect().top;
      if (top < 0 || top > innerHeight * 0.5) filmFrame.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }),
  );
}

/* ── Photo viewer ──────────────────────────────────────────────────────────────────────────── */
const lightbox = $<HTMLDialogElement>('#lightbox');
if (lightbox && typeof lightbox.showModal === 'function') {
  const img = $<HTMLImageElement>('img', lightbox)!;
  const cap = $('figcaption', lightbox)!;
  let items: HTMLAnchorElement[] = [];
  let at = 0;
  const show = (n: number) => {
    at = (n + items.length) % items.length;
    const a = items[at];
    img.removeAttribute('src');
    img.width = Number(a.dataset.w) || 0;
    img.height = Number(a.dataset.h) || 0;
    img.alt = $<HTMLImageElement>('img', a)?.alt ?? '';
    img.src = a.href;
    cap.textContent = `${a.dataset.caption ?? ''} (${at + 1} of ${items.length})`;
    const ahead = items[(at + 1) % items.length];
    if (ahead && ahead !== a) new Image().src = ahead.href;
  };
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('[data-gallery] a');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const from = a.closest<HTMLElement>('[data-gallery]')!;
    // a reel shows every photo more than once to go round without end: the copies do not count
    items = $$<HTMLAnchorElement>('a:not([data-copy])', from);
    show(Math.max(0, items.findIndex((item) => item.href === a.href)));
    lightbox.showModal();
    from.dispatchEvent(new CustomEvent('viewing', { detail: true }));
    lightbox.addEventListener('close', () => from.dispatchEvent(new CustomEvent('viewing', { detail: false })), { once: true });
  });
  $('[data-prev]', lightbox)?.addEventListener('click', () => show(at - 1));
  $('[data-next]', lightbox)?.addEventListener('click', () => show(at + 1));
  lightbox.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(at - 1);
    if (e.key === 'ArrowRight') show(at + 1);
  });
  // a tap next to the photo closes; a sideways swipe goes to the next or previous photo
  lightbox.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t === lightbox || t.tagName === 'FIGURE') lightbox.close();
  });
  let downX = 0;
  lightbox.addEventListener('pointerdown', (e) => (downX = e.clientX));
  lightbox.addEventListener('pointerup', (e) => {
    const dx = e.clientX - downX;
    if (Math.abs(dx) > 60) show(at + (dx < 0 ? 1 : -1));
  });
}
$$('dialog [data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog')?.close()));

/* ── The invitation: closed while it is below the screen, it opens as it comes into view ───── */
$$('[data-invitation]').forEach((card) => {
  if (reduce || !('IntersectionObserver' in window)) return;
  // already on screen when the page loads: leave it open
  if (card.getBoundingClientRect().top < innerHeight * 0.7) return;
  card.classList.add('closed');
  const open = () => card.classList.remove('closed');
  const seen = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (e.isIntersecting) {
          setTimeout(open, 200);
          seen.disconnect();
        }
      }),
    { threshold: 0.5 },
  );
  seen.observe(card);
  card.addEventListener('click', open);
});

/* ── Ticket shop in a window on the page (only when the page asks for it) ────────────────────
   Every link with data-shop opens CM.com's shop of that night in the one window of the page.
   The shop is only loaded when someone asks for it, and it stays loaded while the page is open,
   so closing the window does not empty a basket. */
const shop = $<HTMLDialogElement>('#shop');
if (shop && typeof shop.showModal === 'function') {
  const frame = $<HTMLIFrameElement>('iframe', shop);
  const tab = $<HTMLAnchorElement>('[data-shop-tab]', shop);
  $$<HTMLAnchorElement>('a[data-shop]').forEach((a) =>
    a.addEventListener('click', (e) => {
      if (!frame || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      if (frame.dataset.shop !== a.href) {
        frame.dataset.shop = a.href;
        frame.src = a.href;
      }
      if (tab) tab.href = a.href;
      shop.showModal();
    }),
  );
}

/* ── The banner on the invitation: a picture that does not load leaves no empty frame ──────── */
$$<HTMLElement>('[data-banner]').forEach((plate) => {
  const img = $<HTMLImageElement>('img', plate);
  const gone = () => {
    plate.closest('.invitation')?.classList.remove('has-banner');
    plate.remove();
  };
  if (!img || (img.complete && img.naturalWidth === 0)) gone();
  else img.addEventListener('error', gone);
});

/* ── The banner on the invitation is shown whole ─────────────────────────────────────────────
   The card's two halves are equally tall, and the half with the banner takes its height from the
   half with the tickets. The styles reserve room by a guess; how much the date and the place
   under the banner really take differs per edition. So the room is measured: when the banner is
   lower than its own shape, the card grows by what it is short. */
$$<HTMLElement>('.invitation.has-banner').forEach((card) => {
  const inside = $<HTMLElement>('.inv-inside', card);
  const fit = () => {
    const plate = $<HTMLElement>('.inv-plate', card);
    if (!inside) return;
    inside.style.minHeight = '';
    // a poster is fitted whole by itself; a wide banner must not lose its top and bottom
    if (!plate || plate.classList.contains('poster')) return;
    const shape = parseFloat(getComputedStyle(card).getPropertyValue('--shape')) || 0.5625;
    const short = plate.clientWidth * shape - plate.clientHeight;
    if (short > 1) inside.style.minHeight = `${Math.ceil(inside.offsetHeight + short)}px`;
  };
  fit();
  addEventListener('resize', fit);
  addEventListener('load', fit);
  document.fonts?.ready.then(fit);
});

/* ── The legacy playlists ────────────────────────────────────────────────────────────────────
   The covers, titles and tracks are already in the page. SoundCloud's own player is only loaded
   when someone presses play or picks a track; it stays out of sight and is driven from here.
   If the browser will not start the sound for us (some phones), SoundCloud's player is shown. */
interface ScSound {
  title?: string;
  duration?: number;
  user?: { username?: string };
}
interface ScProgress {
  relativePosition?: number;
  currentPosition?: number;
}
interface ScWidget {
  bind(event: string, fn: (e?: ScProgress) => void): void;
  load(url: string, options: Record<string, unknown>): void;
  play(): void;
  toggle(): void;
  skip(index: number): void;
  seekTo(ms: number): void;
  getSounds(fn: (list: ScSound[]) => void): void;
  getCurrentSoundIndex(fn: (index: number) => void): void;
}
declare const SC: { Widget: ((el: HTMLIFrameElement) => ScWidget) & { Events: Record<string, string> } };

const clock = (ms: number) => {
  const sec = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

$$('[data-player]').forEach((player) => {
  const sets = $$('[data-set]', player);
  const picks = $$<HTMLButtonElement>('[data-vol]', player);
  const holder = $('[data-frame]', player);
  if (!holder || !sets.length) return;

  let widget: ScWidget | undefined;
  let iframe: HTMLIFrameElement | undefined;
  let api: Promise<void> | undefined;
  let loaded = -1; // the volume that is in SoundCloud's player
  let started = false;
  let wanted: number | undefined; // a track picked before the player was ready
  let current = 0; // the track that is playing
  let fallback = 0;

  const part = (i: number) => ({
    set: sets[i],
    play: $('[data-play]', sets[i]),
    fill: $('[data-bar] span', sets[i]),
    time: $('[data-time]', sets[i]),
    rows: $$<HTMLButtonElement>('[data-track]', sets[i]),
  });
  const options = { auto_play: true, color: '#f27e14', hide_related: true, show_comments: false, show_user: false, show_reposts: false, show_teaser: false, visual: true };
  const src = (url: string) =>
    `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&` +
    Object.entries(options)
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
      .join('&');
  const loadApi = () =>
    (api ??= new Promise<void>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://w.soundcloud.com/player/api.js';
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('SoundCloud did not load'));
      document.head.append(s);
    }));

  const say = (i: number, text?: string) => {
    const t = part(i).time;
    if (t) t.textContent = text ?? t.dataset.idle ?? '';
  };
  const playing = (on: boolean) => {
    sets.forEach((s, k) => {
      const mine = on && k === loaded;
      s.classList.toggle('is-playing', mine);
      const btn = part(k).play;
      const name = btn?.getAttribute('aria-label')?.replace(/^(Play|Pause)/, mine ? 'Pause' : 'Play');
      if (btn && name) btn.setAttribute('aria-label', name);
    });
  };
  const mark = (index: number) => {
    current = index;
    sets.forEach((s, k) => part(k).rows.forEach((r, n) => r.classList.toggle('is-current', k === loaded && n === index)));
  };
  // SoundCloud's own player, shown when the browser will not start the sound for us
  const reveal = () => {
    holder.classList.add('show');
    if (loaded >= 0) say(loaded, 'Press play in the SoundCloud player below');
  };
  const begin = () => (wanted != null ? widget?.skip(wanted) : widget?.play());

  // a volume whose tracks are not in the data file gets its list from SoundCloud once it is loaded
  function fillTracks(i: number) {
    const list = $('[data-tracks]', sets[i]);
    if (!list || list.children.length) return;
    widget?.getSounds((sounds) => {
      if (loaded !== i || list.children.length) return;
      sounds.forEach((sound, n) => {
        if (!sound.title) return;
        const li = document.createElement('li');
        const row = document.createElement('button');
        row.type = 'button';
        row.dataset.track = String(n);
        row.dataset.seconds = String(Math.round((sound.duration ?? 0) / 1000));
        const cell = (cls: string, text: string) => {
          const span = document.createElement('span');
          span.className = cls;
          span.textContent = text;
          row.append(span);
        };
        cell('t-n', String(n + 1));
        cell('t-by', sound.user?.username ?? '');
        cell('t-title', sound.title);
        cell('t-time', clock(sound.duration ?? 0));
        li.append(row);
        list.append(li);
      });
    });
  }

  function wire() {
    if (!iframe) return;
    widget = SC.Widget(iframe);
    const E = SC.Widget.Events;
    widget.bind(E.READY, begin);
    widget.bind(E.PLAY, () => {
      started = true;
      clearTimeout(fallback);
      playing(true);
      fillTracks(loaded);
      widget?.getCurrentSoundIndex((n) => mark(n));
    });
    widget.bind(E.PAUSE, () => playing(false));
    widget.bind(E.FINISH, () => playing(false));
    widget.bind(E.PLAY_PROGRESS, (e) => {
      if (loaded < 0 || e?.relativePosition == null) return;
      const { fill, rows } = part(loaded);
      if (fill) fill.style.width = `${(e.relativePosition * 100).toFixed(2)}%`;
      const length = Number(rows[current]?.dataset.seconds) * 1000;
      if (e.currentPosition != null) say(loaded, length ? `${clock(e.currentPosition)} / ${clock(length)}` : clock(e.currentPosition));
    });
  }

  // put a volume in the player and start it, at a given track if one was picked
  async function start(i: number, track?: number) {
    if (loaded >= 0 && loaded !== i) {
      say(loaded);
      const old = part(loaded).fill;
      if (old) old.style.width = '0';
    }
    playing(false);
    loaded = i;
    started = false;
    wanted = track;
    mark(track ?? 0);
    say(i, 'Loading');
    clearTimeout(fallback);
    fallback = window.setTimeout(() => !started && reveal(), 4500);
    const url = sets[i].dataset.url!;
    if (iframe && widget) {
      widget.load(url, { ...options, callback: begin });
      return;
    }
    iframe = document.createElement('iframe');
    iframe.title = 'SoundCloud player';
    iframe.allow = 'autoplay; encrypted-media';
    iframe.src = src(url);
    holder!.append(iframe);
    try {
      await loadApi();
      wire();
    } catch {
      reveal();
    }
  }

  sets.forEach((set, i) => {
    const { play } = part(i);
    play?.addEventListener('click', (e) => {
      const me = e as MouseEvent;
      if (me.metaKey || me.ctrlKey || me.shiftKey) return;
      e.preventDefault();
      if (loaded === i && widget && started) widget.toggle();
      else start(i);
    });
    // rows can be added later (a volume without tracks in the data file), so listen on the list
    $('[data-tracks]', set)?.addEventListener('click', (e) => {
      const row = (e.target as Element).closest<HTMLButtonElement>('[data-track]');
      if (!row) return;
      const n = Number(row.dataset.track);
      if (loaded === i && widget && started) {
        mark(n);
        widget.skip(n);
      } else start(i, n);
    });
    // a click on the progress line jumps within the track
    $('[data-bar]', set)?.addEventListener('click', (e) => {
      if (loaded !== i || !widget || !started) return;
      const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const length = Number(part(i).rows[current]?.dataset.seconds) * 1000;
      if (length) widget.seekTo(length * clamp(((e as MouseEvent).clientX - box.left) / box.width));
    });
    const more = $<HTMLButtonElement>('[data-more]', set);
    more?.addEventListener('click', () => {
      const all = set.classList.toggle('all');
      more.textContent = (all ? more.dataset.fewer : more.dataset.all) ?? '';
    });
  });

  // the small covers: show another volume (what is playing keeps playing)
  picks.forEach((pick, i) =>
    pick.addEventListener('click', () => {
      sets.forEach((s, k) => (s.hidden = k !== i));
      picks.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    }),
  );
});

/* ── The pile of old prints ────────────────────────────────────────────────────────────────── */
$$('[data-pile]').forEach((pile) => {
  const order = $$('.print', pile);
  if (order.length < 2) return;
  let busy = false;
  let timer = 0;
  // once someone turns the pile themselves, it stops turning by itself
  let theirs = false;
  const stack = () => order.forEach((p, k) => (p.style.zIndex = String(order.length - k)));
  // where a print goes when it leaves the pile: to one side, a little up, turned a little further
  const away = (side: number) => `translate(${side * 62}%, -5%) rotate(calc(var(--tilt, 0deg) + ${side * 13}deg))`;
  const glide = reduce ? 0 : 340;

  /** The top print leaves to one side and goes to the back. */
  const next = (side = 1) => {
    if (busy) return;
    busy = true;
    const top = order[0];
    top.style.transform = away(side);
    setTimeout(() => {
      order.push(order.shift()!);
      stack();
      top.style.transform = '';
      busy = false;
    }, glide);
  };
  /** The print at the back comes in from the left and lands on top. */
  const back = () => {
    if (busy) return;
    busy = true;
    const last = order[order.length - 1];
    last.classList.add('held');
    last.style.transform = away(-1);
    order.unshift(order.pop()!);
    stack();
    // two frames, so the place beside the pile is drawn before the glide onto it starts
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        last.classList.remove('held');
        last.style.transform = '';
      }),
    );
    setTimeout(() => (busy = false), glide);
  };
  const auto = (on: boolean) => {
    clearInterval(timer);
    if (on && !reduce && !theirs) timer = window.setInterval(next, 3800);
  };
  const mine = () => {
    theirs = true;
    auto(false);
  };

  // a swipe over the top print, with a finger or the mouse: it follows the hand, and past a
  // quarter of the pile's width it leaves to that side. A swipe up or down is left to the page.
  let hold: { id: number; x: number; y: number; moving: boolean; top: HTMLElement } | undefined;
  let swiped = false;
  pile.addEventListener('pointerdown', (e) => {
    const top = order[0];
    if (busy || e.button || !(e.target as Element).closest('.print img') || !top.contains(e.target as Node)) return;
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, moving: false, top };
  });
  pile.addEventListener('dragstart', (e) => e.preventDefault());
  pile.addEventListener('pointermove', (e) => {
    if (!hold || e.pointerId !== hold.id) return;
    const dx = e.clientX - hold.x;
    const dy = e.clientY - hold.y;
    if (!hold.moving) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) return void (hold = undefined);
      hold.moving = true;
      hold.top.classList.add('held');
      pile.setPointerCapture(e.pointerId);
      mine();
    }
    hold.top.style.transform = `translate(${dx}px, ${-Math.abs(dx) * 0.05}px) rotate(calc(var(--tilt, 0deg) + ${dx / 24}deg))`;
  });
  const letGo = (e: PointerEvent) => {
    if (!hold || e.pointerId !== hold.id) return;
    const { top, moving } = hold;
    const dx = e.clientX - hold.x;
    hold = undefined;
    if (!moving) return;
    // the click that follows a swipe is not a tap on the print
    swiped = true;
    setTimeout(() => (swiped = false), 0);
    top.classList.remove('held');
    if (e.type === 'pointerup' && Math.abs(dx) > Math.min(110, pile.clientWidth * 0.25)) next(dx > 0 ? 1 : -1);
    else top.style.transform = '';
  };
  pile.addEventListener('pointerup', letGo);
  pile.addEventListener('pointercancel', letGo);

  pile.addEventListener('click', (e) => {
    if (swiped) return;
    const on = e.target as Element;
    if (on.closest('[data-pile-prev]')) back();
    else if (on.closest('[data-pile-next]') || on.closest('.print img')) next();
    else return;
    mine();
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => es.forEach((e) => auto(e.isIntersecting)), { threshold: 0.5 }).observe(pile);
  }
});

/* ── Forms: send without leaving the page, and say plainly what happened ───────────────────── */
$$<HTMLFormElement>('form[data-form]').forEach((form) => {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const status = $('[data-status]', form);
    const button = $<HTMLButtonElement>('button[type=submit]', form);
    const say = (text: string, bad = false) => {
      if (!status) return;
      status.textContent = text;
      status.classList.toggle('bad', bad);
    };
    if (button) button.disabled = true;
    say('Sending');
    try {
      const res = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { accept: 'application/json' } });
      const data = (await res.json()) as { ok: boolean; message: string };
      say(data.message, !data.ok);
      if (data.ok) form.reset();
    } catch {
      say(form.dataset.fail ?? 'Sending failed. Please email us instead.', true);
    }
    if (button) button.disabled = false;
  });
});

/* ── Log in: an email address, then six digits ─────────────────────────────────────────────── */
$$('[data-login]').forEach((box) => {
  const first = $<HTMLFormElement>('[data-login-email]', box);
  const second = $<HTMLFormElement>('[data-login-code]', box);
  if (!first || !second) return;
  const emailIn = first.elements.namedItem('email') as HTMLInputElement;
  const emailKept = second.elements.namedItem('email') as HTMLInputElement;
  const codeIn = second.elements.namedItem('code') as HTMLInputElement;
  const circle = $('.code-box .mark', second);
  const say = (form: HTMLFormElement, text: string, bad = false) => {
    const status = $('[data-status]', form);
    if (!status) return;
    status.textContent = text;
    status.classList.toggle('bad', bad);
  };
  const busy = (form: HTMLFormElement, on: boolean) => $$<HTMLButtonElement>('button', form).forEach((b) => (b.disabled = on));
  const post = async (form: HTMLFormElement, body: FormData) => {
    const res = await fetch(form.action, { method: 'POST', body, headers: { accept: 'application/json' } });
    return (await res.json()) as { ok: boolean; message: string; to?: string; code?: string };
  };
  const show = (step: 'email' | 'code') => {
    box.dataset.step = step;
    (step === 'code' ? codeIn : emailIn).focus();
  };

  async function ask(form: HTMLFormElement) {
    busy(form, true);
    say(form, 'Sending');
    try {
      const body = new FormData();
      body.set('email', emailIn.value);
      const answer = await post(first!, body);
      if (!answer.ok) return say(form, answer.message, true);
      emailKept.value = emailIn.value.trim();
      const to = $('[data-login-to]', second!);
      if (to) to.textContent = emailKept.value;
      codeIn.value = '';
      say(first!, '');
      // on your own machine the try-out code comes back with the answer
      say(second!, answer.code ? `Try-out: your code is ${answer.code}` : form === second ? 'A new code is on its way.' : '');
      show('code');
    } catch {
      say(form, 'That did not work. Check your connection and try again.', true);
    } finally {
      busy(form, false);
    }
  }

  first.addEventListener('submit', (e) => {
    e.preventDefault();
    ask(first);
  });
  $('[data-login-again]', second)?.addEventListener('click', () => ask(second));
  $('[data-login-back]', second)?.addEventListener('click', () => show('email'));

  second.addEventListener('submit', async (e) => {
    e.preventDefault();
    busy(second, true);
    say(second, 'Checking');
    circle?.classList.add('on');
    try {
      const answer = await post(second, new FormData(second));
      if (answer.ok && answer.to) {
        say(second, answer.message);
        location.assign(answer.to);
        return;
      }
      say(second, answer.message, true);
    } catch {
      say(second, 'That did not work. Check your connection and try again.', true);
    }
    circle?.classList.remove('on');
    busy(second, false);
    codeIn.select();
  });
  // digits only, and six of them send themselves
  codeIn.addEventListener('input', () => {
    codeIn.value = codeIn.value.replace(/\D/g, '').slice(0, 6);
    if (codeIn.value.length === 6) second.requestSubmit();
  });
  if (box.dataset.step === 'code') codeIn.focus();
});

/* ── The member dashboard: its parts, one at a time ────────────────────────────────────────── */
$$('[data-dash]').forEach((dash) => {
  const links = $$<HTMLAnchorElement>('[data-tab-link]', dash);
  const names = links.map((a) => a.dataset.tabLink!);
  const demo = dash.dataset.demo !== undefined;

  // the inbox: opening it tells the site that the crew's messages are read, and the count goes
  let unread = Number(dash.dataset.waiting ?? 0);
  const seen = () => {
    if (!unread) return;
    unread = 0;
    $$('[data-unread]', dash).forEach((el) => (el.hidden = true));
    const count = $('[data-unread-text]', dash);
    if (count) count.textContent = 'No new messages';
    if (!demo) fetch('/api/inbox/', { method: 'POST', body: new URLSearchParams({ read: '1' }), headers: { accept: 'application/json' } }).catch(() => {});
  };

  // the inbox is a chat: it opens at its end, or at the line above what is new
  const thread = $('[data-thread]', dash);
  const settle = () =>
    requestAnimationFrame(() => {
      if (!thread) return;
      const line = $('[data-new-line]', thread);
      thread.scrollTop = line ? line.offsetTop - 12 : thread.scrollHeight;
    });

  // billing: how a member pays ("Visa ending in 4242") is asked of Stripe the first time the
  // Subscription part is opened, so the dashboard itself never waits for Stripe
  const methodBox = $('[data-bill-method]', dash);
  let methodAsked = false;
  const method = async () => {
    if (methodAsked || !methodBox || !dash.classList.contains('has-access')) return;
    methodAsked = true;
    const fill = (label: string, detail?: string) => {
      methodBox.textContent = label;
      if (detail) {
        const small = document.createElement('small');
        small.textContent = detail;
        methodBox.append(small);
      }
    };
    // the demo: a sample, without asking anyone
    if (demo) return fill('Visa ending in 4242', 'Expires 08/28');
    try {
      const res = await fetch('/api/pay/method/', { headers: { accept: 'application/json' } });
      const answer = (await res.json()) as { ok: boolean; label?: string; detail?: string; monthly?: number; message?: string };
      fill(answer.ok && answer.label ? answer.label : 'On file at Stripe', answer.ok ? answer.detail : undefined);
      // what this member pays every month is what their own subscription says (it can differ from the price for new members)
      if (answer.ok && answer.monthly) {
        const euros = answer.monthly / 100;
        $$('[data-bill-monthly]', dash).forEach((el) => (el.textContent = `€${Number.isInteger(euros) ? euros : euros.toFixed(2)}`));
      }
    } catch {
      fill('On file at Stripe');
    }
  };

  // the menu along the bottom of a phone can be wider than the screen (the admin has seven parts):
  // it slides, fades out where it goes on, and brings the part that is open to the middle
  const menu = $('.dash-nav', dash);
  const edges = () => {
    if (!menu) return;
    const room = menu.scrollWidth - menu.clientWidth;
    menu.classList.toggle('more-left', room > 4 && menu.scrollLeft > 4);
    menu.classList.toggle('more-right', room > 4 && menu.scrollLeft < room - 4);
  };
  const centre = (tab: string, smooth: boolean) => {
    const a = menu && $<HTMLAnchorElement>(`[data-tab-link="${tab}"]`, menu);
    if (!menu || !a || menu.scrollWidth <= menu.clientWidth + 4) return;
    const left = menu.scrollLeft + a.getBoundingClientRect().left - menu.getBoundingClientRect().left - (menu.clientWidth - a.offsetWidth) / 2;
    menu.scrollTo({ left, behavior: smooth && !reduce ? 'smooth' : 'auto' });
  };
  menu?.addEventListener('scroll', edges, { passive: true });
  addEventListener('resize', edges);

  // a member without access: the dashboard, the lessons and the inbox are closed and lead to
  // Subscription, which is also where they land
  const gated = ['home', 'lessons', 'inbox'];
  const locked = () => dash.classList.contains('member') && !dash.classList.contains('has-access');

  const show = (tab: string, jump = true) => {
    if (!names.includes(tab)) tab = names[0];
    if (locked() && gated.includes(tab)) tab = 'subscription';
    dash.dataset.tab = tab;
    links.forEach((a) => (a.dataset.tabLink === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    if (jump) scrollTo(0, 0);
    if (tab === 'inbox') {
      seen();
      settle();
    }
    if (tab === 'subscription') method();
    centre(tab, jump);
    edges();
  };
  dash.classList.add('tabs');
  show(location.hash.slice(1), false);
  addEventListener('hashchange', () => show(location.hash.slice(1)));
  // every link to a part (the menu, an unlock button, the picture on top) switches without a jump down the page
  dash.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    const tab = a?.getAttribute('href')?.slice(1);
    if (!tab || !names.includes(tab)) return;
    e.preventDefault();
    show(tab);
    // (a closed part leads to Subscription: the address says where you really are)
    history.replaceState(null, '', `#${dash.dataset.tab}`);
  });

  // the demo shows a member twice: new (closed) and paid (open). The switch on top, the address
  // (?view=paid) and the demo's own "Get access" all go through here.
  const view = (paid: boolean, land = 'home') => {
    dash.classList.toggle('has-access', paid);
    if (!paid) $$('[data-demo-paid]', dash).forEach((note) => (note.hidden = true));
    if (paid) $$('[data-demo-unpaid]', dash).forEach((note) => (note.hidden = true));
    $$<HTMLAnchorElement>('.view-switch [data-view]', dash).forEach((a) =>
      (a.dataset.view === 'paid') === paid ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'),
    );
    const tab = paid ? land : 'subscription';
    history.replaceState(null, '', `${location.pathname}?view=${paid ? 'paid' : 'new'}#${tab}`);
    show(tab);
  };
  if (demo) {
    $$<HTMLAnchorElement>('.view-switch [data-view]', dash).forEach((a) =>
      a.addEventListener('click', (e) => {
        e.preventDefault();
        view(a.dataset.view === 'paid');
      }),
    );
    const asked = new URLSearchParams(location.search);
    // back from Stripe's test payment page: what a member reads on their return
    const came = asked.get('pay');
    if (asked.get('view') === 'paid') view(true, names.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home');
    else if (came === 'back') view(false);
    const note = $(came === 'done' ? '[data-demo-paid]' : came === 'back' ? '[data-demo-unpaid]' : '[data-none]', dash);
    if (note) note.hidden = false;
  }

  // buying: the button asks the site for a payment at Stripe and goes to Stripe's page; the same
  // way for the page where a member changes their card or stops
  const bought = $('[data-buy-status]', dash);
  const tell = (text: string, bad = false) => {
    if (!bought) return;
    bought.textContent = text;
    bought.classList.toggle('bad', bad);
  };
  const toStripe = (selector: string, address: string) =>
    $$<HTMLButtonElement>(selector, dash).forEach((b) =>
      b.addEventListener('click', async () => {
        // the demo: no payment. "Get access" walks the road a member takes. With Stripe's test key
        // set that is Stripe's own payment page in test mode (the request below, to the demo's own
        // address); without it a moment, then our stand-in for that page (below: payDemo)
        const demoStripe = demo && selector === '[data-buy]' && dash.dataset.demoPay !== undefined;
        if (demo && !demoStripe) {
          if (selector !== '[data-buy]' || !payDemo) return view(selector === '[data-buy]', 'lessons');
          tell('One moment');
          return setTimeout(() => {
            tell('');
            payDemo.showModal();
          }, 500);
        }
        b.disabled = true;
        tell('One moment');
        try {
          const res = await fetch(demoStripe ? '/api/pay/demo/' : address, { method: 'POST', headers: { accept: 'application/json' } });
          const answer = (await res.json()) as { ok: boolean; message: string; url?: string };
          if (answer.ok && answer.url) return location.assign(answer.url);
          tell(answer.message, true);
        } catch {
          tell('That did not work. Check your connection and try again.', true);
        }
        b.disabled = false;
      }),
    );
  // the demo's stand-in for the payment page: pay, or go back without paying
  const payDemo = $<HTMLDialogElement>('[data-pay-demo]', dash);
  const paidNote = $('[data-demo-paid]', dash);
  const unpaidNote = $('[data-demo-unpaid]', dash);
  $('[data-pay-demo-go]', dash)?.addEventListener('click', () => {
    payDemo?.close();
    if (unpaidNote) unpaidNote.hidden = true;
    if (paidNote) paidNote.hidden = false;
    // a member lands on their dashboard, open
    view(true, 'home');
  });
  $('[data-pay-demo-back]', dash)?.addEventListener('click', () => {
    payDemo?.close();
    if (unpaidNote) unpaidNote.hidden = false;
  });
  toStripe('[data-buy]', '/api/pay/start/');
  toStripe('[data-portal]', '/api/pay/portal/');
  // stopping the membership (after a question), or carrying on after all: the page comes back with the new state
  const ask = $<HTMLDialogElement>('[data-stop-ask]', dash);
  $('[data-stop-open]', dash)?.addEventListener('click', () => ask?.showModal());
  $('[data-stop-close]', dash)?.addEventListener('click', () => ask?.close());
  $$<HTMLButtonElement>('[data-stop]', dash).forEach((button) =>
    button.addEventListener('click', async () => {
      const status = $('[data-stop-status]', dash);
      const say = (text: string, bad = false) => {
        if (!status) return;
        status.textContent = text;
        status.classList.toggle('bad', bad);
      };
      ask?.close();
      if (demo) return say('This is the demo, so nothing changes.');
      button.disabled = true;
      say('One moment');
      try {
        const res = await fetch('/api/pay/stop/', { method: 'POST', body: new URLSearchParams({ stop: button.dataset.stop ?? '' }), headers: { accept: 'application/json' } });
        const answer = (await res.json()) as { ok: boolean; message: string };
        if (answer.ok) {
          history.replaceState(null, '', `${location.pathname}#subscription`);
          return location.reload();
        }
        say(answer.message, true);
      } catch {
        say('That did not work. Check your connection and try again.', true);
      }
      button.disabled = false;
    }),
  );
  // back from Stripe: the address goes back to plain
  if (/[?&](paid|pay)=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);

  // The lessons: mark one as done, keep your own notes with it, and see how far along you are.
  // Every lesson carries its number from 0 to 100 (data-pct); the lines, the counts per module, the
  // line for the whole course and the card on the dashboard are all painted from those numbers.
  const courseBox = $('[data-course]', dash);
  if (courseBox) {
    const lessons = $$<HTMLElement>('[data-lesson]', courseBox);
    let touched = courseBox.dataset.last ?? '';
    const keep = async (fields: Record<string, string>): Promise<{ ok: boolean; message: string }> => {
      if (demo) return { ok: true, message: 'This is the demo, so nothing is kept.' };
      try {
        const res = await fetch('/api/lessons/', { method: 'POST', body: new URLSearchParams(fields), headers: { accept: 'application/json' } });
        return (await res.json()) as { ok: boolean; message: string };
      } catch {
        return { ok: false, message: 'That was not saved. Check your connection and try again.' };
      }
    };
    const pct = (row: HTMLElement) => Number(row.dataset.pct ?? 0);
    const fill = (meter: Element | null, n: number) => {
      if (!meter) return;
      meter.setAttribute('aria-valuenow', String(n));
      (meter.firstElementChild as HTMLElement).style.width = `${n}%`;
    };
    const paint = () => {
      lessons.forEach((row) => {
        const n = pct(row);
        row.classList.toggle('done', n === 100);
        fill($('[data-meter]', row), n);
        const said = $('[data-said]', row);
        if (said) said.textContent = n === 100 ? 'Done' : n ? `${n}%` : 'Not started';
        const button = $('[data-done]', row);
        if (button) {
          button.textContent = n === 100 ? 'Done' : 'Mark as done';
          button.setAttribute('aria-pressed', String(n === 100));
        }
      });
      $$('[data-module]', courseBox).forEach((mod) => {
        const rows = $$<HTMLElement>('[data-lesson]', mod);
        const count = $('[data-module-count]', mod);
        if (count) count.textContent = `${rows.filter((r) => pct(r) === 100).length} of ${rows.length} done`;
      });
      const all = Math.round(lessons.reduce((sum, r) => sum + pct(r), 0) / lessons.length);
      $$('[data-all-meter]', dash).forEach((meter) => fill(meter, all));
      $$('[data-all-pct]', dash).forEach((el) => (el.textContent = `${all}%`));
      // the card on the dashboard: the lesson touched last if it is not done yet, otherwise the first one that is not
      const toDo = lessons.filter((r) => pct(r) < 100);
      const next = toDo.find((r) => r.dataset.lesson === touched) ?? toDo[0];
      const started = lessons.some((r) => pct(r) > 0);
      const big = $('[data-next-big]', dash);
      const line = $('[data-next-line]', dash);
      const go = $('[data-next-go]', dash);
      if (big) big.textContent = !next ? 'All lessons done' : `${started ? 'Continue with' : 'Start with'} ${next.dataset.no ? `lesson ${next.dataset.no}` : next.dataset.name}`;
      if (line) line.textContent = !next ? 'New lessons land here as Avi films them.' : next.dataset.no ? `${next.dataset.part}: ${next.dataset.name}` : (next.dataset.part ?? '');
      if (go) go.textContent = !next ? 'Watch again' : started ? 'Go on' : 'Start';
    };
    lessons.forEach((row) => {
      const id = row.dataset.lesson!;
      const told = $('[data-les-status]', row);
      $('[data-done]', row)?.addEventListener('click', async () => {
        const before = row.dataset.pct ?? '0';
        const done = before !== '100';
        // taken back: the lesson is as far as its film was watched
        row.dataset.pct = done ? '100' : (row.dataset.watched ?? '0');
        touched = id;
        paint();
        const answer = await keep({ lesson: id, done: done ? '1' : '0' });
        if (!answer.ok) {
          row.dataset.pct = before;
          paint();
        }
        if (told) told.textContent = answer.ok && !demo ? '' : answer.message;
      });

      // notes: kept a moment after the last key, and when leaving the field or the page
      const area = $<HTMLTextAreaElement>('[data-note]', row);
      const status = $('[data-note-status]', row);
      if (!area) return;
      let kept = area.value;
      let timer = 0;
      const save = async () => {
        clearTimeout(timer);
        if (area.value === kept) return;
        const text = area.value;
        if (status) status.textContent = 'Saving';
        const answer = await keep({ lesson: id, note: text });
        if (answer.ok) kept = text;
        if (status) status.textContent = answer.ok ? (demo ? answer.message : 'Saved') : answer.message;
      };
      area.addEventListener('input', () => {
        clearTimeout(timer);
        if (status) status.textContent = '';
        timer = window.setTimeout(save, 1200);
      });
      area.addEventListener('blur', save);
      addEventListener('pagehide', () => {
        if (!demo && area.value !== kept) navigator.sendBeacon('/api/lessons/', new URLSearchParams({ lesson: id, note: area.value }));
      });
    });
  }

  // writing back in the inbox (for members with access): the message shows at once
  const reply = $<HTMLFormElement>('[data-reply]', dash);
  const area = reply ? (reply.elements.namedItem('body') as HTMLTextAreaElement) : null;
  // the line to write on grows with the message, up to a few lines
  const grow = () => {
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${area.scrollHeight + 2}px`;
  };
  area?.addEventListener('input', grow);
  // Enter sends, Shift and Enter starts a new line. On a phone Enter is a new line: its keyboard has no Shift at hand.
  area?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || matchMedia('(pointer: coarse)').matches) return;
    e.preventDefault();
    reply?.requestSubmit();
  });
  reply?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!area) return;
    const button = $<HTMLButtonElement>('button[type=submit]', reply);
    const status = $('[data-status]', reply);
    const text = area.value.trim();
    const say = (line: string, bad = false) => {
      if (!status) return;
      status.textContent = line;
      status.classList.toggle('bad', bad);
    };
    if (!text) return;
    const add = () => {
      if (!thread) return;
      const el = (tag: string, cls: string, ...inside: (Node | string)[]) => {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        node.append(...inside);
        return node;
      };
      $('[data-thread-empty]', dash)?.remove();
      // the first message of today gets the day above it
      if (thread.dataset.lastDay !== thread.dataset.today) {
        thread.append(el('p', 'talk-day', el('span', '', 'Today')));
        thread.dataset.lastDay = thread.dataset.today;
      }
      const follows = thread.lastElementChild?.matches('.msg.mine');
      // one tick: sent. The second one comes when the crew have read it.
      const ticks = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      ticks.setAttribute('class', 'ticks');
      ticks.setAttribute('viewBox', '0 0 18.6 12');
      ticks.setAttribute('role', 'img');
      ticks.setAttribute('aria-label', 'Sent');
      const tick = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      tick.setAttribute('d', 'M1.2 6.6 4.6 10 11.6 2');
      ticks.append(tick);
      const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
      const message = el('article', follows ? 'msg mine' : 'msg mine first', el('span', 'sr', 'You: '), el('p', 'msg-body', text), el('p', 'msg-at', el('time', '', time), ticks));
      thread.append(message);
      const lastLine = $('[data-inbox-last]', dash);
      if (lastLine) lastLine.textContent = `You: ${text.replace(/\s+/g, ' ').slice(0, 84)}`;
      area.value = '';
      grow();
      thread.scrollTop = thread.scrollHeight;
    };
    if (demo) {
      add();
      return say('This is the demo, so nothing is sent.');
    }
    if (button) button.disabled = true;
    say('Sending');
    try {
      const res = await fetch(reply.action, { method: 'POST', body: new FormData(reply), headers: { accept: 'application/json' } });
      const answer = (await res.json()) as { ok: boolean; message: string };
      if (answer.ok) add();
      say(answer.ok ? '' : answer.message, !answer.ok);
    } catch {
      say('Sending did not work. Check your connection and try again.', true);
    }
    if (button) button.disabled = false;
  });

  // the picture: cut to a square of at most 256 pixels here in the browser, then saved with the form
  const form = $<HTMLFormElement>('[data-profile]', dash);
  const file = $<HTMLInputElement>('[data-avatar-file]', dash);
  const kept = form?.elements.namedItem('avatar') as HTMLInputElement | null;
  const paint = (src: string) =>
    $$('[data-avatar]', dash).forEach((el) => {
      const img = document.createElement('img');
      img.src = src;
      img.alt = '';
      el.replaceChildren(img);
    });
  file?.addEventListener('change', () => {
    const picked = file.files?.[0];
    if (!picked || !kept) return;
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const size = Math.min(256, side);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      canvas.getContext('2d')?.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      kept.value = canvas.toDataURL('image/jpeg', 0.82);
      kept.disabled = false;
      paint(kept.value);
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(picked);
  });
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const status = $('[data-status]', form);
    const say = (text: string, bad = false) => {
      if (!status) return;
      status.textContent = text;
      status.classList.toggle('bad', bad);
    };
    say('Saving');
    try {
      const res = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { accept: 'application/json' } });
      const answer = (await res.json()) as { ok: boolean; message: string };
      say(answer.message, !answer.ok);
      const typed = (form.elements.namedItem('name') as HTMLInputElement).value.trim();
      if (answer.ok) $$('[data-me-name]', dash).forEach((shown) => (shown.textContent = typed || 'Your name'));
    } catch {
      say('Saving did not work. Check your connection and try again.', true);
    }
  });
});

/* ── Start ─────────────────────────────────────────────────────────────────────────────────── */
measure();
frame();
if (zero) {
  // the handwriting is written once per visit; after that, and when landing lower on the page, it is simply there
  if (scrollY > 40 || remember.get('mz-intro')) finishHand();
  else drawHand();
}
