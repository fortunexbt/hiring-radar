// The little this page needs on top of the DOM. The build runs the same code against a small
// stand-in for `document` (scripts/print.ts), which is how the first paint gets into the HTML.
type Value = string | number | boolean | null | undefined;
type Attributes = Record<string, Value>;
export type Child = Node | string | number | false | null | undefined;

const SVG = 'http://www.w3.org/2000/svg';
const there = (children: Child[]) => children.filter((c) => c !== false && c !== null && c !== undefined).map((c) => (typeof c === 'number' ? String(c) : c));

// Writes only what changed. False, null and undefined mean the attribute isn't there.
export function set<T extends Element>(node: T, attributes: Attributes): T {
  for (const [name, value] of Object.entries(attributes)) {
    const text = value === true ? '' : String(value);
    if (value === false || value === null || value === undefined) node.removeAttribute(name);
    else if (node.getAttribute(name) !== text) node.setAttribute(name, text);
  }
  return node;
}

// Text goes in as text nodes, never as markup.
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Attributes = {}, ...children: Child[]) {
  const node = set(document.createElement(tag), attributes);
  node.append(...there(children));
  return node;
}

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Attributes = {}, ...children: Child[]) {
  const node = set(document.createElementNS(SVG, tag), attributes);
  node.append(...there(children));
  return node;
}

export function button(attributes: Attributes, onClick: () => void, ...children: Child[]) {
  const node = el('button', attributes, ...children);
  node.addEventListener('click', onClick);
  return node;
}

// A link that leaves the site.
export const out = (href: string, ...children: Child[]) => el('a', { href, target: '_blank', rel: 'noreferrer' }, ...children);

// New words in a node. Left alone when they are the same, so nothing is announced or drawn twice.
export function say(node: Element, ...children: Child[]) {
  const next = node.cloneNode(false) as Element;
  next.append(...there(children));
  if (!node.isEqualNode(next)) node.replaceChildren(...next.childNodes);
}

// Makes `children` the children of a node. What stays is not touched unless it has to move, so
// focus, scrolling and animations carry on.
export function arrange(node: Element, children: Array<Node | false | null | undefined>) {
  const focused = document.activeElement;
  const wanted = there(children) as ChildNode[];
  const keep = new Set(wanted);
  for (const child of [...node.childNodes]) if (!keep.has(child)) child.remove();
  for (const [i, child] of wanted.entries()) if (node.childNodes[i] !== child) node.insertBefore(child, node.childNodes[i] ?? null);
  if (focused !== document.activeElement && focused instanceof HTMLElement && focused.isConnected) focused.focus({ preventScroll: true });
}

// One node per item, kept for as long as its key is on the list.
export function rows<T, R extends { node: Element }>(keyOf: (item: T) => string, make: (item: T) => R) {
  let live = new Map<string, R>();
  return (items: readonly T[], update?: (row: R, item: T) => void) => {
    const next = new Map<string, R>();
    for (const item of items) {
      let key = keyOf(item);
      while (next.has(key)) key += ' '; // a board can list the same job twice
      const row = live.get(key) ?? make(item);
      update?.(row, item);
      next.set(key, row);
    }
    live = next;
    return [...next.values()].map((row) => row.node);
  };
}

// Works something out again only when what it came from is a different thing.
export function remember<A extends unknown[], T>(work: (...from: A) => T) {
  let last: { from: A; value: T } | null = null;
  return (...from: A): T => {
    if (!last || from.some((v, i) => v !== last!.from[i])) last = { from, value: work(...from) };
    return last.value;
  };
}
