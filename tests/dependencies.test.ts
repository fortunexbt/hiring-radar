// Nothing third-party ships. This fails when a package, or a file from another server, finds a way back in.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { it } from 'node:test';
import { build } from 'vite';

const root = new URL('..', import.meta.url).pathname;

it('has no runtime dependencies', () => {
  const manifest = JSON.parse(readFileSync(`${root}package.json`, 'utf8'));
  for (const kind of ['dependencies', 'optionalDependencies', 'peerDependencies']) assert.equal(manifest[kind], undefined, `package.json has ${kind}`);
});

it('imports nothing but its own files', () => {
  const files = globSync(['index.html', 'src/**/*.{ts,css}', 'scripts/**/*.{ts,mjs}'], { cwd: root });
  assert.ok(files.length > 30);
  for (const file of files) {
    const loaded = [...readFileSync(root + file, 'utf8').matchAll(/(?:^import\b[^'"\n]*|^export\b.* from |^\} from |\bimport\(|\brequire\(|\burl\(|@import |<script[^>]* src=|<link[^>]* href=)["']([^"'\n$]+)["']/gm)].map(([, name]) => name);
    assert.deepEqual(loaded.filter((name) => !/^(\.{1,2}\/|\/(?!\/)|node:)/.test(name) || name.includes('node_modules')), [], file);
  }
});

it('bundles only files from src', async () => {
  const { output } = (await build({ root, logLevel: 'silent', build: { write: false } })) as { output: Array<{ type: string; fileName: string; moduleIds?: string[]; originalFileNames?: string[] }> };
  const sources = output.flatMap((file) => [...(file.moduleIds ?? []), ...(file.originalFileNames ?? [])]).map((id) => relative(root, resolve(root, id.split('?')[0])));
  assert.ok(sources.includes('src/main.ts'));
  assert.deepEqual(sources.filter((source) => source !== 'index.html' && !source.startsWith('src/')), []);
});
