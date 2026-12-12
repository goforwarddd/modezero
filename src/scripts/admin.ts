// The admin page (/admin/): what the crew click on. Only loaded there.
//
// The page arrives with its facts in a block of JSON (#adm-data): the picked nights, the emails
// as they are set up, the log, the crew. Every change goes to /api/admin/ as one small request and
// the page shows it at once. In the demo nothing is sent: the page only acts as if.
import { TICKET_STATE } from '~/data/tickets';
import { AUTOMATIONS, KIND_LABELS, isEmailKind, renderEmail, type EmailKind, type EmailSetup } from '~/data/emails';
import { withName } from '~/data/inbox';
import type { AdminEvent, AdminTicket, TicketsOverview } from '~/lib/cm';
import type { AnalyticsOverview, AnalyticsTotals, Period } from '~/lib/ga';
import { addDays, longDate } from '~/lib/time';
import { columns, legend, line, type Band } from './charts';

interface NightRow {
  date: string;
  note: string;
}
interface LogRow {
  id: number;
  created_at: string;
  kind: string;
  to_email: string;
  subject: string;
  status: 'sent' | 'failed';
}
interface User {
  email: string;
  name?: string | null;
  role: string;
  fixed?: boolean;
}
interface Sales {
  connected: boolean;
  hook: boolean;
  live: boolean;
  last30: number;
  allTime: number;
  subscribers: number;
  stopping: number;
  monthly: number;
  months: { month: string; amount: number; count: number; start: number; monthly: number; refund: number; members: number; fresh: number }[];
  coming: { at: string; email: string; amount: number }[];
  retrying: { email: string; amount: number }[];
  payments: { id: string; paid_at: string; email: string; kind: string; amount: number; number: string; url: string }[];
  available: number | null;
  pending: number | null;
  schedule: string | null;
  payouts: { id: string; amount: number; status: string; created: string | null; arrives: string | null }[];
}
interface Msg {
  member_id: string;
  sender: 'crew' | 'member';
  author?: string | null;
  body: string;
  created_at?: string;
  read_at?: string | null;
}
interface Convo {
  member_id: string;
  name: string;
  email: string;
  last: Msg;
  unread: number;
  count: number;
}
interface Welcome {
  on: boolean;
  from: string;
  body: string;
}
interface CourseLesson {
  id: string;
  no: string;
  name: string;
  still: string;
  length: number;
  about: string;
}
interface CourseModule {
  part: string;
  lessons: CourseLesson[];
}
interface Data {
  demo: boolean;
  me: string;
  today: string;
  weekday: number;
  fallback: string;
  nights: NightRow[];
  course?: CourseModule[];
  offer?: { once: number; monthly: number; monthlyStarts: 'later' | 'now'; showPrices: boolean; pageOn: boolean };
  frames?: { key: string; url: string }[];
  origin: string;
  domain: string;
  setups?: Record<EmailKind, EmailSetup>;
  log?: LogRow[];
  views?: Record<string, string>;
  users?: User[];
  sales?: Sales;
  tickets?: TicketsOverview;
  ticketTypes?: Record<string, AdminTicket[]>;
  analytics?: Record<Period, AnalyticsOverview>;
  inbox?: Convo[];
  people?: { id: string; name: string; email: string }[];
  threads?: Record<string, Msg[]>;
  meName: string;
  welcome?: Welcome;
  roles: Record<string, { label: string; can: string }>;
}
interface Answer {
  ok: boolean;
  message: string;
  demo?: boolean;
  tickets?: TicketsOverview;
  analytics?: AnalyticsOverview;
  types?: AdminTicket[];
  nights?: NightRow[];
  setup?: EmailSetup;
  html?: string;
  log?: LogRow[];
  users?: User[];
  sales?: Sales;
  inbox?: Convo[];
  thread?: Msg[];
  welcome?: Welcome;
}

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];

