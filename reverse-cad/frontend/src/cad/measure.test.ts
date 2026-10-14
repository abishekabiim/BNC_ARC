import { describe, it, expect } from "vitest";
import {
  circumcenter, circleCenterFromPolyline, projectOnAxis, isParallel, axisAngle,
  snapFromEdge, snapFromFace, snapFromEntity, measurePair, factsFor, polylineMidpoint,
  type MeasureSnap,
} from "./measure";
import type { EdgeRecord, FaceRecord, TopologyMap, Vec3 } from "./topology/types";

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const near = (a: Vec3, b: Vec3, tol = 1e-6) => {
  expect(a.x).toBeCloseTo(b.x, 5);
  expect(a.y).toBeCloseTo(b.y, 5);
  expect(a.z).toBeCloseTo(b.z, 5);
  void tol;
};

/** N points sampled on a circle of `r` about `c` in the XY plane. */
function circlePts(c: Vec3, r: number, n = 24, closed = true): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    pts.push(v(c.x + r * Math.cos(t), c.y + r * Math.sin(t), c.z));
  }
  if (closed) pts.push({ ...pts[0]! });
  return pts;
}

function edge(over: Partial<EdgeRecord> = {}): EdgeRecord {
  return {
    ordinal: 3, stableId: null, faceOrdinals: [1, 2], curveType: "line", length: 10,
    radius: null, convexity: "convex", dihedralAngle: 0, polyline: [v(0, 0, 0), v(10, 0, 0)],
    isClosed: false, isSeam: false, isDegenerate: false,
    bbox: { xMin: 0, yMin: 0, zMin: 0, xMax: 10, yMax: 0, zMax: 0 }, ...over,
  };
}

function face(over: Partial<FaceRecord> = {}): FaceRecord {
  return {
    ordinal: 7, stableId: null, bodyIndex: 0, bodyName: null, triangleStart: 0, triangleEnd: 2,
    surfaceType: "plane", surfaceParams: { type: "plane", normal: v(0, 0, 1), d: 0 },
    area: 100, centroid: v(0, 0, 0), normal: v(0, 0, 1),
    bbox: { xMin: -5, yMin: -5, zMin: 0, xMax: 5, yMax: 5, zMax: 0 },
    uvBounds: { uMin: 0, uMax: 10, vMin: 0, vMax: 10 },
    isDegenerate: false, isReversed: false, ...over,
  };
}

describe("geometry helpers", () => {
  it("finds the exact circle centre through three points, and rejects collinear ones", () => {
    near(circumcenter(v(15, 5, 0), v(5, 15, 0), v(-5, 5, 0))!, v(5, 5, 0));
    // A circle tilted out of the XY plane is handled the same — this is 3D.
    near(circumcenter(v(10, 0, 0), v(0, 0, 10), v(-10, 0, 0))!, v(0, 0, 0));
    expect(circumcenter(v(0, 0, 0), v(1, 1, 1), v(2, 2, 2))).toBeNull();
  });

  it("recovers a hole's centre from its polyline, closed or a partial arc", () => {
    near(circleCenterFromPolyline(circlePts(v(30, -12, 4), 5))!, v(30, -12, 4));
    // A 90° arc: averaging its points would be badly wrong; the fit is exact.
    near(circleCenterFromPolyline(circlePts(v(0, 0, 0), 10, 24, false).slice(0, 7))!, v(0, 0, 0));
    expect(circleCenterFromPolyline([v(0, 0, 0), v(1, 0, 0)])).toBeNull();
  });

  it("projects onto an axis and compares directions ignoring sign", () => {
    near(projectOnAxis(v(3, 7, 5), v(0, 0, 0), v(0, 0, 2)), v(0, 0, 5));
    expect(isParallel(v(0, 0, 1), v(0, 0, -1))).toBe(true);
    expect(isParallel(v(0, 0, 1), v(1, 0, 0))).toBe(false);
    expect(axisAngle(v(0, 0, 1), v(0, 0, -1))).toBeCloseTo(0, 9);
    expect(axisAngle(v(0, 0, 1), v(1, 0, 0)) * 180 / Math.PI).toBeCloseTo(90, 6);
  });
});

