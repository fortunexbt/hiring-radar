import { FAMILIES } from '../engine/functions.ts';
import type { Actions, State } from './app.ts';
import { BASE, REPO } from './base.ts';
import { byKey, hiring, openings, readAt, sectors, type Opening } from './data.ts';
import { arrange, button, el, out, remember, rows as keyed, say, set, svg } from './dom.ts';
import { scope } from './scope.ts';
import { companyStrip, jobStrip } from './strip.ts';
import { feedFor, jobsFor, NONE, rowsFor, SORTS, type Filters, type List, type Row } from './view.ts';
import { ago, many } from './words.ts';

const STEP = 60;

export function radar({ go, now, since }: Actions, printing: boolean) {
  const pick = (key: string | null) => go({ selected: key }, true);
  const chart = scope(pick);
  const bar = filterBar((change) => go({ filters: { ...state.filters, ...change } }));
  const tabs = (['jobs', 'companies'] as List[]).map((list) => ({ list, node: button({ role: 'tab' }, () => go({ list, selected: null }, true)), label: list === 'jobs' ? 'opening' : 'company' }));
  const clear = button({ class: 'clear' }, () => go({ filters: { ...NONE, sort: state.filters.sort } }), 'Clear');
  const row = el('div', { role: 'tablist', 'aria-label': 'Show' }, ...tabs.map((t) => t.node));
  const head = el('div', { class: 'found' });
  const back = button({ class: 'back' }, () => pick(null), 'Back to the list');
  const rack = el('ol', { class: 'rack' });
  const more = button({ class: 'press quiet more-jobs' }, () => { shown += STEP; draw(); }, 'Show more');
  const moreLine = el('li', { class: 'more-line' }, more);
  const empty = el('p', { class: 'empty' }, 'Nothing open matches that right now. The feed below will tell you when something does.');
  const feed = el('a', { class: 'follow' });
  const foot = el('p', { class: 'foot' }, feed, el('span', {}, 'Found one here? ', out('https://fortunexbt.com/support', 'Buy me a coffee')));
  const bay = el('section', { class: 'bay', 'aria-label': 'Openings' });
  const jobs = keyed((o: Opening) => o.url + o.title, (o) => jobStrip(o, now(), since, pick));
  const strips = keyed((r: Row) => r.c.key, (r) => companyStrip(r.c, pick, now()));
  const list = remember((f: Filters) => { const found = jobsFor(f); return { found, rows: rowsFor(found) }; });
  const fresh = new Set(since ? openings.filter((o) => o.since > since).map((o) => o.company.key) : []);
  let state: State;
  let shown = STEP;
  let last: unknown;
  let was: string | null = null;

  const onKey = (ev: KeyboardEvent) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const typing = ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement;
    if (ev.key === '/' && !typing) {
      ev.preventDefault();
      bar.search.focus();
    } else if (ev.key === 'Escape') {
      if (typing) (ev.target as HTMLElement).blur();
      else pick(null);
    }
  };

  function draw() {
    const { filters, selected, list: tab } = state;
    const { found, rows } = list(filters);
    bar.show(filters);
    for (const t of tabs) {
      say(t.node, t.list === 'jobs' ? many(found.length, 'opening') : many(rows.length, 'company', 'companies'));
      set(t.node, { 'aria-selected': String(t.list === tab && !selected) });
    }
    const changed = (Object.keys(NONE) as Array<keyof Filters>).some((k) => k !== 'sort' && filters[k] !== NONE[k]);
    arrange(head, [row, selected ? back : changed && clear]);

    const chosen = selected ? byKey.get(selected)! : null;
    const all = chosen ? [{ c: chosen, jobs: found.filter((o) => o.company === chosen) }] : rows;
    const total = chosen ? 1 : tab === 'jobs' ? found.length : rows.length;
    const n = printing ? 24 : shown;
    const nodes = chosen || tab === 'companies'
      ? strips(all.slice(0, n), (strip, row) => strip.show(row, row.c === chosen, filters))
      : jobs(found.slice(0, n));
    arrange(rack, [...nodes, total > n && moreLine]);
    say(feed, `Follow ${[filters.remote && 'remote', filters.work.toLowerCase()].filter(Boolean).join(' ') || 'new jobs'} by RSS`);
    set(feed, { href: feedFor(filters) });
    arrange(bay, [bar.node, head, total ? rack : empty, foot]);
    chart.show({ rows, selected, fresh });
  }

  return {
    node: el('main', { class: 'radar' },
      el('section', { class: 'tube' }, lead(now(), since), chart.node, legend()),
      bay,
    ),
    show(next: State) {
      state = next;
      if (last !== next.filters) shown = STEP;
      last = next.filters;
      draw();
      if (was !== next.selected && !printing) {
        rack.scrollTop = 0;
        // On a phone the list is below the chart.
        if (next.selected && bay.getBoundingClientRect().top > innerHeight * 0.6) bay.scrollIntoView({ block: 'start' });
      }
      was = next.selected;
    },
    start() {
      chart.start();
      window.addEventListener('keydown', onKey);
    },
    stop() {
      chart.stop();
      window.removeEventListener('keydown', onKey);
    },
  };
}

