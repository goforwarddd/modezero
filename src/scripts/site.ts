// Everything that moves on the site, in one file:
// the handwriting, the light that changes per mode, the drifting frames, the chalk marks,
// the photo viewer, the playlist player, the pile of old prints and the forms.
// People who ask their device for less motion get the finished states without the movement.

import { LIGHTS, isLight, rgb, type Light, type LightName } from '~/data/lights';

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

function finishHand() {
  if (full) full.style.opacity = '1';
  body.classList.add('intro-done');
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
  setTimeout(() => {
    body.classList.add('intro-done');
    remember.set('mz-intro', '1');
  }, end + 180);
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

const pageLight = LIGHTS[(body.dataset.pageLight as LightName) || 'zero'] ?? LIGHTS.zero;
const mix = (A: Light, B: Light, t: number) => A.map((c, i) => c.map((v, j) => lerp(v, B[i][j], t))) as Light;

let vh = innerHeight;
let zeroTop = 0;
let zeroH = 1;
let tops: number[] = [];
let geo: { el: HTMLElement; mid: number; s: number; ty: number }[] = [];
let lastKey = '';
let lastY = scrollY;
let ticking = false;

function measure() {
  vh = innerHeight;
  if (zero) {
    const r = zero.getBoundingClientRect();
    zeroTop = r.top + scrollY;
    zeroH = r.height;
  }
  tops = lit.map((m) => m.getBoundingClientRect().top + scrollY);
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

  // the bar: a plain strip once the page has moved, away while reading down, back on the way up
  if (bar) {
    bar.classList.toggle('stuck', y > 40);
    if (y > lastY + 4 && y > 160) bar.classList.add('away');
    else if (y < lastY - 4 || y < 160) bar.classList.remove('away');
  }
  lastY = y;

  // home: the room lights up behind the handwriting, which moves up to make place for the sentence
  if (zero && dark && say) {
    const p = clamp((y - zeroTop) / Math.max(1, zeroH - vh));
    dark.style.setProperty('--r', lerp(-30, 140, ease(seg(p, 0.03, 0.5))).toFixed(1));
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
  let st = pageLight;
  lit.forEach((m, i) => {
    const t = clamp((y + vh - tops[i]) / (vh * 0.6));
    const next = LIGHTS[m.dataset.light as LightName];
    if (t > 0 && next) st = mix(st, next, ease(t));
  });
  const key = st.flat().map((v) => Math.round(v)).join();
  if (key !== lastKey) {
    lastKey = key;
    root.classList.toggle('on-light', isLight(st[0]));
    root.style.setProperty('--base', rgb(st[0]));
    root.style.setProperty('--g1', rgb(st[1]));
    root.style.setProperty('--g2', rgb(st[2]));
  }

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

/* ── Chalk marks draw when they come into view; film clips play only while visible ─────────── */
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
    $$<HTMLVideoElement>('.frame video').forEach((v) => films.observe(v));
  }
} else {
  $$('[data-mark]').forEach((el) => el.classList.add('on'));
}
// with reduced motion the clips do not start by themselves: a tap plays or pauses one
if (reduce) {
  $$<HTMLVideoElement>('.frame video').forEach((v) => {
    v.addEventListener('click', () => (v.paused ? v.play().catch(() => {}) : v.pause()));
  });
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
    items = $$<HTMLAnchorElement>('a', a.closest('[data-gallery]')!);
    show(items.indexOf(a));
    lightbox.showModal();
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

/* ── Ticket shop in a window on the page (only when the page asks for it) ──────────────────── */
const shop = $<HTMLDialogElement>('#shop');
if (shop && typeof shop.showModal === 'function') {
  $$<HTMLAnchorElement>('a[data-shop]').forEach((a) =>
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      const f = $<HTMLIFrameElement>('iframe', shop);
      if (f && !f.src && f.dataset.src) f.src = f.dataset.src;
      shop.showModal();
    }),
  );
}

