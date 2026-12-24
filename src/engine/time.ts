import type { Round } from './types.ts';

export const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

// Half the source gives only a month. The window is every day the round could
// have been announced; a dated round has a window of one day.
export function roundWindow(date: string): [number, number] {
  if (date.length === 10) return [utc(date), utc(date)];
  const [year, month] = date.split('-').map(Number);
  return [Date.UTC(year, month - 1, 1), Date.UTC(year, month, 0)];
}

// Days from the round to a day, using the middle of the month when that is all
// the source gives.
export function ageInDays(round: Pick<Round, 'date'>, on: string): number {
  const [from, to] = roundWindow(round.date);
  return Math.round((utc(on) - (from + to) / 2) / DAY);
}

export function formatDate(date: string): string {
  const exact = date.length === 10;
  return new Date(roundWindow(date)[0]).toLocaleDateString('en-GB', {
    ...(exact && { day: 'numeric' }),
    month: exact ? 'short' : 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatUsd(usd: number | null): string {
  if (usd === null) return 'Undisclosed';
  if (usd >= 1e9) return `$${+(usd / 1e9).toFixed(1)}B`;
  if (usd >= 1e6) return `$${+(usd / 1e6).toFixed(1)}M`;
  return `$${Math.round(usd / 1e3)}K`;
}
