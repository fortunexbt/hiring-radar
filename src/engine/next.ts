import { FAMILIES, type Family } from './functions.ts';
import { chooseLambda } from './validate.ts';
import { fitLogistic, predict, type LogisticFit } from './logistic.ts';
import { seeded } from './random.ts';
import type { Posting } from './types.ts';

// "Will this company publish a new opening in the next 30 days, and in which
// kind of work?" Read only from the dates on the postings it already has up.
export const WINDOW = 30;
const DAY = 86_400_000;
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

export type BoardMap = Record<string, { board: string; postings: Posting[] }>;

export interface Question {
  key: string;
  family: Family | null; // null asks about any opening at all
  x: number[];
}

const within = (p: Posting, after: string, upTo: string) => p.posted !== null && p.posted > after && p.posted <= upTo;
const log1p = (n: number) => Math.log(1 + n);

// Inputs as they stood on `day`. Anything published later is invisible here.
export function questionsOn(boards: BoardMap, day: string): { any: Question[]; family: Question[] } {
  const any: Question[] = [];
  const family: Question[] = [];
  const recentFrom = addDays(day, -WINDOW);
  // How common each kind of opening has been across every board lately.
  const lists = Object.values(boards).map((b) => b.postings);
  const common = Object.fromEntries(
    FAMILIES.map((f) => {
      const share = (lists.filter((l) => l.some((p) => p.family === f && within(p, recentFrom, day))).length + 0.5) / (lists.length + 1);
      return [f, Math.log(share / (1 - share))];
    }),
  );
  for (const [key, { postings }] of Object.entries(boards)) {
    const open = postings.filter((p) => p.posted !== null && p.posted <= day);
    const recent = open.filter((p) => within(p, recentFrom, day));
    any.push({ key, family: null, x: [log1p(recent.length), log1p(open.length)] });
    for (const f of FAMILIES) {
      const of = (list: Posting[]) => list.filter((p) => p.family === f).length;
      family.push({ key, family: f, x: [log1p(of(recent)), log1p(of(open)), log1p(recent.length), common[f]] });
    }
  }
  return { any, family };
}

// Did an opening of that kind first appear in the 30 days after `day`?
export const cameTrue = (boards: BoardMap, q: Pick<Question, 'key' | 'family'>, after: string, upTo: string) =>
  Number(boards[q.key].postings.some((p) => (q.family === null || p.family === q.family) && within(p, after, upTo)));

export function train(questions: Question[], y: number[], seed = 23): { fit: LogisticFit; lambda: number } {
  const x = questions.map((q) => q.x);
  const lambda = chooseLambda(x, y, seeded(seed));
  return { fit: fitLogistic(x, y, lambda), lambda };
}

export const forecast = (fit: LogisticFit, questions: Question[]) => questions.map((q) => predict(fit, q.x));
