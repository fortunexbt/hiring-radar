import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseJobs, readJobs } from '../src/engine/providers.ts';
import { freshness, ringEdges } from '../src/engine/rings.ts';
import { ago, payText } from '../src/ui/words.ts';
import { raisedBy, readHeadline } from '../scripts/lib/rounds.ts';

const only = (board: string, body: unknown) => { const jobs = parseJobs(board, body)!; assert.equal(jobs.length, 1); return jobs[0]; };

describe('each kind of board', () => {
  it('Ashby, with pay', () => {
    const j = only('ashby/x', { jobs: [
      { title: 'Protocol Engineer', location: 'Berlin', secondaryLocations: [{ location: 'London' }], publishedAt: '2026-12-20T10:00:00Z', isRemote: true, jobUrl: 'https://jobs.ashbyhq.com/x/1', compensation: { summaryComponents: [{ compensationType: 'Salary', interval: '1 YEAR', currencyCode: 'USD', minValue: 150000, maxValue: 200000 }] } },
      { title: 'Hidden', isListed: false, jobUrl: 'https://jobs.ashbyhq.com/x/2' }, { title: "Don't see your role?", jobUrl: 'https://jobs.ashbyhq.com/x/3' }] });
    assert.deepEqual([j.family, j.place, j.posted, j.remote, j.pay && payText(j.pay)], ['Engineering', 'Berlin, London', '2026-12-20', true, '$150K to $200K']);
  });
  it('Greenhouse, in cents', () => {
    const j = only('greenhouse/x', { jobs: [{ title: 'Counsel', location: { name: 'Remote, US' }, first_published: '2026-12-01T10:00:00-05:00', absolute_url: 'https://g.test/1', pay_input_ranges: [{ min_cents: 18500000, max_cents: 26100000, currency_type: 'USD' }] }] });
    assert.deepEqual([j.remote, j.pay], [true, { low: 185000, high: 261000, currency: 'USD', per: 'year' }]);
  });
  it('Lever, Workable, Recruitee, SmartRecruiters, Breezy, BambooHR and Rippling', () => {
    assert.equal(only('lever/x', [{ text: 'Designer', categories: { location: 'Paris' }, createdAt: 1766000000000, hostedUrl: 'https://l.test/1', workplaceType: 'remote' }]).remote, true);
    assert.equal(only('workable/x', { jobs: [{ title: 'Trader', city: 'Zug', country: 'Switzerland', published_on: '2026-12-02', url: 'https://w.test/1' }] }).place, 'Zug, Switzerland');
    assert.equal(only('recruitee/x', { offers: [{ title: 'Trader', location: 'Oslo', published_at: '2026-12-02 10:00:00 UTC', careers_url: 'https://r.test/1' }] }).posted, '2026-12-02');
    assert.equal(only('smartrecruiters/Acme', { content: [{ id: '9', name: 'Trader', location: { city: 'Rome', country: 'it' }, releasedDate: '2026-12-02T00:00:00Z' }] }).url, 'https://jobs.smartrecruiters.com/Acme/9');
    assert.equal(only('breezy/x', [{ name: 'Trader', location: { name: 'Rome' }, published_date: '2026-12-02T00:00:00Z', url: 'https://b.test/1' }]).place, 'Rome');
    assert.equal(only('bamboohr/x', { result: [{ id: '7', jobOpeningName: 'Trader', location: { city: 'Rome' } }] }).url, 'https://x.bamboohr.com/careers/7');
    assert.equal(only('rippling/x', [{ name: 'Trader', url: 'https://ats.rippling.com/x/jobs/1', workLocation: { label: 'Sydney' } }]).place, 'Sydney');
  });
  it('Teamtailor and Personio, in XML', () => {
    const t = only('teamtailor/x', '<?xml version="1.0"?><rss><channel><item><title><![CDATA[Risk & Ops]]></title><link>https://t.test/1</link><pubDate>Wed, 02 Dec 2026 10:00:00 +0100</pubDate><tt:locations><tt:location><tt:city>Paris</tt:city><tt:country>France</tt:country></tt:location></tt:locations></item></channel></rss>');
    assert.deepEqual([t.title, t.place, t.posted], ['Risk & Ops', 'Paris, France', '2026-12-02']);
    assert.equal(only('personio/x', '<?xml version="1.0"?><workzag-jobs><position><id>5</id><name>Trader</name><office>Berlin</office><createdAt>2026-12-02T10:00:00+00:00</createdAt></position></workzag-jobs>').url, 'https://x.jobs.personio.de/job/5?language=en');
  });
  it('joins one opening listed once a city', () => {
    const j = only('lever/x', ['Paris', 'Rome'].map((location, i) => ({ text: 'Designer', categories: { location }, createdAt: Date.UTC(2026, 11, 1 + i), hostedUrl: `https://l.test/${i}` })));
    assert.deepEqual([j.place, j.posted, j.url], ['Paris; Rome', '2026-12-02', 'https://l.test/1']);
  });
  it('picks the same link whatever order the board answers in', () => {
    const jobs = ['Rome', 'Paris', 'Oslo'].map((location, i) => ({ text: 'Designer', categories: { location }, createdAt: Date.UTC(2026, 11, 1), hostedUrl: `https://l.test/${i}` }));
    assert.deepEqual(only('lever/x', jobs), only('lever/x', [...jobs].reverse()));
  });
  it('drops pay that makes no sense and links that are not links', () => {
    const j = only('ashby/x', { jobs: [{ title: 'Trader', jobUrl: 'javascript:alert(1)', compensation: { summaryComponents: [{ compensationType: 'Salary', interval: '1 YEAR', currencyCode: 'USD', minValue: 100, maxValue: 200 }] } }] });
    assert.deepEqual([j.pay, j.url], [null, 'https://jobs.ashbyhq.com/x']);
  });
  it('tells an empty board from one that is gone, and from one that failed', async () => {
    const says = (status: number, body: string) => async () => new Response(body, { status });
    assert.deepEqual(await readJobs('ashby/x', says(200, '{"jobs":[]}')), { jobs: [] });
    assert.deepEqual(await readJobs('ashby/x', says(404, '')), { gone: true });
    for (const answer of [says(503, ''), says(200, '<html>'), says(200, '{"error":1}')]) assert.ok('failed' in await readJobs('ashby/x', answer));
  });
});

