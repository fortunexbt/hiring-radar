import { seeded } from './random.ts';

export interface Interval {
  value: number;
  low: number;
  high: number;
}

// Wilson score interval for a proportion. Holds up at the small counts here,
// where the textbook p +/- 1.96 se does not.
export function wilson(hits: number, n: number, z = 1.96): Interval {
  if (n === 0) return { value: 0, low: 0, high: 1 };
  const p = hits / n;
  const d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { value: p, low: Math.max(0, mid - half), high: Math.min(1, mid + half) };
}

// Chance that a random hiring company is ranked above a random other one.
// Ties count half. 0.5 is a coin flip.
export function auc(y: number[], score: number[]): number {
  const order = y.map((_, i) => i).sort((a, b) => score[a] - score[b]);
  let rankSum = 0;
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j < order.length && score[order[j]] === score[order[i]]) j++;
    const rank = (i + 1 + j) / 2;
    for (let k = i; k < j; k++) if (y[order[k]]) rankSum += rank;
    i = j;
  }
  const pos = y.reduce((s, v) => s + v, 0);
  const neg = y.length - pos;
  return pos && neg ? (rankSum - (pos * (pos + 1)) / 2) / (pos * neg) : 0.5;
}

export const brier = (y: number[], p: number[]) => y.reduce((s, v, i) => s + (p[i] - v) ** 2, 0) / y.length;

export const logLoss = (y: number[], p: number[]) =>
  -y.reduce((s, v, i) => {
    const q = Math.min(1 - 1e-12, Math.max(1e-12, p[i]));
    return s + (v ? Math.log(q) : Math.log(1 - q));
  }, 0) / y.length;

// Share of Brier error removed against the baseline's own forecasts. Zero means
// no better, negative means worse.
export const brierSkill = (y: number[], p: number[], base: number[]) => 1 - brier(y, p) / brier(y, base);

export function precisionAt(y: number[], score: number[], k: number): number {
  const order = y.map((_, i) => i).sort((a, b) => score[b] - score[a] || a - b);
  return order.slice(0, k).reduce((s, i) => s + y[i], 0) / k;
}

// Percentile bootstrap over companies.
export function bootstrap(n: number, stat: (index: number[]) => number, draws = 2000, seed = 20261223): Interval {
  const random = seeded(seed);
  const all = Array.from({ length: n }, (_, i) => i);
  const values = Array.from({ length: draws }, () => stat(all.map(() => Math.floor(random() * n)))).filter(Number.isFinite).sort((a, b) => a - b);
  const at = (q: number) => values[Math.min(values.length - 1, Math.floor(q * values.length))];
  return { value: stat(all), low: at(0.025), high: at(0.975) };
}

export interface Bin {
  from: number;
  to: number;
  n: number;
  hits: number;
  predicted: number;
  observed: Interval;
}

// Equal-count bins of the forecast, each with how often it came true.
export function reliability(y: number[], p: number[], bins: number): Bin[] {
  const order = y.map((_, i) => i).sort((a, b) => p[a] - p[b] || a - b);
  return Array.from({ length: bins }, (_, b) => {
    const part = order.slice(Math.round((b * order.length) / bins), Math.round(((b + 1) * order.length) / bins));
    const hits = part.reduce((s, i) => s + y[i], 0);
    return {
      from: p[part[0]],
      to: p[part[part.length - 1]],
      n: part.length,
      hits,
      predicted: part.reduce((s, i) => s + p[i], 0) / part.length,
      observed: wilson(hits, part.length),
    };
  });
}
