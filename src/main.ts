import { hiringRadar } from './ui/app.ts';
import { readPlace } from './ui/view.ts';

// The last visit, kept in this browser only. A page left open all day counts from when it was opened.
const KEY = 'hiring-radar-seen';
let since = '';
try {
  since = localStorage.getItem(KEY) ?? '';
  localStorage.setItem(KEY, new Date().toISOString());
} catch {
  // Private windows may refuse. Then nothing is marked as new to this reader.
}

// The build has already printed this page. The live one takes its place, along with the focus
// and anything typed into the search box before this script arrived.
const root = document.querySelector('#root')!;
const controls = () => [...root.querySelectorAll<HTMLElement>('a, button, input, select')];
const focused = document.activeElement;
const at = controls().indexOf(focused as HTMLElement);
const place = readPlace(location.pathname, location.search);
if (focused instanceof HTMLInputElement && focused.type === 'search') place.filters.q = focused.value;

const app = hiringRadar(place, since, Date.now);
root.replaceChildren(app.node);
app.follow();
app.show();
controls()[at]?.focus({ preventScroll: true });
