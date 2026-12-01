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
import { solveProfile, slotEdges, polygonEdges, type ProfileSolution, type SheetSide, type FlatPattern } from "./sheetmetal";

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
  /** Sheet-metal part: a bent profile or a tray — the folded solid, its flat pattern, never a fillet. */
  sheet:           (thickness: number, bendRadius?: number, kFactor?: number) => SheetPart;
  /** A FORMED sheet-metal part (drawn, stamped): constant thickness, no fillets, no flat pattern. */
  formedSheet:     (s: Shape, thickness: number, name?: string) => Shape;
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

/** What the app is told about a sheet-metal part: enough to unfold it, draw it flat, or say why it cannot be. */
export interface SheetInfo {
  name: string;
  /** A bent profile (press-brake part), a tray (base + bent edge flanges), or a formed part. */
  kind: "profile" | "tray" | "formed";
  thickness: number;
  radius: number | null;
  kFactor: number | null;
  /** Formed features (an emboss, a louver, a drawn shape) stretch the metal: such a part has no flat pattern. */
  unfoldable: boolean;
  reason: string | null;
  flat: FlatPattern | null;
  /** The flat blank as a solid (bend lines scored), for the viewer's Unfold. */
  flatNode: CadNode | null;
}

/**
 * Folded solids of sheet-metal parts. fillet() and chamfer() refuse anything that contains one: a sheet
 * part's only rounds are its bends, and its edges stay as cut.
 */
const SHEET_NODES = new WeakSet<object>();

interface SheetSource { info(index: number): SheetInfo }
/** The sheet parts a script makes, while runScript collects them (collectSheetParts). */
let collecting: SheetSource[] | null = null;

/** Run a script and collect every sheet-metal part whose solid it asked for. */
export function collectSheetParts<T>(run: () => T): { result: T; sheets: SheetInfo[] } {
  const prev = collecting;
  const mine: SheetSource[] = [];
  collecting = mine;
  try {
    const result = run();
    return { result, sheets: mine.map((p, i) => p.info(i)) };
  } finally {
    collecting = prev;
  }
}

function registerSheet(source: SheetSource, solid: Shape): Shape {
  SHEET_NODES.add(solid.node as object);
  if (collecting && !collecting.includes(source)) collecting.push(source);
  return solid;
}

/** Whether a shape is, or is built from, a sheet-metal part. */
export function containsSheetMetal(node: unknown, seen: Set<object> = new Set()): boolean {
  if (!node || typeof node !== "object") return false;
  if (SHEET_NODES.has(node as object)) return true;
  if (seen.has(node as object)) return false;
  seen.add(node as object);
  for (const v of Object.values(node as Record<string, unknown>)) {
    if (Array.isArray(v)) { if (v.some((x) => containsSheetMetal(x, seen))) return true; }
    else if (v && typeof v === "object" && containsSheetMetal(v, seen)) return true;
  }
  return false;
}

function refuseSheetMetal(s: Shape, what: string): void {
  if (containsSheetMetal(s.node)) {
    throw new Error(`${what} of a sheet-metal part: sheet metal has no fillets or chamfers — its only rounds are the ` +
      "bends (set by the bend radius in sheet()), and its edges stay as cut. Round or chamfer only the solid parts.");
  }
}

export type SheetEdge = "x+" | "x-" | "y+" | "y-";

interface FlangeDef { edge: SheetEdge; height: number; angle: number }

/** A cut or a formed feature on one face of a sheet part: `seg` is the profile segment (0 for a tray's base). */
type SheetCut =
  | { kind: "hole"; seg: number; u: number; y: number; dia: number }
  | { kind: "slot"; seg: number; u: number; y: number; length: number; width: number; angle: number }
  | { kind: "rect"; seg: number; u: number; y: number; length: number; width: number };
type SheetForm =
  | { kind: "emboss"; seg: number; u: number; y: number; dia: number; depth: number }
  | { kind: "louver"; seg: number; u: number; y: number; length: number; width: number; height: number };

