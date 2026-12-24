import { readFileSync } from 'node:fs';

export function tsv(name) {
  const [head, ...rows] = readFileSync(new URL(`../../data/${name}.tsv`, import.meta.url), 'utf8').trimEnd().split('\n').map((l) => l.split('\t'));
  return rows.map((r) => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ''])));
}
export const json = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
