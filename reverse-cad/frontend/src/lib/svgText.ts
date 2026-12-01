/**
 * An SVG drawing's page size and its text.
 *
 * CAD tools (TechDraw, Inkscape, AutoCAD, SolidWorks…) export drawings as SVG with the
 * dimension text as real <text>, as a vector PDF carries it. svgTextItems() hands that text
 * over as PDF-style items (points, y up) so layoutPdfText lays both formats out the same
 * way and the engine gets the drawing's own numbers. Text drawn as outlines has none, like
 * a scan.
 *
 * Everything here reads the parsed tree only: nothing is put into the page, so an SVG's
 * scripts and event handlers never run.
 */
import type { PdfTextItem } from "./pdfText";

/** The parts of a parsed SVG node this reads (a DOMParser document's nodes satisfy it). */
export interface SvgNode {
  nodeType: number;
  nodeName: string;
  textContent: string | null;
  childNodes: ArrayLike<SvgNode>;
  getAttribute?(name: string): string | null;
}

/** An SVG matrix(a b c d e f). */
type Mat = [number, number, number, number, number, number];

const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];

const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

/** A `transform` attribute as one matrix; a function it cannot read is left out. */
export function parseTransform(s: string | null | undefined): Mat {
  let m = IDENTITY;
  for (const [, fn, args] of (s ?? "").matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const v = args!.split(/[\s,]+/).filter(Boolean).map(Number);
    if (!v.length || v.some((x) => !Number.isFinite(x))) continue;
    const rad = (v[0] ?? 0) * Math.PI / 180;
    let t: Mat | null = null;
    if (fn === "matrix" && v.length === 6) t = v as Mat;
    else if (fn === "translate") t = [1, 0, 0, 1, v[0]!, v[1] ?? 0];
    else if (fn === "scale") t = [v[0]!, 0, 0, v[1] ?? v[0]!, 0, 0];
    else if (fn === "rotate") {
      const c = Math.cos(rad), sn = Math.sin(rad), cx = v[1] ?? 0, cy = v[2] ?? 0;
      t = mul(mul([1, 0, 0, 1, cx, cy], [c, sn, -sn, c, 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    } else if (fn === "skewX") t = [1, 0, Math.tan(rad), 1, 0, 0];
    else if (fn === "skewY") t = [1, Math.tan(rad), 0, 1, 0, 0];
    if (t) m = mul(m, t);
  }
  return m;
}

const PX_PER: Record<string, number> = { "": 1, px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 };

/** A length in CSS px (`em` against `em`); null for a percentage, nothing or nonsense. */
export function lengthPx(s: string | null | undefined, em = 16): number | null {
  const m = s?.trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in|em)?$/i);
  if (!m) return null;
  const unit = (m[2] ?? "").toLowerCase();
  const v = Number(m[1]) * (unit === "em" ? em : PX_PER[unit]!);
  return Number.isFinite(v) ? v : null;
}

const attr = (n: SvgNode, name: string): string | null => n.getAttribute?.(name) ?? null;
/** The element's name without a namespace prefix ("svg:text" → "text"), lower case. */
const tag = (n: SvgNode): string => n.nodeName.replace(/^.*:/, "").toLowerCase();
/** The first number of an x / y list ("10 12 14" → 10). */
const first = (s: string | null, em: number): number | null => lengthPx(s?.trim().split(/[\s,]+/)[0], em);

/** The page: its size in CSS px and the user-space box drawn onto it. */
export interface SvgFrame {
  width: number;
  height: number;
  viewBox: [number, number, number, number];
}

export function svgFrame(svg: SvgNode): SvgFrame {
  const vb = (attr(svg, "viewBox") ?? "").split(/[\s,]+/).filter(Boolean).map(Number);
  const hasBox = vb.length === 4 && vb.every(Number.isFinite) && vb[2]! > 0 && vb[3]! > 0;
  const pos = (v: number | null) => (v && v > 0 ? v : null);
  let w = pos(lengthPx(attr(svg, "width")));
  let h = pos(lengthPx(attr(svg, "height")));
  if (hasBox) {
    const [, , bw, bh] = vb as [number, number, number, number];
    if (w && !h) h = (w * bh) / bw;
    else if (h && !w) w = (h * bw) / bh;
    else if (!w && !h) { w = bw; h = bh; }
    return { width: w!, height: h!, viewBox: vb as SvgFrame["viewBox"] };
  }
  // No viewBox: user units are px. 300 × 150 is what a browser gives an SVG with no size.
  w ??= 300;
  h ??= 150;
  return { width: w, height: h, viewBox: [0, 0, w, h] };
}

/** Never text on the sheet: definitions, metadata, and what a browser does not draw. */
const SKIP = new Set(["defs", "symbol", "clippath", "mask", "marker", "pattern", "metadata", "title", "desc", "style", "script", "foreignobject"]);

/** A run of text's width when the file does not say: about half an em per character. */
const CHAR_EM = 0.55;

/**
 * Every piece of text on the sheet as a PDF text item: its baseline origin in points from
 * the page's bottom left, and an estimated width.
 */
export function svgTextItems(svg: SvgNode, frame = svgFrame(svg)): PdfTextItem[] {
  const [bx, by, bw, bh] = frame.viewBox;
  // preserveAspectRatio's default (xMidYMid meet): uniform scale, centred.
  const s = Math.min(frame.width / bw, frame.height / bh);
  const root: Mat = [s, 0, 0, s, (frame.width - bw * s) / 2 - bx * s, (frame.height - bh * s) / 2 - by * s];
  const PT = 0.75; // pt per CSS px
  const items: PdfTextItem[] = [];

  const fontOf = (n: SvgNode, inherited: number): number => {
    const style = attr(n, "style")?.match(/font-size\s*:\s*([^;]+)/i)?.[1];
    return lengthPx(style ?? attr(n, "font-size"), inherited) ?? inherited;
  };

  const emit = (str: string, x: number, y: number, m: Mat, font: number) => {
    if (!str.trim()) return;
    const px = m[0] * x + m[2] * y + m[4];
    const py = m[1] * x + m[3] * y + m[5];
    const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    items.push({
      str: str.replace(/\s+/g, " ").trim(),
      transform: [1, 0, 0, 1, px * PT, (frame.height - py) * PT],
      width: str.trim().length * font * CHAR_EM * scale * PT,
    });
  };

  const text = (node: SvgNode, m: Mat, font: number) => {
    let x = first(attr(node, "x"), font) ?? 0;
    let y = first(attr(node, "y"), font) ?? 0;
    let run = "";
    let at: [number, number] = [x, y];
    let runFont = font;
    const flush = () => { emit(run, at[0], at[1], m, runFont); run = ""; };
    const walk = (n: SvgNode, f: number) => {
      for (const c of Array.from(n.childNodes)) {
        if (c.nodeType === 3) { if (!run) runFont = f; run += c.textContent ?? ""; continue; }
        if (c.nodeType !== 1 || SKIP.has(tag(c))) continue;
        const cf = fontOf(c, f);
        // A tspan placed on its own (x / y, or dy for the next line) starts a new run.
        const cx = first(attr(c, "x"), cf), cy = first(attr(c, "y"), cf), dy = first(attr(c, "dy"), cf);
        if (cx !== null || cy !== null || dy) {
          flush();
          x = cx ?? x;
          y = cy ?? y + (dy ?? 0);
          at = [x, y];
        }
        walk(c, cf);
      }
    };
    walk(node, font);
    flush();
  };

  const visit = (node: SvgNode, m: Mat, font: number) => {
    for (const c of Array.from(node.childNodes)) {
      if (c.nodeType !== 1) continue;
      const name = tag(c);
      if (SKIP.has(name) || attr(c, "display") === "none") continue;
      let cm = mul(m, parseTransform(attr(c, "transform")));
      if (name === "svg") cm = mul(cm, [1, 0, 0, 1, lengthPx(attr(c, "x")) ?? 0, lengthPx(attr(c, "y")) ?? 0]);
      const cf = fontOf(c, font);
      if (name === "text") text(c, cm, cf);
      else visit(c, cm, cf);
    }
  };

  visit(svg, mul(root, parseTransform(attr(svg, "transform"))), fontOf(svg, 16));
  return items;
}
