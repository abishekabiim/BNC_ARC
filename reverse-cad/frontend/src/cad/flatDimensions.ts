/**
 * Dimensions and notes for a flat pattern's DXF, drawn as plain lines.
 *
 * Why lines and not DXF TEXT / DIMENSION entities: the CAD program the owner opens the DXF in (ANVIL CAD)
 * skips texts and dimensions unless "Import texts and dimensions" is ticked, and it is not — the NOTES layer of
 * the first DXFs arrived empty. Drawn as polylines (stroke-font numbers, arrowheads, extension lines) they show in
 * every program as they are, on their own layers, which a laser shop switches off.
 *
 * What is dimensioned, as on a flat-pattern drawing:
 *   - the blank's overall length and width;
 *   - every bend line's position from the left edge (lines across) or the bottom edge (lines along);
 *   - every hole's and cut-out's centre from the left and bottom edges, and each hole size (n X ⌀d);
 *   - a note at each bend line - its direction as a symbol, ↑ up or ↓ down, then ∠ the angle and R the
 *     inside radius ("↑ ∠90° R2") - and a title block (name, T, K, flat size, the bends and their key);
 *   - the axis (centre) lines of every hole and cut-out, dash-dot; holes on one line share one axis.
 * Baseline dimensions from the two datum edges: each value is read off one edge, nothing accumulates. Every
 * extension line starts ON what it measures - the bend line's end, the end of the hole's axis line, the blank's
 * own edge - so a dimension can be followed to its feature (the owner: "every line should be complete then only
 * we know which line is from where").
 *
 * History (the owner, 2026-10-22): dimensions were asked for, seen in ANVIL CAD, removed ("no need
 * dimensions and measurements in dxf"), and asked for again the same day "like you done before", with
 * symbols instead of the words UP and DOWN.
 */
import type { FlatPattern } from "./sheetmetal";

export type V2 = [number, number];
export type Polyline = { points: V2[]; closed: boolean };

