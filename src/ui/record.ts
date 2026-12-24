import { FAMILIES } from '../engine/functions.ts';
import { checkSeal } from '../engine/ots.ts';
import type { Actions, State } from './app.ts';
import { BASE } from './base.ts';
import { batch, checks, ledger, model, nameOf } from './data.ts';
import { arrange, button, el, out, rows, say, set, svg } from './dom.ts';
import { checkButton, verdict } from './live.ts';
import { day, pct } from './words.ts';

const span = (i: { low: number; high: number }) => `${pct(i.low)} to ${pct(i.high)}`;
const signed = (v: number) => `${v < 0 ? 'minus ' : ''}${Math.abs(v * 100).toFixed(0)}%`;


export function record({ check }: Actions) {
  const top = sealed(check);
  return {
    node: el('main', { class: 'page' },
      el('h1', {}, 'Track record'),
      el('p', { class: 'intro' }, 'Every forecast here is written down before the outcome and scored against the companies’ own job boards. Misses stay on the page.'),
      top.node, oldRules(), tested(),
    ),
    show: top.show,
  };
}

function sealed(check: () => void) {
  const max = ledger.forecasts.length;
  const whole = ledger.forecasts.reduce((s, f) => s + f.p, 0);
  const scale = Math.ceil((whole * 1.35) / 50) * 50;
  const at = (v: number) => `${(v / scale) * 100}%`;

  const band = el('span', { class: 'band' });
  const yes = el('span', { class: 'yes' });
  const count = el('em');
  const tip = el('span', { class: 'tip' }, count);
  const track = el('div', { class: 'track', role: 'img' },
    el('div', { class: 'track-line' }, band, el('span', { class: 'end', style: `left:${at(whole)}` }, el('em', {}, `${Math.round(whole)} expected by the end`)), yes, tip));
  const words = el('p');
  const press = checkButton(check);
  const list = el('ul', { class: 'hits' });
  const hits = rows(
    ([k]: [string, State['score']['hits'][string]]) => k,
    ([k, h]) => {
      const [key, family] = k.split('/');
      const { p } = ledger.forecasts.find((f) => f.key === key && f.family === family)!;
      return { node: el('li', {}, el('b', {}, nameOf(key)), ' ', el('span', {}, `${family}, given ${pct(p)}`), ' ', out(h.url, h.title), ' ', el('time', {}, day(h.posted))) };
    },
  );
  const last = checks.checks.at(-1);
  const before = [
    el('h2', {}, `Sealed on ${day(batch.sealed)}, open until ${day(batch.closes)}`),
    el('p', {}, `${max} yes or no questions: will this company publish an opening, and in which kind of work, on its own board between ${day(batch.opens)} and ${day(batch.closes)}? The file expects ${Math.round(whole)} to come true by the end.`),
    track, words, press.node,
  ];
  const after = [
    last && el('p', { class: 'fine' }, `The site reads the same boards every hour and keeps what it saw, so an opening can count after it’s gone. Last read ${day(last.at)} at ${last.at.slice(11, 16)} UTC.`),
    seal(),
  ];
  const node = el('section');
  return {
    node,
    show({ live, score }: State) {
      const { tally } = score;
      set(track, { 'aria-label': `${tally.yes} true so far, ${Math.round(tally.expected)} expected by now, ${Math.round(whole)} by the end` });
      set(band, { style: `left:${at(tally.low)};width:max(3px, ${at(tally.high - tally.low)})` });
      set(yes, { style: `width:${at(tally.yes)}` });
      set(tip, { style: `left:${at(tally.yes)}` });
      say(count, `${tally.yes} true`);
      say(words, verdict(live, score));
      press.show(live);
      const proofs = Object.entries(score.hits).filter(([k]) => !k.endsWith('/any')).sort((a, b) => b[1].posted.localeCompare(a[1].posted));
      arrange(list, hits(proofs.slice(0, 40)));
      arrange(node, [...before, proofs.length > 0 && list, ...after]);
    },
  };
}

