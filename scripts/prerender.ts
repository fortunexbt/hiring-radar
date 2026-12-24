// Writes the finished first paint into every page, so the list is on screen before any script runs and
// search engines can read it. Also the feeds and the site map. src/main.ts then puts the live page in its place.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import './print.ts';
import { FAMILIES } from '../src/engine/functions.ts';
import { printed, summary, titleOf } from '../src/ui/app.ts';
import { BASE, HOME } from '../src/ui/base.ts';
import { hiring, readAt } from '../src/ui/data.ts';
import { feed, feeds } from './feeds.ts';
import { NONE, writePlace, type Place } from '../src/ui/view.ts';

const dist = new URL('../dist/', import.meta.url);
const shell = readFileSync(new URL('index.html', dist), 'utf8');
const style = shell.match(/href="([^"]+\.css)"/)![1].replace(BASE, '.');
const css = readFileSync(new URL(style, dist), 'utf8');
const preload = [...css.matchAll(/url\(([^)]+\.woff2)\)/g)].map(([, font]) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="${font}" />`).join('');
const safe = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const now = Date.parse(readAt);

const at = (part: Partial<Place>): Place => ({ page: 'radar', list: 'jobs', selected: null, filters: NONE, ...part });
const places: Place[] = [
  at({}), at({ list: 'companies' }), at({ page: 'record' }), at({ page: 'data' }), at({ filters: { ...NONE, remote: true } }),
  ...FAMILIES.map((work) => at({ filters: { ...NONE, work } })),
  ...hiring.map((c) => at({ selected: c.key })),
];
const write = (path: string, text: string) => {
  const out = new URL(`.${path}`, dist);
  mkdirSync(new URL('.', out), { recursive: true });
  writeFileSync(out, text);
};
const addresses: string[] = [];
for (const place of places) {
  const path = writePlace(place).slice(BASE.length);
  const [title, about, address] = [safe(titleOf(place)), safe(summary(place)), `${HOME}${BASE}${path}`];
  write(`${path}index.html`, shell
    .replace('<!--app-->', () => printed(place, now))
    .replace('<link rel="icon"', `${preload}<link rel="canonical" href="${address}" /><link rel="icon"`)
    .replace(/<title>.*?<\/title>/, () => `<title>${title}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, (_, tag) => tag + about)
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, tag) => tag + title)
    .replace(/(<meta property="og:description" content=")[^"]*/, (_, tag) => tag + about)
    .replace('<meta property="og:type"', () => `<meta property="og:url" content="${address}" /><meta property="og:type"`));
  addresses.push(address);
}
// Any other address gets the list: a filtered view, or a company that has nothing open today.
copyFileSync(new URL('index.html', dist), new URL('404.html', dist));
for (const { name, filters } of feeds) write(`/feeds/${name}.xml`, feed(name, filters));
write('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${addresses.map((a) => `<url><loc>${a}</loc><lastmod>${readAt}</lastmod></url>`).join('')}</urlset>\n`);
const state = new URL('../state.json', import.meta.url);
if (existsSync(state)) copyFileSync(state, new URL('state.json', dist));
console.log(`${places.length} pages, ${feeds.length} feeds`);
