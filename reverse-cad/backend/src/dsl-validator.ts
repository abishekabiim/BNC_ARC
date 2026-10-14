/**
 * DSL validation — called on every string returned by the LLM before sending
 * to the frontend or using in a retry prompt.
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
  "box", "cylinder", "sphere",
  "color",
  "union", "subtract", "group",
  "translate", "rotateX", "rotateY", "rotateZ",
  "fillet", "chamfer", "filletEdges", "chamferEdges",
  "extrude", "revolve", "sketch", "loft", "sweep",
  "circularPattern", "linearPattern", "mirror",
  "Param",
];

const BLOCKED_IDENTIFIERS: ReadonlyArray<string> = [
  "window", "document", "navigator",
  "alert", "confirm", "prompt",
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

const BLOCKED_PATTERNS: ReadonlyArray<{ re: RegExp; message: string }> = [
  { re: /\bwhile\s*\(/,              message: "while loops are not allowed" },
  { re: /\bfor\s*\(/,                message: "for loops are not allowed" },
  { re: /\bdo\s*\{/,                 message: "do-while loops are not allowed" },
  { re: /\bfunction\s*[\w(]/,        message: "function declarations are not allowed" },
  { re: /=>/,                        message: "arrow functions are not allowed" },
  { re: /\bnew\s+\w/,                message: "new expressions are not allowed in DSL" },
  { re: /\bimport\s*\(/,             message: "dynamic import() is not allowed" },
  { re: /\[['"`]constructor['"`]\]/, message: "constructor access is not allowed" },
  // The identifier scan blanks string literals, so bracket access by string
  // (obj["ev" + "al"]) must be refused outright rather than scanned.
  { re: /\[\s*['"`]/,                message: "string property access is not allowed" },
];

/**
 * Host globals that are ordinary CAD part names ("top", "parent", "screen",
 * gear "module", ...). They are only dangerous as *free* references — once the
 * DSL defines one as a variable it becomes a local binding for the whole
 * script (the frontend executor rewrites bare assignments to hoisted `var`s,
 * and the regen engine passes step variables as function parameters), so the
 * real global is unreachable. Blanket-blocking them rejected valid models.
 */
const SHADOWABLE_GLOBALS: ReadonlyArray<string> = [
  "top", "parent", "self", "frames", "screen",
  "location", "history", "opener", "module",
];

// ─────────────────────────────────────────────────────────────────────────────
// P0.1 — Static undefined-variable check
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Identifiers that are always in scope without a prior definition:
 * DSL primitives (mirrors DSL_SCOPE) plus standard JS globals that can
 * appear in numeric expressions (Math.PI, Number.isFinite, etc.).
 */
const ALWAYS_DEFINED: ReadonlySet<string> = new Set<string>([
  // DSL scope — mirrors DSL_SCOPE exactly
  "box", "cylinder", "sphere",
  "color",
  "union", "subtract", "group",
  "translate", "rotateX", "rotateY", "rotateZ",
  "fillet", "chamfer", "filletEdges", "chamferEdges",
  "extrude", "revolve", "sketch", "loft", "sweep",
  "circularPattern", "linearPattern", "mirror",
  "Param",
  // JS value keywords
  "true", "false", "null", "undefined",
  // JS globals usable in numeric DSL expressions
  "Math", "Number", "Boolean", "String", "Array", "Object",
  "NaN", "Infinity", "parseInt", "parseFloat", "isNaN", "isFinite",
]);

/** JS reserved words — cannot be user variable names. */
const JS_KEYWORDS: ReadonlySet<string> = new Set<string>([
  "const", "let", "var", "return",
  "if", "else", "typeof", "instanceof",
  "in", "of", "void", "delete", "throw", "new", "class", "extends",
  "import", "export", "from", "as", "default",
  "switch", "case", "break", "continue",
  "do", "while", "for",
  "try", "catch", "finally",
  "debugger", "with", "yield", "async", "await", "static", "super",
]);

