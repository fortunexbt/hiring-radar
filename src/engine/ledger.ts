import type { Family } from './functions.ts';
import type { Posting } from './types.ts';

// A sealed set of forecasts. The file is written once, hashed, timestamped and
// never edited; a better model gets a new file beside it.
export interface Forecast {
  key: string;
  board: string;
  family: Family | null;
  p: number;
  base: number; // what the plain rate says, the figure to beat
}
export interface Ledger {
  id: string;
  sealed: string; // ISO time the file was written
  opens: string; // first publication day that counts
  closes: string; // last one
  rule: string;
  model: unknown;
  sorter_sha256: string;
  boards_sha256: string;
  forecasts: Forecast[];
}

export type Outcome = 'yes' | 'open' | 'no';

// What the board shows today against one forecast. "Yes" is final the moment a
// matching opening appears; "no" only exists once the window has closed.
export function resolve(f: Pick<Forecast, 'family'>, ledger: Pick<Ledger, 'opens' | 'closes'>, postings: Posting[], today: string): Outcome {
  const hit = postings.some((p) => p.posted !== null && p.posted >= ledger.opens && p.posted <= ledger.closes && (f.family === null || p.family === f.family));
  return hit ? 'yes' : today > ledger.closes ? 'no' : 'open';
}

// The forecast is for the whole window. Partway through, fewer should have come
// true: with openings arriving at a steady rate, the chance by day t of T is
// 1 - (1 - p)^(t / T). This is what "on track" is measured against.
export function dueBy(p: number, ledger: Pick<Ledger, 'opens' | 'closes'>, now: string): number {
  const start = Date.parse(ledger.opens);
  const end = Date.parse(ledger.closes) + 86_400_000;
  const share = Math.min(1, Math.max(0, (Date.parse(now) - start) / (end - start)));
  return 1 - (1 - p) ** share;
}

export interface Running {
  n: number;
  yes: number;
  expected: number;
  low: number;
  high: number;
  brier: number | null; // only once the window has closed
  brier_base: number | null;
}

// Exact distribution of the number of hits if every forecast were right and
// independent (Poisson-binomial). Openings at one company are not independent,
// so the true spread is wider than this range.
export function hitRange(ps: number[]): { low: number; high: number } {
  let dist = [1];
  for (const p of ps) {
    const next = new Array<number>(dist.length + 1).fill(0);
    dist.forEach((v, k) => {
      next[k] += v * (1 - p);
      next[k + 1] += v * p;
    });
    dist = next;
  }
  let sum = 0;
  let low = -1;
  let high = dist.length - 1;
  for (let k = 0; k < dist.length; k++) {
    sum += dist[k];
    if (low < 0 && sum >= 0.025) low = k;
    if (sum >= 0.975) {
      high = k;
      break;
    }
  }
  return { low, high };
}

export function running(ledger: Ledger, outcomes: Outcome[], now: string): Running {
  const due = ledger.forecasts.map((f) => dueBy(f.p, ledger, now));
  const closed = outcomes.every((o) => o !== 'open') || now.slice(0, 10) > ledger.closes;
  const squared = (pick: (f: Forecast) => number) => (closed ? ledger.forecasts.reduce((s, f, i) => s + (pick(f) - Number(outcomes[i] === 'yes')) ** 2, 0) / ledger.forecasts.length : null);
  return {
    n: outcomes.length,
    yes: outcomes.filter((o) => o === 'yes').length,
    expected: due.reduce((s, v) => s + v, 0),
    ...hitRange(due),
    brier: squared((f) => f.p),
    brier_base: squared((f) => f.base),
  };
}

export interface Hit {
  title: string;
  url: string;
  posted: string;
  seen: string; // when a check first saw it
}
export interface CheckLog {
  checks: Array<{ at: string; read: number; failed: string[] }>;
  hits: Record<string, Hit>;
}
export const hitKey = (f: Pick<Forecast, 'key' | 'family'>) => `${f.key}/${f.family ?? 'any'}`;

// Forecasts these boards newly prove, each with the opening that proves it.
export function newHits(ledger: Ledger, read: Record<string, Posting[]>, known: Record<string, Hit>, seen: string): Record<string, Hit> {
  const found: Record<string, Hit> = {};
  for (const f of ledger.forecasts) {
    const id = hitKey(f);
    if (known[id] || !read[f.key]) continue;
    const proof = read[f.key].find((p) => resolve(f, ledger, [p], seen.slice(0, 10)) === 'yes');
    if (proof) found[id] = { title: proof.title, url: proof.url, posted: proof.posted!, seen };
  }
  return found;
}
