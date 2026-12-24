// The scope's rings: how long ago a company last posted an opening. The nearest ring is today.
const DAY = 86_400_000;
export const RINGS = [
  { name: 'Today', short: 'Today', days: 1.5, wide: 0.17 },
  { name: 'This week', short: 'Week', days: 7.5, wide: 0.27 },
  { name: 'This month', short: 'Month', days: 31, wide: 0.26 },
  { name: 'Three months', short: '3 mo', days: 92, wide: 0.16 },
  { name: 'Longer ago', short: 'Older', days: Infinity, wide: 0.14 },
] as const;
const upTo = (n: number) => RINGS.slice(0, n).reduce((sum, r) => sum + r.wide, 0);
export const ringEdges = RINGS.map((r, i) => ({ ...r, from: upTo(i), to: upTo(i + 1) }));

export const daysAgo = (day: string, today: string) => Math.max(0, Math.round((Date.parse(today) - Date.parse(day)) / DAY));

/** The band of the scope a mark may sit in, from the day of its newest opening. No day at all sits at the rim. */
export function freshness(day: string, today: string): { rMin: number; rMax: number } {
  const age = day ? daysAgo(day, today) : Infinity;
  const { from, to, wide } = ringEdges.find((r) => age <= r.days)!;
  // A little room inside the ring's own edges, so no mark sits on a line.
  return { rMin: from + 0.08 * wide, rMax: to - 0.08 * wide };
}
