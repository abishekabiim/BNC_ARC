/**
 * Engineering measurement — what a CAD measure tool reports, derived from the
 * TOPOLOGY rather than from tessellated triangles.
 *
 * Picking a triangle gives you a point on a facet; picking a topological entity
 * gives you the real feature: a hole's exact radius as OpenCascade holds it, a
 * circle's true centre, a plane's normal. So every measurement here starts from
 * an EntityRef (vertex / edge / face) and falls back to a raw surface point only
 * when nothing snappable was under the cursor.
 *
 * Everything is MODEL space (Z-up, mm) — the frame the topology records, the
 * DFM stats and the Dimensions check all use, so numbers agree across the app.
 * The viewer's Z-up→Y-up display rotation is not part of it (see orientation.ts).
 */
import type {
  Vec3, EntityRef, TopologyMap, EdgeRecord, FaceRecord,
} from "./topology/types";

// ── Small vector helpers (plain Vec3, so this module stays free of three.js) ──

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const len = (a: Vec3): number => Math.sqrt(dot(a, a));
const norm = (a: Vec3): Vec3 => {
  const l = len(a);
  return l > 1e-12 ? scale(a, 1 / l) : { x: 0, y: 0, z: 0 };
};

/** Two directions are parallel if their axes align, regardless of sign. */
export function isParallel(a: Vec3, b: Vec3, tolDeg = 1): boolean {
  const c = Math.abs(dot(norm(a), norm(b)));
  return c >= Math.cos((tolDeg * Math.PI) / 180);
}

/** Unsigned angle between two directions, treating opposite as 0° (axes, not arrows). */
export function axisAngle(a: Vec3, b: Vec3): number {
  return Math.acos(Math.min(1, Math.max(0, Math.abs(dot(norm(a), norm(b))))));
}

/**
 * Exact centre of the circle through three points, in 3D. This is how a circular
 * edge's centre is recovered: a hole's polyline is a sampling of the true circle,
 * so averaging its points only approximates the centre (and is plain wrong for a
 * partial arc), while three well-separated points give it exactly.
 * Returns null when the points are collinear.
 */
export function circumcenter(a: Vec3, b: Vec3, c: Vec3): Vec3 | null {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const n = cross(ab, ac);
  const n2 = dot(n, n);
  if (n2 < 1e-18) return null; // collinear
  const term = add(scale(cross(n, ab), dot(ac, ac)), scale(cross(ac, n), dot(ab, ab)));
  return add(a, scale(term, 1 / (2 * n2)));
}

/** Centre of a circular edge, from three well-separated points of its polyline. */
export function circleCenterFromPolyline(pts: Vec3[]): Vec3 | null {
  if (pts.length < 3) return null;
  // A closed polyline repeats its first point last; drop it so the thirds are spread.
  const p = pts.length > 3 && len(sub(pts[0]!, pts[pts.length - 1]!)) < 1e-9 ? pts.slice(0, -1) : pts;
  if (p.length < 3) return null;
  const c = circumcenter(p[0]!, p[Math.floor(p.length / 3)]!, p[Math.floor((2 * p.length) / 3)]!);
  if (c) return c;
  // Degenerate sampling — fall back to the average, which is right for a full circle.
  const s = p.reduce((acc, q) => add(acc, q), { x: 0, y: 0, z: 0 });
  return scale(s, 1 / p.length);
}

/** Plane through a circular edge, as its axis direction (the hole's axis). */
function circleAxis(pts: Vec3[], center: Vec3): Vec3 | undefined {
  if (pts.length < 3) return undefined;
  const a = sub(pts[0]!, center);
  const b = sub(pts[Math.floor(pts.length / 3)]!, center);
  const n = cross(a, b);
  return len(n) > 1e-12 ? norm(n) : undefined;
}

/**
 * The point half way ALONG a polyline, by arc length.
 *
 * Not `pts[n/2]`: a straight edge is stored as just its two end points, so
 * indexing the middle of that array returns the far END of the edge — a
 * measurement anchored at the wrong place by the edge's whole length.
 */
