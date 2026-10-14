/**
 * Reference-folder resolver — the "check the folder first" rule, decided in the
 * backend instead of left to the worker's judgement.
 *
 * `assets/references/<object>/` holds every model this project has already
 * built (SKILL.md + cad/<object>.dsl). The standing rule is: a prompt naming a
 * stored object must SHOW that model first and enhance it; a prompt naming
 * something new must be researched online and built fresh. Until now the worker
 * discovered which case it was in by reading INDEX.md and globbing folders —
 * several turns before any geometry moved, and a judgement call it sometimes
 * got wrong.
 *
 * This module answers the same question deterministically and hands the verdict
 * to the worker in its task, so the first tool call can be the push.
 *
 * The matching rule is the one recorded in INDEX.md by two user corrections:
 * a row matches when the object name in the prompt matches the FOLDER NAME at
 * ~80 % — the prompt's words are a leading subset of the folder's words
 * (`bmw` -> `bmw x5`, `mountain cycle` -> `mountain cycle real`), or the names
 * differ only by an archival suffix. The aliases column grants nothing; a
 * single shared word is not a match ("bike engine" is not `royal enfield`).
 */
import * as fs from "fs";
import * as path from "path";
import { briefImageLibrary } from "./reference-image-match";

export type ReferenceFolder = {
  /** Folder name as it sits on disk, e.g. "bmw x5". */
  name: string;
  /** Absolute path to the folder. */
  dir: string;
  /** Path to SKILL.md, or null when the folder has none (a photo-only category). */
  skillPath: string | null;
  /** Stored DSL files, longest-lived first (absolute paths). */
  dslPaths: string[];
  /** A folder with real STEP parts to push instead of DSL (e.g. royal enfield). */
  hasStepParts: boolean;
  /** Names a user might type instead of the folder name, from INDEX.md's alias column. */
  aliases: string[];
};

export type LibraryMatch = {
  /** The stored object to show first, or null for a fresh build. */
  hit: ReferenceFolder | null;
  /** Why — quoted back to the worker so a wrong verdict is visible, not silent. */
  reason: string;
  /** Folders sharing a word but NOT matching. Listed so the worker does not "find" them. */
  near: string[];
  /**
   * The prompt asks to change the model already on screen, not for a new
   * object. This must override everything else: "change wheel to big size"
   * names a PART, and answering it with a fresh wheel — or with a stored
   * wheel-ish folder — throws away the model the user is looking at.
   */
  isEdit: boolean;
};

/**
 * `shape library` is a recipe file every build reads, never an object a user
 * asks for; matching it as a hit would push a sheet of sample shapes.
 */
const NON_OBJECT_FOLDERS = new Set(["shape library"]);

/** Words that describe the ASK, not the object — stripped before matching. */
const FILLER = new Set([
  "a", "an", "the", "of", "for", "me", "my", "please", "pls", "now", "with", "and",
  "create", "creat", "craete", "make", "build", "generate", "gen", "design", "model",
  "modelling", "modeling", "draw", "show", "give", "need", "want", "new", "some",
  "3d", "cad", "part", "object", "please", "again",
]);

/** Suffixes that mark a folder as an archived variant of the same object. */
const ARCHIVAL_SUFFIX = new Set(["real", "sketch", "study", "concept", "v2", "old"]);

/**
 * Canonical mappings the user fixed by hand (recorded in INDEX.md). A bare
 * "bmw" or "car" is ambiguous across several stored bodies; these say which one
 * the user means, and they win over the generic rule.
 */
const CANONICAL: Record<string, string> = {
  bmw: "bmw x5",
  car: "bmw x5",
  suv: "bmw x5",
};

/**
 * Verbs that act on something already on screen. Kept deliberately explicit
 * rather than "any imperative", because the creation verbs (create / build /
 * generate / design) share the same sentence shape and must NOT land here.
 */
const EDIT_VERB_RE =
  /^\s*(change|changing|modify|edit|update|adjust|set|increase|decrease|reduce|enlarge|shrink|resize|rescale|move|shift|rotate|flip|mirror|recolou?r|repaint|rename|replace|swap|remove|delete|add|attach|detach|mount|fit|load|fill|stock|open|close|fix|align|extend|shorten|lengthen|widen|thicken|thin)\b/i;
