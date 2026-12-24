// Writes src/data/rounds.json: every pre-seed, seed and Series A round in the
// source, plus the other venture rounds that the model is also trained on.
// Run with `npm run snapshot`. The app never fetches the source at runtime.
import { writeFile } from 'node:fs/promises';
import { COMMIT, REPO, companyKey, readSource, slug, tickerOf } from './lib/source.mjs';

const { files, rows } = await readSource();

// The source repeats rounds across months. Keep the newest listing of each
// company and stage, and among the rounds without an early stage only one per
// company, so nobody is counted twice.
const byKey = new Map();
for (const row of rows) {
  if (!row.venture || !row.date) continue;
  const company = companyKey(row.company);
  // The source lists $14.6M from Robinhood against Stripe, which had 726 openings
  // on the day I looked. That is a share purchase, not a round Stripe hires from.
  if (company === 'stripe') continue;
  const key = `${row.company.toLowerCase()}|${row.stage ?? 'other'}`;
  if ((byKey.get(key)?.date ?? '') < row.date) {
    byKey.set(key, {
      id: slug(`${row.company}-${row.stage ?? row.stage_text}-${row.date}`),
      key: company,
      company: row.company,
      ticker: tickerOf(row.company),
      stage: row.stage,
      stage_text: row.stage_text,
      amount_usd: row.amount_usd,
      amount_text: row.amount_text,
      date: row.date,
      investors: row.investors,
      investors_more: row.investors_more,
      source_url: row.source_url,
    });
  }
}

const rounds = [...byKey.values()].sort(
  (a, b) => b.date.localeCompare(a.date) || (b.amount_usd ?? 0) - (a.amount_usd ?? 0) || a.company.localeCompare(b.company),
);
const early = rounds.filter((r) => r.stage);
await writeFile(
  new URL('../src/data/rounds.json', import.meta.url),
  `${JSON.stringify({
    source: {
      name: 'Cryip crypto fundraising dataset',
      url: `https://github.com/${REPO}`,
      licence: 'CC0 1.0',
      licence_url: 'https://creativecommons.org/publicdomain/zero/1.0/',
      commit: COMMIT,
      committed_at: '2026-07-01T10:42:19Z',
      files,
      rows: rows.length,
    },
    early,
    other: rounds.filter((r) => !r.stage),
  }, null, 1)}\n`,
);
console.log(`${early.length} early rounds and ${rounds.length - early.length} other venture rounds from ${rows.length} rows`);
