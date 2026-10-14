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

import { roundedPolySegments } from "./rounded-poly";
import { IMPORTED_PREFIX, isImportedKey } from "./imported-solids";

// ── Sketch types ──────────────────────────────────────────────────────────────

export type SketchPlane = "xy" | "xz" | "yz";

export type SketchSegment =
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number }
  | { kind: "arc"; cx: number; cy: number; r: number; a1: number; a2: number }
  | { kind: "circle"; cx: number; cy: number; r: number }
  | { kind: "rect"; x: number; y: number; w: number; h: number }
  | { kind: "spline"; points: Array<[number, number]> }
  | { kind: "ellipse"; cx: number; cy: number; rx: number; ry: number }
  | { kind: "polygon"; points: Array<[number, number]> };

export interface SketchDef {
  plane: SketchPlane;
  /**
   * Distance along the plane normal at which this sketch sits.
   * xy → +Z, xz → +Y, yz → +X. Defaults to 0 (world plane through the origin).
   *
   * Required for multi-station lofting: loft() blends parallel sections, so each
   * section needs its own offset, e.g. sketch("yz", -2400) … sketch("yz", 2290).
   * Without it every section is coplanar and the loft degenerates.
   */
  offset?: number;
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

  constructor(readonly plane: SketchPlane = "xy", readonly offset: number = 0) {}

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

  /** Closed ellipse arc centred at (cx, cy) with x-radius rx and y-radius ry. */
  ellipse(cx: number, cy: number, rx: number, ry: number): this {
    this._segments.push({ kind: "ellipse", cx, cy, rx, ry });
    return this;
  }

  /** Closed polygon through ≥3 [x, y] points — auto-closes back to the first point. */
  polygon(points: Array<[number, number]>): this {
    if (points.length < 3) throw new Error("polygon() requires at least 3 points.");
    this._segments.push({ kind: "polygon", points });
    return this;
  }

  /**
   * Closed outline given as corner points with a radius each — `[x, y, r]`,
   * with `r` omitted or 0 for a sharp corner. This is how an engineering drawing
   * states a profile: straight runs between corners, an `R` on each corner.
   *
   * The tangent arcs are solved here (see cad/rounded-poly.ts) and expanded
   * immediately into exact `line`/`arc` segments, so nothing downstream needs to
   * know about it and every junction is exact by construction. Deriving those
   * centres by hand is where arc profiles go wrong: a radius sweeping the major
   * way round instead of the minor one, or a centre off by a millimetre, gives a
   * closed-looking wire that is nothing like the drawing.
   *
   *   sk.roundedPoly([[0, 0, 5], [40, 0, 5], [40, 20, 5], [0, 20, 5]])
   */
  roundedPoly(vertices: Array<[number, number, number?]>): this {
    for (const seg of roundedPolySegments(vertices)) this._segments.push(seg);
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

    return { plane: this.plane, offset: this.offset, segments: [...this._segments, ...extra] };
  }
}

// ── IR node types ─────────────────────────────────────────────────────────────

/** Which faces a direct edit - offset(part, distance, where, at) - is about: flat ones by axis, round ones by radius. */
export type OffsetWhere = "x" | "y" | "z" | "r";
export type OffsetCarry = "above" | "below";
export const OFFSET_WHERE: readonly OffsetWhere[] = ["x", "y", "z", "r"];

