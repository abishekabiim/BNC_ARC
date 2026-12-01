import { jsPDF } from "jspdf";
import { addTypePages, type TypePages } from "./drawingTypePages";

export interface DrawingShot {
  label: string;
  dataUrl: string;
  /** Source canvas pixel size — used to fit each view without distortion. */
  w: number;
  h: number;
}

export interface DrawingMeta {
  name: string;
  bbox?: { w: number; d: number; h: number } | null;
  triangleCount?: number;
  /** Pages the model's type adds after the views: flat patterns (sheet metal), a parts list (assembly). */
  pages?: TypePages;
}

/**
 * Build and download a simple multi-view engineering drawing PDF:
 * a 2×2 grid of FRONT / TOP / RIGHT / ISOMETRIC views on white, plus a
 * title block with the part name, overall dimensions, date, and scale.
 *
 * Not a true vector projection (those require B-rep hidden-line removal) — it
 * lays out rendered views, which is the practical "quick drawing" most tools
 * provide for review/handoff.
 */
export function exportDrawingPdf(shots: DrawingShot[], meta: DrawingMeta): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const PAGE_W = 297, PAGE_H = 210, M = 8;

  // Outer border
  doc.setLineWidth(0.5);
  doc.setDrawColor(30);
  doc.rect(M, M, PAGE_W - 2 * M, PAGE_H - 2 * M);

  // ── Title block (bottom-right) ───────────────────────────────────────────
  const tbW = 120, tbH = 30;
  const tbX = PAGE_W - M - tbW, tbY = PAGE_H - M - tbH;

  // View grid area (everything above the title block)
  const gridX = M + 3, gridY = M + 3;
  const gridW = PAGE_W - 2 * M - 6;
  const gridH = PAGE_H - 2 * M - tbH - 9;
  const cellW = gridW / 2, cellH = gridH / 2;

  shots.slice(0, 4).forEach((s, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const cx = gridX + col * cellW;
    const cy = gridY + row * cellH;

    // cell frame
    doc.setDrawColor(190);
    doc.setLineWidth(0.3);
    doc.rect(cx, cy, cellW - 3, cellH - 3);

    // label
    doc.setFontSize(9);
    doc.setTextColor(40);
    doc.text(s.label, cx + 3, cy + 6);

    // fit image preserving aspect ratio
    const availW = cellW - 9, availH = cellH - 13;
    const scale = Math.min(availW / s.w, availH / s.h);
    const drawW = s.w * scale, drawH = s.h * scale;
    const ix = cx + (cellW - 3 - drawW) / 2;
    const iy = cy + 8 + (availH - drawH) / 2;
    try {
      doc.addImage(s.dataUrl, "PNG", ix, iy, drawW, drawH, undefined, "FAST");
    } catch { /* skip a bad capture */ }
  });

  // Title block frame + fields
  doc.setDrawColor(30);
  doc.setLineWidth(0.5);
  doc.rect(tbX, tbY, tbW, tbH);
  doc.line(tbX, tbY + 10, tbX + tbW, tbY + 10);
  doc.line(tbX, tbY + 20, tbX + tbW, tbY + 20);

  const name = (meta.name || "part").toUpperCase();
  const bbox = meta.bbox;
  const dims = bbox
    ? `${bbox.w.toFixed(1)} × ${bbox.d.toFixed(1)} × ${bbox.h.toFixed(1)} mm`
    : "—";
  const date = new Date().toISOString().slice(0, 10);

  doc.setFontSize(12);
  doc.setTextColor(20);
  doc.text(name.slice(0, 34), tbX + 3, tbY + 7);

  doc.setFontSize(8);
  doc.setTextColor(70);
  doc.text(`OVERALL  ${dims}`, tbX + 3, tbY + 16);
  doc.text(`DATE  ${date}`, tbX + 3, tbY + 26);
  doc.text(`UNITS  mm`, tbX + 66, tbY + 16);
  doc.text(`PROJ  Third angle`, tbX + 66, tbY + 26);

  // Brand (top-left of title block area, above)
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text("ANVIL DRAW 3D — generated drawing", M + 3, PAGE_H - M - tbH - 3);

  addTypePages(doc, PAGE_W, PAGE_H, M, meta.pages);
  doc.save(`${(meta.name || "drawing").replace(/\s+/g, "-").toLowerCase()}.pdf`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Vector drawing (OCCT HLR projection) — true engineering line drawing.
// ─────────────────────────────────────────────────────────────────────────────

export interface DrawingView {
  name: string;            // FRONT / TOP / RIGHT / ISO
  visible: number[][][];   // polylines: [[ [u,v], ... ], ...]  (mm)
  hidden: number[][][];
}

interface BBox2 { uMin: number; uMax: number; vMin: number; vMax: number; w: number; h: number; empty: boolean; }

function bboxOfView(view: DrawingView): BBox2 {
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  const scan = (polys: number[][][]) => {
    for (const poly of polys) for (const [u, v] of poly) {
      if (u < uMin) uMin = u; if (u > uMax) uMax = u;
      if (v < vMin) vMin = v; if (v > vMax) vMax = v;
    }
  };
  scan(view.visible); scan(view.hidden);
  const empty = !isFinite(uMin);
  return { uMin, uMax, vMin, vMax, w: empty ? 0 : uMax - uMin, h: empty ? 0 : vMax - vMin, empty };
}

/** True when at least one view has projected geometry (else caller falls back to raster). */
export function hasVectorGeometry(views: DrawingView[]): boolean {
  return views.some((v) => v.visible.length > 0 || v.hidden.length > 0);
}

export function exportVectorDrawingPdf(views: DrawingView[], meta: DrawingMeta): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a3" }); // 420 × 297
  const PAGE_W = 420, PAGE_H = 297, M = 10;

  // Outer + inner border (engineering sheet frame)
  doc.setDrawColor(30); doc.setLineWidth(0.6);
  doc.rect(M, M, PAGE_W - 2 * M, PAGE_H - 2 * M);
  doc.setLineWidth(0.3);
  doc.rect(M + 3, M + 3, PAGE_W - 2 * M - 6, PAGE_H - 2 * M - 6);

  // Title block (bottom-right)
  const tbW = 250, tbH = 46;
  const tbX = PAGE_W - M - 3 - tbW, tbY = PAGE_H - M - 3 - tbH;

  // View grid (upper area, above the title block band)
  const gx = M + 8, gy = M + 8;
  const gW = PAGE_W - 2 * M - 16;
  const gH = PAGE_H - 2 * M - tbH - 20;
  const cellW = gW / 2, cellH = gH / 2;
  const order = ["FRONT", "TOP", "RIGHT", "ISO"];
  const cells: Record<string, { x: number; y: number }> = {
    FRONT: { x: gx,          y: gy },
    TOP:   { x: gx + cellW,  y: gy },
    RIGHT: { x: gx,          y: gy + cellH },
    ISO:   { x: gx + cellW,  y: gy + cellH },
  };

  // Common scale for the three orthographic views (one true scale).
  const PAD = 22;
  let scale = Infinity;
  for (const v of views) {
    if (v.name === "ISO") continue;
    const b = bboxOfView(v);
    if (b.empty) continue;
    scale = Math.min(scale, (cellW - PAD) / Math.max(b.w, 1), (cellH - PAD) / Math.max(b.h, 1));
  }
  if (!isFinite(scale) || scale <= 0) scale = 1;
  scale = Math.min(scale, 6); // never blow tiny parts up absurdly

  const drawView = (view: DrawingView, useScale: number) => {
    const cell = cells[view.name]; if (!cell) return;
    const b = bboxOfView(view);

    // cell frame + label
    doc.setDrawColor(170); doc.setLineWidth(0.25);
    doc.rect(cell.x, cell.y, cellW - 6, cellH - 6);
    doc.setFontSize(9); doc.setTextColor(50);
    doc.text(view.name, cell.x + 3, cell.y + 6);
    if (b.empty) return;

    const drawW = b.w * useScale, drawH = b.h * useScale;
    const padX = cell.x + (cellW - 6 - drawW) / 2;
    const padY = cell.y + 4 + (cellH - 10 - drawH) / 2;
    const px = (u: number) => padX + (u - b.uMin) * useScale;
    const py = (v: number) => padY + (b.vMax - v) * useScale;

    const drawPolys = (polys: number[][][]) => {
      for (const poly of polys) {
        for (let i = 1; i < poly.length; i++) {
          doc.line(px(poly[i - 1]![0]!), py(poly[i - 1]![1]!), px(poly[i]![0]!), py(poly[i]![1]!));
        }
      }
    };

    // hidden (dashed, light) then visible (solid, dark)
    doc.setDrawColor(120); doc.setLineWidth(0.18); doc.setLineDashPattern([0.9, 0.7], 0);
    drawPolys(view.hidden);
    doc.setLineDashPattern([], 0);
    doc.setDrawColor(20); doc.setLineWidth(0.3);
    drawPolys(view.visible);

    // overall dimensions on the FRONT view (width below, height left)
    if (view.name === "FRONT" && meta.bbox) {
      doc.setDrawColor(70); doc.setLineWidth(0.2); doc.setFontSize(8); doc.setTextColor(40);
      const x0 = px(b.uMin), x1 = px(b.uMax), yb = py(b.vMin) + 9;
      doc.line(x0, yb, x1, yb);
      doc.line(x0, yb - 1.5, x0, yb + 1.5); doc.line(x1, yb - 1.5, x1, yb + 1.5);
      doc.text(`${meta.bbox.w.toFixed(1)}`, (x0 + x1) / 2, yb - 1, { align: "center" });
      const xl = px(b.uMin) - 9, y0 = py(b.vMin), y1 = py(b.vMax);
      doc.line(xl, y0, xl, y1);
      doc.line(xl - 1.5, y0, xl + 1.5, y0); doc.line(xl - 1.5, y1, xl + 1.5, y1);
      doc.text(`${meta.bbox.h.toFixed(1)}`, xl - 1.5, (y0 + y1) / 2, { align: "center", angle: 90 });
    }
  };

  for (const name of order) {
    const v = views.find((x) => x.name === name);
    if (!v) continue;
    if (name === "ISO") {
      const b = bboxOfView(v);
      const isoScale = b.empty ? useSafe(scale)
        : Math.min((cellW - PAD) / Math.max(b.w, 1), (cellH - PAD) / Math.max(b.h, 1), 6);
      drawView(v, isoScale);
    } else {
      drawView(v, scale);
    }
  }

  drawTitleBlock(doc, tbX, tbY, tbW, tbH, meta, scale);
  addTypePages(doc, PAGE_W, PAGE_H, M, meta.pages);
  doc.save(`${(meta.name || "drawing").replace(/\s+/g, "-").toLowerCase()}-drawing.pdf`);
}

