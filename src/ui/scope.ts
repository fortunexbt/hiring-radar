import { placeLabels, type Ask, type Box } from '../engine/labels.ts';
import { echoWidth, isNarrow, NARROW, project, scopeFan, WIDE, type Fan } from '../engine/plot.ts';
import { ringEdges } from '../engine/rings.ts';
import { Phosphor, type Echo } from '../scope/phosphor.ts';
import { sharedBackers, slices, spots } from './data.ts';
import { arrange, el, remember, rows as keyed, say, set, svg } from './dom.ts';
import type { Row } from './view.ts';

// B612 averages a little over half an em per letter.
const wide = (text: string, size: number) => text.length * size * 0.565 + 4;

const SHORT: Record<string, string> = {
  'Games and consumer': 'Games', 'Prediction and betting': 'Bets', Trading: 'Trading', 'Lending and yield': 'Loans', Payments: 'Pay',
  'Tokenised assets': 'Token', Infrastructure: 'Infra', AI: 'AI',
};

interface Mark {
  row: Row;
  x: number;
  y: number;
  radius: number;
  angle: number;
  n: number; // openings the echo stands for
  wide: number; // pixels
  power: number; // 0 to 1, brighter for a newer opening
}

function layout(w: number, h: number, rows: Row[]) {
  const narrow = isNarrow(w);
  const fan = scopeFan(w, h);
  const at = narrow ? spots.narrow : spots.wide;
  const marks = rows.map((row): Mark => {
    const [r, a] = at[row.c.key];
    return { row, ...project(fan, { r, a }), n: row.jobs.length, power: 1 - r, wide: echoWidth(row.jobs.length, narrow) };
  });
  return { w, h, narrow, fan, marks, size: narrow ? 11 : 12.5 };
}
type Plan = ReturnType<typeof layout>;

// Ring names run along the left edge, just inside it.
function ages(fan: Fan, narrow: boolean) {
  const turn = (-fan.half * 180) / Math.PI;
  return ringEdges.map((m) => {
    const p = project(fan, { r: (m.from + m.to) / 2, a: -1 });
    const name = narrow ? m.short : m.name;
    const long = wide(name, narrow ? 11 : 12.5) + 6;
    const [bw, bh] = [long * Math.cos(fan.half), long * Math.sin(fan.half)];
    return { name, x: p.x, y: p.y, turn, box: { x: p.x, y: p.y - bh - 6, w: bw, h: bh + 10 } };
  });
}

function arc(fan: Fan, radius: number, from: number, to: number) {
  const p = (a: number) => `${(fan.cx + radius * Math.sin(a)).toFixed(1)} ${(fan.cy - radius * Math.cos(a)).toFixed(1)}`;
  return `M${p(from)}A${radius.toFixed(1)} ${radius.toFixed(1)} 0 0 1 ${p(to)}`;
}

const rings = ({ fan }: Plan) => [
  ...ringEdges.map((m) => svg('path', { d: arc(fan, fan.near + m.to * (fan.far - fan.near), -fan.half, fan.half) })),
  svg('path', { d: arc(fan, fan.near, -fan.half, fan.half) }),
  ...slices.slice(1).map((s) => {
    const a = s.from * fan.half;
    return svg('line', { x1: fan.cx + fan.near * Math.sin(a), y1: fan.cy - fan.near * Math.cos(a), x2: fan.cx + fan.far * Math.sin(a), y2: fan.cy - fan.far * Math.cos(a) });
  }),
];

