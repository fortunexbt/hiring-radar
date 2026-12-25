import { familyOf, isOpenCall } from './functions.ts';
import type { Job, Pay } from './types.ts';

// Every kind of public job board the hourly run reads. Each gives organisation-level facts only:
// title, place, day published, pay if the company prints it, and the link. Descriptions and names of
// people are dropped here and never stored.
// biome-ignore lint/suspicious/noExplicitAny: every provider answers in its own shape, and parseJobs checks each field it keeps
type Raw = any;
interface Provider {
  name: string;
  api: (slug: string) => string;
  page: (slug: string) => string;
  /** The postings in what the address returned, or null when it is not a list of postings. */
  jobs: (body: Raw, slug: string) => Raw[] | null;
  one: (j: Raw, slug: string) => { title: unknown; place: unknown; posted?: unknown; url: unknown; remote?: unknown; pay?: Pay | null };
  xml?: boolean;
}

const list = (v: unknown): Raw[] | null => (Array.isArray(v) ? v : null);
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim() : '');
const join = (...parts: unknown[]) => [...new Set(parts.map(text).filter(Boolean))].join(', ');
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? '';
const items = (xml: string, name: string) => (/<\?xml|<rss|<workzag/.test(xml.slice(0, 400)) ? [...xml.matchAll(new RegExp(`<${name}[ >][\\s\\S]*?</${name}>`, 'g'))].map(([x]) => x) : null);