function lead(now: number, since: string) {
  const day = new Date(now).toISOString().slice(0, 10);
  const week = new Date(now - 7 * 86_400_000).toISOString().slice(0, 10);
  const today = openings.filter((o) => o.since.slice(0, 10) >= day).length;
  const recent = openings.filter((o) => o.since.slice(0, 10) > week).length;
  const back = since && openings.filter((o) => o.since > since).length;
  return el('div', { class: 'lead' },
    el('h1', {}, `${openings.length.toLocaleString('en')} open jobs at ${hiring.length} crypto companies`),
    el('p', {},
      `${today ? `${today} went up today and ` : ''}${recent} in the last week. `,
      back ? el('b', {}, `${back} ${back === 1 ? 'is' : 'are'} new since you were last here. `) : false,
      'Read every hour from the companies’ own boards, most recently ', el('time', { datetime: readAt }, ago(readAt, true, now).replace('just in', 'just now')), '. Every link goes straight to the company.',
    ),
  );
}

function legend() {
  const key = (mark: SVGElement | string, text: string) => el('div', {}, el('dt', {}, mark), el('dd', {}, text));
  const drawn = (name: string, d: string) => svg('svg', { viewBox: '0 0 44 12', 'aria-hidden': 'true' }, svg('path', { d, class: name }));
  return el('dl', { class: 'key' },
    key(drawn('k-echo', 'M3 8q19-6 38 0'), 'A company. Wider has more openings, brighter posted more recently'),
    key('Near', 'Posted lately. The first ring is today'),
    el('div', { class: 'missing' }, el('dt'), el('dd', {}, out(`${REPO}/issues/new?title=${encodeURIComponent('Add a company')}`, 'Know one that’s missing? Tell me'))),
  );
}

function filterBar(change: (part: Partial<Filters>) => void) {
  const search = el('input', { type: 'search', placeholder: 'Title, company, place or investor', 'aria-label': 'Search' });
  let q = '';
  // Escape empties a search box in Chrome and only says so with a change event.
  for (const event of ['input', 'change']) search.addEventListener(event, () => search.value !== q && change({ q: search.value }));
  const picks = [
    choice('work', 'Kind of work', 'Any work', FAMILIES.map((f) => [f, f])),
    choice('sector', 'Kind of company', 'Any company', sectors.map((s) => [s, s])),
    choice('sort', 'Order', null, Object.entries(SORTS)),
  ];
  const remote = el('input', { type: 'checkbox' });
  remote.addEventListener('change', () => change({ remote: remote.checked }));

  function choice(name: 'work' | 'sector' | 'sort', label: string, any: string | null, of: Array<[string, string]>) {
    const select = el('select', { 'aria-label': label }, any && el('option', { value: '' }, any), ...of.map(([value, text]) => el('option', { value }, text)));
    select.addEventListener('change', () => change({ [name]: select.value }));
    const node = el('label', { class: 'pick' }, select);
    return {
      node,
      show(value: string) {
        if (select.value !== value) select.value = value;
        set(node, { class: value && any ? 'pick is-set' : 'pick' });
      },
      name,
    };
  }

  const node = el('form', { class: 'filters', role: 'search', action: `${BASE}/` }, search, picks[0].node, picks[1].node, picks[2].node, el('label', { class: 'toggle' }, remote, el('span', {}, 'Remote')));
  node.addEventListener('submit', (ev) => ev.preventDefault());
  return {
    node,
    search,
    show(filters: Filters) {
      q = filters.q;
      if (search.value !== q) search.value = q; // writing the same words back would move the cursor
      for (const pick of picks) pick.show(filters[pick.name]);
      remote.checked = filters.remote;
    },
  };
}
