import { createDslScope, collectSheetParts, Shape, MultiBody, type CadNode, type SheetInfo } from "./dsl";
import { validateDsl } from "./validator";
import { ParamRegistry, type ParamDef, type ParamValues } from "./params";

/**
 * Present when the DSL returned a MultiBody (assembly() / body() call).
 * Each entry carries the name, optional color, and the CadNode for that body.
 * Null for legacy single-body scripts — those follow the existing code path.
 */
export interface MultiBodyResult {
  bodies: Array<{ name: string; color?: string; node: CadNode }>;
}

export interface RunResult {
  /** For single-body: the shape node. For multi-body: union of all bodies (for picking). */
  node:      CadNode;
  paramDefs: ParamDef[];
  /** Non-null when the DSL returned assembly() or body(). */
  multiBody: MultiBodyResult | null;
  /** The sheet-metal parts the script made (sheet() … solid(), formedSheet()): their flat patterns, or why none. */
  sheets: SheetInfo[];
}

/**
 * Preprocess bare-assignment DSL into valid JS:
 *   body = cylinder(80, 40)   →   var body = cylinder(80, 40);
 *   subtract(body, hole)      →   return subtract(body, hole);
 *
 * Also passes through modern-style code (const + return) unchanged so
 * both formats work.
 */
function preprocess(raw: string): string {
  const lines = raw.split("\n");
  const out: string[] = [];
  let lastVarName: string | null = null;

  for (const line of lines) {
    const t = line.trim();

    if (!t || t.startsWith("//")) {
      out.push(line);
      continue;
    }

    // Tolerate '#' full-line comments (e.g. reconstructed-from-STEP DSL) by
    // normalising them to JS '//' so new Function() can parse them.
    if (t.startsWith("#")) {
      out.push(line.replace(/^(\s*)#/, "$1//"));
      continue;
    }

    if (/^(const|let|var|return)\s/.test(t)) {
      // Also inject label when a const/let/var assignment calls color() directly
      const declMatch = t.match(/^(const|let|var)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
      if (declMatch) {
        const [, kw, varName, rawExpr] = declMatch;
        const expr = rawExpr!.replace(/;$/, "");
        if (/^color\s*\(/.test(expr)) {
          const lastParen = expr.lastIndexOf(")");
          if (lastParen !== -1) {
            const finalExpr = `${expr.slice(0, lastParen)}, "${varName}"${expr.slice(lastParen)}`;
            out.push(`${kw} ${varName} = ${finalExpr};`);
            lastVarName = varName!;
            continue;
          }
        }
      }
      out.push(line);
      lastVarName = null;
      continue;
    }

    // Bare assignment: identifier = expression (but not method calls like sk.line(...))
    const m = t.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
    if (m) {
      const varName = m[1]!;
      const expr    = m[2]!.replace(/;$/, "");
      // Inject variable name as label into direct color() calls so the parts
      // panel can display the DSL variable name instead of "Part N".
      let finalExpr = expr;
      if (/^color\s*\(/.test(expr)) {
        const lastParen = expr.lastIndexOf(")");
        if (lastParen !== -1) {
          finalExpr = `${expr.slice(0, lastParen)}, "${varName}"${expr.slice(lastParen)}`;
        }
      }
      out.push(`var ${varName} = ${finalExpr};`);
      lastVarName = varName;
      continue;
    }

    out.push(line);
    lastVarName = null;
  }

  // Ensure last meaningful line has a return
  let i = out.length - 1;
  while (i >= 0 && !out[i]!.trim()) i--;
  if (i < 0) return out.join("\n");

  const last = out[i]!.trim();

  if (last.startsWith("return")) {
    // already fine
  } else if (last.startsWith("var ") && lastVarName) {
    out.push(`return ${lastVarName};`);
  } else {
    out[i] = `return (${last.replace(/;$/, "")});`;
  }

  return out.join("\n");
}

export function runScript(code: string, paramValues: ParamValues = {}): RunResult {
  const validation = validateDsl(code);
  if (!validation.ok) throw new Error(validation.error);

  const processed = preprocess(code);

  const registry = new ParamRegistry(paramValues);

  // Build the Param namespace object injected into DSL scope
  const Param = {
    number: (
      label: string,
      defaultVal: number,
      min?: number,
      max?: number,
      step?: number,
    ) => registry.number(label, defaultVal, min, max, step),
  };

  const scope  = { ...createDslScope(), Param };
  const names  = Object.keys(scope) as (keyof typeof scope)[];
  const values = names.map((n) => scope[n]);

  const body = `"use strict";\n${processed}`;
  let fn: (...args: unknown[]) => unknown;
  try {
    // eslint-disable-next-line no-new-func
    fn = new Function(...names, body) as typeof fn;
  } catch (e) {
    throw new Error(`Syntax error in DSL: ${(e as Error).message}`);
  }

  let result: unknown;
  let sheets: SheetInfo[] = [];
  try {
    ({ result, sheets } = collectSheetParts(() => fn(...values)));
  } catch (e) {
    throw new Error(`Runtime error in DSL: ${(e as Error).message}`);
  }

  // ── Multi-body path: assembly() or body() returned a MultiBody ──────────────
  if (result instanceof MultiBody) {
    if (result.bodies.length === 0) {
      throw new Error("assembly() produced zero bodies — add at least one body() call.");
    }

    // Build a union CadNode over all bodies so that existing topology/picking
    // code continues to work without any changes (it sees a single shape).
    const unionNode = result.bodies
      .map((b) => b.node)
      .reduce((acc, node) => ({ type: "union" as const, a: acc, b: node }));

    return {
      node:      unionNode,
      paramDefs: registry.getDefs(),
      multiBody: {
        bodies: result.bodies.map((b) => ({
          name:  b.name,
          color: b.color,
          node:  b.node,
        })),
      },
      sheets,
    };
  }

  // ── Single-body path: legacy behaviour unchanged ──────────────────────────
  if (!(result instanceof Shape)) {
    throw new Error(
      "DSL must end with a shape expression (e.g. subtract(body, hole)) or return <shape>.",
    );
  }

  return { node: result.node, paramDefs: registry.getDefs(), multiBody: null, sheets };
}