const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Sheet-metal part — one strip or blank of constant thickness, bent; never filleted. Two forms:
 *
 *   BENT PROFILE (brackets, channels, Z and hat sections, clips):
 *     sm = sheet(2, 2, 0.4); sm.profile([[0, 60], [0, 0], [80, 0]], 40)
 *     the polyline is one face of the sheet through its virtual-sharp corners (world X, Z), the metal on
 *     its left as you walk it (or "right"), 40 wide along Y; every corner is a bend of inside radius R.
 *   TRAY (enclosure bottoms, covers): sm.base(length, width) + sm.flange("x+", height) per bent edge.
 *
 * Cut-outs go through the sheet on one face — sm.hole(seg, u, y, dia), sm.slot(…), sm.cutout(…) (a tray:
 * no seg, x and y on its base) — and appear in the folded part AND the flat pattern. Formed features —
 * sm.emboss(…), sm.louver(…), or sm.formed("why") — stretch the metal: the part is still sheet metal, but
 * it has NO flat pattern and cannot be unfolded.
 *
 * The flat pattern is arithmetic on the bend table, not an unfolding of surfaces, which is why it is exact
 * (sheetmetal.ts): per bend of angle A, BA = rad(A)·(R + K·T); the blank is the straight runs plus every BA.
 */
export class SheetPart {
  private readonly t: number;
  private readonly r: number;
  private readonly k: number;
  private label: string | null = null;
  // a tray
  private L = 0;
  private W = 0;
  private readonly flanges: FlangeDef[] = [];
  // a bent profile
  private prof: { points: Array<[number, number] | [number, number, number]>; width: number; side: SheetSide } | null = null;
  private readonly cuts: SheetCut[] = [];
  private readonly forms: SheetForm[] = [];
  private formedWhy: string | null = null;

  constructor(thickness: number, bendRadius?: number, kFactor?: number) {
    this.t = num(thickness, "thickness");
    // 1.5x thickness is the shop default already encoded in the platform's
    // sheet-metal design rules (design-intent.ts).
    this.r = bendRadius === undefined ? this.t * 1.5 : num(bendRadius, "bendRadius");
    this.k = kFactor === undefined ? 0.38 : num(kFactor, "kFactor");
  }

  /** The part's name (in the flat pattern's DXF and the parts list). */
  name(label: string): this {
    this.label = String(label);
    return this;
  }

  /**
   * A bent profile: the reference face's virtual-sharp corners [x, z] — or [x, z, r] for a corner bent to its own
   * inside radius r (a large loop beside small ear bends) — the width along Y, the metal's side.
   */
  profile(points: Array<[number, number] | [number, number, number]>, width: number, side: SheetSide = "left"): this {
    if (this.L > 0 || this.flanges.length) throw new Error("a sheet part is a tray (base + flange) or a bent profile (profile), not both");
    if (this.prof) throw new Error("this sheet part already has its profile");
    if (!Array.isArray(points) || points.some((p) => !Array.isArray(p) || p.length < 2)) {
      throw new Error("sheet profile(points, width): points is a list of [x, z] corners, e.g. [[0, 60], [0, 0], [80, 0]]");
    }
    if (side !== "left" && side !== "right") throw new Error(`sheet profile side must be "left" or "right", got "${String(side)}"`);
    const pts = points.map((p, i) => (p.length > 2 && p[2] !== undefined
      ? [num(p[0], `point ${i} x`), num(p[1], `point ${i} z`), num(p[2], `point ${i} bend radius`)] as [number, number, number]
      : [num(p[0], `point ${i} x`), num(p[1], `point ${i} z`)] as [number, number]));
    this.prof = { points: pts, width: num(width, "width"), side };
    this.solution();                                   // (a profile that cannot be bent is said now, where it is written)
    return this;
  }

  base(length: number, width: number): void {
    if (this.prof) throw new Error("a sheet part is a tray (base + flange) or a bent profile (profile), not both");
    this.L = num(length, "length");
    this.W = num(width, "width");
  }

