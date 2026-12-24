import modelJson from '../data/model.json' with { type: 'json' };
import siteJson from '../data/site.json' with { type: 'json' };
import { FAMILIES, type Family } from '../engine/functions.ts';
import { hitKey, type CheckLog, type Forecast, type Ledger } from '../engine/ledger.ts';
import type { Bearing } from '../engine/plot.ts';
import type { Job, Pay } from '../engine/types.ts';

export type Spot = [r: number, a: number];
export interface Money { usd: number | null; stage: string | null; date: string; investors: string[]; more: number; url: string }
type Packed = [title: string, family: number, place: string, posted: string | null, seen: string | null, url: string, remote: 0 | 1, pay: [number, number, string, Pay['per']] | null];
interface Site {
  at: string;
  slices: Bearing[];
  spots: { wide: Record<string, Spot>; narrow: Record<string, Spot> };
  companies: Record<string, { name: string; site: string | null; sector: string; what: string | null; board: string; why: string | null; round: Money | null; read: string | null; jobs: Packed[] }>;
  batch: { id: string; sealed: string; opens: string; closes: string; rule: string; sha256: string; base: Record<string, number>; p: Record<string, number[]>; boards: Record<string, string>; names: Record<string, string> };
  checks: CheckLog;
}
const site = siteJson as unknown as Site;
export const model = modelJson;
/** When the boards were last read. */
export const readAt = site.at;
export const { slices, spots, batch, checks } = site;

export interface Company extends Omit<Site['companies'][string], 'jobs'> { key: string; jobs: Opening[] }
export interface Opening extends Job {
  company: Company;
  /** When it went up: to the hour if this site saw it appear, else the day the board gives. */
  since: string;
  exact: boolean;
}

export const companies: Company[] = Object.entries(site.companies).map(([key, { jobs, ...about }]) => {
  const company: Company = { ...about, key, jobs: [] };
  company.jobs = jobs.map(([title, f, place, posted, seen, url, remote, pay]) => {
    // A board can date an opening earlier than the hour it appeared. The later of the two is when a reader could first apply.
    const exact = seen !== null && (posted === null || seen.slice(0, 10) <= posted || Date.parse(seen) - Date.parse(posted) < 2 * 86_400_000);
    return { title, family: FAMILIES[f], place, posted, url, remote: !!remote, pay: pay && { low: pay[0], high: pay[1], currency: pay[2], per: pay[3] }, company, since: exact ? seen! : (posted ?? ''), exact };
  });
  return company;
});
export const byKey = new Map(companies.map((c) => [c.key, c]));
export const hiring = companies.filter((c) => c.jobs.length);
export const openings: Opening[] = hiring.flatMap((c) => c.jobs).sort((a, b) => b.since.localeCompare(a.since) || a.title.localeCompare(b.title));
export const sectors = slices.map((s) => s.sector);
export const nameOf = (key: string) => batch.names[key] ?? byKey.get(key)?.name ?? key;

const kinds: Array<Family | null> = [null, ...FAMILIES];
export const boardKeys = Object.keys(batch.p);
// The sealed file, rebuilt from the compact form the page ships. A test holds the two equal.
export const ledger: Ledger = {
  id: batch.id, sealed: batch.sealed, opens: batch.opens, closes: batch.closes, rule: batch.rule, model: null, sorter_sha256: '', boards_sha256: '',
  forecasts: kinds.flatMap((family, i) => boardKeys.map((key): Forecast => ({ key, board: batch.boards[key], family, p: batch.p[key][i], base: batch.base[family ?? 'any'] }))),
};
export const chance = (key: string, family: Family | null): number | null => batch.p[key]?.[kinds.indexOf(family)] ?? null;
export { hitKey };

const backers = new Map<string, Company[]>();
for (const c of companies) for (const v of c.round?.investors ?? []) backers.set(v.toLowerCase(), [...(backers.get(v.toLowerCase()) ?? []), c]);
export interface Link { name: string; others: Company[] }
export const sharedBackers = (c: Company): Link[] =>
  (c.round?.investors ?? [])
    .map((name) => ({ name, others: (backers.get(name.toLowerCase()) ?? []).filter((o) => o !== c) }))
    .filter((l) => l.others.length)
    .sort((a, b) => a.others.length - b.others.length);
