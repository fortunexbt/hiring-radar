import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseBoard, readBoard } from '../src/engine/boards.ts';
import { familyOf, isOpenCall } from '../src/engine/functions.ts';
import { placeLabels } from '../src/engine/labels.ts';
import { dueBy, hitRange, newHits, resolve, running, type Ledger } from '../src/engine/ledger.ts';
import { fitLogistic, predict } from '../src/engine/logistic.ts';
import { auc, brierSkill, wilson } from '../src/engine/metrics.ts';
import { cameTrue, questionsOn, type BoardMap } from '../src/engine/next.ts';
import { checkSeal, fromHex, proofHeader, readProof, sha256, toHex } from '../src/engine/ots.ts';
import type { Posting } from '../src/engine/types.ts';
import { nestedForecasts } from '../src/engine/validate.ts';
import { seeded } from '../src/engine/random.ts';

const near = (value: number | null, wanted: number, digits = 2) => assert.ok(value !== null && Math.abs(value - wanted) < 10 ** -digits / 2, `${value} is not ${wanted} to ${digits} places`);

const post = (title: string, posted: string | null): Posting => ({ title, family: familyOf(title), location: '', posted, url: `https://x.test/${title}` });

describe('statistics', () => {
  it('matches published Wilson limits', () => {
    // Newcombe 1998, table I: 81 of 263 gives 0.2553 to 0.3662
    const i = wilson(81, 263);
    near(i.low, 0.2553, 3);
    near(i.high, 0.3662, 3);
    assert.equal(wilson(0, 28).low, 0);
  });
  it('scores ranking with ties as half', () => {
    near(auc([1, 0, 1, 0], [0.9, 0.1, 0.5, 0.5]), 0.875);
    assert.equal(auc([1, 0], [0.4, 0.4]), 0.5);
  });
  it('gives no credit for repeating the base rate', () => {
    assert.equal(brierSkill([1, 0, 0, 0], [0.25, 0.25, 0.25, 0.25], [0.25, 0.25, 0.25, 0.25]), 0);
  });
  it('recovers a known log odds ratio', () => {
    // 30 of 40 against 10 of 40: the odds ratio is 9
    const x = Array.from({ length: 80 }, (_, i) => [i < 40 ? 1 : 0]);
    const y = Array.from({ length: 80 }, (_, i) => Number(i < 40 ? i < 30 : i < 50));
    const fit = fitLogistic(x, y, 1e-6);
    near(predict(fit, [1]), 0.75, 3);
    near(predict(fit, [0]), 0.25, 3);
    near(fit.weights[0] / fit.sd[0], Math.log(9), 2);
  });
  it('finds nothing in noise', () => {
    const r = seeded(5);
    const x = Array.from({ length: 120 }, () => [r(), r(), r()]);
    const y = x.map(() => Number(r() < 0.3));
    const f = nestedForecasts(x, y, { repeats: 2 });
    assert.ok(brierSkill(y, f.model, f.base) < 0.05);
  });
});

