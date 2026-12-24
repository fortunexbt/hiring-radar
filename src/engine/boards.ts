import { familyOf, isOpenCall } from './functions.ts';
import type { Posting } from './types.ts';

// The three public posting APIs, read the same way by the snapshot script and
// by the visitor's browser. All three allow cross-origin reads.
const API: Record<string, (slug: string) => string> = {
  ashby: (s) => `https://api.ashbyhq.com/posting-api/job-board/${s}`,
  greenhouse: (s) => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`,
  lever: (s) => `https://api.lever.co/v0/postings/${s}?mode=json`,
};
const PUBLIC: Record<string, (slug: string) => string> = {
  ashby: (s) => `https://jobs.ashbyhq.com/${s}`,
  greenhouse: (s) => `https://job-boards.greenhouse.io/${s}`,
  lever: (s) => `https://jobs.lever.co/${s}`,
};
export const PROVIDERS: Record<string, string> = { ashby: 'Ashby', greenhouse: 'Greenhouse', lever: 'Lever' };

const split = (board: string) => board.split('/') as [string, string];
export const boardUrl = (board: string) => PUBLIC[split(board)[0]](split(board)[1]);
export const providerOf = (board: string) => PROVIDERS[split(board)[0]];

const day = (value: unknown) => {
  const t = new Date(value as string | number);
  return value && Number.isFinite(t.getTime()) ? t.toISOString().slice(0, 10) : null;
};
const text = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const link = (value: unknown) => (typeof value === 'string' && /^https:\/\//.test(value) ? value : '');

type Raw = Record<string, unknown> & { categories?: { location?: string }; location?: unknown };

export function parseBoard(provider: string, data: unknown): Posting[] | null {
  const jobs = (provider === 'lever' ? data : (data as { jobs?: unknown })?.jobs) as Raw[] | undefined;
  if (!Array.isArray(jobs)) return null;
  return jobs
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const title = text(provider === 'lever' ? j.text : j.title);
      return {
        title,
        family: familyOf(title),
        location: text(provider === 'lever' ? j.categories?.location : provider === 'greenhouse' ? (j.location as { name?: string })?.name : j.location),
        posted: day(provider === 'lever' ? j.createdAt : provider === 'greenhouse' ? j.first_published : j.publishedAt),
        url: link(provider === 'lever' ? j.hostedUrl : provider === 'greenhouse' ? j.absolute_url : j.jobUrl),
      };
    })
    .filter((p) => p.title && !isOpenCall(p.title))
    .sort((a, b) => (b.posted ?? '').localeCompare(a.posted ?? '') || a.title.localeCompare(b.title));
}

export async function readBoard(board: string, get: (url: string) => Promise<Response> = fetch): Promise<Posting[] | null> {
  const [provider, slug] = split(board);
  try {
    const res = await get(API[provider](slug));
    return res.ok ? parseBoard(provider, await res.json()) : null;
  } catch {
    return null;
  }
}