function seal() {
  const file = `${BASE}/ledger/${batch.id}.json`;
  const print = el('code', {}, batch.sha256);
  const status = el('p', { role: 'status' });
  const press = button({ class: 'press quiet' }, async () => {
    set(press, { disabled: true });
    say(press, 'Checking');
    say(status);
    try {
      const [a, b] = await Promise.all([file, `${file}.ots`].map(async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer())));
      const { sha256, matches, state, height, minedAt } = await checkSeal(a, b);
      say(print, sha256);
      say(status, !matches
        ? 'The file does not match its proof. Do not trust these forecasts.'
        : state === 'confirmed'
          ? `Your browser hashed the file and followed the proof to Bitcoin block ${height}, mined ${day(minedAt!)} at ${minedAt!.slice(11, 16)} UTC. The forecasts existed by then.`
          : state === 'waiting'
            ? 'Your browser hashed the file and it matches its proof. The proof is still waiting for its Bitcoin block, so for now the date rests on the timestamp servers.'
            : 'The proof does not lead to the Bitcoin block it names. Do not trust this date.');
    } catch (error) {
      say(print, batch.sha256);
      say(status, `The check could not finish: ${error instanceof Error ? error.message : 'It did not load'}.`);
    }
    set(press, { disabled: false });
    say(press, 'Check the seal');
  }, 'Check the seal');
  return el('div', { class: 'seal' },
    el('h3', {}, 'Can I have changed the file since?'),
    el('p', {}, 'The file’s fingerprint went to public OpenTimestamps servers, which write it into the Bitcoin blockchain. Change one digit and the fingerprint no longer matches.'),
    print,
    el('div', { class: 'row' }, press, el('a', { href: file, download: true }, 'Download the forecasts'), el('a', { href: `${file}.ots`, download: true }, 'Download the proof')),
    status,
  );
}

function oldRules() {
  const { old, who } = model;
  const people = old.by_family.find((f) => f.family === 'People')!;
  const cell = (g: (typeof old.grid)[number], family: string) => {
    const [named, opened] = [g.named.includes(family), g.opened.includes(family)];
    const text = named ? (opened ? 'named, opened' : 'named, did not open') : opened && 'opened, not named';
    return el('td', { class: named ? (opened ? 'hit' : 'miss') : opened && 'unseen', title: text && `${nameOf(g.key)}, ${family}: ${text}` }, text && el('span', { class: 'sr' }, text));
  };
  return el('section', {},
    el('h2', {}, 'The old rules, October to December'),
    el('p', {}, `Until now this site named likely jobs from three things: the stage, the amount and words in the company’s name. It named ${old.named} kinds of work at the ${old.boards} early teams whose boards I can check. ${old.hits} of those opened after the rules went live on 22 October. Naming the commonest jobs for everyone would have got ${old.rival_hits}. So the rules added nothing I can measure.`),
    el('div', { class: 'matrix-wrap' }, el('table', { class: 'matrix' },
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Company'), ...FAMILIES.map((f) => el('th', { scope: 'col' }, el('span', {}, f))))),
      el('tbody', {}, ...old.grid.map((g) => el('tr', {}, el('th', { scope: 'row' }, nameOf(g.key)), ...FAMILIES.map((f) => cell(g, f))))),
    )),
    el('ul', { class: 'legend' },
      el('li', { class: 'hit' }, `Named and opened, ${old.hits}`),
      el('li', { class: 'miss' }, `Named, did not open, ${old.named - old.hits}`),
      el('li', { class: 'unseen' }, `Opened, never named, ${old.recall.of - old.recall.hit}`),
    ),
    el('p', {}, `The rules never named product, security or finance work. They named recruiting at ${people.claimed} of the ${old.boards}, and it opened at ${people.hit}. Their “confidence out of 100” ranked hiring teams no better than a coin: ${old.confidence_auc.value.toFixed(2)}, where 0.50 is chance and 1.00 is perfect.`),
    el('p', { class: 'fine' }, `The hit rate is ${pct(old.precision.value)}, with a 95% interval of ${span(old.precision)}. This is a floor, because an opening that went up and came down before 23 December is invisible to me. The rules’ date rests on my own commit, with no outside stamp. ${who.n} early teams raised; ${old.boards} have a board I could verify.`),
  );
}

