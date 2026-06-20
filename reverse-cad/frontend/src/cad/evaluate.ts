import * as THREE from "three";
import type { CadNode, SketchDef } from "./dsl";
import type { CadKernel, MeshResult, MultiBodyMeshResult } from "./kernel/types";
import type { MultiBodyResult } from "./executor";

/**
 * IR -> renderable mesh, driven entirely through the CadKernel abstraction.
 *
 * When the IR tree contains `color` nodes (via the DSL's color() function),
 * evaluate() builds a THREE.Group with one colored mesh per colored section and
 * returns it as `colorGroup`. The caller can use colorGroup for rendering and
 * the plain `mesh` for topology/selection hit-testing.
 */

// ── Color helpers ─────────────────────────────────────────────────────────────

/**
 * Pick PBR metalness/roughness from a part's colour so the render reads as a
 * real material without per-part hints:
 *   • low-saturation mid/light greys (#7a8a9a, #8a909a) → brushed metal
 *   • very dark (#0a0a0a screens, #1a1a1a tyres/black plastic) → glossy
 *   • saturated colours (blue frame, green PCB) → matte plastic
 */
function pbrFromHex(hex: string): { metalness: number; roughness: number } {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  if (hsl.s < 0.18 && hsl.l > 0.32) return { metalness: 0.8, roughness: 0.38 }; // metal
  if (hsl.l < 0.12) return { metalness: 0.3, roughness: 0.28 };                 // glossy dark / glass
  return { metalness: 0.0, roughness: 0.62 };                                    // matte plastic
}

function makeMaterial(hex: string): THREE.MeshStandardMaterial {
  const { metalness, roughness } = pbrFromHex(hex);
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    metalness,
    roughness,
    side: THREE.DoubleSide,
  });
}

/**
 * Walk a CadNode tree and collect `{hex, node}` for each direct color-annotated
 * branch in a union chain.
 *
 * Returns null when no colors are present (→ plain gray rendering).
 * Returns [{hex, node}] for a single colored whole model.
 * Returns multiple entries for a union of differently-colored parts.
 */
export function extractColoredParts(node: CadNode): Array<{ hex: string; label?: string; node: CadNode }> | null {
  // Direct color wrapper around anything
  if (node.type === "color") {
    // If the child is itself a union of color nodes, prefer the inner colors
    const inner = extractUnionColors(node.child);
    return inner ?? [{ hex: node.hex, label: node.label, node: node.child }];
  }
  // Union whose both branches are colored
  return extractUnionColors(node);
}

/**
 * Re-wrap a node in the same single-child transform as `original`. Used when we
 * descend through a transform to find colored parts: each extracted part must
 * carry the transform so it renders in its correct transformed position.
 */
function rewrap(child: CadNode, original: CadNode): CadNode {
  switch (original.type) {
    case "translate":
      return { type: "translate", x: original.x, y: original.y, z: original.z, child };
    case "rotate":
      return { type: "rotate", axis: original.axis, deg: original.deg, child };
    case "fillet":
      return { type: "fillet", radius: original.radius, refs: original.refs, child };
    case "chamfer":
      return { type: "chamfer", distance: original.distance, refs: original.refs, child };
    case "linearPattern":
      return { type: "linearPattern", count: original.count, dx: original.dx, dy: original.dy, dz: original.dz, child };
    case "circularPattern":
      return { type: "circularPattern", count: original.count, totalAngle: original.totalAngle, child };
    case "mirror":
      return { type: "mirror", plane: original.plane, child };
    default:
      return child;
  }
}

const TRANSFORM_TYPES = new Set([
  "translate", "rotate", "fillet", "chamfer", "linearPattern", "circularPattern", "mirror",
]);

