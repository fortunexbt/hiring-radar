// Seals the next set of forecasts: writes public/ledger/<day>.json once, then
// asks public OpenTimestamps calendars to anchor its SHA-256 in Bitcoin. Only
// the 32-byte hash leaves this machine.
//
//   node scripts/seal.mjs            write and stamp today's forecasts
//   node scripts/seal.mjs upgrade    swap pending stamps for Bitcoin ones
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { addDays, WINDOW } from '../src/engine/next.ts';
import { fromHex, proofHeader, readProof, sha256, toHex } from '../src/engine/ots.ts';
import { json } from './lib/tsv.mjs';

const dir = new URL('../public/ledger/', import.meta.url);
const CALENDARS = ['https://a.pool.opentimestamps.org', 'https://b.pool.opentimestamps.org', 'https://a.pool.eternitywall.com'];
const HEADERS = { Accept: 'application/vnd.opentimestamps.v1', 'User-Agent': 'hiring-radar' };
const bytes = async (res) => new Uint8Array(await res.arrayBuffer());

if (process.argv[2] === 'upgrade') {
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.ots'))) {
    const file = new URL(name, dir);
    const { digest, attestations } = await readProof(readFileSync(file));
    if (attestations.some((a) => a.kind === 'bitcoin')) { console.log(name, 'already in Bitcoin'); continue; }
    let done = false;
    for (const a of attestations.filter((x) => x.kind === 'pending')) {
      const res = await fetch(`${a.calendar}/timestamp/${toHex(a.message)}`, { headers: HEADERS }).catch(() => null);
      if (!res?.ok) { console.log(name, a.calendar, res?.status ?? 'unreachable'); continue; }
      const proof = Buffer.concat([proofHeader(digest), a.path, await bytes(res)]);
      const block = (await readProof(proof)).attestations.find((x) => x.kind === 'bitcoin');
      if (!block) continue;
      writeFileSync(file, proof);
      console.log(name, `anchored in Bitcoin block ${block.height}`);
      done = true;
      break;
    }
    if (!done) console.log(name, 'still waiting for a block');
  }
  process.exit();
}

const model = json('src/data/model.json');
const { boards, taken } = json('src/data/boards.json');
const day = taken.slice(0, 10);
const file = new URL(`${day}.json`, dir);
if (existsSync(file)) throw new Error(`${day} is already sealed. A sealed file is never rewritten.`);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const ledger = {
  id: day,
  sealed: new Date().toISOString(),
  opens: addDays(day, 1),
  closes: addDays(day, WINDOW),
  rule: 'A forecast comes true if any check sees an opening on the named board whose first-published date falls from "opens" to "closes" inclusive. With a family, the title must sort into that family under the sorter whose hash is below. A null family means any opening. If a board cannot be read for the whole window, its forecasts are void. Each forecast is scored by squared error (p - outcome)^2 against "base", the share of boards where the same question came true in the 30 days before sealing.',
  sorter_sha256: toHex(await sha256(read('src/engine/functions.ts'))),
  boards_sha256: toHex(await sha256(read('src/data/boards.json'))),
  model: Object.fromEntries(['any', 'family'].map((k) => [k, { inputs: k === 'any' ? ['ln(1 + openings published in the last 30 days)', 'ln(1 + openings up)'] : ['ln(1 + family openings published in the last 30 days)', 'ln(1 + family openings up)', 'ln(1 + all openings published in the last 30 days)', 'log-odds of the family across all boards'], ...model.next[k].fit }])),
  forecasts: json('data/next-forecasts.json').map((f) => ({ key: f.key, board: boards[f.key].board, family: f.family, p: f.p, base: f.base })),
};
writeFileSync(file, `${JSON.stringify(ledger, null, 1)}\n`);
const digest = await sha256(readFileSync(file));
const stamps = [];
for (const calendar of CALENDARS) {
  const res = await fetch(`${calendar}/digest`, { method: 'POST', headers: HEADERS, body: digest }).catch(() => null);
  if (res?.ok) stamps.push(await bytes(res));
  console.log(calendar, res?.status ?? 'unreachable');
}
if (!stamps.length) throw new Error('No calendar took the hash. Delete the file and seal again.');
// All branches but the last carry a fork marker.
writeFileSync(new URL(`${day}.json.ots`, dir), Buffer.concat([proofHeader(digest), ...stamps.flatMap((s, i) => (i < stamps.length - 1 ? [fromHex('ff'), s] : [s]))]));
console.log(`${ledger.forecasts.length} forecasts sealed, SHA-256 ${toHex(digest)}`);
