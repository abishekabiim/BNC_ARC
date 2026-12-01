/**
 * Browser-side DSL validation.
 *
 * Supports both DSL formats:
 *   New (bare-assignment):  body = cylinder(80, 40) / subtract(body, hole)
 *   Old (const + return):   const body = cylinder(80, 40); return body;
 */

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

const DSL_SCOPE: ReadonlyArray<string> = [
  // primitives
  "box", "cylinder", "sphere", "helix",
  // booleans
  "union", "subtract",
  // transforms
  "translate", "scale", "rotateX", "rotateY", "rotateZ",
  // BNC ARC sketch / operations
  "sketch", "extrude", "revolve", "fillet", "chamfer",
  // sheet metal: folded solid + flat blank from one bend table
  "sheet",
  // pattern + mirror
  "linearPattern", "circularPattern", "mirror",
  // parametric namespace
  "Param",
];

const BLOCKED_IDENTIFIERS: ReadonlyArray<string> = [
  "window", "document", "navigator",
  "alert", "confirm",
  "process", "global", "globalThis", "__dirname", "__filename",
  "require", "exports", "Buffer",
  "eval", "Function", "AsyncFunction", "GeneratorFunction",
  "fetch", "XMLHttpRequest", "WebSocket", "EventSource",
  "Request", "Response", "Headers",
  "localStorage", "sessionStorage", "indexedDB", "caches",
  "Worker", "SharedArrayBuffer", "Atomics",
  "setTimeout", "setInterval", "clearTimeout", "clearInterval",
  "setImmediate", "requestAnimationFrame", "queueMicrotask",
  "__proto__",
];

/**
 * Host globals that are ordinary CAD part names ("top", "parent", "screen",
 * gear "module", ...). They are only dangerous as *free* references. Once the
 * DSL defines one as a variable it is a local binding for the whole script —
 * `preprocess()` rewrites bare assignments to `var`, which hoists, and the
 * regen engine passes step variables as function parameters — so the real
 * global is unreachable. Blanket-blocking them rejected legitimate models.
 */
const SHADOWABLE_GLOBALS: ReadonlyArray<string> = [
  "top", "parent", "self", "frames", "screen",
  "location", "history", "opener", "module",
];