type Bin = { predicted: number; n: number; observed: { value: number; low: number; high: number } };
function calibration(bins: Bin[], title: string) {
  const S = 260;
  const x = (v: number) => 34 + v * (S - 44);
  const y = (v: number) => S - 28 - v * (S - 44);
  return el('figure', {},
    svg('svg', { viewBox: `0 0 ${S} ${S}`, role: 'img', 'aria-label': `${title}. ${bins.map((b) => `Said ${pct(b.predicted)}, happened ${pct(b.observed.value)} of ${b.n}`).join('. ')}` },
      ...[0, 0.5, 1].map((v) => svg('g', { class: 'axis' },
        svg('line', { x1: x(0), x2: x(1), y1: y(v), y2: y(v) }),
        svg('text', { x: x(0) - 6, y: y(v) + 4, 'text-anchor': 'end' }, v * 100),
        svg('text', { x: x(v), y: S - 10, 'text-anchor': 'middle' }, v * 100),
      )),
      svg('line', { class: 'ideal', x1: x(0), y1: y(0), x2: x(1), y2: y(1) }),
      ...bins.map((b) => svg('g', { class: 'bin' },
        svg('title', {}, `Said ${pct(b.predicted)} on average, happened ${pct(b.observed.value)} of ${b.n} times`),
        svg('line', { x1: x(b.predicted), x2: x(b.predicted), y1: y(b.observed.low), y2: y(b.observed.high) }),
        svg('circle', { cx: x(b.predicted), cy: y(b.observed.value), r: 5 }),
      )),
    ),
    el('figcaption', {}, title),
  );
}

function tested() {
  const { next, who, backers, lag } = model;
  const most = Math.max(...who.bands.map((b) => b.share.high));
  const share = (v: number) => `${(v / most) * 100}%`;
  const [any, family] = [next.any.skill, next.family.skill];
  return el('section', {},
    el('h2', {}, 'How the new model did before I sealed anything'),
    el('p', {}, `I trained it on what the boards showed up to ${day(next.any.test[0])} and let it forecast the 30 days after, which it had not seen. It looks at two things: how many openings a company published in the last month, and how many it has up.`),
    el('div', { class: 'charts' },
      calibration(next.any.bins as Bin[], `Any opening: ${next.any.yes} of ${next.any.questions} came true, ${Math.round(next.any.expected)} expected`),
      calibration(next.family.bins as Bin[], `One kind of work: ${next.family.yes} of ${next.family.questions} came true, ${Math.round(next.family.expected)} expected`),
      el('div', { class: 'aside' },
        el('p', {}, 'Left to right is what the model said, bottom to top is how often it happened, both in percent. A perfect forecaster sits on the dashed line. The bars are 95% intervals.'),
        el('p', {}, `Against plain averages the error fell by ${signed(any.value)} for any opening and ${signed(family.value)} by kind of work. The intervals run from ${signed(any.low)} to ${signed(any.high)} and from ${signed(family.low)} to ${signed(family.high)}. Both include zero, so `, el('b', {}, 'I can’t yet say it beats the averages'), '. The sealed file is the test that can settle it.'),
        el('p', {}, 'It expected too many by kind of work. Filled postings disappear, so the further back I look, the quieter a company seems, and a model trained on that reads a normal month as a busy one. The sealed forecasts may run high for the same reason.'),
      ),
    ),
    el('h2', {}, 'Who has a board with openings, by size of round'),
    el('p', {}, `Among the ${who.n} pre-seed, seed and Series A teams, ${who.hiring} have a public board with openings I could verify. The size of the round does nearly all the sorting. Stage, age and a live token added nothing I can measure.`),
    el('table', { class: 'bands' },
      el('thead', {}, el('tr', {}, ...['Round', 'Teams', 'Hiring', 'Share, with its 95% interval'].map((name) => el('th', { scope: 'col' }, name)))),
      el('tbody', {}, ...who.bands.map((b) => el('tr', { title: `${b.boards} of ${b.n}, interval ${span(b.share)}` },
        el('th', { scope: 'row' }, b.label), el('td', {}, b.n), el('td', {}, b.boards),
        el('td', { class: 'plot' }, el('i', { style: `width:${share(b.share.value)}` }), el('s', { style: `left:${share(b.share.low)};width:${share(b.share.high - b.share.low)}` }), el('span', { class: 'sr' }, `${pct(b.share.value)}, ${span(b.share)}`)),
      ))),
    ),
    el('p', {}, `I expected shared backers to matter. The source names backers for few rounds, though: only ${backers.sharing} early teams share one with a company that is hiring, and ${backers.sharing_hiring} of those have openings. That’s too few to say anything.`),
    el('p', {}, `Timing is no better. Half of the ${lag.openings} dated openings went up more than ${Math.floor(lag.median / 30.4)} months after the round, but early openings have been filled and taken down, so this can’t tell you how fast teams hire.`),
  );
}
