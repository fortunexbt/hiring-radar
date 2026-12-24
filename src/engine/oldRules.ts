// The rules this site ran on until December 2026, kept only so the backtest can
// score them. They read the stage, the amount and words in the company name.
import type { Family } from './functions.ts';
import type { Round } from './types.ts';

type OldRole = [title: string, priority: 0 | 1 | 2, family: Family];

const NAME_HINTS: Array<[RegExp, OldRole[]]> = [
  [/AI\b|\.ai\b|intelligence/, [['ML Engineer', 0, 'Data and AI']]],
  [/pay|card|remit/i, [['Compliance Lead', 0, 'Compliance and legal'], ['Payments Operations Lead', 1, 'Operations and support']]],
  [/market|trad(e|er|ing)|exchange|fx\b|perp|securities/i, [['Trading Systems Engineer', 0, 'Engineering'], ['Risk Analyst', 1, 'Trading and risk']]],
  [/financ|credit|lend|yield/i, [['Smart Contract Engineer', 0, 'Engineering'], ['Risk Analyst', 1, 'Trading and risk']]],
  [/protocol|network|chain/i, [['Protocol Engineer', 0, 'Engineering'], ['Developer Relations', 1, 'Marketing'], ['Security Engineer', 1, 'Security']]],
  [/game|chess|cade\b|play/i, [['Game Designer', 0, 'Design']]],
  [/^bet|casino|wager/i, [['Compliance Lead', 0, 'Compliance and legal'], ['Risk Analyst', 1, 'Trading and risk']]],
];
const TICKER = /\(([A-Z0-9]{2,6})\)/;
const UNUSUAL = { pre_seed: 15e6, seed: 30e6, series_a: 150e6 };

// 70% of the round on pay, $200K a head, two years.
const people = (round: Round) => (round.amount_usd ? Math.floor((round.amount_usd * 0.7) / 400_000) : null);

function stageRoles(round: Round): OldRole[] {
  const n = people(round) ?? 0;
  if (round.stage === 'pre_seed') return [['Founding Engineer', 0, 'Engineering'], ['Product Designer', n >= 4 ? 1 : 2, 'Design']];
  if (round.stage === 'seed')
    return [['Senior Backend Engineer', 0, 'Engineering'], ['Frontend Engineer', n >= 10 ? 0 : 1, 'Engineering'], ['Product Designer', 1, 'Design'], ['Growth Marketer', 2, 'Marketing']];
  if (round.stage === 'series_a')
    return [
      ['Engineering Manager', 0, 'Engineering'],
      ['Senior Backend Engineer', 0, 'Engineering'],
      ['Recruiter', n >= 25 ? 0 : 1, 'People'],
      ['Head of Business Development', 1, 'Sales and partnerships'],
      ['Head of Marketing', 1, 'Marketing'],
    ];
  return [];
}

export function oldRoles(round: Round) {
  const roles: OldRole[] = [
    ...NAME_HINTS.filter(([pattern]) => pattern.test(round.company)).flatMap(([, r]) => r),
    ...(TICKER.test(round.company) ? [['Community Lead', 1, 'Marketing'] as OldRole] : []),
    ...stageRoles(round),
  ].sort((a, b) => a[1] - b[1]);
  const seen = new Set<string>();
  return roles.filter(([title]) => !seen.has(title) && seen.add(title)).slice(0, 6).map(([title, priority, family]) => ({ title, priority, family }));
}

// The "confidence out of 100" the old page printed beside every company.
export function oldConfidence(round: Round): number {
  const hinted = NAME_HINTS.some(([pattern]) => pattern.test(round.company));
  const unusual = round.stage !== null && (round.amount_usd ?? 0) > UNUSUAL[round.stage];
  const score =
    35 +
    (people(round) !== null ? 20 : 0) +
    (hinted ? 15 : 0) +
    (round.date.length === 10 ? 10 : 0) +
    (round.investors.length + round.investors_more > 0 ? 10 : 0) +
    (TICKER.test(round.company) ? 5 : 0) -
    (unusual ? 25 : 0);
  return Math.max(10, Math.min(90, score));
}
