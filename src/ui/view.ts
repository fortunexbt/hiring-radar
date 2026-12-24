import { FAMILIES, type Family } from '../engine/functions.ts';
import { BASE } from './base.ts';
import { byKey, companies, openings, sectors, type Company, type Opening } from './data.ts';

export const SORTS = { newest: 'Newest first', pay: 'Highest pay' } as const;
export type Sort = keyof typeof SORTS;
export type List = 'jobs' | 'companies';

export interface Filters {
  q: string;
  work: Family | '';
  sector: string;
  remote: boolean;
  sort: Sort;
}
export const NONE: Filters = { q: '', work: '', sector: '', remote: false, sort: 'newest' };
export type Page = 'radar' | 'record' | 'data';
export interface Place { page: Page; list: List; selected: string | null; filters: Filters }

export const slug = (f: string) => f.toLowerCase().replace(/[^a-z0-9]+/g, '-');
// Addresses from before the radar moved ended in the round: /c/exa-series-b-2026-05.
const companyIn = (id: string | undefined) => {
  if (!id) return null;
  if (byKey.has(id)) return id;
  const cut = id.split('-');
  while (cut.pop()) if (byKey.has(cut.join('-'))) return cut.join('-');
  return null;
};

export function readPlace(path: string, search: string): Place {
  const q = new URLSearchParams(search);
  const [kind, id] = path.replace(BASE, '').split('/').filter(Boolean);
  const pick = <T extends string>(value: string | null | undefined, of: readonly T[]) => of.find((v) => slug(v) === value);
  return {
    page: kind === 'record' || kind === 'data' ? kind : 'radar',
    list: kind === 'companies' ? 'companies' : 'jobs',
    selected: kind === 'c' ? companyIn(id) : null,
    filters: {
      q: q.get('q') ?? '',
      work: pick(kind === 'work' ? id : q.get('work'), FAMILIES) ?? '',
      sector: pick(q.get('sector'), sectors) ?? '',
      remote: kind === 'remote' || q.get('remote') === '1',
      sort: pick(q.get('sort'), Object.keys(SORTS) as Sort[]) ?? 'newest',
    },
  };
}

export function writePlace({ page, list, selected, filters: f }: Place): string {
  if (page !== 'radar') return `${BASE}/${page}/`;
  const q = new URLSearchParams();
  let path = selected ? `/c/${selected}/` : list === 'companies' ? '/companies/' : '/';
  // One kind of work, or remote alone, has a page of its own that search engines can find.
  if (f.work && path === '/') path = `/work/${slug(f.work)}/`;
  else if (f.work) q.set('work', slug(f.work));
  if (f.remote && path === '/') path = '/remote/';
  else if (f.remote) q.set('remote', '1');
  if (f.q) q.set('q', f.q);
  if (f.sector) q.set('sector', slug(f.sector));
  if (f.sort !== 'newest') q.set('sort', f.sort);
  const s = q.toString();
  return `${BASE}${path}${s ? `?${s}` : ''}`;
}

/** The feed that follows these filters as closely as a feed can. */
export const feedFor = (f: Pick<Filters, 'work' | 'remote'>) => `${BASE}/feeds/${[f.remote && 'remote', f.work && slug(f.work)].filter(Boolean).join('-') || 'all'}.xml`;

const YEAR = { year: 1, month: 12, hour: 2080 } as const;
// Rough rates, only for sorting pay in different currencies against each other.
const USD: Record<string, number> = { USD: 1, EUR: 1.1, GBP: 1.28, CHF: 1.15, CAD: 0.72, AUD: 0.66, SGD: 0.76, HKD: 0.13, AED: 0.27, INR: 0.012, JPY: 0.0067, BRL: 0.18, PLN: 0.26 };
export const yearly = (o: Pick<Opening, 'pay'>) => (o.pay ? o.pay.high * YEAR[o.pay.per] * (USD[o.pay.currency] ?? 0) : -1);

const words = (q: string) => q.toLowerCase().split(/[\s,]+/).filter(Boolean);
export function jobsFor(f: Filters): Opening[] {
  const ask = words(f.q);
  const list = openings.filter((o) => {
    if (f.work && o.family !== f.work) return false;
    if (f.remote && !o.remote) return false;
    if (f.sector && o.company.sector !== f.sector) return false;
    if (!ask.length) return true;
    const text = `${o.title} ${o.place} ${o.company.name} ${o.family} ${o.company.what ?? ''} ${o.company.round?.investors.join(' ') ?? ''}`.toLowerCase();
    return ask.every((w) => text.includes(w));
  });
  return f.sort === 'pay' ? list.sort((a, b) => yearly(b) - yearly(a)) : list;
}

export interface Row { c: Company; jobs: Opening[] }
/** The same openings by company, most recent poster first. */
export function rowsFor(jobs: Opening[]): Row[] {
  const by = new Map<Company, Opening[]>();
  for (const o of jobs) by.set(o.company, [...(by.get(o.company) ?? []), o]);
  return [...by].map(([c, list]) => ({ c, jobs: list }));
}
export const everyone = () => companies.length;
