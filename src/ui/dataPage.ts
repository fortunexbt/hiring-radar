import { PROVIDERS, split } from '../engine/providers.ts';
import { REPO } from './base.ts';
import { boardKeys, companies, hiring, openings } from './data.ts';
import { el, out } from './dom.ts';

export function dataPage() {
  const paid = openings.filter((o) => o.pay).length;
  const kinds = new Map<string, number>();
  for (const c of companies) kinds.set(split(c.board)[0], (kinds.get(split(c.board)[0]) ?? 0) + 1);
  const names = [...kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${PROVIDERS[k].name} (${n})`);
  return { node: el('main', { class: 'page' },
    el('h1', {}, 'How it works'),
    el('p', { class: 'intro' }, 'Where the jobs come from, how I know a board belongs to a company, and what can still be wrong.'),
    el('section', {},
      el('h2', {}, 'The jobs'),
      el('p', {}, `Every hour this site reads the public job boards of ${companies.length} crypto companies, ${hiring.length} of which have openings now. The boards run on ${names.slice(0, -1).join(', ')}${names.length > 1 ? ' and ' : ''}${names.at(-1)}, which all let anyone read a company’s postings. A job filled this morning is gone within the hour, and a new one is here just as fast.`),
      el('p', {}, `The links go to the company’s own page. There are no sponsored places, no accounts and no recruiters. Pay is shown when the company prints it, which is ${Math.round((paid / Math.max(1, openings.length)) * 100)}% of the time.`),
      el('p', {}, 'If a board doesn’t answer, its last openings stay up for a week with a note, then go.'),
    ),
    el('section', {},
      el('h2', {}, 'Whose board is it'),
      el('p', {}, 'Going by the name alone is wrong about half the time: of 40 boards that answered to an early team’s name, 20 belonged to someone else, such as a veterinary hospital and a missile maker. So a board counts only when the company’s own site links to it, or when its postings name the company and describe the same work. The reason is printed on each company’s strip. Companies whose postings hardly mention crypto are left out.'),
      el('p', {}, 'Is a company missing, or in the wrong place? ', out(`${REPO}/issues/new?title=${encodeURIComponent('Add or fix a company')}`, 'Tell me on GitHub'), ' and it’s read from the next hour on.'),
    ),
    el('section', {},
      el('h2', {}, 'The money'),
      el('p', {}, 'Rounds up to June 2026 come from ', out('https://github.com/Cryip/crypto-fundraising-2026', 'Cryip’s crypto fundraising dataset'), ', which is in the public domain (CC0). Newer ones are read each hour from the headlines of Cointelegraph and TechCrunch, with a link to the article. A headline that doesn’t plainly say who raised how much is left out, so some rounds are missing.'),
      el('p', {}, 'Company descriptions are my own words, or come from ', out('https://defillama.com', 'DefiLlama'), '’s open list of projects.'),
    ),
    el('section', {},
      el('h2', {}, 'The forecasts'),
      el('p', {}, `On 23 December 2026 I sealed 806 forecasts about ${boardKeys.length} of these companies: will it post an opening within 30 days, and in which kind of work? The hourly reading scores them, misses included. The track record page has the result and the proof that I haven’t changed them since.`),
      el('p', {}, 'Titles are sorted into 12 kinds of work by a fixed list of patterns. It makes mistakes on odd titles.'),
    ),
    el('section', {},
      el('h2', {}, 'Your privacy'),
      el('p', {}, 'There are no cookies, accounts or trackers. The page keeps one thing, the time of your last visit, in your own browser, so it can tell you what is new. Two buttons on the track record page contact other sites, and only when you press them.'),
      el('p', {}, 'Made by ', out('https://fortunexbt.com', 'fortunexbt'), '. The ', out(REPO, 'code is public'), ' and nothing from a third-party package runs here. Set in B612, the typeface Airbus commissioned for cockpit screens.'),
      el('p', {}, 'It’s free and has no ads. If it finds you a job, ', out('https://fortunexbt.com/support', 'buy me a coffee'), '.'),
    ),
  ) };
}
