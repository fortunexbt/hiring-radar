// The hourly run: reads every job board in data/directory.tsv and writes what the page needs.
//
//   node scripts/read.mjs [address or file of the last state]
//
// It remembers nothing between runs except state.json, which is published with the site and read back
// from there. If too many boards fail it stops, and the site keeps the last good copy.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseBoard } from '../src/engine/boards.ts';
import { FAMILIES } from '../src/engine/functions.ts';
import { newHits } from '../src/engine/ledger.ts';
import { sha256, toHex } from '../src/engine/ots.ts';
import { bearings, echoWidth, NARROW, scopeFan, spread, WIDE } from '../src/engine/plot.ts';
import { freshness } from '../src/engine/rings.ts';
import { PROVIDERS, readJobs, split } from '../src/engine/providers.ts';
import { readRounds, raisedBy } from './lib/rounds.ts';
import { json, tsv } from './lib/tsv.mjs';

const AGENT = 'hiring-radar/3 (reads public job boards once an hour; https://github.com/fortunexbt/hiring-radar)';
const now = new Date();
const at = now.toISOString();
const today = at.slice(0, 10);
const log = (...words) => console.log(...words);

// ---- What the last run knew
const from = process.argv[2];
let last = { boards: {}, seen: {}, checks: {}, rounds: [] };
if (from && /^https?:/.test(from)) {
  const res = await fetch(from, { signal: AbortSignal.timeout(30000) });
  // Only a missing file means a first run. Any other answer could cost the memory of what is new.
  if (res.ok) last = { ...last, ...(await res.json()) };
  else if (res.status !== 404) throw new Error(`The last state answered ${res.status}`);
} else if (from && existsSync(from)) last = { ...last, ...JSON.parse(readFileSync(from, 'utf8')) };
const first = !last.at;

// ---- Read every board, a few at a time and never two at once from the same provider beyond its share
const directory = tsv('directory');
const boards = [...new Set(directory.map((c) => c.board))];
const raw = {}; // the untouched answer, for the sealed forecasts
const got = {};
const lanes = Object.keys(PROVIDERS).map((p) => boards.filter((b) => split(b)[0] === p)).filter((l) => l.length);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
await Promise.all(lanes.flatMap((queue) => Array.from({ length: 5 }, async () => {
  for (let board = queue.shift(); board; board = queue.shift()) {
    for (let go = 0; go < 3; go++) {
      got[board] = await readJobs(board, async (url) => {
        const res = await fetch(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(30000) });
        if (!res.ok || PROVIDERS[split(board)[0]].xml) return res;
        const body = await res.json();
        raw[board] = body;
        return { ok: true, status: res.status, json: async () => body, text: async () => '' };
      });
      if (!got[board].failed) break;
      await pause(1500 * (go + 1));
    }
  }
})));
const failed = boards.filter((b) => !got[b].jobs);
for (const b of failed) log('  not read:', b, got[b].failed ?? 'no such board');
if (failed.length > boards.length * 0.3) throw new Error(`${failed.length} of ${boards.length} boards could not be read. Keeping the last copy.`);

// ---- Join with what was known, so a board that fails for an hour doesn't empty and "new" means new
const state = { at, boards: {}, seen: {}, checks: last.checks, rounds: last.rounds };
for (const board of boards) {
  const was = last.boards[board];
  const jobs = got[board].jobs ?? was?.jobs ?? [];
  const missed = got[board].jobs ? 0 : (was?.missed ?? 0) + 1;
  // A week without an answer, and its openings can't be called open any more.
  if (missed > 168) continue;
  state.boards[board] = { jobs, read: got[board].jobs ? at : (was?.read ?? null), missed };
  for (const j of jobs) {
    // The hour is known only for an opening that appeared between two runs of a board already followed.
    const known = last.seen[j.url];
    if (known) state.seen[j.url] = known;
    else if (!first && was?.read && got[board].jobs && !was.jobs.some((o) => o.url === j.url || o.title === j.title)) state.seen[j.url] = at;
  }
}

// ---- The sealed forecasts are scored against the same reading
const dir = new URL('../public/ledger/', import.meta.url);
const ledgers = readdirSync(dir).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
for (const name of ledgers) {
  const ledger = JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
  const known = state.checks[ledger.id] ?? { checks: [], hits: {} };
  const kept = new URL(name.replace('.json', '.checks.json'), dir);
  if (existsSync(kept)) { const file = JSON.parse(readFileSync(kept, 'utf8')); known.hits = { ...file.hits, ...known.hits }; }
  if (now.getTime() <= Date.parse(ledger.closes) + 3 * 86_400_000) {
    const wanted = new Map(ledger.forecasts.map((f) => [f.key, f.board]));
    const read = {};
    for (const [key, board] of wanted) { const postings = raw[board] && parseBoard(split(board)[0], raw[board]); if (postings) read[key] = postings; }
    Object.assign(known.hits, newHits(ledger, read, known.hits, at));
    known.checks = [{ at, read: Object.keys(read).length, failed: [...wanted.keys()].filter((k) => !read[k]) }];
  }
  state.checks[ledger.id] = known;
}