describe('reading the boards', () => {
  it('reads all three providers into one shape and drops open calls and unlisted jobs', () => {
    assert.deepEqual(parseBoard('ashby', { jobs: [
      { title: ' Backend  Engineer ', location: 'Lisbon', publishedAt: '2026-12-01T10:00:00Z', jobUrl: 'https://jobs.ashbyhq.com/a/1', isListed: true },
      { title: 'Hidden', isListed: false, publishedAt: '2026-12-02', jobUrl: 'https://jobs.ashbyhq.com/a/2' },
      { title: "Don't See Your Role?", isListed: true, publishedAt: '2026-12-02', jobUrl: 'https://jobs.ashbyhq.com/a/3' },
    ] }), [{ title: 'Backend Engineer', family: 'Engineering', location: 'Lisbon', posted: '2026-12-01', url: 'https://jobs.ashbyhq.com/a/1' }]);
    assert.partialDeepStrictEqual(parseBoard('greenhouse', { jobs: [{ title: 'Recruiter', location: { name: 'New York' }, first_published: '2026-11-03T09:00:00-05:00', absolute_url: 'https://job-boards.greenhouse.io/b/1' }] })?.[0], { family: 'People', location: 'New York', posted: '2026-11-03' });
    assert.partialDeepStrictEqual(parseBoard('lever', [{ text: 'Head of Sales', categories: { location: 'Remote' }, createdAt: Date.UTC(2026, 10, 5), hostedUrl: 'https://jobs.lever.co/c/1' }])?.[0], { family: 'Sales and partnerships', posted: '2026-11-05' });
  });
  it('never lets a board supply a script link', () => {
    assert.equal(parseBoard('ashby', { jobs: [{ title: 'Engineer', jobUrl: 'javascript:alert(1)' }] })?.[0].url, '');
  });
  it('tells an unreadable board from an empty one', async () => {
    assert.deepEqual(await readBoard('ashby/x', async () => new Response('{"jobs":[]}')), []);
    assert.equal(await readBoard('ashby/x', async () => new Response('no', { status: 500 })), null);
    assert.equal(await readBoard('ashby/x', async () => { throw new Error('offline'); }), null);
    assert.equal(await readBoard('ashby/x', async () => new Response('{"error":1}')), null);
  });
  for (const [title, family] of [
    ['Security Engineer', 'Security'], ['Product Designer', 'Design'], ['Senior Product Manager - Growth', 'Product'], ['Product Marketing Manager', 'Marketing'],
    ['Legal Counsel (U.S.)', 'Compliance and legal'], ['Assistant General Counsel', 'Compliance and legal'], ['Quant Trader (DeFi)', 'Trading and risk'], ['Head of Finance', 'Finance'], ['Technical Recruiter', 'People'],
    ['Data Engineer', 'Data and AI'], ['Forward Deployed Engineer', 'Engineering'], ['Account Executive', 'Sales and partnerships'], ['Executive Assistant to CTO', 'Operations and support'], ['Head of Compliance', 'Compliance and legal'],
  ]) it(`sorts ${title} into ${family}`, () => assert.equal(familyOf(title), family));
  it('knows an invitation from an opening', () => {
    assert.ok(isOpenCall('General Application'));
    assert.equal(isOpenCall('Application Security Engineer'), false);
  });
});

const ledger: Ledger = {
  id: 't', sealed: '2026-12-23T22:00:00Z', opens: '2026-12-24', closes: '2027-01-22', rule: '', model: null, sorter_sha256: '', boards_sha256: '',
  forecasts: [{ key: 'a', board: 'ashby/a', family: null, p: 0.8, base: 0.5 }, { key: 'a', board: 'ashby/a', family: 'Design', p: 0.1, base: 0.2 }],
};

describe('scoring sealed forecasts', () => {
  it('counts only openings first published inside the window', () => {
    const say = (posted: string | null, today: string) => resolve({ family: null }, ledger, [post('Designer', posted)], today);
    assert.equal(say('2026-12-23', '2026-12-30'), 'open');
    assert.equal(say('2026-12-24', '2026-12-30'), 'yes');
    assert.equal(say('2027-01-22', '2027-01-23'), 'yes');
    assert.equal(say('2027-01-23', '2027-01-23'), 'no');
    assert.equal(say(null, '2027-01-22'), 'open');
  });
  it('needs the right kind of work', () => {
    assert.equal(resolve({ family: 'Design' }, ledger, [post('Backend Engineer', '2026-12-28')], '2026-12-30'), 'open');
  });
  it('keeps the first proof and ignores boards that did not load', () => {
    const found = newHits(ledger, { a: [post('Product Designer', '2026-12-28')] }, {}, '2026-12-30T00:00:00Z');
    assert.deepEqual(Object.keys(found), ['a/any', 'a/Design']);
    assert.deepEqual(newHits(ledger, { a: [post('Product Designer', '2026-12-28')] }, found, '2026-12-31T00:00:00Z'), {});
    assert.deepEqual(newHits(ledger, {}, {}, '2026-12-30T00:00:00Z'), {});
  });
  it('expects nothing before the window and everything at its end', () => {
    assert.equal(dueBy(0.8, ledger, '2026-12-23T23:00:00Z'), 0);
    near(dueBy(0.8, ledger, '2027-01-23T00:00:00Z'), 0.8);
    near(dueBy(0.8, ledger, '2027-01-08T00:00:00Z'), 1 - Math.sqrt(0.2));
  });
  it('matches the binomial when every chance is equal', () => {
    // Binomial(20, 0.5): P(X <= 5) = 0.0207, P(X <= 14) = 0.9793
    assert.deepEqual(hitRange(Array(20).fill(0.5)), { low: 6, high: 14 });
  });
  it('gives a score only once the window has closed, and gives misses their full cost', () => {
    assert.equal(running(ledger, ['yes', 'open'], '2027-01-10T00:00:00Z').brier, null);
    const end = running(ledger, ['no', 'no'], '2027-01-24T00:00:00Z');
    near(end.brier, (0.64 + 0.01) / 2);
    near(end.brier_base, (0.25 + 0.04) / 2);
  });
});

