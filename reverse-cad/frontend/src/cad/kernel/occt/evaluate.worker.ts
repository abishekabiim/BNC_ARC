/**
 * Evaluate worker — runs OpenCascade (OCCT) geometry evaluation on a background
 * thread so the main UI thread never freezes while building 3-D models.
 *
 * Protocol
 * --------
 *   Main → Worker  { type:"warmup" }                       – pre-load WASM
 *   Main → Worker  { type:"eval", id, node, multiBodies }  – build geometry
 *                  (+ solids: pieces kept from an imported file that the model names and this
 *                   worker has not been handed yet - see cad/imported-solids.ts)
 *   Worker → Main  { type:"ready" }                        – WASM loaded
 *   Worker → Main  { type:"result", id, geomData }         – success
 *   Worker → Main  { type:"empty",  id }                   – no shape produced
 *   Worker → Main  { type:"error",  id, message }          – build failed
 */

import type { OpenCascadeInstance, TopoDS_Shape } from "opencascade.js";
import ocFullJS from "opencascade.js/dist/opencascade.full.js";
import ocWasmUrl from "opencascade.js/dist/opencascade.full.wasm?url";
import { OcctOps } from "./ops";
import { evaluate, buildMultiBody, extractColoredParts } from "../../evaluate";
import type { CadNode, NamedBody } from "../../dsl";
import type { CadKernel } from "../types";
import type { TopologyMap } from "../../topology/types";
import type { MultiBodyResult } from "../../executor";
import { provideImportedSolid } from "../../imported-solids";
import * as THREE from "three";

// ── Serialized-geometry types (re-exported so App.tsx can import them) ────────

export interface SerializedGeom {
  positions: Float32Array;
  normals:   Float32Array;
  indices:   Uint32Array;
}

export interface SerializedPart {
  geom:      SerializedGeom;
  hex:       string;
  partIndex: number;
  partName:  string;
}

export interface GeomData {
  mainGeom:      SerializedGeom;
  /** hex color for the main mesh when there is exactly one colored body */
  mainHex?:      string;
  colorParts:    SerializedPart[] | null;
  topologyMap:   TopologyMap;
  triangleCount: number;
  /**
   * What the kernel could not do as the script asked (OcctOps.takeNotes): edges a fillet left
   * sharp, a radius it had to reduce. A model with notes is not the model that was written.
   */
  notes?:        string[];
}

export type EvalWorkerMsg =
  | { type: "warmup" }
  // `skipSelectionMesh` omits the invisible merged solid used only for
  // raycasting. Building it is an N-way boolean union that costs MORE than
  // building every coloured part combined, so a live parameter drag sets this;
  // a normal build leaves it off so picking stays exact.
  // `exactBox` also works out the solid's bounding box on its surfaces (TopologyMap.exactBox): seconds
  // on a part full of blends, so only a build that needs an exact overall size asks for it.
  | { type: "eval"; id: number; node: CadNode | null; multiBodies: NamedBody[] | null; skipSelectionMesh?: boolean;
      solids?: Array<{ key: string; bytes: Uint8Array }>; exactBox?: boolean };

export type EvalWorkerReply =
  | { type: "ready" }
  | { type: "result"; id: number; geomData: GeomData }
  // Emitted as each coloured part is built and tessellated, so the UI can show
  // real progress through a build that takes minutes rather than a bare spinner.
  | { type: "progress"; id: number; done: number; total: number }
  | { type: "empty";  id: number }
  | { type: "error";  id: number; message: string };

// ── OCCT loading ──────────────────────────────────────────────────────────────

type OcctFactory = new (cfg: { locateFile: (p: string) => string }) => Promise<OpenCascadeInstance>;

let ocPromise: Promise<OpenCascadeInstance> | null = null;
function loadOc(): Promise<OpenCascadeInstance> {
  if (!ocPromise) {
    const F = ocFullJS as unknown as OcctFactory;
    ocPromise = new F({
      locateFile: (p) => (p.endsWith(".wasm") ? ocWasmUrl : p),
    }) as unknown as Promise<OpenCascadeInstance>;
  }
  return ocPromise;
}

let cachedOps: OcctOps | null = null;
async function getOps(): Promise<OcctOps> {
  if (cachedOps) return cachedOps;
  cachedOps = new OcctOps(await loadOc());
  return cachedOps;
}

// ── Kernel adapter ────────────────────────────────────────────────────────────
// Mirrors the makeTempKernel pattern in opencascade-kernel.ts.

