/**
 * The dimension report as a PDF — what the top bar's Report hands out.
 *
 * Page 1: the verdict, then the 2D drawing (the sheet as it was given, what it states) beside
 * the 3D model (pictures of the model on screen, what the kernel measures on it). After that
 * the comparison table, one row per callout — a mismatch is the row printed dark — then the
 * parameters, anything the kernel could not build as written, and what the four "checked by"
 * words mean. The numbers are those of cad/dimension-report.ts; nothing is computed here.
 *
 * Pictures arrive as JPEG or PNG data URLs with their pixel size (the window converts whatever
 * the drawing was — lib/reportPictures.ts). The built-in PDF fonts draw Latin-1 only, so text
 * goes through pdfText(): a Ø or a ° stays, an arrow or a tick is spelled out.
 */
import { jsPDF } from "jspdf";
import { describeSharp, describeTilts } from "../model-facts";
import {
  fmt, show, signed, verdictBreakdown, STATUS_LABEL, EVIDENCE_LABEL, LEGEND, TOLERANCE_NOTE,
  type DimensionReport, type ReportRow,
} from "../dimension-report";

export interface ReportPicture { name: string; dataUrl: string; w: number; h: number }
export interface ReportPdfInput {
  report: DimensionReport;
  /** The drawing's sheets. */
  sheets: ReportPicture[];
  /** Pictures of the model, named FRONT / TOP / RIGHT / ISOMETRIC. */
  views: ReportPicture[];
}

type RGB = [number, number, number];
const INK: RGB = [42, 43, 43], GREEN: RGB = [14, 115, 85], ACCENT: RGB = [16, 163, 126];
const PAPER: RGB = [236, 231, 208], GREY: RGB = [107, 107, 102], RULE: RGB = [214, 214, 208];
const WHITE: RGB = [255, 255, 255], FAINT: RGB = [247, 245, 236];

const PAGE_W = 210, PAGE_H = 297, M = 12, W = PAGE_W - 2 * M;
const TOP = 15, BOTTOM = PAGE_H - 15;
const MM = 0.3528;                     // one point, in mm
const LINE = 1.2;                      // line height, in font sizes

const REPLACE: Array<[RegExp, string]> = [
  [/[⌀∅]/g, "Ø"], [/[—–−‐‑]/g, "-"], [/→/g, "->"], [/←/g, "<-"], [/≤/g, "<="], [/≥/g, ">="], [/≈/g, "~"],
  [/…/g, "..."], [/•/g, "·"], [/[“”]/g, '"'], [/[‘’]/g, "'"], [/✓/g, "OK"], [/[✗✘]/g, "X"], [/ /g, " "],
];
/** Text the PDF's built-in fonts can draw. What they cannot is replaced by something readable, or by "?". */
export function pdfText(s: string): string {
  let out = s;
  for (const [from, to] of REPLACE) out = out.replace(from, to);
  // eslint-disable-next-line no-control-regex
  return out.replace(/[^\u0009\u000a -~¡-ÿ]/g, "?");
}

/** The radii of a list as "R4.00 × 8", a long list cut short and said to be. */
function radii(list: Array<{ radius: number; count: number }>, most = 14): string {
  if (list.length === 0) return "none";
  const shown = list.slice(0, most).map((x) => `R${fmt(x.radius)} × ${x.count}`).join("  ·  ");
  return list.length > most ? `${shown}  ·  and ${list.length - most} more` : shown;
}