describe('forecast inputs', () => {
  const boards: BoardMap = { a: { board: 'ashby/a', postings: [post('Backend Engineer', '2026-11-10'), post('Designer', '2026-09-01')] }, b: { board: 'ashby/b', postings: [] } };
  it('cannot see the future', () => {
    const later: BoardMap = { ...boards, a: { ...boards.a, postings: [...boards.a.postings, post('Recruiter', '2026-12-10')] } };
    assert.deepEqual(questionsOn(later, '2026-11-23'), questionsOn(boards, '2026-11-23'));
    assert.equal(cameTrue(later, { key: 'a', family: 'People' }, '2026-11-23', '2026-12-23'), 1);
    assert.equal(cameTrue(boards, { key: 'a', family: null }, '2026-11-23', '2026-12-23'), 0);
  });
});

describe('the seal', () => {
  const file = new TextEncoder().encode('forecasts');
  const varint = (n: number) => { const out: number[] = []; do { out.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n); return out; };
  async function proof(kind: 'bitcoin' | 'pending') {
    const digest = await sha256(file);
    const nonce = [1, 2, 3, 4];
    const root = await sha256(new Uint8Array([...digest, ...nonce]));
    const height = varint(975_000);
    const uri = [...new TextEncoder().encode('https://cal.test')];
    const tail = kind === 'bitcoin' ? [0, ...fromHex('0588960d73d71901'), height.length, ...height] : [0, ...fromHex('83dfe30d2ef90c8e'), uri.length + 1, uri.length, ...uri];
    return { bytes: new Uint8Array([...proofHeader(digest), 0xf0, 4, ...nonce, 0x08, ...tail]), root: toHex(root.reverse()) };
  }
  const chain = (merkle_root: string) => async (url: string) => new Response(url.includes('block-height') ? 'abc' : JSON.stringify({ merkle_root, timestamp: 1_798_000_000 }));

  it('confirms a proof that ends at the block it names', async () => {
    const { bytes, root } = await proof('bitcoin');
    assert.partialDeepStrictEqual(await checkSeal(file, bytes, chain(root)), { matches: true, state: 'confirmed', height: 975_000 });
  });
  it('rejects a changed file and a proof that leads elsewhere', async () => {
    const { bytes } = await proof('bitcoin');
    assert.partialDeepStrictEqual(await checkSeal(new TextEncoder().encode('forecasts!'), bytes, chain('00')), { matches: false, state: 'wrong' });
    assert.partialDeepStrictEqual(await checkSeal(file, bytes, chain('00')), { matches: true, state: 'wrong' });
  });
  it('says when it is still waiting', async () => {
    const { bytes } = await proof('pending');
    assert.partialDeepStrictEqual(await checkSeal(file, bytes, chain('00')), { matches: true, state: 'waiting' });
    assert.equal((await readProof(bytes)).attestations[0].calendar, 'https://cal.test');
    await assert.rejects(readProof(bytes.slice(0, 60)));
  });
});

describe('labels', () => {
  it('never overlaps two labels or leaves the scope', () => {
    const r = seeded(9);
    const asks = Array.from({ length: 80 }, (_, i) => ({ id: String(i), x: r() * 600, y: r() * 400, reach: 8, w: 70, h: 28 }));
    const placed = [...placeLabels(asks, [], { x: 0, y: 0, w: 600, h: 400 }).values()];
    assert.ok(placed.length > 20);
    placed.forEach((a, i) => {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= 600 && a.y + a.h <= 400);
      for (const b of placed.slice(i + 1)) assert.equal(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, false);
    });
  });
});