function makeKernel(o: OcctOps): CadKernel<TopoDS_Shape> {
  return {
    name:           "opencascade-worker",
    init:           async () => {},
    box:            (w, d, h)          => o.box(w, d, h),
    cylinder:       (h, rb, rt)        => o.cylinder(h, rb, rt),
    sphere:         (r)                => o.sphere(r),
    helix:          (c, p, t, w)       => o.helix(c, p, t, w),
    union:          (a, b)             => o.union(a, b),
    subtract:       (a, b)             => o.subtract(a, b),
    translate:      (s, x, y, z)       => o.translate(s, x, y, z),
    scale:          (s, factor)        => o.scale(s, factor),
    importedSolid:  (key)              => o.importedSolid(key),
    rotate:         (s, ax, deg)       => o.rotate(s, ax, deg),
    toMesh:         (s)                => o.toMesh(s),
    // purge() must exist here or purgeKernel() is a silent no-op inside the
    // worker -- which is where the app actually builds. Disposal then only
    // happened at the tail of the message handler, bypassing build-cache
    // invalidation and leaving the cache pointing at freed shapes.
    purge:          ()                 => o.dispose(),
    fillet:         (s, r)             => o.fillet(s, r),
    chamfer:        (s, d)             => o.chamfer(s, d),
    filletEdges:    (s, refs, r)       => o.filletEdges(s, refs, r),
    chamferEdges:   (s, refs, d)       => o.chamferEdges(s, refs, d),
    filletWithin:   (s, w, r, a)       => o.filletWithin(s, w, r, a),
    chamferWithin:  (s, w, d)          => o.chamferWithin(s, w, d),
    breakEdges:     (s, r)             => o.breakEdges(s, r),
    extrude:        (sk, dep)          => o.extrude(sk, dep),
    revolve:        (sk, ang, ax)      => o.revolve(sk, ang, ax),
    loft:           (sks, gs)          => o.loft(sks, gs),
    sweep:          (p, pa)            => o.sweep(p, pa),
    shell:          (s, t)             => o.shell(s, t),
    intersect:      (a, b)             => o.intersect(a, b),
    draft:          (s, a, d, n)       => o.draft(s, a, d, n),
    offset:         (s, dist)          => o.offset(s, dist),
    offsetAt:       (s, dist, w, at, c) => o.offsetAt(s, dist, w, at, c),
    rib:            (sk, t, h, da)     => o.rib(sk, t, h, da),
    thread:         (md, p, l, tt, lc, ro) => o.thread(md, p, l, tt, lc, ro),
    surfaceLoft:    (sks)              => o.surfaceLoft(sks),
    boundarySurface:(bs)               => o.boundarySurface(bs),
    linearPattern:  (s, n, dx, dy, dz) => o.linearPattern(s, n, dx, dy, dz),
    circularPattern:(s, n, a)          => o.circularPattern(s, n, a),
    mirror:         (s, pl)            => o.mirror(s, pl),
  };
}

// ── Geometry serialization ────────────────────────────────────────────────────

/**
 * Returns null for a mesh with no usable geometry.
 *
 * A part CAN legitimately tessellate to nothing: a boolean that removes
 * everything, a fillet that collapses the solid, or a shape whose handle is no
 * longer valid all yield a geometry with no position attribute. Reading
 * `.array` off that threw "Cannot read properties of undefined (reading
 * 'array')" — and because the throw escaped the whole message handler, ONE bad
 * part blanked the ENTIRE model rather than just itself. Callers skip a null and
 * name the part in the console so the culprit is identifiable.
 */
function serializeMesh(mesh: THREE.Mesh): SerializedGeom | null {
  const geo = mesh.geometry;
  const pos = geo.getAttribute("position") as THREE.BufferAttribute | null;
  if (!pos || pos.count === 0) return null;
  const nor = geo.getAttribute("normal") as THREE.BufferAttribute | null;
  const idx = geo.index;
  return {
    positions: new Float32Array(pos.array),
    normals:   nor ? new Float32Array(nor.array) : new Float32Array(0),
    indices:   idx ? new Uint32Array(idx.array as ArrayLike<number>) : new Uint32Array(0),
  };
}

function transferables(g: SerializedGeom): Transferable[] {
  const t: Transferable[] = [g.positions.buffer, g.normals.buffer];
  if (g.indices.length > 0) t.push(g.indices.buffer);
  return t;
}

// ── Message handler ───────────────────────────────────────────────────────────

const send = (reply: EvalWorkerReply, xfer: Transferable[] = []): void =>
  (self as unknown as Worker).postMessage(reply, xfer);