  flange(edge: SheetEdge, height: number, angle = 90): void {
    if (this.prof) throw new Error("a bent profile's flanges are corners of its profile, not flange()");
    if (edge !== "x+" && edge !== "x-" && edge !== "y+" && edge !== "y-") {
      throw new Error(`sheet flange edge must be "x+", "x-", "y+" or "y-", got "${String(edge)}"`);
    }
    const a = num(angle, "angle");
    if (Math.abs(a - 90) > 1e-6) {
      throw new Error(`sheet flange angle ${a} is not supported on a tray — v1 bends 90 degrees only; a bent profile takes any angle`);
    }
    if (this.flanges.some((f) => f.edge === edge)) {
      throw new Error(`sheet already has a flange on edge "${edge}"`);
    }
    this.flanges.push({ edge, height: num(height, "height"), angle: a });
  }

  /** Where a feature goes: (seg, u, y) on a bent profile, (x, y) on a tray's base. */
  private at(args: number[], rest: number, what: string): { seg: number; u: number; y: number; more: number[] } {
    const lead = this.prof ? 3 : 2;
    if (args.length < lead + rest) {
      throw new Error(this.prof
        ? `${what}: on a bent profile give (segment, u, y, …) — the segment index, the distance along it from its first corner, the position across the width`
        : `${what}: on a tray give (x, y, …) on its base`);
    }
    const nums = args.map((v, i) => num(v, `${what} argument ${i + 1}`));
    if (this.prof) {
      const seg = Math.round(nums[0]!);
      const segs = this.prof.points.length - 1;
      if (seg < 0 || seg >= segs) throw new Error(`${what}: segment ${seg} does not exist — this profile has segments 0 to ${segs - 1}`);
      return { seg, u: nums[1]!, y: nums[2]!, more: nums.slice(3) };
    }
    return { seg: 0, u: nums[0]!, y: nums[1]!, more: nums.slice(2) };
  }

  /** Check that a feature of half-size (hu along, hy across) lies on the flat run of its face. */
  private fits(seg: number, u: number, y: number, hu: number, hy: number, what: string): void {
    if (!this.prof) return;
    const sol = this.solution();
    const start = sol.setbackStart[seg]!, end = sol.lengths[seg]! - sol.setbackEnd[seg]!;
    if (u - hu < start - 1e-6 || u + hu > end + 1e-6) {
      throw new Error(`${what} on segment ${seg} at u=${u} does not fit on its flat run (u ${start.toFixed(2)} to ${end.toFixed(2)}): ` +
        "a cut-out cannot cross a bend");
    }
    const half = this.prof.width / 2;
    if (Math.abs(y) + hy > half + 1e-6) throw new Error(`${what} at y=${y} runs off the part's width (y -${half} to ${half})`);
  }

  hole(...args: number[]): void {
    const { seg, u, y, more } = this.at(args, 1, "hole");
    const dia = more[0]!;
    if (dia <= 0) throw new Error("hole diameter must be greater than 0");
    this.fits(seg, u, y, dia / 2, dia / 2, "hole");
    this.cuts.push({ kind: "hole", seg, u, y, dia });
  }

  /** Punched vent array, centred on (cx, cy) — on a profile: (seg, cu, cy, cols, rows, pitch, dia). */
  holeGrid(...args: number[]): void {
    const { seg, u: cu, y: cy, more } = this.at(args, 4, "holeGrid");
    const c = Math.max(1, Math.round(more[0]!));
    const rw = Math.max(1, Math.round(more[1]!));
    const p = more[2]!;
    const d = more[3]!;
    // Minimum punched hole diameter is 1.5x thickness — below that the punch
    // breaks. Reported rather than silently produced.
    if (d < this.t * 1.5) {
      throw new Error(`punched hole dia ${d} is below the 1.5x thickness minimum (${(this.t * 1.5).toFixed(2)})`);
    }
    for (let i = 0; i < c; i++) {
      for (let j = 0; j < rw; j++) {
        const u = cu + (i - (c - 1) / 2) * p, y = cy + (j - (rw - 1) / 2) * p;
        this.fits(seg, u, y, d / 2, d / 2, "holeGrid hole");
        this.cuts.push({ kind: "hole", seg, u, y, dia: d });
      }
    }
  }