function extractUnionColors(node: CadNode): Array<{ hex: string; label?: string; node: CadNode }> | null {
  if (node.type === "color") {
    // A color may wrap a union/transform of inner colored parts — prefer those.
    const inner = extractUnionColors(node.child);
    return inner ?? [{ hex: node.hex, label: node.label, node: node.child }];
  }
  if (node.type === "union") {
    const left  = extractUnionColors(node.a);
    const right = extractUnionColors(node.b);
    // Require BOTH sides to resolve to colored parts. If only one side were kept,
    // the uncolored side would vanish (the full merged solid renders invisibly in
    // the multi-color path) — falling back to all-gray is the safer choice.
    if (left && right) return [...left, ...right];
    return null;
  }
  // Descend through single-child transforms and re-apply the transform to each
  // extracted part so colored sub-assemblies (e.g. a rotated+translated wheel)
  // are still detected instead of poisoning the whole tree with null.
  if (TRANSFORM_TYPES.has(node.type) && "child" in node) {
    const inner = extractUnionColors((node as { child: CadNode }).child);
    if (inner) return inner.map((p) => ({ hex: p.hex, label: p.label, node: rewrap(p.node, node) }));
  }
  return null;
}

// ── Core tree builder ─────────────────────────────────────────────────────────

export function build<H>(node: CadNode, k: CadKernel<H>): H {
  switch (node.type) {
    case "box":
      return k.box(node.w, node.d, node.h);
    case "cylinder":
      return k.cylinder(node.h, node.rBottom, node.rTop);
    case "sphere":
      return k.sphere(node.r);
    case "color":
      // Color is purely visual metadata — recurse into the wrapped shape.
      return build(node.child, k);
    case "union":
      return k.union(build(node.a, k), build(node.b, k));
    case "subtract":
      return k.subtract(build(node.a, k), build(node.b, k));
    case "translate":
      return k.translate(build(node.child, k), node.x, node.y, node.z);
    case "rotate":
      return k.rotate(build(node.child, k), node.axis, node.deg);
    case "fillet":
      return kernelFillet(k, build(node.child, k), node.radius, node.refs);
    case "chamfer":
      return kernelChamfer(k, build(node.child, k), node.distance, node.refs);
    case "extrude":
      return kernelExtrude(k, node.sketch, node.depth);
    case "revolve":
      return kernelRevolve(k, node.sketch, node.angle);
    case "loft":
      return kernelLoft(k, node.sketches);
    case "sweep":
      return kernelSweep(k, node.profile, node.path);
    case "linearPattern":
      return kernelLinearPattern(k, build(node.child, k), node.count, node.dx, node.dy, node.dz);
    case "circularPattern":
      return kernelCircularPattern(k, build(node.child, k), node.count, node.totalAngle);
    case "mirror":
      return kernelMirror(k, build(node.child, k), node.plane);
    default:
      throw new Error(`Unknown node type: ${(node as { type: string }).type}`);
  }
}

function kernelFillet<H>(
  k:      CadKernel<H>,
  solid:  H,
  radius: number,
  refs?:  import("./topology/types").TopoName[],
): H {
  if (refs && refs.length > 0) {
    if (!k.filletEdges) throw new Error("Active kernel does not support filletEdges().");
    return k.filletEdges(solid, refs, radius);
  }
  if (!k.fillet) throw new Error("Active kernel does not support fillet().");
  return k.fillet(solid, radius);
}

function kernelChamfer<H>(
  k:        CadKernel<H>,
  solid:    H,
  distance: number,
  refs?:    import("./topology/types").TopoName[],
): H {
  if (refs && refs.length > 0) {
    if (!k.chamferEdges) throw new Error("Active kernel does not support chamferEdges().");
    return k.chamferEdges(solid, refs, distance);
  }
  if (!k.chamfer) throw new Error("Active kernel does not support chamfer().");
  return k.chamfer(solid, distance);
}

function kernelExtrude<H>(k: CadKernel<H>, sketch: SketchDef, depth: number): H {
  if (!k.extrude) throw new Error("Active kernel does not support extrude().");
  return k.extrude(sketch, depth);
}

