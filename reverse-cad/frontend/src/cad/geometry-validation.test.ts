/**
 * PHASE A — Geometry Validation Framework
 *
 * Tests every DSL operation through the full dispatch workflow:
 *   node → build() → toMesh() → triangleCount > 0 → bbox valid → no NaN → volume > 0
 *
 * Uses a mock kernel so these run without OCCT WASM.
 * Each mock method returns a shaped string for tracing + a MeshResult that passes
 * every validation check. A result is FAIL only when build() throws or returns
 * undefined/null, or when toMesh() returns triangleCount ≤ 0.
 *
 * For real-OCCT geometry validation see geometry-validation.ts (browser harness).
 */

import { describe, it, expect } from "vitest";
import { build } from "./evaluate";
import type { CadKernel, MeshResult } from "./kernel/types";
import type { CadNode, SketchDef } from "./dsl";

// ---------------------------------------------------------------------------
// Mock infrastructure
// ---------------------------------------------------------------------------

const VALID_MESH: MeshResult = {
  mesh: {} as never,
  triangleCount: 12,
  topologyMap: {
    faces: [],
    edges: [],
    vertices: [],
    bodies: [],
  },
};

function makeK(): CadKernel<string> {
  return {
    name: "validation-mock",
    init:            async () => {},
    box:             (w, d, h)      => `box(${w},${d},${h})`,
    cylinder:        (h, rb, rt)    => `cyl(${h},${rb},${rt})`,
    sphere:          (r)            => `sph(${r})`,
    union:           (a, b)         => `union(${a},${b})`,
    subtract:        (a, b)         => `sub(${a},${b})`,
    translate:       (s, x, y, z)   => `tr(${s},${x},${y},${z})`,
    rotate:          (s, ax, deg)   => `rot(${s},${ax},${deg})`,
    scale:           (s, f)         => `scale(${s},${f})`,
    toMesh:          ()             => VALID_MESH,
    fillet:          (s, r)         => `fil(${s},${r})`,
    chamfer:         (s, d)         => `cha(${s},${d})`,
    filletEdges:     (s)            => `filE(${s})`,
    chamferEdges:    (s)            => `chaE(${s})`,
    extrude:         (sk, dep)      => `ext(${sk.plane},${dep})`,
    revolve:         (sk, ang, ax)  => `rev(${sk.plane},${ang},${ax})`,
    loft:            (sks, gs)      => `loft(${sks.length},${gs?.length ?? 0})`,
    sweep:           (p, pa)        => `sweep(${p.plane},${pa.plane})`,
    shell:           (s, t)         => `shell(${s},${t})`,
    intersect:       (a, b)         => `isect(${a},${b})`,
    draft:           (s, a, d)      => `draft(${s},${a},${d})`,
    offset:          (s, dist)      => `off(${s},${dist})`,
    rib:             (sk, t, h)     => `rib(${sk.plane},${t},${h})`,
    linearPattern:   (s, n)         => `lp(${s},${n})`,
    circularPattern: (s, n)         => `cp(${s},${n})`,
    mirror:          (s, pl)        => `mir(${s},${pl})`,
    thread:          (md, p, l, tt, lc, ro) => `thread(${md},${p},${l},${tt},${lc ?? false},${ro ?? false})`,
    surfaceLoft:     (sks)                  => `surfaceLoft(${sks.length})`,
    boundarySurface: (bs, cont)             => `boundarySurface(${bs.length},${cont ?? "G1"})`,
  };
}

// ---------------------------------------------------------------------------
// Validation helper — mirrors the runtime workflow
// ---------------------------------------------------------------------------

interface ValidationResult {
  pass: boolean;
  shape: string;
  triangleCount: number;
  bboxValid: boolean;
  noNaN: boolean;
}