describe("snaps", () => {
  it("a circular edge snaps to its true centre and reports diameter", () => {
    const s = snapFromEdge(edge({ curveType: "circle", radius: 10, isClosed: true, polyline: circlePts(v(60, 0, 8), 10) }), null);
    expect(s.kind).toBe("circle");
    expect(s.label).toBe("Circle Ø20");
    expect(s.radius).toBe(10);
    near(s.point, v(60, 0, 8));
    near(s.axis!, v(0, 0, 1));   // hole axis, from the circle's plane
  });

  it("an open arc is labelled as an arc; a straight edge snaps to its midpoint", () => {
    const arc = snapFromEdge(edge({ curveType: "circle", radius: 5, isClosed: false, length: 7.85, polyline: circlePts(v(0, 0, 0), 5, 24, false).slice(0, 7) }), null);
    expect(arc.kind).toBe("arc");
    expect(arc.label).toMatch(/^Arc Ø10/);
    const line = snapFromEdge(edge(), null);
    expect(line.kind).toBe("edge");
    near(line.point, v(5, 0, 0));   // a 2-point line: the MIDDLE, not the far end
    expect(line.length).toBe(10);
    // Arc-length midpoint, not the middle array element: an unevenly sampled
    // polyline must still anchor half way along the edge.
    near(polylineMidpoint([v(0, 0, 0), v(1, 0, 0), v(10, 0, 0)])!, v(5, 0, 0));
    expect(polylineMidpoint([])).toBeNull();
    near(polylineMidpoint([v(2, 2, 2)])!, v(2, 2, 2));
  });

  it("a cylindrical face snaps onto its axis at the height clicked — so hole centres line up", () => {
    const f = face({
      surfaceType: "cylinder",
      surfaceParams: { type: "cylinder", axis: v(0, 0, 1), radius: 5, axisOrigin: v(40, 0, 0) },
      uvBounds: { uMin: 0, uMax: 6.28, vMin: 0, vMax: 20 },
    });
    const s = snapFromFace(f, null, v(45, 0, 13));   // clicked on the bore wall
    expect(s.kind).toBe("cylinder");
    expect(s.label).toBe("Cylinder Ø10");
    near(s.point, v(40, 0, 13));                      // pulled onto the axis
    expect(s.height).toBeCloseTo(20);
  });

  it("a plane snaps to the point clicked, not its centroid", () => {
    const s = snapFromFace(face(), null, v(3, 4, 0));
    expect(s.kind).toBe("plane");
    near(s.point, v(3, 4, 0));
    near(s.axis!, v(0, 0, 1));
    expect(snapFromFace(face(), null).point).toEqual(v(0, 0, 0)); // no hit point → centroid
  });

  it("resolves a pick through the topology, and falls back to the raw surface point", () => {
    const topo = {
      meshId: 1,
      faces: [face()],
      edges: [edge({ ordinal: 0, curveType: "circle", radius: 4, isClosed: true, polyline: circlePts(v(1, 2, 3), 4) })],
      vertices: [{ ordinal: 0, stableId: null, position: v(9, 9, 9), edgeOrdinals: [] }],
      bodies: [], faceIndexBuffer: new Uint32Array(), edgeSegmentBuffer: new Uint32Array(),
    } as unknown as TopologyMap;
    expect(snapFromEntity({ kind: "vertex", ordinal: 0, stableId: null, meshId: 1 }, topo)!.point).toEqual(v(9, 9, 9));
    near(snapFromEntity({ kind: "edge", ordinal: 0, stableId: null, meshId: 1 }, topo)!.point, v(1, 2, 3));
    expect(snapFromEntity({ kind: "face", ordinal: 0, stableId: null, meshId: 1 }, topo, v(1, 1, 0))!.kind).toBe("plane");
    // Nothing snappable: the raw point still measures.
    expect(snapFromEntity(null, topo, v(2, 2, 2))).toMatchObject({ kind: "point", point: v(2, 2, 2) });
    expect(snapFromEntity(null, topo)).toBeNull();
    // Out-of-range ordinal must not invent a snap.
    expect(snapFromEntity({ kind: "vertex", ordinal: 99, stableId: null, meshId: 1 }, topo)).toBeNull();
  });
});

