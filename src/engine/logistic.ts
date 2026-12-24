import { choleskySolve } from './linalg.ts';

export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export interface LogisticFit {
  intercept: number;
  weights: number[]; // on standardised inputs
  mean: number[];
  sd: number[];
  se: number[]; // of `weights`, from the penalised information matrix
}

// Logistic regression with an L2 penalty on the weights (never the intercept),
// fitted by Newton's method on standardised inputs. With 150 rows and a handful
// of inputs, the penalty is what keeps the fit from memorising companies.
export function fitLogistic(x: number[][], y: number[], lambda: number): LogisticFit {
  const n = x.length;
  const p = x[0]?.length ?? 0;
  const mean = Array.from({ length: p }, (_, j) => x.reduce((s, r) => s + r[j], 0) / n);
  const sd = mean.map((m, j) => Math.sqrt(x.reduce((s, r) => s + (r[j] - m) ** 2, 0) / n) || 1);
  const z = x.map((r) => [1, ...r.map((v, j) => (v - mean[j]) / sd[j])]);
  let beta = new Array<number>(p + 1).fill(0);
  let inverse: number[][] = [];
  for (let step = 0; step < 50; step++) {
    const grad = beta.map((b, j) => (j ? -lambda * b : 0));
    const hess = beta.map((_, j) => beta.map((_, k) => (j === k && j ? lambda : 0)));
    for (let i = 0; i < n; i++) {
      const prob = sigmoid(z[i].reduce((s, v, j) => s + v * beta[j], 0));
      const w = Math.max(prob * (1 - prob), 1e-9);
      for (let j = 0; j <= p; j++) {
        grad[j] += (y[i] - prob) * z[i][j];
        for (let k = 0; k <= p; k++) hess[j][k] += w * z[i][j] * z[i][k];
      }
    }
    const solved = choleskySolve(hess, grad);
    inverse = solved.inverse;
    beta = beta.map((b, j) => b + solved.x[j]);
    if (Math.max(...solved.x.map(Math.abs)) < 1e-9) break;
  }
  return { intercept: beta[0], weights: beta.slice(1), mean, sd, se: inverse.slice(1).map((row, j) => Math.sqrt(row[j + 1])) };
}

// Each input's push on the log-odds, so a prediction can be read as a sum.
export function contributions(fit: LogisticFit, row: number[]): number[] {
  return fit.weights.map((w, j) => (w * (row[j] - fit.mean[j])) / fit.sd[j]);
}

export function predict(fit: LogisticFit, row: number[]): number {
  return sigmoid(contributions(fit, row).reduce((s, v) => s + v, fit.intercept));
}
