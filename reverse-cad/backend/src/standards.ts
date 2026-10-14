/**
 * The modelling standard a parametric model is written to: a "skill file".
 *
 * A standard is one Markdown file (assets/standards/SKILL.md is the default) with the same
 * front matter as any other skill (name, description, version), a fenced block of rules the
 * converter follows exactly:
 *
 *     ```json standards
 *     { "names": { "pad": "Boss-Extrude{n}" }, "parameter_table": { "name": "Parameters" }, ... }
 *     ```
 *
 * and prose for people and for the ARC engine, which reads the file before it edits a model.
 * A team loads its own from the app (Parametric ▸ Standards); that file is kept beside the
 * default and used for every conversion until the default is chosen again.
 *
 * The rules are checked here, where a mistake can be said in words to whoever loaded the
 * file. What reaches the converter (tools/parametric/arc_parametric.py, `job.standards`) is
 * only what passed.
 */
import * as fs from "fs";
import * as path from "path";

export const STANDARDS_DIR = path.resolve(__dirname, "..", "assets", "standards");
const DEFAULT_FILE = path.join(STANDARDS_DIR, "SKILL.md");
/** Where a loaded standard is kept (ARC_STANDARDS_DIR moves it: tests, a shared drive). */
const loadedDir = (): string => process.env.ARC_STANDARDS_DIR || path.join(STANDARDS_DIR, "loaded");
const loadedFile = (): string => path.join(loadedDir(), "SKILL.md");
const loadedMeta = (): string => path.join(loadedDir(), "source.json");

/** A standard's file may not be larger than this (it is prose and a page of rules). */
export const MAX_STANDARDS_BYTES = 200_000;

export const FEATURE_NAME_KINDS = [
  "body", "sketch", "pad", "pocket", "revolution", "groove", "loft", "cut_loft", "helix", "pattern", "fillet", "chamfer", "boolean",
] as const;
export const PARAMETER_KINDS = [
  "length", "width", "height", "depth", "diameter", "hole_diameter", "corner_radius", "fillet_radius", "chamfer", "count", "size_percent",
] as const;
export const TABLE_GROUPS = ["lengths", "counts", "blends", "diameters"] as const;

export interface StandardsRules {
  document?: { company?: string; author?: string; comment?: string; license?: string };
  names?: Partial<Record<(typeof FEATURE_NAME_KINDS)[number], string>>;
  parameters?: {
    labels?: Partial<Record<(typeof PARAMETER_KINDS)[number], string>>;
    max?: number;
    min_factor?: number;
    max_factor?: number;
  };
  parameter_table?: false | { name?: string; include?: Array<(typeof TABLE_GROUPS)[number]> };
  sketches?: { arcs_for_facets?: boolean };
  require?: { fully_constrained_sketches?: boolean; no_fixed_geometry?: boolean; max_volume_deviation_pct?: number };
}

export interface ParsedStandards {
  name: string;
  version: string | null;
  description: string;
  /** The rules that passed the check; {} when the file has no rules block. */
  rules: StandardsRules;
  /** The file has a rules block that could be read. Without one it is prose only: the converter keeps its defaults. */
  hasRules: boolean;
  /** What was wrong with the file, in words for whoever loaded it. Nothing listed here reaches the converter. */
  problems: string[];
}

export interface Standards extends ParsedStandards {
  source: "default" | "loaded";
  /** The name of the file as it was loaded (or SKILL.md). */
  fileName: string;
  /** Where the active file lies on this machine: what the ARC engine is told to read. */
  path: string;
  loadedAt: number | null;
}

/** What goes into the converter's job file. */
export interface StandardsJob {
  name: string;
  version: string | null;
  rules: StandardsRules;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `{name}` placeholders a template uses that it may not. */
function strangePlaceholders(template: string, allowed: string[]): string[] {
  const used = [...template.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]!);
  return [...new Set(used.filter((u) => !allowed.includes(u)))];
}

/** Front matter of a skill file: `key: value` lines; a value of `>` or `|` is the indented lines that follow. */
function frontMatter(text: string): Record<string, string> {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/.exec(text);
  if (!m) return {};
  const out: Record<string, string> = {};
  const lines = m[1]!.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(lines[i]!);
    if (!kv) continue;
    let value = kv[2]!.trim();
    if (value === ">" || value === "|" || value === ">-" || value === "|-") {
      const parts: string[] = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]!) || lines[i + 1]!.trim() === "")) parts.push(lines[++i]!.trim());
      value = parts.join(kv[2]!.startsWith("|") ? "\n" : " ").trim();
    }
    out[kv[1]!.toLowerCase()] = value.replace(/^["']|["']$/g, "");
  }
  return out;
}