/** "make it taller", "paint the roof red" — a creation verb pointed at an existing thing. */
const EDIT_TARGET_RE = /\b(make|turn|paint|colou?r|scale|paint)\s+(it|its|them|this|that|the)\b/i;
/** A comparative is only ever about something that already has a size. */
const EDIT_COMPARATIVE_RE =
  /\b(bigger|smaller|taller|shorter|wider|narrower|longer|thicker|thinner|larger|heavier|lighter)\b|\b(big|small|large) size\b/i;

/**
 * Is this prompt an edit of the model on screen rather than a request for a new
 * object? Recorded as a user rule: "change wheel to big size" must edit the
 * live model's real part, not spawn a new object.
 */
export function isEditPrompt(prompt: string): boolean {
  return EDIT_VERB_RE.test(prompt) || EDIT_TARGET_RE.test(prompt) || EDIT_COMPARATIVE_RE.test(prompt);
}

/** Lower-case, drop punctuation and filler, collapse whitespace. */
export function normalizeName(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w));
}

/** Does `sub` appear as a run of `full` starting at index 0? */
function isLeadingSubset(sub: string[], full: string[]): boolean {
  if (sub.length === 0 || sub.length > full.length) return false;
  return sub.every((w, i) => full[i] === w);
}

/** Folder words with a trailing archival marker removed ("mountain cycle real" -> [mountain, cycle]). */
function withoutArchivalSuffix(words: string[]): string[] {
  const out = [...words];
  while (out.length > 1 && ARCHIVAL_SUFFIX.has(out[out.length - 1]!)) out.pop();
  return out;
}

/**
 * Aliases from INDEX.md's table, keyed by folder name.
 *
 * Rows look like `| \`pizza makeline\` | pizza machine, pizza line, … | …`.
 * Parenthesised cells are prose the author wrote for a human ("(descriptive:
 * champagne compact sedan)") and grant no alias, as does an em-dash placeholder.
 */
