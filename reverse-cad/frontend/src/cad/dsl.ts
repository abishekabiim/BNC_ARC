/**
 * CAD DSL — builds an immutable IR tree. No geometry here; evaluation to
 * Three.js happens in evaluate.ts. Conventions: millimetres, Z up,
 * box/cylinder base on z=0, sphere centered at origin.
 */

import { solveConstraints } from "./sketch/solver";
import type { SConstraint, SSeg, SPoint } from "./sketch/solver";
import type { TopoName } from "./topology/types";

// ── Multi-body types ──────────────────────────────────────────────────────────

export interface NamedBody {
  name:   string;
  color?: string;
  node:   CadNode;
}

/**
 * Returned by body() and assembly() DSL functions.
 * When runScript() sees a MultiBody result it takes the multi-body path:
 * each NamedBody is built independently, results are separate mesh+topology
 * handles. Backward compat: scripts returning Shape follow the existing path.
 */
export class MultiBody {
  constructor(readonly bodies: NamedBody[]) {}
}

// ── Sketch types ──────────────────────────────────────────────────────────────

export type SketchPlane = "xy" | "xz" | "yz";

export type SketchSegment =
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number }
  | { kind: "arc"; cx: number; cy: number; r: number; a1: number; a2: number }
  | { kind: "circle"; cx: number; cy: number; r: number }
  | { kind: "rect"; x: number; y: number; w: number; h: number }
  | { kind: "spline"; points: Array<[number, number]> };

export interface SketchDef {
  plane: SketchPlane;
  segments: SketchSegment[];
}

/** Mutable 2-D sketch builder; converted to SketchDef when passed to extrude/revolve. */
export class Sketch2D {
  // ── Existing coordinate-based segments ───────────────────────────────
  private readonly _segments: SketchSegment[] = [];

  // ── Point / constraint system ─────────────────────────────────────────
  private _pts:    SPoint[]      = [];
  private _ptSegs: SSeg[]        = [];
  private _cstrs:  SConstraint[] = [];
  private _solved  = false;

  constructor(readonly plane: SketchPlane = "xy") {}

  // ── Coordinate-based API (unchanged) ─────────────────────────────────

  line(x1: number, y1: number, x2: number, y2: number): this {
    this._segments.push({ kind: "line", x1, y1, x2, y2 });
    return this;
  }

  arc(cx: number, cy: number, r: number, a1: number, a2: number): this {
    this._segments.push({ kind: "arc", cx, cy, r, a1, a2 });
    return this;
  }

  circle(cx: number, cy: number, r: number): this {
    this._segments.push({ kind: "circle", cx, cy, r });
    return this;
  }

  rectangle(x: number, y: number, w: number, h: number): this {
    this._segments.push({ kind: "rect", x, y, w, h });
    return this;
  }

  /** Fit a smooth B-spline curve through 2+ [x, y] points (class-A silhouettes). */
  spline(points: Array<[number, number]>): this {
    this._segments.push({ kind: "spline", points });
    return this;
  }

  // ── Point-based API ───────────────────────────────────────────────────

  /** Register a point at (x, y). Returns its integer ID. */
  pt(x: number, y: number): number {
    this._pts.push({ x: num(x, "x"), y: num(y, "y") });
    return this._pts.length - 1;
  }

  /** Add a line segment between two point IDs. Returns segment ID. */
  seg(p1: number, p2: number): number {
    this._ptSegs.push({ p1, p2 });
    return this._ptSegs.length - 1;
  }

  // ── Constraint methods ────────────────────────────────────────────────

  /** Fix a point at its current position (or at explicit x, y). */
  fixed(ptId: number, x?: number, y?: number): this {
    const p = this._pts[ptId] ?? { x: 0, y: 0 };
    this._cstrs.push({ kind: "fixed", pts: [ptId], segs: [], x: x ?? p.x, y: y ?? p.y });
    return this;
  }

  /** Make two points share the same y (horizontal). */
  horizontal(p1: number, p2: number): this {
    this._cstrs.push({ kind: "horizontal", pts: [p1, p2], segs: [] });
    return this;
  }

