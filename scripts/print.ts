// Just enough of `document` to run src/ui while building, and print what it made as HTML.
const safe = (text: string) => text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);

class Printed {
  tag: string;
  data: string;
  childNodes: Printed[] = [];
  private attributes = new Map<string, string>();

  constructor(tag: string, data = '') {
    this.tag = tag;
    this.data = data;
  }
  append(...children: Array<Printed | string>) {
    this.childNodes.push(...children.map((child) => (typeof child === 'string' ? new Printed('', child) : child)));
  }
  replaceChildren(...children: Printed[]) {
    this.childNodes = children;
  }
  insertBefore(child: Printed, next: Printed | null) {
    this.childNodes = this.childNodes.filter((other) => other !== child);
    this.childNodes.splice(next ? this.childNodes.indexOf(next) : this.childNodes.length, 0, child);
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  cloneNode() {
    return new Printed(this.tag);
  }
  isEqualNode() {
    return false;
  }
  addEventListener() {}
  toString(): string {
    if (!this.tag) return safe(this.data);
    const open = `<${this.tag}${[...this.attributes].map(([name, value]) => ` ${name}="${safe(value)}"`).join('')}>`;
    return this.tag === 'input' ? open : `${open}${this.childNodes.join('')}</${this.tag}>`;
  }
}

Object.assign(globalThis, {
  document: {
    activeElement: null,
    createElement: (tag: string) => new Printed(tag),
    createElementNS: (_: string, tag: string) => new Printed(tag),
    createTextNode: (text: string) => new Printed('', text),
  },
});