type Child = Node | string | null | undefined | false;
/** Makes an element. Text always goes in as text, never as HTML. */
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string | boolean | undefined> = {}, ...children: Child[]) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return el;
}
const TRASH = 'M5 7h14M10 7V4.8h4V7M6.8 7l.8 12.2h8.8L17.2 7M10 10.5v5.5M14 10.5v5.5';
const OUT = 'M9.5 5.5h9v9M18.2 5.8 6 18';
const EYE = 'M2.6 12s3.5-6.4 9.4-6.4S21.4 12 21.4 12s-3.5 6.4-9.4 6.4S2.6 12 2.6 12ZM12 14.8c1.5 0 2.8-1.3 2.8-2.8S13.5 9.2 12 9.2 9.2 10.5 9.2 12s1.3 2.8 2.8 2.8Z';
function icon(d: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

const raw = $('#adm-data')?.textContent;
if ($('[data-adm]') && raw) start(JSON.parse(raw) as Data);

function start(data: Data) {
  /* ── A short message after every change ─────────────────────────────────────────────────── */
  const toast = $('[data-toast]');
  let hide = 0;
  let last = { text: '', at: 0 };
  function say(text: string, bad = false) {
    if (!toast || !text) return;
    // the demo answers every change with the same line: once in a while is enough
    if (!bad && text === last.text && Date.now() - last.at < 9000) return;
    last = { text, at: Date.now() };
    toast.textContent = text;
    toast.classList.toggle('bad', bad);
    toast.classList.add('show');
    clearTimeout(hide);
    hide = window.setTimeout(() => toast.classList.remove('show'), bad ? 5200 : 2800);
  }

  async function call(action: string, more: Record<string, unknown> = {}): Promise<Answer> {
    // the demo saves nothing; reading the events in Tickets from CM.com is the one thing it does ask
    if (data.demo && !['tickets', 'tickets-event', 'tickets-refresh'].includes(action)) return { ok: true, demo: true, message: 'This is the demo, so nothing is saved.' };
    try {
      const res = await fetch('/api/admin/', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ action, ...more }),
      });
      if (res.status === 401) location.assign('/login/?next=/admin/');
      return (await res.json()) as Answer;
    } catch {
      return { ok: false, message: 'That did not work. Check your connection and try again.' };
    }
  }

  agenda();
  lessons();
  offer();
  members();
  inbox();
  emails();
  sales();
  tickets();
  analytics();
  users();
  settings();

  /* ── Agenda: click the nights Afterworkz is on ──────────────────────────────────────────── */
  function agenda() {
    const cal = $('[data-cal]');
    const months = $('[data-cal-months]');
    const list = $('[data-nights]');
    if (!cal || !months || !list) return;
    const prev = $<HTMLButtonElement>('[data-cal-prev]', cal)!;
    const next = $<HTMLButtonElement>('[data-cal-next]', cal)!;
    const fill = $<HTMLButtonElement>('[data-cal-fill]', cal)!;
    const now = $('[data-now]');
    const why = $('[data-now-why]');
    const none = $('[data-nights-none]');

    const picked = new Map(data.nights.map((n) => [n.date, n.note ?? '']));
    // the words that mark a night as off (the site reads them the same way: isOff in src/lib/agenda.ts)
    const OFF = 'No Afterworkz';
    const isOff = (words?: string) => /^\s*no afterworkz\b/i.test(words ?? '');
    const thisMonth = data.today.slice(0, 7);
    let first = thisMonth;
    let shown = 1;

    const shift = (ym: string, by: number) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + by, 1)).toISOString().slice(0, 7);
    const daysIn = (ym: string) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
    const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
    const daysOf = (ym: string) => Array.from({ length: daysIn(ym) }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);

    function month(ym: string) {
      const title = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${ym}-01T12:00:00Z`));
      const grid = h('div', { class: 'month-grid' });
      for (const w of ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']) grid.append(h('span', { class: 'wd', 'aria-hidden': 'true' }, w));
      // the week starts on Monday
      for (let i = (weekday(`${ym}-01`) + 6) % 7; i > 0; i--) grid.append(h('span'));
      for (const date of daysOf(ym)) {
        const cls = ['day', weekday(date) === data.weekday && 'usual', date === data.today && 'today'].filter(Boolean).join(' ');
        grid.append(
          h('button', { type: 'button', class: cls, 'data-date': date, 'aria-pressed': String(picked.has(date)), 'aria-label': longDate(date, true), disabled: date < data.today }, String(+date.slice(8))),
        );
      }
      return h('div', { class: 'month' }, h('h3', {}, title), grid);
    }

    function paint() {
      shown = Math.max(1, Math.min(3, Math.floor((months!.clientWidth + 40) / 320)));
      months!.style.setProperty('--months', String(shown));
      months!.replaceChildren(...Array.from({ length: shown }, (_, i) => month(shift(first, i))));
      prev.disabled = first <= thisMonth;

      const coming = [...picked.keys()].filter((d) => d >= data.today).sort();
      list!.replaceChildren(
        ...coming.map((date) => {
          // what is on that night: a few lines, shown on the Afterworkz page as they are typed
          const words = h('textarea', {
            rows: '2',
            maxlength: '300',
            placeholder: 'What is on: the workshop, the DJs. It shows on the Afterworkz page.',
            'aria-label': `What is on, ${longDate(date)}`,
          }) as HTMLTextAreaElement;
          words.value = picked.get(date) ?? '';
          const fit = () => {
            words.style.height = 'auto';
            words.style.height = `${words.scrollHeight + 2}px`;
          };
          // a night that is announced as off: its words start with "No Afterworkz". The switch writes
          // those two words, and follows them when someone types them.
          const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
          box.checked = isOff(words.value);
          const save = async () => {
            const text = words.value.trim();
            box.checked = isOff(text);
            if (text === (picked.get(date) ?? '')) return;
            picked.set(date, text);
            marks();
            const answer = await call('note', { date, note: text });
            say(answer.message, !answer.ok);
          };
          words.addEventListener('input', fit);
          words.addEventListener('change', save);
          box.addEventListener('change', () => {
            const rest = words.value.replace(/^\s*no afterworkz\b[^\n]*\n?/i, '').trim();
            words.value = box.checked ? [OFF, rest].filter(Boolean).join('\n') : rest;
            fit();
            save();
          });
          const off = h('button', { type: 'button', class: 'look', title: 'Take off the agenda', 'aria-label': `Take ${longDate(date)} off the agenda` }, icon(TRASH));
          off.addEventListener('click', () => toggle(date));
          requestAnimationFrame(fit);
          return h(
            'li',
            { 'data-night': date },
            h('strong', {}, longDate(date, date.slice(0, 4) !== data.today.slice(0, 4))),
            words,
            h('label', { class: 'switch night-off' }, box, h('span', {}, OFF)),
            off,
          );
        }),
      );
      if (none) none.hidden = coming.length > 0;
      marks();
    }

    // Which night the site names now: the first picked night that is on, or else the next usual
    // weekday by itself (skipping one that is announced as off). That row gets the amber mark;
    // a night that is off is dimmed.
    function marks() {
      const coming = [...picked.keys()].filter((d) => d >= data.today).sort();
      const soonest = coming.find((d) => !isOff(picked.get(d)));
      $$<HTMLLIElement>('li[data-night]', list!).forEach((li) => {
        li.classList.toggle('first', li.dataset.night === soonest);
        li.classList.toggle('off', isOff(picked.get(li.dataset.night!)));
      });
      let usual = data.today;
      for (let i = 0; i < 70 && (weekday(usual) !== data.weekday || isOff(picked.get(usual))); i++) usual = new Date(Date.parse(`${usual}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
      const shown = soonest ?? usual;
      if (now) now.textContent = `${shown === data.today ? 'Tonight, ' : ''}${longDate(shown)}`;
      if (why) why.hidden = Boolean(soonest);
    }

    async function toggle(date: string) {
      const on = !picked.has(date);
      const before = picked.get(date);
      if (on) picked.set(date, '');
      else picked.delete(date);
      paint();
      const answer = await call('night', { date, on });
      if (!answer.ok) {
        if (on) picked.delete(date);
        else picked.set(date, before ?? '');
        paint();
      }
      say(answer.message, !answer.ok);
    }

    months.addEventListener('click', (e) => {
      const day = (e.target as Element).closest<HTMLButtonElement>('button[data-date]');
      if (!day || day.disabled) return;
      const date = day.dataset.date!;
      toggle(date).then(() => $<HTMLButtonElement>(`button[data-date="${date}"]`, months)?.focus());
    });
    prev.addEventListener('click', () => {
      first = shift(first, -1);
      paint();
    });
    next.addEventListener('click', () => {
      first = shift(first, 1);
      paint();
    });
    fill.addEventListener('click', async () => {
      const dates = Array.from({ length: shown }, (_, i) => daysOf(shift(first, i)))
        .flat()
        .filter((d) => d >= data.today && weekday(d) === data.weekday && !picked.has(d));
      if (!dates.length) return say('Every Tuesday shown is already picked.');
      dates.forEach((d) => picked.set(d, ''));
      paint();
      const answer = await call('nights', { dates });
      if (!answer.ok) dates.forEach((d) => picked.delete(d));
      else if (answer.nights) {
        picked.clear();
        answer.nights.forEach((n) => picked.set(n.date, n.note ?? ''));
      }
      paint();
      say(answer.message, !answer.ok);
    });

    let width = 0;
    new ResizeObserver(() => {
      // only when the room for months changes, not on every repaint
      if (months.clientWidth && Math.abs(months.clientWidth - width) > 4) {
        width = months.clientWidth;
        paint();
      }
    }).observe(months);
    paint();
  }

  /* ── Members: find someone, download the list ───────────────────────────────────────────── */
  /* ── Subscription: what access costs ──────────────────────────────────────────────────────── */
  function offer() {
    const form = $<HTMLFormElement>('[data-offer]');
    if (!form || !data.offer) return;
    const line = $('[data-offer-line]', form);
    const status = $('[data-offer-status]', form);
    const read = () => ({
      once: Number((form.elements.namedItem('once') as HTMLInputElement).value),
      monthly: Number((form.elements.namedItem('monthly') as HTMLInputElement).value),
      monthlyStarts: (form.elements.namedItem('monthlyStarts') as RadioNodeList).value === 'now' ? 'now' : 'later',
      showPrices: (form.elements.namedItem('showPrices') as HTMLInputElement).checked,
      pageOn: (form.elements.namedItem('pageOn') as HTMLInputElement).checked,
    });
    // in words what a new member pays, as they will read it
    const say2 = () => {
      const o = read();
      if (!line) return;
      const ok = Number.isInteger(o.once) && o.once >= 1 && Number.isInteger(o.monthly) && o.monthly >= 1;
      line.textContent = !ok
        ? 'Whole euros, please.'
        : o.monthlyStarts === 'now'
          ? `A new member pays €${o.once + o.monthly} on the first day, then €${o.monthly} every month.`
          : `A new member pays €${o.once} on the first day, then €${o.monthly} every month from a month later.`;
    };
    form.addEventListener('input', () => {
      say2();
      if (status) status.textContent = 'Not saved yet';
    });
    say2();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const button = $<HTMLButtonElement>('button[type=submit]', form);
      if (button) button.disabled = true;
      const answer = await call('offer-save', { offer: read() });
      if (button) button.disabled = false;
      if (status) status.textContent = answer.ok ? (data.demo ? '' : 'Saved') : answer.message;
      say(answer.message, !answer.ok);
    });
  }

  /* ── Lessons: the course, its modules and the lessons in each ─────────────────────────────── */
  // The whole course is one list in the page. Typing changes that list; moving, adding and
  // removing draw it again. "Save" sends the list as it stands, and the site checks it once more.
  function lessons() {
    const box = $('[data-course-edit]');
    const status = $('[data-course-status]');
    if (!box || !data.course) return;
    const modules: CourseModule[] = data.course.map((m) => ({ part: m.part, lessons: m.lessons.map((l) => ({ ...l })) }));
    const frames = data.frames ?? [];
    const UP = 'M12 18.5v-13M6.5 11 12 5.5l5.5 5.5';
    const DOWN = 'M12 5.5v13M6.5 13l5.5 5.5 5.5-5.5';
    const changed = () => {
      if (status) status.textContent = 'Not saved yet';
    };
    const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    const seconds = (typed: string) => {
      const [a, b] = typed.trim().split(':');
      const n = b === undefined ? Number(a) * 60 : Number(a) * 60 + Number(b);
      return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
    };
    const move = <T,>(list: T[], from: number, by: number) => {
      const to = from + by;
      if (to < 0 || to >= list.length) return;
      list.splice(to, 0, list.splice(from, 1)[0]);
      changed();
      paint();
    };
    const arrow = (d: string, label: string, off: boolean, go: () => void) => {
      const b = h('button', { type: 'button', class: 'look', title: label, 'aria-label': label, disabled: off }, icon(d));
      b.addEventListener('click', go);
      return b;
    };
    const field = <K extends 'input' | 'textarea'>(tag: K, label: string, value: string, props: Record<string, string>, set: (v: string) => void) => {
      const el = h(tag, props) as HTMLInputElement | HTMLTextAreaElement;
      el.value = value;
      el.addEventListener('input', () => {
        set(el.value);
        changed();
      });
      return h('label', { class: 'cf' }, h('span', {}, label), el);
    };

    function lessonRow(m: CourseModule, mi: number, l: CourseLesson, li: number) {
      const shot = h('img', { alt: '', width: '120', height: '90', loading: 'lazy' });
      const showShot = () => {
        const url = frames.find((f) => f.key === l.still)?.url;
        if (url) shot.setAttribute('src', url);
        else shot.removeAttribute('src');
      };
      showShot();
      const frame = h('select', {}, h('option', { value: '' }, 'No frame yet'), ...frames.map((f) => h('option', { value: f.key, selected: f.key === l.still }, f.key.replace(/^lessons\//, '').replace(/-/g, ' '))));
      frame.addEventListener('change', () => {
        l.still = frame.value;
        showShot();
        changed();
      });
      const where = h('select', {}, ...modules.map((other, oi) => h('option', { value: String(oi), selected: oi === mi }, other.part || `Module ${oi + 1}`)));
      where.addEventListener('change', () => {
        m.lessons.splice(li, 1);
        modules[Number(where.value)].lessons.push(l);
        changed();
        paint();
      });
      const gone = h('button', { type: 'button', class: 'look', title: 'Remove this lesson', 'aria-label': `Remove the lesson ${l.name || 'without a name'}` }, icon(TRASH));
      gone.addEventListener('click', () => {
        if (!confirm(`Remove "${l.name || 'this lesson'}"? What members wrote and marked with it stays kept, in case you add it back.`)) return;
        m.lessons.splice(li, 1);
        changed();
        paint();
      });
      return h(
        'li',
        { class: 'cl' },
        h('span', { class: 'cl-shot' }, shot),
        h(
          'div',
          { class: 'cl-fields' },
          h(
            'div',
            { class: 'cl-top' },
            field('input', 'Number', l.no, { type: 'text', maxlength: '8', placeholder: '2.4', class: 'cf-no' }, (v) => (l.no = v)),
            field('input', 'Name', l.name, { type: 'text', maxlength: '100', placeholder: 'What the lesson is called' }, (v) => (l.name = v)),
            field('input', 'Length', l.length ? clock(l.length) : '', { type: 'text', maxlength: '8', placeholder: '4:49', inputmode: 'numeric', class: 'cf-len' }, (v) => (l.length = seconds(v))),
          ),
          field('textarea', 'A few words', l.about, { rows: '2', maxlength: '400', placeholder: 'What this lesson is about, in a line or two' }, (v) => (l.about = v)),
          h('div', { class: 'cl-foot' }, h('label', { class: 'cf' }, h('span', {}, 'Frame'), frame), h('label', { class: 'cf' }, h('span', {}, 'Module'), where)),
        ),
        h(
          'span',
          { class: 'cl-moves' },
          arrow(UP, 'Move up', li === 0, () => move(m.lessons, li, -1)),
          arrow(DOWN, 'Move down', li === m.lessons.length - 1, () => move(m.lessons, li, 1)),
          gone,
        ),
      );
    }

    function paint() {
      box!.replaceChildren(
        ...modules.map((m, mi) => {
          const add = h('button', { type: 'button', class: 'plain' }, 'Add a lesson');
          add.addEventListener('click', () => {
            m.lessons.push({ id: '', no: '', name: '', still: '', length: 0, about: '' });
            changed();
            paint();
            $<HTMLInputElement>(`.cm:nth-child(${mi + 1}) .cl:last-child input[placeholder^="What the lesson"]`, box!)?.focus();
          });
          const gone = h('button', { type: 'button', class: 'look', title: 'Remove this module', 'aria-label': `Remove the module ${m.part}`, disabled: m.lessons.length > 0 }, icon(TRASH));
          gone.addEventListener('click', () => {
            modules.splice(mi, 1);
            changed();
            paint();
          });
          return h(
            'section',
            { class: 'cm' },
            h(
              'header',
              { class: 'cm-head' },
              field('input', 'Module', m.part, { type: 'text', maxlength: '60', placeholder: 'Module 1' }, (v) => (m.part = v)),
              h(
                'span',
                { class: 'cl-moves' },
                arrow(UP, 'Move the module up', mi === 0, () => move(modules, mi, -1)),
                arrow(DOWN, 'Move the module down', mi === modules.length - 1, () => move(modules, mi, 1)),
                gone,
              ),
            ),
            h('ol', { class: 'cls' }, ...m.lessons.map((l, li) => lessonRow(m, mi, l, li))),
            m.lessons.length === 0 && h('p', { class: 'fine' }, 'No lessons in this module yet. An empty module is not shown to members.'),
            h('p', { class: 'cm-add' }, add),
          );
        }),
      );
    }
    paint();

    $('[data-module-add]')?.addEventListener('click', () => {
      modules.push({ part: `Module ${modules.length + 1}`, lessons: [] });
      changed();
      paint();
      $<HTMLInputElement>('.cm:last-child .cm-head input', box)?.focus();
    });
    $<HTMLButtonElement>('[data-course-save]')?.addEventListener('click', async (e) => {
      const button = e.currentTarget as HTMLButtonElement;
      button.disabled = true;
      const answer = (await call('lessons-save', { modules })) as Answer & { modules?: CourseModule[] };
      button.disabled = false;
      if (status) status.textContent = answer.ok ? (data.demo ? '' : 'Saved') : answer.message;
      say(answer.message, !answer.ok);
      // new lessons got their own key on the way in: take those over, so a second save keeps them
      if (answer.ok && answer.modules) {
        modules.splice(0, modules.length, ...answer.modules);
        paint();
      }
    });
  }

  function members() {
    const table = $('[data-members]');
    if (!table) return;
    const rows = $$<HTMLTableRowElement>('tbody tr', table);
    const none = $('[data-find-none]');
    $<HTMLInputElement>('[data-find]')?.addEventListener('input', (e) => {
      const q = (e.target as HTMLInputElement).value.trim().toLowerCase();
      let hits = 0;
      for (const row of rows) {
        const hit = !q || `${row.dataset.name} ${row.dataset.email}`.toLowerCase().includes(q);
        row.hidden = !hit;
        if (hit) hits++;
      }
      if (none) none.hidden = hits > 0 || rows.length === 0;
    });
    $('[data-csv]')?.addEventListener('click', () => {
      // a cell that starts like a formula is made harmless for spreadsheet programs
      const cell = (v = '') => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
      const lines = [['Name', 'Email', 'Signed up', 'Last here'].map(cell).join(',')];
      for (const row of rows) lines.push([row.dataset.name, row.dataset.email, row.dataset.joined, row.dataset.seen].map(cell).join(','));
      const link = h('a', { href: URL.createObjectURL(new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' })), download: `mode-zero-members-${data.today}.csv` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    });
  }

  /* ── Emails: the words of each automation, and the log ──────────────────────────────────── */
  function emails() {
    const editor = $('[data-editor]');
    const form = $<HTMLFormElement>('[data-email-form]');
    const setups = data.setups;
    if (!editor || !form || !setups) return;
    const drawer = editor as HTMLDialogElement;
    const frame = $<HTMLIFrameElement>('iframe[data-pv]', editor)!;
    const field = <T extends HTMLElement = HTMLInputElement>(name: string) => form.elements.namedItem(name) as unknown as T;
    const names = ['subject', 'heading', 'message', 'button', 'fromName', 'fromEmail', 'replyTo'] as const;
    let open: EmailKind | undefined;
    let timer = 0;

    const read = (): EmailSetup => ({
      on: open && AUTOMATIONS[open].always ? true : field('on').checked,
      subject: field('subject').value.trim(),
      heading: field('heading').value.trim(),
      message: field<HTMLTextAreaElement>('message').value.trim(),
      button: field('button').value.trim(),
      fromName: field('fromName').value.trim(),
      fromEmail: field('fromEmail').value.trim(),
      replyTo: field('replyTo').value.trim(),
    });

    function preview() {
      if (!open) return;
      const setup = read();
      const mail = renderEmail(open, setup, AUTOMATIONS[open].sample, data.origin);
      frame.srcdoc = mail.html;
      $('[data-pv-subject]', editor!)!.textContent = mail.subject;
      $('[data-pv-from]', editor!)!.textContent = `${setup.fromName} <${setup.fromEmail}>`;
      $('[data-pv-to]', editor!)!.textContent = `To: ${AUTOMATIONS[open].to.toLowerCase()}`;
    }

    function mark(kind: EmailKind) {
      const flow = $(`[data-flow="${kind}"]`);
      if (!flow) return;
      flow.classList.toggle('off', !setups![kind].on);
      const state = $('[data-state]', flow);
      if (state) state.textContent = AUTOMATIONS[kind].always ? 'Always on' : setups![kind].on ? 'On' : 'Off';
    }

    function show(kind?: EmailKind) {
      open = kind;
      $$('[data-edit]').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.edit === kind)));
      if (!kind) {
        if (drawer.open) drawer.close();
        // what the page has to say shows on the page again
        if (toast) $('[data-adm] .dash-main')?.append(toast);
        return;
      }
      const auto = AUTOMATIONS[kind];
      const setup = setups![kind];
      $('[data-ed-title]', editor!)!.textContent = auto.email;
      $('[data-ed-when]', editor!)!.textContent = `Goes out when ${auto.trigger.charAt(0).toLowerCase()}${auto.trigger.slice(1)}. To: ${auto.to.toLowerCase()}.`;
      $('[data-ed-switch]', editor!)!.hidden = auto.always;
      $('[data-ed-always]', editor!)!.hidden = !auto.always;
      $('[data-ed-button]', editor!)!.hidden = !('link' in auto);
      $('[data-ed-words]', editor!)!.textContent = `Words that fill themselves in: ${Object.entries(auto.words)
        .map(([word, what]) => `${word} becomes ${what}`)
        .join(', ')}.${kind === 'code' ? ' The six digits always stand large above the message.' : ''}`;
      field('on').checked = setup.on;
      for (const name of names) field(name).value = setup[name];
      // The window opens first, the email goes in after. Chrome draws these closed-off frames in a
      // process of their own, and one that is filled while its window is still shut stays an empty dark box.
      if (!drawer.open) drawer.showModal();
      preview();
      // an open window lies on top of everything: "Saved" has to be said inside it
      if (toast) drawer.append(toast);
    }
    // Escape and a click next to the window close it
    drawer.addEventListener('close', () => open && show());
    drawer.addEventListener('click', (e) => e.target === drawer && show());

    $$('[data-edit]').forEach((button) =>
      button.addEventListener('click', () => {
        const kind = button.dataset.edit;
        if (isEmailKind(kind)) show(open === kind ? undefined : kind);
      }),
    );
    form.addEventListener('input', () => {
      clearTimeout(timer);
      timer = window.setTimeout(preview, 140);
    });
    $('[data-ed-close]', editor)?.addEventListener('click', () => show());

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!open) return;
      const kind = open;
      const setup = read();
      if (!setup.fromEmail.toLowerCase().endsWith(`@${data.domain}`)) return say(`The sender has to be an address at ${data.domain}.`, true);
      const answer = await call('email-save', { kind, setup });
      if (answer.ok) {
        setups[kind] = answer.setup ?? setup;
        mark(kind);
      }
      say(answer.message, !answer.ok);
    });
    $('[data-ed-test]', editor)?.addEventListener('click', async () => {
      if (!open) return;
      const answer = await call('email-test', { kind: open });
      say(answer.demo ? 'This is the demo, so no email is sent.' : answer.message, !answer.ok);
      if (!answer.demo) {
        const fresh = await call('email-log');
        if (fresh.ok && fresh.log) {
          data.log = fresh.log;
          paintLog();
        }
      }
    });

    // the log, with an eye on every line to look at the email as it was sent
    const body = $('[data-log]');
    const view = $<HTMLDialogElement>('[data-view]');
    const when = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    function paintLog() {
      if (!body) return;
      const rows = data.log ?? [];
      body.replaceChildren(
        ...rows.map((row) => {
          const eye = h('button', { type: 'button', class: 'look', 'aria-label': `Look at the email to ${row.to_email}` }, icon(EYE));
          eye.addEventListener('click', () => look(row));
          return h(
            'tr',
            {},
            h('td', { class: 'quiet' }, when.format(new Date(row.created_at))),
            h('td', { class: 'what' }, KIND_LABELS[row.kind] ?? row.kind, h('span', { class: 'narrow-only to' }, row.to_email), row.status === 'failed' && h('span', { class: 'narrow-only bad' }, 'Failed')),
            h('td', { class: 'give wide-only' }, row.to_email),
            h('td', { class: 'give wide-only' }, row.subject),
            h('td', { class: row.status === 'failed' ? 'wide-only bad' : 'wide-only quiet' }, row.status === 'failed' ? 'Failed' : 'Sent'),
            h('td', {}, eye),
          );
        }),
      );
      const none = $('[data-log-none]');
      if (none) none.hidden = rows.length > 0;
    }
    async function look(row: LogRow) {
      if (!view) return;
      let html = data.views?.[String(row.id)];
      if (!html) {
        const answer = await call('email-view', { id: row.id });
        if (!answer.ok || !answer.html) return say(answer.message || 'That email could not be opened.', true);
        html = answer.html;
      }
      $('[data-view-to]', view)!.textContent = `To ${row.to_email}, ${when.format(new Date(row.created_at))}`;
      $('[data-view-subject]', view)!.textContent = row.subject;
      // open first, fill after: see the note at the window for the words of an email
      if (!view.open) view.showModal();
      $<HTMLIFrameElement>('iframe', view)!.srcdoc = html;
    }
    $('[data-view-close]', view ?? undefined)?.addEventListener('click', () => view?.close());
    view?.addEventListener('click', (e) => {
      if (e.target === view) view.close();
    });
    paintLog();
  }

  /* ── Sales: what came in, what is ready for the bank, and sending it there ──────────────── */
  function sales() {
    const panel = $('#sales');
    const dash = $('[data-adm]');
    if (!panel || !dash) return;
    const money = $('[data-money]', panel)!;
    const note = $('[data-sales-note]', panel)!;
    const dialog = $<HTMLDialogElement>('[data-payout]');
    const form = $<HTMLFormElement>('[data-payout-form]');
    let state = data.sales;
    let asked = false;

    const euro = (cents: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100);
    const dayOf = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)) : '');
    const monthOf = (ym: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${ym}-01T12:00:00Z`));
    const WHAT: Record<string, string> = { start: 'The start', monthly: 'Monthly', refund: 'Given back' };
    const STANDS: Record<string, string> = { paid: 'At the bank', in_transit: 'On its way', pending: 'Being prepared', failed: 'Failed', canceled: 'Cancelled' };
    const EVERY: Record<string, string> = { daily: 'every day', weekly: 'every week', monthly: 'every month' };
    // The colours of the charts. The amber and the blue were checked as a pair on the light
    // ground of the admin: far enough apart for colour-blind eyes too, and dark enough against it.
    const MONTHLY = { key: 'monthly', label: 'Monthly', color: '#A85200' };
    const START = { key: 'start', label: 'The start', color: '#2A6FBF' };
    const BACK = { key: 'back', label: 'Given back', color: '#6B6964' };

    function paint() {
      const s = state;
      if (!s) return;
      const say = !s.connected
        ? 'Stripe is not connected yet. Put the secret key in Cloudflare as STRIPE_SECRET_KEY and the figures show up here.'
        : !s.hook
          ? 'Stripe is connected, but the webhook secret is missing (STRIPE_WEBHOOK_SECRET in Cloudflare). Until it is there, payments only show after "Read again from Stripe".'
          : !s.live
            ? 'Stripe is in test mode: these are test payments, not real money.'
            : '';
      note.textContent = say;
      note.hidden = !say;

      const manual = s.schedule === 'manual' || !s.schedule;
      const send = h('button', { type: 'button', class: 'btn small', disabled: !s.available || s.available <= 0 }, 'Transfer to bank');
      send.addEventListener('click', () => {
        if (!dialog || !form || !s.available) return;
        $('[data-payout-ready]', dialog)!.textContent = `${euro(s.available)} is ready. Send all of it, or type a smaller amount.`;
        (form.elements.namedItem('amount') as HTMLInputElement).value = (s.available / 100).toFixed(2);
        dialog.showModal();
      });
      money.replaceChildren(
        h(
          'div',
          { class: 'ready' },
          h('small', {}, 'Ready for the bank'),
          h('strong', {}, s.available === null ? 'Unknown' : euro(s.available)),
          manual ? send : h('span', {}, `Stripe sends it to the bank by itself, ${EVERY[s.schedule ?? ''] ?? 'on its own schedule'}.`),
        ),
        h('div', {}, h('small', {}, 'On its way in'), h('strong', {}, s.pending === null ? 'Unknown' : euro(s.pending)), h('span', {}, 'Paid by members, not yet released by Stripe.')),
        h(
          'div',
          {},
          h('small', {}, 'Members with access'),
          h('strong', {}, String(s.subscribers)),
          h('span', {}, `${euro(s.monthly)} a month from now on${s.stopping ? `. ${s.stopping} more ${s.stopping === 1 ? 'has' : 'have'} stopped and keep access until their month ends.` : '.'}`),
        ),
        h('div', {}, h('small', {}, 'Came in, last 30 days'), h('strong', {}, euro(s.last30)), h('span', {}, `${euro(s.allTime)} since the start.`)),
      );

      /* Coming in: the monthly payments that are planned, day by day for the coming month */
      // from today up to and including the same day next month: every member who pays monthly has one day in it
      const [year, month, day] = data.today.split('-').map(Number);
      const lastDay = new Date(Date.UTC(year, month, day, 12)).toISOString().slice(0, 10);
      const DAYS = Math.round((Date.parse(`${lastDay}T12:00:00Z`) - Date.parse(`${data.today}T12:00:00Z`)) / 86400_000) + 1;
      const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' });
      const shortDay = (date: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${date}T12:00:00Z`));
      const planned = s.coming.map((c) => ({ ...c, date: dayKey.format(new Date(c.at)) }));
      const soon = planned.filter((c) => c.date <= lastDay);
      const expected = soon.reduce((sum, c) => sum + c.amount, 0);
      $('[data-coming-total]', panel!)!.textContent = euro(expected);
      $('[data-coming-note]', panel!)!.textContent = soon.length ? `expected in the coming month, in ${soon.length} monthly ${soon.length === 1 ? 'payment' : 'payments'}.` : 'expected in the coming month.';
      const days: Band[] = Array.from({ length: DAYS }, (_, i) => {
        const date = addDays(data.today, i);
        const due = soon.filter((c) => c.date === date);
        const names = due.map((c) => c.email || 'A member');
        return {
          tick: i === 0 ? 'Today' : i % 7 === 0 ? shortDay(date) : '',
          title: i === 0 ? `Today, ${longDate(date)}` : longDate(date),
          values: { monthly: due.reduce((sum, c) => sum + c.amount, 0) / 100 },
          more: names.length > 6 ? [...names.slice(0, 6), `and ${names.length - 6} more`] : names,
        };
      });
      columns($('[data-coming-plot]', panel!)!, {
        bands: days,
        series: [{ ...MONTHLY, label: 'Monthly payments' }],
        format: (n) => euro(Math.round(n * 100)),
        label: 'Monthly payments planned for the coming month, per day',
        empty: 'No monthly payment is planned yet. They show here as soon as someone has access.',
        height: 170,
      });
      const retry = $('[data-coming-retry]', panel!)!;
      retry.hidden = s.retrying.length === 0;
      retry.textContent = s.retrying.length
        ? `${s.retrying.length === 1 ? 'One payment' : `${s.retrying.length} payments`} did not go through and Stripe is trying again: ${s.retrying.map((r) => r.email || 'a member').join(', ')}. Not counted above.`
        : '';
      $('[data-coming-rows]', panel!)!.replaceChildren(
        ...planned.map((c) => h('tr', {}, h('td', { class: 'quiet' }, shortDay(c.date)), h('td', {}, h('span', { class: 'cut', style: 'display:block' }, c.email || 'A member')), h('td', { class: 'num' }, euro(c.amount)))),
        ...s.retrying.map((r) => h('tr', {}, h('td', { class: 'quiet' }, 'Being tried again'), h('td', {}, h('span', { class: 'cut', style: 'display:block' }, r.email || 'A member')), h('td', { class: 'num' }, euro(r.amount)))),
      );

      /* Came in: per month what it was, and how many members paid */
      const shortMonth = (ym: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' }).format(new Date(`${ym}-01T12:00:00Z`));
      // the oldest first; months before the first payment are left off, but never fewer than six
      const filled = s.months.findLastIndex((m) => m.amount !== 0 || m.count > 0);
      const shown = s.months.slice(0, Math.max(6, filled + 1)).reverse();
      const newest = shown.length - 1;
      $('[data-months-legend]', panel!)!.replaceChildren(legend(s.months.some((m) => m.refund) ? [MONTHLY, START, BACK] : [MONTHLY, START]));
      columns($('[data-months-plot]', panel!)!, {
        bands: shown.map((m) => ({
          tick: shortMonth(m.month),
          title: monthOf(m.month),
          values: { monthly: m.monthly / 100, start: m.start / 100, back: m.refund / 100 },
          more: [`${m.count} ${m.count === 1 ? 'payment' : 'payments'}`],
        })),
        series: [MONTHLY, START],
        below: BACK,
        format: (n) => euro(Math.round(n * 100)),
        label: 'What came in per month, split into the start amounts and the monthly amounts',
        empty: 'Nothing has come in yet.',
        cap: (band, i) => (i === newest && band.values.monthly + band.values.start > 0 ? euro(Math.round((band.values.monthly + band.values.start) * 100)) : undefined),
      });
      line($('[data-members-plot]', panel!)!, {
        bands: shown.map((m) => ({ tick: shortMonth(m.month), title: monthOf(m.month), values: { members: m.members }, more: [`${m.fresh} new`] })),
        series: { key: 'members', label: 'Members who paid', color: '#1A1612' },
        format: (n) => String(n),
        label: 'How many members paid in each month',
        empty: 'Nobody has paid yet.',
        whole: true,
      });
      const listed = s.months.filter((m, i) => i < 3 || m.amount !== 0 || m.count > 0);
      $('[data-months]', panel!)!.replaceChildren(
        ...listed.map((m) => h('tr', {}, h('td', {}, monthOf(m.month)), h('td', { class: 'num' }, euro(m.start)), h('td', { class: 'num' }, euro(m.monthly)), h('td', { class: m.refund ? 'num minus' : 'num quiet' }, euro(m.refund)), h('td', { class: 'num' }, euro(m.amount)))),
      );
      $('[data-members-rows]', panel!)!.replaceChildren(...listed.map((m) => h('tr', {}, h('td', {}, monthOf(m.month)), h('td', { class: 'num' }, String(m.members)), h('td', { class: 'num quiet' }, String(m.fresh)))));

      $('[data-pays]', panel!)!.replaceChildren(
        ...s.payments.map((p) => {
          const open = p.url ? h('a', { class: 'look', href: p.url, target: '_blank', rel: 'noopener', 'aria-label': `Open the invoice of ${p.email || 'this payment'} at Stripe` }, icon(OUT)) : null;
          return h(
            'tr',
            {},
            h('td', { class: 'quiet' }, dayOf(p.paid_at)),
            h('td', {}, h('span', { class: 'cut', style: 'display:block' }, p.email || 'Unknown'), h('span', { class: 'narrow-only' }, WHAT[p.kind] ?? p.kind)),
            h('td', { class: 'wide-only' }, WHAT[p.kind] ?? p.kind),
            h('td', { class: p.amount < 0 ? 'num minus' : 'num' }, euro(p.amount)),
            h('td', {}, open),
          );
        }),
      );
      $('[data-pays-none]', panel!)!.hidden = s.payments.length > 0;

      $('[data-payouts]', panel!)!.replaceChildren(
        ...s.payouts.map((p) => h('tr', {}, h('td', { class: 'quiet' }, dayOf(p.created)), h('td', { class: 'num' }, euro(p.amount)), h('td', { class: p.status === 'failed' ? 'bad' : undefined }, STANDS[p.status] ?? p.status), h('td', { class: 'wide-only quiet' }, dayOf(p.arrives)))),
      );
      $('[data-payouts-none]', panel!)!.hidden = s.payouts.length > 0;
    }

    async function load(action = 'sales', more: Record<string, unknown> = {}) {
      const answer = await call(action, more);
      if (answer.sales) state = answer.sales;
      paint();
      if (action !== 'sales' || !answer.ok) say(answer.message, !answer.ok);
      return answer;
    }
    // the figures are asked for when the tab is first opened
    const open = () => {
      if (dash.dataset.tab !== 'sales' || asked) return;
      asked = true;
      if (data.demo) paint();
      else load();
    };
    new MutationObserver(open).observe(dash, { attributes: true, attributeFilter: ['data-tab'] });
    open();

    $('[data-sales-sync]', panel)?.addEventListener('click', () => load('sales-sync'));
    $('[data-payout-close]', dialog ?? undefined)?.addEventListener('click', () => dialog?.close());
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const typed = (form.elements.namedItem('amount') as HTMLInputElement).value.trim().replace(/\s|€/g, '').replace(',', '.');
      const cents = Math.round(Number(typed) * 100);
      if (!typed || !Number.isFinite(cents) || cents <= 0) return say('Type an amount in euros, for example 250 or 250.50.', true);
      if (state?.available !== null && state?.available !== undefined && cents > state.available) return say(`Only ${euro(state.available)} is ready for the bank.`, true);
      const button = $<HTMLButtonElement>('button[type=submit]', form);
      if (button) button.disabled = true;
      const answer = await load('payout', { amount: cents, key: crypto.randomUUID() });
      if (button) button.disabled = false;
      if (answer.demo && state && state.available !== null) {
        // the demo: act as if
        state.available -= cents;
        state.payouts.unshift({ id: `demo-${Date.now()}`, amount: cents, status: 'in_transit', created: new Date().toISOString(), arrives: new Date(Date.now() + 2 * 86400_000).toISOString() });
        paint();
      }
      if (answer.ok) dialog?.close();
    });
  }

  /* ── Inbox: the conversations with members ──────────────────────────────────────────────── */
  function inbox() {
    const box = $('[data-inbox]');
    const list = $('[data-convos]');
    const pane = $('[data-convo]');
    if (!box || !list || !pane || !data.inbox) return;
    const none = $('[data-convos-none]', box);
    const empty = $('[data-chat-empty]', box);
    const welcomePane = $('[data-welcome-pane]', box);
    const lines = $('[data-convo-thread]', pane)!;
    const form = $<HTMLFormElement>('[data-convo-form]', pane)!;
    const pick = $<HTMLSelectElement>('[data-convo-new]', box);
    const count = $('[data-inbox-count]');
    const when = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const at = (iso?: string) => (iso ? when.format(new Date(iso)) : 'Just now');
    const who = (c: { name: string; email: string }) => c.name || c.email || 'A member';
    const short = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 120);
    const letters = (text: string) =>
      text
        .split(/[\s@.]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join('');

    let convos = [...data.inbox];
    const threads: Record<string, Msg[]> = { ...(data.threads ?? {}) };
    let open = '';

    function paintList() {
      // the ones that wait for an answer first, then the newest
      convos.sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || ((a.last.created_at ?? '') < (b.last.created_at ?? '') ? 1 : -1));
      list!.replaceChildren(
        ...convos.map((c) => {
          const row = h(
            'button',
            { type: 'button', class: 'convo-row', 'aria-current': c.member_id === open ? 'true' : undefined },
            h('span', { class: 'avatar small' }, letters(who(c))),
            h('span', { class: 'convo-text' }, h('strong', {}, who(c)), h('span', {}, c.last.sender === 'crew' ? `${c.last.author || 'Mode Zero'}: ${short(withName(c.last.body, c.name))}` : short(c.last.body))),
            h('span', { class: 'convo-when' }, at(c.last.created_at), c.unread > 0 && h('span', { class: 'badge' }, String(c.unread))),
          );
          row.addEventListener('click', () => show(c.member_id));
          return row;
        }),
      );
      if (none) none.hidden = convos.length > 0;
      const waiting = convos.reduce((sum, c) => sum + c.unread, 0);
      if (count) {
        count.textContent = String(waiting);
        count.hidden = waiting === 0;
      }
      // someone without a conversation yet can be written to first
      if (pick) {
        const talking = new Set(convos.map((c) => c.member_id));
        const others = (data.people ?? []).filter((p) => !talking.has(p.id));
        pick.replaceChildren(h('option', { value: '' }, 'New conversation'), ...others.map((p) => h('option', { value: p.id }, p.name ? `${p.name} (${p.email})` : p.email)));
        (pick.closest('label') as HTMLElement).hidden = others.length === 0;
      }
    }

    function paintThread(rows: Msg[], person: { name: string; email: string }) {
      lines.replaceChildren(
        ...(rows.length
          ? rows.map((m) =>
              h(
                'article',
                { class: m.sender === 'crew' ? 'msg mine' : 'msg' },
                h('p', { class: 'msg-who' }, h('strong', {}, m.sender === 'crew' ? m.author || 'Mode Zero' : who(person)), h('span', {}, at(m.created_at))),
                h('p', { class: 'msg-body' }, m.sender === 'crew' ? withName(m.body, person.name) : m.body),
              ),
            )
          : [h('p', { class: 'quiet' }, 'No messages yet. Write the first one.')]),
      );
    }

    async function show(id: string) {
      const person = convos.find((c) => c.member_id === id) ?? (data.people ?? []).map((p) => ({ ...p, member_id: p.id })).find((p) => p.member_id === id);
      if (!person) return;
      let rows = threads[id] ?? [];
      if (!data.demo) {
        // the real thing: read it fresh, which also marks what the member wrote as read
        const answer = await call('inbox-thread', { member: id });
        if (!answer.ok) return say(answer.message, true);
        rows = answer.thread ?? [];
      }
      threads[id] = rows;
      open = id;
      const convo = convos.find((c) => c.member_id === id);
      if (convo) convo.unread = 0;
      $('[data-convo-name]', pane!)!.textContent = who(person);
      $('[data-convo-email]', pane!)!.textContent = person.name ? person.email : '';
      const face = $('[data-convo-avatar]', pane!);
      if (face) face.textContent = letters(who(person));
      pane!.hidden = false;
      if (empty) empty.hidden = true;
      if (welcomePane) welcomePane.hidden = true;
      box!.classList.add('reading');
      paintList();
      paintThread(rows, person);
      lines.scrollTop = lines.scrollHeight;
      // the row that was clicked is drawn again: the keyboard stays where it was (on a phone: on the way back)
      const back = $<HTMLButtonElement>('[data-convo-back]', pane!);
      (back && back.offsetParent ? back : $<HTMLButtonElement>('.convo-row[aria-current]', list!))?.focus({ preventScroll: true });
      // on a wide screen the line to write on is right there: start typing
      if (matchMedia('(min-width: 980px)').matches) area.focus({ preventScroll: true });
      settle();
    }

    /** On a phone the menu lies along the bottom: move the page so the whole chat, with the line to write on, sits above it. */
    function settle() {
      if (matchMedia('(min-width: 900px)').matches) return;
      const menu = $('.dash-nav')?.getBoundingClientRect();
      const under = box!.getBoundingClientRect().bottom - ((menu && menu.top > innerHeight / 2 ? menu.top : innerHeight) - 10);
      if (under > 1) scrollBy({ top: under, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const area = form.elements.namedItem('body') as HTMLTextAreaElement;
      const text = area.value.trim();
      if (!text || !open) return;
      const button = $<HTMLButtonElement>('button[type=submit]', form);
      if (button) button.disabled = true;
      const answer = await call('inbox-send', { member: open, body: text });
      if (button) button.disabled = false;
      if (answer.ok) {
        // the demo sends nothing: it only shows the message as if
        const rows = answer.thread ?? [...(threads[open] ?? []), { member_id: open, sender: 'crew' as const, author: data.meName, body: text, created_at: new Date().toISOString(), read_at: null }];
        threads[open] = rows;
        const last = rows[rows.length - 1];
        const before = convos.find((c) => c.member_id === open);
        const person = (data.people ?? []).find((p) => p.id === open);
        if (before) Object.assign(before, { last, count: rows.length });
        else convos.push({ member_id: open, name: person?.name ?? '', email: person?.email ?? '', last, unread: 0, count: rows.length });
        paintList();
        paintThread(rows, before ?? { name: person?.name ?? '', email: person?.email ?? '' });
        area.value = '';
        grow();
        lines.scrollTop = lines.scrollHeight;
      }
      say(answer.demo ? 'This is the demo, so nothing is sent.' : answer.message, !answer.ok);
    });
    pick?.addEventListener('change', () => {
      if (pick.value) show(pick.value);
    });
    // the line to write on grows with the message; Enter sends, Shift and Enter starts a new line
    const area = form.elements.namedItem('body') as HTMLTextAreaElement;
    const grow = () => {
      area.style.height = 'auto';
      area.style.height = `${Math.min(150, area.scrollHeight)}px`;
    };
    area.addEventListener('input', grow);
    area.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      form.requestSubmit();
    });
    // back to the list (on a phone the list and the conversation take turns)
    const toList = () => {
      box.classList.remove('reading');
      pane.hidden = true;
      if (welcomePane) welcomePane.hidden = true;
      if (empty) empty.hidden = false;
      open = '';
      paintList();
    };
    // the welcome message stands on top of the list: a click shows it, with the words to change
    $('[data-welcome-open]', box)?.addEventListener('click', () => {
      if (!welcomePane) return;
      open = '';
      pane.hidden = true;
      if (empty) empty.hidden = true;
      welcomePane.hidden = false;
      box.classList.add('reading');
      paintList();
      settle();
    });
    $('[data-welcome-back]', box)?.addEventListener('click', toList);
    // coming to the tab reads the list again, so what came in since the page loaded is there
    const dash = $('[data-adm]');
    if (dash && !data.demo) {
      new MutationObserver(async () => {
        if (dash.dataset.tab !== 'inbox') return;
        const answer = await call('inbox');
        if (!answer.ok || !answer.inbox) return;
        // the conversation that is open has been read here, whatever the list says
        convos = answer.inbox.map((c) => (c.member_id === open ? { ...c, unread: 0 } : c));
        paintList();
      }).observe(dash, { attributes: true, attributeFilter: ['data-tab'] });
    }
    $('[data-convo-back]', pane)?.addEventListener('click', toList);
    paintList();
  }

  /* ── Tickets: what CM.com has, coming and past, and how its prices are read ─────────────── */
  function tickets() {
    const panel = $('#tickets');
    const dash = $('[data-adm]');
    if (!panel || !dash) return;
    const stateBox = $('[data-cm-state]', panel)!;
    const stateText = $('[data-cm-text]', panel)!;
    const form = $<HTMLFormElement>('[data-cm-unit]', panel)!;
    const types: Record<string, AdminTicket[]> = { ...(data.ticketTypes ?? {}) };
    let now = data.tickets;
    let asked = Boolean(now);

    const dayOf = (e: AdminEvent) => (e.date ? `${longDate(e.date)}${e.time ? `, ${e.time}` : ''}` : 'No date yet');
    const money = (n: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
    const STATE: Record<AdminTicket['state'], string> = TICKET_STATE;

    function typeList(rows: AdminTicket[]) {
      if (!rows.length) return h('p', { class: 'fine' }, 'This event has no ticket types at CM.com.');
      return h(
        'ul',
        { class: 'cm-types' },
        ...rows.map((t) => {
          const sold = typeof t.capacity === 'number' && typeof t.left === 'number' ? Math.max(0, t.capacity - t.left) : undefined;
          const count = t.unlimited ? 'No limit' : sold !== undefined ? `${sold} of ${t.capacity} sold` : typeof t.left === 'number' ? `${t.left} left` : '';
          const price = typeof t.price === 'number' ? money(t.price) : typeof t.raw === 'number' ? `${t.raw} (unit not set)` : '';
          return h('li', {}, h('span', {}, t.name, t.note ? h('span', { class: 'quiet' }, `, ${t.note}`) : null, h('span', { class: 'quiet' }, `. ${STATE[t.state]}`)), h('span', { class: 'n quiet' }, count), h('span', { class: 'n' }, price));
        }),
      );
    }

    function eventRow(e: AdminEvent) {
      const more = h('span', { class: 'cm-more' }, 'Tickets');
      const button = h('button', { type: 'button', 'aria-expanded': 'false' }, h('strong', {}, e.name), h('small', {}, [dayOf(e), e.venue, e.city].filter(Boolean).join(', ')), more);
      const row = h('div', { class: 'cm-event' }, button);
      let shown: HTMLElement | undefined;
      button.addEventListener('click', async () => {
        if (shown) {
          shown.remove();
          shown = undefined;
          button.setAttribute('aria-expanded', 'false');
          return;
        }
        if (!types[e.id]) {
          if (data.demo) types[e.id] = [];
          else {
            more.textContent = 'Asking';
            const answer = await call('tickets-event', { id: e.id });
            more.textContent = 'Tickets';
            if (!answer.ok || !answer.types) return say(answer.message || 'CM.com did not answer.', true);
            types[e.id] = answer.types;
          }
        }
        shown = typeList(types[e.id]);
        row.append(shown);
        button.setAttribute('aria-expanded', 'true');
      });
      return row;
    }

    function paint() {
      if (!now) return;
      stateBox.classList.toggle('good', now.ok);
      stateBox.classList.toggle('bad', !now.ok);
      stateText.textContent = now.ok
        ? `CM.com answers. ${now.coming.length} coming, ${now.past.length} past.`
        : now.problem || 'CM.com did not answer.';
      $('[data-cm-coming]', panel!)!.replaceChildren(...now.coming.map(eventRow));
      $('[data-cm-past]', panel!)!.replaceChildren(...now.past.map(eventRow));
      $('[data-cm-coming-none]', panel!)!.hidden = !now.ok || now.coming.length > 0;
      $('[data-cm-past-none]', panel!)!.hidden = !now.ok || now.past.length > 0;
      // the price setting, with one real price as the example
      const raw = now.sample?.raw;
      $('[data-cm-as-cents]', panel!)!.textContent = raw !== undefined ? `"${now.sample!.name}" (${raw}) shows as ${money(raw / 100)}` : '';
      $('[data-cm-as-euros]', panel!)!.textContent = raw !== undefined ? `"${now.sample!.name}" (${raw}) shows as ${money(raw)}` : '';
      const pickUnit = $<HTMLInputElement>(`input[name="unit"][value="${now.unit}"]`, form);
      if (pickUnit) pickUnit.checked = true;
    }

    async function load(action: 'tickets' | 'tickets-refresh' = 'tickets') {
      const answer = await call(action);
      if (answer.tickets) {
        now = answer.tickets;
        for (const id of Object.keys(types)) delete types[id];
        paint();
      } else if (!answer.demo) {
        stateBox.classList.add('bad');
        stateText.textContent = answer.message || 'That did not work.';
      }
      return answer;
    }

    $('[data-cm-refresh]', panel)?.addEventListener('click', async () => {
      const answer = await load('tickets-refresh');
      say(answer.demo ? 'This is the demo, so nothing is read.' : answer.message, !answer.ok);
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const unit = (new FormData(form).get('unit') as string) ?? '';
      const answer = await call('tickets-unit', { unit });
      if (answer.tickets) {
        now = answer.tickets;
        for (const id of Object.keys(types)) delete types[id];
        paint();
      }
      say(answer.message, !answer.ok);
    });
    // the real facts are asked for when the tab is first opened; the demo carries made-up ones
    const open = () => {
      if (dash.dataset.tab !== 'tickets' || asked) return;
      asked = true;
      load();
    };
    new MutationObserver(open).observe(dash, { attributes: true, attributeFilter: ['data-tab'] });
    paint();
    open();
  }

  /* ── Analytics: what Google Analytics counted ──────────────────────────────────────────── */
  function analytics() {
    const panel = $('#analytics');
    const dash = $('[data-adm]');
    if (!panel || !dash) return;
    const stateBox = $('[data-ga-state]', panel)!;
    const stateText = $('[data-ga-text]', panel)!;
    const setup = $('[data-ga-setup]', panel)!;
    const body = $('[data-ga-body]', panel)!;
    const switcher = $('[data-ga-days]', panel)!;
    // the demo carries made-up numbers for every period; the real ones are asked for per period
    const had: Partial<Record<Period, AnalyticsOverview>> = { ...(data.analytics ?? {}) };
    let days: Period = 28;
    let asked = Boolean(had[days]);

    const count = (n: number) => new Intl.NumberFormat('en-GB').format(Math.round(n));
    const shortDay = (date: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${date}T12:00:00Z`));
    const length = (seconds: number) => (seconds >= 60 ? `${Math.floor(seconds / 60)} min ${String(Math.round(seconds % 60)).padStart(2, '0')} s` : `${Math.round(seconds)} s`);
    /** "12% more than the 28 days before", in words: the comparison is with the same number of days right before. */
    const against = (now: number, before: number, d: number) => {
      if (!before) return now ? `Nothing to compare with in the ${d} days before.` : '';
      const change = Math.round(((now - before) / before) * 100);
      return change === 0 ? `The same as the ${d} days before.` : `${Math.abs(change)}% ${change > 0 ? 'more' : 'fewer'} than the ${d} days before.`;
    };
    const CHANNEL: Record<string, string> = {
      Direct: 'Typed the address, or a saved link',
      'Organic Search': 'Search (Google and others)',
      'Organic Social': 'Social media',
      'Paid Social': 'Social media, paid',
      'Paid Search': 'Search, paid',
      Referral: 'A link on another site',
      Email: 'A link in an email',
      Unassigned: 'Unknown',
    };
    const DEVICE: Record<string, string> = { mobile: 'Phone', desktop: 'Computer', tablet: 'Tablet', 'smart tv': 'Television' };

    /** A short list with a thin bar per line: how each one stands to the biggest. */
    function list(host: HTMLElement, rows: { name: string; n: number; note?: string }[], none: string) {
      const top = Math.max(1, ...rows.map((r) => r.n));
      host.replaceChildren(
        ...(rows.length
          ? rows.map((r) => h('li', {}, h('span', { class: 'ga-name' }, r.name), h('span', { class: 'ga-n' }, count(r.n), r.note ? h('small', {}, ` ${r.note}`) : null), h('span', { class: 'ga-bar-line', style: `--w: ${Math.max(1.5, (r.n / top) * 100)}%`, 'aria-hidden': 'true' })))
          : [h('li', { class: 'none' }, none)]),
      );
    }

    function paint() {
      const a = had[days];
      if (!a) return;
      stateBox.classList.toggle('good', a.ok);
      stateBox.classList.toggle('bad', a.configured && !a.ok);
      const at = a.readAt ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(a.readAt)) : '';
      stateText.textContent = data.demo
        ? 'This is the demo: made-up numbers, to show what stands here.'
        : a.ok
          ? `Google Analytics answers. Read at ${at}.${a.tagged ? '' : ' Mind: the site itself is not counting yet (GA_MEASUREMENT_ID is missing in Cloudflare).'}`
          : a.configured
            ? a.problem || 'Google Analytics did not answer.'
            : 'Not connected yet. Four steps, once:';
      // the steps, with what is done ticked off
      setup.hidden = a.ok;
      const done: Record<string, boolean> = { tag: a.tagged, property: !a.missing.includes('GA_PROPERTY_ID'), key: !a.missing.includes('GA_SERVICE_ACCOUNT'), viewer: a.ok };
      for (const step of $$('[data-ga-step]', setup)) step.classList.toggle('done', done[step.dataset.gaStep!]);
      $('[data-ga-robot]', setup)!.textContent = a.robot ? `: ${a.robot}` : '';
      body.hidden = !a.ok;
      // reading again makes sense once the settings are there, also after something went wrong
      $('[data-ga-actions]', panel!)!.hidden = !a.configured;
      if (!a.ok) return;

      for (const b of $$<HTMLButtonElement>('button', switcher)) b.setAttribute('aria-pressed', String(Number(b.dataset.days) === days));
      const tile = (label: string, value: string, note: string) => h('div', {}, h('small', {}, label), h('strong', {}, value), h('span', {}, note));
      const n: AnalyticsTotals = a.now;
      const b: AnalyticsTotals = a.before;
      $('[data-ga-tiles]', panel!)!.replaceChildren(
        tile('Visitors', count(n.visitors), against(n.visitors, b.visitors, days)),
        tile('Visits', count(n.visits), against(n.visits, b.visits, days)),
        tile('Page views', count(n.views), n.visits ? `${(n.views / n.visits).toFixed(1)} pages a visit.` : ''),
        tile('Stayed to look around', `${Math.round(n.engaged * 100)}%`, n.seconds ? `of visits. A visit lasts ${length(n.seconds)} on average.` : 'of visits.'),
      );

      const every = days === 7 ? 1 : days === 28 ? 7 : 14;
      const first = a.perDay[0]?.date;
      const last = a.perDay.at(-1)?.date;
      $('[data-ga-range]', panel!)!.textContent = first && last ? `${shortDay(first)} to ${shortDay(last)}.` : '';
      line($('[data-ga-plot]', panel!)!, {
        bands: a.perDay.map((d, i) => ({
          // a label every so many days, counted back from today
          tick: (a.perDay.length - 1 - i) % every === 0 ? shortDay(d.date) : '',
          title: longDate(d.date),
          values: { visitors: d.visitors },
          more: [`${count(d.views)} page ${d.views === 1 ? 'view' : 'views'}`],
        })),
        series: { key: 'visitors', label: 'Visitors', color: '#2A6FBF' },
        format: (v) => count(v),
        label: `Visitors per day over the last ${days} days`,
        empty: 'Nobody has been counted in these days yet.',
        whole: true,
      });
      $('[data-ga-rows]', panel!)!.replaceChildren(...[...a.perDay].reverse().map((d) => h('tr', {}, h('td', {}, longDate(d.date)), h('td', { class: 'num' }, count(d.visitors)), h('td', { class: 'num quiet' }, count(d.views)))));

      list(
        $('[data-ga-pages]', panel!)!,
        a.pages.map((p) => ({ name: p.path, n: p.views, note: 'views' })),
        'No page has been counted yet.',
      );
      list(
        $('[data-ga-sources]', panel!)!,
        a.sources.map((s) => ({ name: CHANNEL[s.name] ?? s.name, n: s.visits, note: 'visits' })),
        'No visit has been counted yet.',
      );
      const everyone = a.devices.reduce((sum, d) => sum + d.visitors, 0);
      list(
        $('[data-ga-devices]', panel!)!,
        a.devices.map((d) => ({ name: DEVICE[d.name.toLowerCase()] ?? d.name, n: d.visitors, note: everyone ? `(${Math.round((d.visitors / everyone) * 100)}%)` : '' })),
        'No visitor has been counted yet.',
      );
    }

    async function load(action: 'analytics' | 'analytics-refresh' = 'analytics') {
      stateText.textContent = 'Asking Google Analytics';
      const answer = await call(action, { days });
      if (answer.analytics) {
        if (action === 'analytics-refresh') for (const key of Object.keys(had)) delete had[Number(key) as Period];
        had[answer.analytics.days as Period] = answer.analytics;
        paint();
      } else if (!answer.demo) {
        stateBox.classList.add('bad');
        stateText.textContent = answer.message || 'That did not work.';
      } else paint();
      return answer;
    }

    switcher.addEventListener('click', (e) => {
      const pick = Number((e.target as HTMLElement).closest<HTMLElement>('[data-days]')?.dataset.days) as Period;
      if (!pick || pick === days) return;
      days = pick;
      if (had[days]) paint();
      else load();
    });
    $('[data-ga-refresh]', panel)?.addEventListener('click', async () => {
      const answer = await load('analytics-refresh');
      say(answer.demo ? 'This is the demo, so nothing is read.' : answer.message || (answer.analytics?.problem ?? ''), !answer.ok || answer.analytics?.ok === false);
    });
    // the real numbers are asked for when the tab is first opened; the demo carries made-up ones
    const open = () => {
      if (dash.dataset.tab !== 'analytics' || asked) return;
      asked = true;
      load();
    };
    new MutationObserver(open).observe(dash, { attributes: true, attributeFilter: ['data-tab'] });
    paint();
    open();
  }

  /* ── Settings: the welcome a new member finds in their inbox ────────────────────────────── */
  function settings() {
    const form = $<HTMLFormElement>('[data-welcome]');
    if (!form || !data.welcome) return;
    const on = form.elements.namedItem('on') as HTMLInputElement;
    const from = form.elements.namedItem('from') as HTMLInputElement;
    const body = form.elements.namedItem('body') as HTMLTextAreaElement;
    const lookFrom = $('[data-wl-from]');
    const lookBody = $('[data-wl-body]');
    const look = () => {
      if (lookFrom) lookFrom.textContent = from.value.trim() || 'Mode Zero';
      if (lookBody) lookBody.textContent = withName(body.value.trim(), data.meName === 'Mode Zero' ? '' : data.meName);
    };
    const state = $('[data-welcome-state]');
    const fill = (w: Welcome) => {
      on.checked = w.on;
      from.value = w.from;
      body.value = w.body;
      if (state) state.textContent = w.on ? 'On: every new member finds it' : 'Off: new members get no welcome';
      look();
    };
    form.addEventListener('input', look);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const button = $<HTMLButtonElement>('button[type=submit]', form);
      if (button) button.disabled = true;
      const answer = await call('welcome-save', { welcome: { on: on.checked, from: from.value, body: body.value } });
      if (button) button.disabled = false;
      if (answer.welcome) fill(answer.welcome);
      say(answer.message, !answer.ok);
    });
    fill(data.welcome);
  }

  /* ── Users and roles ────────────────────────────────────────────────────────────────────── */
  function users() {
    const body = $('[data-users]');
    const form = $<HTMLFormElement>('[data-user-add]');
    if (!body || !data.users) return;

    function paint() {
      body!.replaceChildren(
        ...(data.users ?? []).map((user) => {
          const locked = user.fixed || user.email === data.me;
          const role = h('select', { 'aria-label': `Role of ${user.name || user.email}`, disabled: locked });
          for (const [value, { label }] of Object.entries(data.roles)) role.append(h('option', { value, selected: value === user.role }, label));
          role.addEventListener('change', () => save({ email: user.email, name: user.name ?? '', role: role.value }));
          const off = !locked && h('button', { type: 'button', class: 'plain' }, 'Remove');
          if (off) off.addEventListener('click', () => drop(user));
          return h(
            'tr',
            {},
            h('td', {}, h('strong', {}, user.name || 'No name yet'), h('span', { class: 'narrow-only' }, user.email), user.email === data.me && h('span', { class: 'quiet' }, ' (you)')),
            h('td', { class: 'wide-only' }, user.email),
            h('td', {}, role),
            h('td', {}, off || h('span', { class: 'quiet' }, user.fixed ? 'Set in Cloudflare' : '')),
          );
        }),
      );
    }

    async function save(input: { email: string; name: string; role: string }) {
      const answer = await call('user-save', input);
      if (answer.ok) {
        if (answer.users) data.users = answer.users;
        else {
          // the demo: act as if
          const email = input.email.trim().toLowerCase();
          const others = (data.users ?? []).filter((u) => u.email !== email);
          const before = (data.users ?? []).find((u) => u.email === email);
          data.users = before ? (data.users ?? []).map((u) => (u.email === email ? { ...u, ...input, email } : u)) : [...others, { ...input, email }];
        }
      }
      paint();
      say(answer.message, !answer.ok);
      return answer.ok;
    }
    async function drop(user: User) {
      const answer = await call('user-drop', { email: user.email });
      if (answer.ok) data.users = answer.users ?? (data.users ?? []).filter((u) => u.email !== user.email);
      paint();
      say(answer.message, !answer.ok);
    }

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement).value.trim();
      if (await save({ email: value('email'), name: value('name'), role: value('role') })) form.reset();
    });
    paint();
  }
}
