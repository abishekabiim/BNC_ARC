/**
 * Build a SketchDef from an IR sketch node and its associated sketch_method nodes.
 * Translates IROpNode method calls into typed SketchSegment values.
 */

import type { IROpNode, IRValue } from "../dsl/ir";
import type { SketchDef, SketchSegment, SketchPlane } from "./ir-types";

/** Resolve an IRValue to a JavaScript number, or throw if not numeric. */
function resolveNumber(v: IRValue, context: string): number {
  if (v.type === "number") return v.value;
  if (v.type === "ref") {
    throw new Error(`buildSketchDef: unresolved ref "${v.name}" in ${context}`);
  }
  throw new Error(`buildSketchDef: expected number in ${context}, got ${v.type}`);
}

/** Safely resolve an IRValue to a number, returning a fallback on failure. */
function resolveNumberOr(v: IRValue | undefined, fallback: number): number {
  if (!v) return fallback;
  if (v.type === "number") return v.value;
  return fallback;
}

/**
 * Build a SketchDef from a sketch IROpNode plus its sketch_method IROpNode calls.
 *
 * @param sketchNode    - The IROpNode with op='sketch' (may carry plane in args[0])
 * @param sketchCalls   - All sketch_method expression statements from the program
 * @param sketchVarName - The variable name the sketch is bound to (e.g. "sk")
 */
export function buildSketchDef(
  sketchNode: IROpNode,
  sketchCalls: readonly IROpNode[],
  sketchVarName: string,
): SketchDef {
  // Resolve plane from first arg (IRStringNode expected)
  let plane: SketchPlane = "xy";
  const planeArg = sketchNode.args[0];
  if (planeArg && planeArg.type === "string") {
    const v = planeArg.value;
    if (v === "xy" || v === "xz" || v === "yz") {
      plane = v;
    }
  }

  const segments: SketchSegment[] = [];

  // Walk sketchCalls to find sketch_method nodes referencing this sketch variable
  for (const value of sketchCalls) {
    if (value.type !== "op" || value.op !== "sketch_method") continue;

    // args[0] must be an IRRefNode pointing to the sketch variable
    const target = value.args[0];
    if (!target || target.type !== "ref" || target.name !== sketchVarName) continue;

    // srcName is the method name; args[0]=receiver ref, args[1..]=geom args
    const method = value.srcName;
    const params = value.args.slice(1);

    try {
      const seg = buildSegment(method, params);
      if (seg) segments.push(seg);
      else console.warn(`[sketch-builder] Unknown sketch method "${method}" — skipping`);
    } catch (err) {
      console.warn(`[sketch-builder] Failed to build segment for method "${method}": ${(err as Error).message}`);
    }
  }

  if (segments.length === 0) {
    throw new Error(
      `buildSketchDef: sketch "${sketchVarName}" has no segments. ` +
      `Ensure sk.line/arc/circle/rect/spline/polygon calls reference the sketch variable.`,
    );
  }

  return { plane, segments };
}

function buildSegment(method: string, params: readonly IRValue[]): SketchSegment | null {
  switch (method) {
    case "line": {
      // sk.line(x1, y1, x2, y2)
      return {
        kind: "line",
        x1: resolveNumber(params[0]!, "line.x1"),
        y1: resolveNumber(params[1]!, "line.y1"),
        x2: resolveNumber(params[2]!, "line.x2"),
        y2: resolveNumber(params[3]!, "line.y2"),
      };
    }

    case "arc": {
      // sk.arc(cx, cy, r, a1, a2)
      return {
        kind: "arc",
        cx: resolveNumber(params[0]!, "arc.cx"),
        cy: resolveNumber(params[1]!, "arc.cy"),
        r:  resolveNumber(params[2]!, "arc.r"),
        a1: resolveNumber(params[3]!, "arc.a1"),
        a2: resolveNumber(params[4]!, "arc.a2"),
      };
    }

    case "circle": {
      // sk.circle(cx, cy, r)
      return {
        kind: "circle",
        cx: resolveNumber(params[0]!, "circle.cx"),
        cy: resolveNumber(params[1]!, "circle.cy"),
        r:  resolveNumber(params[2]!, "circle.r"),
      };
    }

    case "rectangle": {
      // sk.rectangle(x, y, w, h)
      return {
        kind: "rect",
        x: resolveNumber(params[0]!, "rect.x"),
        y: resolveNumber(params[1]!, "rect.y"),
        w: resolveNumber(params[2]!, "rect.w"),
        h: resolveNumber(params[3]!, "rect.h"),
      };
    }

    case "spline": {
      // sk.spline([[x,y], [x,y], ...])
      const pointsArg = params[0];
      if (!pointsArg || pointsArg.type !== "array") {
        throw new Error("spline: expected array of points");
      }
      const points: Array<[number, number]> = pointsArg.elements.map((el, i) => {
        if (el.type !== "array" || el.elements.length < 2) {
          throw new Error(`spline: point[${i}] must be [x, y]`);
        }
        return [
          resolveNumber(el.elements[0]!, `spline.point[${i}].x`),
          resolveNumber(el.elements[1]!, `spline.point[${i}].y`),
        ];
      });
      return { kind: "spline", points };
    }

    case "ellipse": {
      // sk.ellipse(cx, cy, rx, ry)
      return {
        kind: "ellipse",
        cx: resolveNumber(params[0]!, "ellipse.cx"),
        cy: resolveNumber(params[1]!, "ellipse.cy"),
        rx: resolveNumber(params[2]!, "ellipse.rx"),
        ry: resolveNumber(params[3]!, "ellipse.ry"),
      };
    }

    case "polygon": {
      // sk.polygon([[x,y], ...])
      const pointsArg = params[0];
      if (!pointsArg || pointsArg.type !== "array") {
        throw new Error("polygon: expected array of points");
      }
      if (pointsArg.elements.length < 3) {
        throw new Error("polygon: requires at least 3 points");
      }
      const points: Array<[number, number]> = pointsArg.elements.map((el, i) => {
        if (el.type !== "array" || el.elements.length < 2) {
          throw new Error(`polygon: point[${i}] must be [x, y]`);
        }
        return [
          resolveNumber(el.elements[0]!, `polygon.point[${i}].x`),
          resolveNumber(el.elements[1]!, `polygon.point[${i}].y`),
        ];
      });
      return { kind: "polygon", points };
    }

    // Constraint and point-based methods — not geometry segments
    case "pt":
    case "seg":
    case "fixed":
    case "horizontal":
    case "vertical":
    case "coincident":
    case "parallel":
    case "perpendicular":
    case "equal":
    case "distance":
    case "angle":
    case "pointOnLine":
    case "solve":
      // These are solver methods — not geometric segments, safe to skip
      return null;

    default:
      return null;
  }

  // Suppress TS unreachable warning — exhaustive fallback above returns null
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  void resolveNumberOr;
}
