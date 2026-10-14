/**
 * PHASE A — Geometry Validation Runtime Harness
 *
 * Call `runGeometryValidation(kernel)` after kernel.init() with a real OCCT
 * kernel to verify that every operation produces valid geometry:
 *   triangleCount > 0  — mesh was tessellated (OCCT produced a solid)
 *   bbox finite        — no NaN/Infinity in bounding box extents
 *   no NaN positions   — tessellation buffer is clean
 *
 * Import and call from a dev panel, Storybook story, or browser console:
 *   import { runGeometryValidation } from "./geometry-validation";
 *   runGeometryValidation(kernel).then(results => console.table(results));
 */

import { build } from "./evaluate";
import type { CadKernel } from "./kernel/types";
import type { CadNode, SketchDef } from "./dsl";

export interface ValidationTestResult {
  operation: string;
  pass:        boolean;
  triangleCount: number;
  detail:      string;
}

// ---------------------------------------------------------------------------
// Sketch fixtures (shared across tests)
// ---------------------------------------------------------------------------

const RECT_XY: SketchDef  = { plane: "xy", segments: [{ kind: "rect",    x: 0,  y: 0,  w: 40, h: 40 }] };
const CIRCLE_XY: SketchDef = { plane: "xy", segments: [{ kind: "circle",  cx: 0, cy: 0, r: 20 }] };
const ELLIPSE_XY: SketchDef = { plane: "xy", segments: [{ kind: "ellipse", cx: 0, cy: 0, rx: 20, ry: 10 }] };
const TRI_XY: SketchDef   = { plane: "xy", segments: [{ kind: "polygon", points: [[0,0],[30,0],[15,25]] as [number,number][] }] };
const LINE_XY: SketchDef  = { plane: "xy", segments: [{ kind: "line",    x1: 0, y1: 0, x2: 30, y2: 0 }] };
const LINE_XZ: SketchDef  = { plane: "xz", segments: [{ kind: "line",    x1: 0, y1: 0, x2: 30, y2: 0 }] };
const LINE_YZ: SketchDef  = { plane: "yz", segments: [{ kind: "line",    x1: 0, y1: 0, x2: 30, y2: 0 }] };
const ARC_XY: SketchDef   = { plane: "xy", segments: [{ kind: "arc",     cx: 0, cy: 0, r: 15,  a1: 0,  a2: 180 }] };

const BOX: CadNode    = { type: "box",      w: 50, d: 50, h: 30 };
const CYL: CadNode    = { type: "cylinder", h: 30, rBottom: 15, rTop: 15 };

// ---------------------------------------------------------------------------
// Test case definitions
// ---------------------------------------------------------------------------

interface TestCase {
  operation: string;
  node:       CadNode;
}