// ── stroke font: glyphs on a grid 6 high (baseline 0), strokes as point lists ───────────────────────────────
const O: V2[] = [[1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0]];
const GLYPHS: Record<string, { w: number; s: V2[][] }> = {
  " ": { w: 2.5, s: [] },
  "0": { w: 4, s: [O, [[0.6, 1.2], [3.4, 4.8]]] },
  "1": { w: 4, s: [[[1, 5], [2, 6], [2, 0]], [[1, 0], [3, 0]]] },
  "2": { w: 4, s: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [0, 0], [4, 0]]] },
  "3": { w: 4, s: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1.5, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]] },
  "4": { w: 4, s: [[[3, 0], [3, 6], [0, 2], [4, 2]]] },
  "5": { w: 4, s: [[[4, 6], [0, 6], [0, 3.5], [3, 3.5], [4, 2.5], [4, 1], [3, 0], [1, 0], [0, 1]]] },
  "6": { w: 4, s: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2.5], [3, 3.5], [1, 3.5], [0, 2.5]]] },
  "7": { w: 4, s: [[[0, 6], [4, 6], [1.5, 0]]] },
  "8": { w: 4, s: [[[1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3]]] },
  "9": { w: 4, s: [[[0, 1], [1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 3.5], [1, 2.5], [3, 2.5], [4, 3.5]]] },
  ".": { w: 1, s: [[[0.2, 0], [0.8, 0], [0.8, 0.6], [0.2, 0.6], [0.2, 0]]] },
  ",": { w: 1, s: [[[0.8, 0.6], [0.8, 0], [0.2, -1]]] },
  ":": { w: 1, s: [[[0.2, 0.6], [0.8, 0.6], [0.8, 1.2], [0.2, 1.2], [0.2, 0.6]], [[0.2, 3.8], [0.8, 3.8], [0.8, 4.4], [0.2, 4.4], [0.2, 3.8]]] },
  "-": { w: 3, s: [[[0, 3], [3, 3]]] },
  "+": { w: 4, s: [[[0.5, 3], [3.5, 3]], [[2, 1.5], [2, 4.5]]] },
  "=": { w: 4, s: [[[0.5, 2], [3.5, 2]], [[0.5, 4], [3.5, 4]]] },
  "/": { w: 4, s: [[[0, 0], [4, 6]]] },
  "(": { w: 2, s: [[[2, 6], [0.5, 4.5], [0.5, 1.5], [2, 0]]] },
  ")": { w: 2, s: [[[0, 6], [1.5, 4.5], [1.5, 1.5], [0, 0]]] },
  "'": { w: 1, s: [[[0.5, 6], [0.5, 4.5]]] },
  "\"": { w: 2, s: [[[0.3, 6], [0.3, 4.5]], [[1.7, 6], [1.7, 4.5]]] },
  "_": { w: 4, s: [[[0, -0.5], [4, -0.5]]] },
  "°": { w: 2, s: [[[0.6, 6], [1.4, 6], [2, 5.4], [2, 4.6], [1.4, 4], [0.6, 4], [0, 4.6], [0, 5.4], [0.6, 6]]] },
  "⌀": { w: 4.5, s: [[[1.4, 0.8], [3.1, 0.8], [4.3, 2], [4.3, 3.7], [3.1, 4.9], [1.4, 4.9], [0.2, 3.7], [0.2, 2], [1.4, 0.8]], [[0, 0], [4.5, 5.7]]] },
  "×": { w: 3.5, s: [[[0.5, 1], [3, 3.5]], [[0.5, 3.5], [3, 1]]] },
  // the bend direction and the angle, as a drawing writes them
  "↑": { w: 3, s: [[[1.5, 0], [1.5, 6]], [[0, 4.4], [1.5, 6], [3, 4.4]]] },
  "↓": { w: 3, s: [[[1.5, 6], [1.5, 0]], [[0, 1.6], [1.5, 0], [3, 1.6]]] },
  "∠": { w: 4.5, s: [[[4.5, 3.8], [0, 0], [4.5, 0]]] },
  // (the same arrows lying down: in a note turned along a bend line, one of these is the one that points up the page)
  "→": { w: 6, s: [[[0, 3], [6, 3]], [[4.4, 1.5], [6, 3], [4.4, 4.5]]] },
  "←": { w: 6, s: [[[6, 3], [0, 3]], [[1.6, 1.5], [0, 3], [1.6, 4.5]]] },
  "?": { w: 4, s: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [2, 2.5], [2, 1.5]], [[2, 0.4], [2, 0]]] },
  A: { w: 4, s: [[[0, 0], [2, 6], [4, 0]], [[0.8, 2.4], [3.2, 2.4]]] },
  B: { w: 4, s: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [0, 0]]] },
  C: { w: 4, s: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1]]] },
  D: { w: 4, s: [[[0, 0], [0, 6], [2.5, 6], [4, 4.5], [4, 1.5], [2.5, 0], [0, 0]]] },
  E: { w: 4, s: [[[4, 6], [0, 6], [0, 0], [4, 0]], [[0, 3], [3, 3]]] },
  F: { w: 4, s: [[[4, 6], [0, 6], [0, 0]], [[0, 3], [3, 3]]] },
  G: { w: 4, s: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 3], [2.5, 3]]] },
  H: { w: 4, s: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]] },
  I: { w: 2, s: [[[0, 6], [2, 6]], [[1, 6], [1, 0]], [[0, 0], [2, 0]]] },
  J: { w: 4, s: [[[4, 6], [4, 1], [3, 0], [1, 0], [0, 1]]] },
  K: { w: 4, s: [[[0, 0], [0, 6]], [[4, 6], [0, 2]], [[1.4, 3.4], [4, 0]]] },
  L: { w: 4, s: [[[0, 6], [0, 0], [4, 0]]] },
  M: { w: 4.5, s: [[[0, 0], [0, 6], [2.25, 3], [4.5, 6], [4.5, 0]]] },
  N: { w: 4, s: [[[0, 0], [0, 6], [4, 0], [4, 6]]] },
  O: { w: 4, s: [O] },
  P: { w: 4, s: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]]] },
  Q: { w: 4, s: [O, [[2.5, 1.5], [4, 0]]] },
  R: { w: 4, s: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[2, 3], [4, 0]]] },
  S: { w: 4, s: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 4], [1, 3], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]] },
  T: { w: 4, s: [[[0, 6], [4, 6]], [[2, 6], [2, 0]]] },
  U: { w: 4, s: [[[0, 6], [0, 1], [1, 0], [3, 0], [4, 1], [4, 6]]] },
  V: { w: 4, s: [[[0, 6], [2, 0], [4, 6]]] },
  W: { w: 4.5, s: [[[0, 6], [1.1, 0], [2.25, 4], [3.4, 0], [4.5, 6]]] },
  X: { w: 4, s: [[[0, 0], [4, 6]], [[0, 6], [4, 0]]] },
  Y: { w: 4, s: [[[0, 6], [2, 3], [4, 6]], [[2, 3], [2, 0]]] },
  Z: { w: 4, s: [[[0, 6], [4, 6], [0, 0], [4, 0]]] },
};
const GAP = 1.5;
const glyphOf = (ch: string) => GLYPHS[ch] ?? GLYPHS[ch.toUpperCase()] ?? GLYPHS["?"]!;

