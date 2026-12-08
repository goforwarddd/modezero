// What a member keeps with the lessons: which ones are done, how far each film was watched, and
// their own notes per lesson. One row per member in the table "lesson_state"
// (supabase/migrations/20261208171557_modezero_lesson_state.sql); the lessons themselves are in
// src/data/teaching.ts.
//
// Progress in a lesson is a number from 0 to 100: 100 once it is marked as done, otherwise how much
// of the film was watched (never more than 99, so "done" is always a choice). The films do not play
// yet, so for now a lesson moves when a member marks it.
import { course } from '~/data/teaching';
import { mediaIn } from './media';
import { stored, table } from './store';

export interface LessonState {
  /** lesson id → when it was marked as done */
  done: Record<string, string>;
  /** lesson id → seconds watched */
  at: Record<string, number>;
  /** lesson id → the member's own notes */
  notes: Record<string, string>;
  /** the lesson touched last */
  last?: string;
}
interface Kept extends Record<string, unknown> {
  member_id: string;
  state: Partial<LessonState>;
  updated_at?: string;
}

const rows = (request: Request) => table<Kept>(request, 'lesson_state', 'member_id');

/* ── The course itself: modules, and the lessons in each ─────────────────────────────────────── */
// The crew arrange it in the admin (Lessons): the modules and their order, and per lesson its
// number, name, a few words, its length and its frame. That is kept as one setting,
// "course:lessons". Until someone saves there, the course is the one written in src/data/teaching.ts.
export interface CourseLesson {
  /** the lesson's own key: a member's progress and notes hang on it, so it never changes */
  id: string;
  /** the number Avi gave it ("2.4"), or empty */
  no: string;
  name: string;
  /** a key under media-src/lessons, or empty while there is no frame yet */
  still: string;
  /** of the film, in seconds */
  length: number;
  about: string;
}
export interface CourseModule {
  part: string;
  lessons: CourseLesson[];
}
interface KeptCourse extends Record<string, unknown> {
  key: string;
  value: { modules?: CourseModule[] };
  updated_at?: string;
}
const settings = (request: Request) => table<KeptCourse>(request, 'settings', 'key');
const COURSE = 'course:lessons';
/** The course as it is written in the site's own files: what shows until the crew save their own. */
export const written = (): CourseModule[] => course.inside.map((part) => ({ part: part.part, lessons: part.lessons.map((l) => ({ ...l })) }));

/** The frames a lesson can show: the pictures under media-src/lessons. */
export const stills = () => mediaIn('lessons');

// the dashboard asks on every visit; one answer serves half a minute of visits
let kept: { at: number; modules: CourseModule[] } | undefined;

export async function courseModules(request: Request, fresh = false): Promise<CourseModule[]> {
  if (!stored(request)) return written();
  if (!fresh && kept && Date.now() - kept.at < 30_000) return kept.modules;
  let modules = written();
  try {
    const row = await settings(request).one(COURSE);
    if (Array.isArray(row?.value?.modules) && row.value.modules.length) modules = row.value.modules;
  } catch (err) {
    console.error('course', err);
  }
  kept = { at: Date.now(), modules };
  return modules;
}

const one = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'lesson';

/**
 * Saves the course as the crew arranged it. Everything is checked again here: names and words are
 * cut to size, a frame must be one that exists, and every lesson keeps its key (a new lesson gets
 * one made from its name). Returns what was saved, or a line about what is wrong.
 */
export async function saveModules(request: Request, input: unknown): Promise<{ ok: true; modules: CourseModule[] } | { ok: false; message: string }> {
  if (!Array.isArray(input)) return { ok: false, message: 'That did not come through. Please try again.' };
  const frames = new Set(stills());
  const used = new Set<string>();
  const modules: CourseModule[] = [];
  for (const m of input.slice(0, 30) as Record<string, unknown>[]) {
    const part = one(m?.part, 60);
    if (!part) return { ok: false, message: 'Every module needs a name.' };
    const lessons: CourseLesson[] = [];
    for (const l of (Array.isArray(m?.lessons) ? m.lessons : []).slice(0, 80) as Record<string, unknown>[]) {
      const name = one(l?.name, 100);
      if (!name) return { ok: false, message: `Every lesson needs a name (in ${part}).` };
      let id = typeof l?.id === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(l.id) ? l.id : slug(name);
      for (let n = 2; used.has(id); n++) id = `${slug(name)}-${n}`;
      used.add(id);
      const length = Math.max(0, Math.min(6 * 3600, Math.round(Number(l?.length) || 0)));
      const about = String(l?.about ?? '')
        .replace(/[\u0000-\u001f]+/g, ' ')
        .trim()
        .slice(0, 400);
      lessons.push({ id, no: one(l?.no, 8), name, still: typeof l?.still === 'string' && frames.has(l.still) ? l.still : '', length, about });
    }
    modules.push({ part, lessons });
  }
  if (!modules.some((m) => m.lessons.length)) return { ok: false, message: 'The course needs at least one lesson.' };
  await settings(request).put({ key: COURSE, value: { modules }, updated_at: new Date().toISOString() });
  kept = { at: Date.now(), modules };
  return { ok: true, modules };
}

/** What the "Paid member" view of the demo shows: one lesson done, one under way, one note. Nothing is kept. */
export const SAMPLE_STATE: LessonState = {
  done: { 'breathing-together': '2026-12-06T19:12:00Z' },
  at: { 'module-2-recap': 26 },
  notes: { 'breathing-together': 'Shoulders down. Breathe out before the first step.' },
  last: 'module-2-recap',
};

export async function lessonState(request: Request, memberId: string): Promise<LessonState> {
  const row = await rows(request).one(memberId);
  const kept = row?.state ?? {};
  return { done: { ...kept.done }, at: { ...kept.at }, notes: { ...kept.notes }, last: kept.last };
}

/** One change to one lesson: done or not, seconds watched, or the notes. Returns the new state, or undefined for a lesson that does not exist. */
export async function saveLesson(request: Request, memberId: string, change: { lesson: unknown; done?: boolean; at?: number; note?: string }) {
  const lesson = typeof change.lesson === 'string' ? (await courseModules(request)).flatMap((m) => m.lessons).find((l) => l.id === change.lesson) : undefined;
  if (!lesson) return undefined;
  const state = await lessonState(request, memberId);
  if (change.done === true) state.done[lesson.id] = new Date().toISOString();
  if (change.done === false) delete state.done[lesson.id];
  if (typeof change.at === 'number' && Number.isFinite(change.at)) state.at[lesson.id] = Math.max(0, Math.min(lesson.length, Math.round(change.at)));
  if (typeof change.note === 'string') {
    const note = change.note
      .replace(/[\u0000-\u0009\u000b-\u001f]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 2000);
    if (note) state.notes[lesson.id] = note;
    else delete state.notes[lesson.id];
  }
  state.last = lesson.id;
  await rows(request).put({ member_id: memberId, state, updated_at: new Date().toISOString() });
  return state;
}

/** How far a member is in one lesson, 0 to 100. */
export const progressIn = (state: LessonState, lesson: { id: string; length: number }) =>
  state.done[lesson.id] ? 100 : lesson.length ? Math.min(99, Math.round(((state.at[lesson.id] ?? 0) / lesson.length) * 100)) : 0;