/** Replace string literals with empty strings to prevent false positives on quoted content. */
function stripStringLiterals(line: string): string {
  return line.replace(/(['"`])(?:(?!\1)[^\\]|\\.)*\1/g, '""');
}

/**
 * Drop `//` comments, ignoring markers inside a string literal (color("#3f5e57"),
 * "http://…") so quoted text survives for the pattern checks.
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
    if (ch === "/" && line[i + 1] === "/") return line.slice(0, i);
  }
  return line;
}

/**
 * Blank out numeric literals — including scientific notation (1e-3, 2.5E+4) and
 * hex (0x1F) — so the exponent letter `e`/`E` or hex digits are never mistaken
 * for an undefined variable. Identifiers (letter-first, e.g. `box2`) are left
 * intact because the match must START with a digit.
 */
function stripNumericLiterals(line: string): string {
  return line
    .replace(/\b0[xX][0-9a-fA-F]+/g, " ")          // hex
    .replace(/\b\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?/g, " ") // decimal + scientific
    .replace(/\.\d+(?:[eE][+-]?\d+)?/g, " ");      // leading-dot floats (.5, .5e3)
}

/**
 * Scan `text` and return every identifier NOT immediately preceded by a dot.
 * Property accesses (`.line`, `.number`, `.rectangle`, etc.) are skipped, so
 * `sk.line(...)` only yields `["sk"]` and `Param.number(...)` only yields `["Param"]`.
 */
function standaloneIdents(text: string): string[] {
  const result: string[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    // Dot followed by an identifier — skip the whole property name.
    if (ch === "." && i + 1 < text.length && /[a-zA-Z_]/.test(text[i + 1]!)) {
      i++; // consume the dot
      while (i < text.length && /[a-zA-Z0-9_]/.test(text[i]!)) i++;
      continue;
    }
    // Start of a standalone identifier.
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < text.length && /[a-zA-Z0-9_]/.test(text[i]!)) i++;
      result.push(text.slice(start, i));
      continue;
    }
    i++;
  }
  return result;
}

/**
 * Given a string-stripped, semicolon-trimmed DSL line, return:
 *   - `definedVar`: the name being assigned on this line (null for expression lines)
 *   - `rhs`:        the expression part whose identifiers must already be defined
 *
 * The LHS name is NOT checked against `defined` — it is the thing being defined.
 * Only the RHS (or the full expression for bare calls) is checked.
 */
function splitAssignment(t: string): { definedVar: string | null; rhs: string } {
  // const / let / var  NAME = RHS
  const decl = t.match(/^(?:const|let|var)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([\s\S]*)$/);
  if (decl) return { definedVar: decl[1]!, rhs: decl[2]! };

  // NAME = RHS  (bare assignment — NAME must not be a JS keyword)
  const bare = t.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([\s\S]*)$/);
  if (bare && !JS_KEYWORDS.has(bare[1]!)) return { definedVar: bare[1]!, rhs: bare[2]! };

  // return EXPR
  const ret = t.match(/^return\s+([\s\S]*)$/);
  if (ret) return { definedVar: null, rhs: ret[1]! };

  // Bare expression (method call, function call, last-line shape expression)
  return { definedVar: null, rhs: t };
}

/**
 * Static pass: verify that every identifier referenced in the DSL was defined
 * on an earlier line (or is a built-in).  Reports the first violation found.
 *
 * Called after the syntax check so the code is guaranteed structurally valid.
 */
function checkUndefinedVars(code: string): ValidationResult {
  const defined = new Set<string>(ALWAYS_DEFINED);
  const lines = code.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i]!.trim().replace(/;+$/, "");
    if (!t || t.startsWith("//")) continue;

    const stripped = stripNumericLiterals(stripStringLiterals(t));
    const { definedVar, rhs } = splitAssignment(stripped);

    for (const name of standaloneIdents(rhs)) {
      if (JS_KEYWORDS.has(name)) continue;
      if (defined.has(name)) continue;
      return {
        ok: false,
        error: `undefined variable "${name}" at line ${i + 1} — every name must be defined before use`,
      };
    }

    // Register the definition AFTER checking RHS so a name cannot reference
    // itself on its own first-definition line (e.g. body = union(body, x)
    // where body was never previously defined).
    if (definedVar !== null) defined.add(definedVar);
  }

  return { ok: true };
}

function lastMeaningfulLine(code: string): string {
  const lines = code.split("\n").map((l) => l.trim());
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    if (l && !l.startsWith("//")) return l;
  }
  return "";
}

export function validateDsl(code: string): ValidationResult {
  const trimmed = code.trim();

  if (!trimmed) {
    return { ok: false, error: "The generated DSL is empty." };
  }

  if (!/\b(box|cylinder|sphere|extrude|revolve)\s*\(/.test(trimmed)) {
    return { ok: false, error: "DSL must include at least one shape operation: box, cylinder, sphere, extrude, or revolve." };
  }

  // Last line must be a shape expression, assignment, or return
  const last = lastMeaningfulLine(trimmed);
  const isReturn    = /^return\s/.test(last);
  const isBareCall  = /^[a-zA-Z_][a-zA-Z0-9_]*\s*\(/.test(last);
  const isAssign    = /^[a-zA-Z_][a-zA-Z0-9_]*\s*=\s*[a-zA-Z_]/.test(last);
  const isConstDecl = /^(const|let|var)\s/.test(last);

  if (!isReturn && !isBareCall && !isAssign && !isConstDecl) {
    return {
      ok: false,
      error: "Last line must be a shape expression like subtract(body, hole) or an assignment.",
    };
  }

  // Security scan runs on code only — string literals (part labels, colors) and
  // comments are blanked first, so color(lid, "#ccc", "top plate") is fine.
  const codeNoComments = trimmed.split("\n").map(stripComments).join("\n");
  const scannableCode = codeNoComments
    .split("\n")
    .map(stripStringLiterals)
    .join("\n");

  const declared = new Set<string>();
  for (const line of scannableCode.split("\n")) {
    const { definedVar } = splitAssignment(line.trim().replace(/;+$/, ""));
    if (definedVar !== null) declared.add(definedVar);
  }
  const referenced = new Set(standaloneIdents(scannableCode));

  for (const ident of BLOCKED_IDENTIFIERS) {
    if (referenced.has(ident)) {
      return {
        ok: false,
        error: `Forbidden identifier "${ident}". Use only: ${DSL_SCOPE.join(", ")}.`,
      };
    }
  }

  // Shadowable globals are valid part names, but not as free references.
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

  // P0.1 — static undefined-variable check (runs on trimmed, not parseableCode)
  const undefCheck = checkUndefinedVars(trimmed);
  if (!undefCheck.ok) return undefCheck;

  return { ok: true };
}