  /** An obround slot: length end to end, width, its long axis at `angle` degrees from the face's u direction. */
  slot(...args: number[]): void {
    const { seg, u, y, more } = this.at(args, 2, "slot");
    const [length, width] = [more[0]!, more[1]!];
    const angle = more[2] ?? 0;
    if (width <= 0 || length < width) throw new Error("slot: length (end to end) must be at least its width");
    const reach = length / 2;
    this.fits(seg, u, y, Math.abs(Math.cos(rad(angle))) * (reach - width / 2) + width / 2, Math.abs(Math.sin(rad(angle))) * (reach - width / 2) + width / 2, "slot");
    this.cuts.push({ kind: "slot", seg, u, y, length, width, angle });
  }

  /** A rectangular cut-out, `length` along u and `width` across. */
  cutout(...args: number[]): void {
    const { seg, u, y, more } = this.at(args, 2, "cutout");
    const [length, width] = [more[0]!, more[1]!];
    if (length <= 0 || width <= 0) throw new Error("cutout: length and width must be greater than 0");
    this.fits(seg, u, y, length / 2, width / 2, "cutout");
    this.cuts.push({ kind: "rect", seg, u, y, length, width });
  }

  /** A round emboss (dimple) raised `depth` out of the face. A FORMED feature: the part no longer unfolds. */
  emboss(...args: number[]): void {
    const { seg, u, y, more } = this.at(args, 2, "emboss");
    const [dia, depth] = [more[0]!, more[1]!];
    if (dia <= 0 || depth <= 0) throw new Error("emboss: diameter and depth must be greater than 0");
    this.fits(seg, u, y, dia / 2, dia / 2, "emboss");
    this.forms.push({ kind: "emboss", seg, u, y, dia, depth });
  }

  /** A louver, `length` along u, `width` across, raised `height`. A FORMED feature: the part no longer unfolds. */
  louver(...args: number[]): void {
    const { seg, u, y, more } = this.at(args, 3, "louver");
    const [length, width, height] = [more[0]!, more[1]!, more[2]!];
    if (length <= 0 || width <= 0 || height <= 0) throw new Error("louver: length, width and height must be greater than 0");
    this.fits(seg, u, y, length / 2, width / 2, "louver");
    this.forms.push({ kind: "louver", seg, u, y, length, width, height });
  }