it('puts each age in its ring', () => {
  const ring = (day: string) => ringEdges.findIndex((r) => freshness(day, '2026-12-24').rMin < r.to);
  assert.deepEqual(['2026-12-24', '2026-12-19', '2026-12-01', '2026-10-01', '2025-01-01', ''].map(ring), [0, 1, 2, 3, 4, 4]);
});

it('says how old an opening is without claiming an hour it does not know', () => {
  const now = Date.parse('2026-12-24T18:00:00Z');
  assert.deepEqual([ago('2026-12-24T17:20:00Z', true, now), ago('2026-12-24T13:00:00Z', true, now), ago('2026-12-24', false, now), ago('2026-12-23', false, now), ago('2026-12-19', false, now), ago('', false, now)], ['just in', '5 h ago', 'today', 'yesterday', '5 days', 'no date']);
});

describe('headlines', () => {
  const read = (t: string) => { const r = readHeadline(t, '2026-11-12T09:00:00Z', 'https://n.test/a?utm=1'); return r && [r.company, r.usd, r.stage]; };
  it('gives who, how much and which round', () => {
    assert.deepEqual(read('Uber’s UK banking partner Griffin raises $20M for stablecoin services'), ['Griffin', 20e6, null]);
    assert.deepEqual(read('Crypto startup Acme Labs secures $12.5 million Series A led by Paradigm'), ['Acme Labs', 12.5e6, 'Series A']);
    assert.deepEqual(read('Kalshi raises $1B at $40B valuation as revenue tops $1B'), ['Kalshi', 1e9, null]);
  });
  it('leaves out what is not a company raising money for itself', () => {
    for (const t of ['Haun Ventures raises $1B for new funds', 'Strategy raises $2B in convertible notes', 'Kalshi in advanced talks to raise new funding at $40B valuation', 'Bitcoin ETFs raise $6.2 billion']) assert.equal(readHeadline(t, '2026-11-12', 'https://n.test'), null, t);
  });
  it('matches a company on its whole name', () => {
    const rounds = [{ company: 'Mesh' }, { company: 'Plume Network' }];
    assert.equal(raisedBy(rounds, 'Plume')?.company, 'Plume Network');
    assert.equal(raisedBy(rounds, 'Meshed'), null);
  });
});
