// Solves A x = b for a symmetric positive definite A by Cholesky, and returns
// the inverse too, because the inverse Hessian is the coefficient covariance.
export function choleskySolve(a: number[][], b: number[]): { x: number[]; inverse: number[][] } {
  const n = b.length;
  const l = a.map(() => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = a[i][j];
      for (let k = 0; k < j; k++) sum -= l[i][k] * l[j][k];
      if (i === j) {
        if (sum <= 0) throw new Error('Matrix is not positive definite');
        l[i][i] = Math.sqrt(sum);
      } else l[i][j] = sum / l[j][j];
    }
  }
  const solve = (rhs: number[]) => {
    const y = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      let sum = rhs[i];
      for (let k = 0; k < i; k++) sum -= l[i][k] * y[k];
      y[i] = sum / l[i][i];
    }
    const x = new Array<number>(n);
    for (let i = n - 1; i >= 0; i--) {
      let sum = y[i];
      for (let k = i + 1; k < n; k++) sum -= l[k][i] * x[k];
      x[i] = sum / l[i][i];
    }
    return x;
  };
  const inverse = a.map((_, i) => solve(a.map((_, j) => (i === j ? 1 : 0))));
  return { x: solve(b), inverse };
}
