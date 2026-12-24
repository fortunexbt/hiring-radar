import { dataPage } from './dataPage.ts';
import { BASE } from './base.ts';
import { byKey, hiring, openings } from './data.ts';
import { arrange, el, remember, set, svg, type Child } from './dom.ts';
import { reader, scoreOf, START, type Live, type Score } from './live.ts';
import { radar } from './radar.ts';
import { record } from './record.ts';
import { NONE, readPlace, writePlace, type Page, type Place } from './view.ts';
import { many } from './words.ts';

export const TITLES: Record<Page, string> = {
  radar: 'Hiring Radar: crypto jobs, read every hour from the companies’ own boards',
  record: 'Track record: Hiring Radar',
  data: 'How it works: Hiring Radar',
};
export function titleOf({ page, selected, filters }: Place): string {
  const company = page === 'radar' && selected && byKey.get(selected);
  if (company) return `${many(company.jobs.length, 'job')} at ${company.name}: Hiring Radar`;
  if (page === 'radar' && (filters.work || filters.remote)) return `${filters.remote ? 'Remote ' : ''}${filters.work ? `${filters.remote ? filters.work.toLowerCase() : filters.work} ` : ''}jobs in crypto: Hiring Radar`;
  return TITLES[page];
}
export function summary({ page, selected }: Place): string {
  const c = page === 'radar' && selected && byKey.get(selected);
  if (c) return `${c.jobs.slice(0, 5).map((o) => o.title).join(', ')}${c.jobs.length > 5 ? ` and ${c.jobs.length - 5} more` : ''}. ${c.what ?? c.sector}. Read every hour from its own job board.`;
  return `${openings.length.toLocaleString('en')} open jobs at ${hiring.length} crypto companies, read every hour from their own job boards. Filter by kind of work, remote and pay, or follow by RSS. Free, no account.`;
}

export interface State extends Place { live: Live; score: Score }
export interface Actions {
  go: (change: Partial<Place>, push?: boolean) => void;
  check: () => void;
  now: () => number;
  /** When this reader was last here, or an empty string. */
  since: string;
  link: (to: Page, attributes: Record<string, string>, ...children: Child[]) => HTMLAnchorElement;
}
interface PageView {
  node: HTMLElement;
  show?(state: State): void;
  start?(): void; // called once the page is on screen
  stop?(): void;
}

export function hiringRadar(place: Place, since: string, now: () => number, printing = false) {
  let live = START;
  let shown: Page | null = null;
  let view: PageView;
  const score = remember(scoreOf);

  function go(change: Partial<Place>, push = false) {
    place = { ...place, ...change };
    const url = writePlace(place);
    try {
      if (url !== location.pathname + location.search) history[push ? 'pushState' : 'replaceState'](null, '', url);
    } catch {
      // Safari refuses more than 100 address changes in ten seconds, which a held J key reaches. The next one catches up.
    }
    show();
  }
  const read = reader((next) => {
    live = next;
    show();
  });
  const actions: Actions = {
    go,
    check: () => void read(() => Math.random() * 1500),
    now,
    since,
    link(to, attributes, ...children) {
      const node = el('a', { href: to === 'radar' ? `${BASE}/` : `${BASE}/${to}/`, ...attributes }, ...children);
      node.addEventListener('click', (ev) => {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
        ev.preventDefault();
        go(to === 'radar' ? { page: to, list: 'jobs', selected: null, filters: NONE } : { page: to }, true);
        window.scrollTo(0, 0);
      });
      return node;
    },
  };
  const PAGES: Record<Page, () => PageView> = { radar: () => radar(actions, printing), record: () => record(actions), data: dataPage };

  const mark = svg('svg', { viewBox: '0 0 32 32', 'aria-hidden': 'true' },
    svg('path', { d: 'M16 29 4 9a24 24 0 0 1 24 0Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }),
    svg('path', { d: 'M11.5 14.5a13 13 0 0 1 6-1.4', fill: 'none', stroke: '#e8d36a', 'stroke-width': 3.6, 'stroke-linecap': 'round' }),
  );
  const tabs = { radar: actions.link('radar', {}, 'Jobs'), record: actions.link('record', {}, 'Track record'), data: actions.link('data', {}, 'How it works') };
  const top = el('header', { class: 'top' }, actions.link('radar', { class: 'brand' }, mark, 'Hiring Radar'), el('nav', {}, ...Object.values(tabs)));
  const node = el('div', {}, top);

  function show() {
    const { page } = place;
    const fresh = page !== shown;
    if (fresh) {
      if (shown) view.stop?.();
      view = PAGES[page]();
      set(node, { class: `app on-${page}` });
      for (const [to, tab] of Object.entries(tabs)) set(tab, { 'aria-current': to === page && 'page' });
      arrange(node, [top, view.node]);
      shown = page;
    }
    view.show?.({ ...place, live, score: score(live) });
    if (fresh && !printing) view.start?.();
    document.title = titleOf(place);
  }

  return {
    node,
    show,
    // Address bar and state are one thing.
    follow() {
      window.addEventListener('popstate', () => {
        place = readPlace(location.pathname, location.search);
        show();
      });
    },
  };
}

// What the build writes into each page.
export function printed(place: Place, now: number): string {
  const app = hiringRadar(place, '', () => now, true);
  app.show();
  return String(app.node);
}