// ---- New rounds from the news
state.rounds = await readRounds(last.rounds, AGENT, log);
const older = json('src/data/rounds.json');
const past = new Map();
for (const r of [...older.other, ...older.early]) if (!past.has(r.key) || past.get(r.key).date < r.date) past.set(r.key, r);
const moneyOf = (c) => {
  const news = raisedBy(state.rounds, c.name);
  const old = past.get(c.key);
  if (news && (!old || news.date > old.date)) return { usd: news.usd, stage: news.stage, date: news.date, investors: news.investors, more: 0, url: news.url };
  return old ? { usd: old.amount_usd, stage: { pre_seed: 'Pre-seed', seed: 'Seed', series_a: 'Series A' }[old.stage] ?? (/unknown|undisclosed|--/i.test(old.stage_text) ? null : old.stage_text || null), date: old.date, investors: old.investors, more: old.investors_more, url: old.source_url } : null;
};

// ---- What the page needs
const companies = {};
for (const c of directory) {
  const board = state.boards[c.board];
  if (!board || c.listed === 'no') continue;
  companies[c.key] = {
    name: c.name, site: c.site || null, sector: c.sector, what: c.what || null, board: c.board, why: c.why || null, round: moneyOf(c),
    read: board.missed ? board.read : null,
    // [title, kind of work, place, day posted, hour first seen, link, remote, pay]
    jobs: board.jobs.map((j) => [j.title, FAMILIES.indexOf(j.family), j.place, j.posted, state.seen[j.url] ?? null, j.url, j.remote ? 1 : 0, j.pay ? [j.pay.low, j.pay.high, j.pay.currency, j.pay.per] : null]),
  };
}

// Where each company sits on the scope: nearer the more recently it posted, beside its own kind.
const ORDER = ['Games and consumer', 'Prediction and betting', 'Trading', 'Lending and yield', 'Payments', 'Tokenised assets', 'Infrastructure', 'AI'];
const hiring = Object.entries(companies).filter(([, c]) => c.jobs.length);
const newest = (c) => c.jobs.reduce((d, j) => { const p = j[4]?.slice(0, 10) ?? j[3]; return p && p > d ? p : d; }, '');
const sizes = Object.fromEntries(ORDER.map((s) => [s, hiring.filter(([, c]) => c.sector === s).length]));
const lost = hiring.find(([, c]) => !ORDER.includes(c.sector));
if (lost) throw new Error(`${lost[0]} has a sector the scope doesn't know: ${lost[1].sector}`);
const slices = bearings(ORDER.filter((s) => sizes[s]).map((s) => [s, sizes[s]]));
const place = ({ w, h }, gap) => {
  const marks = hiring.map(([key, c]) => ({ id: key, sector: c.sector, ...freshness(newest(c), today), w: echoWidth(c.jobs.length, w < 600) }));
  return Object.fromEntries(spread(marks, slices, scopeFan(w, h), gap).map((m) => [m.id, [m.r, m.a].map((v) => Math.round(v * 1e4) / 1e4)]));
};

const id = ledgers.at(-1).replace('.json', '');
const sealed = readFileSync(new URL(`${id}.json`, dir));
const ledger = JSON.parse(sealed);
const kinds = [null, ...FAMILIES];
const p = {};
const base = {};
for (const f of ledger.forecasts) {
  (p[f.key] ??= [])[kinds.indexOf(f.family)] = f.p;
  base[f.family ?? 'any'] = f.base;
}
const openings = hiring.reduce((n, [, c]) => n + c.jobs.length, 0);
writeFileSync(new URL('../src/data/site.json', import.meta.url), `${JSON.stringify({
  at, slices, spots: { wide: place(WIDE, 17), narrow: place(NARROW, 8) },
  batch: { id, sealed: ledger.sealed, opens: ledger.opens, closes: ledger.closes, rule: ledger.rule, sha256: toHex(await sha256(sealed)), base, p, boards: Object.fromEntries(ledger.forecasts.map((f) => [f.key, f.board])), names: Object.fromEntries(Object.keys(p).map((k) => [k, directory.find((c) => c.key === k).name])) },
  checks: state.checks[id], companies,
  rounds: state.rounds.slice(0, 40),
})}\n`);
writeFileSync(new URL('../state.json', import.meta.url), JSON.stringify(state));
log(`${boards.length - failed.length} of ${boards.length} boards, ${hiring.length} companies hiring, ${openings} openings, ${Object.values(state.seen).filter((s) => s === at).length} new this hour, ${state.rounds.length} rounds, ${Object.keys(state.checks[id].hits).length} forecasts true so far`);