  /** Make two points share the same x (vertical). */
  vertical(p1: number, p2: number): this {
    this._cstrs.push({ kind: "vertical", pts: [p1, p2], segs: [] });
    return this;
  }

  /** Force two points to the same location. */
  coincident(p1: number, p2: number): this {
    this._cstrs.push({ kind: "coincident", pts: [p1, p2], segs: [] });
    return this;
  }

  /** Make two segments parallel. */
  parallel(s1: number, s2: number): this {
    this._cstrs.push({ kind: "parallel", pts: [], segs: [s1, s2] });
    return this;
  }

  /** Make two segments perpendicular. */
  perpendicular(s1: number, s2: number): this {
    this._cstrs.push({ kind: "perpendicular", pts: [], segs: [s1, s2] });
    return this;
  }

  /** Make two segments equal in length. */
  equal(s1: number, s2: number): this {
    this._cstrs.push({ kind: "equal", pts: [], segs: [s1, s2] });
    return this;
  }

  /**
   * Driving dimension: set the distance between two points.
   * Use with Param.number() for a live-slider dimension:
   *   w = Param.number("Width", 50)
   *   sk.distance(p0, p1, w)
   */
  distance(p1: number, p2: number, d: number): this {
    this._cstrs.push({ kind: "distance", pts: [p1, p2], segs: [], value: num(d, "distance") });
    return this;
  }

  /** Drive the angle a segment makes with the X axis (degrees). */
  angle(segId: number, deg: number): this {
    this._cstrs.push({ kind: "angle", pts: [], segs: [segId], value: num(deg, "angle") });
    return this;
  }

  /** Constrain a point to lie on a segment's line. */
  pointOnLine(ptId: number, segId: number): this {
    this._cstrs.push({ kind: "pointOnLine", pts: [ptId], segs: [segId] });
    return this;
  }

  /**
   * Run the constraint solver. Updates internal point positions.
   * Called automatically by toDef() if needed.
   */
  solve(): this {
    if (this._pts.length === 0 || this._solved) return this;
    const result = solveConstraints(this._pts, this._ptSegs, this._cstrs);
    for (let i = 0; i < result.points.length; i++) {
      this._pts[i] = result.points[i]!;
    }
    this._solved = true;
    return this;
  }

  toDef(): SketchDef {
    // Auto-solve if there are unsolved point-based segments
    if (this._ptSegs.length > 0 && !this._solved) this.solve();

    const extra: SketchSegment[] = this._ptSegs.map((s) => ({
      kind: "line" as const,
      x1: this._pts[s.p1]?.x ?? 0,
      y1: this._pts[s.p1]?.y ?? 0,
      x2: this._pts[s.p2]?.x ?? 0,
      y2: this._pts[s.p2]?.y ?? 0,
    }));

    return { plane: this.plane, segments: [...this._segments, ...extra] };
  }
}

// ── IR node types ─────────────────────────────────────────────────────────────

export type CadNode =
  | { type: "box"; w: number; d: number; h: number }
  | { type: "cylinder"; h: number; rBottom: number; rTop: number }
  | { type: "sphere"; r: number }
  | { type: "color"; hex: string; label?: string; child: CadNode }
  | { type: "union"; a: CadNode; b: CadNode }
  | { type: "subtract"; a: CadNode; b: CadNode }
  | { type: "translate"; x: number; y: number; z: number; child: CadNode }
  | { type: "rotate"; axis: "x" | "y" | "z"; deg: number; child: CadNode }
  | { type: "fillet";  radius: number;   refs?: TopoName[]; child: CadNode }
  | { type: "chamfer"; distance: number; refs?: TopoName[]; child: CadNode }
  | { type: "extrude"; sketch: SketchDef; depth: number }
  | { type: "revolve"; sketch: SketchDef; angle: number }
  | { type: "loft"; sketches: SketchDef[] }
  | { type: "sweep"; profile: SketchDef; path: SketchDef }
  | { type: "linearPattern"; count: number; dx: number; dy: number; dz: number; child: CadNode }
  | { type: "circularPattern"; count: number; totalAngle: number; child: CadNode }
  | { type: "mirror"; plane: "xy" | "xz" | "yz"; child: CadNode };