const TESTS: TestCase[] = [
  // extrude
  { operation: "extrude/rect-xy",      node: { type: "extrude", sketch: RECT_XY,    depth: 20 } },
  { operation: "extrude/circle-xy",    node: { type: "extrude", sketch: CIRCLE_XY,  depth: 20 } },
  { operation: "extrude/ellipse-xy",   node: { type: "extrude", sketch: ELLIPSE_XY, depth: 20 } },
  { operation: "extrude/ellipse-xz",   node: { type: "extrude", sketch: { plane: "xz", segments: [{ kind: "ellipse", cx: 0, cy: 0, rx: 20, ry: 10 }] }, depth: 20 } },
  { operation: "extrude/ellipse-yz",   node: { type: "extrude", sketch: { plane: "yz", segments: [{ kind: "ellipse", cx: 0, cy: 0, rx: 20, ry: 10 }] }, depth: 20 } },
  { operation: "extrude/polygon-xy",   node: { type: "extrude", sketch: TRI_XY,     depth: 20 } },
  { operation: "extrude/polygon-xz",   node: { type: "extrude", sketch: { plane: "xz", segments: [{ kind: "polygon", points: [[0,0],[30,0],[15,25]] as [number,number][] }] }, depth: 20 } },
  { operation: "extrude/polygon-yz",   node: { type: "extrude", sketch: { plane: "yz", segments: [{ kind: "polygon", points: [[0,0],[30,0],[15,25]] as [number,number][] }] }, depth: 20 } },

  // revolve
  { operation: "revolve/circle-360-z", node: { type: "revolve", sketch: CIRCLE_XY,  angle: 360, axis: "z" } },
  { operation: "revolve/circle-360-x", node: { type: "revolve", sketch: CIRCLE_XY,  angle: 360, axis: "x" } },
  { operation: "revolve/circle-180-z", node: { type: "revolve", sketch: CIRCLE_XY,  angle: 180, axis: "z" } },
  { operation: "revolve/ellipse-360",  node: { type: "revolve", sketch: ELLIPSE_XY, angle: 360, axis: "z" } },
  { operation: "revolve/polygon-360",  node: { type: "revolve", sketch: TRI_XY,     angle: 360, axis: "z" } },

  // loft
  { operation: "loft/rect-to-circle",       node: { type: "loft", sketches: [RECT_XY, CIRCLE_XY] } },
  { operation: "loft/three-profiles",       node: { type: "loft", sketches: [CIRCLE_XY, RECT_XY, CIRCLE_XY] } },
  { operation: "loft/with-guide",           node: { type: "loft", sketches: [RECT_XY, CIRCLE_XY], guides: [LINE_XY] } },

  // sweep
  { operation: "sweep/circle-on-rect",      node: { type: "sweep", profile: CIRCLE_XY, path: RECT_XY } },

  // shell
  { operation: "shell/box-3mm",             node: { type: "shell", thickness: 3, child: BOX } },
  { operation: "shell/cyl-2mm",             node: { type: "shell", thickness: 2, child: CYL } },

  // intersect
  { operation: "intersect/two-boxes",       node: { type: "intersect", a: BOX, b: { type: "translate", x: 20, y: 0, z: 0, child: BOX } } },

  // hole
  { operation: "hole/through-d10",          node: { type: "hole", x: 0, y: 0, z: 0, diameter: 10, depth: 30, through: true,  child: BOX } },
  { operation: "hole/blind-d8-d15",         node: { type: "hole", x: 0, y: 0, z: 0, diameter: 8,  depth: 15, through: false, child: BOX } },

  // draft
  { operation: "draft/2deg-z",              node: { type: "draft", angle: 2, direction: "z", child: BOX } },
  { operation: "draft/3deg-x",              node: { type: "draft", angle: 3, direction: "x", child: BOX } },
  { operation: "draft/3deg-y",              node: { type: "draft", angle: 3, direction: "y", child: BOX } },

  // offset
  { operation: "offset/+2mm",               node: { type: "offset", distance:  2, child: BOX } },
  { operation: "offset/-2mm",               node: { type: "offset", distance: -2, child: BOX } },

  // ellipse (as sketch primitive)
  { operation: "ellipse/extrude-xy",        node: { type: "extrude", sketch: ELLIPSE_XY, depth: 20 } },
  { operation: "ellipse/revolve-360",       node: { type: "revolve", sketch: ELLIPSE_XY, angle: 360, axis: "z" } },

  // polygon (as sketch primitive)
  { operation: "polygon/extrude-hex",       node: { type: "extrude", sketch: { plane: "xy", segments: [{ kind: "polygon", points: [
      [20,0],[10,17.3],[-10,17.3],[-20,0],[-10,-17.3],[10,-17.3],
    ] as [number,number][] }] }, depth: 10 } },

  // rib
  { operation: "rib/line-xy",               node: { type: "rib", sketch: LINE_XY, thickness: 3, height: 10 } },
  { operation: "rib/line-xz",               node: { type: "rib", sketch: LINE_XZ, thickness: 3, height: 10 } },
  { operation: "rib/line-yz",               node: { type: "rib", sketch: LINE_YZ, thickness: 3, height: 10 } },
  { operation: "rib/arc-xy",                node: { type: "rib", sketch: ARC_XY,  thickness: 3, height: 10 } },
  { operation: "rib/draft-angle",           node: { type: "rib", sketch: LINE_XY, thickness: 3, height: 10, draftAngle: 2 } },

  // thread — baseline
  { operation: "thread/external-M8x1.25",          node: { type: "thread", majorDiameter: 8,  pitch: 1.25, length: 20, threadType: "external" } },
  { operation: "thread/internal-M10x1.5",           node: { type: "thread", majorDiameter: 10, pitch: 1.5,  length: 15, threadType: "internal" } },
  // thread — ISO improvements (P4.3)
  { operation: "thread/leadChamfer-M8x1.25",        node: { type: "thread", majorDiameter: 8,  pitch: 1.25, length: 20, threadType: "external", leadChamfer: true } },
  { operation: "thread/runout-M8x1.25",             node: { type: "thread", majorDiameter: 8,  pitch: 1.25, length: 20, threadType: "external", runout: true } },
  { operation: "thread/chamfer+runout-M12x1.75",    node: { type: "thread", majorDiameter: 12, pitch: 1.75, length: 30, threadType: "external", leadChamfer: true, runout: true } },

  // surfaceLoft — P4.2 smoothing (no API change — same nodes, better surface)
  { operation: "surfaceLoft/rect-to-circle", node: { type: "surfaceLoft", sketches: [RECT_XY, CIRCLE_XY] } },
  { operation: "surfaceLoft/three-profiles", node: { type: "surfaceLoft", sketches: [CIRCLE_XY, RECT_XY, CIRCLE_XY] } },

  // boundarySurface — G0 (original)
  { operation: "boundarySurface/G0-square-patch", node: { type: "boundarySurface", continuity: "G0", boundaries: [
    { plane: "xy", segments: [{ kind: "line", x1: 0,  y1: 0,  x2: 40, y2: 0  }] },
    { plane: "xy", segments: [{ kind: "line", x1: 40, y1: 0,  x2: 40, y2: 40 }] },
    { plane: "xy", segments: [{ kind: "line", x1: 40, y1: 40, x2: 0,  y2: 40 }] },
    { plane: "xy", segments: [{ kind: "line", x1: 0,  y1: 40, x2: 0,  y2: 0  }] },
  ] } },
  // boundarySurface — G1 (P4.1)
  { operation: "boundarySurface/G1-square-patch", node: { type: "boundarySurface", continuity: "G1", boundaries: [
    { plane: "xy", segments: [{ kind: "line", x1: 0,  y1: 0,  x2: 40, y2: 0  }] },
    { plane: "xy", segments: [{ kind: "line", x1: 40, y1: 0,  x2: 40, y2: 40 }] },
    { plane: "xy", segments: [{ kind: "line", x1: 40, y1: 40, x2: 0,  y2: 40 }] },
    { plane: "xy", segments: [{ kind: "line", x1: 0,  y1: 40, x2: 0,  y2: 0  }] },
  ] } },

  // boss (P4.4)
  { operation: "boss/basic-M3",              node: { type: "boss", outerDiameter: 8,  innerDiameter: 3.3, height: 12 } },
  { operation: "boss/drafted-M4",            node: { type: "boss", outerDiameter: 10, innerDiameter: 4.2, height: 15, draftAngle: 1 } },
  { operation: "boss/filleted-M5",           node: { type: "boss", outerDiameter: 12, innerDiameter: 5.1, height: 18, filletRadius: 0.5 } },

  // slot (P4.5)
  { operation: "slot/straight-blind",        node: { type: "slot", x1: -15, y1: 0, x2: 15, y2: 0, width: 8, depth: 5, through: false, z: 0, child: BOX } },
  { operation: "slot/straight-through",      node: { type: "slot", x1: -15, y1: 0, x2: 15, y2: 0, width: 8, depth: 30, through: true, z: 0, child: BOX } },
  { operation: "slot/angled-45deg",          node: { type: "slot", x1: 0, y1: 0, x2: 20, y2: 20, width: 6, depth: 8, through: false, z: 0, child: BOX } },
  { operation: "arcSlot/quarter-circle",     node: { type: "arcSlot", cx: 0, cy: 0, r: 20, a1: 0, a2: 90, width: 8, depth: 5, through: false, z: 0, child: BOX } },
  { operation: "arcSlot/half-circle",        node: { type: "arcSlot", cx: 0, cy: 0, r: 15, a1: -90, a2: 90, width: 6, depth: 8, through: false, z: 0, child: BOX } },

  // pocket (P4.6)
  { operation: "pocket/blind-rect",          node: { type: "pocket", sketch: RECT_XY, depth: 10, through: false, z: 0, child: BOX } },
  { operation: "pocket/blind-circle",        node: { type: "pocket", sketch: CIRCLE_XY, depth: 8, through: false, z: 0, child: BOX } },
  { operation: "pocket/through-rect",        node: { type: "pocket", sketch: { plane: "xy", segments: [{ kind: "rect", x: -10, y: -10, w: 20, h: 20 }] }, depth: 30, through: true, z: 0, child: BOX } },

  // counterbore (P4.7)
  { operation: "counterbore/M5-hex-head",    node: { type: "counterbore", x: 0, y: 0, z: 30, diameter: 5.5, cbDiameter: 10, cbDepth: 5.5, depth: 25, child: BOX } },
  { operation: "counterbore/M8-hex-head",    node: { type: "counterbore", x: 0, y: 0, z: 30, diameter: 9,   cbDiameter: 15, cbDepth: 8,   depth: 22, child: BOX } },

  // countersink (P4.7)
  { operation: "countersink/M5-90deg",       node: { type: "countersink", x: 0, y: 0, z: 30, diameter: 5.5, csAngle: 90, depth: 25, child: BOX } },
  { operation: "countersink/M5-82deg",       node: { type: "countersink", x: 0, y: 0, z: 30, diameter: 5.5, csAngle: 82, depth: 25, child: BOX } },
];

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