function kernelRevolve<H>(k: CadKernel<H>, sketch: SketchDef, angle: number): H {
  if (!k.revolve) throw new Error("Active kernel does not support revolve().");
  return k.revolve(sketch, angle);
}

function kernelLoft<H>(k: CadKernel<H>, sketches: SketchDef[]): H {
  if (!k.loft) throw new Error("Active kernel does not support loft().");
  return k.loft(sketches);
}

function kernelSweep<H>(k: CadKernel<H>, profile: SketchDef, path: SketchDef): H {
  if (!k.sweep) throw new Error("Active kernel does not support sweep().");
  return k.sweep(profile, path);
}

function kernelLinearPattern<H>(k: CadKernel<H>, solid: H, count: number, dx: number, dy: number, dz: number): H {
  if (!k.linearPattern) throw new Error("Active kernel does not support linearPattern().");
  return k.linearPattern(solid, count, dx, dy, dz);
}

function kernelCircularPattern<H>(k: CadKernel<H>, solid: H, count: number, totalAngle: number): H {
  if (!k.circularPattern) throw new Error("Active kernel does not support circularPattern().");
  return k.circularPattern(solid, count, totalAngle);
}

function kernelMirror<H>(k: CadKernel<H>, solid: H, plane: "xy" | "xz" | "yz"): H {
  if (!k.mirror) throw new Error("Active kernel does not support mirror().");
  return k.mirror(solid, plane);
}

// ── Multi-body evaluator ──────────────────────────────────────────────────────

/**
 * Build and tessellate a multi-body result.
 *
 * Each body is built independently from its CadNode subtree, tessellated into
 * its own Three.js mesh, and optionally colored. A merged union shape is built
 * last for raycasting / topology picking — it is invisible in the scene.
 *
 * This is the entry point when runScript() returns multiBody !== null.
 */
export function buildMultiBody<H>(
  multiBody: MultiBodyResult,
  kernel:    CadKernel<H>,
): MultiBodyMeshResult {
  const resultBodies: MultiBodyMeshResult["bodies"] = [];
  let totalTris = 0;

  // Build + tessellate each body independently
  const solidHandles: (H | null)[] = [];
  for (let i = 0; i < multiBody.bodies.length; i++) {
    const entry = multiBody.bodies[i]!;
    try {
      const solid = build(entry.node, kernel);
      solidHandles.push(solid);
      const meshResult = kernel.toMesh(solid);
      if (entry.color) {
        meshResult.mesh.material = makeMaterial(entry.color);
      }
      meshResult.mesh.userData = {
        bodyIndex: i,
        bodyName:  entry.name,
        bodyColor: entry.color ?? null,
      };
      resultBodies.push({ name: entry.name, color: entry.color, mesh: meshResult });
      totalTris += meshResult.triangleCount;
    } catch (e) {
      console.warn(
        `buildMultiBody: body "${entry.name}" (index ${i}) failed to build: ${(e as Error).message}`,
      );
      solidHandles.push(null);
    }
  }

  // Build merged union for topology picking
  const validHandles = solidHandles.filter((h): h is H => h !== null);
  let mergedSolid: H | null = validHandles[0] ?? null;
  for (let i = 1; i < validHandles.length; i++) {
    if (mergedSolid) mergedSolid = kernel.union(mergedSolid, validHandles[i]!);
  }

  let merged: MeshResult;
  if (mergedSolid) {
    try {
      merged = kernel.toMesh(mergedSolid);
    } catch {
      merged = emptyMeshResult();
    }
  } else {
    merged = emptyMeshResult();
  }

  // Make merged mesh invisible — it exists only for hit-testing
  merged.mesh.material = new THREE.MeshPhongMaterial({
    transparent: true,
    opacity:     0,
    depthWrite:  false,
  });

  purgeKernel(kernel);

  return { bodies: resultBodies, merged, totalTriangleCount: totalTris };
}