  /** Mark the part as formed (a drawn, stamped or stretched shape modelled some other way): it has no flat pattern. */
  formed(reason = "it is a formed sheet-metal part"): this {
    this.formedWhy = String(reason);
    return this;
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

  private requireShape(): void {
    if (this.prof) return;
    if (this.L <= 0 || this.W <= 0) throw new Error("sheet part needs base(length, width) or profile(points, width) before solid()/flat()");
  }

  private solved: ProfileSolution | null = null;
  private solution(): ProfileSolution {
    if (!this.prof) throw new Error("not a bent profile");
    if (!this.solved) {
      this.solved = solveProfile({ points: this.prof.points, thickness: this.t, radius: this.r, kFactor: this.k, side: this.prof.side });
    }
    return this.solved;
  }

  /** Distance the base's flat edge is pulled in from the sharp corner, per edge. */
  private inset(edge: SheetEdge): number {
    const f = this.find(edge);
    return f ? this.ossb(f.angle) : 0;
  }

  /**
   * A tool built in a face's own frame — x along the face (u), y across (world Y), z out of the face, the
   * metal between z = -T and 0 — moved onto that face.
   */
  private onFace(tool: Shape, seg: number, u: number, y: number): Shape {
    if (!this.prof) return tool.translate(u, y, this.t);              // a tray's base: its top face is at z = T
    const sol = this.solution();
    const P = this.prof.points[seg]!;
    const d = sol.dirs[seg]!;
    const metalLeft = this.prof.side === "left";
    const gamma = (Math.atan2(-d.y, d.x) * 180) / Math.PI;
    // rotateY(gamma) takes x to the face's direction and z to its left; with the metal on the left the
    // outward normal is its right, so y and z are turned over first.
    const turned = metalLeft ? tool.rotateX(180).rotateY(gamma) : tool.rotateY(gamma);
    return turned.translate(P[0] + d.x * u, y, P[1] + d.y * u);
  }

  /** A through-cut tool in the face frame (it reaches 2 past each side of the metal). */
  private cutTool(c: SheetCut): Shape {
    const H = this.t + 4;
    const z0 = -this.t - 2;
    if (c.kind === "hole") {
      return new Shape({ type: "cylinder", h: H, rBottom: c.dia / 2, rTop: c.dia / 2 }).translate(0, 0, z0);
    }
    if (c.kind === "rect") {
      return new Shape({ type: "box", w: c.length, d: c.width, h: H }).translate(0, 0, z0);
    }
    const straight = Math.max(0, c.length - c.width);
    let slot = new Shape({ type: "cylinder", h: H, rBottom: c.width / 2, rTop: c.width / 2 }).translate(-straight / 2, 0, 0);
    if (straight > 0) {
      slot = slot
        .union(new Shape({ type: "box", w: straight, d: c.width, h: H }))
        .union(new Shape({ type: "cylinder", h: H, rBottom: c.width / 2, rTop: c.width / 2 }).translate(straight / 2, 0, 0));
    }
    return slot.rotateZ(c.angle).translate(0, 0, z0);
  }

  /** A formed feature: what it adds out of the face, and what it takes from behind (so the wall keeps T). */
  private formTools(f: SheetForm): { add: Shape; take: Shape } {
    const T = this.t;
    if (f.kind === "emboss") {
      const rb = f.dia / 2, rt = Math.max(f.dia / 4, rb - f.depth);
      const cone = () => new Shape({ type: "cylinder", h: f.depth, rBottom: rb, rTop: rt });
      return { add: cone(), take: cone().translate(0, 0, -T) };
    }
    const hood = (l: number, w: number) => new Shape({ type: "box", w: l, d: w, h: f.height });
    return { add: hood(f.length, f.width), take: hood(Math.max(0.1, f.length - 2 * T), Math.max(0.1, f.width - 2 * T)).translate(0, 0, -T) };
  }

  private applyFeatures(part: Shape): Shape {
    let out = part;
    for (const f of this.forms) {
      const { add, take } = this.formTools(f);
      out = out.union(this.onFace(add, f.seg, f.u, f.y)).subtract(this.onFace(take, f.seg, f.u, f.y));
    }
    for (const c of this.cuts) out = out.subtract(this.onFace(this.cutTool(c), c.seg, c.u, c.y));
    return out;
  }

  /** The folded part. */
  solid(): Shape {
    this.requireShape();
    return registerSheet(this, this.applyFeatures(this.prof ? this.profileSolid() : this.traySolid()));
  }

  /** A bent profile: its cross-section outline (straight runs, inside and outside bend radii), across the width. */
  private profileSolid(): Shape {
    const sol = this.solution();
    const width = this.prof!.width;
    const sk = new Sketch2D("xz", 0 - width / 2);
    for (const s of sol.outline) {
      if (s.kind === "line") sk.line(s.x1, s.y1, s.x2, s.y2);
      else if (s.kind === "arc") sk.arc(s.cx, s.cy, s.r, s.a1, s.a2);
    }
    return new Shape({ type: "extrude", sketch: sk.toDef(), depth: width });
  }

  /** A tray: base panel, quarter-round bends, and upstanding flanges. */
  private traySolid(): Shape {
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
      // A flange is as long as the base edge it is bent from: where two flanges meet, the corner stays
      // open (the corner relief) — as the part is made, and as its flat pattern has it.
      const along = f.edge === "x+" || f.edge === "x-" ? bw : bl;
      const mid = f.edge === "x+" || f.edge === "x-" ? (cutYm - cutYp) / 2 : (cutXm - cutXp) / 2;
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
          ? new Shape({ type: "box", w: t, d: along, h: legH }).translate(sign * (half - t / 2), mid, cz)
          : new Shape({ type: "box", w: along, d: t, h: legH }).translate(mid, sign * (half - t / 2), cz);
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
        ring = ring.rotateX(90).translate(c, mid + along / 2, cz);
      } else {
        // rotateY(90) lays the axis along +x, so shift -along/2 to centre it.
        ring = ring.rotateY(90).translate(mid - along / 2, c, cz);
      }
      // Trim to the quadrant with two SUBTRACTS rather than an intersect: the
      // .FCStd exporter emits Part::Fuse and Part::Cut but not Part::Common, so
      // an intersect would not survive the round-trip into BNC CAD — and this
      // solid has to open there for the Sheet Metal workbench to unfold it.
      const big = (r + t) * 2 + 20;
      const cutAxis = f.edge === "x+" || f.edge === "x-";
      // Remove everything on the far side of the bend centre, opposite the leg.
      const cutA = cutAxis
        ? new Shape({ type: "box", w: big, d: along + 8, h: big }).translate(c - sign * big / 2, mid, cz - big / 2)
        : new Shape({ type: "box", w: along + 8, d: big, h: big }).translate(mid, c - sign * big / 2, cz - big / 2);
      // Remove everything above the bend centre — the arc only sweeps downward
      // from the leg's inner face to the base's top face.
      const cutB = cutAxis
        ? new Shape({ type: "box", w: big, d: along + 8, h: big }).translate(c, mid, cz)
        : new Shape({ type: "box", w: along + 8, d: big, h: big }).translate(mid, c, cz);
      part = part.union(ring.subtract(cutA).subtract(cutB));
    }
    return part;
  }

  private formedReason(): string | null {
    if (this.formedWhy) return this.formedWhy;
    if (this.forms.length) {
      const kinds = [...new Set(this.forms.map((f) => (f.kind === "emboss" ? "an emboss" : "a louver")))].join(" and ");
      return `it has ${kinds}: a formed feature stretches the metal, so the part has no flat pattern`;
    }
    return null;
  }

  /** The flat blank, laid in XY with its underside on z = 0 and bend lines scored. */
  flat(): Shape {
    this.requireShape();
    const why = this.formedReason();
    if (why) throw new Error(`this sheet part cannot be unfolded: ${why}`);
    return this.prof ? this.profileFlatSolid() : this.trayFlatSolid();
  }

  /** The flat pattern of a bent profile: x along the unrolled strip from its first point, y as in the part. */
  private profileFlat(): FlatPattern {
    const sol = this.solution();
    const W = this.prof!.width;
    const L = sol.flatLength;
    const flatU = (seg: number, u: number) => sol.flatStart[seg]! + (u - sol.setbackStart[seg]!);
    const circles: FlatPattern["circles"] = [];
    const cutouts: FlatPattern["cutouts"] = [];
    for (const c of this.cuts) {
      const x = flatU(c.seg, c.u);
      if (c.kind === "hole") circles.push({ x, y: c.y, r: c.dia / 2 });
      else if (c.kind === "slot") cutouts.push(slotEdges(x, c.y, c.length, c.width, c.angle));
      else cutouts.push(polygonEdges([[x - c.length / 2, c.y - c.width / 2], [x + c.length / 2, c.y - c.width / 2], [x + c.length / 2, c.y + c.width / 2], [x - c.length / 2, c.y + c.width / 2]]));
    }
    // (a curl - bends that run on into each other round one centre - is one bend: its whole angle, one line)
    const bends: FlatPattern["bends"] = [];
    for (let i = 0; i < sol.bends.length; i++) {
      const b = sol.bends[i]!;
      let angle = b.angle, ba = b.ba, j = i;
      while (sol.bends[j]!.continues && j + 1 < sol.bends.length) { j++; angle += sol.bends[j]!.angle; ba += sol.bends[j]!.ba; }
      const x = sol.flatStart[i]! + Math.max(0, sol.straight[i]!) + ba / 2;
      bends.push({ x1: x, y1: -W / 2, x2: x, y2: W / 2, angle, direction: b.refInside ? "up" : "down", radius: b.radius, ba });
      i = j;
    }
    return {
      name: this.label ?? "Sheet part", thickness: this.t, radius: this.r, kFactor: this.k,
      length: L, width: W,
      outline: polygonEdges([[0, -W / 2], [L, -W / 2], [L, W / 2], [0, W / 2]]),
      circles, cutouts, bends,
    };
  }

  /** The flat pattern of a tray: the base and a tab per flange, the corners left open (the corner relief). */
  private trayFlat(): FlatPattern {
    const { L, W, t } = this;
    const bl = L - this.inset("x+") - this.inset("x-");
    const bw = W - this.inset("y+") - this.inset("y-");
    const ox = (this.inset("x-") - this.inset("x+")) / 2;
    const oy = (this.inset("y-") - this.inset("y+")) / 2;
    const ext = (e: SheetEdge) => { const f = this.find(e); return f ? Math.max(0, this.ba(f.angle) + f.height - this.ossb(f.angle)) : 0; };
    const x0 = ox - bl / 2, x1 = ox + bl / 2, y0 = oy - bw / 2, y1 = oy + bw / 2;
    const [eXp, eXm, eYp, eYm] = [ext("x+"), ext("x-"), ext("y+"), ext("y-")];
    const outline = polygonEdges([
      [x0, y0 - eYm], [x1, y0 - eYm], [x1, y0], [x1 + eXp, y0], [x1 + eXp, y1], [x1, y1],
      [x1, y1 + eYp], [x0, y1 + eYp], [x0, y1], [x0 - eXm, y1], [x0 - eXm, y0], [x0, y0],
    ]);
    const circles: FlatPattern["circles"] = [];
    const cutouts: FlatPattern["cutouts"] = [];
    for (const c of this.cuts) {
      if (c.kind === "hole") circles.push({ x: c.u, y: c.y, r: c.dia / 2 });
      else if (c.kind === "slot") cutouts.push(slotEdges(c.u, c.y, c.length, c.width, c.angle));
      else cutouts.push(polygonEdges([[c.u - c.length / 2, c.y - c.width / 2], [c.u + c.length / 2, c.y - c.width / 2], [c.u + c.length / 2, c.y + c.width / 2], [c.u - c.length / 2, c.y + c.width / 2]]));
    }
    const bends: FlatPattern["bends"] = [];
    const line = (xa: number, ya: number, xb: number, yb: number, f: FlangeDef) =>
      bends.push({ x1: xa, y1: ya, x2: xb, y2: yb, angle: f.angle, direction: "up", radius: this.r, ba: this.ba(f.angle) });
    for (const f of this.flanges) {
      const half = this.ba(f.angle) / 2;
      if (f.edge === "x+") line(x1 + half, y0, x1 + half, y1, f);
      if (f.edge === "x-") line(x0 - half, y0, x0 - half, y1, f);
      if (f.edge === "y+") line(x0, y1 + half, x1, y1 + half, f);
      if (f.edge === "y-") line(x0, y0 - half, x1, y0 - half, f);
    }
    const xs = [x0 - eXm, x1 + eXp], ys = [y0 - eYm, y1 + eYp];
    return {
      name: this.label ?? "Sheet part", thickness: t, radius: this.r, kFactor: this.k,
      length: xs[1]! - xs[0]!, width: ys[1]! - ys[0]!, outline, circles, cutouts, bends,
    };
  }

  /** A flat pattern as a solid: the blank, its cut-outs, and each bend line scored lightly on the side it bends to. */
  private patternSolid(blank: Shape, p: FlatPattern, cutsAt: Array<{ c: SheetCut; x: number; y: number }>): Shape {
    const T = this.t;
    let out = blank;
    for (const { c, x, y } of cutsAt) out = out.subtract(this.cutTool(c).translate(x, y, T));
    for (const b of p.bends) {
      const along = Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
      const vertical = Math.abs(b.x2 - b.x1) < 1e-9;
      const depth = Math.min(0.2, T * 0.12);
      const z = b.direction === "up" ? T - depth : -0.01;
      const groove = new Shape({ type: "box", w: vertical ? 0.6 : along + 2, d: vertical ? along + 2 : 0.6, h: depth + 0.01 })
        .translate((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2, z);
      out = out.subtract(groove);
    }
    return out;
  }

  private profileFlatSolid(): Shape {
    const sol = this.solution();
    const p = this.profileFlat();
    const blank = new Shape({ type: "box", w: p.length, d: p.width, h: this.t }).translate(p.length / 2, 0, 0);
    return this.patternSolid(blank, p, this.cuts.map((c) => ({ c, x: sol.flatStart[c.seg]! + (c.u - sol.setbackStart[c.seg]!), y: c.y })));
  }

  /** The tray's blank: the base and a tab per flange — the empty corners are the corner relief that lets it fold. */
  private trayFlatSolid(): Shape {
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
      const tab = f.edge === "x+" || f.edge === "x-"
        ? new Shape({ type: "box", w: ext, d: bw, h: t }).translate(ox + sign * (bl + ext) / 2, oy, 0)
        : new Shape({ type: "box", w: bl, d: ext, h: t }).translate(ox, oy + sign * (bw + ext) / 2, 0);
      blank = blank.union(tab);
    }
    return this.patternSolid(blank, this.trayFlat(), this.cuts.map((c) => ({ c, x: c.u, y: c.y })));
  }

  /** What the app needs to know about this part (collectSheetParts). */
  info(index: number): SheetInfo {
    const why = this.formedReason();
    const name = this.label ?? `Sheet part ${index + 1}`;
    if (why) {
      return { name, kind: "formed", thickness: this.t, radius: this.r, kFactor: this.k, unfoldable: false, reason: why, flat: null, flatNode: null };
    }
    const flat = this.prof ? this.profileFlat() : this.trayFlat();
    flat.name = name;
    return {
      name, kind: this.prof ? "profile" : "tray", thickness: this.t, radius: this.r, kFactor: this.k,
      unfoldable: true, reason: null, flat, flatNode: this.flat().node,
    };
  }
}