function useSafe(s: number): number { return isFinite(s) && s > 0 ? s : 1; }

function drawTitleBlock(
  doc: jsPDF, x: number, y: number, w: number, h: number, meta: DrawingMeta, scale: number,
): void {
  doc.setDrawColor(30); doc.setLineWidth(0.5);
  doc.rect(x, y, w, h);

  // columns
  const c1 = x + 70;          // left info | company
  const c2 = x + w - 78;      // company | right fields
  doc.line(c1, y, c1, y + h);
  doc.line(c2, y, c2, y + h);

  // Company band
  doc.setFontSize(15); doc.setTextColor(15);
  doc.text("BNC", c1 + 5, y + 11);
  doc.setFontSize(10); doc.setTextColor(30);
  doc.text("BNC MOTORS PVT LTD", c1 + 24, y + 9);
  doc.setFontSize(5.5); doc.setTextColor(90);
  doc.text(
    "THIS DOCUMENT IS THE PROPERTY OF BNC MOTORS PVT LTD AND MUST NOT BE\nUSED, COPIED OR DISCLOSED WITHOUT WRITTEN AUTHORISATION.",
    c1 + 5, y + 16,
  );
  doc.setLineWidth(0.3);
  doc.line(c1, y + 19, c2, y + 19);

  // Part designation (big, bottom of middle band)
  doc.setFontSize(12); doc.setTextColor(15);
  doc.text((meta.name || "PART").toUpperCase().slice(0, 36), c1 + 5, y + h - 13);
  doc.setFontSize(7); doc.setTextColor(70);
  doc.text("DRG. / PART DESIGNATION", c1 + 5, y + h - 19);

  // First-angle projection symbol (cone + circle) bottom of middle band
  const sy = y + h - 7, sxc = c1 + 14;
  doc.setLineWidth(0.3); doc.setDrawColor(40);
  doc.circle(sxc, sy, 3); doc.circle(sxc, sy, 1.6);
  doc.triangle(sxc + 10, sy - 3, sxc + 10, sy + 3, sxc + 20, sy);
  doc.triangle(sxc + 20, sy - 3, sxc + 20, sy + 3, sxc + 10, sy);
  doc.setFontSize(6); doc.setTextColor(70);
  doc.text("FIRST ANGLE", c1 + 36, y + h - 8);
  doc.text("PROJECTION", c1 + 36, y + h - 4);

  // Left info column — material, treatment, scale
  doc.setFontSize(7); doc.setTextColor(40);
  const li = (label: string, val: string, row: number) => {
    const ry = y + 7 + row * 9;
    doc.setTextColor(110); doc.setFontSize(6); doc.text(label, x + 3, ry - 3.2);
    doc.setTextColor(20); doc.setFontSize(8); doc.text(val, x + 3, ry + 1.5);
    doc.setLineWidth(0.2); doc.setDrawColor(180); doc.line(x, ry + 3.5, c1, ry + 3.5);
  };
  li("MATERIAL", "Aluminium 6061-T6", 0);
  li("FINISH", "As machined", 1);
  li("SCALE", scaleLabel(scale), 2);
  li("UNITS", "mm  ·  3rd angle", 3);

  // Right fields — drawn/checked/approved + dims + date
  const rx = c2 + 3;
  doc.setLineWidth(0.2); doc.setDrawColor(180);
  for (let i = 1; i < 4; i++) doc.line(c2, y + i * (h / 4), x + w, y + i * (h / 4));
  const rf = (label: string, val: string, row: number) => {
    const ry = y + row * (h / 4);
    doc.setTextColor(110); doc.setFontSize(6); doc.text(label, rx, ry + 4);
    doc.setTextColor(20); doc.setFontSize(8); doc.text(val, rx, ry + 9);
  };
  const dims = meta.bbox ? `${meta.bbox.w.toFixed(0)}×${meta.bbox.d.toFixed(0)}×${meta.bbox.h.toFixed(0)}` : "—";
  rf("DRAWN", "ANVIL DRAW 3D", 0);
  rf("DATE", new Date().toISOString().slice(0, 10), 1);
  rf("OVERALL (mm)", dims, 2);
  rf("SHEET", "1 / 1   A3", 3);
}

function scaleLabel(scale: number): string {
  if (scale >= 1) {
    const n = Math.round(scale);
    return n <= 1 ? "1:1" : `${n}:1`;
  }
  const inv = Math.round(1 / scale);
  return `1:${inv}`;
}