export class Shape {
  constructor(public readonly node: CadNode) {}

  union(other: Shape): Shape {
    return new Shape({ type: "union", a: this.node, b: asShape(other).node });
  }
  subtract(other: Shape): Shape {
    return new Shape({ type: "subtract", a: this.node, b: asShape(other).node });
  }
  translate(x = 0, y = 0, z = 0): Shape {
    return new Shape({ type: "translate", x, y, z, child: this.node });
  }
  rotateX(deg: number): Shape {
    return new Shape({ type: "rotate", axis: "x", deg, child: this.node });
  }
  rotateY(deg: number): Shape {
    return new Shape({ type: "rotate", axis: "y", deg, child: this.node });
  }
  rotateZ(deg: number): Shape {
    return new Shape({ type: "rotate", axis: "z", deg, child: this.node });
  }
  color(hex: string): Shape {
    return new Shape({ type: "color", hex, child: this.node });
  }
}

function asShape(s: Shape): Shape {
  if (!(s instanceof Shape)) {
    throw new Error("Expected a Shape (box/cylinder/sphere/extrude/revolve result).");
  }
  return s;
}

function asSketch(s: unknown): Sketch2D {
  if (!(s instanceof Sketch2D)) {
    throw new Error("Expected a Sketch2D (result of sketch()).");
  }
  return s;
}

