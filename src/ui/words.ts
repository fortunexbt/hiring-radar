import { formatUsd } from '../engine/time.ts';
import type { Pay } from '../engine/types.ts';
import type { Money } from './data.ts';

const inUTC = (options: Intl.DateTimeFormatOptions) => (iso: string) => new Date(iso).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });

export const day = inUTC({ day: 'numeric', month: 'long' });
export const shortDay = inUTC({ day: 'numeric', month: 'short' });
export const month = (date: string) => inUTC({ month: 'short', year: 'numeric' })(`${date.slice(0, 7)}-01`);
export const pct = (p: number) => (p >= 0.995 ? 'over 99%' : p < 0.01 ? 'under 1%' : `${Math.round(p * 100)}%`);
export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;

const DAY = 86_400_000;
/** How long an opening has been up, in as few words as a list has room for. */
export function ago(since: string, exact: boolean, now: number): string {
  if (!since) return 'no date';
  if (exact) {
    const hours = (now - Date.parse(since)) / 3_600_000;
    if (hours < 1.5) return 'just in';
    if (hours < 24) return `${Math.round(hours)} h ago`;
  }
  const days = Math.floor(now / DAY) - Math.floor(Date.parse(since.slice(0, 10)) / DAY);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 14 ? `${days} days` : days < 60 ? `${Math.round(days / 7)} weeks` : days < 700 ? `${Math.round(days / 30.4)} months` : 'over 2 years';
}

const SIGN: Record<string, string> = { USD: '$', EUR: '€', GBP: '£' };
const short = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${+(n / 1000).toFixed(1)}K` : String(Math.round(n)));
export function payText({ low, high, currency, per }: Pay): string {
  const sign = SIGN[currency] ?? `${currency} `;
  return `${sign}${short(low)}${high > low ? ` to ${sign}${short(high)}` : ''}${per === 'year' ? '' : ` ${per === 'month' ? 'a month' : 'an hour'}`}`;
}
export const raised = (m: Money) => `${m.usd ? formatUsd(m.usd) : 'Undisclosed'}${m.stage ? ` ${m.stage}` : ''}, ${month(m.date)}`;