/** Checks the rules one by one. Returns only what the converter may be given, and says what it left out. */
export function checkRules(raw: unknown, problems: string[]): StandardsRules {
  const rules: StandardsRules = {};
  if (!isObject(raw)) {
    problems.push("the rules block is not an object { ... }");
    return rules;
  }
  const known = ["document", "names", "parameters", "parameter_table", "sketches", "require", "name", "version", "description"];
  for (const k of Object.keys(raw)) if (!known.includes(k)) problems.push(`unknown rule "${k}" (ignored)`);

  const text = (section: string, obj: Record<string, unknown>, key: string): string | undefined => {
    const v = obj[key];
    if (v === undefined) return undefined;
    if (typeof v !== "string") { problems.push(`"${section}.${key}" must be text (ignored)`); return undefined; }
    return v;
  };
  const flag = (section: string, obj: Record<string, unknown>, key: string): boolean | undefined => {
    const v = obj[key];
    if (v === undefined) return undefined;
    if (typeof v !== "boolean") { problems.push(`"${section}.${key}" must be true or false (ignored)`); return undefined; }
    return v;
  };
  const number = (section: string, obj: Record<string, unknown>, key: string, lo: number, hi: number): number | undefined => {
    const v = obj[key];
    if (v === undefined) return undefined;
    if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) {
      problems.push(`"${section}.${key}" must be a number from ${lo} to ${hi} (ignored)`);
      return undefined;
    }
    return v;
  };
  const strays = (section: string, obj: Record<string, unknown>, keys: readonly string[]) => {
    for (const k of Object.keys(obj)) if (!keys.includes(k)) problems.push(`unknown rule "${section}.${k}" (ignored)`);
  };

  if (raw.document !== undefined) {
    if (!isObject(raw.document)) problems.push('"document" must be an object (ignored)');
    else {
      const keys = ["company", "author", "comment", "license"] as const;
      strays("document", raw.document, keys);
      const doc: NonNullable<StandardsRules["document"]> = {};
      for (const k of keys) { const v = text("document", raw.document, k); if (v) doc[k] = v.slice(0, 500); }
      if (Object.keys(doc).length) rules.document = doc;
    }
  }

  if (raw.names !== undefined) {
    if (!isObject(raw.names)) problems.push('"names" must be an object (ignored)');
    else {
      strays("names", raw.names, FEATURE_NAME_KINDS);
      const names: NonNullable<StandardsRules["names"]> = {};
      for (const k of FEATURE_NAME_KINDS) {
        const v = text("names", raw.names, k);
        if (v === undefined) continue;
        const allowed = k === "sketch" ? ["n", "feature", "k", "body", "part"] : ["n", "body", "part"];
        const odd = strangePlaceholders(v, allowed);
        if (!v.trim()) problems.push(`"names.${k}" is empty (ignored)`);
        else if (odd.length) problems.push(`"names.${k}" uses {${odd.join("}, {")}}, which a ${k} name does not have — only {${allowed.join("}, {")}} (ignored)`);
        else if (/[<>"\\/|?*\r\n]/.test(v)) problems.push(`"names.${k}" has a character a label cannot hold (ignored)`);
        else names[k] = v.trim().slice(0, 80);
      }
      if (Object.keys(names).length) rules.names = names;
    }
  }

  if (raw.parameters !== undefined) {
    if (!isObject(raw.parameters)) problems.push('"parameters" must be an object (ignored)');
    else {
      strays("parameters", raw.parameters, ["labels", "max", "min_factor", "max_factor"]);
      const params: NonNullable<StandardsRules["parameters"]> = {};
      if (raw.parameters.labels !== undefined) {
        if (!isObject(raw.parameters.labels)) problems.push('"parameters.labels" must be an object (ignored)');
        else {
          strays("parameters.labels", raw.parameters.labels, PARAMETER_KINDS);
          const labels: NonNullable<NonNullable<StandardsRules["parameters"]>["labels"]> = {};
          for (const k of PARAMETER_KINDS) {
            const v = text("parameters.labels", raw.parameters.labels, k);
            if (v === undefined) continue;
            const odd = strangePlaceholders(v, ["value", "n"]);
            if (!v.trim()) problems.push(`"parameters.labels.${k}" is empty (ignored)`);
            else if (odd.length) problems.push(`"parameters.labels.${k}" uses {${odd.join("}, {")}} — only {value} and {n} exist (ignored)`);
            else if (/["\\\r\n]/.test(v)) problems.push(`"parameters.labels.${k}" has a quote or a line break, which a label cannot hold (ignored)`);
            else labels[k] = v.trim().slice(0, 60);
          }
          if (Object.keys(labels).length) params.labels = labels;
        }
      }
      const max = number("parameters", raw.parameters, "max", 1, 200);
      if (max !== undefined) params.max = Math.round(max);
      const lo = number("parameters", raw.parameters, "min_factor", 0.01, 1);
      if (lo !== undefined) params.min_factor = lo;
      const hi = number("parameters", raw.parameters, "max_factor", 1, 100);
      if (hi !== undefined) params.max_factor = hi;
      if (Object.keys(params).length) rules.parameters = params;
    }
  }

  if (raw.parameter_table !== undefined) {
    const t = raw.parameter_table;
    if (t === false) rules.parameter_table = false;
    else if (t === true) rules.parameter_table = {};
    else if (!isObject(t)) problems.push('"parameter_table" must be false or an object { "name": ..., "include": [...] } (ignored)');
    else {
      strays("parameter_table", t, ["name", "include"]);
      const table: { name?: string; include?: Array<(typeof TABLE_GROUPS)[number]> } = {};
      const name = text("parameter_table", t, "name");
      if (name !== undefined) {
        if (/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name)) table.name = name;
        else problems.push('"parameter_table.name" must start with a letter and hold only letters, digits and _ (the default "Parameters" is used)');
      }
      if (t.include !== undefined) {
        if (!Array.isArray(t.include)) problems.push('"parameter_table.include" must be a list (everything is included)');
        else {
          const good = t.include.filter((g): g is (typeof TABLE_GROUPS)[number] => (TABLE_GROUPS as readonly unknown[]).includes(g));
          for (const g of t.include) if (!(TABLE_GROUPS as readonly unknown[]).includes(g)) problems.push(`"parameter_table.include" has "${String(g)}" — only ${TABLE_GROUPS.join(", ")} exist (ignored)`);
          table.include = good;
        }
      }
      rules.parameter_table = table;
    }
  }

  if (raw.sketches !== undefined) {
    if (!isObject(raw.sketches)) problems.push('"sketches" must be an object (ignored)');
    else {
      strays("sketches", raw.sketches, ["arcs_for_facets"]);
      const arcs = flag("sketches", raw.sketches, "arcs_for_facets");
      if (arcs !== undefined) rules.sketches = { arcs_for_facets: arcs };
    }
  }

  if (raw.require !== undefined) {
    if (!isObject(raw.require)) problems.push('"require" must be an object (ignored)');
    else {
      strays("require", raw.require, ["fully_constrained_sketches", "no_fixed_geometry", "max_volume_deviation_pct"]);
      const req: NonNullable<StandardsRules["require"]> = {};
      const a = flag("require", raw.require, "fully_constrained_sketches");
      if (a !== undefined) req.fully_constrained_sketches = a;
      const b = flag("require", raw.require, "no_fixed_geometry");
      if (b !== undefined) req.no_fixed_geometry = b;
      const c = number("require", raw.require, "max_volume_deviation_pct", 0, 100);
      if (c !== undefined) req.max_volume_deviation_pct = c;
      if (Object.keys(req).length) rules.require = req;
    }
  }
  return rules;
}

/** Reads a standards file: a skill file in Markdown with a rules block, or the rules alone as JSON. */
export function parseStandards(text: string, fileName: string): ParsedStandards {
  const problems: string[] = [];
  const base = path.basename(fileName).replace(/\.(md|markdown|json|txt)$/i, "");
  let name = base === "SKILL" ? "standard" : base;
  let version: string | null = null;
  let description = "";
  let rules: StandardsRules = {};
  let hasRules = false;

  const read = (json: string, where: string) => {
    try {
      const raw = JSON.parse(json) as unknown;
      rules = checkRules(raw, problems);
      hasRules = isObject(raw);
      if (isObject(raw)) {
        if (typeof raw.name === "string" && raw.name.trim()) name = raw.name.trim();
        if (typeof raw.version === "string" || typeof raw.version === "number") version = String(raw.version);
        if (typeof raw.description === "string") description = raw.description;
      }
    } catch (e) {
      problems.push(`${where} is not valid JSON (${(e as Error).message}): no rule of it is applied`);
    }
  };

  if (/\.json$/i.test(fileName) || /^\s*\{/.test(text)) {
    read(text, "the file");
  } else {
    const fm = frontMatter(text);
    if (fm.name) name = fm.name;
    if (fm.version) version = fm.version;
    if (fm.description) description = fm.description;
    const block = /```[ \t]*(?:json[ \t]+standards|standards(?:[ \t]+json)?)[ \t]*\r?\n([\s\S]*?)\r?\n```/i.exec(text);
    if (block) read(block[1]!, "the rules block (```json standards)");
    else {
      problems.push("the file has no rules block (a fenced block opened with ```json standards): the converter keeps its own behaviour; " +
        "the file is still what the ARC engine reads before it edits a model");
    }
  }
  return { name: name.slice(0, 80), version, description: description.slice(0, 600), rules, hasRules, problems };
}

function readFile(file: string): string | null {
  try { return fs.readFileSync(file, "utf8"); } catch { return null; }
}

/** The standard in force: the one loaded from the app, else the default shipped with it. */
export function activeStandards(): Standards {
  const loaded = readFile(loadedFile());
  if (loaded !== null) {
    let meta: { fileName?: string; loadedAt?: number } = {};
    try { meta = JSON.parse(readFile(loadedMeta()) ?? "{}") as typeof meta; } catch { /* a plain record: none is fine */ }
    const fileName = meta.fileName ?? "SKILL.md";
    // (kept as a skill file whatever it was loaded as - see loadStandards - so it is read as one)
    return { ...parseStandards(loaded, fileName.replace(/\.json$/i, ".md")), source: "loaded", fileName, path: loadedFile(), loadedAt: meta.loadedAt ?? null };
  }
  const text = readFile(DEFAULT_FILE) ?? "";
  return { ...parseStandards(text, "SKILL.md"), source: "default", fileName: "SKILL.md", path: DEFAULT_FILE, loadedAt: null };
}

/** The text of the standard in force (for the app to show, and to download as a starting point). */
export function activeStandardsText(): string {
  return readFile(loadedFile()) ?? readFile(DEFAULT_FILE) ?? "";
}

/** Makes `text` the standard in force. Throws, with words for the user, when it cannot be one. */
export function loadStandards(fileName: string, text: string): Standards {
  if (!text.trim()) throw new Error("The file is empty.");
  if (Buffer.byteLength(text, "utf8") > MAX_STANDARDS_BYTES) throw new Error("The file is larger than 200 KB — a standard is a page of rules and some prose.");
  if (text.includes("\u0000")) throw new Error("This is not a text file. A standard is Markdown (.md) or JSON.");
  const safe = path.basename(fileName || "SKILL.md").replace(/[^\w .()-]/g, "_").slice(0, 120) || "SKILL.md";
  fs.mkdirSync(loadedDir(), { recursive: true });
  // Kept as a skill file whatever it was loaded as: the ARC engine is pointed at this path.
  const body = /\.json$/i.test(safe) || /^\s*\{/.test(text)
    ? `---\nname: ${parseStandards(text, safe).name}\ndescription: Rules loaded from ${safe}.\n---\n\n\`\`\`json standards\n${text.trim()}\n\`\`\`\n`
    : text;
  fs.writeFileSync(loadedFile(), body, "utf8");
  fs.writeFileSync(loadedMeta(), JSON.stringify({ fileName: safe, loadedAt: Date.now() }), "utf8");
  return activeStandards();
}

/** Back to the default standard. */
export function resetStandards(): Standards {
  for (const f of [loadedFile(), loadedMeta()]) {
    try { fs.unlinkSync(f); } catch { /* not there */ }
  }
  return activeStandards();
}

/** The standard as the converter's job file carries it. */
export function standardsForJob(s: Standards = activeStandards()): StandardsJob {
  return { name: s.name, version: s.version, rules: s.rules };
}
