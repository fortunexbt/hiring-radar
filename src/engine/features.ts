import { ageInDays } from './time.ts';
import type { Round } from './types.ts';

// What the model may look at: only what the funding source said about the
// round. Nothing from a job board or a company site goes in, because those are
// what it has to predict.
export const FEATURES = [
  { id: 'size', label: 'Bigger round', unit: 'log10 dollars' },
  { id: 'undisclosed', label: 'Amount not disclosed' },
  { id: 'early', label: 'Pre-seed or seed' },
  { id: 'series_a', label: 'Series A' },
  { id: 'later', label: 'Series B or later' },
  { id: 'age', label: 'Older round', unit: 'months' },
  { id: 'token', label: 'Live token in the name' },
] as const;

const LATER = /series [b-e]/i;

// Where no amount is given the typical size for the whole file stands in, and
// the "undisclosed" flag carries the difference.
export function featureRow(round: Round, medianLog: number, on: string): number[] {
  return [
    round.amount_usd ? Math.log10(round.amount_usd) : medianLog,
    round.amount_usd ? 0 : 1,
    round.stage === 'pre_seed' || round.stage === 'seed' ? 1 : 0,
    round.stage === 'series_a' ? 1 : 0,
    LATER.test(round.stage_text) ? 1 : 0,
    ageInDays(round, on) / 30.4,
    round.ticker ? 1 : 0,
  ];
}

export function medianLogAmount(rounds: Round[]): number {
  const logs = rounds.flatMap((r) => (r.amount_usd ? [Math.log10(r.amount_usd)] : [])).sort((a, b) => a - b);
  const mid = logs.length >> 1;
  return logs.length % 2 ? logs[mid] : (logs[mid - 1] + logs[mid]) / 2;
}