export function polylineMidpoint(pts: Vec3[]): Vec3 | null {
  if (pts.length === 0) return null;
  if (pts.length === 1) return pts[0]!;
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += len(sub(pts[i]!, pts[i - 1]!));
  if (total < 1e-12) return pts[0]!;
  let walked = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = len(sub(pts[i]!, pts[i - 1]!));
    if (walked + seg >= total / 2) {
      const t = seg > 1e-12 ? (total / 2 - walked) / seg : 0;
      return add(pts[i - 1]!, scale(sub(pts[i]!, pts[i - 1]!), t));
    }
    walked += seg;
  }
  return pts[pts.length - 1]!;
}

/** Foot of the perpendicular from `p` to the line through `origin` along `dir`. */
export function projectOnAxis(p: Vec3, origin: Vec3, dir: Vec3): Vec3 {
  const d = norm(dir);
  return add(origin, scale(d, dot(sub(p, origin), d)));
}

// ── Snaps ─────────────────────────────────────────────────────────────────────

export type SnapKind =
  | "vertex" | "circle" | "arc" | "edge"
  | "cylinder" | "cone" | "sphere" | "plane" | "face" | "point";

export interface MeasureSnap {
  kind: SnapKind;
  /** The point the distance is measured from — a vertex, a circle's centre, a face's centroid. */
  point: Vec3;
  /** Short description of what was picked, e.g. "Circle Ø20" or "Vertex #12". */
  label: string;
  ref: EntityRef | null;
  /** Circular features (circle, arc, cylinder, sphere). */
  radius?: number;
  /** Hole/cylinder axis, or a plane's normal. */
  axis?: Vec3;
  /** Edge length, or arc length for an arc. */
  length?: number;
  /** Face area. */
  area?: number;
  /** Cylinder height (the face's V span). */
  height?: number;
  /** Cone half-angle, radians. */
  semiAngle?: number;
  /** Cone end radii. */
  baseRadius?: number;
  topRadius?: number;
}

const r2 = (v: number): string => (Math.round(v * 100) / 100).toString();

/** What a picked EDGE measures as: a circle/arc keeps its true centre and radius. */
export function snapFromEdge(edge: EdgeRecord, ref: EntityRef | null): MeasureSnap {
  if (edge.curveType === "circle" && edge.radius != null && edge.polyline.length >= 3) {
    const center = circleCenterFromPolyline(edge.polyline);
    if (center) {
      const full = edge.isClosed;
      return {
        kind: full ? "circle" : "arc",
        point: center,
        label: `${full ? "Circle" : "Arc"} Ø${r2(edge.radius * 2)}`,
        ref,
        radius: edge.radius,
        axis: circleAxis(edge.polyline, center),
        length: edge.length,
      };
    }
  }
  // Any other edge measures from its midpoint.
  const mid = polylineMidpoint(edge.polyline) ?? {
    x: (edge.bbox.xMin + edge.bbox.xMax) / 2,
    y: (edge.bbox.yMin + edge.bbox.yMax) / 2,
    z: (edge.bbox.zMin + edge.bbox.zMax) / 2,
  };
  return {
    kind: "edge",
    point: mid,
    label: `Edge #${edge.ordinal} · ${r2(edge.length)} mm`,
    ref,
    length: edge.length,
  };
}

