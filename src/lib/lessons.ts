// What a member keeps with the lessons: which ones are done, how far each film was watched, and
// their own notes per lesson. One row per member in the table "lesson_state"
// (supabase/migrations/20261208171557_modezero_lesson_state.sql); the lessons themselves are in
// src/data/teaching.ts.
//
// Progress in a lesson is a number from 0 to 100: 100 once it is marked as done, otherwise how much
// of the film was watched (never more than 99, so "done" is always a choice). The films do not play
// yet, so for now a lesson moves when a member marks it.
import { course } from '~/data/teaching';
import { table } from './store';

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

/** Every lesson in the order of the course, each with the module it belongs to. */
export const LESSONS = course.inside.flatMap((part) => part.lessons.map((lesson) => ({ ...lesson, part: part.part })));
export type Lesson = (typeof LESSONS)[number];
const lessonOf = (id: unknown) => (typeof id === 'string' ? LESSONS.find((l) => l.id === id) : undefined);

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
  const lesson = lessonOf(change.lesson);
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