/** How wide a text is, in mm, at height h. */
export function textWidth(text: string, h: number): number {
  let u = 0;
  for (const ch of text) u += glyphOf(ch).w + GAP;
  return Math.max(0, u - GAP) * (h / 6);
}

/** A text as strokes: from (x, y), turned by angle degrees, aligned left/centre/right on its baseline or middle. */
export function strokeText(text: string, x: number, y: number, h: number,
  opts: { angle?: number; align?: "left" | "center" | "right"; middle?: boolean } = {}): Polyline[] {
  const s = h / 6;
  const w = textWidth(text, h);
  const ox = opts.align === "center" ? -w / 2 : opts.align === "right" ? -w : 0;
  const oy = opts.middle ? -h / 2 : 0;
  const a = ((opts.angle ?? 0) * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
  const out: Polyline[] = [];
  let pen = 0;
  for (const ch of text) {
    const g = glyphOf(ch);
    for (const stroke of g.s) {
      out.push({
        closed: false,
        points: stroke.map(([gx, gy]) => {
          const lx = ox + (pen + gx) * s, ly = oy + gy * s;
          return [x + lx * c - ly * sn, y + lx * sn + ly * c] as V2;
        }),
      });
    }
    pen += g.w + GAP;
  }
  return out;
}

/** The symbol a bend's direction is written with: ↑ up, ↓ down (seen from the flat's top face). */
export const bendSymbol = (direction: "up" | "down"): string => (direction === "up" ? "↑" : "↓");

/**
 * The arrow to write in a note turned by `angle` degrees so that it points up (or down) THE PAGE: a note along a
 * vertical bend line runs up the page, and in it "→" is the arrow that points up. The key under the title is
 * written level, with ↑ and ↓, so the two always agree.
 */
export function pageArrow(direction: "up" | "down", angle: number): string {
  const a = (angle * Math.PI) / 180;
  // up the page, in the note's own axes: (sin a, cos a)
  const lx = Math.sin(a), ly = Math.cos(a), sign = direction === "up" ? 1 : -1;
  if (Math.abs(lx) > Math.abs(ly)) return sign * lx > 0 ? "→" : "←";
  return sign * ly > 0 ? "↑" : "↓";
}

/** A value as a drawing writes it: up to two decimals, no trailing zeros. */
export const mm = (v: number): string => String(Math.round(v * 100) / 100);

/** The dimensions and notes of one flat pattern, in its own coordinates; and how far they reach. */
export function flatDimensions(p: FlatPattern, box: { x0: number; y0: number; x1: number; y1: number }): {
  dims: Polyline[]; notes: Polyline[]; reach: { x0: number; y0: number; x1: number; y1: number };
  /** Axis (centre) lines of the holes and cut-outs: dash-dot, each piece its own two-point line. */
  axes: Polyline[];
  /** Every text drawn, in drawing order (for a summary and the tests). */
  labels: string[];
} {
  const L = box.x1 - box.x0, W = box.y1 - box.y0;
  const h = Math.max(2.5, Math.min(6, Math.max(L, W) / 45));    // text height
  const off = 2.5 * h, step = 2.2 * h;                          // first row from the part, row to row
  const al = 0.9 * h, aw = 0.28 * h;                             // arrowhead
  const dims: Polyline[] = [], notes: Polyline[] = [], labels: string[] = [];
  const say = (t: string) => { labels.push(t); return t; };

  // ── what a text must keep clear of, and what it costs when it does not ─────────────────────────────────
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const boxOf = (pls: Polyline[]): Box => {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const pl of pls) for (const [x, y] of pl.points) { b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y); }
    return b;
  };
  const grow = (b: Box, m: number): Box => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
  const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const crosses = (b: Box, [p0, q0]: [V2, V2]) => {          // a segment through a box (Liang–Barsky)
    let t0 = 0, t1 = 1;
    const dx = q0[0] - p0[0], dy = q0[1] - p0[1];
    const clip = (pp: number, qq: number) => {
      if (Math.abs(pp) < 1e-12) return qq >= 0;
      const r = qq / pp;
      if (pp < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
      return true;
    };
    return clip(-dx, p0[0] - b.x0) && clip(dx, b.x1 - p0[0]) && clip(-dy, p0[1] - b.y0) && clip(dy, b.y1 - p0[1]) && t0 <= t1;
  };
  const edgesOf = (e: FlatPattern["outline"][number]): Array<[V2, V2]> => {
    if (e.kind === "line") return [[[e.x1, e.y1], [e.x2, e.y2]]];
    const n = Math.max(2, Math.ceil((e.a2 - e.a1) / 20));
    const at = (i: number): V2 => { const d = ((e.a1 + ((e.a2 - e.a1) * i) / n) * Math.PI) / 180; return [e.cx + e.r * Math.cos(d), e.cy + e.r * Math.sin(d)]; };
    return Array.from({ length: n }, (_, i) => [at(i), at(i + 1)] as [V2, V2]);
  };
  const cutLines = [...p.outline, ...p.cutouts.flat()].flatMap(edgesOf);
  const bendLines = p.bends.map((b) => [[b.x1, b.y1], [b.x2, b.y2]] as [V2, V2]);
  const rounds: Box[] = p.circles.map((c) => ({ x0: c.x - c.r, y0: c.y - c.r, x1: c.x + c.r, y1: c.y + c.r }));
  const dimLines: Array<[V2, V2]> = [];                          // extension and dimension lines drawn so far
  const taken: Box[] = [];                                        // texts and leaders placed so far
  const cost = (b: Box, inside: boolean) => {
    const g = grow(b, 0.25 * h);
    let c = 0;
    for (const t of taken) if (overlaps(g, t)) c += 5;
    for (const r of rounds) if (overlaps(g, r)) c += 4;
    for (const l of bendLines) if (crosses(g, l)) c += 3;
    for (const l of cutLines) if (crosses(g, l)) c += 2;
    for (const l of dimLines) if (crosses(g, l)) c += 2;
    const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
    if (inside && (mx < box.x0 || mx > box.x1 || my < box.y0 || my > box.y1)) c += 2;
    return c;
  };
  /** Of the candidates (strokes, the lines that go with them), the one that runs into the least, and its cost. */
  const pick = <T extends { text: Polyline[]; with?: Polyline[] }>(cands: T[], inside: boolean): [T, number] => {
    let best = cands[0]!, low = Infinity;
    for (const c of cands) {
      const k = cost(boxOf([...c.text, ...(c.with ?? [])]), inside);
      if (k < low) { low = k; best = c; }
      if (k === 0) break;
    }
    return [best, low];
  };
  const draw = (c: { text: Polyline[]; with?: Polyline[] }, into: Polyline[]) => {
    into.push(...c.text, ...(c.with ?? []));
    taken.push(boxOf(c.text));
    for (const w of c.with ?? []) taken.push(grow(boxOf([w]), 0.1 * h));
  };
  const line2 = (a: V2, b: V2): Polyline => ({ points: [a, b], closed: false });
  const arrowAt = (tip: V2, dx: number, dy: number): Polyline => {   // (dx, dy): the way it points, unit
    const bx = tip[0] - dx * al, by = tip[1] - dy * al;
    return { closed: true, points: [tip, [bx - dy * aw, by + dx * aw], [bx + dy * aw, by - dx * aw], tip] };
  };
  const lineDim = (a: V2, b: V2) => { dims.push(line2(a, b)); dimLines.push([a, b]); };

  // ── where an extension line starts: on the blank's own edge ────────────────────────────────────────────
  const outlineLines = p.outline.flatMap(edgesOf);
  const tol = 1e-6 * Math.max(1, L, W);
  /** The outline's farthest point on the line x = X: its highest y (dir 1) or lowest (dir -1). */
  const edgeAtX = (X: number, dir: 1 | -1): number => {
    let best = dir > 0 ? -Infinity : Infinity;
    const keep = (y: number) => { best = dir > 0 ? Math.max(best, y) : Math.min(best, y); };
    for (const [[ax, ay], [bx, by]] of outlineLines) {
      if (Math.abs(bx - ax) < tol) { if (Math.abs(ax - X) < tol) { keep(ay); keep(by); } continue; }
      const t = (X - ax) / (bx - ax);
      if (t >= -1e-9 && t <= 1 + 1e-9) keep(ay + t * (by - ay));
    }
    return Number.isFinite(best) ? best : dir > 0 ? box.y1 : box.y0;
  };
  /** The outline's farthest point on the line y = Y: its largest x (dir 1) or smallest (dir -1). */
  const edgeAtY = (Y: number, dir: 1 | -1): number => {
    let best = dir > 0 ? -Infinity : Infinity;
    const keep = (x: number) => { best = dir > 0 ? Math.max(best, x) : Math.min(best, x); };
    for (const [[ax, ay], [bx, by]] of outlineLines) {
      if (Math.abs(by - ay) < tol) { if (Math.abs(ay - Y) < tol) { keep(ax); keep(bx); } continue; }
      const t = (Y - ay) / (by - ay);
      if (t >= -1e-9 && t <= 1 + 1e-9) keep(ax + t * (bx - ax));
    }
    return Number.isFinite(best) ? best : dir > 0 ? box.x1 : box.x0;
  };

  // ── baseline dimensions ────────────────────────────────────────────────────────────────────────────────
  // a horizontal dimension from x=a (the datum edge) to x=b on the row at y=row; each extension line starts on
  // its feature, at y=fromA / y=fromB, and runs just past the dimension line
  const hDim = (a: number, b: number, row: number, fromA: number, fromB: number) => {
    const up = row > fromB ? 1 : -1;
    lineDim([a, fromA], [a, row + up * 0.6 * h]);
    lineDim([b, fromB], [b, row + up * 0.6 * h]);
    const len = b - a, text = say(mm(len)), tw = textWidth(text, h);
    if (len > 2.6 * al) {
      lineDim([a, row], [b, row]); dims.push(arrowAt([a, row], -1, 0), arrowAt([b, row], 1, 0));
    } else {                                                    // too short: arrows from outside, pointing in
      lineDim([a - 2 * al, row], [b + 2 * al, row]); dims.push(arrowAt([a, row], 1, 0), arrowAt([b, row], -1, 0));
    }
    if (tw + 0.3 * h <= len - 1.6 * al) { draw({ text: strokeText(text, (a + b) / 2, row + 0.35 * h, h, { align: "center" }) }, dims); return; }
    // it does not fit between the arrows: beside them, at whichever end is clearer
    draw(pick([
      { text: strokeText(text, a - 2.4 * al, row + 0.35 * h, h, { align: "right" }) },
      { text: strokeText(text, b + 2.4 * al, row + 0.35 * h, h) },
      { text: strokeText(text, a - 2.4 * al, row - 1.35 * h, h, { align: "right" }) },
      { text: strokeText(text, b + 2.4 * al, row - 1.35 * h, h) },
    ], false)[0], dims);
  };
  // a vertical dimension from y=a (the datum edge) to y=b on the column at x=col; its text reads from the right;
  // each extension line starts on its feature, at x=fromA / x=fromB
  const vDim = (a: number, b: number, col: number, fromA: number, fromB: number) => {
    const out = col > fromB ? 1 : -1;
    lineDim([fromA, a], [col + out * 0.6 * h, a]);
    lineDim([fromB, b], [col + out * 0.6 * h, b]);
    const len = b - a, text = say(mm(len)), tw = textWidth(text, h);
    if (len > 2.6 * al) {
      lineDim([col, a], [col, b]); dims.push(arrowAt([col, a], 0, -1), arrowAt([col, b], 0, 1));
    } else {
      lineDim([col, a - 2 * al], [col, b + 2 * al]); dims.push(arrowAt([col, a], 0, 1), arrowAt([col, b], 0, -1));
    }
    if (tw + 0.3 * h <= len - 1.6 * al) { draw({ text: strokeText(text, col - 0.35 * h, (a + b) / 2, h, { angle: 90, align: "center" }) }, dims); return; }
    draw(pick([
      { text: strokeText(text, col - 0.35 * h, a - 2.4 * al, h, { angle: 90, align: "right" }) },
      { text: strokeText(text, col - 0.35 * h, b + 2.4 * al, h, { angle: 90 }) },
      { text: strokeText(text, col + 1.35 * h, a - 2.4 * al, h, { angle: 90, align: "right" }) },
      { text: strokeText(text, col + 1.35 * h, b + 2.4 * al, h, { angle: 90 }) },
    ], false)[0], dims);
  };
  const distinct = (vs: number[], lo: number, hi: number) => {
    const out: number[] = [];
    for (const v of [...vs].sort((a, b) => a - b)) {
      if (v - lo < 0.01 || hi - v < 0.01) continue;              // on the edge itself: nothing to dimension
      if (!out.length || v - out[out.length - 1]! > 0.01) out.push(v);
    }
    return out;
  };

  // bend lines: across (parallel to y) dimensioned along the top, along (parallel to x) on the right
  const across = p.bends.filter((b) => Math.abs(b.x2 - b.x1) < 1e-6 * Math.max(1, L));
  const along = p.bends.filter((b) => Math.abs(b.y2 - b.y1) < 1e-6 * Math.max(1, W));
  const bendX = distinct(across.map((b) => (b.x1 + b.x2) / 2), box.x0, box.x1);
  const bendY = distinct(along.map((b) => (b.y1 + b.y2) / 2), box.y0, box.y1);
  // (from the bend line's own end, nearest the dimension)
  const bendTop = (x: number) => Math.max(...across.filter((b) => Math.abs((b.x1 + b.x2) / 2 - x) < 0.011).flatMap((b) => [b.y1, b.y2]));
  const bendRight = (y: number) => Math.max(...along.filter((b) => Math.abs((b.y1 + b.y2) / 2 - y) < 0.011).flatMap((b) => [b.x1, b.x2]));
  bendX.forEach((x, i) => hDim(box.x0, x, box.y1 + off + i * step, edgeAtX(box.x0, 1), bendTop(x)));
  bendY.forEach((y, i) => vDim(box.y0, y, box.x1 + off + i * step, edgeAtY(box.y0, 1), bendRight(y)));

  // holes and cut-outs: centres from the left and bottom edges (below and left of the part)
  const centres: V2[] = p.circles.map((c) => [c.x, c.y]);
  const cutBoxes = p.cutouts.map((loop) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [[ax, ay], [bx, by]] of loop.flatMap(edgesOf)) {
      x0 = Math.min(x0, ax, bx); y0 = Math.min(y0, ay, by); x1 = Math.max(x1, ax, bx); y1 = Math.max(y1, ay, by);
    }
    for (const e of loop) if (e.kind === "arc") for (let q = Math.ceil(e.a1 / 90) * 90; q <= e.a2; q += 90) {
      const x = e.cx + e.r * Math.cos((q * Math.PI) / 180), y = e.cy + e.r * Math.sin((q * Math.PI) / 180);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return { x0, y0, x1, y1 };
  });
  for (const b of cutBoxes) centres.push([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]);

  // axis lines: a horizontal and a vertical one through every hole and cut-out, past it by ov; holes whose centres
  // are on one line share one axis, from the first to the last
  const ov = Math.max(1.5, 0.6 * h);
  type Axis = { at: number; lo: number; hi: number };
  const hAxes: Axis[] = [], vAxes: Axis[] = [];
  const addAxis = (list: Axis[], at: number, lo: number, hi: number) => {
    const same = list.find((a) => Math.abs(a.at - at) < 0.011);
    if (same) { same.lo = Math.min(same.lo, lo); same.hi = Math.max(same.hi, hi); } else list.push({ at, lo, hi });
  };
  for (const c of p.circles) { addAxis(hAxes, c.y, c.x - c.r - ov, c.x + c.r + ov); addAxis(vAxes, c.x, c.y - c.r - ov, c.y + c.r + ov); }
  for (const b of cutBoxes) {
    addAxis(hAxes, (b.y0 + b.y1) / 2, b.x0 - ov, b.x1 + ov);
    addAxis(vAxes, (b.x0 + b.x1) / 2, b.y0 - ov, b.y1 + ov);
  }
  const axes: Polyline[] = [];
  const longD = 1.6 * h, gapD = 0.3 * h, shortD = 0.4 * h;
  for (const a of hAxes) axes.push(...dashDot([a.lo, a.at], [a.hi, a.at], longD, gapD, shortD));
  for (const a of vAxes) axes.push(...dashDot([a.at, a.lo], [a.at, a.hi], longD, gapD, shortD));
  // (texts placed from here on keep clear of the axis lines, as they do of the dimension lines)
  for (const a of hAxes) dimLines.push([[a.lo, a.at], [a.hi, a.at]]);
  for (const a of vAxes) dimLines.push([[a.at, a.lo], [a.at, a.hi]]);
  // (a centre's position is measured from the end of its axis line: the two read as one line to the dimension)
  // the blank's own steps - a notch, a tab, a knuckle gap: every straight edge across or along it that is not on
  // its border, as a drawing dimensions them (the steel hinge's gap: 24 and 27 from the edge, 32 deep). Edges
  // shorter than minEdge (a bend relief) are left to the drawing's notes.
  const minEdge = Math.max(2, 0.8 * h);
  const stepX: V2[] = [], stepY: V2[] = [];                       // (an edge's end nearest its dimension)
  for (const e of p.outline) {
    if (e.kind !== "line" || Math.hypot(e.x2 - e.x1, e.y2 - e.y1) < minEdge) continue;
    if (Math.abs(e.x2 - e.x1) < tol) stepX.push([e.x1, Math.min(e.y1, e.y2)]);
    else if (Math.abs(e.y2 - e.y1) < tol) stepY.push([Math.min(e.x1, e.x2), e.y1]);
  }
  // where a position's extension line starts: the end of its axis line, or the end of its edge, the lowest
  // (leftmost) of them - the one nearest the dimension
  const axisBottom = (x: number) => {
    const at = [...vAxes.filter((a) => Math.abs(a.at - x) < 0.011).map((a) => a.lo), ...stepX.filter((q) => Math.abs(q[0] - x) < 0.011).map((q) => q[1])];
    return at.length ? Math.min(...at) : box.y0;
  };
  const axisLeft = (y: number) => {
    const at = [...hAxes.filter((a) => Math.abs(a.at - y) < 0.011).map((a) => a.lo), ...stepY.filter((q) => Math.abs(q[1] - y) < 0.011).map((q) => q[0])];
    return at.length ? Math.min(...at) : box.x0;
  };

  const holeX = distinct([...centres.map((c) => c[0]), ...stepX.map((q) => q[0])], box.x0, box.x1);
  const holeY = distinct([...centres.map((c) => c[1]), ...stepY.map((q) => q[1])], box.y0, box.y1);
  holeX.forEach((x, i) => hDim(box.x0, x, box.y0 - off - i * step, edgeAtX(box.x0, -1), axisBottom(x)));
  holeY.forEach((y, i) => vDim(box.y0, y, box.x0 - off - i * step, edgeAtY(box.y0, -1), axisLeft(y)));

  // overall size, outermost - from the blank's own edges
  const rowL = box.y0 - off - holeX.length * step, colW = box.x0 - off - holeY.length * step;
  hDim(box.x0, box.x1, rowL, edgeAtX(box.x0, -1), edgeAtX(box.x1, -1));
  vDim(box.y0, box.y1, colW, edgeAtY(box.y0, -1), edgeAtY(box.y1, -1));

  // ── labels on the blank ────────────────────────────────────────────────────────────────────────────────
  // hole sizes: one callout per size, "n X ⌀d", on a leader from one of them — the way that is clearest
  const bySize = new Map<string, Array<{ x: number; y: number; r: number }>>();
  for (const c of p.circles) { const k = mm(2 * c.r); bySize.set(k, [...(bySize.get(k) ?? []), c]); }
  for (const [d, cs] of bySize) {
    const text = say(`${cs.length > 1 ? `${cs.length}X ` : ""}⌀${d}`);
    const cands: Array<{ text: Polyline[]; with: Polyline[] }> = [];
    for (const c of [...cs].sort((a, b) => b.y - a.y || b.x - a.x)) {
      for (const reach of [2 * h, 4.5 * h]) {
        for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
          const k = Math.SQRT1_2, tip: V2 = [c.x + sx * c.r * k, c.y + sy * c.r * k];
          const knee: V2 = [c.x + sx * (c.r + reach) * k, c.y + sy * (c.r + reach) * k];
          cands.push({
            text: strokeText(text, knee[0] + sx * 1.3 * h, knee[1], h, { middle: true, align: sx > 0 ? "left" : "right" }),
            with: [line2(tip, knee), line2(knee, [knee[0] + sx * h, knee[1]]), arrowAt(tip, -sx * k, -sy * k)],
          });
        }
        for (const sy of [1, -1]) {                             // straight up or down, the text centred over it
          const tip: V2 = [c.x, c.y + sy * c.r], knee: V2 = [c.x, c.y + sy * (c.r + reach)];
          cands.push({
            text: strokeText(text, c.x, sy > 0 ? knee[1] + 0.4 * h : knee[1] - 1.4 * h, h, { align: "center" }),
            with: [line2(tip, knee), arrowAt(tip, 0, -sy)],
          });
        }
      }
    }
    draw(pick(cands, false)[0], dims);
  }

  // cut-out sizes: width × height, beside or inside it
  cutBoxes.forEach((b) => {
    const text = say(`${mm(b.x1 - b.x0)} × ${mm(b.y1 - b.y0)}`), th = 0.8 * h, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    draw(pick([
      { text: strokeText(text, cx, b.y1 + 0.5 * h, th, { align: "center" }) },
      { text: strokeText(text, cx, b.y0 - 0.5 * h - th, th, { align: "center" }) },
      { text: strokeText(text, b.x1 + 0.5 * h, cy, th, { middle: true }) },
      { text: strokeText(text, b.x0 - 0.5 * h, cy, th, { middle: true, align: "right" }) },
      { text: strokeText(text, cx, cy, th, { middle: true, align: "center" }) },
    ], true)[0], notes);
  });

  // a note along each bend line — ↑ ∠90° R2 — on the side of it and at the place along it that is clearest; a
  // bend whose note fits nowhere on it gets a tag (B1, B2 …) and its note goes in the bend table under the title
  const table: string[] = [];
  p.bends.forEach((b, i) => {
    const ang = (Math.atan2(b.y2 - b.y1, b.x2 - b.x1) * 180) / Math.PI;
    const read = ang > 90 || ang <= -90 ? ang + 180 : ang;      // never upside down
    const rad = (read * Math.PI) / 180, ux = Math.cos(rad), uy = Math.sin(rad), nx = -uy, ny = ux;
    const [sx, sy, ex, ey] = ux * (b.x2 - b.x1) + uy * (b.y2 - b.y1) >= 0 ? [b.x1, b.y1, b.x2, b.y2] : [b.x2, b.y2, b.x1, b.y1];
    const len = Math.hypot(ex - sx, ey - sy);
    const note = `${pageArrow(b.direction, read)} ∠${mm(b.angle)}° R${mm(b.radius)}`;
    const level = `${bendSymbol(b.direction)} ∠${mm(b.angle)}° R${mm(b.radius)}`;     // (as the table writes it, level)
    const along = (text: string, sizes: number[]) => {
      const cands: Array<{ text: Polyline[] }> = [];
      for (const th of sizes) {
        const half = (textWidth(text, th) / 2 + 0.4 * h) / Math.max(len, 1e-9);
        const ts = half < 0.5 ? [1 - half, half, 0.5, (1 - half + 0.5) / 2, (half + 0.5) / 2] : [0.5];
        for (const t of ts) for (const side of [1, -1]) {
          const d = side > 0 ? 0.4 * h : -(0.4 * h + th);
          cands.push({ text: strokeText(text, sx + (ex - sx) * t + nx * d, sy + (ey - sy) * t + ny * d, th, { angle: read, align: "center" }) });
        }
      }
      return pick(cands, true);
    };
    const [full, fullCost] = along(note, [0.8 * h, 0.6 * h]);
    if (fullCost === 0) { say(note); draw(full, notes); return; }
    const tag = `B${i + 1}`;
    const [short, shortCost] = along(tag, [0.8 * h]);
    if (shortCost < fullCost) { say(tag); draw(short, notes); table.push(`${tag} ${level}`); return; }
    say(note); draw(full, notes);
  });

  // title block under everything (and the bend table, when there is one)
  const ups = p.bends.filter((b) => b.direction === "up").length;
  const lines = [
    p.name.toUpperCase(),
    `T ${mm(p.thickness)}   K ${mm(p.kFactor)}   FLAT ${mm(L)} × ${mm(W)}`,
    // the key to the symbols: what ↑ and ↓ mean, and how their lines are drawn
    `${p.bends.length} BEND${p.bends.length === 1 ? "" : "S"}   ↑ ${ups} UP, RED DASHED   ↓ ${p.bends.length - ups} DOWN, BLUE DASHED`,
    ...(table.length ? [`BENDS: ${table.join("   ")}`] : []),
  ];
  const titleY = rowL - 3 * h;
  lines.forEach((t, i) => notes.push(...strokeText(say(t), colW - 0.6 * h, titleY - i * 1.8 * h, i === 0 ? 1.2 * h : h)));

  // how far it all reaches
  const reach = { x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1 };
  for (const pl of [...dims, ...notes, ...axes]) for (const [x, y] of pl.points) {
    reach.x0 = Math.min(reach.x0, x); reach.y0 = Math.min(reach.y0, y); reach.x1 = Math.max(reach.x1, x); reach.y1 = Math.max(reach.y1, y);
  }
  return { dims, notes, reach, labels, axes };
}

/**
 * A line as a centre line: long dash, gap, short dash, gap … starting and ending with a long dash, the pattern
 * stretched a little to fit. Each dash is its own two-point line - the CAD program the owner uses draws every
 * line type solid, so a centre line has to be drawn as its pieces.
 */
export function dashDot(a: V2, b: V2, long: number, gap: number, short: number): Polyline[] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 1e-9) return [];
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  const at = (t: number): V2 => [a[0] + ux * t, a[1] + uy * t];
  const n = Math.max(2, Math.round((L + 2 * gap + short) / (long + 2 * gap + short)));
  const k = L / (n * long + (n - 1) * (2 * gap + short));
  const out: Polyline[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    out.push({ closed: false, points: [at(t), at(Math.min(L, t + long * k))] });
    t += long * k;
    if (i < n - 1) { out.push({ closed: false, points: [at(t + gap * k), at(t + (gap + short) * k)] }); t += (2 * gap + short) * k; }
  }
  return out;
}
