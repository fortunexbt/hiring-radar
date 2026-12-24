// Fits both models, tests them and the old rules, and writes src/data/model.json.
// Deterministic: same data in, same numbers out. Run with `npm run model`.
import { writeFileSync } from 'node:fs';
import { FEATURES, featureRow, medianLogAmount } from '../src/engine/features.ts';
import { FAMILIES } from '../src/engine/functions.ts';
import { fitLogistic, predict } from '../src/engine/logistic.ts';
import { auc, bootstrap, brier, brierSkill, precisionAt, reliability, wilson } from '../src/engine/metrics.ts';
import { addDays, cameTrue, forecast, questionsOn, train, WINDOW } from '../src/engine/next.ts';
import { oldConfidence, oldRoles } from '../src/engine/oldRules.ts';
import { chooseLambda, nestedForecasts } from '../src/engine/validate.ts';
import { seeded } from '../src/engine/random.ts';
import { ageInDays } from '../src/engine/time.ts';
import { json, tsv } from './lib/tsv.mjs';

const rounds = json('src/data/rounds.json');
const { boards, taken } = json('src/data/boards.json');
const today = taken.slice(0, 10);
const own = tsv('own-pages').filter((o) => o.openings);
const sum = (a) => a.reduce((s, v) => s + v, 0);
const pick = (a, index) => index.map((i) => a[i]);
const round4 = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : Array.isArray(v) ? v.map(round4) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, round4(x)])) : v);

// One row per company, using its largest early round, so a company with two
// rounds is not counted twice.
const perCompany = (list) => {
  const best = new Map();
  for (const r of list) if (!best.has(r.key) || (r.amount_usd ?? 0) > (best.get(r.key).amount_usd ?? 0)) best.set(r.key, r);
  return [...best.values()];
};
const early = perCompany(rounds.early);
const earlyKeys = new Set(early.map((r) => r.key));
const other = perCompany(rounds.other).filter((r) => !earlyKeys.has(r.key));
const hiring = (r) => Number((boards[r.key]?.postings.length ?? 0) > 0);

// ---- Who is hiring, from the round alone
const y = early.map(hiring);
const n = early.length;
const median = medianLogAmount(early);
const rows = early.map((r) => featureRow(r, median, today));
const full = nestedForecasts(rows, y, { repeats: 10 });
const SHIPPED = [0, 1]; // size and "not disclosed"; the other inputs added nothing
const small = rows.map((r) => pick(r, SHIPPED));
const lean = nestedForecasts(small, y, { repeats: 10 });
const bySize = early.map((r) => r.amount_usd ?? 0);
const lambda = chooseLambda(small, y, seeded(154));
const fit = fitLogistic(small, y, lambda);
const fullFit = fitLogistic(rows, y, chooseLambda(rows, y, seeded(154)));
const score = (p, base) => ({
  auc: bootstrap(n, (i) => auc(pick(y, i), pick(p, i))),
  skill: bootstrap(n, (i) => brierSkill(pick(y, i), pick(p, i), pick(base, i))),
  brier: brier(y, p),
  brier_base: brier(y, base),
});
const bands = [[0, 3e6, 'Under $3M'], [3e6, 6e6, '$3M to $6M'], [6e6, 12e6, '$6M to $12M'], [12e6, 25e6, '$12M to $25M'], [25e6, Infinity, '$25M or more']];
const band = (label, list) => ({ label, n: list.length, boards: sum(list.map(hiring)), own: list.filter((r) => !hiring(r) && own.some((o) => o.key === r.key)).length, share: wilson(sum(list.map(hiring)), list.length) });
const ox = other.map((r) => pick(featureRow(r, median, today), SHIPPED));
const oy = other.map(hiring);
const op = ox.map((r) => predict(fit, r));