export function parseIndexAliases(indexMarkdown: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const line of indexMarkdown.split(/\r?\n/)) {
    const m = /^\|\s*`([^`]+)`\s*\|([^|]*)\|/.exec(line);
    if (!m) continue;
    const aliases = m[2]!
      // Drop trailing parenthetical prose, keeping the comma list before it.
      .replace(/\([^)]*\)/g, "")
      .split(",")
      .map((a) => normalizeName(a).join(" "))
      .filter(Boolean);
    if (aliases.length) out.set(m[1]!.toLowerCase(), aliases);
  }
  return out;
}

/** Read the reference library off disk. Cheap enough to call per request (~40 folders). */
export function listReferenceFolders(referencesDir: string): ReferenceFolder[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(referencesDir, { withFileTypes: true });
  } catch {
    return [];
  }
  let aliasMap = new Map<string, string[]>();
  try {
    aliasMap = parseIndexAliases(fs.readFileSync(path.join(referencesDir, "INDEX.md"), "utf8"));
  } catch {
    /* no INDEX.md — folder names alone still match */
  }
  const out: ReferenceFolder[] = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const dir = path.join(referencesDir, e.name);
    const skill = path.join(dir, "SKILL.md");
    const cadDir = path.join(dir, "cad");
    let dslPaths: string[] = [];
    let hasStepParts = false;
    try {
      const cadFiles = fs.readdirSync(cadDir);
      dslPaths = cadFiles.filter((f) => f.toLowerCase().endsWith(".dsl")).map((f) => path.join(cadDir, f));
      hasStepParts = cadFiles.some((f) => /\.(step|stp)$/i.test(f)) ||
        fs.existsSync(path.join(cadDir, "parts"));
    } catch {
      /* no cad/ folder — a photo-only category */
    }
    out.push({
      name: e.name,
      dir,
      skillPath: fs.existsSync(skill) ? skill : null,
      dslPaths,
      hasStepParts,
      aliases: aliasMap.get(e.name.toLowerCase()) ?? [],
    });
  }
  return out;
}

/**
 * Decide whether a text prompt names an object already in the library.
 *
 * Only folders that can actually be SHOWN count as a hit — a folder with no
 * SKILL.md and no geometry (the photo-only `car` category) is not a stored
 * model, and reporting it as one would send the worker looking for a file that
 * is not there.
 */
export function matchReferenceFolder(prompt: string, folders: ReferenceFolder[]): LibraryMatch {
  const words = normalizeName(prompt);
  const isEdit = isEditPrompt(prompt);
  const usable = folders.filter(
    (f) => !NON_OBJECT_FOLDERS.has(f.name) && f.skillPath && (f.dslPaths.length > 0 || f.hasStepParts),
  );
  if (words.length === 0) {
    return { hit: null, reason: "the prompt names no object", near: [], isEdit };
  }

  const byName = new Map(usable.map((f) => [f.name.toLowerCase(), f]));

  type Scored = { folder: ReferenceFolder; score: number; why: string };
  const scored: Scored[] = [];
  const near: string[] = [];

  for (const folder of usable) {
    const folderWords = normalizeName(folder.name);
    const stem = withoutArchivalSuffix(folderWords);

    // 2. Exact name.
    if (words.join(" ") === folderWords.join(" ")) {
      scored.push({ folder, score: 100, why: "the prompt is the folder name" });
      continue;
    }
    // 3. Only an archival suffix differs ("mountain cycle" -> "mountain cycle real").
    if (words.join(" ") === stem.join(" ")) {
      scored.push({ folder, score: 90, why: `\`${folder.name}\` is the same object with an archival suffix` });
      continue;
    }
    // 4. The prompt is a leading subset of the folder name ("bmw" -> "bmw x5").
    if (isLeadingSubset(words, folderWords)) {
      scored.push({ folder, score: 70 + words.length, why: `the prompt is the leading part of \`${folder.name}\`` });
      continue;
    }
    // 5. The folder name appears in full inside a longer prompt
    //    ("a red royal enfield with panniers" -> `royal enfield`).
    if (folderWords.length > 1 && containsRun(words, folderWords)) {
      scored.push({ folder, score: 60 + folderWords.length, why: `the prompt contains the full folder name \`${folder.name}\`` });
      continue;
    }
    // 6. A COMPLETE alias from INDEX.md ("pizza machine" -> `pizza makeline`).
    //    Scored below every folder-name rule, so a real folder name always
    //    wins: "electric motor" is both a folder and an alias of `bldc motor`.
    //    A one-word alias must BE the whole prompt — matching it inside a
    //    longer one turns "cell phone" into `animal cell`.
    const alias = folder.aliases.find((a) => {
      const aw = a.split(" ");
      return aw.join(" ") === words.join(" ") || (aw.length > 1 && containsRun(words, aw));
    });
    if (alias) {
      scored.push({ folder, score: 40 + alias.split(" ").length, why: `"${alias}" is a listed alias of \`${folder.name}\`` });
      continue;
    }
    // Shares a word but does not match — the trap INDEX.md warns about.
    if (folderWords.some((w) => words.includes(w))) near.push(folder.name);
  }

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];

  // A mapping the user fixed by hand settles an AMBIGUOUS name — "bmw" is the
  // leading part of two stored bodies and "car" of none, and the user said
  // which one they mean. It must not override a full name the user actually
  // typed, though: INDEX.md is explicit that bare "bmw" means `bmw x5` while
  // "bmw 3 series" means the 3-series. So it applies only when nothing matched
  // exactly (score >= 90 is an exact name or a bare archival-suffix difference).
  if (!best || best.score < 90) {
    for (const w of words) {
      const canon = CANONICAL[w];
      const folder = canon ? byName.get(canon) : undefined;
      if (!folder) continue;
      const rest = scored.filter((s) => s.folder.name !== folder.name).map((s) => s.folder.name);
      return {
        hit: folder,
        reason: `"${w}" is mapped to \`${folder.name}\` by a user correction in INDEX.md`,
        near: near.concat(rest),
        isEdit,
      };
    }
  }

  if (!best) {
    return { hit: null, reason: "no folder name matches the object in the prompt", near, isEdit };
  }
  return { hit: best.folder, reason: best.why, near: near.concat(scored.slice(1).map((s) => s.folder.name)), isEdit };
}

