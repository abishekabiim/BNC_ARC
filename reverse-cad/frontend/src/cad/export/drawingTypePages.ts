/**
 * The pages a 2D drawing gains from the model's type (top bar ▸ Type):
 *   sheet metal  a FLAT PATTERN page per unfoldable part — the blank to scale, its cut-outs, the bend
 *                lines (dashed, up / down), the overall flat size and a bend table;
 *   assembly     a PARTS LIST page — item, part name, quantity, size.
 * Drawn as vectors with jsPDF on the drawing's own page size, after its views.
 */
import type { jsPDF } from "jspdf";
import { boundsOf, type FlatEdge, type FlatPattern } from "../sheetmetal";

export interface BomRow {
  name: string;
  qty: number;
  /** Overall size of one, in mm. */
  size: { w: number; d: number; h: number } | null;
  colour?: string;
}

export interface TypePages {
  flats?: FlatPattern[];
  /** A formed sheet-metal part on the drawing: why it has no flat pattern page. */
  formed?: Array<{ name: string; reason: string }>;
  bom?: BomRow[];
}

const f2 = (v: number) => (Math.round(v * 100) / 100).toString();

function frame(doc: jsPDF, W: number, H: number, M: number, title: string, sub: string): void {
  doc.addPage([W, H], "landscape");
  doc.setDrawColor(20); doc.setLineWidth(0.5);
  doc.rect(M, M, W - 2 * M, H - 2 * M);
  doc.setTextColor(20); doc.setFontSize(13);
  doc.text(title, M + 5, M + 10);
  doc.setFontSize(8); doc.setTextColor(110);
  doc.text(sub, M + 5, M + 15);
  doc.text("ANVIL DRAW 3D - generated drawing", W - M - 5, H - M - 3, { align: "right" });
}

function drawEdge(doc: jsPDF, e: FlatEdge, at: (x: number, y: number) => [number, number]): void {
  if (e.kind === "line") {
    const [x1, y1] = at(e.x1, e.y1), [x2, y2] = at(e.x2, e.y2);
    doc.line(x1, y1, x2, y2);
    return;
  }
  const n = Math.max(8, Math.ceil((e.a2 - e.a1) / 6));
  let prev = at(e.cx + e.r * Math.cos((e.a1 * Math.PI) / 180), e.cy + e.r * Math.sin((e.a1 * Math.PI) / 180));
  for (let i = 1; i <= n; i++) {
    const a = ((e.a1 + ((e.a2 - e.a1) * i) / n) * Math.PI) / 180;
    const p = at(e.cx + e.r * Math.cos(a), e.cy + e.r * Math.sin(a));
    doc.line(prev[0], prev[1], p[0], p[1]);
    prev = p;
  }
}

