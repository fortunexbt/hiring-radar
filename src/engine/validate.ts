import { fitLogistic, predict } from './logistic.ts';
import { logLoss } from './metrics.ts';
import { seeded, shuffled } from './random.ts';

export const LAMBDAS = [0.3, 1, 3, 10, 30, 100, 300];

// Folds that keep the hiring share level, so no fold is all misses.
export function stratifiedFolds(y: number[], k: number, random: () => number): number[] {
  const fold = new Array<number>(y.length);
  let next = 0;
  for (const cls of [1, 0]) for (const i of shuffled(y.flatMap((v, i) => (v === cls ? [i] : [])), random)) fold[i] = next++ % k;
  return fold;
}

function heldOut(x: number[][], y: number[], lambda: number, fold: number[], k: number): number[] {
  const out = new Array<number>(y.length);
  for (let f = 0; f < k; f++) {
    const train = y.flatMap((_, i) => (fold[i] === f ? [] : [i]));
    const fit = fitLogistic(train.map((i) => x[i]), train.map((i) => y[i]), lambda);
    for (let i = 0; i < y.length; i++) if (fold[i] === f) out[i] = predict(fit, x[i]);
  }
  return out;
}

export function chooseLambda(x: number[][], y: number[], random: () => number, k = 5): number {
  const fold = stratifiedFolds(y, k, random);
  const loss = LAMBDAS.map((l) => logLoss(y, heldOut(x, y, l, fold, k)));
  return LAMBDAS[loss.indexOf(Math.min(...loss))];
}

// Nested cross-validation. Every forecast returned was made by a model that saw
// neither that company nor any penalty choice influenced by it. The baseline is
// scored the same way: the hiring rate of the training folds.
export function nestedForecasts(x: number[][], y: number[], { k = 10, repeats = 20, seed = 154 } = {}) {
  const random = seeded(seed);
  const model = new Array<number>(y.length).fill(0);
  const base = new Array<number>(y.length).fill(0);
  for (let r = 0; r < repeats; r++) {
    const fold = stratifiedFolds(y, k, random);
    for (let f = 0; f < k; f++) {
      const train = y.flatMap((_, i) => (fold[i] === f ? [] : [i]));
      const tx = train.map((i) => x[i]);
      const ty = train.map((i) => y[i]);
      const fit = fitLogistic(tx, ty, chooseLambda(tx, ty, random));
      const rate = ty.reduce((s, v) => s + v, 0) / ty.length;
      y.forEach((_, i) => {
        if (fold[i] !== f) return;
        model[i] += predict(fit, x[i]) / repeats;
        base[i] += rate / repeats;
      });
    }
  }
  return { model, base };
}