const scale = ({ w, fan, narrow }: Plan) => [
  ...ages(fan, narrow).map((m) => svg('text', { x: m.x, y: m.y, dx: 6, dy: 4, transform: `rotate(${m.turn} ${m.x} ${m.y})` }, m.name)),
  ...slices.map((s) => {
    const mid = (s.from + s.to) / 2;
    const p = project(fan, { r: 1, a: mid });
    const room = (s.to - s.from) * fan.half * fan.far;
    const name = room > wide(s.sector, 12) ? s.sector : narrow ? SHORT[s.sector] : s.sector.split(' ')[0];
    // The outer labels lean past the rim, so slide them along it to stay on
    // screen, and leave out a name that would run into its neighbour.
    const lean = mid * fan.half;
    const across = p.x + 9 * Math.sin(lean);
    const reach = (wide(name, narrow ? 11 : 12) / 2 + 3) * Math.cos(lean) + 11 * Math.abs(Math.sin(lean));
    const slide = (Math.max(0, reach - across) - Math.max(0, across + reach - w)) / Math.cos(lean);
    if (room < wide(name, narrow ? 11 : 12) + 2 * Math.abs(slide) - 8) return null;
    return svg('text', { x: p.x + slide, y: p.y - 9, 'text-anchor': 'middle', transform: `rotate(${(mid * fan.half * 180) / Math.PI} ${p.x} ${p.y})` }, name);
  }),
];

function labelsFor({ w, h, narrow, fan, marks, size }: Plan, chosen: Mark | undefined) {
  const half = (m: Mark) => m.wide / 2;
  const asks = [...marks].sort((a, b) => Number(b === chosen) - Number(a === chosen) || b.n * (0.3 + b.power) - a.n * (0.3 + a.power)).map((m): Ask => ({
    id: m.row.c.key, x: m.x, y: m.y, reach: half(m), w: Math.max(wide(m.row.c.name, size), narrow ? 0 : wide(`${m.n} open`, size - 1)), h: narrow ? size + 2 : size * 2 + 5,
  }));
  const boxes = marks.map((m): Box => {
    const [bw, bh] = [half(m) * Math.cos(m.angle) + 1, half(m) * Math.abs(Math.sin(m.angle)) + 4];
    return { x: m.x - bw, y: m.y - bh, w: bw * 2, h: bh * 2 };
  });
  boxes.push(...ages(fan, narrow).map((m) => m.box));
  // The kinds of company are written along the rim.
  boxes.push(...slices.map((s): Box => {
    const p = project(fan, { r: 1, a: (s.from + s.to) / 2 });
    const long = Math.min((s.to - s.from) * fan.half * fan.far, narrow ? 62 : 110);
    const [bw, bh] = [long * Math.cos(p.angle), long * Math.abs(Math.sin(p.angle)) + 22];
    return { x: p.x - bw / 2, y: p.y - 8 - bh / 2 - 4, w: bw, h: bh };
  }));
  return placeLabels(asks, boxes, { x: 4, y: 4, w: w - 8, h: h - 8 });
}

function linksFrom(chosen: Mark | undefined, marks: Mark[]) {
  if (!chosen) return [];
  const others = new Set(sharedBackers(chosen.row.c).filter((l) => l.others.length <= 12).flatMap((l) => l.others.map((o) => o.key)));
  return marks.filter((m) => others.has(m.row.c.key)).map((m) => svg('line', { x1: chosen.x, y1: chosen.y, x2: m.x, y2: m.y }));
}

function pointer(m: Mark, w: number) {
  const company = m.row.c.name;
  const fact = `${m.n} open`;
  const width = Math.max(wide(company, 14), wide(fact, 12)) + 18;
  const x = Math.min(w - width - 6, Math.max(6, m.x - width / 2));
  const y = m.y > 90 ? m.y - 58 : m.y + 16;
  return svg('g', { class: 'pointed' },
    svg('circle', { cx: m.x, cy: m.y, r: m.wide / 2 + 7 }),
    svg('rect', { x, y, width, height: 42, rx: 3 }),
    svg('text', { x: x + 9, y: y + 17, 'font-size': 14, 'font-weight': 700 }, company),
    svg('text', { x: x + 9, y: y + 33, 'font-size': 12 }, fact),
  );
}

/** Companies in `fresh` have posted since the reader's last visit. */
export interface View { rows: Row[]; selected: string | null; fresh: Set<string> }

