export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Ask {
  id: string;
  x: number;
  y: number;
  reach: number; // half the width of the mark itself
  w: number;
  h: number;
}
const touch = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Places as many labels as fit without touching each other or a mark, most
// important first. A label that finds no room is left out, never stacked.
export function placeLabels(asks: Ask[], marks: Box[], bounds: Box): Map<string, Box> {
  const placed = new Map<string, Box>();
  const taken = [...marks];
  for (const { id, x, y, reach, w, h } of asks) {
    const spots: Array<[number, number]> = [
      [x + reach + 5, y - h / 2],
      [x - reach - 5 - w, y - h / 2],
      [x - w / 2, y - h - 7],
      [x - w / 2, y + 7],
      [x + 5, y - h - 6],
      [x - w - 5, y - h - 6],
      [x + 5, y + 6],
      [x - w - 5, y + 6],
    ];
    for (const [bx, by] of spots) {
      const box = { x: bx, y: by, w, h };
      if (box.x < bounds.x || box.y < bounds.y || box.x + w > bounds.x + bounds.w || box.y + h > bounds.y + bounds.h) continue;
      if (taken.some((t) => touch(box, t))) continue;
      placed.set(id, box);
      taken.push(box);
      break;
    }
  }
  return placed;
}
