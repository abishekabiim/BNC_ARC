/**
 * Pictures for the report PDF: whatever a drawing sheet or a view of the model is — a data
 * URL, a file the backend serves, PNG, WebP — becomes a JPEG on white with its pixel size
 * known, no larger than it needs to be on an A4 page. (The PDF library draws JPEG and PNG
 * only, and four full-size PNG captures of the viewport make a report nobody can mail.)
 */
import type { ReportPicture } from "../cad/export/reportPdf";

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("the picture could not be loaded"));
    img.src = src;
  });
}

/**
 * Where the picture stops being white: the box round everything that is not background, with
 * a little air. A view of the model is rendered with the model small in a wide white frame;
 * in the report it should fill its place. Null when the picture is white all over.
 */
export function inkBox(data: Uint8ClampedArray, w: number, h: number, pad = 0.04): { x: number; y: number; w: number; h: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (data[i]! < 246 || data[i + 1]! < 246 || data[i + 2]! < 246) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const air = Math.round(Math.max(x1 - x0, y1 - y0) * pad) + 2;
  const bx = Math.max(0, x0 - air), by = Math.max(0, y0 - air);
  return { x: bx, y: by, w: Math.min(w, x1 + air + 1) - bx, h: Math.min(h, y1 + air + 1) - by };
}

/**
 * One picture as a JPEG whose longer side is at most `maxSide` px; null if it cannot be read.
 * `crop`: cut the white frame away first (views of the model; never a drawing sheet).
 */
export async function asJpeg(name: string, src: string, maxSide = 1800, crop = false, quality = 0.88): Promise<ReportPicture | null> {
  try {
    const img = await load(src);
    const w0 = img.naturalWidth, h0 = img.naturalHeight;
    if (!w0 || !h0) return null;
    let from = { x: 0, y: 0, w: w0, h: h0 };
    if (crop) {
      const whole = document.createElement("canvas");
      whole.width = w0; whole.height = h0;
      const c = whole.getContext("2d", { willReadFrequently: true });
      if (c) {
        c.fillStyle = "#ffffff"; c.fillRect(0, 0, w0, h0);
        c.drawImage(img, 0, 0);
        from = inkBox(c.getImageData(0, 0, w0, h0).data, w0, h0) ?? from;
      }
    }
    const scale = Math.min(1, maxSide / Math.max(from.w, from.h));
    const w = Math.max(1, Math.round(from.w * scale)), h = Math.max(1, Math.round(from.h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, from.x, from.y, from.w, from.h, 0, 0, w, h);
    return { name, dataUrl: canvas.toDataURL("image/jpeg", quality), w, h };
  } catch {
    return null;
  }
}

/** Several of them, in order; one that cannot be read is left out, not the report left unmade. */
export async function asJpegs(sources: Array<{ name: string; src: string }>, maxSide?: number, crop = false): Promise<ReportPicture[]> {
  const out: ReportPicture[] = [];
  for (const s of sources) {
    const p = await asJpeg(s.name, s.src, maxSide, crop);
    if (p) out.push(p);
  }
  return out;
}
