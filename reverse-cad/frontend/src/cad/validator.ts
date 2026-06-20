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
  "box", "cylinder", "sphere",
  // booleans
  "union", "subtract",
  // transforms
  "translate", "rotateX", "rotateY", "rotateZ",
  // ForgeCAD sketch / operations
  "sketch", "extrude", "revolve", "fillet", "chamfer",
  // pattern + mirror
  "linearPattern", "circularPattern", "mirror",
  // parametric namespace
  "Param",
];

const BLOCKED_IDENTIFIERS: ReadonlyArray<string> = [
  "window", "document", "navigator", "location", "history", "screen",
  "alert", "confirm", "self", "frames", "top", "parent", "opener",
  "process", "global", "globalThis", "__dirname", "__filename",
  "require", "module", "exports", "Buffer",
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
  { re: /\bwhile\s*\(/,               message: "while loops are not allowed" },
  { re: /\bfor\s*\(/,                 message: "for loops are not allowed" },
  { re: /\bdo\s*\{/,                  message: "do-while loops are not allowed" },
  { re: /\bfunction\s*[\w(]/,         message: "function declarations are not allowed" },
  { re: /=>/,                         message: "arrow functions are not allowed" },
  { re: /\bnew\s+\w/,                 message: "new expressions are not allowed in DSL" },
  { re: /\bimport\s*\(/,              message: "dynamic import() is not allowed" },
  { re: /\[['"`]constructor['"`]\]/,  message: "constructor access is not allowed" },
];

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
    return { ok: false, error: "DSL code is empty." };
  }

  // Must reference at least one geometry-producing primitive or operation
  if (!/\b(box|cylinder|sphere|extrude|revolve)\s*\(/.test(trimmed)) {
    return {
      ok: false,
      error: "DSL must use at least one shape: box, cylinder, sphere, extrude, or revolve.",
    };
  }

  // Last line must be a shape expression, assignment, or return
  const last = lastMeaningfulLine(trimmed);
  const isReturn     = /^return\s/.test(last);
  const isBareCall   = /^[a-zA-Z_][a-zA-Z0-9_.]*\s*[\.(]/.test(last);
  const isBareAssign = /^[a-zA-Z_][a-zA-Z0-9_]*\s*=\s*[a-zA-Z_]/.test(last);
  const isConstDecl  = /^(const|let|var)\s/.test(last);

  if (!isReturn && !isBareCall && !isBareAssign && !isConstDecl) {
    return {
      ok: false,
      error: "Last line must be a shape expression (e.g. subtract(body, hole)) or assignment.",
    };
  }

  // Security checks
  for (const ident of BLOCKED_IDENTIFIERS) {
    if (new RegExp(`\\b${ident}\\b`).test(trimmed)) {
      return {
        ok: false,
        error: `Forbidden identifier "${ident}". Only DSL functions are allowed.`,
      };
    }
  }

  for (const { re, message } of BLOCKED_PATTERNS) {
    if (re.test(trimmed)) {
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

  return { ok: true };
}
