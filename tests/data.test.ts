import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import '../scripts/print.ts';
import { FAMILIES } from '../src/engine/functions.ts';
import { oldRoles } from '../src/engine/oldRules.ts';
import { readProof, toHex } from '../src/engine/ots.ts';
import { freshness } from '../src/engine/rings.ts';
import { feed, feeds } from '../scripts/feeds.ts';
import { printed, titleOf } from '../src/ui/app.ts';
import { batch, byKey, companies, hiring, ledger, model, openings, readAt, slices, spots } from '../src/ui/data.ts';
import { jobsFor, NONE, readPlace, rowsFor, writePlace, yearly, type Place } from '../src/ui/view.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const sealed = read(`public/ledger/${batch.id}.json`);
const file = JSON.parse(sealed.toString());
const rounds = JSON.parse(read('src/data/rounds.json').toString());
const boards = JSON.parse(read('src/data/boards.json').toString()).boards;
const directory = read('data/directory.tsv').toString().trimEnd().split('\n').map((l) => l.split('\t'));
const home: Place = { page: 'radar', list: 'jobs', selected: null, filters: NONE };
const at = (address: string) => { const u = new URL(address, 'https://x.test'); return readPlace(u.pathname, u.search); };

describe('the sealed batch', () => {
  it('is byte for byte the file whose fingerprint was stamped', async () => {
    const proof = await readProof(read(`public/ledger/${batch.id}.json.ots`));
    assert.equal(toHex(proof.digest), hash(sealed));
    assert.equal(batch.sha256, hash(sealed));
  });
  it('is what the page shows', () => {
    const plain = (list: typeof ledger.forecasts) => list.map((f) => `${f.key}|${f.board}|${f.family}|${f.p}|${f.base}`).sort();
    assert.deepEqual(plain(ledger.forecasts), plain(file.forecasts));
  });
  it('still uses the sorter and the boards it was sealed with', () => {
    // If this fails, put the file back. A new sorter needs a new batch.
    assert.equal(hash(read('src/engine/functions.ts')), file.sorter_sha256);
    assert.equal(hash(read('src/data/boards.json')), file.boards_sha256);
  });
  it('covers 30 days that start after it was sealed', () => {
    assert.ok(file.sealed.slice(0, 10) < file.opens);
    assert.equal((Date.parse(file.closes) - Date.parse(file.opens)) / 86_400_000, 29);
    assert.ok(file.forecasts.every((f: { p: number }) => f.p > 0 && f.p < 1));
  });
  it('has every one of its boards in the hourly list', () => {
    const known = new Set(directory.slice(1).map((r) => `${r[0]} ${r[5]}`));
    for (const f of file.forecasts) assert.ok(known.has(`${f.key} ${f.board}`), f.key);
  });
});

it('recounts the old rules from the raw boards', () => {
  let [named, hits] = [0, 0];
  for (const [key, { postings }] of Object.entries<{ postings: Array<{ family: string; posted: string }> }>(boards)) {
    const own = rounds.early.filter((r: { key: string }) => r.key === key);
    if (!own.length || !postings.length) continue;
    for (const f of new Set(own.flatMap(oldRoles).map((o: { family: string }) => o.family))) {
      named++;
      if (postings.some((p) => p.family === f && p.posted > '2026-10-22')) hits++;
    }
  }
  assert.deepEqual([hits, named], [model.old.hits, model.old.named]);
  assert.equal(FAMILIES.length, 12);
});

describe('the list of companies', () => {
  const [head, ...rows] = directory;
  it('has one row a board, with a reason for each', () => {
    assert.deepEqual(head, ['key', 'name', 'site', 'sector', 'what', 'board', 'listed', 'why']);
    for (const r of rows) {
      assert.equal(r.length, 8, r[0]);
      assert.match(r[0], /^[a-z0-9-]+$/);
      assert.ok(r[1] && r[3] && r[7], `${r[0]} needs a name, a kind and a reason`);
      assert.match(r[5], /^[a-z]+\/\S+$/);
    }
    assert.equal(new Set(rows.map((r) => r[0])).size, rows.length, 'a key twice');
    assert.equal(new Set(rows.map((r) => r[5].toLowerCase())).size, rows.length, 'a board twice');
  });
});