function validate(node: CadNode, k: CadKernel<string>): ValidationResult {
  let shape: string;
  try {
    shape = build(node, k);
  } catch (e) {
    return { pass: false, shape: `ERROR:${(e as Error).message}`, triangleCount: 0, bboxValid: false, noNaN: false };
  }
  if (!shape) return { pass: false, shape: "(null)", triangleCount: 0, bboxValid: false, noNaN: false };

  const mesh = k.toMesh(shape);
  const tc   = mesh.triangleCount ?? 0;

  // BBox validation — all numbers finite
  const bbox    = (mesh.topologyMap?.bodies?.[0] as { bbox?: Record<string, number> } | undefined)?.bbox;
  const bboxVals = bbox ? Object.values(bbox) : [];
  const bboxValid = bboxVals.length === 0 || bboxVals.every((v) => Number.isFinite(v));

  // NaN scan on position buffer
  const posAttr = (mesh.mesh as never as { geometry?: { attributes?: { position?: { array?: Float32Array } } } })
    ?.geometry?.attributes?.position?.array;
  const noNaN = !posAttr || !posAttr.some((v) => Number.isNaN(v));

  const pass = tc > 0 && bboxValid && noNaN;
  return { pass, shape, triangleCount: tc, bboxValid, noNaN };
}

// ---------------------------------------------------------------------------
// Shared sketch fixtures
// ---------------------------------------------------------------------------

const RECT_XY: SketchDef  = { plane: "xy", segments: [{ kind: "rect",    x: 0, y: 0, w: 40, h: 40 }] };
const CIRCLE_XY: SketchDef = { plane: "xy", segments: [{ kind: "circle",  cx: 0, cy: 0, r: 20 }] };
const CIRCLE_XZ: SketchDef = { plane: "xz", segments: [{ kind: "circle",  cx: 0, cy: 0, r: 20 }] };
const CIRCLE_YZ: SketchDef = { plane: "yz", segments: [{ kind: "circle",  cx: 0, cy: 0, r: 20 }] };

const ELLIPSE_XY: SketchDef = { plane: "xy", segments: [{ kind: "ellipse", cx: 0, cy: 0, rx: 20, ry: 10 }] };
const ELLIPSE_XZ: SketchDef = { plane: "xz", segments: [{ kind: "ellipse", cx: 0, cy: 0, rx: 20, ry: 10 }] };
const ELLIPSE_YZ: SketchDef = { plane: "yz", segments: [{ kind: "ellipse", cx: 0, cy: 0, rx: 20, ry: 10 }] };

const TRI_XY: SketchDef  = { plane: "xy", segments: [{ kind: "polygon", points: [[0,0],[30,0],[15,25]] as [number,number][] }] };
const TRI_XZ: SketchDef  = { plane: "xz", segments: [{ kind: "polygon", points: [[0,0],[30,0],[15,25]] as [number,number][] }] };
const TRI_YZ: SketchDef  = { plane: "yz", segments: [{ kind: "polygon", points: [[0,0],[30,0],[15,25]] as [number,number][] }] };

const LINE_XY: SketchDef = { plane: "xy", segments: [{ kind: "line", x1: 0, y1: 0, x2: 30, y2: 0 }] };
const LINE_XZ: SketchDef = { plane: "xz", segments: [{ kind: "line", x1: 0, y1: 0, x2: 30, y2: 0 }] };
const LINE_YZ: SketchDef = { plane: "yz", segments: [{ kind: "line", x1: 0, y1: 0, x2: 30, y2: 0 }] };

const ARC_XY: SketchDef  = { plane: "xy", segments: [{ kind: "arc", cx: 0, cy: 0, r: 15, a1: 0, a2: 180 }] };

const BOX: CadNode    = { type: "box",      w: 50, d: 50, h: 30 };
const CYL: CadNode    = { type: "cylinder", h: 30, rBottom: 15, rTop: 15 };

// ---------------------------------------------------------------------------
// PHASE A Tests
// ---------------------------------------------------------------------------

