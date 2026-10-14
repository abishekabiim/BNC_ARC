/**
 * "Is this drawing already built?" — answered from the DRAWING, not the name.
 *
 * `reference-folders.ts` resolves a TEXT prompt against the library by folder
 * name. An image build had no equivalent: the worker was told to build from the
 * reference alone and never open a folder, so re-sending a drawing rebuilt the
 * same part from scratch — and, because the backend keys the save on the name
 * the worker reports, a rebuild under a name that already existed OVERWROTE a
 * different part (request #56, 2026-09-21: a Ø75-eye link was destroyed by an
 * unrelated bracket that happened to be called "fork eye bracket").
 *
 * So the library is now searched by CONTENT. Every stored drawing under
 * `assets/references/<slug>/image/` is hashed and its pixel size read from the
 * file header; an incoming upload that hashes the same is the same drawing, and
 * the worker is handed the stored model to improve instead of a blank sheet.
 *
 * Two confidences, because byte equality is sufficient but not necessary:
 *   - `exact`  — identical SHA-256. The same file; no judgement needed.
 *   - `likely` — same pixel dimensions, different bytes (a re-encode, a
 *                re-export, a screenshot round-trip). The worker can SEE, so it
 *                is asked to compare the two images and decide, which is a far
 *                better judge than any pixel heuristic this module could apply.
 *
 * Deliberately no perceptual hash: it would need a JPEG/PNG decoder this
 * package does not have, and a wrong "same drawing" verdict is the expensive
 * error — it hands the worker the wrong part to edit.
 */
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

/** One drawing already stored in the reference library. */
export type StoredImage = {
  /** Folder name on disk, e.g. "vee-notch-eye-link". */
  folder: string;
  /** Absolute path to the folder. */
  dir: string;
  /** Absolute path to the image file. */
  file: string;
  sha256: string;
  bytes: number;
  width: number | null;
  height: number | null;
};

export type ImageMatch = {
  folder: string;
  dir: string;
  /** Absolute path to the folder's DSL, when it has one. */
  dslPath: string | null;
  /** Absolute path to target.json, when it has one. */
  targetPath: string | null;
  /** The stored drawing that matched. */
  storedImage: string;
  /** The uploaded drawing it matched. */
  incomingImage: string;
  confidence: "exact" | "likely";
  reason: string;
};

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"]);

/**
 * Pixel size straight out of the file header — no decoding.
 *
 * PNG carries it in the IHDR at a fixed offset. JPEG needs a walk through the
 * marker segments to the frame header, because the thumbnail and EXIF blocks
 * come first and any of them may be any length.
 */
export function imageDimensions(buf: Buffer): { width: number; height: number } | null {
  // PNG: 8-byte signature, then IHDR length+type, then width/height as BE32.
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // JPEG: SOI, then segments. SOFn holds the size; SOF4/8/12 are not frames.
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }          // resync on padding
      const marker = buf[i + 1];
      if (marker === 0xff) { i++; continue; }           // fill byte
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      if (marker === 0xda || marker === 0xd9) break;    // scan data — past the header
      const len = buf.readUInt16BE(i + 2);
      if (len < 2) break;
      const isFrame = (marker >= 0xc0 && marker <= 0xcf)
        && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isFrame) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      i += 2 + len;
    }
  }
  return null;
}

/** Hash and measure one image file. Returns null for anything unreadable. */
export function signatureOf(file: string): Omit<StoredImage, "folder" | "dir" | "file"> | null {
  try {
    const buf = fs.readFileSync(file);
    const dims = imageDimensions(buf);
    return {
      sha256: crypto.createHash("sha256").update(buf).digest("hex"),
      bytes: buf.length,
      width: dims?.width ?? null,
      height: dims?.height ?? null,
    };
  } catch { return null; }
}

