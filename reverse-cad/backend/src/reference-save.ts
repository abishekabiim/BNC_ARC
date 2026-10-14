/**
 * Auto-save of image-driven builds into the reference library.
 *
 * The user's rule (2026-09-04): a model built from an uploaded drawing / PDF /
 * photo is saved to `assets/references/<name>/` under its own name, every time.
 * The ARC worker names the part (POST /api/preview/target `name`, from the
 * drawing's title block) and the backend calls this once the run has ended — so
 * the save never depends on the run having seconds left after
 * `mark_request_done`.
 *
 * Folder shape matches the curated and trained categories, so the library
 * check (reference-folders.ts) and the image matcher (reference-library.ts)
 * pick the model up on the next prompt without anything else knowing about it:
 *
 *   <slug>/cad/<slug>.dsl        exactly what was pushed (or .step for STEP data)
 *   <slug>/image/<slug>-N.<ext>  the drawing pages / photos it was built from,
 *                                 with <slug>-N.txt beside a page that had a PDF text layer
 *   <slug>/target.json           the reference's numbers, for the Dimensions check
 *   <slug>/report.json           the run's dimension report: every callout of the drawing against the model
 *   <slug>/SKILL.md              how to show it + revision history
 *   INDEX.md                     one row per folder (aliases → the 80 % rule)
 */
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import type { McpRequest } from "./mcp-queue";

export type SavedTarget = {
  name?: string; w?: number; d?: number; h?: number; massG?: number; material?: string; source?: string; note?: string;
};
export type SavedModel = { dsl?: string; stepData?: string };

export type SaveDrawingModelOptions = {
  req: McpRequest;
  model: SavedModel;
  /** The reference's numbers + part name, if the run reported them. */
  target: SavedTarget | null;
  /** The run's dimension report (drawing-check.ts), if it wrote one. */
  report?: unknown;
  referencesRoot: string;
  /** Registers the folder with the matchers (categories.json, training manifest, in-memory cache). */
  register?: (slug: string, name: string) => void;
  now?: () => Date;
  log?: (msg: string) => void;
};

export type SaveDrawingModelResult = { slug: string; name: string; dir: string; modelFile: string; images: string[] };

/** Folder-safe slug — the same rule the Training tab uses for its objects. */
export function slugifyObjectName(name: string): string {
  const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "object";
}

// Words a prompt uses to ASK for a model, not to name one — "create a exact 3D
// model of this image" names nothing; "build the flange plate from this pdf" names
// a flange plate.
const GENERIC_PROMPT_WORDS = new Set([
  "a", "an", "the", "this", "that", "these", "of", "from", "for", "to", "in", "on", "with", "and", "please", "it", "as",
  "like", "shown", "given", "above", "below", "into", "file", "files", "attached", "upload", "uploaded", "reference",
  "create", "make", "build", "generate", "convert", "conversion", "model", "models", "modelling", "modeling",
  "3d", "2d", "cad", "exact", "exactly", "same", "image", "images", "photo", "picture", "pdf", "drawing", "drawings",
  "sheet", "dimension", "dimensions",
]);

