// Geometry of the scope: a sector-scan radar whose antenna sits below the
// screen. Distance is time since the newest opening, bearing is what the company does.
export interface Fan {
  cx: number;
  cy: number;
  near: number; // radius of the newest edge
  far: number; // radius of the oldest edge
  half: number; // half the scan angle, radians, 0 is straight up
}

// Largest fan that fits the box, with a near edge a fixed share of the far one.
// The near corners hang below the middle of the near edge, so the height that
// has to fit depends on the angle, and the angle on the height: a few rounds
// settle it.
export function fitFan(x: number, y: number, w: number, h: number, ratio: number): Fan {
  let far = h / (1 - ratio);
  let half = 0;
  for (let i = 0; i < 12; i++) {
    half = Math.asin(Math.min(0.87, w / 2 / far));
    far = Math.max(h / (1 - ratio * Math.cos(half)), w / 2 / 0.87);
  }
  return { cx: x + w / 2, cy: y + far, near: far * ratio, far, half };
}

// Width of an echo in pixels: grows with the square root of the openings, up to a point.
export const echoWidth = (open: number, narrow = false) => (narrow ? Math.min(34, 5 + 2.6 * Math.sqrt(open)) : Math.min(84, 9 + 5.6 * Math.sqrt(open)));

export interface Mark {
  id: string;
  r: number; // 0 near (newest) to 1 far (oldest)
  a: number; // -1 left to 1 right
}

export const project = (fan: Fan, m: Pick<Mark, 'r' | 'a'>) => {
  const radius = fan.near + m.r * (fan.far - fan.near);
  const angle = m.a * fan.half;
  return { x: fan.cx + radius * Math.sin(angle), y: fan.cy - radius * Math.cos(angle), radius, angle };
};

export interface Bearing {
  sector: string;
  from: number;
  to: number;
}

// Each sector gets a slice by the square root of its size, so big sectors get
// more room without starving the small ones.
export function bearings(sectors: Array<[string, number]>): Bearing[] {
  const total = sectors.reduce((s, [, n]) => s + Math.sqrt(n), 0);
  let at = -1;
  return sectors.map(([sector, n]) => {
    const from = at;
    at += (2 * Math.sqrt(n)) / total;
    return { sector, from, to: at };
  });
}

export interface Placed extends Mark {
  sector: string;
  rMin: number;
  rMax: number;
}

// Spreads marks inside their own slice and their own date window until none
// touch. A mark never leaves the dates the source gives it. Works in pixels on
// a reference fan, because a wide echo needs more room than a small cross.
export function spread(items: Array<{ id: string; sector: string; rMin: number; rMax: number; w: number }>, slices: Bearing[], fan: Fan, gap: number): Placed[] {
  const golden = 0.6180339887;
  const deep = fan.far - fan.near;
  const placed = items.map((item, i) => {
    const s = slices.find((b) => b.sector === item.sector) ?? slices[0];
    const u = (i * golden) % 1;
    const v = (i * golden * golden + 0.37) % 1;
    return { ...item, s, a: s.from + (0.1 + 0.8 * u) * (s.to - s.from), r: item.rMin + v * (item.rMax - item.rMin) };
  });
  const across = (r: number) => (fan.near + r * deep) * fan.half; // pixels per unit of bearing
  for (let step = 0; step < 900; step++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const p = placed[i];
        const q = placed[j];
        const wide = across((p.r + q.r) / 2);
        const reach = (p.w + q.w) / 2 + gap * 0.6;
        const dr = ((p.r - q.r) * deep) / gap;
        const da = ((p.a - q.a) * wide) / reach;
        const d = Math.hypot(dr, da);
        if (d >= 1) continue;
        moved = true;
        const push = (1 - d) / 2 + 0.01;
        const ur = d > 1e-6 ? dr / d : i % 2 ? 1 : -1;
        const ua = d > 1e-6 ? da / d : 0.5;
        p.r += (ur * push * gap) / deep;
        q.r -= (ur * push * gap) / deep;
        p.a += (ua * push * reach) / wide;
        q.a -= (ua * push * reach) / wide;
        for (const m of [p, q]) {
          m.r = Math.min(m.rMax, Math.max(m.rMin, m.r));
          const pad = Math.min((m.s.to - m.s.from) * 0.45, (m.w / 2 + 3) / across(m.r));
          m.a = Math.min(m.s.to - pad, Math.max(m.s.from + pad, m.a));
        }
      }
    }
    if (!moved) break;
  }
  return placed.map(({ id, sector, rMin, rMax, r, a }) => ({ id, sector, rMin, rMax, r, a }));
}

export const WIDE = { w: 1000, h: 742 };
export const NARROW = { w: 390, h: 290 };
export const isNarrow = (w: number) => w < 600;
export const scopeFan = (w: number, h: number): Fan => (isNarrow(w) ? fitFan(4, 20, w - 8, h - 26, 0.3) : fitFan(10, 32, w - 20, h - 42, 0.2));
