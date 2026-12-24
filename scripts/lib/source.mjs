// Reads the Cryip crypto fundraising CSVs at a pinned commit. Shared by every
// data script so that they all see the same rows.
import { createHash } from 'node:crypto';

export const REPO = 'Cryip/crypto-fundraising-2026';
export const COMMIT = 'd2ebf93b5e051781a55827cba0cb063571b1bc40';
export const FILES = ['Q1 Fundraising Report - Sheet1.csv', 'Q2 Fundraising Report in 2026 - Sheet1.csv'];
export const AGENT = 'hiring-radar-snapshot/2 (read-only, one pass)';

const YEAR = 2026; // The repo covers one year; the Q1 file dates rows as "Jan 30".
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const STAGES = { 'pre-seed': 'pre_seed', 'pre seed': 'pre_seed', seed: 'seed', 'extended seed': 'seed', 'series a': 'series_a' };
// Rows that are not a company raising venture money for itself.
const NOT_VENTURE = new Set(['m&a', 'post-ipo', 'ipo', 'pipe', 'debt financing', 'private', 'otc purchase', 'grant', 'private token sale']);
const NO_VALUE = new Set(['', '-', '--', 'n/a', 'not set']);

// Minimal RFC 4180 reader: quoted fields may hold commas, quotes and newlines.
// Each row keeps the line it starts on so the UI can link back to it.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else {
        field += c;
        if (c === '\n') line++;
      }
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push({ line: rowLine, cells: row });
      row = [];
      field = '';
      rowLine = ++line;
    } else field += c;
  }
  if (field || row.length) rows.push({ line: rowLine, cells: [...row, field] });
  const [header, ...body] = rows;
  const keys = header.cells.map((k) => k.trim().toLowerCase());
  return body.map(({ line, cells }) => ({ line, ...Object.fromEntries(keys.map((k, j) => [k, (cells[j] ?? '').trim()])) }));
}

// "$ 4.25M", "$572.33K", "€8M (~$9.35M)". Only US dollar figures count; a bare
// euro amount stays undisclosed rather than being converted at a guessed rate.
export function parseAmount(text) {
  const usd = text.includes('~$') ? text.slice(text.indexOf('~$')) : text;
  if (!usd.includes('$')) return null;
  const match = usd.match(/\$\s*([\d,.]+)\s*([kmb])?/i);
  if (!match) return null;
  const value = parseFloat(match[1].replace(/,/g, ''));
  const unit = { k: 1e3, m: 1e6, b: 1e9 }[match[2]?.toLowerCase()] ?? 1;
  return Number.isFinite(value) && value * unit >= 1000 ? Math.round(value * unit) : null;
}

// "Jan 30", "26 Feb", "Mar " and "June 2026". Returns YYYY-MM-DD, or YYYY-MM
// when the source gives only the month.
export function parseDate(text) {
  const month = MONTHS.findIndex((m) => text.toLowerCase().includes(m));
  if (month < 0) return null;
  const year = Number(text.match(/\b(20\d\d)\b/)?.[1] ?? YEAR);
  const day = Number(text.replace(/\b20\d\d\b/, '').match(/\b(\d{1,2})\b/)?.[1] ?? 0);
  const ym = `${year}-${String(month + 1).padStart(2, '0')}`;
  return day ? `${ym}-${String(day).padStart(2, '0')}` : ym;
}

// "Valor Capital Group+7" names one investor and counts the rest.
export function parseInvestors(text) {
  if (NO_VALUE.has(text.toLowerCase())) return { investors: [], investors_more: 0 };
  const more = text.match(/\+(\d+)\s*$/);
  const names = (more ? text.slice(0, more.index) : text).split(',').map((s) => s.trim()).filter(Boolean);
  return { investors: names, investors_more: more ? Number(more[1]) : 0 };
}

export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const rawUrl = (file) => `https://raw.githubusercontent.com/${REPO}/${COMMIT}/${encodeURIComponent(file)}`;

// Every row of both files. `stage` is null outside pre-seed, seed and Series A;
// `venture` is false for acquisitions, listings, debt and similar rows.
export async function readSource() {
  const files = [];
  const rows = [];
  for (const file of FILES) {
    const res = await fetch(rawUrl(file), { headers: { 'User-Agent': AGENT } });
    if (!res.ok) throw new Error(`${res.status} for ${file}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    files.push({ name: file, url: rawUrl(file), sha256: createHash('sha256').update(bytes).digest('hex') });
    for (const row of parseCsv(bytes.toString('utf8'))) {
      const date = parseDate(row.date);
      if (!row.name) continue;
      const stageText = row.stage;
      rows.push({
        company: row.name,
        stage: STAGES[stageText.toLowerCase()] ?? null,
        stage_text: stageText,
        venture: !NOT_VENTURE.has(stageText.toLowerCase()),
        amount_usd: parseAmount(row.raise),
        amount_text: row.raise,
        date,
        ...parseInvestors(row['funds and investors'] ?? ''),
        source_url: `https://github.com/${REPO}/blob/${COMMIT}/${encodeURIComponent(file)}?plain=1#L${row.line}`,
      });
    }
  }
  return { files, rows };
}

const TICKER = /\s*\(([A-Z0-9]{2,6})\)\s*$/;
// Startale Labs raised the seed and Startale the Series A; it is one company.
const SAME = { 'startale-labs': 'startale' };
export const companyKey = (name) => {
  const key = slug(name.replace(/\s*\(.*\)\s*$/, ''));
  return SAME[key] ?? key;
};
export const tickerOf = (name) => name.match(TICKER)?.[1] ?? null;

const GENERIC = /\b(labs?|protocol|finance|network|digital|capital|ai|markets?|payments?|group|credit|intelligence|corporation)\b/g;
const SUFFIXES = ['labs', 'xyz', 'hq', 'finance', 'protocol', 'io', 'ai'];

// Slugs a company might have used, most literal first.
export function candidates(name) {
  const clean = name.toLowerCase().replace(/\(.*\)/, '').trim();
  const compact = clean.replace(/[^a-z0-9]/g, '');
  const hyphen = clean.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const core = clean.replace(/\.[a-z]+$/, '').replace(GENERIC, '').replace(/[^a-z0-9]/g, '') || compact;
  return [...new Set([compact, hyphen, core, ...SUFFIXES.map((s) => core + s)])];
}