/** A flat pattern page: the blank to scale with its bend lines, the flat size, and the bend table. */
function flatPage(doc: jsPDF, W: number, H: number, M: number, p: FlatPattern): void {
  frame(doc, W, H, M, `FLAT PATTERN - ${p.name}`,
    `Thickness ${f2(p.thickness)} mm  ·  inside bend radius R${f2(p.radius)}  ·  K-factor ${f2(p.kFactor)}  ·  flat ${f2(p.length)} × ${f2(p.width)} mm`);
  const box = boundsOf(p);
  const tableW = Math.min(120, W * 0.3);
  const areaX = M + 12, areaY = M + 26, areaW = W - 2 * M - tableW - 30, areaH = H - 2 * M - 46;
  const bw = Math.max(1e-6, box.x1 - box.x0), bh = Math.max(1e-6, box.y1 - box.y0);
  const raw = Math.min(areaW / bw, areaH / bh);
  // a drawing scale people use: 1:1, 1:2, 1:5, 2:1 …
  const nice = [10, 5, 4, 2, 1, 0.5, 0.4, 0.25, 0.2, 0.1, 0.05, 0.04, 0.025, 0.02, 0.01].find((s) => s <= raw) ?? raw;
  const ox = areaX + (areaW - bw * nice) / 2, oy = areaY + (areaH - bh * nice) / 2;
  const at = (x: number, y: number): [number, number] => [ox + (x - box.x0) * nice, oy + (box.y1 - y) * nice];

  doc.setDrawColor(20); doc.setLineWidth(0.45);
  for (const e of p.outline) drawEdge(doc, e, at);
  doc.setLineWidth(0.3);
  for (const c of p.circles) { const [cx, cy] = at(c.x, c.y); doc.circle(cx, cy, c.r * nice, "S"); }
  for (const loop of p.cutouts) for (const e of loop) drawEdge(doc, e, at);
  doc.setLineDashPattern([2.5, 1.5], 0); doc.setLineWidth(0.3);
  p.bends.forEach((b, i) => {
    doc.setDrawColor(b.direction === "up" ? 200 : 30, 40, b.direction === "up" ? 40 : 200);
    const [x1, y1] = at(b.x1, b.y1), [x2, y2] = at(b.x2, b.y2);
    doc.line(x1, y1, x2, y2);
    doc.setTextColor(60); doc.setFontSize(7);
    doc.text(`B${i + 1}`, x1 + 1, y1 - 1.5);
  });
  doc.setLineDashPattern([], 0); doc.setDrawColor(20);

  // overall flat size, as dimension lines under and beside the blank
  doc.setLineWidth(0.2); doc.setTextColor(20); doc.setFontSize(8);
  const [lx0, ly0] = at(box.x0, box.y0), [lx1] = at(box.x1, box.y0), [, ty] = at(box.x0, box.y1);
  doc.line(lx0, ly0 + 6, lx1, ly0 + 6);
  doc.line(lx0, ly0 + 3, lx0, ly0 + 8); doc.line(lx1, ly0 + 3, lx1, ly0 + 8);
  doc.text(`${f2(bw)}`, (lx0 + lx1) / 2, ly0 + 5, { align: "center" });
  doc.line(lx1 + 6, ty, lx1 + 6, ly0);
  doc.line(lx1 + 3, ty, lx1 + 8, ty); doc.line(lx1 + 3, ly0, lx1 + 8, ly0);
  doc.text(`${f2(bh)}`, lx1 + 9, (ty + ly0) / 2);

  // the bend table
  const tx = W - M - tableW - 6;
  let ty2 = M + 26;
  doc.setFontSize(9); doc.setTextColor(20); doc.text("BEND TABLE", tx, ty2);
  ty2 += 5;
  const cols = [["No.", 0], ["Direction", 12], ["Angle", 40], ["Inside R", 60], ["BA", 82], ["At", 100]] as const;
  doc.setFontSize(7); doc.setTextColor(110);
  for (const [label, dx] of cols) doc.text(label, tx + dx * (tableW / 120), ty2);
  doc.setDrawColor(150); doc.line(tx, ty2 + 1.5, tx + tableW, ty2 + 1.5);
  doc.setTextColor(20);
  p.bends.forEach((b, i) => {
    ty2 += 5;
    const vals = [`B${i + 1}`, b.direction === "up" ? "UP" : "DOWN", `${f2(b.angle)}°`, f2(b.radius), f2(b.ba),
      Math.abs(b.x2 - b.x1) < 1e-9 ? `x ${f2(b.x1 - box.x0)}` : `y ${f2(b.y1 - box.y0)}`];
    vals.forEach((v, k) => doc.text(v, tx + cols[k]![1] * (tableW / 120), ty2));
  });
  if (!p.bends.length) { ty2 += 5; doc.text("No bends.", tx, ty2); }
  ty2 += 9;
  doc.setFontSize(7); doc.setTextColor(110);
  doc.text(`Scale ${nice >= 1 ? `${f2(nice)}:1` : `1:${f2(1 / nice)}`}  ·  dashed red = bend UP, blue = DOWN (seen from this side)`, tx, ty2);
  doc.text(`BA = angle × (R + K × T). Holes: ${p.circles.length}; other cut-outs: ${p.cutouts.length}.`, tx, ty2 + 4);
}

/** A parts list page. */
function bomPage(doc: jsPDF, W: number, H: number, M: number, rows: BomRow[]): void {
  const total = rows.reduce((s, r) => s + r.qty, 0);
  frame(doc, W, H, M, "PARTS LIST", `${rows.length} different part${rows.length === 1 ? "" : "s"}, ${total} in all`);
  const x = M + 8, w = W - 2 * M - 16;
  const cols: Array<[string, number]> = [["Item", 0], ["Part name", 0.08], ["Qty", 0.62], ["Size W × D × H (mm)", 0.7]];
  let y = M + 28;
  doc.setFontSize(8); doc.setTextColor(110);
  for (const [label, at] of cols) doc.text(label, x + at * w, y);
  doc.setDrawColor(120); doc.setLineWidth(0.3); doc.line(x, y + 2, x + w, y + 2);
  doc.setFontSize(9); doc.setTextColor(20);
  rows.forEach((r, i) => {
    y += 7;
    if (y > H - M - 12) return;                               // (one page; a longer list is cut — the STEP has every part)
    doc.text(String(i + 1), x, y);
    doc.text(r.name.length > 60 ? r.name.slice(0, 57) + "..." : r.name, x + 0.08 * w, y);
    doc.text(String(r.qty), x + 0.62 * w, y);
    doc.text(r.size ? `${f2(r.size.w)} × ${f2(r.size.d)} × ${f2(r.size.h)}` : "-", x + 0.7 * w, y);
    doc.setDrawColor(220); doc.setLineWidth(0.15); doc.line(x, y + 2, x + w, y + 2);
  });
}

/** Add the type's pages after a drawing's views. */
export function addTypePages(doc: jsPDF, pageW: number, pageH: number, margin: number, pages: TypePages | undefined): void {
  if (!pages) return;
  for (const p of pages.flats ?? []) flatPage(doc, pageW, pageH, margin, p);
  if (pages.formed?.length) {
    frame(doc, pageW, pageH, margin, "FLAT PATTERN", "Formed sheet-metal parts have no flat pattern");
    doc.setFontSize(9); doc.setTextColor(20);
    pages.formed.forEach((f, i) => doc.text(`${f.name}: ${f.reason}.`, margin + 8, margin + 30 + i * 7, { maxWidth: pageW - 2 * margin - 16 }));
  }
  if (pages.bom?.length) bomPage(doc, pageW, pageH, margin, pages.bom);
}