/** Every drawing stored under `<referencesDir>/<slug>/image/`. */
export function listStoredImages(referencesDir: string): StoredImage[] {
  let slugs: string[];
  try {
    slugs = fs.readdirSync(referencesDir, { withFileTypes: true })
      .filter((e) => e.isDirectory()).map((e) => e.name);
  } catch { return []; }

  const out: StoredImage[] = [];
  for (const folder of slugs) {
    const dir = path.join(referencesDir, folder);
    const imageDir = path.join(dir, "image");
    let files: string[];
    try { files = fs.readdirSync(imageDir); } catch { continue; }
    for (const name of files) {
      if (!IMAGE_EXT.has(path.extname(name).toLowerCase())) continue;
      const file = path.join(imageDir, name);
      const sig = signatureOf(file);
      if (sig) out.push({ folder, dir, file, ...sig });
    }
  }
  return out;
}

/** The folder's DSL — longest-lived first, matching reference-folders.ts. */
function dslIn(dir: string): string | null {
  try {
    const cad = path.join(dir, "cad");
    const files = fs.readdirSync(cad).filter((f) => f.toLowerCase().endsWith(".dsl"));
    if (files.length === 0) return null;
    const slug = path.basename(dir);
    const preferred = files.find((f) => f === `${slug}.dsl`) ?? files[0];
    return path.join(cad, preferred);
  } catch { return null; }
}

/**
 * Match an upload against the library.
 *
 * At most one match per folder, best confidence first, so a folder holding
 * several views of one part cannot report itself repeatedly.
 */
export function matchIncomingImages(incoming: string[], stored: StoredImage[]): ImageMatch[] {
  const byFolder = new Map<string, ImageMatch>();
  const rank = (c: ImageMatch["confidence"]) => (c === "exact" ? 0 : 1);
  // How many drawings each folder holds. A folder holding ONE drawing is an
  // unambiguous home for it; a folder holding several may have collected a
  // drawing that belongs to a different part (exactly how #56 went wrong), so
  // it is the weaker candidate when both claim the same image.
  const imagesPerFolder = new Map<string, number>();
  for (const s of stored) imagesPerFolder.set(s.folder, (imagesPerFolder.get(s.folder) ?? 0) + 1);

  for (const inc of incoming) {
    const sig = signatureOf(inc);
    if (!sig) continue;
    for (const s of stored) {
      let confidence: ImageMatch["confidence"] | null = null;
      let reason = "";
      if (s.sha256 === sig.sha256) {
        confidence = "exact";
        reason = "byte-identical (same SHA-256)";
      } else if (
        s.width != null && s.height != null && sig.width != null && sig.height != null
        && s.width === sig.width && s.height === sig.height
      ) {
        confidence = "likely";
        reason = `same pixel size ${sig.width} x ${sig.height}, different bytes `
          + `(${sig.bytes} vs ${s.bytes}) — a re-encode, or a different drawing exported the same way`;
      }
      if (!confidence) continue;
      const prev = byFolder.get(s.folder);
      if (prev && rank(prev.confidence) <= rank(confidence)) continue;
      byFolder.set(s.folder, {
        folder: s.folder,
        dir: s.dir,
        dslPath: dslIn(s.dir),
        targetPath: fs.existsSync(path.join(s.dir, "target.json")) ? path.join(s.dir, "target.json") : null,
        storedImage: s.file,
        incomingImage: inc,
        confidence,
        reason,
      });
    }
  }
  return [...byFolder.values()].sort((a, b) =>
    rank(a.confidence) - rank(b.confidence)
    // A folder with a model beats one without — there is nothing to start from otherwise.
    || Number(!a.dslPath) - Number(!b.dslPath)
    || (imagesPerFolder.get(a.folder) ?? 0) - (imagesPerFolder.get(b.folder) ?? 0)
    || a.folder.localeCompare(b.folder));
}

/** "84 x 36 x 30 mm — Obround eye ramped fork bracket", read from target.json. */
function describeTarget(targetPath: string | null): string | null {
  if (!targetPath) return null;
  try {
    const t = JSON.parse(fs.readFileSync(targetPath, "utf8")) as Record<string, unknown>;
    const n = (k: string) => (typeof t[k] === "number" ? (t[k] as number) : null);
    const size = [n("w"), n("d"), n("h")].every((v) => v != null)
      ? `${n("w")} x ${n("d")} x ${n("h")} mm`
      : null;
    const name = typeof t.name === "string" ? t.name : null;
    return [size, name && `"${name}"`].filter(Boolean).join(" — ") || null;
  } catch { return null; }
}