self.onmessage = async (e: MessageEvent<EvalWorkerMsg>) => {
  const msg = e.data;

  // ── Warmup ──
  if (msg.type === "warmup") {
    try {
      await getOps();
      send({ type: "ready" });
    } catch (err) {
      console.error("[evaluate-worker] warmup failed:", err);
      // Non-fatal — app will report "not ready" via timeout
    }
    return;
  }

  // ── Evaluate ──
  if (msg.type === "eval") {
    const { id, node, multiBodies, skipSelectionMesh } = msg;
    let measuring: OcctOps | null = null;
    for (const piece of msg.solids ?? []) provideImportedSolid(piece.key, piece.bytes);

    if (!node && (!multiBodies || multiBodies.length === 0)) {
      send({ type: "empty", id });
      return;
    }

    try {
      const o = await getOps();
      o.takeNotes();                 // (notes are of ONE build: whatever an abandoned one left is dropped)
      if (msg.exactBox) { o.exactBoxNext = true; measuring = o; }
      const k = makeKernel(o);

      let mainGeom:    SerializedGeom;
      let mainHex:     string | undefined;
      let colorParts:  SerializedPart[] | null = null;
      // A part that tessellated to nothing is sent as empty buffers instead of
      // aborting the message. Losing one part is recoverable; losing the whole
      // model because of it is not.
      const emptyGeom = (): SerializedGeom => ({
        positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0),
      });
      let topologyMap: TopologyMap;
      let triangleCount: number;

      if (multiBodies && multiBodies.length > 0) {
        // ── Multi-body path ──
        const mbr = buildMultiBody({ bodies: multiBodies } as MultiBodyResult, k, {
          skipSelectionMesh,
          onProgress: (done, total) => send({ type: "progress", id, done, total }),
        });
        mainGeom      = serializeMesh(mbr.merged.mesh) ?? emptyGeom();
        topologyMap   = mbr.merged.topologyMap;
        triangleCount = mbr.totalTriangleCount;
        colorParts    = mbr.bodies.map((entry, i) => ({
          geom:      serializeMesh(entry.mesh.mesh) ?? emptyGeom(),
          hex:       entry.color ?? "#888888",
          partIndex: i,
          partName:  entry.name,
        }));
      } else {
        // ── Single / colored-single-body path ──
        const result = evaluate(node!, k, {
          skipSelectionMesh,
          onProgress: (done, total) => send({ type: "progress", id, done, total }),
        });
        mainGeom      = serializeMesh(result.mesh) ?? emptyGeom();
        topologyMap   = result.topologyMap;
        triangleCount = result.triangleCount;

        if (result.colorGroup) {
          // Multi-colored single model (union of color() nodes)
          colorParts = [];
          result.colorGroup.traverse((obj) => {
            if (obj instanceof THREE.Mesh && typeof obj.userData.partIndex === "number") {
              const g = serializeMesh(obj);
              if (!g) {
                console.warn(`worker: part "${obj.userData.partName as string}" tessellated to nothing and was skipped`);
                return;
              }
              colorParts!.push({
                geom:      g,
                hex:       (obj.userData.partHex as string) || "#888888",
                partIndex: obj.userData.partIndex as number,
                partName:  (obj.userData.partName as string) || `Part ${(obj.userData.partIndex as number) + 1}`,
              });
            }
          });
          if (colorParts.length === 0) colorParts = null;
        } else {
          // No colorGroup — detect single-color wrap
          const parts = node ? extractColoredParts(node) : null;
          if (parts && parts.length === 1 && parts[0]) {
            mainHex = parts[0].hex;
          }
        }
      }

      // NOT disposed here. evaluate() purges at the HEAD of the next build,
      // which frees the previous generation and clears the build cache in one
      // place. Disposing at the tail freed every shape the cache still pointed
      // at, so the next message hit a dead handle: toMesh() returned a mesh
      // with no position attribute and serializeMesh threw "Cannot read
      // properties of undefined (reading 'array')".

      const notes = o.takeNotes();
      const geomData: GeomData = { mainGeom, mainHex, colorParts, topologyMap, triangleCount, ...(notes.length ? { notes } : {}) };
      const xfer: Transferable[] = [
        ...transferables(mainGeom),
        ...(colorParts?.flatMap((p) => transferables(p.geom)) ?? []),
      ];
      send({ type: "result", id, geomData }, xfer);

    } catch (err) {
      send({ type: "error", id, message: (err as Error).message ?? "Evaluation failed" });
    } finally {
      if (measuring) measuring.exactBoxNext = false;
    }
  }
};