describe("measurePair", () => {
  const hole = (c: Vec3, r: number, axis: Vec3 = v(0, 0, 1)): MeasureSnap =>
    ({ kind: "circle", point: c, label: `Circle Ø${r * 2}`, ref: null, radius: r, axis });

  it("two holes report centre-to-centre pitch, measured perpendicular to the shared axis", () => {
    // Same bolt circle, picked at DIFFERENT heights up each bore — the 6 mm of
    // axial offset must not inflate the pitch.
    const m = measurePair(hole(v(0, 0, 0), 5), hole(v(30, 40, 6), 5));
    expect(m.headline).toBe("Centre-to-centre (pitch)");
    expect(m.distance).toBeCloseTo(Math.hypot(30, 40, 6));
    expect(m.axisDistance).toBeCloseTo(50);          // the real pitch
    expect(m.delta).toEqual(v(30, 40, 6));
    expect(m.notes.join(" ")).toMatch(/Axes parallel/);
    expect(m.notes.join(" ")).toMatch(/Equal diameters — Ø10/);
  });

  it("holes with differing diameters and non-parallel axes are reported as such", () => {
    const m = measurePair(hole(v(0, 0, 0), 5), hole(v(10, 0, 0), 3, v(1, 0, 0)));
    expect(m.axisDistance).toBeUndefined();
    expect(m.angle! * 180 / Math.PI).toBeCloseTo(90);
    expect(m.notes.join(" ")).toMatch(/Ø10 and Ø6/);
    expect(m.notes.join(" ")).toMatch(/not parallel/);
  });

  it("two parallel planes give thickness; two angled planes give the angle", () => {
    const top: MeasureSnap = { kind: "plane", point: v(0, 0, 10), label: "top", ref: null, axis: v(0, 0, 1) };
    const bottom: MeasureSnap = { kind: "plane", point: v(4, 7, 0), label: "bottom", ref: null, axis: v(0, 0, -1) };
    const m = measurePair(top, bottom);
    expect(m.headline).toBe("Parallel faces — thickness");
    expect(m.perpendicular).toBeCloseTo(10);         // ignores the 4,7 slide along the face
    expect(m.angle).toBe(0);

    const side: MeasureSnap = { kind: "plane", point: v(0, 0, 0), label: "side", ref: null, axis: v(1, 0, 0) };
    const angled = measurePair(top, side);
    expect(angled.headline).toBe("Angle between faces");
    expect(angled.angle! * 180 / Math.PI).toBeCloseTo(90);
    expect(angled.perpendicular).toBeUndefined();
  });

  it("a point against a face gives the perpendicular distance; vertices give a plain distance", () => {
    const plane: MeasureSnap = { kind: "plane", point: v(0, 0, 0), label: "p", ref: null, axis: v(0, 0, 1) };
    const pt: MeasureSnap = { kind: "vertex", point: v(3, 4, 12), label: "v", ref: null };
    expect(measurePair(plane, pt).perpendicular).toBeCloseTo(12);
    expect(measurePair(pt, plane).perpendicular).toBeCloseTo(12);   // either order
    const vv = measurePair(pt, { kind: "vertex", point: v(3, 4, 0), label: "v2", ref: null });
    expect(vv.headline).toBe("Vertex to vertex");
    expect(vv.distance).toBeCloseTo(12);
    expect(vv.perpendicular).toBeUndefined();
  });
});

describe("factsFor", () => {
  it("leads with diameter for anything round, and includes circumference for a full circle", () => {
    const f = factsFor({ kind: "circle", point: v(0, 0, 0), label: "c", ref: null, radius: 10, axis: v(0, 0, 1) });
    expect(f.map((x) => x.label)).toEqual(["Diameter", "Radius", "Circumference", "Centre", "Axis"]);
    expect(f[0]!.value).toBe("Ø 20.00 mm");
    expect(f[1]!.value).toBe("R 10.00 mm");
    expect(f[2]!.value).toBe("62.83 mm");
  });

  it("reports arc angle, cylinder height, and a vertex's position", () => {
    const arc = factsFor({ kind: "arc", point: v(0, 0, 0), label: "a", ref: null, radius: 10, length: Math.PI * 5 });
    expect(arc.find((x) => x.label === "Included angle")!.value).toBe("90.00°");
    const cyl = factsFor({ kind: "cylinder", point: v(0, 0, 0), label: "c", ref: null, radius: 4, height: 12 });
    expect(cyl.find((x) => x.label === "Height")!.value).toBe("12.00 mm");
    const vert = factsFor({ kind: "vertex", point: v(1, 2, 3), label: "v", ref: null });
    expect(vert).toEqual([{ label: "Position", value: "(1.00, 2.00, 3.00)" }]);
  });
});
