// Step 3: read every verified board again and keep only organisation-level
// facts: title, place, first-published date and link. Descriptions, contacts
// and anything about a person are dropped here and never stored.
//
//   npm run collect            today's snapshot
import { writeFile } from 'node:fs/promises';
import { AGENT } from './lib/source.mjs';
import { tsv } from './lib/tsv.mjs';
import { readBoard } from '../src/engine/boards.ts';

const boards = [...tsv('boards').filter((b) => b.verdict === 'match'), ...tsv('boards-other')];
const taken = new Date().toISOString();
const out = {};
const queue = [...boards];
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const { key, board } = next;
    let postings = null;
    for (let i = 0; i < 3 && !postings; i++) postings = await readBoard(board, (url) => fetch(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(30000) }));
    // A board that fails to load must stop the run. Writing it as "no openings"
    // would score forecasts against an outage.
    if (!postings) throw new Error(`${board} did not load`);
    out[key] = { board, postings };
  }
}));
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(new URL('../src/data/boards.json', import.meta.url), `${JSON.stringify({ taken, boards: sorted }, null, 1)}\n`);
const n = Object.values(out).reduce((s, b) => s + b.postings.length, 0);
console.log(`${boards.length} boards, ${n} openings, ${taken}`);
