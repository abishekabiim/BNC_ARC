/**
 * DSL IR evaluator — translates IRProgram into OpenCascade geometry.
 * Dispatches each IROpNode to the corresponding OcctNodeOps method.
 */

import type { IRProgram, IRValue, IROpNode } from "../dsl/ir";
import type { OcctNodeOps } from "./occt-node-ops";
import type { SketchDef } from "./ir-types";
import { buildSketchDef } from "./sketch-builder";

/** Substitute param values into the binding map (overrides Param.number defaults). */
function applyParamValues(
  bindings: Map<string, IRValue>,
  program: IRProgram,
  paramValues: Readonly<Record<string, number>>,
): void {
  for (const param of program.params) {
    if (Object.prototype.hasOwnProperty.call(paramValues, param.name)) {
      bindings.set(param.name, { type: "number", value: paramValues[param.name]! });
    }
  }
}

/** Resolve an IRValue to a JS number, or throw. */
function asNumber(v: IRValue, context: string): number {
  if (v.type === "number") return v.value;
  if (v.type === "ref") throw new Error(`Unresolved ref "${v.name}" in ${context}`);
  throw new Error(`Expected number in ${context}, got ${v.type}`);
}

/**
 * Evaluate an IRProgram to an OpenCascade TopoDS_Shape (returned as `any`).
 *
 * @param program     - Compiled IR program
 * @param ops         - OcctNodeOps instance (wraps a loaded WASM instance)
 * @param paramValues - Optional runtime param overrides (e.g. from UI sliders)
 * @returns The final TopoDS_Shape
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function evalIR(
  program: IRProgram,
  ops: OcctNodeOps,
  paramValues?: Readonly<Record<string, number>>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any {
  if (program.finalValue === null) {
    throw new Error("DSL program has no final value");
  }

  // AST bindings, keyed by name — the LAST declaration wins on lookup here,
  // same as before. Used only as a fallback for `ref`s to names the sequential
  // pre-pass below hasn't reached yet (see `resolved`).
  const bindings = new Map<string, IRValue>();
  for (const binding of program.bindings) {
    bindings.set(binding.name, binding.value);
  }

  // Override with runtime param values if provided
  if (paramValues) {
    applyParamValues(bindings, program, paramValues);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let lastShape: any = null;

  // Progressively-evaluated results, keyed by name, filled in DECLARATION
  // ORDER by the pre-pass loop below. Reassignment idioms are extremely
  // common in generator DSL — e.g. `body = subtract(outer, inner)` followed
  // by `body = fillet(body, 4)` followed by `body = color(body, "#fff")`.
  // `bindings` above collapses all three into one map entry (the last),
  // so evaluating that final expression's inner `ref("body")` would look
  // itself back up and recurse forever. Evaluating in source order and
  // checking `resolved` FIRST for a `ref` makes it resolve to the previous
  // (already-evaluated) value instead, exactly like running a normal script
  // top to bottom.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const resolved = new Map<string, any>();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function evalValue(v: IRValue): any {
    switch (v.type) {
      case "number": return v.value;
      case "string": return v.value;
      case "bool":   return v.value;
      case "array":  return v.elements.map(evalValue);
      case "object": {
        const obj: Record<string, unknown> = {};
        for (const [k, val] of Object.entries(v.props)) {
          obj[k] = evalValue(val);
        }
        return obj;
      }
      case "ref": {
        if (resolved.has(v.name)) return resolved.get(v.name);
        const bound = bindings.get(v.name);
        if (bound === undefined) {
          throw new Error(`Undefined variable "${v.name}"`);
        }
        const val = evalValue(bound);
        resolved.set(v.name, val);
        return val;
      }
      case "op": return evalOp(v);
    }
  }

  /** Resolve an IRValue ref chain through bindings, then extract as a number. */
  function numArg(v: IRValue, ctx: string): number {
    let cur: IRValue = v;
    while (cur.type === "ref") {
      if (resolved.has(cur.name)) {
        const r = resolved.get(cur.name);
        return typeof r === "number" ? r : asNumber(cur, ctx);
      }
      const bound = bindings.get(cur.name);
      if (!bound) throw new Error(`Undefined variable "${cur.name}" in ${ctx}`);
      cur = bound;
    }
    return asNumber(cur, ctx);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function evalOp(node: import("../dsl/ir").IROpNode): any {
    const args = node.args;

    switch (node.op) {
      // ── primitives ──────────────────────────────────────────────────────
      case "box": {
        const w = numArg(args[0]!, "box.width");
        const d = numArg(args[1]!, "box.depth");
        const h = numArg(args[2]!, "box.height");
        const shape = ops.box(w, d, h);
        lastShape = shape;
        return shape;
      }

      case "cylinder": {
        const h       = numArg(args[0]!, "cylinder.height");
        const rBottom = numArg(args[1]!, "cylinder.rBottom");
        const rTop    = args[2] ? numArg(args[2], "cylinder.rTop") : rBottom;
        const shape   = ops.cylinder(h, rBottom, rTop);
        lastShape = shape;
        return shape;
      }

      case "sphere": {
        const r     = numArg(args[0]!, "sphere.radius");
        const shape = ops.sphere(r);
        lastShape = shape;
        return shape;
      }

      // ── booleans ─────────────────────────────────────────────────────────
      case "union": {
        const a     = evalValue(args[0]!);
        const b     = evalValue(args[1]!);
        const shape = ops.union(a, b);
        lastShape = shape;
        return shape;
      }

      case "subtract": {
        const a     = evalValue(args[0]!);
        const b     = evalValue(args[1]!);
        const shape = ops.subtract(a, b);
        lastShape = shape;
        return shape;
      }

      case "intersect": {
        const a     = evalValue(args[0]!);
        const b     = evalValue(args[1]!);
        const shape = ops.intersect(a, b);
        lastShape = shape;
        return shape;
      }

      case "group": {
        const shapes = args.map((a) => evalValue(a));
        const shape  = ops.group(shapes);
        lastShape = shape;
        return shape;
      }

      // ── transforms ───────────────────────────────────────────────────────
      case "translate": {
        const child = evalValue(args[0]!);
        const x     = numArg(args[1]!, "translate.x");
        const y     = numArg(args[2]!, "translate.y");
        const z     = numArg(args[3]!, "translate.z");
        const shape = ops.translate(child, x, y, z);
        lastShape = shape;
        return shape;
      }

      case "rotateX": {
        const child = evalValue(args[0]!);
        const deg   = numArg(args[1]!, "rotateX.deg");
        const shape = ops.rotateX(child, deg);
        lastShape = shape;
        return shape;
      }

      case "rotateY": {
        const child = evalValue(args[0]!);
        const deg   = numArg(args[1]!, "rotateY.deg");
        const shape = ops.rotateY(child, deg);
        lastShape = shape;
        return shape;
      }

      case "rotateZ": {
        const child = evalValue(args[0]!);
        const deg   = numArg(args[1]!, "rotateZ.deg");
        const shape = ops.rotateZ(child, deg);
        lastShape = shape;
        return shape;
      }

      // ── modifiers ────────────────────────────────────────────────────────
      case "fillet": {
        const child  = evalValue(args[0]!);
        const radius = numArg(args[1]!, "fillet.radius");
        const shape  = ops.fillet(child, radius);
        lastShape = shape;
        return shape;
      }

      case "chamfer": {
        const child    = evalValue(args[0]!);
        const distance = numArg(args[1]!, "chamfer.distance");
        const shape    = ops.chamfer(child, distance);
        lastShape = shape;
        return shape;
      }

      // ── color / appearance: pass-through ─────────────────────────────────
      case "color": {
        const shape = evalValue(args[0]!);
        lastShape = shape;
        return shape;
      }

      // ── sketch: captured via sketch_method processing ─────────────────────
      case "sketch": {
        return node;
      }

      case "sketch_method": {
        return node;
      }

      // ── sketch-based solid operations ─────────────────────────────────────
      case "extrude": {
        const sketchVal = evalValue(args[0]!);
        const depth     = numArg(args[1]!, "extrude.depth");
        const sketchDef = resolveSketchDef(sketchVal, args[0]!, bindings, program.sketchCalls);
        const shape     = ops.extrude(sketchDef, depth);
        lastShape = shape;
        return shape;
      }

      case "revolve": {
        const sketchVal = evalValue(args[0]!);
        const angleDeg  = args[1] ? numArg(args[1], "revolve.angle") : 360;
        const sketchDef = resolveSketchDef(sketchVal, args[0]!, bindings, program.sketchCalls);
        const shape     = ops.revolve(sketchDef, angleDeg);
        lastShape = shape;
        return shape;
      }

      case "circularPattern": {
        const child       = evalValue(args[0]!);
        const count       = numArg(args[1]!, "circularPattern.count");
        const totalAngle  = args[2] ? numArg(args[2], "circularPattern.totalAngle") : 360;
        const shape       = ops.circularPattern(child, count, totalAngle);
        lastShape = shape;
        return shape;
      }

      // ── stubs ─────────────────────────────────────────────────────────────
      case "shell":
      case "loft":
      case "sweep":
      case "hole":
      case "draft":
      case "offset":
      case "rib":
      case "linearPattern":
      case "mirror":
      case "unknown": {
        console.warn(`[occt] Unsupported op: ${node.op}, returning last shape`);
        if (lastShape === null) {
          throw new Error(`Op "${node.op}" encountered before any geometry was produced`);
        }
        return lastShape;
      }

      default: {
        const exhaustiveCheck: never = node.op;
        console.warn(`[occt] Unknown op: ${exhaustiveCheck as string}, returning last shape`);
        if (lastShape === null) {
          throw new Error(`Unknown op "${node.op as string}" encountered before any geometry was produced`);
        }
        return lastShape;
      }
    }
  }

  // Evaluate every binding in source-declaration order BEFORE the final
  // expression, so each name's `resolved` entry reflects its value at that
  // point in the script — required for the reassignment idiom described above.
  // (evalValue also lazily fills `resolved` on demand for names referenced
  // out of order, e.g. one binding's expression using a not-yet-reached name.)
  for (const binding of program.bindings) {
    resolved.set(binding.name, evalValue(binding.value));
  }

  const result = evalValue(program.finalValue);
  return result;
}