// The whole chart as a drawing. The tube takes over its rings and echoes when it runs.
function face() {
  const layer = (name: string) => svg('g', { class: name });
  const [ringLayer, scaleLayer, links, echoes, circles, names] = ['rings', 'scale', 'links', 'echoes', 'proved', 'names'].map(layer);
  const node = svg('svg', { 'aria-hidden': 'true' });
  const named = keyed((m: Mark) => m.row.c.key, (m) => {
    const name = document.createTextNode(m.row.c.name);
    return { node: svg('text', { 'data-id': m.row.c.key }, name), name, open: svg('tspan') };
  });
  // Animated, so each mark keeps its node.
  const circled = keyed((m: Mark) => m.row.c.key, () => ({ node: svg('ellipse', { ry: 12, pathLength: 1 }) }));
  let plan: Plan;
  let chosen: Mark | undefined;
  let texts: Array<{ m: Mark; text: SVGTextElement }> = [];

  return {
    node,
    show(next: Plan, { selected, fresh }: View, lit: boolean, extra = '') {
      const { w, h, narrow, fan, marks, size } = next;
      if (plan?.w !== w || plan.h !== h) {
        set(node, { viewBox: `0 0 ${w} ${h}`, width: extra ? null : w, height: extra ? null : h });
        set(scaleLayer, { 'font-size': size });
        set(names, { 'font-size': size });
        say(ringLayer, ...rings(next));
        say(scaleLayer, ...scale(next));
      }
      set(node, { class: ['face', narrow && 'is-narrow', lit && 'is-lit', extra].filter(Boolean).join(' ') });
      if (plan !== next) {
        say(echoes, ...marks.map((m) => {
          const half = m.wide / 2 / m.radius;
          return svg('path', { d: arc(fan, m.radius, m.angle - half, m.angle + half), style: `opacity:${(0.35 + 0.65 * m.power).toFixed(2)}` });
        }));
      }
      plan = next;
      chosen = marks.find((m) => m.row.c.key === selected);
      const labels = labelsFor(next, chosen);

      say(links, ...linksFrom(chosen, marks));
      arrange(circles, circled(marks.filter((m) => fresh.has(m.row.c.key)), (circle, m) => set(circle.node, { cx: m.x, cy: m.y, rx: m.wide / 2 + 9, transform: `rotate(-7 ${m.x} ${m.y})` })));
      texts = [];
      arrange(names, named(marks.filter((m) => labels.has(m.row.c.key)), ({ node: text, name, open }, m) => {
        const { x, y } = labels.get(m.row.c.key)!;
        set(text, { x: x + 2, y: y + size });
        set(open, { x: x + 2, dy: size + 1.5, 'font-size': size - 1 });
        say(open, `${m.n} open`);
        arrange(text, [name, !narrow && open]);
        texts.push({ m, text });
      }));
    },
    point(id: string | null) {
      const pointed = plan.marks.find((m) => m.row.c.key === id);
      for (const { m, text } of texts) set(text, { class: m === pointed ? 'is-pointed' : m === chosen && 'is-chosen' });
      arrange(node, [
        ringLayer, scaleLayer, links, echoes, circles, names,
        chosen && svg('circle', { class: 'ring', cx: chosen.x, cy: chosen.y, r: chosen.wide / 2 + 7 }),
        pointed && pointer(pointed, plan.w),
      ]);
    },
  };
}