const BLOCKED_PATTERNS: ReadonlyArray<{ re: RegExp; message: string }> = [
  { re: /\bwhile\s*\(/,               message: "while loops are not allowed" },
  { re: /\bfor\s*\(/,                 message: "for loops are not allowed" },
  { re: /\bdo\s*\{/,                  message: "do-while loops are not allowed" },
  { re: /\bfunction\s*[\w(]/,         message: "function declarations are not allowed" },
  { re: /=>/,                         message: "arrow functions are not allowed" },
  { re: /\bnew\s+\w/,                 message: "new expressions are not allowed in DSL" },
  { re: /\bimport\s*\(/,              message: "dynamic import() is not allowed" },
  { re: /\[['"`]constructor['"`]\]/,  message: "constructor access is not allowed" },
  // The identifier scan blanks string literals, so bracket access by string
  // (obj["ev" + "al"]) must be refused outright rather than scanned.
  { re: /\[\s*['"`]/,                 message: "string property access is not allowed" },
];

/** Replace string-literal bodies so quoted text (part labels, colors) is never scanned. */
function stripStringLiterals(line: string): string {
  return line.replace(/(['"`])(?:(?!\1)[^\\]|\\.)*\1/g, '""');
}

/**
 * Drop `//` and `#` comments, ignoring comment markers that sit inside a string
 * literal (color("#3f5e57"), "http://…") so quoted text survives intact.
 */
function stripComments(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quote) {
      if (ch === "\\") { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
    if (ch === "#" || (ch === "/" && line[i + 1] === "/")) return line.slice(0, i);
  }
  return line;
}

/**
 * Every identifier in `text` that is NOT a property access, so `sk.top` and
 * `Param.number` yield only `sk` / `Param`.
 */
function standaloneIdents(text: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === "." && i + 1 < text.length && /[a-zA-Z_$]/.test(text[i + 1]!)) {
      i++;
      while (i < text.length && /[\w$]/.test(text[i]!)) i++;
      continue;
    }
    if (/[a-zA-Z_$]/.test(ch)) {
      const start = i;
      while (i < text.length && /[\w$]/.test(text[i]!)) i++;
      out.push(text.slice(start, i));
      continue;
    }
    i++;
  }
  return out;
}

/**
 * Names the DSL binds as local variables — `const/let/var NAME =` and the
 * bare-assignment form `NAME =` that `preprocess()` turns into `var NAME =`.
 */
function declaredVars(lines: ReadonlyArray<string>): Set<string> {
  const declared = new Set<string>();
  for (const line of lines) {
    const t = line.trim();
    const decl = t.match(/^(?:const|let|var)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=/);
    if (decl) { declared.add(decl[1]!); continue; }
    const bare = t.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=[^=]/);
    if (bare && !/^(return)$/.test(bare[1]!)) declared.add(bare[1]!);
  }
  return declared;
}

function lastMeaningfulLine(code: string): string {
  const lines = code.split("\n").map((l) => l.trim());
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    if (l && !l.startsWith("//") && !l.startsWith("#")) return l;
  }
  return "";
}

export function validateDsl(code: string): ValidationResult {
  const trimmed = code.trim();

  if (!trimmed) {
    return { ok: false, error: "DSL code is empty." };
  }

  // Must reference at least one geometry-producing primitive or operation
  // `sheet` counts: a sheet-metal part emits real geometry from solid()/flat()
  // without the script ever naming a primitive directly.
  //
  // `loft` and `sweep` count too, and leaving them out was not harmless: the DSL
  // spec tells authors that extrude() is an OPEN SHELL and that a flat profiled
  // plate must be built as loft(profile@z0, profile@z1). A loft-only script —
  // the CORRECT construction — was rejected here, so generated models bolted on
  // a token `box(2, 2, 2)` purely to satisfy this regex and unioned it into the
  // part, leaving a stray cube in the geometry, the bounding box and the mass.
  // `thread` builds its own rod, so a threaded-rod script is a shape too.
  if (!/\b(box|cylinder|sphere|helix|extrude|revolve|sheet|loft|sweep|thread)\s*\(/.test(trimmed)) {
    return {
      ok: false,
      error: "DSL must use at least one shape: box, cylinder, sphere, helix, thread, extrude, loft, sweep, revolve, or sheet.",
    };
  }

  // Last line must be a shape expression, assignment, or return
  const last = lastMeaningfulLine(trimmed);
  const isReturn     = /^return\s/.test(last);
  const isBareCall   = /^[a-zA-Z_][a-zA-Z0-9_.]*\s*[\.(]/.test(last);
  const isBareAssign = /^[a-zA-Z_][a-zA-Z0-9_]*\s*=\s*[a-zA-Z_]/.test(last);
  const isConstDecl  = /^(const|let|var)\s/.test(last);
  // A lone variable reference (e.g. `u2`) is a valid result expression — the
  // executor wraps it as `return (u2);` and the regen engine falls back to the
  // last shape-producing step. Reconstructed-from-STEP DSL ends this way.
  const isBareIdent  = /^[a-zA-Z_$][\w$]*\s*;?$/.test(last);

  if (!isReturn && !isBareCall && !isBareAssign && !isConstDecl && !isBareIdent) {
    return {
      ok: false,
      error: "Last line must be a shape expression (e.g. subtract(body, hole)) or assignment.",
    };
  }

  // Security checks — scan code only: string literals (part labels, colors) and
  // comments are blanked first so `color(lid, "#ccc", "top plate")` is fine.
  // Comments dropped, string literals intact — BLOCKED_PATTERNS must still see
  // quoted text such as ["constructor"].
  const codeNoComments = trimmed.split("\n").map(stripComments).join("\n");
  // Strings blanked too — identifiers are scanned on this.
  const codeLines = codeNoComments.split("\n").map(stripStringLiterals);

  const declared = declaredVars(codeLines);
  const referenced = new Set(standaloneIdents(codeLines.join("\n")));

  for (const ident of BLOCKED_IDENTIFIERS) {
    if (referenced.has(ident)) {
      return {
        ok: false,
        error: `Forbidden identifier "${ident}". Only DSL functions are allowed.`,
      };
    }
  }

  // Shadowable globals are allowed as part names, but not as free references.
  for (const ident of SHADOWABLE_GLOBALS) {
    if (referenced.has(ident) && !declared.has(ident)) {
      return {
        ok: false,
        error: `"${ident}" is a browser global — define it as a DSL variable (e.g. ${ident} = box(...)) or rename it.`,
      };
    }
  }

  for (const { re, message } of BLOCKED_PATTERNS) {
    if (re.test(codeNoComments)) {
      return { ok: false, error: `Invalid construct: ${message}.` };
    }
  }

  // Syntax check — convert bare assignments to var first
  const parseableCode = trimmed
    .split("\n")
    .map((line) => {
      const t = line.trim();
      // Normalise '#' full-line comments to JS '//' for the syntax check.
      if (t.startsWith("#")) return line.replace(/^(\s*)#/, "$1//");
      if (
        /^[a-zA-Z_][a-zA-Z0-9_]*\s*=/.test(t) &&
        !/^(const|let|var|return)\s/.test(t)
      ) {
        return "var " + t + (t.endsWith(";") ? "" : ";");
      }
      return line;
    })
    .join("\n");

  try {
    // eslint-disable-next-line no-new-func
    new Function(...DSL_SCOPE, `"use strict";\n${parseableCode}`);
  } catch (e) {
    return { ok: false, error: `Syntax error: ${(e as SyntaxError).message}` };
  }

  return { ok: true };
}