/**
 * The verdict, written for the worker.
 *
 * An exact hit is an instruction: open that model and improve it. A likely hit
 * is a question the worker is equipped to answer by looking, so it is posed as
 * one rather than guessed at here.
 */
export function formatImageMatchBriefing(matches: ImageMatch[], repoRoot: string): string | null {
  if (matches.length === 0) return null;
  const rel = (p: string) => path.relative(repoRoot, p).split(path.sep).join("/");
  const exact = matches.filter((m) => m.confidence === "exact");
  const likely = matches.filter((m) => m.confidence === "likely");
  const out: string[] = [];

  if (exact.length > 0) {
    const m = exact[0]!;
    const target = describeTarget(m.targetPath);
    out.push(
      `STORED DRAWING MATCH: **this drawing is ALREADY BUILT — \`${m.folder}\`** (${m.reason}).`,
      `  drawing: ${rel(m.storedImage)}`,
      `  model:   ${m.dslPath ? rel(m.dslPath) : "MISSING — the folder has no DSL, so build it fresh"}`,
      ...(target ? [`  built:   ${target}`] : []),
      "**Do NOT model this from scratch.** Read that DSL and make it your STARTING POINT: keep what is",
      "already right, apply whatever the user's prompt asks for, and fix only what the drawing shows and",
      "the model misses. Then push ONCE as usual. If you find nothing to change, push it unchanged — that",
      "is a valid outcome, and far better than a rebuild that quietly loses a feature.",
      `Report the SAME part name this folder already uses, so the save lands back in \`${m.folder}\` and`,
      "does not fork a near-duplicate.",
      `Opening \`${rel(m.dir)}\` is REQUIRED and overrides the "do not open a reference folder" rule in your`,
      "standing instructions. It licenses that ONE folder — not INDEX.md, the shape library, or any other.",
    );
    if (exact.length > 1) {
      // Do not pretend to know which is right. The same drawing filed under two
      // folders means one of them holds a model of a DIFFERENT part, and only
      // looking at the models can say which.
      out.push(
        `  AMBIGUOUS: this drawing is also filed under ${exact.slice(1).map((o) => `\`${o.folder}\``).join(", ")}.`,
        "  One of those folders has the wrong drawing in it. Before you start from any model, open each",
        "  candidate's DSL and check it really is the part on your reference — then work from the one that",
        "  matches. If NONE of them matches the drawing, build fresh under a name that cannot collide.",
      );
    }
  }

  if (likely.length > 0 && exact.length === 0) {
    const m = likely[0]!;
    const target = describeTarget(m.targetPath);
    out.push(
      `POSSIBLE STORED MATCH: \`${m.folder}\` may already be this part (${m.reason}).`,
      `  stored drawing: ${rel(m.storedImage)}`,
      `  stored model:   ${m.dslPath ? rel(m.dslPath) : "none"}`,
      ...(target ? [`  built:          ${target}`] : []),
      "Read BOTH that stored drawing and your reference, and compare them yourself — you can see them, and",
      "that is a better test than any hash. SAME drawing → treat it as a STORED DRAWING MATCH: start from",
      "the stored DSL, improve it, and report the same part name. DIFFERENT part → build fresh, and give it",
      "a name that cannot collide with this folder (qualify it with the drawing's defining feature).",
      ...(likely.length > 1
        ? [`  (other candidates of the same size: ${likely.slice(1).map((o) => `\`${o.folder}\``).join(", ")})`]
        : []),
    );
  }
  return out.length ? out.join("\n") : null;
}

/**
 * One call for the image path: does the library already hold this drawing?
 *
 * Never throws — a failure here must leave the build working exactly as it did
 * before, which is a fresh build from the reference.
 */
export function briefImageLibrary(opts: {
  imagePaths: string[];
  referencesDir: string;
  repoRoot: string;
}): string | null {
  if (opts.imagePaths.length === 0) return null;
  try {
    const stored = listStoredImages(opts.referencesDir);
    if (stored.length === 0) return null;
    return formatImageMatchBriefing(matchIncomingImages(opts.imagePaths, stored), opts.repoRoot);
  } catch { return null; }
}