/** What a picked FACE measures as. A cylindrical face is a hole: centre on its axis. */
export function snapFromFace(face: FaceRecord, ref: EntityRef | null, hitPoint?: Vec3): MeasureSnap {
  const p = face.surfaceParams;
  if (p?.type === "cylinder") {
    // Measure from the axis, at the height of the point actually clicked (or the
    // face centre) — that is what makes two holes' centre distance come out right.
    const on = projectOnAxis(hitPoint ?? face.centroid, p.axisOrigin, p.axis);
    return {
      kind: "cylinder",
      point: on,
      label: `Cylinder Ø${r2(p.radius * 2)}`,
      ref,
      radius: p.radius,
      axis: norm(p.axis),
      area: face.area,
      height: Math.abs(face.uvBounds.vMax - face.uvBounds.vMin),
    };
  }
  if (p?.type === "sphere") {
    return {
      kind: "sphere",
      point: p.center,
      label: `Sphere Ø${r2(p.radius * 2)}`,
      ref, radius: p.radius, area: face.area,
    };
  }
  if (p?.type === "cone") {
    return {
      kind: "cone",
      point: projectOnAxis(hitPoint ?? face.centroid, p.apex, p.axis),
      label: `Cone ${r2(p.baseRadius * 2)}→${r2(p.topRadius * 2)}`,
      ref, axis: norm(p.axis), area: face.area,
      semiAngle: Math.abs(p.semiAngle), baseRadius: p.baseRadius, topRadius: p.topRadius,
    };
  }
  if (p?.type === "plane") {
    // A plane is measured at the point clicked — measuring to its centroid would
    // report a distance to somewhere the user never pointed at.
    return {
      kind: "plane",
      point: hitPoint ?? face.centroid,
      label: `Plane face #${face.ordinal}`,
      ref, axis: norm(p.normal), area: face.area,
    };
  }
  return {
    kind: "face",
    point: hitPoint ?? face.centroid,
    label: `Face #${face.ordinal}`,
    ref, area: face.area, axis: norm(face.normal),
  };
}

/**
 * Resolve a pick into what it measures as. `hitPoint` (model space) is where the
 * ray actually met the surface — used for planes/cylinders and as the whole
 * answer when nothing topological was hit.
 */
export function snapFromEntity(
  ref: EntityRef | null,
  topo: TopologyMap | null,
  hitPoint?: Vec3,
): MeasureSnap | null {
  if (ref && topo) {
    if (ref.kind === "vertex") {
      const v = topo.vertices[ref.ordinal];
      if (v) return { kind: "vertex", point: v.position, label: `Vertex #${v.ordinal}`, ref };
    }
    if (ref.kind === "edge") {
      const e = topo.edges[ref.ordinal];
      if (e) return snapFromEdge(e, ref);
    }
    if (ref.kind === "face") {
      const f = topo.faces[ref.ordinal];
      if (f) return snapFromFace(f, ref, hitPoint);
    }
  }
  if (hitPoint) return { kind: "point", point: hitPoint, label: "Surface point", ref: null };
  return null;
}

// ── Pair measurement ──────────────────────────────────────────────────────────

export interface PairMeasurement {
  /** Straight-line distance between the two snap points. */
  distance: number;
  /** B − A, per axis. */
  delta: Vec3;
  /** Perpendicular distance: point→plane, or between two parallel planes. */
  perpendicular?: number;
  /** Angle between two planes' normals, or two axes (radians). */
  angle?: number;
  /** Shortest distance between two parallel axes — two holes' true centre distance. */
  axisDistance?: number;
  /** What this pair means in engineering terms, e.g. "Hole centre-to-centre (pitch)". */
  headline: string;
  /** Anything worth saying about the pair — equal diameters, parallel axes… */
  notes: string[];
}

const CIRCULAR: SnapKind[] = ["circle", "arc", "cylinder"];
const isCircular = (s: MeasureSnap): boolean => CIRCULAR.includes(s.kind) && s.radius != null;