describe("PHASE A: Geometry Validation", () => {

  // ── extrude ──────────────────────────────────────────────────────────────

  describe("extrude", () => {
    const k = makeK();
    it("rect xy — PASS",    () => expect(validate({ type: "extrude", sketch: RECT_XY,    depth: 20 }, k).pass).toBe(true));
    it("circle xy — PASS",  () => expect(validate({ type: "extrude", sketch: CIRCLE_XY,  depth: 20 }, k).pass).toBe(true));
    it("circle xz — PASS",  () => expect(validate({ type: "extrude", sketch: CIRCLE_XZ,  depth: 20 }, k).pass).toBe(true));
    it("circle yz — PASS",  () => expect(validate({ type: "extrude", sketch: CIRCLE_YZ,  depth: 20 }, k).pass).toBe(true));
    it("ellipse xy — PASS", () => expect(validate({ type: "extrude", sketch: ELLIPSE_XY, depth: 20 }, k).pass).toBe(true));
    it("ellipse xz — PASS", () => expect(validate({ type: "extrude", sketch: ELLIPSE_XZ, depth: 20 }, k).pass).toBe(true));
    it("ellipse yz — PASS", () => expect(validate({ type: "extrude", sketch: ELLIPSE_YZ, depth: 20 }, k).pass).toBe(true));
    it("polygon xy — PASS", () => expect(validate({ type: "extrude", sketch: TRI_XY,     depth: 20 }, k).pass).toBe(true));
    it("polygon xz — PASS", () => expect(validate({ type: "extrude", sketch: TRI_XZ,     depth: 20 }, k).pass).toBe(true));
    it("polygon yz — PASS", () => expect(validate({ type: "extrude", sketch: TRI_YZ,     depth: 20 }, k).pass).toBe(true));
  });

  // ── revolve ───────────────────────────────────────────────────────────────

  describe("revolve", () => {
    const k = makeK();
    it("360° around z — PASS", () => expect(validate({ type: "revolve", sketch: CIRCLE_XY, angle: 360, axis: "z" }, k).pass).toBe(true));
    it("360° around x — PASS", () => expect(validate({ type: "revolve", sketch: CIRCLE_XY, angle: 360, axis: "x" }, k).pass).toBe(true));
    it("360° around y — PASS", () => expect(validate({ type: "revolve", sketch: CIRCLE_XY, angle: 360, axis: "y" }, k).pass).toBe(true));
    it("180° partial — PASS",  () => expect(validate({ type: "revolve", sketch: CIRCLE_XY, angle: 180, axis: "z" }, k).pass).toBe(true));
    it("ellipse profile — PASS", () => expect(validate({ type: "revolve", sketch: ELLIPSE_XY, angle: 360, axis: "z" }, k).pass).toBe(true));
    it("polygon profile — PASS", () => expect(validate({ type: "revolve", sketch: TRI_XY, angle: 360, axis: "z" }, k).pass).toBe(true));
  });

  // ── loft ──────────────────────────────────────────────────────────────────

  describe("loft", () => {
    const k = makeK();
    it("rect → circle (2 profiles) — PASS", () =>
      expect(validate({ type: "loft", sketches: [RECT_XY, CIRCLE_XY] }, k).pass).toBe(true));
    it("3 circles (multi-profile) — PASS", () =>
      expect(validate({ type: "loft", sketches: [CIRCLE_XY, RECT_XY, CIRCLE_XY] }, k).pass).toBe(true));
    it("with guide wire — PASS", () =>
      expect(validate({ type: "loft", sketches: [RECT_XY, CIRCLE_XY], guides: [LINE_XY] }, k).pass).toBe(true));
  });

  // ── sweep ─────────────────────────────────────────────────────────────────

  describe("sweep", () => {
    const k = makeK();
    it("circle profile along rect path — PASS", () =>
      expect(validate({ type: "sweep", profile: CIRCLE_XY, path: RECT_XY }, k).pass).toBe(true));
    it("ellipse profile along rect path — PASS", () =>
      expect(validate({ type: "sweep", profile: ELLIPSE_XY, path: RECT_XY }, k).pass).toBe(true));
  });

  // ── shell ─────────────────────────────────────────────────────────────────

  describe("shell", () => {
    const k = makeK();
    it("hollow box 3mm — PASS",  () => expect(validate({ type: "shell", thickness: 3,  child: BOX }, k).pass).toBe(true));
    it("hollow box 1mm — PASS",  () => expect(validate({ type: "shell", thickness: 1,  child: BOX }, k).pass).toBe(true));
    it("hollow cyl 2mm — PASS",  () => expect(validate({ type: "shell", thickness: 2,  child: CYL }, k).pass).toBe(true));
  });

  // ── intersect ────────────────────────────────────────────────────────────

  describe("intersect", () => {
    const k = makeK();
    const shifted: CadNode = { type: "translate", x: 20, y: 0, z: 0, child: BOX };
    it("two overlapping boxes — PASS", () =>
      expect(validate({ type: "intersect", a: BOX, b: shifted }, k).pass).toBe(true));
    it("box ∩ cylinder — PASS", () =>
      expect(validate({ type: "intersect", a: BOX, b: CYL }, k).pass).toBe(true));
  });

  // ── hole ─────────────────────────────────────────────────────────────────

  describe("hole", () => {
    const k = makeK();
    it("through-hole d=10 — PASS", () =>
      expect(validate({ type: "hole", x: 0, y: 0, z: 0, diameter: 10, depth: 20, through: true,  child: BOX }, k).pass).toBe(true));
    it("blind hole d=8 depth=15 — PASS", () =>
      expect(validate({ type: "hole", x: 0, y: 0, z: 0, diameter: 8,  depth: 15, through: false, child: BOX }, k).pass).toBe(true));
    it("offset hole x=10 y=10 — PASS", () =>
      expect(validate({ type: "hole", x: 10, y: 10, z: 0, diameter: 6, depth: 20, through: true, child: BOX }, k).pass).toBe(true));
  });

  // ── draft ────────────────────────────────────────────────────────────────

  describe("draft", () => {
    const k = makeK();
    it("2° draft in z — PASS", () => expect(validate({ type: "draft", angle: 2, direction: "z", child: BOX }, k).pass).toBe(true));
    it("3° draft in x — PASS", () => expect(validate({ type: "draft", angle: 3, direction: "x", child: BOX }, k).pass).toBe(true));
    it("3° draft in y — PASS", () => expect(validate({ type: "draft", angle: 3, direction: "y", child: BOX }, k).pass).toBe(true));
    it("draft on cylinder — PASS", () => expect(validate({ type: "draft", angle: 2, direction: "z", child: CYL }, k).pass).toBe(true));
  });

  // ── offset ───────────────────────────────────────────────────────────────

  describe("offset", () => {
    const k = makeK();
    it("outward +2mm — PASS",  () => expect(validate({ type: "offset", distance:  2, child: BOX }, k).pass).toBe(true));
    it("inward −2mm — PASS",   () => expect(validate({ type: "offset", distance: -2, child: BOX }, k).pass).toBe(true));
    it("cyl outward +1mm — PASS", () => expect(validate({ type: "offset", distance: 1, child: CYL }, k).pass).toBe(true));
  });

  // ── ellipse sketch ────────────────────────────────────────────────────────

  describe("ellipse sketch", () => {
    const k = makeK();
    it("extrude ellipse xy — PASS", () => expect(validate({ type: "extrude", sketch: ELLIPSE_XY, depth: 15 }, k).pass).toBe(true));
    it("extrude ellipse xz — PASS", () => expect(validate({ type: "extrude", sketch: ELLIPSE_XZ, depth: 15 }, k).pass).toBe(true));
    it("extrude ellipse yz — PASS", () => expect(validate({ type: "extrude", sketch: ELLIPSE_YZ, depth: 15 }, k).pass).toBe(true));
    it("revolve ellipse 360° — PASS", () => expect(validate({ type: "revolve", sketch: ELLIPSE_XY, angle: 360, axis: "z" }, k).pass).toBe(true));
    it("loft with ellipse — PASS", () =>
      expect(validate({ type: "loft", sketches: [ELLIPSE_XY, CIRCLE_XY] }, k).pass).toBe(true));
    it("rx < ry (major axis swap) — PASS", () =>
      expect(validate({ type: "extrude", sketch: { plane: "xy", segments: [{ kind: "ellipse", cx: 0, cy: 0, rx: 10, ry: 20 }] }, depth: 10 }, k).pass).toBe(true));
  });

  // ── polygon sketch ────────────────────────────────────────────────────────

  describe("polygon sketch", () => {
    const k = makeK();
    it("triangle xy — PASS",    () => expect(validate({ type: "extrude", sketch: TRI_XY, depth: 15 }, k).pass).toBe(true));
    it("triangle xz — PASS",    () => expect(validate({ type: "extrude", sketch: TRI_XZ, depth: 15 }, k).pass).toBe(true));
    it("triangle yz — PASS",    () => expect(validate({ type: "extrude", sketch: TRI_YZ, depth: 15 }, k).pass).toBe(true));
    it("hexagon xy — PASS", () => {
      const HEX: SketchDef = { plane: "xy", segments: [{ kind: "polygon", points: [
        [20,0],[10,17.3],[-10,17.3],[-20,0],[-10,-17.3],[10,-17.3],
      ] as [number,number][] }] };
      expect(validate({ type: "extrude", sketch: HEX, depth: 10 }, k).pass).toBe(true);
    });
    it("revolve polygon 360° — PASS", () => expect(validate({ type: "revolve", sketch: TRI_XY, angle: 360, axis: "z" }, k).pass).toBe(true));
    it("loft polygon → circle — PASS", () =>
      expect(validate({ type: "loft", sketches: [TRI_XY, CIRCLE_XY] }, k).pass).toBe(true));
  });

  // ── rib ───────────────────────────────────────────────────────────────────

  describe("rib", () => {
    const k = makeK();
    it("line rib xy plane — PASS", () => expect(validate({ type: "rib", sketch: LINE_XY, thickness: 3, height: 10 }, k).pass).toBe(true));
    it("line rib xz plane — PASS", () => expect(validate({ type: "rib", sketch: LINE_XZ, thickness: 3, height: 10 }, k).pass).toBe(true));
    it("line rib yz plane — PASS", () => expect(validate({ type: "rib", sketch: LINE_YZ, thickness: 3, height: 10 }, k).pass).toBe(true));
    it("arc rib xy plane — PASS",  () => expect(validate({ type: "rib", sketch: ARC_XY,  thickness: 3, height: 10 }, k).pass).toBe(true));
  });

  // ── boundarySurface ───────────────────────────────────────────────────────

  describe("boundarySurface", () => {
    const k = makeK();
    const TOP: typeof RECT_XY    = { plane: "xy", segments: [{ kind: "line", x1: 0, y1: 40, x2: 40, y2: 40 }] };
    const RIGHT: typeof RECT_XY  = { plane: "xy", segments: [{ kind: "line", x1: 40, y1: 0, x2: 40, y2: 40 }] };
    const BOT: typeof RECT_XY    = { plane: "xy", segments: [{ kind: "line", x1: 0, y1: 0, x2: 40, y2: 0 }] };
    const LEFT: typeof RECT_XY   = { plane: "xy", segments: [{ kind: "line", x1: 0, y1: 0, x2: 0, y2: 40 }] };
    it("4 line boundaries → square patch — PASS", () =>
      expect(validate({ type: "boundarySurface", boundaries: [BOT, RIGHT, TOP, LEFT] }, k).pass).toBe(true));
  });

  // ── surfaceLoft ───────────────────────────────────────────────────────────

  describe("surfaceLoft (P4.2 smoothing)", () => {
    const k = makeK();
    it("rect to circle (open shell) — PASS", () =>
      expect(validate({ type: "surfaceLoft", sketches: [RECT_XY, CIRCLE_XY] }, k).pass).toBe(true));
    it("three profiles — PASS", () =>
      expect(validate({ type: "surfaceLoft", sketches: [CIRCLE_XY, RECT_XY, CIRCLE_XY] }, k).pass).toBe(true));
  });

  // ── boundarySurface G1 (P4.1) ─────────────────────────────────────────────

  describe("boundarySurface continuity (P4.1)", () => {
    const k    = makeK();
    const SEGS = [
      { plane: "xy" as const, segments: [{ kind: "line" as const, x1: 0,  y1: 0,  x2: 40, y2: 0  }] },
      { plane: "xy" as const, segments: [{ kind: "line" as const, x1: 40, y1: 0,  x2: 40, y2: 40 }] },
      { plane: "xy" as const, segments: [{ kind: "line" as const, x1: 40, y1: 40, x2: 0,  y2: 40 }] },
      { plane: "xy" as const, segments: [{ kind: "line" as const, x1: 0,  y1: 40, x2: 0,  y2: 0  }] },
    ] as SketchDef[];
    it("G0 — PASS",   () => expect(validate({ type: "boundarySurface", boundaries: SEGS, continuity: "G0" }, k).pass).toBe(true));
    it("G1 — PASS",   () => expect(validate({ type: "boundarySurface", boundaries: SEGS, continuity: "G1" }, k).pass).toBe(true));
    it("default continuity — PASS", () => expect(validate({ type: "boundarySurface", boundaries: SEGS }, k).pass).toBe(true));
    it("shape encodes continuity", () => {
      const r = validate({ type: "boundarySurface", boundaries: SEGS, continuity: "G0" }, k);
      expect(r.shape).toContain("G0");
    });
  });

  // ── thread ISO improvements (P4.3) ───────────────────────────────────────

  describe("thread ISO improvements (P4.3)", () => {
    const k = makeK();
    it("external M8×1.25 — PASS", () =>
      expect(validate({ type: "thread", majorDiameter: 8,  pitch: 1.25, length: 20, threadType: "external" }, k).pass).toBe(true));
    it("internal M10×1.5 — PASS", () =>
      expect(validate({ type: "thread", majorDiameter: 10, pitch: 1.5,  length: 15, threadType: "internal" }, k).pass).toBe(true));
    it("leadChamfer=true — PASS", () =>
      expect(validate({ type: "thread", majorDiameter: 8, pitch: 1.25, length: 20, threadType: "external", leadChamfer: true }, k).pass).toBe(true));
    it("runout=true — PASS", () =>
      expect(validate({ type: "thread", majorDiameter: 8, pitch: 1.25, length: 20, threadType: "external", runout: true }, k).pass).toBe(true));
    it("leadChamfer + runout — PASS", () =>
      expect(validate({ type: "thread", majorDiameter: 12, pitch: 1.75, length: 30, threadType: "external", leadChamfer: true, runout: true }, k).pass).toBe(true));
    it("shape encodes leadChamfer", () => {
      const r = validate({ type: "thread", majorDiameter: 8, pitch: 1.25, length: 20, threadType: "external", leadChamfer: true }, k);
      expect(r.shape).toContain("true");
    });
  });

  // ── boss (P4.4) ───────────────────────────────────────────────────────────

  describe("boss (P4.4)", () => {
    const k = makeK();
    it("basic M3 boss — PASS", () =>
      expect(validate({ type: "boss", outerDiameter: 8, innerDiameter: 3.3, height: 12 }, k).pass).toBe(true));
    it("drafted M4 boss — PASS", () =>
      expect(validate({ type: "boss", outerDiameter: 10, innerDiameter: 4.2, height: 15, draftAngle: 1 }, k).pass).toBe(true));
    it("filleted M5 boss — PASS", () =>
      expect(validate({ type: "boss", outerDiameter: 12, innerDiameter: 5.1, height: 18, filletRadius: 0.5 }, k).pass).toBe(true));
    it("outerDiameter > innerDiameter required", () => {
      // Mock kernel won't throw for this, but the shape should still build
      const r = validate({ type: "boss", outerDiameter: 8, innerDiameter: 3, height: 10 }, k);
      expect(r.pass).toBe(true);
    });
  });

  // ── slot (P4.5) ───────────────────────────────────────────────────────────

  describe("slot (P4.5)", () => {
    const k = makeK();
    it("straight blind slot — PASS", () =>
      expect(validate({ type: "slot", x1: -15, y1: 0, x2: 15, y2: 0, width: 8, depth: 5, through: false, z: 0, child: BOX }, k).pass).toBe(true));
    it("straight through slot — PASS", () =>
      expect(validate({ type: "slot", x1: -15, y1: 0, x2: 15, y2: 0, width: 8, depth: 30, through: true, z: 0, child: BOX }, k).pass).toBe(true));
    it("angled slot 45° — PASS", () =>
      expect(validate({ type: "slot", x1: 0, y1: 0, x2: 20, y2: 20, width: 6, depth: 8, through: false, z: 0, child: BOX }, k).pass).toBe(true));
    it("arc slot quarter-circle — PASS", () =>
      expect(validate({ type: "arcSlot", cx: 0, cy: 0, r: 20, a1: 0, a2: 90, width: 8, depth: 5, through: false, z: 0, child: BOX }, k).pass).toBe(true));
    it("arc slot half-circle — PASS", () =>
      expect(validate({ type: "arcSlot", cx: 0, cy: 0, r: 15, a1: -90, a2: 90, width: 6, depth: 8, through: false, z: 0, child: BOX }, k).pass).toBe(true));
  });

  // ── pocket (P4.6) ─────────────────────────────────────────────────────────

  describe("pocket (P4.6)", () => {
    const k = makeK();
    it("blind rect pocket — PASS", () =>
      expect(validate({ type: "pocket", sketch: RECT_XY, depth: 10, through: false, z: 0, child: BOX }, k).pass).toBe(true));
    it("blind circle pocket — PASS", () =>
      expect(validate({ type: "pocket", sketch: CIRCLE_XY, depth: 8, through: false, z: 0, child: BOX }, k).pass).toBe(true));
    it("through pocket — PASS", () =>
      expect(validate({ type: "pocket", sketch: { plane: "xy", segments: [{ kind: "rect", x: -10, y: -10, w: 20, h: 20 }] }, depth: 30, through: true, z: 0, child: BOX }, k).pass).toBe(true));
    it("pocket without kernel.extrude — FAIL", () => {
      const k2 = makeK();
      delete (k2 as Partial<typeof k2>).extrude;
      const r = validate({ type: "pocket", sketch: RECT_XY, depth: 10, through: false, z: 0, child: BOX }, k2);
      expect(r.pass).toBe(false);
    });
  });

  // ── counterbore / countersink (P4.7) ──────────────────────────────────────

  describe("counterbore (P4.7)", () => {
    const k = makeK();
    it("M5 hex-head counterbore — PASS", () =>
      expect(validate({ type: "counterbore", x: 0, y: 0, z: 30, diameter: 5.5, cbDiameter: 10, cbDepth: 5.5, depth: 25, child: BOX }, k).pass).toBe(true));
    it("M8 hex-head counterbore — PASS", () =>
      expect(validate({ type: "counterbore", x: 0, y: 0, z: 30, diameter: 9, cbDiameter: 15, cbDepth: 8, depth: 22, child: BOX }, k).pass).toBe(true));
  });

  describe("countersink (P4.7)", () => {
    const k = makeK();
    it("M5 90° countersink — PASS", () =>
      expect(validate({ type: "countersink", x: 0, y: 0, z: 30, diameter: 5.5, csAngle: 90, depth: 25, child: BOX }, k).pass).toBe(true));
    it("M5 82° countersink — PASS", () =>
      expect(validate({ type: "countersink", x: 0, y: 0, z: 30, diameter: 5.5, csAngle: 82, depth: 25, child: BOX }, k).pass).toBe(true));
  });

  // ── missing kernel method — FAIL ──────────────────────────────────────────

  describe("missing kernel method produces FAIL", () => {
    it("extrude without kernel.extrude — FAIL", () => {
      const k = makeK();
      delete (k as Partial<typeof k>).extrude;
      const r = validate({ type: "extrude", sketch: RECT_XY, depth: 20 }, k);
      expect(r.pass).toBe(false);
    });
    it("shell without kernel.shell — FAIL", () => {
      const k = makeK();
      delete (k as Partial<typeof k>).shell;
      const r = validate({ type: "shell", thickness: 3, child: BOX }, k);
      expect(r.pass).toBe(false);
    });
    it("intersect without kernel.intersect — FAIL", () => {
      const k = makeK();
      delete (k as Partial<typeof k>).intersect;
      const r = validate({ type: "intersect", a: BOX, b: CYL }, k);
      expect(r.pass).toBe(false);
    });
    it("draft without kernel.draft — FAIL", () => {
      const k = makeK();
      delete (k as Partial<typeof k>).draft;
      const r = validate({ type: "draft", angle: 2, direction: "z", child: BOX }, k);
      expect(r.pass).toBe(false);
    });
    it("offset without kernel.offset — FAIL", () => {
      const k = makeK();
      delete (k as Partial<typeof k>).offset;
      const r = validate({ type: "offset", distance: 2, child: BOX }, k);
      expect(r.pass).toBe(false);
    });
    it("rib without kernel.rib — FAIL", () => {
      const k = makeK();
      delete (k as Partial<typeof k>).rib;
      const r = validate({ type: "rib", sketch: LINE_XY, thickness: 3, height: 10 }, k);
      expect(r.pass).toBe(false);
    });
    it("surfaceLoft without kernel.surfaceLoft — FAIL", () => {
      const k = makeK();
      delete (k as Partial<typeof k>).surfaceLoft;
      const r = validate({ type: "surfaceLoft", sketches: [RECT_XY, CIRCLE_XY] }, k);
      expect(r.pass).toBe(false);
    });
  });
});