// ---- What each board opens next, tested on a month the fit never saw
const middle = addDays(today, -WINDOW);
const start = addDays(middle, -WINDOW);
const before = questionsOn(boards, start);
const then = questionsOn(boards, middle);
const now = questionsOn(boards, today);
const next = {};
for (const kind of ['any', 'family']) {
  const y1 = before[kind].map((q) => cameTrue(boards, q, start, middle));
  const y2 = then[kind].map((q) => cameTrue(boards, q, middle, today));
  const trained = train(before[kind], y1);
  const p = forecast(trained.fit, then[kind]);
  const rate = then[kind].map((q) => {
    const same = before[kind].flatMap((z, i) => (z.family === q.family ? [y1[i]] : []));
    return (sum(same) + 0.5) / (same.length + 1);
  });
  const keys = [...new Set(then[kind].map((q) => q.key))];
  const at = keys.map((k) => then[kind].flatMap((q, i) => (q.key === k ? [i] : [])));
  const boot = (stat) => bootstrap(keys.length, (index) => stat(index.flatMap((i) => at[i])));
  const final = train(then[kind], y2);
  next[kind] = {
    questions: y2.length,
    boards: keys.length,
    train: [start, middle],
    test: [middle, today],
    yes: sum(y2),
    expected: sum(p),
    brier: brier(y2, p),
    brier_base: brier(y2, rate),
    skill: boot((i) => brierSkill(pick(y2, i), pick(p, i), pick(rate, i))),
    auc: boot((i) => auc(pick(y2, i), pick(p, i))),
    auc_base: auc(y2, rate),
    bins: reliability(y2, p, kind === 'any' ? 4 : 8),
    fit: final.fit,
    lambda: final.lambda,
    // Each forecast is sealed beside the figure it has to beat: how often that
    // question came true across every board in the last 30 days.
    forecasts: forecast(final.fit, now[kind]).map((p, i) => {
      const { key, family } = now[kind][i];
      const same = then[kind].flatMap((z, j) => (z.family === family ? [y2[j]] : []));
      return { key, family, p, base: (sum(same) + 0.5) / (same.length + 1) };
    }),
  };
}

// ---- The old rules, scored on what happened after they were published
const PUBLISHED = '2026-10-22'; // merged 23:48:56 UTC, so counting starts on the 23rd
const claims = rounds.early.flatMap((r) => [...new Set(oldRoles(r).map((o) => o.family))].map((family) => ({ id: r.id, key: r.key, family })));
const checkable = claims.filter((c) => boards[c.key]?.postings.length);
const hit = (c) => boards[c.key].postings.some((p) => p.family === c.family && p.posted > PUBLISHED);
const open = (c) => boards[c.key].postings.some((p) => p.family === c.family);
const boardKeys = [...new Set(checkable.map((c) => c.key))];
const picks = boardKeys.map((k) => [...new Set(checkable.filter((c) => c.key === k).map((c) => c.family))]);
// The fair rival: name the same number of families for each company, always the
// ones most common at the *other* companies.
const rival = boardKeys.map((k, i) => {
  const count = Object.fromEntries(FAMILIES.map((f) => [f, sum(boardKeys.filter((o) => o !== k).map((o) => Number(hit({ key: o, family: f }))))]));
  return [...FAMILIES].sort((a, b) => count[b] - count[a]).slice(0, picks[i].length);
});
const hits = (lists, i) => lists[i].filter((family) => hit({ key: boardKeys[i], family })).length;
const share = (lists) => (index) => sum(index.map((i) => hits(lists, i))) / sum(index.map((i) => lists[i].length));
const byFamily = FAMILIES.map((family) => ({
  family,
  claimed: picks.filter((p) => p.includes(family)).length,
  hit: boardKeys.filter((k, i) => picks[i].includes(family) && hit({ key: k, family })).length,
  actual: boardKeys.filter((k) => hit({ key: k, family })).length,
}));
const all = boardKeys.map((_, i) => i);
const grid = boardKeys.map((k, i) => ({
  key: k,
  named: picks[i],
  rival: rival[i],
  opened: FAMILIES.filter((family) => hit({ key: k, family })),
}));

// ---- Do shared backers say anything once size is known?
const backers = (r) => r.investors.map((v) => v.toLowerCase());
const everyone = [...early, ...other];
const shares = early.map((r) => Number(everyone.some((o) => o.key !== r.key && hiring(o) && backers(o).some((b) => backers(r).includes(b)))));
const withBacker = small.map((row, i) => [...row, shares[i]]);
const backerFit = fitLogistic(withBacker, y, chooseLambda(withBacker, y, seeded(154)));
const backerModel = nestedForecasts(withBacker, y, { repeats: 10 });

// ---- How long after the round are the openings that are still up?
const dated = everyone.filter((r) => boards[r.key]?.postings.length);
const gaps = dated.flatMap((r) => boards[r.key].postings.filter((p) => p.posted).map((p) => ageInDays(r, p.posted)));
const quantile = (list, q) => [...list].sort((a, b) => a - b)[Math.floor(q * (list.length - 1))];
const confidence = early.map(oldConfidence);