/**
 * formedSheet(shape, thickness, name?) — a sheet-metal part made by FORMING (drawn, stamped, stretched: a
 * cup, a dome, a car panel): constant thickness, no fillets, and no flat pattern — it cannot be unfolded.
 */
class FormedSheet implements SheetSource {
  constructor(private readonly t: number, private readonly label: string | null) {}
  info(index: number): SheetInfo {
    return {
      name: this.label ?? `Formed sheet part ${index + 1}`, kind: "formed", thickness: this.t, radius: null, kFactor: null,
      unfoldable: false, reason: "it is a formed (drawn or stamped) sheet-metal part: its metal is stretched, so it has no flat pattern",
      flat: null, flatNode: null,
    };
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
      refuseSheetMetal(asShape(s), "fillet()");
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
    chamfer: (s, distance, within) => (refuseSheetMetal(asShape(s), "chamfer()"), new Shape({
      type: "chamfer", distance: num(distance, "distance"),
      ...(within !== undefined && within !== null ? { within: asShape(within).node } : {}),
      child: asShape(s).node,
    })),

    filletEdges: (s, refs, radius) => {
      refuseSheetMetal(asShape(s), "filletEdges()");
      if (!Array.isArray(refs) || refs.length === 0)
        throw new Error("filletEdges() requires a non-empty refs array (use EntityRef.name values).");
      return new Shape({ type: "fillet", radius: num(radius, "radius"), refs, child: asShape(s).node });
    },

    chamferEdges: (s, refs, distance) => {
      refuseSheetMetal(asShape(s), "chamferEdges()");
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
    formedSheet: (s, thickness, name) =>
      // (a node of its own, so that marking it as sheet metal marks nothing else built from the same shape)
      registerSheet(new FormedSheet(num(thickness, "thickness"), name === undefined ? null : String(name)),
        new Shape({ type: "translate", x: 0, y: 0, z: 0, child: asShape(s).node })),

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