/** Does `needle` appear as a contiguous run anywhere in `hay`? */
function containsRun(hay: string[], needle: string[]): boolean {
  for (let i = 0; i + needle.length <= hay.length; i++) {
    if (needle.every((w, j) => hay[i + j] === w)) return true;
  }
  return false;
}

/**
 * The block appended to the worker's task. It states the verdict and the exact
 * first action, so the run opens with a push instead of a library search.
 *
 * `repoRoot` is only used to print paths the worker can paste into a tool call.
 */
export function formatLibraryBriefing(match: LibraryMatch, repoRoot: string): string {
  const rel = (p: string) => path.relative(repoRoot, p).replace(/\\/g, "/");
  // An edit is about the model already on screen. Saying "no folder hit —
  // research it online" here would answer "change the wheel to big size" with a
  // brand-new wheel and throw away what the user is looking at.
  if (match.isEdit) {
    const source = match.hit
      ? `The named object looks like \`${match.hit.name}\` — its stored source is ${
          match.hit.dslPaths.length ? rel(match.hit.dslPaths[0]!) : `${rel(match.hit.dir)}/cad/`
        }.`
      : "The prompt names a PART, not an object — the model to edit is the one already on screen.";
    return [
      "LIBRARY CHECK: **this is an EDIT, not a new object.**",
      `  ${source}`,
      "Apply the change to the real part of the model that is live, and push the whole model back.",
      "Do NOT start a fresh build and do NOT spawn a separate object for the part named.",
      "A size edit rescales only the named part: re-anchor it to its joints and re-ground the",
      "assembly in one final translate, so the alignment survives the change.",
    ].join("\n");
  }
  if (!match.hit) {
    const near = match.near.length
      ? ` Folders sharing a word — ${match.near.map((n) => `\`${n}\``).join(", ")} — are DIFFERENT objects; do not build from them.`
      : "";
    return [
      "LIBRARY CHECK: **no folder hit** — " + match.reason + "." + near,
      "So: research the real object online (WebSearch/WebFetch) for real dimensions and how it is",
      "actually assembled, plan the parts, then build it and push early. Persist it as a new folder",
      "under `reverse-cad/backend/assets/references/` when the user has the model.",
    ].join("\n");
  }
  const f = match.hit;
  const source = f.dslPaths.length > 0 ? rel(f.dslPaths[0]!) : `${rel(f.dir)}/cad/ (STEP parts)`;
  const others = f.dslPaths.length > 1 ? ` (also: ${f.dslPaths.slice(1).map(rel).join(", ")})` : "";
  return [
    `LIBRARY CHECK: **folder hit — \`${f.name}\`** (${match.reason}).`,
    `  skill: ${f.skillPath ? rel(f.skillPath) : "none"}`,
    `  model: ${source}${others}`,
    "FIRST ACTION: push that stored model to the browser, then `mark_request_done`. Do not verify,",
    "re-measure or rebuild it first — it is already verified, and the user is watching a spinner.",
    "THEN enhance it in the same run and push again (additive and corrective, never a rebuild),",
    "and persist the result back into the folder.",
  ].join("\n");
}

/**
 * One call for the worker: read the library and decide. Returns null when a
 * reference image is attached — a photo is the spec and the folder library must
 * stay out of it (INDEX.md's first rule).
 */
export function briefLibrary(opts: {
  prompt: string;
  hasImage: boolean;
  /** The uploaded drawings, when this is an image build. */
  imagePaths?: string[];
  referencesDir: string;
  repoRoot: string;
}): string | null {
  // A drawing is the spec, so the NAME-based lookup below must stay out of an
  // image build (INDEX.md's first rule) — a prompt like "create a 3D model of
  // this image" names no object and would match folders by accident. The
  // DRAWING, though, may well already be in the library, so it is matched by
  // content instead: same file, same part, and the stored model is the right
  // place to start rather than a blank sheet.
  if (opts.hasImage) {
    return briefImageLibrary({
      imagePaths: opts.imagePaths ?? [],
      referencesDir: opts.referencesDir,
      repoRoot: opts.repoRoot,
    });
  }
  const folders = listReferenceFolders(opts.referencesDir);
  if (folders.length === 0) return null;
  return formatLibraryBriefing(matchReferenceFolder(opts.prompt, folders), opts.repoRoot);
}