export function measurePair(a: MeasureSnap, b: MeasureSnap): PairMeasurement {
  const delta = sub(b.point, a.point);
  const distance = len(delta);
  const notes: string[] = [];
  let headline = "Distance";
  let perpendicular: number | undefined;
  let angle: number | undefined;
  let axisDistance: number | undefined;

  // Two holes / circles — the measurement an engineer actually wants is the
  // centre-to-centre pitch, and if the axes are parallel it is exact.
  if (isCircular(a) && isCircular(b)) {
    headline = "Centre-to-centre (pitch)";
    if (a.axis && b.axis && isParallel(a.axis, b.axis)) {
      // Component of the centre offset perpendicular to the shared axis: the
      // true centre distance, unaffected by the two picks being at different
      // heights up the bore.
      const ax = norm(a.axis);
      const along = dot(delta, ax);
      axisDistance = Math.sqrt(Math.max(0, distance * distance - along * along));
      notes.push("Axes parallel — centre distance measured perpendicular to the axis");
    } else if (a.axis && b.axis) {
      angle = axisAngle(a.axis, b.axis);
      notes.push("Axes are not parallel");
    }
    if (a.radius != null && b.radius != null) {
      notes.push(Math.abs(a.radius - b.radius) < 1e-6
        ? `Equal diameters — Ø${r2(a.radius * 2)}`
        : `Ø${r2(a.radius * 2)} and Ø${r2(b.radius * 2)}`);
    }
  } else if (a.kind === "plane" && b.kind === "plane" && a.axis && b.axis) {
    if (isParallel(a.axis, b.axis)) {
      headline = "Parallel faces — thickness";
      perpendicular = Math.abs(dot(delta, norm(a.axis)));
      angle = 0;
      notes.push("Faces are parallel — perpendicular distance is the thickness");
    } else {
      headline = "Angle between faces";
      angle = axisAngle(a.axis, b.axis);
    }
  } else if (a.kind === "plane" && a.axis) {
    headline = "Point to face";
    perpendicular = Math.abs(dot(delta, norm(a.axis)));
  } else if (b.kind === "plane" && b.axis) {
    headline = "Point to face";
    perpendicular = Math.abs(dot(delta, norm(b.axis)));
  } else if (a.kind === "vertex" && b.kind === "vertex") {
    headline = "Vertex to vertex";
  }

  return { distance, delta, perpendicular, angle, axisDistance, headline, notes };
}

// ── Single-pick facts ─────────────────────────────────────────────────────────

export interface MeasureFact { label: string; value: string }

const mm = (v: number, dp = 2): string =>
  `${v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })} mm`;
const vec = (v: Vec3): string =>
  `(${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`;
const deg = (rad: number): string => `${((rad * 180) / Math.PI).toFixed(2)}°`;

/** The properties worth showing for ONE picked feature — diameter first for anything round. */
export function factsFor(s: MeasureSnap): MeasureFact[] {
  const f: MeasureFact[] = [];
  if (s.radius != null) {
    f.push({ label: "Diameter", value: `Ø ${mm(s.radius * 2)}` });
    f.push({ label: "Radius", value: `R ${mm(s.radius)}` });
  }
  if (s.kind === "circle" && s.radius != null) {
    f.push({ label: "Circumference", value: mm(2 * Math.PI * s.radius) });
  }
  if (s.kind === "arc" && s.length != null && s.radius != null) {
    f.push({ label: "Arc length", value: mm(s.length) });
    f.push({ label: "Included angle", value: deg(s.length / s.radius) });
  }
  if (s.kind === "edge" && s.length != null) f.push({ label: "Length", value: mm(s.length) });
  if (s.kind === "cylinder" && s.height != null) f.push({ label: "Height", value: mm(s.height) });
  if (s.kind === "cone") {
    if (s.baseRadius != null) f.push({ label: "Base Ø", value: `Ø ${mm(s.baseRadius * 2)}` });
    if (s.topRadius != null) f.push({ label: "Top Ø", value: `Ø ${mm(s.topRadius * 2)}` });
    if (s.semiAngle != null) f.push({ label: "Half angle", value: deg(s.semiAngle) });
  }
  if (s.area != null) f.push({ label: "Area", value: `${s.area.toFixed(2)} mm²` });
  f.push({
    label: s.kind === "vertex" ? "Position"
      : isCircular(s) || s.kind === "sphere" ? "Centre"
        : "Point",
    value: vec(s.point),
  });
  if (s.axis) f.push({ label: s.kind === "plane" ? "Normal" : "Axis", value: vec(s.axis) });
  return f;
}
