// Atom feeds of new openings: every kind of work, remote or not. Plain files, so following one needs no account.
import { FAMILIES } from '../src/engine/functions.ts';
import { BASE, HOME } from '../src/ui/base.ts';
import { readAt } from '../src/ui/data.ts';
import { feedFor, jobsFor, NONE, writePlace, type Filters } from '../src/ui/view.ts';
import { payText, raised } from '../src/ui/words.ts';

const filters: Filters[] = [false, true].flatMap((remote) => [{ ...NONE, remote }, ...FAMILIES.map((work) => ({ ...NONE, remote, work }))]);
export const feeds = filters.map((f) => ({ filters: f, name: feedFor(f).match(/([^/]+)\.xml$/)![1] }));

const safe = (s: string) => s.replace(/\p{Cc}/gu, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const time = (since: string) => (since.length === 10 ? `${since}T00:00:00Z` : since);

export function feed(name: string, f: Filters): string {
  const jobs = jobsFor(f).filter((o) => o.since).slice(0, 60);
  const page = `${HOME}${writePlace({ page: 'radar', list: 'jobs', selected: null, filters: f })}`;
  const title = `${f.remote ? 'Remote ' : ''}${f.work ? `${f.remote ? f.work.toLowerCase() : f.work} ` : ''}${f.remote || f.work ? 'jobs' : 'Jobs'} in crypto: Hiring Radar`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
<title>${safe(title)}</title>
<id>${page}</id>
<link href="${page}"/>
<link rel="self" href="${HOME}${BASE}/feeds/${name}.xml"/>
<updated>${jobs[0] ? time(jobs[0].since) : readAt}</updated>
<author><name>Hiring Radar</name></author>
${jobs.map((o) => {
    const { company: c } = o;
    const facts = [o.place || (o.remote && 'Remote'), o.pay && payText(o.pay)].filter(Boolean).join(', ');
    return `<entry><title>${safe(`${o.title} at ${c.name}`)}</title><id>${safe(o.url)}</id><link href="${safe(o.url)}"/><updated>${time(o.since)}</updated><category term="${safe(o.family)}"/><summary>${safe([facts && `${facts}.`, c.what && `${c.what}.`, c.round && `Raised ${raised(c.round)}.`].filter(Boolean).join(' '))}</summary></entry>`;
  }).join('\n')}
</feed>
`;
}
