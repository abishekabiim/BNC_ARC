/**
 * Lay a PDF page's text items back out as lines.
 *
 * CAD tools export drawings as vector PDFs whose dimension text is real text —
 * "120", "Ø10 THRU", "R5", "2× M6" — so reading it here gives the engine the
 * exact numbers the drawing carries instead of an OCR of a downscaled page.
 * pdf.js hands the items back in content-stream order with a position each;
 * this puts them on lines, top of the page first, left to right.
 */
export interface PdfTextItem {
  str: string;
  /** pdf.js text matrix — [a, b, c, d, x, y]; x/y are the baseline origin in PDF units. */
  transform: number[];
  width?: number;
}

/** Items whose baselines sit within this many PDF units share a line. */
const LINE_TOLERANCE = 2.5;
/** A horizontal gap (PDF units) below this means two items are one word ("Ø" + "10"). */
const WORD_GAP = 1.0;
/** Enough for any single drawing sheet; keeps a text-heavy datasheet page from bloating the request. */
export const MAX_PDF_TEXT_CHARS = 20_000;

export function layoutPdfText(items: PdfTextItem[], maxChars = MAX_PDF_TEXT_CHARS): string {
  const placed = items
    .filter((it) => it.str && it.str.trim() && Array.isArray(it.transform) && it.transform.length >= 6)
    .map((it) => ({ str: it.str, x: it.transform[4]!, y: it.transform[5]!, w: it.width ?? 0 }));
  if (!placed.length) return "";

  // PDF y grows upward: highest baseline = top line.
  placed.sort((a, b) => b.y - a.y);
  const lines: (typeof placed)[] = [];
  for (const it of placed) {
    const cur = lines[lines.length - 1];
    if (cur && cur[0]!.y - it.y <= LINE_TOLERANCE) cur.push(it);
    else lines.push([it]);
  }

  const out: string[] = [];
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    let text = "";
    let prevEnd = Number.NEGATIVE_INFINITY;
    for (const it of line) {
      text += text && it.x - prevEnd > WORD_GAP ? ` ${it.str}` : it.str;
      prevEnd = it.x + it.w;
    }
    text = text.replace(/\s+/g, " ").trim();
    if (text) out.push(text);
  }
  return out.join("\n").slice(0, maxChars);
}
