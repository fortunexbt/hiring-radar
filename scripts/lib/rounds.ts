// Funding rounds from public news feeds. Only the facts in a headline are kept (who, how much, which
// round, the day) with a link to the article. A headline the rule can't read is left out, never guessed.
const FEEDS = [
  ...['funding', 'venture-capital', 'investments', 'startups'].map((t) => `https://cointelegraph.com/rss/tag/${t}`),
  'https://techcrunch.com/category/cryptocurrency/feed/',
];
export interface News { company: string; usd: number; stage: string | null; date: string; investors: string[]; url: string }
const clean = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&#8217;|&#039;|&rsquo;|&#x27;|&apos;|’/g, "'").replace(/&amp;/g, '&').replace(/&nbsp;|&#160;/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const HEAD = /^(?:exclusive:\s*)?(.{2,70}?)\s+(?:raises|raised|secures|closes|lands|nabs|bags|completes|announces|gets|scores)\s+(?:(?:a|an|over|about|nearly|another|additional|up to|more than)\s+)*\$\s?([\d.,]+)\s?(k|m|mn|million|b|bn|billion)\b(.*)$/i;
const UNIT: Record<string, number> = { k: 1e3, m: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };
const STAGE = /\b(pre-?seed|seed|series [a-h]|strategic|extension)\b/i;
// Funds raising money to invest, listed companies selling shares and token sales are not rounds a team hires from.
const NOT = /\b(fund|etf|ipo|debt|loan|credit facility|token sale|treasury|notes|convertible|offering|spac|acqui|buyback|for charity|hack|stolen|crypto sale|ventures|capital partners)\b/i;
// "Uber's UK banking partner Griffin" is Griffin.
const nameOf = (words: string) => {
  const caps = words.replace(/,.*$/, '').split(' ');
  let i = caps.length;
  while (i > 0 && /^[A-Z0-9]/.test(caps[i - 1]) && !/'s$/.test(caps[i - 1])) i--;
  return caps.slice(i).join(' ').replace(/^(?:The|Crypto|Bitcoin|Blockchain|Startup|VC|Stablecoin|Tokenization|Tokenisation|DeFi|Web3)\s+(?=[A-Z])/, '');
};

/** One headline as a round, or null. */
export function readHeadline(title: string, date: string, url: string): News | null {
  const m = clean(title).match(HEAD);
  if (!m || NOT.test(m[0])) return null;
  const company = nameOf(m[1]);
  const usd = Math.round(Number(m[2].replace(/,/g, '')) * UNIT[m[3].toLowerCase()]);
  if (!company || company.length > 40 || !(usd >= 1e5) || usd > 5e9) return null;
  const stage = m[4].match(STAGE)?.[1] ?? null;
  const lead = m[4].match(/(?:led by|from)\s+([A-Z][\w.&' -]*?)(?=,| and | at | amid | to | for | in |$)/)?.[1]?.trim();
  return { company, usd, stage: stage && stage[0].toUpperCase() + stage.slice(1).toLowerCase().replace(/ ([a-h])$/, (x) => x.toUpperCase()), date: new Date(date).toISOString().slice(0, 10), investors: lead ? [lead] : [], url: url.replace(/\?.*$/, '') };
}

const plain = (s: string) => s.toLowerCase().replace(/\b(labs?|finance|network|protocol|foundation|the)\b/g, '').replace(/[^a-z0-9]/g, '');
/** The newest reported round of a company, matched on its whole name. */
export const raisedBy = <T extends { company: string }>(rounds: T[], name: string): T | null => rounds.find((r) => plain(r.company) === plain(name) && plain(name).length > 2) ?? null;

/** The rounds already known and any new ones, newest first. A feed that fails is skipped until the next hour. */
export async function readRounds(known: News[], agent: string, log: (...words: unknown[]) => void): Promise<News[]> {
  const all = new Map(known.map((r) => [`${plain(r.company)} ${r.usd}`, r]));
  await Promise.all(FEEDS.map(async (feed) => {
    try {
      const res = await fetch(feed, { headers: { 'User-Agent': agent }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(String(res.status));
      for (const [item] of (await res.text()).matchAll(/<item[\s>][\s\S]*?<\/item>/g)) {
        const part = (name: string) => clean(item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? '');
        if (!Number.isFinite(Date.parse(part('pubDate')))) continue;
        const round = readHeadline(part('title'), part('pubDate'), part('link'));
        if (!round) continue;
        const id = `${plain(round.company)} ${round.usd}`;
        if (!all.has(id)) all.set(id, round);
      }
    } catch (error) { log('  feed not read:', feed, (error as Error).message); }
  }));
  return [...all.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 400);
}