function num(v: unknown, name: string): number {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a finite number`);
  return n;
}

// ── DSL scope ─────────────────────────────────────────────────────────────────

export type MirrorPlane = "xy" | "xz" | "yz";

export interface DslScope {
  box:             (w: number, d: number, h: number) => Shape;
  cylinder:        (h: number, rBottom: number, rTop?: number) => Shape;
  sphere:          (r: number) => Shape;
  color:           (s: Shape, hex: string, label?: string) => Shape;
  union:           (a: Shape, b: Shape) => Shape;
  subtract:        (a: Shape, b: Shape) => Shape;
  translate:       (s: Shape, x: number, y: number, z: number) => Shape;
  rotateX:         (s: Shape, deg: number) => Shape;
  rotateY:         (s: Shape, deg: number) => Shape;
  rotateZ:         (s: Shape, deg: number) => Shape;
  sketch:          (plane?: SketchPlane) => Sketch2D;
  extrude:         (sk: Sketch2D, depth: number) => Shape;
  revolve:         (sk: Sketch2D, angle?: number) => Shape;
  loft:            (...sketches: Sketch2D[]) => Shape;
  sweep:           (profile: Sketch2D, path: Sketch2D) => Shape;
  fillet:          (s: Shape, radius: number) => Shape;
  chamfer:         (s: Shape, distance: number) => Shape;
  /** Fillet only the edges described by refs (EntityRef.name values from a pick). */
  filletEdges:     (s: Shape, refs: TopoName[], radius: number) => Shape;
  /** Chamfer only the edges described by refs (EntityRef.name values from a pick). */
  chamferEdges:    (s: Shape, refs: TopoName[], distance: number) => Shape;
  linearPattern:   (s: Shape, count: number, dx: number, dy?: number, dz?: number) => Shape;
  circularPattern: (s: Shape, count: number, totalAngle?: number) => Shape;
  mirror:          (s: Shape, plane: MirrorPlane) => Shape;
  /**
   * Wrap a Shape into a named body for use inside assembly().
   * color is an optional hex string applied to this body's mesh.
   */
  body:            (name: string, shape: Shape, color?: string) => MultiBody;
  /**
   * Combine named bodies into a multi-body result.
   * Accepts any mix of MultiBody (from body()) and bare Shape values.
   * A bare Shape is auto-named "Body N".
   */
  assembly:        (...parts: Array<MultiBody | Shape>) => MultiBody;
}

export function createDslScope(): DslScope {
  return {
    box: (w, d, h) =>
      new Shape({ type: "box", w: num(w, "width"), d: num(d, "depth"), h: num(h, "height") }),

    cylinder: (h, rBottom, rTop) =>
      new Shape({
        type: "cylinder",
        h: num(h, "height"),
        rBottom: num(rBottom, "radius"),
        rTop: rTop === undefined ? num(rBottom, "radius") : num(rTop, "rTop"),
      }),

    sphere: (r) => new Shape({ type: "sphere", r: num(r, "radius") }),

    color: (s, hex, label?) => new Shape({ type: "color", hex: String(hex), label: label ? String(label) : undefined, child: asShape(s).node }),

    union:    (a, b) => asShape(a).union(b),
    subtract: (a, b) => asShape(a).subtract(b),
    translate:(s, x, y, z) => asShape(s).translate(x, y, z),
    rotateX:  (s, deg) => asShape(s).rotateX(deg),
    rotateY:  (s, deg) => asShape(s).rotateY(deg),
    rotateZ:  (s, deg) => asShape(s).rotateZ(deg),

    sketch: (plane = "xy") => new Sketch2D(plane),

    extrude: (sk, depth) =>
      new Shape({ type: "extrude", sketch: asSketch(sk).toDef(), depth: num(depth, "depth") }),

    revolve: (sk, angle = 360) =>
      new Shape({ type: "revolve", sketch: asSketch(sk).toDef(), angle: num(angle, "angle") }),

    loft: (...sketches) => {
      if (sketches.length < 2) throw new Error("loft() requires at least 2 sketches.");
      return new Shape({ type: "loft", sketches: sketches.map((sk) => asSketch(sk).toDef()) });
    },

    sweep: (profile, path) =>
      new Shape({ type: "sweep", profile: asSketch(profile).toDef(), path: asSketch(path).toDef() }),

    fillet:  (s, radius)   => new Shape({ type: "fillet",  radius: num(radius, "radius"),      child: asShape(s).node }),
    chamfer: (s, distance) => new Shape({ type: "chamfer", distance: num(distance, "distance"), child: asShape(s).node }),

    filletEdges: (s, refs, radius) => {
      if (!Array.isArray(refs) || refs.length === 0)
        throw new Error("filletEdges() requires a non-empty refs array (use EntityRef.name values).");
      return new Shape({ type: "fillet", radius: num(radius, "radius"), refs, child: asShape(s).node });
    },

    chamferEdges: (s, refs, distance) => {
      if (!Array.isArray(refs) || refs.length === 0)
        throw new Error("chamferEdges() requires a non-empty refs array (use EntityRef.name values).");
      return new Shape({ type: "chamfer", distance: num(distance, "distance"), refs, child: asShape(s).node });
    },

    linearPattern: (s, count, dx, dy = 0, dz = 0) =>
      new Shape({
        type: "linearPattern",
        count: Math.max(1, Math.round(num(count, "count"))),
        dx: num(dx, "dx"), dy: num(dy, "dy"), dz: num(dz, "dz"),
        child: asShape(s).node,
      }),

    circularPattern: (s, count, totalAngle = 360) =>
      new Shape({
        type: "circularPattern",
        count: Math.max(1, Math.round(num(count, "count"))),
        totalAngle: num(totalAngle, "totalAngle"),
        child: asShape(s).node,
      }),

    mirror: (s, plane) => {
      if (plane !== "xy" && plane !== "xz" && plane !== "yz") {
        throw new Error(`mirror plane must be "xy", "xz", or "yz"`);
      }
      return new Shape({ type: "mirror", plane, child: asShape(s).node });
    },

    body: (name, shape, color?) => {
      if (!name || typeof name !== "string") throw new Error("body() requires a non-empty name string.");
      return new MultiBody([{
        name:  String(name),
        color: color !== undefined ? String(color) : undefined,
        node:  asShape(shape).node,
      }]);
    },

    assembly: (...parts) => {
      if (parts.length === 0) throw new Error("assembly() requires at least one argument.");
      const bodies: NamedBody[] = [];
      let autoIndex = 1;
      for (const part of parts) {
        if (part instanceof MultiBody) {
          bodies.push(...part.bodies);
        } else if (part instanceof Shape) {
          bodies.push({ name: `Body ${autoIndex++}`, node: part.node });
        } else {
          throw new Error("assembly() arguments must be Shape or MultiBody (result of body()).");
        }
      }
      return new MultiBody(bodies);
    },
  };
}