const model = {
  backers: {
    sharing: sum(shares), sharing_hiring: sum(shares.map((v, i) => v * y[i])), rest: n - sum(shares), rest_hiring: sum(shares.map((v, i) => (1 - v) * y[i])),
    weight: backerFit.weights[2], se: backerFit.se[2], auc: auc(y, backerModel.model),
  },
  lag: { openings: gaps.length, before: gaps.filter((g) => g < 0).length, median: quantile(gaps, 0.5), q1: quantile(gaps, 0.25), q3: quantile(gaps, 0.75) },
  built_from: { boards_taken: taken, rounds_commit: rounds.source.commit },
  who: {
    n, hiring: sum(y), own_page: own.filter((o) => earlyKeys.has(o.key) && !boards[o.key]?.postings.length).length,
    full: { inputs: FEATURES.map((f, j) => ({ ...f, weight: fullFit.weights[j], se: fullFit.se[j] })), ...score(full.model, full.base) },
    lean: { ...score(lean.model, lean.base), bins: reliability(y, lean.model, 5), top10: precisionAt(y, lean.model, 10), top20: precisionAt(y, lean.model, 20), lambda, fit, median },
    size_only_auc: bootstrap(n, (i) => auc(pick(y, i), pick(bySize, i))),
    bands: [...bands.map(([lo, hi, label]) => band(label, early.filter((r) => r.amount_usd !== null && r.amount_usd >= lo && r.amount_usd < hi))), band('Not disclosed', early.filter((r) => r.amount_usd === null))],
    elsewhere: { n: other.length, hiring: sum(oy), expected: sum(op), auc: bootstrap(other.length, (i) => auc(pick(oy, i), pick(op, i))) },
    p: Object.fromEntries(early.map((r, i) => [r.key, lean.model[i]])),
  },
  next,
  old: {
    published: '2026-10-22T23:48:56Z', commit: '1fd90a449d4b2c899f164bf4047d0648e945762b',
    claims: claims.length, checkable: checkable.length, boards: boardKeys.length,
    named: sum(picks.map((p) => p.length)), hits: sum(all.map((i) => hits(picks, i))), still_open: checkable.filter(open).length,
    precision: bootstrap(boardKeys.length, share(picks)),
    rival_hits: sum(all.map((i) => hits(rival, i))), rival: bootstrap(boardKeys.length, share(rival)),
    gap: bootstrap(boardKeys.length, (i) => share(picks)(i) - share(rival)(i)),
    recall: { hit: sum(byFamily.map((f) => f.hit)), of: sum(byFamily.map((f) => f.actual)) },
    by_family: byFamily,
    grid,
    confidence_auc: bootstrap(n, (i) => auc(pick(y, i), pick(confidence, i))),
  },
};
// The forecasts themselves go to their own file: the page reads the sealed copy.
const forecasts = [...next.any.forecasts, ...next.family.forecasts];
delete next.any.forecasts;
delete next.family.forecasts;
writeFileSync(new URL('../data/next-forecasts.json', import.meta.url), `${JSON.stringify(round4(forecasts))}\n`);
writeFileSync(new URL('../src/data/model.json', import.meta.url), `${JSON.stringify(round4(model), null, 1)}\n`);

const show = (i) => `${i.value.toFixed(3)} [${i.low.toFixed(3)}, ${i.high.toFixed(3)}]`;
console.log(`who     ${model.who.hiring}/${n} on a board, ${model.who.own_page} more on their own page`);
console.log(`        7 inputs  AUC ${show(model.who.full.auc)}  skill ${show(model.who.full.skill)}`);
console.log(`        2 inputs  AUC ${show(model.who.lean.auc)}  skill ${show(model.who.lean.skill)}`);
console.log(`        size only AUC ${show(model.who.size_only_auc)}`);
console.log(`        other rounds: ${model.who.elsewhere.hiring} hiring, ${model.who.elsewhere.expected.toFixed(1)} expected, AUC ${show(model.who.elsewhere.auc)}`);
for (const k of ['any', 'family']) console.log(`next    ${k.padEnd(6)} ${next[k].yes}/${next[k].questions} yes, ${next[k].expected.toFixed(1)} expected, AUC ${show(next[k].auc)}  skill ${show(next[k].skill)}`);
console.log(`old     ${model.old.hits}/${model.old.named} named families opened after publication, ${show(model.old.precision)}; rival ${model.old.rival_hits}, ${show(model.old.rival)}; gap ${show(model.old.gap)}`);
console.log(`        recall ${model.old.recall.hit}/${model.old.recall.of}; confidence AUC ${show(model.old.confidence_auc)}`);