function emptyMeshResult(): MeshResult {
  return {
    mesh:          new THREE.Mesh(),
    triangleCount: 0,
    topologyMap: {
      meshId:            -1,
      faces:             [],
      edges:             [],
      vertices:          [],
      bodies:            [],
      faceIndexBuffer:   new Uint32Array(),
      edgeSegmentBuffer: new Uint32Array(),
    },
  };
}

// ── Public evaluator ──────────────────────────────────────────────────────────

/** Free accumulated OCCT geometry in kernels that expose purge(). */
function purgeKernel<H>(kernel: CadKernel<H>): void {
  (kernel as { purge?: () => void }).purge?.();
}

export function evaluate<H>(node: CadNode, kernel: CadKernel<H>): MeshResult {
  const parts = extractColoredParts(node);

  // ── Multi-color: union of differently-colored branches ────────────────
  if (parts && parts.length > 1) {
    // Build all colored-part solids first — no toMesh yet so OCCT objects stay
    // alive and can be reused to build the full merged solid without rebuilding
    // any primitives from scratch.
    const solidHandles: (H | null)[] = parts.map(({ node: partNode, label }, i) => {
      try { return build(partNode, kernel); }
      catch (e) {
        // Surface which part failed instead of silently dropping it — a missing
        // body that leaves only small sub-parts visible is otherwise baffling.
        console.warn(
          `evaluate: colored part ${i + 1}${label ? ` ("${label}")` : ""} failed to build and was skipped: ${(e as Error).message}`,
        );
        return null;
      }
    });

    // Tessellate each part into a colored Three.js mesh
    const group = new THREE.Group();
    let totalTris = 0;
    for (let i = 0; i < parts.length; i++) {
      const solid = solidHandles[i];
      if (!solid) continue;
      try {
        const result = kernel.toMesh(solid);
        result.mesh.material = makeMaterial(parts[i]!.hex);
        result.mesh.userData = { partIndex: i, partHex: parts[i]!.hex, partName: parts[i]!.label ?? `Part ${i + 1}` };
        group.add(result.mesh);
        totalTris += result.triangleCount;
      } catch {
        // Skip a failed colored part rather than killing the whole render.
      }
    }

    // Build the full merged solid by unioning the existing handles — no
    // primitive rebuild.  Keep it transparent for raycasting / topology.
    const validHandles = solidHandles.filter((h): h is H => h !== null);
    let fullSolid: H | null = validHandles[0] ?? null;
    for (let i = 1; i < validHandles.length; i++) {
      if (fullSolid) fullSolid = kernel.union(fullSolid, validHandles[i]!);
    }

    let selectionMesh: MeshResult | null = null;
    if (fullSolid) {
      try { selectionMesh = kernel.toMesh(fullSolid); } catch { /* leave null */ }
    }

    // Free all accumulated OCCT geometry in one batch
    purgeKernel(kernel);

    if (!selectionMesh) {
      return { mesh: new THREE.Mesh(), colorGroup: group, triangleCount: totalTris, topologyMap: { meshId: -1, faces: [], edges: [], vertices: [], bodies: [], faceIndexBuffer: new Uint32Array(), edgeSegmentBuffer: new Uint32Array() } };
    }

    selectionMesh.mesh.material = new THREE.MeshPhongMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    return {
      mesh: selectionMesh.mesh,
      colorGroup: group,
      triangleCount: totalTris,
      topologyMap: selectionMesh.topologyMap,
    };
  }

  // ── Single-color: whole model wrapped in one color() call ─────────────
  if (parts && parts.length === 1 && parts[0]) {
    const result = kernel.toMesh(build(parts[0].node, kernel));
    result.mesh.material = makeMaterial(parts[0].hex);
    purgeKernel(kernel);
    return result;
  }

  // ── No color: default gray rendering ─────────────────────────────────
  const result = kernel.toMesh(build(node, kernel));
  purgeKernel(kernel);
  return result;
}
