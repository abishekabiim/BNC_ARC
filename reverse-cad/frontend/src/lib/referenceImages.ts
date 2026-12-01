/**
 * A drawing, photo, PDF or SVG the user hands over → the reference images the ARC engine
 * models from. Shared by the chat's attach button and the top bar's
 * "2D drawing → Parametric" entry, so both send the engine exactly the same thing.
 */
import { downscaleImageBlob, blobToBase64, DOWNSCALE_MAX_DIM, DOWNSCALE_QUALITY } from "./imageUtils";
import { layoutPdfText, type PdfTextItem } from "./pdfText";
import { svgFrame, svgTextItems } from "./svgText";

export const REFERENCE_IMAGE_MIME = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const PDF_MIME = "application/pdf";
export const SVG_MIME = "image/svg+xml";
// Total images/pages accepted per request — mirrors MAX_IMAGES_PER_REQUEST in
// backend/src/index.ts (7: 1 reference photo + 6 rendered angle shots from the
// Image Generate tab). Balances "several angles of one object" or "a few PDF
// pages" against attention dilution + payload/token/retry blowup.
export const MAX_REFERENCE_IMAGES = 7;
// Pages rasterized per PDF, independent of MAX_REFERENCE_IMAGES — avoids wastefully
// rendering a huge PDF before the overall cap trims it further.
export const MAX_PDF_PAGES = 10;
/** `accept` for a file input that takes a drawing (".svg" too: Windows may not type an SVG). */
export const REFERENCE_ACCEPT = [...REFERENCE_IMAGE_MIME, PDF_MIME, SVG_MIME, ".svg"].join(",");

export interface ReferenceImage {
  base64: string;
  mime: string;
  /** Preview URL; the caller owns it (revoke it when the image is dropped). */
  objectUrl: string;
  name: string;
  /** Original filename when the image is one page of a PDF. */
  sourceFile?: string;
  /** The page's own text — every dimension string, exactly — when it came from a vector PDF. */
  text?: string;
}

export const isPdfFile = (file: File): boolean =>
  file.type === PDF_MIME || file.name.toLowerCase().endsWith(".pdf");

export const isSvgFile = (file: File): boolean =>
  file.type === SVG_MIME || file.name.toLowerCase().endsWith(".svg");

export const isReferenceImageFile = (file: File): boolean => REFERENCE_IMAGE_MIME.includes(file.type);

/** One image file → one reference image, downscaled the way the engine expects. */
export async function imageFileToReference(file: File): Promise<ReferenceImage> {
  let blob: Blob = file;
  try {
    blob = await downscaleImageBlob(file);
  } catch {
    blob = file; // downscale failed — fall back to the original file
  }
  return {
    base64: await blobToBase64(blob),
    mime: blob.type || file.type,
    objectUrl: URL.createObjectURL(blob),
    name: file.name,
  };
}

/**
 * A PDF → one reference image per page, up to `maxPages`. `onPage` gets each page as
 * it is rendered; returning false stops (that page's preview URL is released here).
 */
export async function pdfToReferences(
  file: File,
  maxPages: number,
  onPage?: (page: ReferenceImage) => boolean,
): Promise<{ pages: ReferenceImage[]; totalPages: number }> {
  const pdfjsLib = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const totalPages = pdf.numPages;
  const pages: ReferenceImage[] = [];

  for (let pageNum = 1; pageNum <= Math.min(totalPages, maxPages); pageNum++) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.max(0.1, DOWNSCALE_MAX_DIM / Math.max(baseViewport.width, baseViewport.height));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    await page.render({ canvasContext: ctx, viewport }).promise;
    // CAD tools export drawings as vector PDFs whose dimensions are real
    // text. Hand that to the engine so the numbers it builds to are the
    // drawing's own, not an OCR of a downscaled page. Scans have none.
    let text: string | undefined;
    try {
      const content = await page.getTextContent();
      text = layoutPdfText(content.items as unknown as PdfTextItem[]) || undefined;
    } catch { /* no text layer */ }
    const blob: Blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas.toBlob failed"))), "image/jpeg", DOWNSCALE_QUALITY);
    });
    const ref: ReferenceImage = {
      base64: await blobToBase64(blob),
      mime: "image/jpeg",
      objectUrl: URL.createObjectURL(blob),
      name: `${file.name} p.${pageNum}`,
      sourceFile: file.name,
      text,
    };
    if (onPage && !onPage(ref)) {
      URL.revokeObjectURL(ref.objectUrl);
      break;
    }
    pages.push(ref);
  }
  return { pages, totalPages };
}

/**
 * An SVG drawing → one reference image, drawn as a PDF page is (its longer side
 * DOWNSCALE_MAX_DIM px, on white), with its text the way a vector PDF's is read.
 * It is drawn through an <img>, where an SVG's scripts and links do not run.
 */
export async function svgToReference(file: File): Promise<ReferenceImage> {
  const doc = new DOMParser().parseFromString(await file.text(), SVG_MIME);
  const svg = doc.documentElement;
  if (doc.getElementsByTagName("parsererror").length || svg.localName !== "svg") {
    throw new Error(`"${file.name}" is not a readable SVG`);
  }
  const frame = svgFrame(svg);
  let text: string | undefined;
  try {
    text = layoutPdfText(svgTextItems(svg, frame)) || undefined;
  } catch { /* text it cannot place: the picture is still the drawing */ }

  const scale = DOWNSCALE_MAX_DIM / Math.max(frame.width, frame.height);
  const w = Math.max(1, Math.round(frame.width * scale));
  const h = Math.max(1, Math.round(frame.height * scale));
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", String(h));
  if (!svg.getAttribute("viewBox")) svg.setAttribute("viewBox", frame.viewBox.join(" "));
  const svgUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: SVG_MIME }));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  try {
    const img = new Image();
    img.src = svgUrl;
    await img.decode();
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    ctx.fillStyle = "#ffffff"; // a drawing's background is usually transparent: JPEG would make it black
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas.toBlob failed"))), "image/jpeg", DOWNSCALE_QUALITY);
  });
  return {
    base64: await blobToBase64(blob),
    mime: "image/jpeg",
    objectUrl: URL.createObjectURL(blob),
    name: file.name,
    text,
  };
}

/**
 * Any mix of image, PDF and SVG files → reference images, at most `max` in all.
 * Files that are neither are skipped; `skipped` names them so the caller can say so.
 */
export async function filesToReferences(
  files: File[],
  max: number,
  maxPdfPages: number,
): Promise<{ images: ReferenceImage[]; skipped: string[]; truncated: boolean }> {
  const images: ReferenceImage[] = [];
  const skipped: string[] = [];
  let truncated = false;
  for (const file of files) {
    if (images.length >= max) { truncated = true; break; }
    if (isPdfFile(file)) {
      const room = max - images.length;
      const { pages, totalPages } = await pdfToReferences(file, Math.min(maxPdfPages, room));
      images.push(...pages);
      if (pages.length < totalPages) truncated = true;
    } else if (isSvgFile(file)) {
      images.push(await svgToReference(file));
    } else if (isReferenceImageFile(file)) {
      images.push(await imageFileToReference(file));
    } else {
      skipped.push(file.name);
    }
  }
  return { images, skipped, truncated };
}
