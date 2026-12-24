import { FAMILIES } from '../engine/functions.ts';
import { boardPage, PROVIDERS, split } from '../engine/providers.ts';
import { ageInDays, formatDate, formatUsd } from '../engine/time.ts';
import { batch, chance, checks, hitKey, readAt, sharedBackers, type Company, type Opening } from './data.ts';
import { arrange, button, el, out, remember, say, set, svg } from './dom.ts';
import type { Filters, Row } from './view.ts';
import { ago, day, many, month, payText, pct, raised } from './words.ts';

// The mark a controller makes with a grease pencil.
const circled = () =>
  svg('svg', { class: 'circled', viewBox: '0 0 60 34', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { d: 'M46 5C31 0 7 4 4 16s17 16 32 14 23-12 17-20S30 1 16 6', pathLength: 1 }));

const isNew = (o: Opening, now: number) => o.since !== '' && now - Date.parse(o.since) < (o.exact ? 1 : 2) * 86_400_000;
const facts = (o: Opening) => [o.place || (o.remote ? 'Remote' : 'Place not given'), o.pay && payText(o.pay)].filter(Boolean).join(', ');
const when = (o: Opening, now: number, since: string) => el('time', { datetime: o.since || null, class: since && o.since > since ? 'is-new' : null }, ago(o.since, o.exact, now));

/** One opening: a strip that goes straight to the company's own page. */
export function jobStrip(o: Opening, now: number, since: string, onSelect: (key: string) => void) {
  const { company: c } = o;
  return {
    node: el('li', { class: `strip job${isNew(o, now) ? ' fresh' : ''}` },
      el('a', { class: 'title', href: o.url, target: '_blank', rel: 'noreferrer' }, o.title),
      when(o, now, since),
      el('p', {}, button({ class: 'firm' }, () => onSelect(c.key), c.name), ` ${facts(o)}`, c.round?.usd ? el('span', { class: 'money' }, ` Raised ${raised(c.round)}`) : null),
    ),
  };
}

/** One company, folded or open. */
export function companyStrip(c: Company, onSelect: (key: string | null) => void, now: number) {
  let detail: ReturnType<typeof detailOf> | null = null;
  const count = el('span', { class: 'count' });
  const latest = el('span', { class: 'latest' });
  const face = button(
    { class: 'strip-face' },
    () => onSelect(detail ? null : c.key),
    el('span', { class: 'who' }, el('b', {}, c.name), el('span', {}, c.what ?? c.sector)),
    el('span', { class: 'raised' }, c.round?.usd ? el('b', {}, formatUsd(c.round.usd)) : null, c.round?.usd ? el('span', {}, month(c.round.date)) : null),
    count,
    latest,
  );
  const node = el('li', {}, face);
  return {
    node,
    show: remember(({ jobs }: Row, on: boolean, { work }: Filters) => {
      set(node, { class: `strip${jobs.some((o) => isNew(o, now)) ? ' fresh' : ''}${on ? ' is-on' : ''}` });
      set(face, { 'aria-expanded': String(on) });
      say(count, jobs.length);
      const newest = jobs.reduce((n, o) => (o.since > n.since ? o : n), jobs[0]);
      say(latest, newest ? ago(newest.since, newest.exact, now) : '');
      detail = on ? (detail ?? detailOf(c, now)) : null;
      detail?.show(jobs, work);
      arrange(node, [face, detail?.node]);
    }),
  };
}

function detailOf(c: Company, now: number) {
  const title = el('h3');
  const list = el('ul', { class: 'jobs' });
  const others = el('p', { class: 'fine' });
  const page = boardPage(c.board);
  return {
    node: el('div', { class: 'detail' },
      el('section', {}, title, list, others,
        el('p', { class: 'fine' },
          c.read ? `Its board has not answered since ${day(c.read)}, so this may be out of date. ` : '',
          out(page, `Its full board on ${PROVIDERS[split(c.board)[0]].name}`), '. ', c.why && `How I know it is theirs: ${c.why}`),
      ),
      c.round && theRound(c),
      chance(c.key, null) !== null && forecasts(c),
      c.site && el('p', { class: 'fine' }, out(`https://${c.site}`, c.site)),
    ),
    show(jobs: Opening[], work: Filters['work']) {
      const hidden = c.jobs.length - jobs.length;
      say(title, `${many(jobs.length, `${work && `${work.toLowerCase()} `}opening`)} at ${c.name}`);
      arrange(list, jobs.map((o) => el('li', {}, out(o.url, o.title), el('span', {}, facts(o)), when(o, now, ''))));
      say(others, hidden > 0 && `${many(hidden, 'more opening')} left out by your filters.`);
    },
  };
}

function theRound(c: Company) {
  const m = c.round!;
  const people = m.usd ? Math.floor((m.usd * 0.7) / 400_000) : 0;
  const age = ageInDays({ date: m.date }, readAt.slice(0, 10));
  const links = sharedBackers(c);
  return el('section', {},
    el('h3', {}, 'The money behind it'),
    el('p', {},
      `${m.usd ? formatUsd(m.usd) : 'An undisclosed amount'}${m.stage ? `, ${m.stage}` : ''}, ${formatDate(m.date)}${age > 45 ? `. That was ${Math.round(age / 30.4)} months ago` : ''}.`,
      people > 0 && people < 400 && ` Spent the usual way, 70% on pay at $200K a head, it covers about ${people} ${people === 1 ? 'person' : 'people'} for two years.`,
      m.investors.length > 0 && ` Backed by ${m.investors.join(', ')}${m.more ? ` and ${m.more} more` : ''}. `, ' ',
      out(m.url, 'Where it was reported'), '.',
    ),
    links.length > 0 && el('ul', { class: 'backers' }, ...links.slice(0, 4).map(({ name, others }) =>
      el('li', {}, el('b', {}, name), ` also backed ${others.slice(0, 4).map((o) => o.name).join(', ')}${others.length > 4 ? ` and ${others.length - 4} more` : ''}.`))),
  );
}

function forecasts(c: Company) {
  const hit = checks.hits[hitKey({ key: c.key, family: null })];
  const lines = FAMILIES.map((family) => ({ family, p: chance(c.key, family)!, proof: checks.hits[hitKey({ key: c.key, family })] })).sort((a, b) => b.p - a.p).slice(0, 5);
  return el('section', {},
    el('h3', {}, `${pct(chance(c.key, null)!)} chance of a new opening by ${day(batch.closes)}`),
    el('p', { class: 'fine' }, hit ? `Came true: ${hit.title}, published ${day(hit.posted)}.` : `Sealed on ${day(batch.sealed)}, before the outcome. The tick is how often that kind of opening appears at the companies I track.`),
    el('ol', { class: 'odds-list' }, ...lines.map(({ family, p, proof }) => el('li', { class: proof && 'is-true', title: proof && `${proof.title}, published ${day(proof.posted)}` },
      el('span', {}, family), el('span', { class: 'bar' }, el('i', { style: `width:${p * 100}%` }), el('u', { style: `left:${batch.base[family] * 100}%` })), el('span', { class: 'n' }, pct(p), proof && circled())))),
  );
}