export function buildReportPdf({ report: r, sheets, views }: ReportPdfInput): jsPDF {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  doc.setProperties({ title: pdfText(`Dimension report - ${r.title}`), subject: "2D drawing against 3D model", creator: "ANVIL DRAW 3D" });
  doc.setLineHeightFactor(LINE);
  let y = TOP;

  const font = (size: number, style: "normal" | "bold" = "normal", color: RGB = INK) => {
    doc.setFont("helvetica", style); doc.setFontSize(size); doc.setTextColor(color[0], color[1], color[2]);
  };
  const lh = (size: number) => size * MM * LINE;
  /** Wrapped to `width` in the font that is set. */
  const wrap = (text: string, width: number): string[] => doc.splitTextToSize(pdfText(text), width) as string[];
  /** Lines drawn with their TOP at `top` (jsPDF places text by its baseline). */
  const put = (lines: string | string[], x: number, top: number, size: number, align: "left" | "right" = "left") =>
    doc.text(lines, x, top + size * MM * 0.82, { align });
  const fill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const stroke = (c: RGB, w = 0.2) => { doc.setDrawColor(c[0], c[1], c[2]); doc.setLineWidth(w); };
  const need = (h: number, again?: () => void) => { if (y + h > BOTTOM) { doc.addPage(); y = TOP; again?.(); } };
  const section = (tag: string, title: string, x = M, width = W, at = y): number => {
    font(8, "bold", GREEN);
    put(`${tag}  ${title.toUpperCase()}`, x, at, 8);
    stroke(GREEN, 0.3);
    doc.line(x, at + 4.6, x + width, at + 4.6);
    return at + 7;
  };
  /**
   * A picture fitted into a box with a hairline round it; returns the height it took. A sheet
   * takes the height its shape needs (at most `maxH`); with `fixed` the box is `maxH` high
   * whatever the picture's shape, and the picture sits in its middle — views of the model, so
   * that they line up.
   */
  const picture = (p: ReportPicture, x: number, top: number, boxW: number, maxH: number, fixed = false): number => {
    const inset = fixed ? 1.5 : 0;
    const scale = Math.min((boxW - 2 * inset) / p.w, (maxH - 2 * inset) / p.h);
    const w = p.w * scale, h = p.h * scale;
    const boxH = fixed ? maxH : h;
    try { doc.addImage(p.dataUrl, p.dataUrl.startsWith("data:image/png") ? "PNG" : "JPEG", x + (boxW - w) / 2, top + (boxH - h) / 2, w, h, undefined, "FAST"); }
    catch { font(7, "normal", GREY); put(`(${pdfText(p.name)} could not be drawn)`, x + 2, top + 2, 7); }
    stroke(RULE, 0.2);
    doc.rect(x, top, boxW, boxH);
    return boxH;
  };
  /** key / value lines down one column; returns where the column ends. */
  const pairs = (x: number, top: number, width: number, rows: Array<[string, string]>): number => {
    const keyW = 31, valW = width - keyW - 2;
    let at = top;
    for (const [k, v] of rows) {
      font(7, "normal", GREY);
      const key = wrap(k, keyW);
      font(8);
      const val = wrap(v, valW);
      const h = Math.max(key.length * lh(7), val.length * lh(8)) + 1;
      if (at + h > BOTTOM) break;
      font(7, "normal", GREY); put(key, x, at + 0.25, 7);
      font(8); put(val, x + keyW + 2, at, 8);
      at += h;
    }
    return at;
  };

  /* ── Title and verdict ── */
  font(7.5, "bold", GREEN);
  put("DIMENSION REPORT  ·  2D DRAWING AGAINST 3D MODEL", M, y, 7.5);
  y += 5.5;
  font(17, "bold");
  const title = wrap(r.title, W);
  put(title, M, y, 17);
  y += title.length * lh(17) + 0.5;
  font(8.5, "normal", GREY);
  put(pdfText(`${new Date(r.createdAt).toLocaleString()}${r.drawing.name ? `  ·  drawing: ${r.drawing.name}` : ""}  ·  ANVIL DRAW 3D`), M, y, 8.5);
  y += 7;

  const tone = r.verdict.ok === null ? GREY : r.verdict.ok ? ACCENT : INK;
  font(12.5, "bold");
  const head = wrap(r.verdict.headline, W - 12);
  font(8.5);
  const sub = wrap(verdictBreakdown(r.verdict), W - 12);
  const boxH = 4 + head.length * lh(12.5) + sub.length * lh(8.5) + 3.5;
  fill(PAPER); doc.rect(M, y, W, boxH, "F");
  fill(tone); doc.rect(M, y, 1.8, boxH, "F");
  font(12.5, "bold"); put(head, M + 6, y + 4, 12.5);
  font(8.5); put(sub, M + 6, y + 4 + head.length * lh(12.5) + 0.6, 8.5);
  y += boxH + 3;
  if (r.stale) {
    font(7.5, "normal", GREY);
    const note = wrap("The script was edited after the engine compared it with the drawing; rows the engine stated may be out of date.", W);
    put(note, M, y, 7.5);
    y += note.length * lh(7.5) + 1;
  }
  y += 3;

  /* ── The drawing beside the model ── */
  const gap = 8, colW = (W - gap) / 2, xL = M, xR = M + colW + gap;
  let yL = section("[001]", "2D drawing", xL, colW);
  let yR = section("[002]", "3D model", xR, colW);
  for (const sheet of sheets.slice(0, 2)) yL += picture(sheet, xL, yL, colW, 64) + 2.5;
  const size = r.drawing.size;
  const stated = (n: number | undefined) => (n === undefined ? "-" : fmt(n));
  const kinds = (Object.entries(r.drawing.kinds) as Array<[string, number]>).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`).join(" · ");
  yL = pairs(xL, yL + 1, colW, [
    ["Drawing", r.drawing.name ?? "not attached in this session"],
    ["Part name", r.drawing.partName ?? "-"],
    ["Overall size (X × Y × Z)", [size.w, size.d, size.h].some((v) => v !== undefined) ? `${stated(size.w)} × ${stated(size.d)} × ${stated(size.h)} mm` : "not stated"],
    ["Material", r.drawing.material ?? "not stated"],
    ["Weight", r.drawing.massG !== null ? `${fmt(r.drawing.massG, 1)} g` : "not stated"],
    ["Callouts read", r.drawing.calloutCount ? `${r.drawing.calloutCount} - ${kinds}` : "none yet"],
    ...(r.drawing.note ? [["Note", r.drawing.note] as [string, string]] : []),
  ]);

  const main = views.find((v) => /iso/i.test(v.name)) ?? views[0];
  if (main) yR += picture(main, xR, yR, colW, 54, true) + 2;
  const small = views.filter((v) => v !== main).slice(0, 3);
  if (small.length > 0) {
    const each = (colW - 2 * 2) / 3;
    let tallest = 0;
    small.forEach((v, i) => {
      const x = xR + i * (each + 2);
      const h = picture(v, x, yR, each, 22, true);
      font(5.5, "bold", GREY); put(pdfText(v.name), x + 1, yR + 0.8, 5.5);
      tallest = Math.max(tallest, h);
    });
    yR += tallest + 2.5;
  }
  const m = r.model.metrics, f = r.model.facts;
  yR = pairs(xR, yR + 1, colW, m ? [
    ["Size (X × Y × Z)", `${fmt(m.w)} × ${fmt(m.d)} × ${fmt(m.h)} mm`],
    ["Volume", `${fmt(m.volumeMm3 / 1000)} cm³`],
    ["Surface area", `${fmt(m.surfaceAreaMm2 / 100)} cm²`],
    ["Weight", r.model.massG !== null ? `${fmt(r.model.massG, 1)} g · ${r.model.material}` : "-"],
    ...(f ? [
      ["Faces · edges", `${f.faceCount} (${f.surfaces.map((s) => `${s.type} ${s.count}`).join(", ")}) · ${f.edgeCount}`],
      ["Cylindrical faces", radii(f.cylinders)],
      ...(f.spheres.length ? [["Spherical faces", radii(f.spheres)]] : []),
      ["Circular edges", radii(f.circles)],
      ...(["x", "y", "z"] as const).filter((a) => f.planes[a].length > 0).map((a) => {
        const at = f.planes[a];
        return [`Flat faces at ${a.toUpperCase()}`, at.length > 12 ? `${at.slice(0, 11).map((v) => fmt(v)).join(" · ")} · and ${at.length - 11} more` : at.map((v) => fmt(v)).join(" · ")];
      }),
      ...(f.tilted.length ? [["Tilted flat faces", describeTilts(f.tilted)]] : []),
      ...(f.sharp ? [["Sharp edges", describeSharp(f.sharp)]] : []),
    ] as Array<[string, string]> : [["Faces and radii", "not read for this model"] as [string, string]]),
  ] : [["Size", "no geometry on screen"]]);
  y = Math.max(yL, yR) + 5;

  /* ── Drawing against model ── */
  const cols: Array<{ title: string; w: number; right?: boolean }> = [
    { title: "#", w: 6 }, { title: "Callout", w: 27 }, { title: "What it dimensions", w: 42 },
    { title: "Drawing", w: 18, right: true }, { title: "Model", w: 19, right: true }, { title: "Diff.", w: 12, right: true },
    { title: "Result", w: 21 }, { title: "Checked by", w: 41 },
  ];
  const xs: number[] = [];
  cols.reduce((x, c) => { xs.push(x); return x + c.w; }, M);
  const PAD = 1.2;
  const tableHead = () => {
    font(6.5, "bold", GREY);
    cols.forEach((c, i) => put(c.title.toUpperCase(), c.right ? xs[i]! + c.w - PAD : xs[i]! + PAD, y, 6.5, c.right ? "right" : "left"));
    stroke(INK, 0.4);
    doc.line(M, y + 3.6, M + W, y + 3.6);
    y += 4.4;
  };
  const rows: ReportRow[] = [...r.overall, ...r.callouts];
  need(26);
  y = section("[003]", "Drawing against model");
  if (rows.length === 0) {
    font(8, "normal", GREY);
    const none = wrap("No drawing figures have been compared with this model. Open Report in the app and choose \"Compare with a drawing\" to fill this table.", W);
    put(none, M, y, 8);
    y += none.length * lh(8) + 3;
  } else {
    tableHead();
    rows.forEach((row, i) => {
      const bad = row.status === "mismatch";
      const text: RGB = bad ? WHITE : INK, quiet: RGB = bad ? WHITE : GREY;
      font(7.5, "bold"); const callout = wrap(row.callout, cols[1]!.w - 2 * PAD);
      font(7.5); const what = wrap(row.what || "-", cols[2]!.w - 2 * PAD);
      const drawing = wrap(show(row.drawing, row.unit), cols[3]!.w - 2 * PAD);
      const model = wrap(show(row.model, row.unit), cols[4]!.w - 2 * PAD);
      font(6.5); const note = wrap(row.evidenceNote, cols[7]!.w - 2 * PAD);
      const h = Math.max(callout.length * lh(7.5), what.length * lh(7.5), drawing.length * lh(7.5), model.length * lh(7.5), lh(6.5) + note.length * lh(6.5)) + 2.2;
      need(h, () => { y = section("[003]", "Drawing against model (continued)"); tableHead(); });
      if (bad) { fill(INK); doc.rect(M, y, W, h, "F"); }
      else if (row.status === "unclear") { fill(FAINT); doc.rect(M, y, W, h, "F"); }
      const top = y + 1.1;
      font(7.5, "normal", quiet); put(String(i + 1), xs[0]! + PAD, top, 7.5);
      font(7.5, "bold", text); put(callout, xs[1]! + PAD, top, 7.5);
      font(7.5, "normal", text); put(what, xs[2]! + PAD, top, 7.5);
      put(drawing, xs[3]! + cols[3]!.w - PAD, top, 7.5, "right");
      put(model, xs[4]! + cols[4]!.w - PAD, top, 7.5, "right");
      put(row.delta === null ? "-" : signed(row.delta), xs[5]! + cols[5]!.w - PAD, top, 7.5, "right");
      font(7, "bold", bad ? WHITE : row.status === "unclear" ? GREY : GREEN);
      put(STATUS_LABEL[row.status].toUpperCase(), xs[6]! + PAD, top + 0.1, 7);
      font(6.5, "bold", text); put(EVIDENCE_LABEL[row.evidence].toUpperCase(), xs[7]! + PAD, top + 0.2, 6.5);
      font(6.5, "normal", quiet); put(note, xs[7]! + PAD, top + 0.2 + lh(6.5), 6.5);
      stroke(RULE, 0.15);
      doc.line(M, y + h, M + W, y + h);
      y += h;
    });
    y += 2.5;
  }
  if (r.engine?.summary) {
    font(7.5, "normal", GREY);
    const said = wrap(`Comparison${r.engine.at ? ` of ${new Date(r.engine.at).toLocaleString()}` : ""}: ${r.engine.summary}`, W);
    need(said.length * lh(7.5) + 2);
    put(said, M, y, 7.5);
    y += said.length * lh(7.5) + 2;
  }

  /* ── Parameters ── */
  if (r.model.params.length > 0) {
    need(16);
    y = section("[004]", `Parameters · ${r.model.params.length}`) ;
    const half = (W - gap) / 2;
    const perCol = Math.ceil(r.model.params.length / 2);
    let top = y, lowest = y;
    r.model.params.forEach((p, i) => {
      if (i === perCol) top = y;
      const x = i < perCol ? M : M + half + gap;
      font(7.5);
      const label = wrap(p.label, half - 34);
      const h = label.length * lh(7.5) + 1.2;
      if (top + h > BOTTOM) return;
      put(label, x, top, 7.5);
      font(7.5, p.edited ? "bold" : "normal", p.edited ? GREEN : INK);
      put(`${fmt(p.value)}${p.edited ? `  (script: ${fmt(p.defaultVal)})` : ""}`, x + half, top, 7.5, "right");
      top += h;
      lowest = Math.max(lowest, top);
    });
    y = lowest + 4;
  }

  /* ── What the kernel could not build as written ── */
  if (r.model.kernelNotes.length > 0) {
    need(14);
    y = section("[005]", "Not built as written");
    font(8);
    for (const n of r.model.kernelNotes) {
      const note = wrap(`·  ${n}`, W);
      need(note.length * lh(8) + 1);
      put(note, M, y, 8);
      y += note.length * lh(8) + 1;
    }
    y += 3;
  }

  /* ── What the words mean ── */
  font(6.8, "normal", GREY);
  const legend = wrap(`${LEGEND.map(([word, meaning]) => `${word}: ${meaning}`).join("  ")}  ${TOLERANCE_NOTE}`, W);
  need(legend.length * lh(6.8) + 4);
  stroke(RULE, 0.2);
  doc.line(M, y, M + W, y);
  put(legend, M, y + 1.8, 6.8);

  /* ── Every page: what this is, and which page ── */
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    stroke(RULE, 0.2);
    doc.line(M, PAGE_H - 11, M + W, PAGE_H - 11);
    font(6.8, "normal", GREY);
    put(pdfText(`ANVIL DRAW 3D  ·  Dimension report  ·  ${r.title}`), M, PAGE_H - 9.6, 6.8);
    put(`Page ${p} of ${pages}`, M + W, PAGE_H - 9.6, 6.8, "right");
  }
  return doc;
}

/** Builds the report and hands it to the browser as a download. */
export function downloadReportPdf(input: ReportPdfInput, fileName: string): void {
  buildReportPdf(input).save(fileName);
}