/* ── Playlist of the week ──────────────────────────────────────────────────────────────────── */
interface ScSound {
  title?: string;
  user?: { username?: string };
}
interface ScWidget {
  bind(event: string, fn: (e?: { relativePosition?: number }) => void): void;
  load(url: string, options: Record<string, unknown>): void;
  play(): void;
  toggle(): void;
  prev(): void;
  next(): void;
  getCurrentSound(fn: (s: ScSound | null) => void): void;
}
declare const SC: { Widget: ((el: HTMLIFrameElement) => ScWidget) & { Events: Record<string, string> } };

$$('[data-player]').forEach((player) => {
  const rows = $$<HTMLAnchorElement>('a[data-playlist]', player);
  const now = $('.now', player);
  const title = $('.now-title', player);
  const progress = $('.now-bar span', player);
  const holder = $('[data-frame]', player);
  if (!holder) return;

  let widget: ScWidget | undefined;
  let iframe: HTMLIFrameElement | undefined;
  let current: HTMLAnchorElement | undefined;
  let started = false;
  let fallback = 0;
  let api: Promise<void> | undefined;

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

  const label = (text?: string) => {
    rows.forEach((r) => {
      const state = $('.vol-state', r)!;
      const mine = r === current;
      r.classList.toggle('is-current', mine);
      state.textContent = mine && text ? text : (state.dataset.idle ?? 'Play');
    });
  };
  // SoundCloud's own player, shown when the browser will not start the sound for us
  const reveal = () => {
    holder.classList.add('show');
    label('Press play below');
  };
  const named = () =>
    widget?.getCurrentSound((s) => {
      if (title && s?.title) title.textContent = s.user?.username ? `${s.title}, ${s.user.username}` : s.title;
    });

  function wire() {
    if (!iframe) return;
    widget = SC.Widget(iframe);
    const E = SC.Widget.Events;
    widget.bind(E.READY, () => widget?.play());
    widget.bind(E.PLAY, () => {
      started = true;
      clearTimeout(fallback);
      label('Pause');
      if (now) now.hidden = false;
      named();
    });
    widget.bind(E.PAUSE, () => label('Play'));
    widget.bind(E.FINISH, () => label('Play'));
    widget.bind(E.PLAY_PROGRESS, (e) => {
      if (progress && e?.relativePosition != null) progress.style.width = `${(e.relativePosition * 100).toFixed(2)}%`;
    });
  }

  async function start(row: HTMLAnchorElement) {
    current = row;
    started = false;
    label('Loading');
    if (progress) progress.style.width = '0';
    clearTimeout(fallback);
    fallback = window.setTimeout(() => !started && reveal(), 4000);
    const url = row.dataset.playlist!;
    if (iframe && widget) {
      widget.load(url, { ...options, callback: () => widget?.play() });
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

  rows.forEach((row) =>
    row.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      if (row === current && widget && started) widget.toggle();
      else start(row);
    }),
  );
  $('[data-prev]', player)?.addEventListener('click', () => widget?.prev());
  $('[data-next]', player)?.addEventListener('click', () => widget?.next());
});

/* ── The pile of old prints ────────────────────────────────────────────────────────────────── */
$$('[data-pile]').forEach((pile) => {
  const order = $$('.print', pile);
  if (order.length < 2) return;
  let busy = false;
  let timer = 0;
  const next = () => {
    if (busy) return;
    busy = true;
    const top = order[0];
    top.classList.add('leaving');
    setTimeout(
      () => {
        order.push(order.shift()!);
        order.forEach((p, k) => (p.style.zIndex = String(order.length - k)));
        top.classList.remove('leaving');
        busy = false;
      },
      reduce ? 0 : 340,
    );
  };
  const auto = (on: boolean) => {
    clearInterval(timer);
    if (on && !reduce) timer = window.setInterval(next, 3800);
  };
  pile.addEventListener('click', () => {
    next();
    auto(true);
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

/* ── Start ─────────────────────────────────────────────────────────────────────────────────── */
measure();
frame();
if (zero) {
  // the handwriting is written once per visit; after that, and when landing lower on the page, it is simply there
  if (scrollY > 40 || remember.get('mz-intro')) finishHand();
  else drawHand();
}