/** A part name out of the prompt, or null when the prompt only says "model this drawing". */
export function nameFromPrompt(prompt: string): string | null {
  const words = prompt.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter((w) => w && !GENERIC_PROMPT_WORDS.has(w));
  return words.length ? words.slice(0, 4).join(" ") : null;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;

/**
 * The drawing sheets a stored part was built from (`<slug>/image/`), oldest first — file names.
 * A drawing uploaded again for a rebuild is the same sheet twice in that folder: each distinct
 * sheet is named once (its newest copy), and no more than `max` of them.
 */
export function storedSheets(referencesRoot: string, name: string | undefined, max = 4): { slug: string; files: string[] } {
  const slug = name?.trim() ? slugifyObjectName(name) : "";
  if (!slug) return { slug, files: [] };
  const dir = path.join(referencesRoot, slug, "image");
  let files: string[] = [];
  try { files = fs.readdirSync(dir).filter((f) => IMAGE_EXT_RE.test(f)); } catch { return { slug, files: [] }; }
  const order = (f: string) => Number(/-(\d+)\.[^.]+$/.exec(f)?.[1] ?? 0);
  files.sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  const newest = new Map<string, string>();
  for (const f of files) {
    try {
      const digest = crypto.createHash("sha1").update(fs.readFileSync(path.join(dir, f))).digest("hex");
      newest.delete(digest);           // (re-inserted below: a later copy takes the later place)
      newest.set(digest, f);
    } catch { /* unreadable: not a sheet anybody can be shown */ }
  }
  return { slug, files: [...newest.values()].slice(-max) };
}

/** Fresh INDEX.md — the layout the worker writes for its own (text-prompt) builds, so both writers agree. */
export const INDEX_HEADER = [
  "# Reference library index",
  "",
  "Folder-name rule: a prompt is a folder hit when ≥ 80 % of the folder name's words (or one of",
  "the row's aliases) appear in the prompt. Each folder holds `SKILL.md` (how/why it was built,",
  "revision history) and `cad/<object>.dsl` (the exact model last pushed).",
  "",
  "| Folder | Object | Parts | Aliases | Last revision |",
  "|---|---|---|---|---|",
].join("\n");

/**
 * One INDEX.md row shaped to the table that is already there. The library check
 * reads aliases from column 2 (reference-folders.ts parseIndexAliases), so the
 * part name always goes there; the remaining columns are filled by what their
 * header calls them (Parts → 1, Aliases → the name, anything else → the note).
 */
export function formatIndexRow(indexMarkdown: string, slug: string, name: string, note: string): string {
  const header = indexMarkdown.split(/\r?\n/).find((l) => /^\|\s*folder\s*\|/i.test(l));
  const cols = header ? header.split("|").slice(1, -1).map((c) => c.trim()) : ["Folder", "Object", "Parts", "Aliases", "Last revision"];
  const cells = cols.map((col, i) => {
    if (i === 0) return `\`${slug}\``;
    if (i === 1) return name;
    if (/part/i.test(col)) return "1";
    if (/alias/i.test(col)) return name;
    return note;
  });
  return `| ${cells.join(" | ")} |\n`;
}

/**
 * Write the folder. Returns what was saved, or null when there was nothing to
 * save (no image on the request, or no geometry). Never throws for a single
 * unreadable image — that is logged and the rest is still saved.
 */
export function saveDrawingModel(o: SaveDrawingModelOptions): SaveDrawingModelResult | null {
  const { req, model, target } = o;
  const log = o.log ?? (() => {});
  if (!req.imagePath) return null;
  if (!model.dsl && !model.stepData) {
    log(`#${req.id}: no DSL/STEP push recorded for this run — nothing to save`);
    return null;
  }

  const name = target?.name?.trim() || nameFromPrompt(req.prompt) || `drawing-${req.id}`;
  const slug = slugifyObjectName(name);
  const dir = path.join(o.referencesRoot, slug);
  const cadDir = path.join(dir, "cad");
  const imageDir = path.join(dir, "image");
  fs.mkdirSync(cadDir, { recursive: true });
  fs.mkdirSync(imageDir, { recursive: true });

  // Geometry — exactly what was pushed.
  const modelFile = model.dsl ? `${slug}.dsl` : `${slug}.step`;
  fs.writeFileSync(path.join(cadDir, modelFile), model.dsl ?? Buffer.from(model.stepData!, "base64"));

  // The drawing / photos it was built from, numbered on from what is already there.
  let n = fs.readdirSync(imageDir).filter((f) => IMAGE_EXT_RE.test(f)).length;
  const images: string[] = [];
  for (const src of req.imagePaths?.length ? req.imagePaths : [req.imagePath]) {
    try {
      n++;
      const dst = `${slug}-${n}${path.extname(src).toLowerCase() || ".png"}`;
      fs.copyFileSync(src, path.join(imageDir, dst));
      images.push(dst);
      const txt = src.replace(/\.[^.]+$/, ".txt");
      if (fs.existsSync(txt)) fs.copyFileSync(txt, path.join(imageDir, `${slug}-${n}.txt`));
    } catch (e) {
      log(`#${req.id}: could not copy ${src}: ${(e as Error).message}`);
    }
  }

  if (target) fs.writeFileSync(path.join(dir, "target.json"), JSON.stringify(target, null, 2));
  // (a rebuild that wrote no report must not leave the previous model's table beside the new model)
  const reportPath = path.join(dir, "report.json");
  if (o.report) fs.writeFileSync(reportPath, JSON.stringify(o.report, null, 2));
  else if (fs.existsSync(reportPath)) fs.writeFileSync(reportPath, "");

  const when = (o.now ?? (() => new Date()))().toISOString().slice(0, 16).replace("T", " ");
  const dims = target && [target.w, target.d, target.h].some((v) => v !== undefined)
    ? `${target.w ?? "?"} × ${target.d ?? "?"} × ${target.h ?? "?"} mm (W × D × H)`
    : "not reported";
  const extra = `${target?.massG !== undefined ? ` · mass ${target.massG} g` : ""}${target?.material ? ` · ${target.material}` : ""}`;
  const skillPath = path.join(dir, "SKILL.md");
  const revision =
    `- ${when} — request #${req.id}: built from the attached ${images.length > 1 ? `${images.length} reference images` : "reference image"}` +
    ` (${images.join(", ") || "not copied"}); pushed model saved as \`cad/${modelFile}\`; drawing dimensions ${dims}${extra}.\n`;
  if (!fs.existsSync(skillPath)) {
    fs.writeFileSync(skillPath, [
      `# ${name}`,
      "",
      `Folder \`${slug}\` · 2D → 3D build from an uploaded drawing / image · created ${when} by the ARC auto worker.`,
      "",
      "## Show it",
      "",
      `Push \`cad/${modelFile}\` to \`POST /api/preview\`, then \`POST /api/preview/target\` with the numbers in`,
      "`target.json` so the app's Dimensions check can verify it.",
      "When `report.json` is here (every callout of the drawing against this model), send its content as `report`",
      "in the body of the push, so the app's Report button shows the table for this model.",
      "",
      "## Before you trust this model",
      "",
      "`target.json` records what the DSL built, not proof that it matches the drawing. Size and hole",
      "counts cannot see SHAPE — a groove modelled as a rail, fins modelled as a solid, or a fillet cut",
      "the wrong way all pass those checks. If the model is being revised, re-validate it:",
      "",
      "1. Account for EVERY callout on the drawing and every dashed line — an unexplained one is a",
      "   missing feature, not a redundant number. Check what each dimension's extension lines span;",
      "   a number may be a chain dimension, not an overall size.",
      "2. Measure the drawing's OUTLINE into a table of (height, half-width), build, re-measure the",
      "   model against that table, fix the largest disagreement, and repeat — about five passes.",
      "3. The isometric is the authority on FORM; the orthographic views on NUMBERS.",
      "",
      "## Reference",
      "",
      `- Prompt: ${req.prompt}`,
      `- Images: ${images.length ? images.map((c) => `\`image/${c}\``).join(", ") : "—"} (a \`.txt\` beside a page is its PDF text layer)`,
      `- Dimensions from the drawing: ${dims}${extra}`,
      `- Source of the numbers: ${target?.source ?? "—"}${target?.note ? ` — ${target.note}` : ""}`,
      "",
      "## Revision history",
      "",
      revision,
    ].join("\n"));
  } else {
    fs.appendFileSync(skillPath, revision);
  }

  // INDEX.md — one row per folder, in whatever column layout the file already has.
  const indexPath = path.join(o.referencesRoot, "INDEX.md");
  const existing = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, "utf8") : "";
  const note = `2D → 3D from uploaded drawing · ${when} · request #${req.id}`;
  const slugRe = new RegExp(`^\\|\\s*\`${slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\`\\s*\\|`, "m");
  if (!existing) {
    fs.writeFileSync(indexPath, `${INDEX_HEADER}\n${formatIndexRow(INDEX_HEADER, slug, name, note)}`);
  } else if (!slugRe.test(existing)) {
    fs.appendFileSync(indexPath, (existing.endsWith("\n") ? "" : "\n") + formatIndexRow(existing, slug, name, note));
  }

  o.register?.(slug, name);
  log(`#${req.id} → ${path.basename(o.referencesRoot)}/${slug}/cad/${modelFile} (${images.length} image${images.length === 1 ? "" : "s"}${target ? ", target.json" : ""})`);
  return { slug, name, dir, modelFile, images };
}