describe('the openings', () => {
  it('are newest first and link to the company', () => {
    assert.ok(openings.length > 500);
    for (const [i, o] of openings.entries()) {
      assert.match(o.url, /^https:\/\//);
      if (i) assert.ok(openings[i - 1].since >= o.since);
      // A day's grace, because boards write local dates.
      if (o.since) assert.ok(Date.parse(o.since) <= Date.parse(readAt) + 86_400_000, `${o.title} is dated in the future`);
    }
  });
  it('filter by work, place, pay and company', () => {
    assert.equal(jobsFor(NONE).length, openings.length);
    assert.ok(jobsFor({ ...NONE, work: 'Engineering' }).every((o) => o.family === 'Engineering'));
    assert.ok(jobsFor({ ...NONE, remote: true }).every((o) => o.remote));
    const one = openings[0];
    assert.ok(jobsFor({ ...NONE, q: `${one.company.name} ${one.title}` }).includes(one));
    assert.equal(jobsFor({ ...NONE, q: 'zzzz no such job' }).length, 0);
    const paid = jobsFor({ ...NONE, sort: 'pay' }).map(yearly);
    assert.deepEqual(paid, [...paid].sort((a, b) => b - a));
    assert.equal(rowsFor(openings).length, hiring.length);
  });
  it('put every hiring company on the scope, in its own ring and slice', () => {
    for (const all of [spots.wide, spots.narrow]) for (const c of hiring) {
      const [r, a] = all[c.key];
      const newest = c.jobs.map((o) => o.since.slice(0, 10)).sort().at(-1)!;
      const { rMin, rMax } = freshness(newest, readAt.slice(0, 10));
      assert.ok(r >= rMin - 1e-3 && r <= rMax + 1e-3, `${c.key} at ${r}, not ${rMin} to ${rMax}`);
      const s = slices.find((x) => x.sector === c.sector)!;
      assert.ok(a >= s.from - 1e-3 && a <= s.to + 1e-3);
    }
  });
});

describe('addresses', () => {
  it('round-trip', () => {
    const places: Place[] = [
      home, { ...home, list: 'companies' }, { ...home, page: 'record' }, { ...home, page: 'data' },
      { ...home, filters: { ...NONE, work: 'Sales and partnerships' } }, { ...home, filters: { ...NONE, remote: true } },
      { ...home, filters: { ...NONE, work: 'Engineering', remote: true, q: 'new york', sector: 'Payments', sort: 'pay' } },
      { ...home, selected: hiring[0].key, filters: { ...NONE, work: 'Design' } },
    ];
    for (const p of places) assert.deepEqual(at(writePlace(p)), p);
  });
  it('still open a company from the old radar, and ignore nonsense', () => {
    const old = companies.find((c) => rounds.early.some((r: { key: string }) => r.key === c.key))!;
    assert.equal(at(`/hiring-radar/c/${old.key}-series-a-2026-04`).selected, old.key);
    assert.deepEqual(at('/hiring-radar/c/nobody/?work=x&sort=y'), home);
    assert.deepEqual(at('/hiring-radar/c/%'), home);
  });
});

it('prints each page with a finished result', () => {
  const now = Date.parse(readAt);
  assert.ok(printed(home, now).includes('open jobs at'));
  assert.ok(printed({ ...home, page: 'record' }, now).includes('Named and opened'));
  assert.ok(printed({ ...home, page: 'data' }, now).includes('CC0'));
  const one = hiring[0];
  assert.ok(printed({ ...home, selected: one.key }, now).includes('How I know it is theirs'));
  assert.ok(titleOf({ ...home, selected: one.key }).includes(byKey.get(one.key)!.name));
});

it('writes a feed for every kind of work, with nothing but text in it', () => {
  assert.equal(new Set(feeds.map((f) => f.name)).size, 26);
  for (const { name, filters } of feeds) {
    const xml = feed(name, filters);
    assert.equal((xml.match(/<entry>/g) ?? []).length, (xml.match(/<\/entry>/g) ?? []).length);
    assert.ok(!/&(?!amp;|lt;|gt;|quot;)/.test(xml), `${name} has a loose ampersand`);
  }
  assert.ok(existsSync(new URL('../public/robots.txt', import.meta.url)));
});