const EVERY: Record<string, Pay['per']> = { '1 YEAR': 'year', '1 MONTH': 'month', '1 HOUR': 'hour', 'per-year-salary': 'year', 'per-month-salary': 'month', 'per-hour-wage': 'hour' };
function pay(low: unknown, high: unknown, currency: unknown, per: Pay['per'] | undefined): Pay | null {
  const [a, b] = [Number(low), Number(high || low)];
  if (!per || !(a > 0) || !(b >= a) || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return null;
  // A "salary" of 100 a year is somebody's typing mistake.
  if (per === 'year' && a < 5000) return null;
  return { low: a, high: b, currency, per };
}

export const PROVIDERS: Record<string, Provider> = {
  ashby: {
    name: 'Ashby',
    api: (s) => `https://api.ashbyhq.com/posting-api/job-board/${s}?includeCompensation=true`,
    page: (s) => `https://jobs.ashbyhq.com/${s}`,
    jobs: (b) => list(b?.jobs)?.filter((j) => j.isListed !== false) ?? null,
    one: (j) => {
      const c = j.shouldDisplayCompensationOnJobPostings === false ? null : j.compensation?.summaryComponents?.find((x: Raw) => x.compensationType === 'Salary');
      return { title: j.title, place: join(j.location, ...(j.secondaryLocations ?? []).slice(0, 3).map((l: Raw) => l.location)), posted: j.publishedAt, url: j.jobUrl, remote: j.isRemote === true || j.workplaceType === 'Remote', pay: c ? pay(c.minValue, c.maxValue, c.currencyCode, EVERY[c.interval]) : null };
    },
  },
  greenhouse: {
    name: 'Greenhouse',
    api: (s) => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs?pay_transparency=true`,
    page: (s) => `https://job-boards.greenhouse.io/${s}`,
    jobs: (b) => list(b?.jobs),
    one: (j) => {
      const c = j.pay_input_ranges?.[0];
      return { title: j.title, place: j.location?.name, posted: j.first_published, url: j.absolute_url, pay: c ? pay(c.min_cents / 100, c.max_cents / 100, c.currency_type, c.min_cents < 100000 ? 'hour' : 'year') : null };
    },
  },
  lever: {
    name: 'Lever',
    api: (s) => `https://api.lever.co/v0/postings/${s}?mode=json`,
    page: (s) => `https://jobs.lever.co/${s}`,
    jobs: list,
    one: (j) => ({ title: j.text, place: join(...(j.categories?.allLocations?.slice(0, 4) ?? [j.categories?.location])), posted: j.createdAt, url: j.hostedUrl, remote: j.workplaceType === 'remote', pay: j.salaryRange ? pay(j.salaryRange.min, j.salaryRange.max, j.salaryRange.currency, EVERY[j.salaryRange.interval]) : null }),
  },
  workable: {
    name: 'Workable',
    api: (s) => `https://apply.workable.com/api/v1/widget/accounts/${s}`,
    page: (s) => `https://apply.workable.com/${s}/`,
    jobs: (b) => list(b?.jobs),
    one: (j) => ({ title: j.title, place: join(j.city, j.state, j.country), posted: j.published_on ?? j.created_at, url: j.url ?? j.shortlink, remote: j.telecommuting }),
  },
  recruitee: {
    name: 'Recruitee',
    api: (s) => `https://${s}.recruitee.com/api/offers/`,
    page: (s) => `https://${s}.recruitee.com/`,
    jobs: (b) => list(b?.offers),
    one: (j) => ({ title: j.title, place: j.location, posted: j.published_at ?? j.created_at, url: j.careers_url, remote: j.remote }),
  },
  smartrecruiters: {
    name: 'SmartRecruiters',
    api: (s) => `https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=100`,
    page: (s) => `https://careers.smartrecruiters.com/${s}`,
    jobs: (b) => list(b?.content),
    one: (j, s) => ({ title: j.name, place: join(j.location?.city, j.location?.region, j.location?.country?.toUpperCase()), posted: j.releasedDate, url: `https://jobs.smartrecruiters.com/${s}/${j.id}`, remote: j.location?.remote }),
  },
  breezy: {
    name: 'Breezy',
    api: (s) => `https://${s}.breezy.hr/json`,
    page: (s) => `https://${s}.breezy.hr/`,
    jobs: list,
    one: (j) => ({ title: j.name, place: join(j.location?.name), posted: j.published_date, url: j.url, remote: j.location?.is_remote }),
  },
  bamboohr: {
    name: 'BambooHR',
    api: (s) => `https://${s}.bamboohr.com/careers/list`,
    page: (s) => `https://${s}.bamboohr.com/careers`,
    jobs: (b) => list(b?.result),
    one: (j, s) => ({ title: j.jobOpeningName, place: join(j.location?.city, j.location?.state, j.atsLocation?.city, j.atsLocation?.country), url: `https://${s}.bamboohr.com/careers/${j.id}`, remote: j.isRemote }),
  },
  rippling: {
    name: 'Rippling',
    api: (s) => `https://api.rippling.com/platform/api/ats/v1/board/${s}/jobs`,
    page: (s) => `https://ats.rippling.com/${s}/jobs`,
    jobs: list,
    one: (j) => ({ title: j.name, place: join(j.workLocation?.label), url: j.url }),
  },
  teamtailor: {
    name: 'Teamtailor',
    api: (s) => `https://${s}.teamtailor.com/jobs.rss`,
    page: (s) => `https://${s}.teamtailor.com/jobs`,
    xml: true,
    jobs: (x: string) => items(x, 'item'),
    one: (x: string) => ({ title: tag(x, 'title'), place: join(...[...x.matchAll(/<tt:location>([\s\S]*?)<\/tt:location>/g)].slice(0, 4).map(([, l]) => join(tag(l, 'tt:city'), tag(l, 'tt:country')))), posted: tag(x, 'pubDate'), url: text(tag(x, 'link')), remote: /fully|remote/i.test(tag(x, 'remoteStatus')) }),
  },
  personio: {
    name: 'Personio',
    api: (s) => `https://${s}.jobs.personio.de/xml?language=en`,
    page: (s) => `https://${s}.jobs.personio.de/?language=en`,
    xml: true,
    jobs: (x: string) => items(x, 'position'),
    one: (x: string, s) => ({ title: tag(x, 'name'), place: join(tag(x, 'office')), posted: tag(x, 'createdAt'), url: `https://${s}.jobs.personio.de/job/${tag(x, 'id').trim()}?language=en` }),
  },
};

const day = (v: unknown) => {
  const t = new Date(v as string | number);
  return v && Number.isFinite(t.getTime()) && t.getTime() > Date.UTC(2015, 0, 1) ? t.toISOString().slice(0, 10) : null;
};
const REMOTE = /\bremote\b|\banywhere\b|\bworldwide\b|work from home|\bdistributed\b/i;

export const split = (board: string) => [board.slice(0, board.indexOf('/')), board.slice(board.indexOf('/') + 1)] as const;
export const boardPage = (board: string) => PROVIDERS[split(board)[0]].page(split(board)[1]);

/** A board's openings, newest first, or null when what came back is not a list of openings. */
export function parseJobs(board: string, body: Raw): Job[] | null {
  const [name, slug] = split(board);
  const provider = PROVIDERS[name];
  const found = provider.jobs(body, slug);
  if (!found) return null;
  const jobs = found.map((j): Job => {
    const raw = provider.one(j, slug);
    const [title, place] = [text(raw.title), text(raw.place).slice(0, 120)];
    return { title, family: familyOf(title), place, posted: day(raw.posted), url: typeof raw.url === 'string' && /^https:\/\//.test(raw.url) ? raw.url : provider.page(slug), remote: Boolean(raw.remote) || REMOTE.test(`${title} ${place}`), pay: raw.pay ?? null };
  }).filter((j) => j.title && !isOpenCall(j.title)).sort((a, b) => (a.url < b.url ? -1 : 1));
  // The same opening listed once per city is one opening, in all of those cities. Boards return them in any order, so
  // they were sorted first: a link that changed from hour to hour would look new to a feed reader.
  const once = new Map<string, Job>();
  for (const j of jobs) {
    const same = once.get(j.title.toLowerCase());
    if (!same) { once.set(j.title.toLowerCase(), j); continue; }
    if (j.place && !same.place.includes(j.place) && same.place.split('; ').length < 4) same.place = [same.place, j.place].filter(Boolean).join('; ');
    same.remote ||= j.remote;
    same.pay ??= j.pay;
    if ((j.posted ?? '') > (same.posted ?? '')) [same.posted, same.url] = [j.posted, j.url];
  }
  return [...once.values()].sort((a, b) => (b.posted ?? '').localeCompare(a.posted ?? '') || a.title.localeCompare(b.title));
}

export type Got = { jobs: Job[] } | { gone: true } | { failed: string };
/** Reads one board. "Gone" means the provider says there is no such board; anything else may come back. */
export async function readJobs(board: string, get: (url: string) => Promise<Response>): Promise<Got> {
  const [name, slug] = split(board);
  const provider = PROVIDERS[name];
  if (!provider) return { failed: `no reader for ${name}` };
  try {
    const res = await get(provider.api(slug));
    if (res.status === 404 || res.status === 410) return { gone: true };
    if (!res.ok) return { failed: `answered ${res.status}` };
    const jobs = parseJobs(board, provider.xml ? await res.text() : await res.json());
    return jobs ? { jobs } : { failed: 'not a list of openings' };
  } catch (error) {
    return { failed: `${(error as Error).name}: ${(error as Error).message}` };
  }
}