/**
 * Resolve a sketch argument (which may be an IROpNode sentinel or a ref)
 * to a SketchDef. Handles both direct sketch() nodes and ref-based sketches.
 */
function resolveSketchDef(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sketchVal: any,
  sketchArg: IRValue,
  bindings: Map<string, IRValue>,
  sketchCalls: readonly IROpNode[],
): SketchDef {
  // Find the variable name this sketch is bound to (for sketch_method lookup)
  let sketchVarName: string | null = null;

  if (sketchArg.type === "ref") {
    sketchVarName = sketchArg.name;
  } else if (
    sketchArg.type === "op" &&
    sketchArg.op === "sketch" &&
    sketchVal &&
    typeof sketchVal === "object" &&
    "op" in sketchVal
  ) {
    // Inline sketch — find its binding name by scanning bindings map
    for (const [name, val] of bindings) {
      if (val === sketchArg) {
        sketchVarName = name;
        break;
      }
    }
  }

  if (!sketchVarName) {
    // Try to get the sketch node directly when it is an IROpNode with op='sketch'
    let sketchNode: IROpNode | null = null;
    if (sketchArg.type === "op" && sketchArg.op === "sketch") {
      sketchNode = sketchArg;
    } else if (sketchArg.type === "ref") {
      const bound = bindings.get(sketchArg.name);
      if (bound && bound.type === "op" && bound.op === "sketch") {
        sketchNode = bound;
        sketchVarName = sketchArg.name;
      }
    }

    if (sketchNode && sketchVarName) {
      return buildSketchDef(sketchNode, sketchCalls, sketchVarName);
    }

    // No segments found — construct a minimal fallback
    throw new Error(
      "extrude/revolve: could not resolve sketch variable name for sketch_method lookup. " +
      "Ensure the sketch is assigned to a variable (e.g. sk = sketch('xy')).",
    );
  }

  // Resolve the sketch IROpNode
  const sketchBound = bindings.get(sketchVarName);
  if (!sketchBound || sketchBound.type !== "op" || sketchBound.op !== "sketch") {
    throw new Error(`extrude/revolve: "${sketchVarName}" is not a sketch() node`);
  }

  return buildSketchDef(sketchBound, sketchCalls, sketchVarName);
}