export type CadNode =
  | { type: "box"; w: number; d: number; h: number }
  /**
   * Geometry kept exactly from an imported file, where no feature could be read for it: `key`
   * names the piece (its STEP is held beside the script — imported-solids.ts), w / d / h are its
   * size. Written  box(w, d, h, "imported:<key>").
   */
  | { type: "imported"; key: string; w: number; d: number; h: number }
  | { type: "cylinder"; h: number; rBottom: number; rTop: number }
  | { type: "sphere"; r: number }
  | { type: "helix"; coilDia: number; pitch: number; turns: number; wireDia: number }
  | { type: "color"; hex: string; label?: string; child: CadNode }
  | { type: "union"; a: CadNode; b: CadNode }
  | { type: "subtract"; a: CadNode; b: CadNode }
  | { type: "translate"; x: number; y: number; z: number; child: CadNode }
  | { type: "scale"; factor: number; child: CadNode }
  | { type: "rotate"; axis: "x" | "y" | "z"; deg: number; child: CadNode }
  // `within`: only the sharp edges whose middle lies inside this region are rounded / bevelled.
  // `also`: further regions with radii of their own, rounded in the SAME operation; an edge inside
  // several regions takes the radius of the last one.
  | { type: "fillet";  radius: number;   refs?: TopoName[]; within?: CadNode; also?: Array<{ radius: number; within: CadNode }>; breakAll?: boolean; child: CadNode }
  | { type: "chamfer"; distance: number; refs?: TopoName[]; within?: CadNode; child: CadNode }
  | { type: "extrude"; sketch: SketchDef; depth: number }
  | { type: "revolve"; sketch: SketchDef; angle: number; axis: "x" | "y" | "z" }
  | { type: "loft"; sketches: SketchDef[]; guides?: SketchDef[] }
  | { type: "sweep"; profile: SketchDef; path: SketchDef }
  | { type: "linearPattern"; count: number; dx: number; dy: number; dz: number; child: CadNode }
  | { type: "circularPattern"; count: number; totalAngle: number; child: CadNode }
  | { type: "mirror"; plane: "xy" | "xz" | "yz"; child: CadNode }
  | { type: "shell"; thickness: number; child: CadNode }
  | { type: "intersect"; a: CadNode; b: CadNode }
  | { type: "hole"; x: number; y: number; z: number; diameter: number; depth: number; through: boolean; child: CadNode }
  | { type: "draft"; angle: number; direction: "x" | "y" | "z"; neutral?: number; child: CadNode }
  /**
   * Without `where`: every face of the solid moves out (or in) by `distance`.
   * With it: a DIRECT EDIT of the solid as it stands (see OFFSET_WHERE below).
   */
  | { type: "offset"; distance: number; child: CadNode; where?: OffsetWhere; at?: number; carry?: OffsetCarry }
  | { type: "rib"; sketch: SketchDef; thickness: number; height: number; draftAngle?: number }
  | { type: "thread"; majorDiameter: number; pitch: number; length: number; threadType: "external" | "internal"; leadChamfer?: boolean; runout?: boolean }
  | { type: "surfaceLoft"; sketches: SketchDef[] }
  | { type: "boundarySurface"; boundaries: SketchDef[]; continuity?: "G0" | "G1" }
  | { type: "boss"; outerDiameter: number; innerDiameter: number; height: number; draftAngle?: number; filletRadius?: number }
  | { type: "slot"; x1: number; y1: number; x2: number; y2: number; width: number; depth: number; through: boolean; z: number; child: CadNode }
  | { type: "arcSlot"; cx: number; cy: number; r: number; a1: number; a2: number; width: number; depth: number; through: boolean; z: number; child: CadNode }
  | { type: "pocket"; sketch: SketchDef; depth: number; through: boolean; z: number; child: CadNode }
  | { type: "counterbore"; x: number; y: number; z: number; diameter: number; cbDiameter: number; cbDepth: number; depth: number; child: CadNode }
  | { type: "countersink"; x: number; y: number; z: number; diameter: number; csAngle: number; depth: number; child: CadNode };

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
  scale(factor: number): Shape {
    return new Shape({ type: "scale", factor: num(factor, "factor"), child: this.node });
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

export interface LoftOpts { guides: Sketch2D[]; }

export interface HoleOpts {
  x?: number;
  y?: number;
  z?: number;
  diameter: number;
  depth: number;
  type?: "through" | "blind";
}

export interface DraftOpts {
  /** Degrees. Positive: the shape gets smaller in the +direction from the neutral plane. */
  angle: number;
  /** The pull (demould) direction. */
  direction?: "x" | "y" | "z";
  /** Where the neutral plane lies along `direction`: the cross-section there stays as built (default 0). */
  neutral?: number;
}

export interface RibOpts {
  thickness:   number;
  height:      number;
  draftAngle?: number;
}

export interface ThreadOpts {
  majorDiameter: number;
  pitch:         number;
  length:        number;
  type?:         "external" | "internal";
  leadChamfer?:  boolean;
  runout?:       boolean;
}

export interface BoundarySurfaceOpts { continuity?: "G0" | "G1"; }

export interface BossOpts { draftAngle?: number; filletRadius?: number; }

export interface SlotOpts {
  x1:    number;
  y1:    number;
  x2:    number;
  y2:    number;
  width: number;
  depth: number;
  z?:    number;
  type?: "through" | "blind";
}

export interface ArcSlotOpts {
  cx:    number;
  cy:    number;
  r:     number;
  a1:    number;
  a2:    number;
  width: number;
  depth: number;
  z?:    number;
  type?: "through" | "blind";
}

export interface PocketOpts {
  depth: number;
  z?:    number;
  type?: "through" | "blind";
}

export interface CounterboreOpts {
  x:          number;
  y:          number;
  z?:         number;
  diameter:   number;
  cbDiameter: number;
  cbDepth:    number;
  depth:      number;
}

export interface CountersinkOpts {
  x:        number;
  y:        number;
  z?:       number;
  diameter: number;
  csAngle?: number;
  depth:    number;
}

export interface DslScope {
  /** box(w, d, h) — or box(w, d, h, "imported:<key>"): a piece kept exactly from an imported file, of that size. */
  box:             (w: number, d: number, h: number, imported?: string) => Shape;
  cylinder:        (h: number, rBottom: number, rTop?: number) => Shape;
  sphere:          (r: number) => Shape;
  helix:           (coilDia: number, pitch: number, turns: number, wireDia: number) => Shape;
  color:           (s: Shape, hex: string, label?: string) => Shape;
  union:           (a: Shape, b: Shape) => Shape;
  subtract:        (a: Shape, b: Shape) => Shape;
  translate:       (s: Shape, x: number, y: number, z: number) => Shape;
  /** Uniform scale about the origin (factor > 0). Used by the Resize tool. */
  scale:           (s: Shape, factor: number) => Shape;
  rotateX:         (s: Shape, deg: number) => Shape;
  rotateY:         (s: Shape, deg: number) => Shape;
  rotateZ:         (s: Shape, deg: number) => Shape;
  /**
   * Create a 2-D sketch. `offset` shifts the sketch plane along its own normal
   * (xy → +Z, xz → +Y, yz → +X), which is what lets loft() blend a series of
   * parallel station sections: sketch("yz", -2400) … sketch("yz", 2290).
   */
  sketch:          (plane?: SketchPlane, offset?: number) => Sketch2D;
  extrude:         (sk: Sketch2D, depth: number) => Shape;
  revolve:         (sk: Sketch2D, angleOrOpts?: number | { angle?: number; axis?: "x" | "y" | "z" }) => Shape;
  loft:            (...args: Array<Sketch2D | LoftOpts>) => Shape;
  sweep:           (profile: Sketch2D, path: Sketch2D) => Shape;
  /**
   * Round the SHARP edges of a shape (edges where two faces already meet smoothly are left alone).
   * With `within`, only the edges whose middle lies inside that region — which is how a drawing's
   * "2X R4" on two particular edges, or "all edges on the inside R1", is said: the region is any
   * shape that covers those edges and no others.
   *
   * Further (radius, region) pairs may follow — fillet(s, 1, inside, 0.9, bossRoot): all of them
   * are rounded in ONE operation, and an edge inside several regions takes the last one's radius.
   * That is for the round that does not fit at the drawing's radius beside its neighbours: it can
   * only be joined to them when it is made together with them.
   */
  fillet:          (s: Shape, radius: number, within?: Shape | "break", ...more: Array<number | Shape>) => Shape;
  /** Bevel the sharp edges of a shape; with `within`, only those inside that region (see fillet). */
  chamfer:         (s: Shape, distance: number, within?: Shape) => Shape;
  /** Fillet only the edges described by refs (EntityRef.name values from a pick). */
  filletEdges:     (s: Shape, refs: TopoName[], radius: number) => Shape;
  /** Chamfer only the edges described by refs (EntityRef.name values from a pick). */
  chamferEdges:    (s: Shape, refs: TopoName[], distance: number) => Shape;
  linearPattern:   (s: Shape, count: number, dx: number, dy?: number, dz?: number) => Shape;
  circularPattern: (s: Shape, count: number, totalAngle?: number) => Shape;
  mirror:          (s: Shape, plane: MirrorPlane) => Shape;
  /** Hollow out a solid by removing the top face and offsetting walls inward by thickness. */
  shell:           (s: Shape, thickness: number) => Shape;
  /** Boolean intersection — returns the volume shared by both solids. */
  intersect:       (a: Shape, b: Shape) => Shape;
  /** Sheet-metal part: emits both the folded solid and its flat blank. */
  sheet:           (thickness: number, bendRadius?: number, kFactor?: number) => SheetPart;
  /** Subtract a cylindrical bore from a solid at position (x, y, z) along Z. */
  hole:            (s: Shape, opts: HoleOpts) => Shape;
  /** Apply a mold-release draft angle to the side faces of a solid (BRepOffsetAPI_DraftAngle). */
  draft:           (s: Shape, opts: DraftOpts) => Shape;
  /**
   * offset(part, distance) - every face of the solid moves out (positive) or in by distance.
   *
   * With a place it is a DIRECT EDIT of the solid as it stands - the way a part with no history
   * (a piece kept from an imported STEP) is corrected where a drawing says it differs:
   *   offset(part, d, "z", 12)           the flat faces at Z = 12 move to Z = 12 + d, with the rounds that blend into them
   *   offset(part, d, "z", 12, "above")  the part is cut at Z = 12 and everything above moves by d: longer, or shorter
   *   offset(part, d, "z", 12, "below")  ... everything below
   *   offset(part, d, "r", 3.5)          every full round face of radius 3.5 (a hole, a pin) gets radius 3.5 + d
   */
  offset:          (s: Shape, distance: number, where?: OffsetWhere, at?: number, carry?: OffsetCarry) => Shape;
  /** Create a thin-wall reinforcing rib from a Sketch2D centerline/profile. */
  rib:             (sk: Sketch2D, opts: RibOpts) => Shape;
  /** Create a threaded cylinder (external) or threaded bore (internal). */
  thread:          (opts: ThreadOpts) => Shape;
  /**
   * Mark a Sketch2D as a guide curve for use in loft(..., { guides }).
   * A guide wire steers the loft surface between sections without adding a
   * profile section. This is a DSL-level identity function — it returns the
   * same Sketch2D; the branding is for readability only.
   * Usage: loft(sk1, sk2, { guides: [guideCurve(rail)] })
   */
  guideCurve:      (sk: Sketch2D) => Sketch2D;
  /**
   * Create an open surface (shell, not solid) lofted through 2+ profile curves.
   * Unlike loft(), the ends are not capped — result is a BRep shell.
   * Useful for Class-A surface modeling: car hoods, organic skins.
   * Usage: surfaceLoft(sk1, sk2, sk3)
   */
  surfaceLoft:     (...sketches: Sketch2D[]) => Shape;
  /**
   * Fill a closed 4-sided boundary with a smooth surface patch (BRepFill_Filling).
   * Each of the 4 sketch arguments defines one boundary edge/curve.
   * The four boundary curves must form a closed loop (end of one = start of next).
   * opts.continuity defaults to "G1" — tangent continuity using the sketch plane
   * as the tangent reference; falls back automatically to G0 if G1 fails.
   * Usage: boundarySurface(edge1, edge2, edge3, edge4, { continuity: "G1" })
   */
  boundarySurface: (b1: Sketch2D, b2: Sketch2D, b3: Sketch2D, b4: Sketch2D, opts?: BoundarySurfaceOpts) => Shape;
  /**
   * Create a hollow injection-molded boss (screw post).
   * outerDiameter: outside of wall, innerDiameter: bore (tap-drill size), height: post height.
   * opts.draftAngle: mold-release draft on outer wall (degrees).
   * opts.filletRadius: fillet at the base for stress relief.
   * Usage: boss(8, 3.3, 12, { draftAngle: 1, filletRadius: 0.5 })
   */
  boss: (outerDiameter: number, innerDiameter: number, height: number, opts?: BossOpts) => Shape;
  /**
   * Subtract a straight slot (capsule-shaped groove) from a solid.
   * The slot axis runs from (x1,y1) to (x2,y2) in the XY plane, with rounded ends.
   * Usage: slot(body, { x1: 0, y1: 0, x2: 30, y2: 0, width: 8, depth: 5 })
   */
  slot: (s: Shape, opts: SlotOpts) => Shape;
  /**
   * Subtract an arc slot (groove following a circular arc) from a solid.
   * Center (cx,cy), radius r, angular span a1→a2 (degrees), width, depth.
   * Usage: arcSlot(body, { cx: 0, cy: 0, r: 20, a1: 0, a2: 90, width: 8, depth: 5 })
   */
  arcSlot: (s: Shape, opts: ArcSlotOpts) => Shape;
  /**
   * Subtract a profile-bounded pocket from a solid.
   * The sketch defines the 2D boundary; depth is the pocket depth.
   * opts.type = "through" overshoots to cut through the entire solid.
   * Usage: pocket(body, sk, 10)
   */
  pocket: (s: Shape, sketch: Sketch2D, opts: PocketOpts) => Shape;
  /**
   * Subtract a counterbore from a solid: a larger-diameter flat-bottomed recess
   * above a smaller through-bore. For hex-head bolt clearance.
   * Usage: counterbore(body, { x: 0, y: 0, diameter: 5, cbDiameter: 10, cbDepth: 6, depth: 20 })
   */
  counterbore: (s: Shape, opts: CounterboreOpts) => Shape;
  /**
   * Subtract a countersink from a solid: a conical recess above a bore.
   * csAngle is the included angle (default 90° for ISO metric, 82° for #82 screws).
   * Usage: countersink(body, { x: 0, y: 0, diameter: 5, csAngle: 90, depth: 15 })
   */
  countersink: (s: Shape, opts: CountersinkOpts) => Shape;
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

export type SheetEdge = "x+" | "x-" | "y+" | "y-";

interface FlangeDef { edge: SheetEdge; height: number; angle: number }
interface HoleDef { x: number; y: number; dia: number }

const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Sheet-metal part: a base panel with bent edge flanges, which can produce BOTH
 * the folded solid and its flat blank.
 *
 * The flat pattern is NOT derived by unfolding surfaces — it is arithmetic on
 * the authored bend table, which is why it is exact. For each bend, with inside
 * radius R, thickness T, K-factor K and included angle A:
 *
 *     bend allowance   BA   = rad(A) * (R + K*T)
 *     outside setback  OSSB = (R + T) * tan(rad(A)/2)
 *
 * and a leg of outside height H contributes (H - OSSB) of flat length, so the
 * blank grows past the base edge by (H - OSSB) + BA. The base itself shrinks by
 * one OSSB per bent edge, because its flat length runs to the bend tangent line
 * rather than to the sharp corner. Adjacent flanges get no material in the
 * corners, which is the corner relief that lets the part actually fold.
 *
 * v1 supports 90-degree flanges — the overwhelming majority of enclosure work,
 * and what the reference part uses. The maths above is kept general so other
 * angles are a small extension rather than a rewrite.
 */
export class SheetPart {
  private readonly t: number;
  private readonly r: number;
  private readonly k: number;
  private L = 0;
  private W = 0;
  private readonly flanges: FlangeDef[] = [];
  private readonly holes: HoleDef[] = [];

  constructor(thickness: number, bendRadius?: number, kFactor?: number) {
    this.t = num(thickness, "thickness");
    // 1.5x thickness is the shop default already encoded in the platform's
    // sheet-metal design rules (design-intent.ts).
    this.r = bendRadius === undefined ? this.t * 1.5 : num(bendRadius, "bendRadius");
    this.k = kFactor === undefined ? 0.38 : num(kFactor, "kFactor");
  }

  base(length: number, width: number): void {
    this.L = num(length, "length");
    this.W = num(width, "width");
  }

  flange(edge: SheetEdge, height: number, angle = 90): void {
    if (edge !== "x+" && edge !== "x-" && edge !== "y+" && edge !== "y-") {
      throw new Error(`sheet flange edge must be "x+", "x-", "y+" or "y-", got "${String(edge)}"`);
    }
    const a = num(angle, "angle");
    if (Math.abs(a - 90) > 1e-6) {
      throw new Error(`sheet flange angle ${a} is not supported yet — v1 bends 90 degrees only`);
    }
    if (this.flanges.some((f) => f.edge === edge)) {
      throw new Error(`sheet already has a flange on edge "${edge}"`);
    }
    this.flanges.push({ edge, height: num(height, "height"), angle: a });
  }

  hole(x: number, y: number, dia: number): void {
    this.holes.push({ x: num(x, "x"), y: num(y, "y"), dia: num(dia, "dia") });
  }

  /** Punched vent array, centred on (cx, cy). Appears in the solid AND the blank. */
  holeGrid(cx: number, cy: number, cols: number, rows: number, pitch: number, dia: number): void {
    const c = Math.max(1, Math.round(num(cols, "cols")));
    const rw = Math.max(1, Math.round(num(rows, "rows")));
    const p = num(pitch, "pitch");
    const d = num(dia, "dia");
    // Minimum punched hole diameter is 1.5x thickness — below that the punch
    // breaks. Reported rather than silently produced.
    if (d < this.t * 1.5) {
      throw new Error(`punched hole dia ${d} is below the 1.5x thickness minimum (${(this.t * 1.5).toFixed(2)})`);
    }
    for (let i = 0; i < c; i++) {
      for (let j = 0; j < rw; j++) {
        this.holes.push({
          x: num(cx, "cx") + (i - (c - 1) / 2) * p,
          y: num(cy, "cy") + (j - (rw - 1) / 2) * p,
          dia: d,
        });
      }
    }
  }

  private ossb(angle: number): number {
    return (this.r + this.t) * Math.tan(rad(angle) / 2);
  }

  private ba(angle: number): number {
    return rad(angle) * (this.r + this.k * this.t);
  }

  private find(edge: SheetEdge): FlangeDef | undefined {
    return this.flanges.find((f) => f.edge === edge);
  }

  private requireBase(): void {
    if (this.L <= 0 || this.W <= 0) throw new Error("sheet part needs base(length, width) before solid()/flat()");
  }

  /** Distance the base's flat edge is pulled in from the sharp corner, per edge. */
  private inset(edge: SheetEdge): number {
    const f = this.find(edge);
    return f ? this.ossb(f.angle) : 0;
  }

  private punch(plate: Shape, zBase: number): Shape {
    let out = plate;
    for (const h of this.holes) {
      const tool = new Shape({ type: "cylinder", h: this.t + 4, rBottom: h.dia / 2, rTop: h.dia / 2 })
        .translate(h.x, h.y, zBase - 2);
      out = out.subtract(tool);
    }
    return out;
  }

  /** The folded part: base panel, quarter-round bends, and upstanding flanges. */
  solid(): Shape {
    this.requireBase();
    const { t, r, L, W } = this;
    // The base stops where each bend begins, i.e. (t + r) short of the outside
    // face on every bent edge.
    const cutXp = this.find("x+") ? t + r : 0;
    const cutXm = this.find("x-") ? t + r : 0;
    const cutYp = this.find("y+") ? t + r : 0;
    const cutYm = this.find("y-") ? t + r : 0;
    const bl = L - cutXp - cutXm;
    const bw = W - cutYp - cutYm;
    let part = new Shape({ type: "box", w: bl, d: bw, h: t })
      .translate((cutXm - cutXp) / 2, (cutYm - cutYp) / 2, 0);

    for (const f of this.flanges) {
      const along = f.edge === "x+" || f.edge === "x-" ? W : L;
      const sign = f.edge === "x+" || f.edge === "y+" ? 1 : -1;
      const half = (f.edge === "x+" || f.edge === "x-" ? L : W) / 2;
      // Bend centre: inboard of the outside face by (t + r), and (t + r) above
      // the base's outside face.
      const c = sign * (half - t - r);
      const cz = t + r;

      // Upstanding leg, from the top of the bend to the flange's outside height.
      const legH = f.height - cz;
      if (legH > 0) {
        const leg = f.edge === "x+" || f.edge === "x-"
          ? new Shape({ type: "box", w: t, d: along, h: legH }).translate(sign * (half - t / 2), 0, cz)
          : new Shape({ type: "box", w: along, d: t, h: legH }).translate(0, sign * (half - t / 2), cz);
        part = part.union(leg);
      }

      // Bend: a quarter of a tube (inner r, outer r + t) about the bend centre,
      // trimmed to the quadrant that joins the base's top face to the leg's
      // inner face.
      const outer = new Shape({ type: "cylinder", h: along, rBottom: r + t, rTop: r + t });
      const inner = new Shape({ type: "cylinder", h: along + 6, rBottom: r, rTop: r }).translate(0, 0, -3);
      let ring = outer.subtract(inner);
      if (f.edge === "x+" || f.edge === "x-") {
        // rotateX(90) lays the axis along -y, so shift +along/2 to centre it.
        ring = ring.rotateX(90).translate(c, along / 2, cz);
      } else {
        // rotateY(90) lays the axis along +x, so shift -along/2 to centre it.
        ring = ring.rotateY(90).translate(0 - along / 2, c, cz);
      }
      // Trim to the quadrant with two SUBTRACTS rather than an intersect: the
      // .FCStd exporter emits Part::Fuse and Part::Cut but not Part::Common, so
      // an intersect would not survive the round-trip into BNC CAD — and this
      // solid has to open there for the Sheet Metal workbench to unfold it.
      const big = (r + t) * 2 + 20;
      const cutAxis = f.edge === "x+" || f.edge === "x-";
      // Remove everything on the far side of the bend centre, opposite the leg.
      const cutA = cutAxis
        ? new Shape({ type: "box", w: big, d: along + 8, h: big }).translate(c - sign * big / 2, 0, cz - big / 2)
        : new Shape({ type: "box", w: along + 8, d: big, h: big }).translate(0, c - sign * big / 2, cz - big / 2);
      // Remove everything above the bend centre — the arc only sweeps downward
      // from the leg's inner face to the base's top face.
      const cutB = cutAxis
        ? new Shape({ type: "box", w: big, d: along + 8, h: big }).translate(c, 0, cz)
        : new Shape({ type: "box", w: along + 8, d: big, h: big }).translate(0, c, cz);
      part = part.union(ring.subtract(cutA).subtract(cutB));
    }

    return this.punch(part, 0);
  }

  /** The flat blank, laid in XY with its underside on z = 0 and bend lines scored. */
  flat(): Shape {
    this.requireBase();
    const { t, L, W } = this;
    const bl = L - this.inset("x+") - this.inset("x-");
    const bw = W - this.inset("y+") - this.inset("y-");
    const ox = (this.inset("x-") - this.inset("x+")) / 2;
    const oy = (this.inset("y-") - this.inset("y+")) / 2;
    let blank = new Shape({ type: "box", w: bl, d: bw, h: t }).translate(ox, oy, 0);

    for (const f of this.flanges) {
      const ext = this.ba(f.angle) + f.height - this.ossb(f.angle);
      if (ext <= 0) continue;
      const sign = f.edge === "x+" || f.edge === "y+" ? 1 : -1;
      // Extensions keep the base's own width, so the corners stay empty — that
      // gap IS the corner relief.
      const tab = f.edge === "x+" || f.edge === "x-"
        ? new Shape({ type: "box", w: ext, d: bw, h: t }).translate(ox + sign * (bl + ext) / 2, oy, 0)
        : new Shape({ type: "box", w: bl, d: ext, h: t }).translate(ox, oy + sign * (bw + ext) / 2, 0);
      blank = blank.union(tab);

      // Score the bend line so the blank reads as a fold pattern, not a plate.
      const groove = f.edge === "x+" || f.edge === "x-"
        ? new Shape({ type: "box", w: 1.2, d: bw, h: t }).translate(ox + sign * bl / 2, oy, t * 0.7)
        : new Shape({ type: "box", w: bl, d: 1.2, h: t }).translate(ox, oy + sign * bw / 2, t * 0.7);
      blank = blank.subtract(groove);
    }

    return this.punch(blank, 0);
  }
}

export function createDslScope(): DslScope {
  return {
    box: (w, d, h, imported) => {
      const size = { w: num(w, "width"), d: num(d, "depth"), h: num(h, "height") };
      if (imported === undefined) return new Shape({ type: "box", ...size });
      // Not a block: a piece of an imported part that no feature was read for, kept exactly as it is
      // in the file. Its size is all a reader that predates this form sees - which is why it is a
      // fourth argument of box() and not a word of its own: such a reader still runs the script.
      const key = typeof imported === "string" && imported.startsWith(IMPORTED_PREFIX) ? imported.slice(IMPORTED_PREFIX.length) : "";
      if (!isImportedKey(key)) {
        throw new Error(`box(w, d, h, "imported:<key>"): the fourth argument names a piece kept from an imported file, and ${JSON.stringify(imported)} is not such a name`);
      }
      return new Shape({ type: "imported", key, ...size });
    },

    cylinder: (h, rBottom, rTop) =>
      new Shape({
        type: "cylinder",
        h: num(h, "height"),
        rBottom: num(rBottom, "radius"),
        rTop: rTop === undefined ? num(rBottom, "radius") : num(rTop, "rTop"),
      }),

    sphere: (r) => new Shape({ type: "sphere", r: num(r, "radius") }),
    helix: (coilDia, pitch, turns, wireDia) =>
      new Shape({ type: "helix", coilDia: num(coilDia, "coil diameter"), pitch: num(pitch, "pitch"),
                  turns: num(turns, "turns"), wireDia: num(wireDia, "wire diameter") }),

    color: (s, hex, label?) => new Shape({ type: "color", hex: String(hex), label: label ? String(label) : undefined, child: asShape(s).node }),

    union:    (a, b) => asShape(a).union(b),
    subtract: (a, b) => asShape(a).subtract(b),
    translate:(s, x, y, z) => asShape(s).translate(x, y, z),
    scale:    (s, factor) => asShape(s).scale(factor),
    rotateX:  (s, deg) => asShape(s).rotateX(deg),
    rotateY:  (s, deg) => asShape(s).rotateY(deg),
    rotateZ:  (s, deg) => asShape(s).rotateZ(deg),

    sketch: (plane = "xy", offset = 0) => new Sketch2D(plane, offset),

    extrude: (sk, depth) =>
      new Shape({ type: "extrude", sketch: asSketch(sk).toDef(), depth: num(depth, "depth") }),

    revolve: (sk, angleOrOpts = 360) => {
      let angle = 360;
      let axis: "x" | "y" | "z" = "z";
      if (typeof angleOrOpts === "number") {
        angle = num(angleOrOpts, "angle");
      } else if (angleOrOpts && typeof angleOrOpts === "object") {
        angle = num((angleOrOpts as { angle?: number }).angle ?? 360, "angle");
        const a = (angleOrOpts as { axis?: string }).axis;
        if (a === "x" || a === "y" || a === "z") axis = a;
      }
      return new Shape({ type: "revolve", sketch: asSketch(sk).toDef(), angle, axis });
    },

    loft: (...args) => {
      const lastArg = args[args.length - 1];
      const hasOpts =
        lastArg !== undefined &&
        !(lastArg instanceof Sketch2D) &&
        typeof lastArg === "object" &&
        "guides" in lastArg;
      const sections = (hasOpts ? args.slice(0, -1) : args) as Sketch2D[];
      const guideSketches = hasOpts ? (lastArg as LoftOpts).guides : undefined;
      if (sections.length < 2) throw new Error("loft() requires at least 2 sketches.");
      return new Shape({
        type: "loft",
        sketches: sections.map((sk) => asSketch(sk).toDef()),
        guides: guideSketches?.length ? guideSketches.map((sk) => asSketch(sk).toDef()) : undefined,
      });
    },

    sweep: (profile, path) =>
      new Shape({ type: "sweep", profile: asSketch(profile).toDef(), path: asSketch(path).toDef() }),

    fillet:  (s, radius, within, ...more) => {
      // fillet(part, r, "break"): NO SHARP EDGES — every sharp edge at the minimum radius r, less where
      // it does not fit, none where a third of it does not (kernel breakEdges). It is a form of fillet,
      // not a function of its own, so that a script using it still runs where only fillet(s, r) is known.
      if (typeof within === "string") {
        if (within !== "break") throw new Error(`fillet(shape, r, "${within}"): the only word understood here is "break" — every sharp edge at the minimum radius r.`);
        return new Shape({ type: "fillet", radius: num(radius, "radius"), breakAll: true, child: asShape(s).node });
      }
      if (more.length % 2 !== 0) throw new Error("fillet(shape, r, region, r2, region2, …): every further radius needs its region.");
      if (more.length > 0 && (within === undefined || within === null)) throw new Error("fillet(shape, r, region, r2, region2, …): the first radius needs a region too.");
      const also: Array<{ radius: number; within: CadNode }> = [];
      for (let i = 0; i < more.length; i += 2) {
        also.push({ radius: num(more[i] as number, "radius"), within: asShape(more[i + 1] as Shape).node });
      }
      return new Shape({
        type: "fillet", radius: num(radius, "radius"),
        ...(within !== undefined && within !== null ? { within: asShape(within).node } : {}),
        ...(also.length ? { also } : {}),
        child: asShape(s).node,
      });
    },
    chamfer: (s, distance, within) => new Shape({
      type: "chamfer", distance: num(distance, "distance"),
      ...(within !== undefined && within !== null ? { within: asShape(within).node } : {}),
      child: asShape(s).node,
    }),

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

    shell: (s, thickness) =>
      new Shape({ type: "shell", thickness: num(thickness, "thickness"), child: asShape(s).node }),

    intersect: (a, b) => new Shape({ type: "intersect", a: asShape(a).node, b: asShape(b).node }),

    sheet: (thickness, bendRadius, kFactor) => new SheetPart(thickness, bendRadius, kFactor),

    hole: (s, opts) => {
      const { x = 0, y = 0, z = 0, diameter, depth, type: holeType = "blind" } = opts as HoleOpts;
      return new Shape({
        type: "hole",
        x: num(x, "x"),
        y: num(y, "y"),
        z: num(z, "z"),
        diameter: num(diameter, "diameter"),
        depth: num(depth, "depth"),
        through: holeType === "through",
        child: asShape(s).node,
      });
    },

    draft: (s, opts) => {
      const { angle, direction = "z", neutral } = opts as DraftOpts;
      return new Shape({
        type: "draft", angle: num(angle, "angle"), direction: direction ?? "z",
        ...(neutral === undefined ? {} : { neutral: num(neutral, "neutral") }),
        child: asShape(s).node,
      });
    },

    offset: (s, distance, where, at, carry) => {
      const child = asShape(s).node;
      const d = num(distance, "distance");
      if (where === undefined) return new Shape({ type: "offset", distance: d, child });
      // A direct edit: WHICH faces, by where they are. It is extra arguments of offset() and not a
      // word of its own because the engine's validator knows offset() and refuses names it does not.
      if (!OFFSET_WHERE.includes(where as OffsetWhere)) {
        throw new Error(
          `offset(part, distance, where, at): where is "x", "y" or "z" (the flat faces at that position along the axis) ` +
          `or "r" (the full round faces of that radius) - got ${JSON.stringify(where)}`,
        );
      }
      const place = num(at, where === "r" ? "radius" : "at");
      if (carry !== undefined && (where === "r" || (carry !== "above" && carry !== "below"))) {
        throw new Error(
          where === "r"
            ? `offset(part, distance, "r", radius) takes no fifth argument - got ${JSON.stringify(carry)}`
            : `offset(part, distance, "${where}", at, carry): carry is "above" or "below" (everything on that side of the cut moves) - got ${JSON.stringify(carry)}`,
        );
      }
      return new Shape({ type: "offset", distance: d, child, where: where as OffsetWhere, at: place, ...(carry ? { carry } : {}) });
    },

    rib: (sk, opts) => {
      const { thickness, height, draftAngle } = opts as RibOpts;
      return new Shape({
        type:        "rib",
        sketch:      asSketch(sk).toDef(),
        thickness:   num(thickness, "thickness"),
        height:      num(height, "height"),
        draftAngle:  draftAngle !== undefined ? num(draftAngle, "draftAngle") : undefined,
      });
    },

    guideCurve: (sk) => asSketch(sk),

    boundarySurface: (b1, b2, b3, b4, opts?) =>
      new Shape({
        type:        "boundarySurface",
        boundaries:  [b1, b2, b3, b4].map((sk) => asSketch(sk).toDef()),
        continuity:  (opts as BoundarySurfaceOpts | undefined)?.continuity,
      }),

    surfaceLoft: (...sketches) => {
      if (sketches.length < 2) throw new Error("surfaceLoft() requires at least 2 sketch sections.");
      return new Shape({
        type:     "surfaceLoft",
        sketches: sketches.map((sk) => asSketch(sk).toDef()),
      });
    },

    thread: (opts) => {
      const { majorDiameter, pitch, length, type: tType = "external", leadChamfer, runout } = opts as ThreadOpts;
      return new Shape({
        type:          "thread",
        majorDiameter: num(majorDiameter, "majorDiameter"),
        pitch:         num(pitch, "pitch"),
        length:        num(length, "length"),
        threadType:    tType === "internal" ? "internal" : "external",
        leadChamfer:   leadChamfer === true,
        runout:        runout === true,
      });
    },

    boss: (outerDiameter, innerDiameter, height, opts?) => {
      const o = opts as BossOpts | undefined;
      return new Shape({
        type:          "boss",
        outerDiameter: num(outerDiameter, "outerDiameter"),
        innerDiameter: num(innerDiameter, "innerDiameter"),
        height:        num(height, "height"),
        draftAngle:    o?.draftAngle !== undefined ? num(o.draftAngle, "draftAngle") : undefined,
        filletRadius:  o?.filletRadius !== undefined ? num(o.filletRadius, "filletRadius") : undefined,
      });
    },

    slot: (s, opts) => {
      const { x1, y1, x2, y2, width, depth, z = 0, type: t = "blind" } = opts as SlotOpts;
      return new Shape({
        type:  "slot",
        x1:    num(x1, "x1"), y1: num(y1, "y1"),
        x2:    num(x2, "x2"), y2: num(y2, "y2"),
        width: num(width, "width"),
        depth: num(depth, "depth"),
        z:     num(z, "z"),
        through: t === "through",
        child: asShape(s).node,
      });
    },

    arcSlot: (s, opts) => {
      const { cx, cy, r, a1, a2, width, depth, z = 0, type: t = "blind" } = opts as ArcSlotOpts;
      return new Shape({
        type:    "arcSlot",
        cx:      num(cx, "cx"), cy: num(cy, "cy"),
        r:       num(r, "r"),
        a1:      num(a1, "a1"), a2: num(a2, "a2"),
        width:   num(width, "width"),
        depth:   num(depth, "depth"),
        z:       num(z, "z"),
        through: t === "through",
        child:   asShape(s).node,
      });
    },

    pocket: (s, sketch, opts) => {
      const { depth, z = 0, type: t = "blind" } = opts as PocketOpts;
      return new Shape({
        type:    "pocket",
        sketch:  asSketch(sketch).toDef(),
        depth:   num(depth, "depth"),
        z:       num(z, "z"),
        through: t === "through",
        child:   asShape(s).node,
      });
    },

    counterbore: (s, opts) => {
      const { x, y, z = 0, diameter, cbDiameter, cbDepth, depth } = opts as CounterboreOpts;
      return new Shape({
        type:       "counterbore",
        x:          num(x, "x"), y: num(y, "y"), z: num(z, "z"),
        diameter:   num(diameter, "diameter"),
        cbDiameter: num(cbDiameter, "cbDiameter"),
        cbDepth:    num(cbDepth, "cbDepth"),
        depth:      num(depth, "depth"),
        child:      asShape(s).node,
      });
    },

    countersink: (s, opts) => {
      const { x, y, z = 0, diameter, csAngle = 90, depth } = opts as CountersinkOpts;
      return new Shape({
        type:     "countersink",
        x:        num(x, "x"), y: num(y, "y"), z: num(z, "z"),
        diameter: num(diameter, "diameter"),
        csAngle:  num(csAngle, "csAngle"),
        depth:    num(depth, "depth"),
        child:    asShape(s).node,
      });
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