export function scope(onSelect: (id: string) => void) {
  const canvas = el('canvas');
  const node = el('div', { class: 'scope', role: 'img' }, canvas);
  const chart = face();
  const plans = remember(layout);
  let view: View;
  let plan: Plan | null = null;
  let size = [0, 0];
  let tube: Phosphor | null = null;
  let hover: string | null = null;

  const point = (id: string | null) => {
    hover = id;
    chart.point(id);
    set(node, { style: id && 'cursor:pointer' });
  };
  const draw = () => {
    const next = plans(size[0], size[1], view.rows);
    chart.show(next, view, !!tube);
    point(hover);
    if (tube && next !== plan) {
      const { w, h, fan, narrow, marks } = next;
      if (plan?.w !== w || plan.h !== h) tube.resize(w, h, fan, [fan.near, ...ringEdges.map((m) => fan.near + m.to * (fan.far - fan.near))], [-1, ...slices.map((s) => s.to)].map((a) => a * fan.half));
      tube.setEchoes(marks.map((m): Echo => ({ x: m.radius, angle: m.angle, span: m.wide, depth: narrow ? 3.2 : 4, power: 0.3 + 0.7 * m.power })));
      tube.start();
    }
    plan = next;
    const chosen = plan.marks.find((m) => m.row.c.key === view.selected);
    tube?.setFocus(chosen ? [chosen.x, chosen.y] : null);
  };

  // The nearest mark wins, within a thumb's width, so small echoes are easy.
  const nearest = ({ clientX, clientY, pointerType }: PointerEvent) => {
    // A name belongs to its echo. Tested by box, because WebKit only counts a
    // hit on SVG text when it lands on the ink.
    for (const text of node.querySelectorAll<SVGTextElement>('[data-id]')) {
      const b = text.getBoundingClientRect();
      if (clientX >= b.left && clientX <= b.right && clientY >= b.top && clientY <= b.bottom) return text.dataset.id!;
    }
    const rect = node.getBoundingClientRect();
    const [x, y] = [clientX - rect.left, clientY - rect.top];
    let best: string | null = null;
    let reach = pointerType === 'touch' ? 30 : 24;
    for (const m of plan?.marks ?? []) {
      const d = Math.hypot(Math.max(0, Math.abs(m.x - x) - m.wide / 2), m.y - y);
      if (d < reach) [best, reach] = [m.row.c.key, d];
    }
    return best;
  };
  const move = (id: string | null) => id !== hover && point(id);
  node.addEventListener('pointermove', (ev) => ev.pointerType !== 'touch' && move(nearest(ev)));
  node.addEventListener('pointerleave', () => move(null));
  node.addEventListener('click', (ev) => {
    const id = nearest(ev as PointerEvent);
    if (id) onSelect(id);
  });

  const describe = () => set(node, { 'aria-label': `Radar of ${view.rows.length} crypto companies with openings. The nearer one is, the more recently it posted. Direction is what the company does. The list beside it holds the same companies.` });
  let watch: ResizeObserver | null = null;
  return {
    node,
    show(next: View) {
      view = next;
      describe();
      if (watch) draw();
    },
    // From here on the scope is on screen and has a size.
    start() {
      try {
        tube = new Phosphor(canvas, matchMedia('(prefers-reduced-motion: reduce)').matches);
        canvas.addEventListener('webglcontextlost', () => {
          if (!tube) return;
          tube.destroy();
          tube = null; // the drawn chart takes over again
          draw();
        });
        if (new URLSearchParams(location.search).has('frames')) Object.assign(window, { tube });
      } catch {
        // The drawn chart is the whole chart.
      }
      node.append(chart.node);
      size = [node.clientWidth, node.clientHeight];
      draw();
      watch = new ResizeObserver(() => {
        const { clientWidth: w, clientHeight: h } = node;
        if (w === size[0] && h === size[1]) return;
        size = [w, h];
        draw();
      });
      watch.observe(node);
    },
    stop() {
      watch?.disconnect();
      tube?.destroy();
      tube = null;
    },
    // For the page as it is printed: nobody knows the size yet, so both charts go in and CSS picks one.
    print() {
      for (const [{ w, h }, name] of [[WIDE, 'first-wide'], [NARROW, 'first-narrow']] as const) {
        const printed = face();
        printed.show(layout(w, h, view.rows), view, false, name);
        printed.point(null);
        node.append(printed.node);
      }
    },
  };
}
