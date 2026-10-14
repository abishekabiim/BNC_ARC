import { createDslScope, Shape, MultiBody } from "../dsl";
import type { CadNode } from "../dsl";
import { ParamRegistry } from "../params";
import type { ParamDef, ParamValues } from "../params";
import { validateDsl } from "../validator";
import { toKind } from "../feature-parser";
import type { StepRecord, RegenResult } from "./types";

// ── Source parsing ────────────────────────────────────────────────────────────

interface RawStep {
  varName: string | null;
  lines: string[];
  lineStart: number;
  lineEnd: number;
  /** True when this is a "sk = sketch() + sk.xxx()" group. */
  isSketchGroup: boolean;
  op: string;
  displayArgs: string;
}

function extractOpAndArgs(expr: string): { op: string; displayArgs: string } {
  const m = expr.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\((.*)$/s);
  if (m) {
    const inner = m[2]!.replace(/\)\s*;?\s*$/, "").trim();
    return { op: m[1]!, displayArgs: inner.slice(0, 44) };
  }
  return { op: expr.slice(0, 24).trim(), displayArgs: "" };
}

function parseRawSteps(code: string): RawStep[] {
  const srcLines = code.split("\n");
  const steps: RawStep[] = [];
  let i = 0;

  while (i < srcLines.length) {
    const raw = srcLines[i]!;
    const t = raw.trim();
    if (!t || t.startsWith("//") || t.startsWith("#")) { i++; continue; }

    // Old-style: const/let/var declaration
    if (/^(const|let|var)\s/.test(t)) {
      const declMatch = t.match(/^(?:const|let|var)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
      if (declMatch) {
        const varName = declMatch[1]!;
        const expr = declMatch[2]!.replace(/;$/, "").trim();
        const { op, displayArgs } = extractOpAndArgs(expr);
        steps.push({ varName, lines: [raw], lineStart: i, lineEnd: i, isSketchGroup: false, op, displayArgs });
      } else {
        steps.push({ varName: null, lines: [raw], lineStart: i, lineEnd: i, isSketchGroup: false, op: "var", displayArgs: "" });
      }
      i++;
      continue;
    }

    // Old-style: return statement
    if (/^return\s/.test(t)) {
      const expr = t.replace(/^return\s+/, "").replace(/;$/, "").trim();
      const { op, displayArgs } = extractOpAndArgs(expr);
      steps.push({ varName: null, lines: [raw], lineStart: i, lineEnd: i, isSketchGroup: false, op, displayArgs });
      i++;
      continue;
    }

    // Bare assignment: identifier = expression
    const assignMatch = t.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
    if (assignMatch) {
      const varName = assignMatch[1]!;
      const expr = assignMatch[2]!.replace(/;$/, "").trim();
      const isSketch = /^sketch\s*\(/.test(expr);
      const lineStart = i;
      const lines: string[] = [raw];

      if (isSketch) {
        i++;
        while (i < srcLines.length) {
          const next = srcLines[i]!;
          const nt = next.trim();
          if (!nt || nt.startsWith("//") || nt.startsWith("#")) { i++; continue; }
          // Absorb sk.method(...) lines
          if (new RegExp(`^${varName}\\s*\\.`).test(nt)) {
            lines.push(next);
            i++;
          } else {
            break;
          }
        }
      } else {
        i++;
      }

      const { op, displayArgs } = extractOpAndArgs(expr);
      steps.push({ varName, lines, lineStart, lineEnd: i - 1, isSketchGroup: isSketch, op, displayArgs });
      continue;
    }

    // Method call on object (standalone, e.g. sk.line(...) not absorbed above)
    const methodMatch = t.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\.\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);
    if (methodMatch) {
      const combined = `${methodMatch[1]!}.${methodMatch[2]!}`;
      steps.push({ varName: null, lines: [raw], lineStart: i, lineEnd: i, isSketchGroup: false, op: combined, displayArgs: "" });
      i++;
      continue;
    }

    // Bare expression (variable reference or call — typically the final output)
    const exprT = t.replace(/;$/, "");
    const { op, displayArgs } = extractOpAndArgs(exprT);
    steps.push({ varName: null, lines: [raw], lineStart: i, lineEnd: i, isSketchGroup: false, op, displayArgs });
    i++;
  }

  return steps;
}

function buildStepCode(raw: RawStep): string {
  if (raw.isSketchGroup && raw.varName) {
    // Create fresh sketch, run all method calls on it, return it
    const firstT = raw.lines[0]!.trim().replace(/;$/, "");
    const assignMatch = firstT.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
    const expr = assignMatch ? assignMatch[2]! : firstT;
    let code = `var ${raw.varName} = ${expr};\n`;
    for (const line of raw.lines.slice(1)) {
      const t = line.trim();
      if (!t || t.startsWith("//") || t.startsWith("#")) continue;
      code += t.endsWith(";") ? `${t}\n` : `${t};\n`;
    }
    code += `return ${raw.varName};`;
    return code;
  }

  if (raw.varName) {
    // Single-line assignment: extract and return the RHS
    const t = raw.lines[0]!.trim().replace(/;$/, "");
    const m = t.match(/^(?:const|let|var\s+)?[a-zA-Z_][a-zA-Z0-9_]*\s*=\s*(.+)$/);
    let expr = m ? m[1]! : t;
    // Inject variable name as label into color() so Parts panel shows DSL names
    if (/^color\s*\(/.test(expr)) {
      const lastParen = expr.lastIndexOf(")");
      if (lastParen !== -1) {
        expr = `${expr.slice(0, lastParen)}, "${raw.varName}"${expr.slice(lastParen)}`;
      }
    }
    return `return (${expr});`;
  }

  // Bare expression or return statement
  const t = raw.lines[0]!.trim().replace(/;$/, "");
  const stripped = t
    .replace(/^(?:const|let|var)\s+[a-zA-Z_][a-zA-Z0-9_]*\s*=\s*/, "")
    .replace(/^return\s+/, "");
  return `return (${stripped});`;
}

/**
 * Find variable names from `knownVars` that appear as identifiers in `lines`.
 * Optionally exclude `selfVar` (e.g. the group's own varName in a sketch group).
 */
function findReadVars(lines: string[], knownVars: Set<string>, selfVar?: string): string[] {
  const combined = lines.join(" ");
  const found = new Set<string>();
  for (const m of combined.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\b/g)) {
    const id = m[1]!;
    if (id !== selfVar && knownVars.has(id)) found.add(id);
  }
  return [...found];
}

function stableId(varName: string | null, lineStart: number, firstContent: string): string {
  const s = `${varName ?? ""}|${lineStart}|${firstContent.trim().slice(0, 50)}`;
  let h = 0x811c9dc5;
  for (let j = 0; j < s.length; j++) {
    h ^= s.charCodeAt(j);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `s${h.toString(16)}`;
}

// ── RegenEngine ───────────────────────────────────────────────────────────────

/**
 * Step-by-step DSL execution engine with incremental regeneration.
 *
 * Full run (code changed)  → engine.run(code, paramValues)
 * Incremental run (param)  → engine.rerun(new Set(["Width"]), paramValues)
 *
 * On a param change, only steps whose paramDeps include that param (and their
 * downstream dependents) are re-executed; the rest reuse cached results.
 */
export class RegenEngine {
  private _steps: StepRecord[] = [];
  private _lastCode = "";
  private _cachedParamDefs: ParamDef[] = [];

  getLastCode(): string { return this._lastCode; }
  getSteps(): StepRecord[] { return [...this._steps]; }

  /** Parse new code and do a full run. Creates fresh step records. */
  run(code: string, paramValues: ParamValues = {}): RegenResult {
    const validation = validateDsl(code);
    if (!validation.ok) {
      this._steps = [];
      return { steps: [], finalNode: null, multiBodies: null, paramDefs: [], error: validation.error ?? "Invalid DSL", usedFallbackNode: false, fallbackStepId: null };
    }

    this._lastCode = code;
    const rawSteps = parseRawSteps(code);
    const definedVars = new Set<string>();

    this._steps = rawSteps.map((raw): StepRecord => {
      const readVars = findReadVars(
        raw.lines,
        definedVars,
        raw.isSketchGroup ? (raw.varName ?? undefined) : undefined,
      );
      if (raw.varName) definedVars.add(raw.varName);

      const rawOp = raw.op.includes(".") ? raw.op.split(".").pop()! : raw.op;
      return {
        id: stableId(raw.varName, raw.lineStart, raw.lines[0] ?? ""),
        varName: raw.varName,
        code: buildStepCode(raw),
        lineStart: raw.lineStart,
        lineEnd: raw.lineEnd,
        readVars,
        paramDeps: [],
        status: "pending",
        error: null,
        result: null,
        op: raw.op,
        kind: toKind(rawOp),
        displayArgs: raw.displayArgs,
      };
    });

    const result = this._execute(paramValues);
    this._cachedParamDefs = result.paramDefs;
    return result;
  }

  /**
   * Incremental run: only re-execute steps affected by the changed params.
   * Non-affected steps reuse their cached results.
   */
  rerun(changedParams: Set<string>, paramValues: ParamValues): RegenResult {
    if (this._steps.length === 0) return this.run(this._lastCode, paramValues);

    const dirty = this._computeDirtySet(changedParams);
    for (const step of dirty) { step.status = "pending"; step.error = null; }

    const dirtyIds = new Set(dirty.map((s) => s.id));
    const result = this._execute(paramValues, dirtyIds);

    // Merge param defs so sliders persist for non-dirty steps
    const merged = new Map(this._cachedParamDefs.map((d) => [d.label, d]));
    for (const d of result.paramDefs) merged.set(d.label, d);
    this._cachedParamDefs = [...merged.values()];

    return { ...result, paramDefs: this._cachedParamDefs };
  }

  // ── Private ──────────────────────────────────────────────────────────────────

  /**
   * Walk all steps in order. For each step:
   *   - If not in `dirtyIds`: restore cached result to scope and skip.
   *   - If dirty: execute with current scope, update cache + status.
   * If `dirtyIds` is undefined, all steps are executed (full run).
   */
  private _execute(paramValues: ParamValues, dirtyIds?: Set<string>): RegenResult {
    const registry = new ParamRegistry(paramValues);
    let currentStepId: string | null = null;
    const stepParamDeps = new Map<string, Set<string>>();

    const Param = {
      number: (label: string, def: number, min?: number, max?: number, step?: number) => {
        if (currentStepId) {
          if (!stepParamDeps.has(currentStepId)) stepParamDeps.set(currentStepId, new Set());
          stepParamDeps.get(currentStepId)!.add(label);
        }
        return registry.number(label, def, min, max, step);
      },
    };

    const baseScope = { ...createDslScope(), Param };
    const scope: Record<string, unknown> = {};
    const failedVars = new Set<string>();
    let finalNode: CadNode | null = null;
    let multiBodies: import("../dsl").NamedBody[] | null = null;
    let usedFallbackNode = false;
    let fallbackStepId: string | null = null;

    for (const step of this._steps) {
      const shouldRun = !dirtyIds || dirtyIds.has(step.id);

      if (!shouldRun) {
        // Restore cached result to scope so downstream steps can read it
        if (step.varName && step.result !== null) {
          scope[step.varName] = step.result;
        } else if (!step.varName && step.status === "done") {
          if (step.result instanceof MultiBody) {
            multiBodies = [...step.result.bodies];
            finalNode   = step.result.bodies
              .map((b) => b.node)
              .reduce((acc, node) => ({ type: "union" as const, a: acc, b: node }));
          } else if (step.result instanceof Shape) {
            finalNode = step.result.node;
          }
        }
        // Propagate cached failures into failedVars so downstream suppression works
        if ((step.status === "failed" || step.status === "suppressed") && step.varName) {
          failedVars.add(step.varName);
        }
        continue;
      }

      // Check whether any dependency failed
      if (step.readVars.some((v) => failedVars.has(v))) {
        step.status = "suppressed";
        step.result = null;
        if (step.varName) failedVars.add(step.varName);
        continue;
      }

      step.status = "building";
      const fullScope: Record<string, unknown> = { ...baseScope, ...scope };
      const names = Object.keys(fullScope);
      const vals = names.map((n) => fullScope[n]);

      currentStepId = step.id;
      try {
        // eslint-disable-next-line no-new-func
        const fn = new Function(...names, `"use strict";\n${step.code}`) as (...a: unknown[]) => unknown;
        const res = fn(...vals);

        step.result = res;
        step.status = "done";
        step.error = null;

        if (step.varName) {
          scope[step.varName] = res;
        } else if (res instanceof MultiBody) {
          // Multi-body result: build union node for topology, store bodies separately
          multiBodies = [...res.bodies];
          finalNode = res.bodies
            .map((b) => b.node)
            .reduce((acc, node) => ({ type: "union" as const, a: acc, b: node }));
        } else if (res instanceof Shape) {
          finalNode = res.node;
        }
      } catch (err) {
        step.status = "failed";
        step.error = (err as Error).message;
        step.result = null;
        if (step.varName) failedVars.add(step.varName);
      } finally {
        currentStepId = null;
      }

      const deps = stepParamDeps.get(step.id);
      if (deps) step.paramDeps = [...deps];
    }

    // Fallback: find final node from the last Shape/MultiBody-producing step
    if (!finalNode) {
      for (let i = this._steps.length - 1; i >= 0; i--) {
        const s = this._steps[i]!;
        if (s.status === "done" && s.result instanceof MultiBody) {
          multiBodies = [...s.result.bodies];
          finalNode = s.result.bodies
            .map((b) => b.node)
            .reduce((acc, node) => ({ type: "union" as const, a: acc, b: node }));
          usedFallbackNode = true;
          fallbackStepId = s.id;
          break;
        }
        if (s.status === "done" && s.result instanceof Shape) {
          finalNode = s.result.node;
          usedFallbackNode = true;
          fallbackStepId = s.id;
          break;
        }
        if (s.varName && s.status === "done") {
          const v = scope[s.varName];
          if (v instanceof MultiBody) {
            multiBodies = [...v.bodies];
            finalNode = v.bodies
              .map((b) => b.node)
              .reduce((acc, node) => ({ type: "union" as const, a: acc, b: node }));
            usedFallbackNode = true;
            fallbackStepId = s.id;
            break;
          }
          if (v instanceof Shape) {
            finalNode = v.node;
            usedFallbackNode = true;
            fallbackStepId = s.id;
            break;
          }
        }
      }
    }

    const failedStep = this._steps.find((s) => s.status === "failed");
    return {
      steps: [...this._steps],
      finalNode,
      multiBodies,
      paramDefs: registry.getDefs(),
      usedFallbackNode,
      fallbackStepId,
      error: finalNode
        ? null
        : failedStep
          ? `Step "${failedStep.varName ?? failedStep.op}" failed: ${failedStep.error}`
          : "DSL produced no shape.",
    };
  }

  /**
   * Compute the set of steps that need re-execution given changed params.
   * Uses per-step (not per-varName) dependency edges, correctly handling
   * re-assignments like: hole = cylinder(); hole = translate(hole, ...).
   */
  private _computeDirtySet(changedParams: Set<string>): StepRecord[] {
    // Build step-to-step edges: for each step, which preceding step defined each readVar?
    const varLastDef = new Map<string, string>(); // varName → stepId of last defining step
    const stepDepsMap = new Map<string, string[]>(); // stepId → [depStepIds]

    for (const step of this._steps) {
      const deps: string[] = [];
      for (const v of step.readVars) {
        const defId = varLastDef.get(v);
        if (defId) deps.push(defId);
      }
      stepDepsMap.set(step.id, deps);
      if (step.varName) varLastDef.set(step.varName, step.id);
    }

    // Seed dirty set from steps that directly read changed params
    const dirtyIds = new Set<string>();
    for (const step of this._steps) {
      if (step.paramDeps.some((p) => changedParams.has(p))) {
        dirtyIds.add(step.id);
      }
    }

    // Propagate transitively through step-to-step edges
    let changed = true;
    while (changed) {
      changed = false;
      for (const step of this._steps) {
        if (dirtyIds.has(step.id)) continue;
        const deps = stepDepsMap.get(step.id) ?? [];
        if (deps.some((d) => dirtyIds.has(d))) {
          dirtyIds.add(step.id);
          changed = true;
        }
      }
    }

    return this._steps.filter((s) => dirtyIds.has(s.id));
  }
}
