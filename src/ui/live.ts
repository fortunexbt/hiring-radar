import { readBoard } from '../engine/boards.ts';
import { hitKey, newHits, resolve, running, type Hit } from '../engine/ledger.ts';
import type { Posting } from '../engine/types.ts';
import { batch, boardKeys, checks, ledger } from './data.ts';
import { button, say, set } from './dom.ts';
import { day } from './words.ts';

export interface Live {
  state: 'idle' | 'reading' | 'done';
  boards: Record<string, Posting[]>;
  failed: string[];
  at: string | null;
}
export const START: Live = { state: 'idle', boards: {}, failed: [], at: null };

// Reads every verified board from the visitor's own browser. `delay` says how
// many milliseconds from now each one is due, so the beam and the reading agree.
export function reader(tell: (live: Live) => void) {
  let live = START;
  const change = (part: Partial<Live>) => tell((live = { ...live, ...part }));
  return async (delay: (key: string) => number) => {
    if (live.state === 'reading') return;
    change({ ...START, state: 'reading', at: new Date().toISOString() });
    await Promise.all(
      boardKeys.map(async (key) => {
        await new Promise((r) => setTimeout(r, delay(key)));
        const postings = await readBoard(batch.boards[key], (url) => fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) }));
        change(postings ? { boards: { ...live.boards, [key]: postings } } : { failed: [...live.failed, key] });
      }),
    );
    change({ state: 'done' });
  };
}

export function scoreOf(live: Live) {
  const last = checks.checks.at(-1)?.at ?? null;
  const now = live.at ?? last ?? ledger.sealed;
  const hits: Record<string, Hit> = { ...checks.hits, ...newHits(ledger, live.boards, checks.hits, now) };
  const outcomes = ledger.forecasts.map((f) => (hits[hitKey(f)] ? 'yes' as const : resolve(f, ledger, [], now.slice(0, 10))));
  return { now, hits, outcomes, tally: running(ledger, outcomes, now), started: now.slice(0, 10) >= ledger.opens, closed: now.slice(0, 10) > ledger.closes };
}
export type Score = ReturnType<typeof scoreOf>;

// One sentence that is true whatever the date and whatever the boards say.
export function verdict(live: Live, { tally, started, closed }: Score): string {
  if (closed && tally.brier !== null && tally.brier_base !== null)
    return `The window has closed. ${tally.yes} of ${tally.n} came true. My forecasts scored ${tally.brier.toFixed(3)}, plain averages ${tally.brier_base.toFixed(3)}, and lower is better.`;
  if (!started) return live.at ? `The window opens on ${day(batch.opens)}, so nothing can have come true yet.` : `The window runs from ${day(batch.opens)} to ${day(batch.closes)}.`;
  return `${tally.yes} of ${tally.n} have come true. If the forecasts are good, it should be between ${tally.low} and ${tally.high} by now.`;
}

export function checkButton(check: () => void) {
  const node = button({ class: 'press' }, check);
  return {
    node,
    show({ state, boards, failed }: Live) {
      set(node, { disabled: state === 'reading' });
      say(node, state === 'reading' ? `Reading boards, ${Object.keys(boards).length + failed.length} of ${boardKeys.length}` : state === 'done' ? 'Check again' : 'Check the job boards now');
    },
  };
}