export async function runGeometryValidation<H>(
  kernel: CadKernel<H>,
): Promise<ValidationTestResult[]> {
  const results: ValidationTestResult[] = [];

  for (const { operation, node } of TESTS) {
    let pass = false;
    let tc   = 0;
    let detail = "";

    try {
      const shape = build(node, kernel);
      const mesh  = kernel.toMesh(shape);

      tc = mesh.triangleCount ?? 0;

      // BBox finite check
      const bodyBbox = mesh.topologyMap?.bodies?.[0]?.bbox;
      let bboxOk = true;
      if (bodyBbox) {
        const vals = Object.values(bodyBbox as unknown as Record<string, number>);
        bboxOk = vals.every((v) => Number.isFinite(v));
      }

      // NaN scan on geometry position buffer
      const posArray = (mesh.mesh as never as {
        geometry?: { attributes?: { position?: { array?: Float32Array } } };
      })?.geometry?.attributes?.position?.array;
      const nanFree = !posArray || !posArray.some((v) => Number.isNaN(v));

      pass   = tc > 0 && bboxOk && nanFree;
      detail = pass
        ? `triangles=${tc}`
        : `FAIL triangles=${tc} bboxOk=${bboxOk} nanFree=${nanFree}`;
    } catch (e) {
      detail = `ERROR: ${(e as Error).message}`;
    }

    results.push({ operation, pass, triangleCount: tc, detail });

    const label = pass ? "✓ PASS" : "✗ FAIL";
    console.log(`[geometry-validation] ${label}  ${operation}  ${detail}`);
  }

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n[geometry-validation] ${passed} / ${results.length} PASS`);
  return results;
}
