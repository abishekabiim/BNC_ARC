import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { createPortal as createDomPortal } from "react-dom";
import { Canvas, useThree, useFrame, type ThreeEvent } from "@react-three/fiber";
import {
  OrbitControls,
  GizmoHelper,
  GizmoViewcube,
  Grid,
  PerspectiveCamera,
  OrthographicCamera,
  TransformControls,
  Html,
  ContactShadows,
} from "@react-three/drei";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
// Post-processing uses three's OWN passes rather than @react-three/postprocessing:
// that package's current major targets R3F v9 / React 19 and this app is on
// R3F v8 / React 18, so adding it would mean pinning an old major. These ship
// with three itself — no new dependency, no version conflict.
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { SSAOPass } from "three/examples/jsm/postprocessing/SSAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { InspectorToolbar } from "./InspectorToolbar";
import { MeasureTool, type MeasureState } from "./MeasureTool";
import { MeasurePanel } from "./MeasurePanel";
import { HoverHighlight } from "./HoverHighlight";
import { EdgeHighlight }   from "./EdgeHighlight";
import { VertexHighlight } from "./VertexHighlight";
import { detectFloatingBodies } from "../cad/floatingBodies";
import { MODEL_UP_ROTATION } from "../cad/orientation";
import { buildBVH } from "../cad/topology/bvh-picker";
import { resolveFaceHit, resolveEdgeHit, resolveVertexHit } from "../cad/topology/picker";
import { computeWallThicknessColors, materialVerdict, type WallStats } from "../cad/wallThickness";
import { MATERIALS } from "../cad/wallThickness";
import { computeModelMetrics, type DimsTarget } from "../cad/dimensions";
import { DimensionsPanel } from "./DimensionsPanel";
import { useTopoContext } from "../store/TopoContext";
import { useSelectionContext } from "../store/SelectionContext";
import { Eye, EyeOff, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Maximize2, Move, RotateCw, CircleDot, Copy, Boxes, Trash2, Play, Pause } from "lucide-react";

/**
 * Part labels carry their material as a suffix — `roofRailAnodisedAlu`,
 * `cdoor3BeltTrimSteel` — because `pbrFromLabel` reads that suffix to pick the
 * PBR recipe. The suffix is a material instruction, not part of the part's
 * name, so it is stripped for DISPLAY only. The underlying label is untouched:
 * it still drives the material, and every callback (colour, delete, edit) keeps
 * keying off the real name.
 *
 * Tokens are stripped repeatedly from the end, so `rearSkidPlateAnodisedAlu`
 * loses `Alu` then `Anodised` and reads `rearSkidPlate`. A label that IS just a
 * material (`glass`, `body`, `lens`) is left alone — stripping it would leave
 * an empty row.
 */
const MATERIAL_SUFFIXES = [
  "PolishedStainless", "TexturedPlastic", "AnodisedAlu", "GlossBlack", "PaintedFrame",
  "Stainless", "Anodised", "Polished", "Castalu", "Acrylic", "Plastic",
  "Leather", "Chrome", "Alloy", "Enamel", "Fabric", "Rubber", "Display",
  "Vinyl", "Steel", "Glass", "Lens", "Body", "Alu",
];

export function displayPartName(raw: string): string {
  let name = raw;
  for (let changed = true; changed; ) {
    changed = false;
    for (const suffix of MATERIAL_SUFFIXES) {
      if (name.length > suffix.length && name.endsWith(suffix)) {
        name = name.slice(0, -suffix.length);
        changed = true;
        break;
      }
    }
  }
  return name.length > 0 ? name : raw;
}

// ── Public types ──────────────────────────────────────────────────────────────

export type CameraViewName =
  | "fit" | "front" | "back" | "left" | "right" | "top" | "bottom";

import { BG_HEX, type BgColor, type RenderMode } from "./viewer-constants";
import { FeatureEdgeLines, eachMaterial, edgeGeometryOf, edgeInk, edgeInkFor, pushFacesBack, setEdgeDepthPush } from "./featureEdgeLines";
import { SINGLE_BODY_PART_NAME } from "../cad/modelEdits";
export type { BgColor, RenderMode };

const BG_STORAGE_KEY = "bnc-viewport-bg";

function loadBg(): BgColor {
  try {
    const saved = localStorage.getItem(BG_STORAGE_KEY);
    if (saved === "white" || saved === "grey" || saved === "black") return saved;
  } catch { /* ignore */ }
  return "black";
}

type OrbitControlsImpl = {
  target: THREE.Vector3;
  update(): void;
  saveState(): void;
  reset(): void;
};

// ── Camera view presets ───────────────────────────────────────────────────────

export function computeViewPreset(
  view: CameraViewName,
  object: THREE.Object3D | null,
  camera: THREE.PerspectiveCamera,
): { pos: THREE.Vector3; target: THREE.Vector3; up: THREE.Vector3; near: number; far: number } {
  let center = new THREE.Vector3(0, 25, 0);
  let dist   = 300;

  if (object) {
    // The object is rendered inside the Z-up→Y-up rotation group, so fold the
    // parent transform into its world matrix before measuring its world AABB.
    object.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(object);
    if (!box.isEmpty()) {
      center = box.getCenter(new THREE.Vector3());
      const size   = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 1);
      const fovRad = (camera.fov * Math.PI) / 180;
      dist = (maxDim / 2 / Math.tan(fovRad / 2)) * 1.8;
    }
  }

  const up = new THREE.Vector3(0, 1, 0);
  let pos: THREE.Vector3;

  switch (view) {
    case "front":  pos = new THREE.Vector3(center.x, center.y, center.z + dist); break;
    case "back":   pos = new THREE.Vector3(center.x, center.y, center.z - dist); break;
    case "right":  pos = new THREE.Vector3(center.x + dist, center.y, center.z); break;
    case "left":   pos = new THREE.Vector3(center.x - dist, center.y, center.z); break;
    case "top": {
      pos = new THREE.Vector3(center.x, center.y + dist, center.z);
      up.set(0, 0, -1);
      break;
    }
    case "bottom": {
      pos = new THREE.Vector3(center.x, center.y - dist, center.z);
      up.set(0, 0, 1);
      break;
    }
    case "fit":
    default: {
      let elev = 0.55, azim = Math.PI / 4;
      // For elongated objects (vehicles, conveyors) automatically switch to a
      // side-profile angle so the main shape is recognisable instead of a
      // head-on corner. X is the long axis in Three.js world space (model X
      // stays X after the Z-up→Y-up -90° X rotation).
      if (object) {
        const sz = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
        const xDom = sz.x / Math.max(sz.y, sz.z, 1);
        if (xDom > 1.6) { azim = 0.22; elev = 0.32; } // side-quarter for vehicles
      }
      pos = new THREE.Vector3(
        center.x + dist * Math.cos(elev) * Math.sin(azim),
        center.y + dist * Math.sin(elev),
        center.z + dist * Math.cos(elev) * Math.cos(azim),
      );
      break;
    }
  }

  return { pos, target: center, up, near: dist * 0.001, far: dist * 10 };
}

// ── Inner canvas components ───────────────────────────────────────────────────

/** Callback ref: the toolbar calls the ref fn, CameraRig keeps it fresh. */
type ViewCmdRef = React.MutableRefObject<((v: CameraViewName) => void) | null>;
type OrbitCmdRef = React.MutableRefObject<((dAzDeg: number, dElDeg: number) => void) | null>;
type OrthoZoomRef = React.MutableRefObject<number>;

function CameraRig({
  mesh, colorGroup, viewCmdRef, orbitCmdRef, isOrtho, orthoZoomRef,
}: {
  mesh: THREE.Mesh | null;
  colorGroup?: THREE.Group | null;
  viewCmdRef: ViewCmdRef;
  orbitCmdRef: OrbitCmdRef;
  isOrtho: boolean;
  orthoZoomRef: OrthoZoomRef;
}) {
  const { camera, invalidate } = useThree();
  const ctrlRef = useRef<OrbitControlsImpl | null>(null);
  const hasFit  = useRef(false);

  // Bounding sphere of the active model. Drives the dynamic clip planes below
  // and the dolly limit, both of which have to scale with the model — a 5 m
  // machine and a 20 mm bracket need very different ranges.
  const boundsRef = useRef<{ center: THREE.Vector3; radius: number }>({
    center: new THREE.Vector3(),
    radius: 100,
  });
  const [maxDolly, setMaxDolly] = useState(1e6);

  useEffect(() => {
    // colorGroup FIRST. `mesh` is the merged selection solid, and on a model
    // large enough for evaluate() to skip that merge it is a real but EMPTY
    // THREE.Mesh — so `mesh ?? colorGroup` picks the empty one, its Box3 comes
    // back empty, and the camera is never fitted. The model renders perfectly
    // and sits outside the view: a blank viewport that looks like a build
    // failure. colorGroup is the visible content whenever it exists.
    const active = colorGroup ?? mesh ?? null;
    if (!active) return;
    active.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(active);
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    boundsRef.current = { center: sphere.center.clone(), radius: Math.max(sphere.radius, 1) };
    // Wide headroom so you can pull right back off the model. The clip planes
    // track the camera (below), so a big range costs no depth precision.
    setMaxDolly(Math.max(sphere.radius * 500, 50_000));
  }, [mesh, colorGroup]);

  // Re-derive the clip planes from the camera's current distance every frame.
  // computeViewPreset only sets them once, at fit time, so dollying out past
  // that `far` used to drop the whole model behind the far plane — it vanished.
  // Tracking the planes also keeps depth precision tight at every zoom level.
  useFrame(() => {
    const cam = camera as THREE.PerspectiveCamera | THREE.OrthographicCamera;
    if (!cam) return;
    const { center, radius } = boundsRef.current;
    // Measure against the model AND the orbit target: after panning, the target
    // can sit well away from the model, and whichever is nearer/further has to
    // stay inside the frustum or that thing gets clipped instead.
    const dModel  = cam.position.distanceTo(center);
    const dTarget = ctrlRef.current ? cam.position.distanceTo(ctrlRef.current.target) : dModel;
    const far  = Math.max(dModel + radius, dTarget) * 2 + 1000;
    // Depth precision is a RATIO problem, not an absolute one. A floor of
    // 0.02 against a far plane near 19000 gives far/near of ~1e6, and a
    // 24-bit buffer cannot separate mm features across that range -- flush
    // panels and seams broke into speckle as soon as you zoomed in. `far`
    // stays large when close (it tracks the model radius, not the zoom), so
    // the ratio only worsens the nearer you get. Floor `near` at a fixed
    // fraction of `far` to bound it; the logarithmic depth buffer absorbs
    // the rest and keeps sub-mm detail resolvable.
    const near = Math.max(Math.min(dModel - radius, dTarget) * 0.25, far / 1e5, 0.02);
    // Only touch the projection matrix on a meaningful change — it is not free.
    if (Math.abs(cam.near - near) > near * 0.05 || Math.abs(cam.far - far) > far * 0.05) {
      cam.near = near;
      cam.far  = far;
      cam.updateProjectionMatrix();
    }
  });

  // Incremental orbit (FreeCAD-style nav-cube arrows) — free 360° tumble.
  useEffect(() => {
    orbitCmdRef.current = (dAzDeg: number, dElDeg: number) => {
      const cam = camera as THREE.PerspectiveCamera;
      const target = ctrlRef.current ? ctrlRef.current.target.clone() : new THREE.Vector3();
      const offset = cam.position.clone().sub(target);

      // Rotate about the camera's own screen axes instead of stepping a spherical
      // angle. Spherical phi degenerates at the poles, so it has to be clamped
      // short of them — that clamp is what capped the vertical sweep. Screen-axis
      // rotation has no poles, so both axes turn a full 360° and keep going.
      cam.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();

      if (dAzDeg) {
        offset.applyAxisAngle(cam.up.clone().normalize(), THREE.MathUtils.degToRad(dAzDeg));
      }
      if (dElDeg) {
        const e = THREE.MathUtils.degToRad(dElDeg);
        offset.applyAxisAngle(right, e);
        // Carry `up` through the tumble, so passing overhead stays continuous
        // instead of snapping. This is also what stops OrbitControls' own polar
        // clamp from fighting us — it measures phi relative to camera.up.
        cam.up.applyAxisAngle(right, e).normalize();
      }

      cam.position.copy(target).add(offset);
      cam.lookAt(target);
      if (ctrlRef.current) {
        ctrlRef.current.target.copy(target);
        ctrlRef.current.update();
        ctrlRef.current.saveState();
      }
      invalidate();
    };
  }, [camera, orbitCmdRef, invalidate]);

  // Reset hasFit whenever the active object changes (mesh or colorGroup).
  useEffect(() => {
    if (mesh || colorGroup) hasFit.current = false;
  }, [mesh, colorGroup]);

  // Wire toolbar commands into CameraRig — uses mesh OR colorGroup for bounds.
  useEffect(() => {
    viewCmdRef.current = (view: CameraViewName) => {
      const cam = camera as THREE.PerspectiveCamera;
      const preset = computeViewPreset(view, colorGroup ?? mesh ?? null, cam);
      cam.up.copy(preset.up);
      cam.position.copy(preset.pos);
      cam.near = preset.near;
      cam.far  = preset.far;
      cam.updateProjectionMatrix();
      cam.lookAt(preset.target);
      if (ctrlRef.current) {
        ctrlRef.current.target.copy(preset.target);
        ctrlRef.current.update();
        ctrlRef.current.saveState();
      }
      // Sync ortho zoom when switching views
      if (isOrtho) {
        const h = window.innerHeight || 600;
        orthoZoomRef.current = h / (2 * preset.pos.distanceTo(preset.target));
      }
      invalidate();
    };
  }, [camera, mesh, colorGroup, viewCmdRef, invalidate, isOrtho, orthoZoomRef]);

  // First fit on mesh or colorGroup load.
  useEffect(() => {
    // colorGroup FIRST. `mesh` is the merged selection solid, and on a model
    // large enough for evaluate() to skip that merge it is a real but EMPTY
    // THREE.Mesh — so `mesh ?? colorGroup` picks the empty one, its Box3 comes
    // back empty, and the camera is never fitted. The model renders perfectly
    // and sits outside the view: a blank viewport that looks like a build
    // failure. colorGroup is the visible content whenever it exists.
    const active = colorGroup ?? mesh ?? null;
    if (!active || hasFit.current) return;
    hasFit.current = true;
    const cam = camera as THREE.PerspectiveCamera;
    const preset = computeViewPreset("fit", active, cam);
    cam.up.copy(preset.up);
    cam.position.copy(preset.pos);
    cam.near = preset.near;
    cam.far  = preset.far;
    cam.updateProjectionMatrix();
    cam.lookAt(preset.target);
    if (ctrlRef.current) {
      ctrlRef.current.target.copy(preset.target);
      ctrlRef.current.update();
      ctrlRef.current.saveState();
    }
    invalidate();
  }, [mesh, colorGroup, camera, invalidate]);

  return (
    <OrbitControls
      ref={ctrlRef as never}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      zoomSpeed={1.6}
      rotateSpeed={0.7}
      // Scroll zooms toward the cursor, not the orbit centre, so you can zoom
      // in and out on whatever you are actually pointing at.
      zoomToCursor
      // Full spherical coverage on drag: 360° around, and pole to pole
      // vertically so the underside is reachable.
      minPolarAngle={0}
      maxPolarAngle={Math.PI}
      minAzimuthAngle={-Infinity}
      maxAzimuthAngle={Infinity}
      minDistance={0.01}
      maxDistance={maxDolly}
    />
  );
}

/** World-space XYZ axis lines (thin colored arrows). */
function WorldAxis({ visible }: { visible: boolean }) {
  if (!visible) return null;
  const len = 200;
  const origins: [THREE.Vector3, THREE.Vector3, string][] = [
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(len, 0, 0), "#f87171"],  // X red
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, len, 0), "#4ade80"],  // Y green
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, len), "#60a5fa"],  // Z blue
  ];
  return (
    <>
      {origins.map(([from, to, color], i) => {
        const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
        const mat = new THREE.LineBasicMaterial({ color, linewidth: 2 });
        return <primitive key={i} object={new THREE.Line(geo, mat)} />;
      })}
    </>
  );
}

/**
 * Swings cabinet doors open on their hinges. Runs OUTSIDE the Animate loop:
 * opening a door is a user action, not part of the production cycle.
 *
 * Doors are grouped by the `cdoorN` token in the part label, so a panel travels
 * with its handle and latch. The hinge axis is derived from the panel geometry
 * rather than hard-coded: hinges are on each door's LEFT edge, so the axis is
 * vertical through the panel bbox min-X. That means the DSL can re-space the
 * doors without this code needing to know.
 *
 * The hinge knuckles are deliberately NOT in the group -- they are bolted to
 * the cabinet stile and stay put, which is what a real hinge does.
 */
function DoorSwing({ colorGroup, openDoors }: { colorGroup?: THREE.Group | null; openDoors: Set<number> }) {
  const { invalidate } = useThree();
  const angRef = useRef<Map<number, number>>(new Map());
  const tmpA = useRef(new THREE.Matrix4());
  const tmpB = useRef(new THREE.Matrix4());
  const groupsRef = useRef<Map<number, { meshes: THREE.Mesh[]; hx: number; hy: number; hz: number; bottom: boolean; top: boolean; thx: number; thz: number; tdir: number; sign: number }>>(new Map());

  useEffect(() => {
    const map = new Map<number, { meshes: THREE.Mesh[]; hx: number; hy: number; hz: number; bottom: boolean; top: boolean; thx: number; thz: number; tdir: number; sign: number }>();
    if (colorGroup) {
      colorGroup.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const n = ((o.userData.partName as string) ?? "").toLowerCase();
        const m = /cdoor(\d+)/.exec(n);
        if (!m) return;
        const id = parseInt(m[1]!, 10);
        let g = map.get(id);
        if (!g) { g = { meshes: [], hx: 0, hy: 0, hz: 0, bottom: false, top: false, thx: 0, thz: 0, tdir: -1, sign: -1 }; map.set(id, g); }
        g.meshes.push(o);
        // Take the axis from the PANEL only: a handle stands proud of the door,
        // so its bbox would put the hinge line in front of the cabinet.
        // The oven door is BOTTOM-hinged and swings down; cabinet doors are
        // side-hinged and swing sideways. Its leaf is named "...doorFrame..."
        // rather than "...panel...", so match both.
        if (/panel|doorframe/.test(n)) {
          o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox!;
          g.hx = bb.min.x;
          g.hy = (bb.min.y + bb.max.y) / 2;
          g.hz = bb.min.z;
          g.bottom = /ovendoor/.test(n);
          // A car tailgate is TOP-hinged: it pivots on the roof's rear edge and
          // lifts up and back. That is a rotation about the model's Y (cross-car)
          // axis, which neither of the other two modes performs. thx/thz hold the
          // panel's far-X and top-Z edges; which X edge is the hinge is settled
          // below, once the model centre is known.
          g.top = /tailgate|liftgate|bootlid|hatch/.test(n);
          g.thx = bb.max.x;
          g.thz = bb.max.z;
        }
      });

      // Which way a leaf must swing is NOT a constant. A cabinet has all its
      // doors on one face, but a car has two mirrored sides: rotating both the
      // same way sends one outward and drives the other through the cabin.
      //
      // Derive it instead. Under rotateZ(t) a point dx along the leaf moves
      // dx·sin(t) in Y, so to push the free edge AWAY from the model centre:
      //     sign(t) = sign(leaf direction in X) · sign(which side of centre)
      // Verified against both existing cases — the pizza cabinet doors and the
      // X5's left doors both still resolve to the original negative rotation.
      // GEOMETRY bounding boxes, not setFromObject. `hx`/`hy` above are read
      // straight off geometry.boundingBox, i.e. the model's own space — but the
      // meshes live inside the Z-up -> Y-up rotation group, so a world-space box
      // reports a DIFFERENT axis as "y". Mixing the two silently inverts the
      // sign and swings every door inward.
      const modelBox = new THREE.Box3();
      colorGroup.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.computeBoundingBox();
        modelBox.union(o.geometry.boundingBox!);
      });
      const modelCy = (modelBox.min.y + modelBox.max.y) / 2;
      for (const g of map.values()) {
        const gb = new THREE.Box3();
        for (const m of g.meshes) {
          m.geometry.computeBoundingBox();
          gb.union(m.geometry.boundingBox!);
        }
        const leafDirX = Math.sign((gb.min.x + gb.max.x) / 2 - g.hx) || 1;
        const sideY = Math.sign((gb.min.y + gb.max.y) / 2 - modelCy) || -1;
        g.sign = leafDirX * sideY;
        if (g.top) {
          // The hinge is the panel's INBOARD X edge — the one nearer the middle
          // of the car, where the roof is. The leaf then hangs outboard of it,
          // and that direction fixes which way the gate has to rotate to lift.
          const modelCx = (modelBox.min.x + modelBox.max.x) / 2;
          g.thx = Math.abs(g.thx - modelCx) < Math.abs(g.hx - modelCx) ? g.thx : g.hx;
          g.tdir = Math.sign((gb.min.x + gb.max.x) / 2 - g.thx) || -1;
        }
      }
    }
    groupsRef.current = map;
    const snapshot = [...map.values()].flatMap((g) => g.meshes);
    return () => {
      for (const m of snapshot) { m.matrix.identity(); m.matrixAutoUpdate = true; m.updateMatrix(); }
      angRef.current = new Map();
    };
  }, [colorGroup]);

  useFrame((_, dt) => {
    let moving = false;
    for (const [id, g] of groupsRef.current) {
      // Side-hinged: NEGATIVE about Z so the free edge swings out toward -Y, the
      // operator side. Positive would drive it into the cabinet.
      // Bottom-hinged: POSITIVE about X, which drops the head of the leaf down
      // and out — 85 degrees, short of 90 so it does not foul the plinth.
      // Side-hinged: 66 degrees, not a full 90. A car door photographed open
      // sits around 60-70 — at 90 it reads as ripped off rather than opened,
      // and a cabinet door is still plainly open at 66.
      // Top-hinged: 62 degrees about Y, which is where a real gas-strut tailgate
      // stops — past that it would fold onto the roof.
      const open = g.top ? -1.08 * g.tdir : g.bottom ? 1.48 : 1.15 * g.sign;
      const target = openDoors.has(id) ? open : 0;
      const cur = angRef.current.get(id) ?? 0;
      if (Math.abs(cur - target) < 1e-4) continue;
      const next = cur + Math.sign(target - cur) * Math.min(Math.abs(target - cur), dt * 2.4);
      angRef.current.set(id, next);
      moving = true;
      for (const m of g.meshes) {
        m.matrixAutoUpdate = false;
        if (g.top) {
          m.matrix
            .makeTranslation(g.thx, 0, g.thz)
            .multiply(tmpA.current.makeRotationY(next))
            .multiply(tmpB.current.makeTranslation(-g.thx, 0, -g.thz));
        } else if (g.bottom) {
          m.matrix
            .makeTranslation(0, g.hy, g.hz)
            .multiply(tmpA.current.makeRotationX(next))
            .multiply(tmpB.current.makeTranslation(0, -g.hy, -g.hz));
        } else {
          m.matrix
            .makeTranslation(g.hx, g.hy, 0)
            .multiply(tmpA.current.makeRotationZ(next))
            .multiply(tmpB.current.makeTranslation(-g.hx, -g.hy, 0));
        }
      }
    }
    if (moving) invalidate();
  });
  return null;
}

/**
 * Soft contact/ambient-occlusion shadow on the ground plane, auto-sized to the
 * model so it grounds it as a real object regardless of scale. Rendered in
 * scene space (y-up), outside the model's Z-up→Y-up rotation group.
 */
function GroundShadow({ mesh, colorGroup }: { mesh: THREE.Mesh | null; colorGroup?: THREE.Group | null }) {
  const scale = useMemo(() => {
    const src: THREE.Object3D | null = colorGroup ?? mesh;
    if (!src) return 0;
    const box = new THREE.Box3().setFromObject(src);
    if (box.isEmpty()) return 0;
    const size = new THREE.Vector3();
    box.getSize(size);
    const d = Math.max(size.x, size.y, size.z);
    return d > 0 ? d * 1.7 : 0;
  }, [mesh, colorGroup]);
  if (!scale) return null;
  return (
    <ContactShadows
      position={[0, 0, 0]}
      scale={scale}
      far={scale}
      blur={2.6}
      opacity={0.5}
      resolution={1024}
      color="#000000"
    />
  );
}

/**
 * Generates a neutral PBR environment (procedural RoomEnvironment — no network)
 * and assigns it as scene.environment so MeshStandardMaterial metals get real
 * reflections. Without this, metalness>0 renders nearly black.
 */
function SceneEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envTex = pmrem.fromScene(studioEnvScene(), 0.04).texture;
    scene.environment = envTex;
    return () => {
      scene.environment = null;
      envTex.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

/**
 * Studio lighting environment, built procedurally so it needs no network and no
 * bundled .hdr asset.
 *
 * `RoomEnvironment` (what this replaced) is a uniformly-lit box: it gives metals
 * *something* to reflect, but every direction reflects roughly the same value,
 * so brushed surfaces come out flat and evenly grey. A real product shot gets
 * its character from a few LARGE, BRIGHT, WELL-SEPARATED sources — that is what
 * draws the long specular streaks along a machine's panels and edges.
 *
 * So: a big key softbox high on the front-right, a dimmer cool fill on the left,
 * a bright narrow rim strip behind, and a dark floor. `RoomEnvironment` is still
 * used as the base so nothing is ever unlit; the panels are added on top.
 */
function studioEnvScene(): THREE.Scene {
  const scene = new RoomEnvironment() as unknown as THREE.Scene;
  const panel = (
    w: number, h: number,
    hex: number, intensity: number,
    pos: [number, number, number],
    lookAt: [number, number, number],
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.lookAt(new THREE.Vector3(lookAt[0], lookAt[1], lookAt[2]));
    scene.add(m);
  };
  // Intensities are deliberately MODEST. The first version ran the key at 5.0
  // and the rim at 7.0; PMREM turns those panels into ambient energy across the
  // whole sphere, which lifted every surface above the bloom threshold and
  // hazed the entire machine instead of just its lamps. An environment's job
  // here is reflections and shaping, not exposure — the directional lights do
  // the lifting.
  // Key — large, high front-right.
  panel(9, 6, 0xffffff, 2.0, [7, 8, 6], [0, 0, 0]);
  // Fill — cooler, lower, opposite side, well under the key so it shapes rather
  // than flattens.
  panel(8, 5, 0xcfe0ff, 0.7, [-8, 3, 4], [0, 0, 0]);
  // Rim — narrow and bright, behind: this is the streak that reads as polished
  // metal along a long panel edge. Narrow, so it adds little total energy.
  panel(14, 1.2, 0xffffff, 2.6, [0, 5, -9], [0, 0, 0]);
  // Dark floor so the underside of parts does not glow.
  panel(20, 20, 0x0a0b0d, 1.0, [0, -6, 0], [0, 1, 0]);
  return scene;
}

/**
 * Screen-space post-processing: ambient occlusion, then bloom.
 *
 * AO is the single biggest realism win for an assembly. `ContactShadows` only
 * darkens the ground plane under the model; it does nothing in the crevices
 * BETWEEN parts, which is exactly the cue that makes a machine read as solid
 * rather than as separate shapes floating in the same place.
 *
 * Chain is SSAOPass → UnrealBloomPass → OutputPass, with NO RenderPass in front:
 * SSAOPass renders the beauty pass itself, so adding one would render the whole
 * scene twice.
 *
 * Taking `priority = 1` on useFrame makes R3F hand over the render loop — its
 * own automatic render is skipped and this composer drives the canvas instead.
 */
function PostFx({ ao, bloom }: { ao: boolean; bloom: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const composerRef = useRef<EffectComposer | null>(null);

  // Rebuilt when the camera instance changes — switching ortho/perspective
  // swaps the camera, and SSAOPass captures it at construction.
  useEffect(() => {
    const w = Math.max(1, size.width);
    const h = Math.max(1, size.height);
    const composer = new EffectComposer(gl);
    composer.setPixelRatio(gl.getPixelRatio());
    composer.setSize(w, h);

    const ssao = new SSAOPass(scene, camera, w, h);
    // Radius is in WORLD units and models here range from a 6 mm bolt to a 7 m
    // production line, so a fixed radius would be invisible on one and a smear
    // on the other. Scaled off the camera's far plane as a stand-in for scene
    // size, then clamped to a sane band.
    const far = (camera as THREE.PerspectiveCamera).far ?? 1000;
    ssao.kernelRadius = Math.min(24, Math.max(4, far * 0.0004));
    ssao.minDistance = 0.0004;
    ssao.maxDistance = 0.12;
    ssao.enabled = ao;
    composer.addPass(ssao);

    // Threshold 1.45, not 1.15. At 1.15 the machine itself cleared the
    // threshold and the render came back milky — a veil over everything rather
    // than a glow on the lamps. Emissive parts sit at 1.5 (see evaluate.ts), so
    // 1.45 still catches them while lit steel, which now peaks near 0.9, stays
    // out. Strength dropped too: bloom should be a hint, not a haze.
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.32, 0.35, 1.45);
    bloomPass.enabled = bloom;
    composer.addPass(bloomPass);

    // Applies tone mapping + output colour space. Required: intermediate passes
    // render to linear targets, so without this the image comes out washed out.
    composer.addPass(new OutputPass());

    composerRef.current = composer;
    return () => {
      composerRef.current = null;
      composer.dispose();
    };
    // size is handled by the resize effect below so a window drag does not
    // rebuild the whole chain every frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, ao, bloom]);

  useEffect(() => {
    const c = composerRef.current;
    if (!c) return;
    c.setPixelRatio(gl.getPixelRatio());
    c.setSize(Math.max(1, size.width), Math.max(1, size.height));
  }, [gl, size]);

  useFrame(() => {
    const c = composerRef.current;
    if (c) c.render();
  }, 1);

  return null;
}

/**
 * Shared offscreen multi-view render — used by DrawingCapture (PDF export's
 * FRONT/TOP/RIGHT/ISOMETRIC set, and the report's pictures, via the live
 * Viewer scene). Renders the
 * model alone into a white offscreen scene (no grid/gizmo/axes), captures
 * each view as a PNG, then restores the caller's live scene if there is one.
 * Requires preserveDrawingBuffer on the GL context.
 */
export function captureModelViews(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  // `root` (colorGroup ?? mesh) is both drawn and measured. The separate `mesh`
  // parameter was dropped: it was only used to fit the views, and on a model
  // whose merged solid is skipped it is empty.
  root: THREE.Object3D,
  views: { label: string; v: CameraViewName }[],
): DrawingShot[] {
  // Force every part opaque + visible for the render (X-ray/hide may be on).
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
  const visSaved = meshes.map((m) => m.visible);
  const mats = new Set<THREE.Material>();
  meshes.forEach((m) => { if (m.material && !Array.isArray(m.material)) mats.add(m.material); });
  const matSaved = [...mats].map((m) => ({ m, o: m.opacity, t: m.transparent }));
  meshes.forEach((m) => { m.visible = true; });
  matSaved.forEach(({ m }) => { m.opacity = 1; m.transparent = false; m.needsUpdate = true; });

  // Offscreen scene with just the model on white.
  const tmp = new THREE.Scene();
  tmp.background = new THREE.Color("#ffffff");
  tmp.environment = scene.environment;
  const wrap = new THREE.Group();
  wrap.rotation.set(MODEL_UP_ROTATION[0], MODEL_UP_ROTATION[1], MODEL_UP_ROTATION[2]);
  const copy = root.clone(true);
  // (edges shown in the viewport are in the picture too - at full strength, like the faces)
  copy.traverse((o) => { if (o instanceof FeatureEdgeLines) o.material = edgeInk(`#${o.material.color.getHexString()}`); });
  wrap.add(copy);
  tmp.add(wrap);
  tmp.add(new THREE.AmbientLight(0xffffff, 0.8));
  const d1 = new THREE.DirectionalLight(0xffffff, 1.0); d1.position.set(200, 300, 200); tmp.add(d1);
  const d2 = new THREE.DirectionalLight(0xffffff, 0.45); d2.position.set(-150, 100, -100); tmp.add(d2);

  const cam = (camera as THREE.PerspectiveCamera).clone();
  const shots: DrawingShot[] = [];
  for (const { label, v } of views) {
    // `root` is colorGroup ?? mesh — the object actually being drawn. Measuring
    // `mesh` here would fit the views to the empty merged solid on any model
    // large enough for the merge to be skipped.
    const preset = computeViewPreset(v, root, cam);
    cam.up.copy(preset.up);
    cam.position.copy(preset.pos);
    cam.near = preset.near; cam.far = preset.far;
    cam.updateProjectionMatrix();
    cam.lookAt(preset.target);
    gl.render(tmp, cam);
    shots.push({
      label,
      dataUrl: gl.domElement.toDataURL("image/png"),
      w: gl.domElement.width,
      h: gl.domElement.height,
    });
  }

  // Restore live scene + material/visibility state.
  matSaved.forEach(({ m, o, t }) => { m.opacity = o; m.transparent = t; m.needsUpdate = true; });
  meshes.forEach((m, i) => { m.visible = visSaved[i]!; });
  gl.render(scene, camera);
  return shots;
}

const PDF_DRAWING_VIEWS: { label: string; v: CameraViewName }[] = [
  { label: "FRONT", v: "front" },
  { label: "TOP", v: "top" },
  { label: "RIGHT", v: "right" },
  { label: "ISOMETRIC", v: "fit" },
];

/** Registers a multi-view capture function (FRONT/TOP/RIGHT/ISOMETRIC) used by the 2D-drawing PDF export. */
function DrawingCapture({
  captureRef, mesh, colorGroup,
}: {
  captureRef: React.MutableRefObject<CaptureDrawingFn | null>;
  mesh: THREE.Mesh | null;
  colorGroup: THREE.Group | null | undefined;
}) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    captureRef.current = () => {
      const root = colorGroup ?? mesh;
      if (!root || !mesh) return [];
      return captureModelViews(gl, scene, camera, root, PDF_DRAWING_VIEWS);
    };
    return () => { captureRef.current = null; };
  }, [gl, scene, camera, mesh, colorGroup, captureRef]);
  return null;
}

/** Sets Line and Points raycaster thresholds so edge/vertex picking feels responsive. */
function PickingSetup() {
  const { raycaster } = useThree();
  useEffect(() => {
    if (raycaster.params.Line)   raycaster.params.Line.threshold   = 1.5;
    if (raycaster.params.Points) raycaster.params.Points.threshold = 3;
  }, [raycaster]);
  return null;
}

/**
 * Engineering dimension overlay — draws the model bounding box and three L/W/H
 * labels (mm) along its edges. Lives inside the model rotation group so it uses
 * the model's local geometry coordinates (matching the Dimensions check).
 */
function DimensionsOverlay({ mesh, visible }: { mesh: THREE.Mesh | null; visible: boolean }) {
  const helper = useMemo(() => {
    if (!mesh) return null;
    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    if (!bb || bb.isEmpty()) return null;
    const box = new THREE.Box3(bb.min.clone(), bb.max.clone());
    const h = new THREE.Box3Helper(box, new THREE.Color("#10A37E"));
    const size = new THREE.Vector3();
    bb.getSize(size);
    return { h, bb, size };
  }, [mesh]);

  useEffect(() => {
    return () => { helper?.h.geometry.dispose(); };
  }, [helper]);

  if (!visible || !helper) return null;
  const { h, bb, size } = helper;

  // Label anchors: midpoint of one edge per axis, at the near-bottom corner.
  const xMid: [number, number, number] = [(bb.min.x + bb.max.x) / 2, bb.min.y, bb.min.z];
  const yMid: [number, number, number] = [bb.max.x, (bb.min.y + bb.max.y) / 2, bb.min.z];
  const zMid: [number, number, number] = [bb.min.x, bb.min.y, (bb.min.z + bb.max.z) / 2];

  const Label = ({ pos, mm }: { pos: [number, number, number]; mm: number }) => (
    <Html position={pos} center zIndexRange={[15, 0]}>
      <div className="dim-label">{mm.toFixed(1)} mm</div>
    </Html>
  );

  return (
    <group>
      <primitive object={h} />
      <Label pos={xMid} mm={size.x} />
      <Label pos={yMid} mm={size.y} />
      <Label pos={zMid} mm={size.z} />
    </group>
  );
}

/**
 * Wall-thickness heatmap — a vertex-coloured clone of the model.
 * Green = wall matches the part's nominal, blue = thinner, red = thicker, so
 * inconsistency lights up directly on the part. Reports its stats to the parent.
 */
function WallHeatmap({
  mesh, onStats,
}: {
  mesh: THREE.Mesh | null;
  onStats: (s: WallStats | null) => void;
}) {
  const built = useMemo(() => {
    if (!mesh) return null;
    try {
      const { colors, stats } = computeWallThicknessColors(mesh.geometry);
      const geo = mesh.geometry.clone();
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geo.computeBoundingSphere();
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0 });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(mesh.position);
      m.quaternion.copy(mesh.quaternion);
      m.scale.copy(mesh.scale);
      return { m, stats };
    } catch (err) {
      console.error("[WallHeatmap] thickness computation failed:", err);
      return null;
    }
  }, [mesh]);

  useEffect(() => { onStats(built?.stats ?? null); }, [built, onStats]);
  useEffect(() => () => {
    if (built) { built.m.geometry.dispose(); (built.m.material as THREE.Material).dispose(); }
  }, [built]);

  if (!built) return null;
  return <primitive object={built.m} />;
}

/** Wireframe overlay mesh (sibling to the solid mesh). */
function WireframeOverlay({ mesh }: { mesh: THREE.Mesh | null }) {
  if (!mesh) return null;
  const wfGeo = new THREE.WireframeGeometry(mesh.geometry);
  const wfMat = new THREE.LineBasicMaterial({ color: "#7FC0AC", opacity: 0.35, transparent: true });
  const wf    = new THREE.LineSegments(wfGeo, wfMat);
  wf.position.copy(mesh.position);
  wf.rotation.copy(mesh.rotation);
  wf.scale.copy(mesh.scale);
  return <primitive object={wf} />;
}

/**
 * Applies the whole-model resize + rotate edits directly to the imported
 * mesh/colorGroup transform. Used only for CadQuery/STEP-imported models (see
 * Props.scaleAppliesDirectly) — DSL models get scale/rotation baked into
 * rebuilt geometry by the OCCT worker instead, so this must not run for them.
 *
 * Driving this from the `rotation` prop (rather than leaving it to whatever
 * the rotate gizmo's TransformControls last left the object at) is what makes
 * "Reset changes" actually work for these models: TransformControls mutates
 * the object's rotation live during a drag, but nothing declaratively put it
 * back afterward — resetting edits.rotations to identity only helps if
 * something re-applies that identity to the object, which is this effect.
 */
function ModelScale({
  mesh, colorGroup, scale, rotation,
}: {
  mesh: THREE.Mesh | null; colorGroup: THREE.Group | null | undefined; scale: number;
  rotation?: [number, number, number];
}) {
  const { invalidate } = useThree();
  useEffect(() => {
    const target = colorGroup ?? mesh;
    if (!target) return;
    target.scale.setScalar(scale);
    if (rotation) {
      const d2r = Math.PI / 180;
      target.rotation.set(rotation[0] * d2r, rotation[1] * d2r, rotation[2] * d2r);
    }
    invalidate();
  }, [mesh, colorGroup, scale, rotation, invalidate]);
  return null;
}

/**
 * Per-part rotation for a CadQuery/STEP-imported multi-part colorGroup — same
 * reasoning as ModelScale's rotation handling, but keyed by part name since
 * each part is an independent Object3D instead of one whole-model transform.
 */
function PartRotations({
  colorGroup, rotations,
}: { colorGroup: THREE.Group | null | undefined; rotations: Record<string, [number, number, number]> }) {
  const { invalidate } = useThree();
  useEffect(() => {
    if (!colorGroup) return;
    const d2r = Math.PI / 180;
    colorGroup.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const name = o.userData.partName as string | undefined;
      // Always set (defaulting to identity), not just when a rotation is
      // recorded — otherwise clearing edits.rotations on Reset leaves the
      // mesh at whatever the gizmo last dragged it to (same bug this
      // component exists to avoid — see the ModelScale doc comment).
      const [rx, ry, rz] = (name ? rotations[name] : undefined) ?? [0, 0, 0];
      o.rotation.set(rx * d2r, ry * d2r, rz * d2r);
    });
    invalidate();
  }, [colorGroup, rotations, invalidate]);
  return null;
}

/**
 * Solves a machine's drive train so its rotating parts turn the way the real
 * machine's would, instead of every "round-looking" part spinning the same way
 * at the same speed.
 *
 * Everything here rotates about the model's Y axis (the animator's convention),
 * so a part's shaft is fully described by its centre in (x, z), and its radius
 * is the larger of its x/z half-extents. From that:
 *
 *   • Parts sharing a centre share a SHAFT — a gear, its roller and the pulley
 *     on the same stub all turn together at one speed and one direction.
 *   • Two gears MESH when the distance between their centres is about the sum
 *     of their radii. Meshing gears turn in OPPOSITE directions with speeds in
 *     inverse proportion to radius (ω₁r₁ = ω₂r₂) — that is the whole of gear
 *     kinematics, and it is what makes a gear train read as driven rather than
 *     decorative.
 *   • Pulleys are coupled by a belt, which does NOT reverse: same direction,
 *     same ω∝1/r rule.
 *
 * Odd loops are dropped rather than forced. A three-roller cane mill has three
 * equal gears at mutual centre distance — as a graph that is a triangle, which
 * cannot be two-coloured, and the real machine resolves it the same way this
 * does: the top gear drives both bottom ones, so the two bottom rollers turn
 * together and the nips still pull the cane through.
 *
 * Returns an empty map when the model has no gears, rollers or pulleys, and the
 * caller falls back to the generic wheel/crank spin.
 */
const DRIVE_BASE_SPEED = 1.6;   // rad/s at the LARGEST wheel in the train
/** Centres closer than this in (x, z) are the same shaft. */
const SHAFT_TOL = 18;           // mm
/** How far |d − (r₁+r₂)| may stray from a true mesh, as a fraction of r₁+r₂. */
const MESH_TOL = 0.2;

export type DriveSpin = { pivot: THREE.Vector3; speed: number };
type DriveKind = "gear" | "roller" | "pulley";

export function solveDriveTrain(
  colorGroup: THREE.Group,
  centerOf: (o: THREE.Mesh) => THREE.Vector3,
): Map<THREE.Mesh, DriveSpin> {
  type Part = { mesh: THREE.Mesh; centre: THREE.Vector3; radius: number; kind: DriveKind; shaft: number };
  const parts: Part[] = [];
  colorGroup.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const n = ((o.userData.partName as string) ?? "").toLowerCase();
    // Guards, mounts and housings merely have the word in their name — a
    // `gearGuard` is a fixed cage, not a gear. So do the fasteners that HOLD a
    // roller: a `rollerAdjuster` is a pressure screw, and it sat close enough
    // to the top roller to be taken for a second roller meshing with it, so the
    // knobs turned with the mill. Anything that sets or clamps a roller is
    // structure, not drive.
    if (/guard|housing|cover|mount|bracket|plate|shield|frame|shaft/.test(n)) return;
    if (/adjust|knob|screw|nut|clamp|tension|lever|handle|spacer|collar/.test(n)) return;
    const kind: DriveKind | null =
      /gear|sprocket|cog/.test(n) ? "gear"
      : /roller|drum/.test(n) ? "roller"
      : /pulley|flywheel|sheave/.test(n) ? "pulley"
      : null;
    if (!kind) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox!;
    const radius = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2;
    if (radius < 1) return;
    parts.push({ mesh: o, centre: centerOf(o), radius, kind, shaft: -1 });
  });
  if (parts.length < 2) return new Map();

  // ── Shafts: cluster by (x, z) centre ────────────────────────────────────
  const shaftCentres: THREE.Vector3[] = [];
  for (const p of parts) {
    let idx = shaftCentres.findIndex((c) => Math.hypot(c.x - p.centre.x, c.z - p.centre.z) <= SHAFT_TOL);
    if (idx < 0) { shaftCentres.push(p.centre.clone()); idx = shaftCentres.length - 1; }
    p.shaft = idx;
  }
  /** Signed ω of each shaft; undefined until the train reaches it. */
  const omega = new Array<number | undefined>(shaftCentres.length).fill(undefined);
  /** Largest radius of a given kind on a shaft — what that coupling engages on. */
  const radiusOn = (shaft: number, kind: DriveKind) => {
    let r = 0;
    for (const p of parts) if (p.shaft === shaft && p.kind === kind) r = Math.max(r, p.radius);
    return r;
  };

  // ── Couplings: meshing teeth (reversing) and belts (not) ────────────────
  const links: { a: number; b: number; ra: number; rb: number; reverse: boolean }[] = [];
  for (const kind of ["gear", "roller", "pulley"] as DriveKind[]) {
    const shafts = [...new Set(parts.filter((p) => p.kind === kind).map((p) => p.shaft))];
    for (let i = 0; i < shafts.length; i++) {
      for (let j = i + 1; j < shafts.length; j++) {
        const a = shafts[i]!, b = shafts[j]!;
        const ra = radiusOn(a, kind), rb = radiusOn(b, kind);
        if (ra <= 0 || rb <= 0) continue;
        const d = Math.hypot(shaftCentres[a]!.x - shaftCentres[b]!.x, shaftCentres[a]!.z - shaftCentres[b]!.z);
        // Gears and rollers engage on contact; a belt spans any distance, so
        // pulleys are taken as belted to each other unconditionally.
        const engaged = kind === "pulley" || Math.abs(d - (ra + rb)) <= MESH_TOL * (ra + rb);
        if (engaged) links.push({ a, b, ra, rb, reverse: kind !== "pulley" });
      }
    }
  }
  if (links.length === 0) return new Map();
  // Best couplings FIRST, measured by vertical separation. This only bites when
  // an odd loop makes one link impossible, and it drops the right one: in a
  // three-roller mill the two BOTTOM rollers sit at the same height and are
  // coupled through the top one, not to each other. Taking them as a meshing
  // pair leaves the top roller turning WITH one of them, so that nip pushes the
  // cane back out instead of drawing it in.
  links.sort((l1, l2) =>
    Math.abs(shaftCentres[l2.a]!.z - shaftCentres[l2.b]!.z) -
    Math.abs(shaftCentres[l1.a]!.z - shaftCentres[l1.b]!.z));

  // ── Propagate outwards from the largest wheel ───────────────────────────
  // Seeding at the largest part puts the base speed on the slow, heavy end of
  // the train (the roller / driven pulley), so the small motor pulley comes out
  // fast — the step-down ratio the machine actually runs at.
  //
  // Grown one link at a time, always taking the BEST link that reaches
  // something new. Expanding a shaft's links all at once instead would let the
  // weakest coupling on the first shaft win before a better one was ever
  // considered, which is exactly how the two bottom rollers ended up driving
  // each other.
  const biggest = parts.reduce((m, p) => (p.radius > m.radius ? p : m), parts[0]!);
  omega[biggest.shaft] = DRIVE_BASE_SPEED;
  for (;;) {
    const link = links.find((l) => (omega[l.a] !== undefined) !== (omega[l.b] !== undefined));
    if (!link) break;
    const fromA = omega[link.a] !== undefined;
    const from = fromA ? link.a : link.b;
    const to = fromA ? link.b : link.a;
    const rFrom = fromA ? link.ra : link.rb;
    const rTo = fromA ? link.rb : link.ra;
    const w = omega[from]!;
    omega[to] = (link.reverse ? -w : w) * (rFrom / rTo);
  }

  const out = new Map<THREE.Mesh, DriveSpin>();
  for (const p of parts) {
    const w = omega[p.shaft];
    if (w === undefined) continue;
    // Pivot is the SHAFT centre, not the part's own bbox centre: a pulley with
    // an offset groove or a gear with a hub would otherwise orbit a point that
    // is not its axis.
    const c = shaftCentres[p.shaft]!;
    out.set(p.mesh, { pivot: new THREE.Vector3(c.x, p.centre.y, c.z), speed: w });
  }
  return out;
}

/**
 * Riding animation for multi-part models — the classic bicycle-in-motion:
 * the whole model rolls forward across the grid (looping), wheels spin at
 * true rolling speed (v = ω·r), the cranks/chainring turn about the bottom
 * bracket at pedaling cadence, and the pedals ORBIT the cranks while staying
 * level (pure translation along the crank circle), like a real rider's
 * pedals. Applied as per-frame matrices (T · R · T⁻¹) with matrixAutoUpdate
 * off, so the meshes' own position/rotation state — which the edit gizmos
 * own — is never touched and everything snaps back exactly on stop.
 */
function PartsAnimator({ colorGroup, enabled }: { colorGroup: THREE.Group | null; enabled: boolean }) {
  const { invalidate } = useThree();
  const entriesRef = useRef<{ mesh: THREE.Mesh; pivot: THREE.Vector3; own: THREE.Vector3; speed: number; level: boolean; shake: boolean }[]>([]);
  const clockRef = useRef(0);
  // True when the model is a stationary engine/machine (has a crankcase/cylinder
  // and no wheels) — it doesn't roll; instead it idles with a fine vibration
  // while its rotating parts (sprocket/flywheel/pulley) spin.
  const isEngineRef = useRef(false);
  /**
   * Vending machine: plays a timed DISPENSE SEQUENCE rather than spinning —
   * coin in, coin drops to the changer, can pushed off its column, can falls,
   * delivery flap swings open, can lands, flap closes, loop. Driven by parts
   * labelled `vendcoin` / `vendcan` / `flap`. Detected BEFORE the engine test,
   * because a vending machine has `motor` parts and no wheels and would
   * otherwise be classed as a running engine and vibrate on the spot.
   */
  const isVendingRef = useRef(false);
  const vendRef = useRef<{
    coin: THREE.Mesh | null;
    can: THREE.Mesh | null;
    flap: THREE.Mesh | null;
    flapPivot: THREE.Vector3;
  }>({ coin: null, can: null, flap: null, flapPivot: new THREE.Vector3() });

  /**
   * Pizza production line: the belt streams product through the stations while
   * the robot picks a baked pizza off the exit and packs it into a carton.
   * Driven by label tokens in the DSL — `flow*` on anything riding the belt,
   * `robotarm*` on the arm links, `packpizza*` on the pizza in the gripper.
   * Detected BEFORE the engine test for the same reason as the vending machine:
   * it has `motor` parts and no wheels, so it would otherwise vibrate on the spot.
   */
  const isPizzaLineRef = useRef(false);
  const pizzaRef = useRef<{
    flow: THREE.Mesh[];
    /** Base, J1, shoulder, upper arm, cable: structure, never transformed. */
    fixed: THREE.Mesh[];
    /** Pizza waiting on the pack-off bench: hidden once collected. */
    waiting: THREE.Mesh[];
    /** Elbow, forearm, wrist, wrist2 and caps: the only parts that move. */
    elbowGrp: THREE.Mesh[];
    /** Flange, paddle, jaw rail: carried by the elbow, plus a levelling wrist. */
    levelGrp: THREE.Mesh[];
    /** Gripper jaws: the level transform PLUS their own opposed open/close. */
    jawL: THREE.Mesh[];
    jawR: THREE.Mesh[];
    /** Filled carton: tray + packed pizza, travels to the sealer. */
    cartonBody: THREE.Mesh[];
    /** Carton lid: travels AND hinges shut under the press head. */
    cartonLid: THREE.Mesh[];
    /** Sealer press head, descends as the lid folds. */
    presser: THREE.Mesh[];
    /** Delivery stack, sorted low to high — one revealed per completed carton. */
    sealed: THREE.Mesh[];
    /** Pizza in the gripper — visible only while held. */
    pack: THREE.Mesh[];
    spinZ: THREE.Mesh[];
    press: THREE.Mesh[];
    /** Dough press platen: strokes down onto the ball that has just arrived. */
    platen: THREE.Mesh[];
    /** Press ram: STRETCHES from the cylinder rather than translating. */
    ram: THREE.Mesh[];
    /** The dough ball on the belt — flattened by the platen into the base. */
    ball: THREE.Mesh[];
    /** Topping-bin metering rotors: spin about their own Y axis. */
    dispenser: THREE.Mesh[];
    armPivot: THREE.Vector3;
  }>({
    flow: [], fixed: [], waiting: [], elbowGrp: [], levelGrp: [],
    jawL: [], jawR: [], cartonBody: [], cartonLid: [], presser: [], sealed: [],
    pack: [], spinZ: [], press: [], platen: [], ram: [], ball: [], dispenser: [],
    armPivot: new THREE.Vector3(),
  });

  /**
   * Roller mill (the sugarcane crusher): the machine's real job, not just its
   * moving parts. The drive train turns the rollers, and the PROCESS runs on
   * top of it — cane is fed down the tray, drawn into the nip and consumed,
   * crushed bagasse leaves down the rear chute, juice runs from the tap and the
   * jug fills. Driven by label tokens in the DSL:
   *   `millcane*`     feedstock waiting on the feed tray
   *   `millbagasse*`  crushed output on the discharge chute
   *   `milljuice*`    the stream at the tap outlet
   *   `milllevel*`    what has collected in the vessel (scales up from its base)
   * Every distance is derived from the model's own geometry — the cane travels
   * to the nip between the two nearest rollers, the bagasse away from it — so
   * the same tokens work at any size the Param sliders produce.
   */
  const isMillRef = useRef(false);
  const millRef = useRef<{
    cane: THREE.Mesh[];
    bagasse: THREE.Mesh[];
    juice: THREE.Mesh[];
    level: THREE.Mesh[];
    /** Unit vector (x, z) from the cane down the feed slope into the nip. */
    feedDir: THREE.Vector3;
    /** How far the cane slides before its leading end reaches the nip. */
    feedRun: number;
    /** Unit vector (x, z) carrying bagasse away from the mill, and its run. */
    outDir: THREE.Vector3;
    outRun: number;
    /** Bottom of the vessel contents, in model z — the level grows from here. */
    levelBase: number;
  }>({
    cane: [], bagasse: [], juice: [], level: [],
    feedDir: new THREE.Vector3(), feedRun: 0,
    outDir: new THREE.Vector3(), outRun: 0, levelBase: 0,
  });

  const WHEEL_SPEED = 1.8;   // rad/s
  const CRANK_SPEED = 0.9;   // rad/s
  const VEND_CYCLE = 7.0;    // s — full insert→dispense→reset loop
  const PIZZA_CYCLE = 9.0;   // s — full pick→pack→return loop
  const MILL_CYCLE = 6.0;    // s — one cane billet fed, crushed and discharged
  /** Cane billets per jug: the level resets when the vessel is full. */
  const MILL_FILLS = 4;
  const FLOW_PITCH = 450;    // mm — spacing of product on the belt
  /**
   * Belt speed is DERIVED, not chosen: throughput in must equal throughput out,
   * so exactly one base must reach the exit counter per pack cycle. That fixes
   * the flow period at PIZZA_CYCLE, hence 450mm / 9s = 50mm/s. At the earlier
   * 150mm/s three bases passed the counter for every one packed.
   */
  const FLOW_SPEED = FLOW_PITCH / PIZZA_CYCLE;
  /**
   * Shifts the belt phase so its wrap — the instant a base sits on the counter
   * before recycling — lands on the collect at p = 3.0 rather than p = 0.
   */
  const FLOW_PHASE_OFF = 6.0;
  /**
   * The arm TURNS to face the counter and picks straight off it — no transfer
   * shelf. Robot stays in its originally modelled position, base at (2080, 520).
   *
   * ELBOW-ONLY: no base slew at all. Only elbow / forearm / wrist / wrist2 and
   * their caps move, plus the flange and paddle they carry.
   *
   * Solved so both stations lie on one circle with no self-collision. Paddle
   * radius set by a HANDOVER requirement: the paddle's face must arrive flush
   * with the bench deck at 900, so the pizza it takes is ALREADY at the height
   * the carried one occupies - otherwise the pizza jumps onto the paddle at the
   * swap and reads as teleporting. paddle top 900 - half 8 = centre 892, so
   * radius = 1633 - 892 = 741, from the elbow at (2291, 1633):
   *   pick  (2291, 892)  polar -90.0°  — the circle's LOWEST point, straight
   *                                      down, so the chain never sweeps across
   *                                      the J1 column (x 1958..2202, z ≤ 1130)
   *   place (2676, 1000) polar -58.7°  — over the carton, clearing its 950 rim
   * 385 mm apart, a 31.3° elbow arc. Longer radii flatten the circle and collapse
   * that separation; shorter ones fold the wrist back through J1.
   */
  /** Jaw half-travel: open at +-215 from the pizza centre, closed at +-158. */
  const JAW_CLOSE = 57;/** Carton travel from the pack-off bench to the sealer, and the lid hinge. */const CARTON_RUN = 1024;const LID_PIVOT = new THREE.Vector3(2676, 742, 995);const PRESS_DROP = 528;
  /**
   * Dough press. Platen underside parks at 1130 and strokes 190 down to 940 --
   * the surface of the 16-thick base it forms on the belt at 924. The ram is a
   * 450 rod whose head stays in the cylinder at 1670. The ball is a 70 sphere
   * sitting on the belt, so it spans 924..1064.
   */
  const PLATEN_PARK = 1130;
  const PLATEN_STROKE = 190;
  const RAM_TOP = 1670;
  const RAM_LEN = 450;
  const BALL_BASE = 924;
  const BALL_TOP = 1064;
  const BASE_THK = 16;
  const PICK_EL = 0.547;
  const ELBOW_PIVOT = new THREE.Vector3(2291, 520, 1633);
  const WRIST_PIVOT = new THREE.Vector3(2572, 520, 1172);
  const PRESS_DEPTH = 20;     // mm — spreader stroke onto the sauce
  const PRESS_WINDOW = 0.15;  // fraction of a pitch either side of registration

  useEffect(() => {
    const entries: { mesh: THREE.Mesh; pivot: THREE.Vector3; own: THREE.Vector3; speed: number; level: boolean; shake: boolean }[] = [];
    if (colorGroup && enabled) {
      // Pivots MUST be in the meshes' own local (model, Z-up) space — the
      // matrix override composes in local space. A world-space bbox
      // (setFromObject) bakes in the group's Z-up→Y-up display rotation,
      // swapping the pivot's y/z and making parts orbit displaced centres.
      const centerOf = (o: THREE.Mesh) => {
        o.geometry.computeBoundingBox();
        return o.geometry.boundingBox!.getCenter(new THREE.Vector3());
      };
      let crankPivot: THREE.Vector3 | null = null;
      const axles: THREE.Vector3[] = [];
      let hasEngineBody = false;
      colorGroup.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const name = ((o.userData.partName as string) ?? "").toLowerCase();
        if (/crank/.test(name)) crankPivot = centerOf(o);
        if (/crankcase|cylinder|barrel|piston|engine|motor|sump/.test(name)) hasEngineBody = true;
        // Tires / full wheels are symmetric about the axle, so their bbox
        // centres ARE the axle positions — anchor points for everything else
        // that spins on that axle (hub, cog: their own bbox centres are
        // offset lumps and would wobble around, not spin in place).
        if (/tire|tyre|wheel/.test(name)) axles.push(centerOf(o));
      });
      // Vending machine wins over the engine test: it has `motor` parts and no
      // wheels, so it would otherwise be treated as a running engine and shake.
      let vCoin: THREE.Mesh | null = null;
      let vCan: THREE.Mesh | null = null;
      let vFlap: THREE.Mesh | null = null;
      colorGroup.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const n = ((o.userData.partName as string) ?? "").toLowerCase();
        if (/vendcoin/.test(n)) vCoin = o;
        else if (/vendcan/.test(n)) vCan = o;
        else if (/flap/.test(n)) vFlap = o;
      });
      isVendingRef.current = !!(vFlap && (vCoin || vCan));
      if (isVendingRef.current) {
        // Flap is TOP-hinged: pivot on its upper edge so the bottom swings out.
        const fp = new THREE.Vector3();
        if (vFlap) {
          const m = vFlap as THREE.Mesh;
          m.geometry.computeBoundingBox();
          const bb = m.geometry.boundingBox!;
          fp.set((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, bb.max.z);
        }
        vendRef.current = { coin: vCoin, can: vCan, flap: vFlap, flapPivot: fp };
      }

      // Pizza line: also wins over the engine test (it has `motor` parts and no
      // wheels). Needs both an arm and product on the belt to qualify.
      const pFlow: THREE.Mesh[] = [];
      const pArm: THREE.Mesh[] = [];
      const pPack: THREE.Mesh[] = [];
      const pSpin: THREE.Mesh[] = [];
      const pPress: THREE.Mesh[] = [];
      const pFixed: THREE.Mesh[] = [];
      const pWait: THREE.Mesh[] = [];
      const pJawL: THREE.Mesh[] = [];
      const pJawR: THREE.Mesh[] = [];
      const pCarton: THREE.Mesh[] = [];
      const pLid: THREE.Mesh[] = [];
      const pPresser: THREE.Mesh[] = [];
      const pSealed: THREE.Mesh[] = [];
      const pElbow: THREE.Mesh[] = [];
      const pLevel: THREE.Mesh[] = [];
      const pPlaten: THREE.Mesh[] = [];
      const pRam: THREE.Mesh[] = [];
      const pBall: THREE.Mesh[] = [];
      const pDispenser: THREE.Mesh[] = [];
     colorGroup.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const n = ((o.userData.partName as string) ?? "").toLowerCase();
        if (/packpizza/.test(n)) pPack.push(o);
        else if (/pickpizza/.test(n)) pWait.push(o);
        else if (/cartonlid/.test(n)) pLid.push(o);
        else if (/cartontray|cartonpizza/.test(n)) pCarton.push(o);
        else if (/presser/.test(n)) pPresser.push(o);
        else if (/sealedbox/.test(n)) pSealed.push(o);
        else if (/robotarm/.test(n)) {
          pArm.push(o);
          // Which joint carries this link. The J1 casting is bolted down and
          // never moves; everything above it slews with the yaw, and everything
          // from the elbow outward additionally bends.
          if (/jawl/.test(n)) pJawL.push(o);
          else if (/jawr(?!ail)/.test(n)) pJawR.push(o);
          else if (/flange|paddle|jawrail/.test(n)) pLevel.push(o);
          else if (/elbow|fore|wrist/.test(n)) pElbow.push(o);
          // Base, J1, shoulder yoke, upper arm and cable are ALL structure now —
          // with no slew, nothing above the elbow needs to move.
          else pFixed.push(o);
        }
        // The ball rides the belt like any flow part but ALSO gets squashed, so
        // it is pulled out ahead of the generic flow test that would claim it.
        else if (/flowdoughball/.test(n)) pBall.push(o);
        // put — swinging them with the door is the giveaway that it is a prop.
        else if (/binrotor/.test(n)) pDispenser.push(o);
        else if (/platen/.test(n)) pPlaten.push(o);
        else if (/pressram/.test(n)) pRam.push(o);
        else if (/^flow/.test(n)) pFlow.push(o);
        // A sauce spreader is a press, not a mixer: disc, vanes and spindle
        // stroke straight down onto the base. Only fans actually rotate.
        else if (/spreader|vane|spindle/.test(n)) pPress.push(o);
        else if (/fan/.test(n)) pSpin.push(o);
      });
      isPizzaLineRef.current = !isVendingRef.current && pArm.length > 0 && pFlow.length > 0;
      if (isPizzaLineRef.current) {
        // Yaw pivot is the robot's J1 column — the only link that doesn't swing.
        const j1 = pArm.reduce<THREE.Mesh | null>((best, m) => {
          const c = centerOf(m);
          if (!best) return m;
          return c.z < centerOf(best).z ? m : best;
        }, null);
        const pv = j1 ? centerOf(j1) : new THREE.Vector3();
        pizzaRef.current = {
          flow: pFlow, fixed: pFixed, waiting: pWait, elbowGrp: pElbow,
          levelGrp: pLevel, jawL: pJawL, jawR: pJawR,
          cartonBody: pCarton, cartonLid: pLid, presser: pPresser,sealed: pSealed.sort((a, b) => centerOf(a).z - centerOf(b).z),
          pack: pPack, spinZ: pSpin, press: pPress,
          platen: pPlaten, ram: pRam, ball: pBall, dispenser: pDispenser,
          armPivot: pv,
        };
      }

      // ── Roller mill: solve the process paths from the model's geometry ────
      // Runs before the engine test for the same reason as the vending machine
      // and the pizza line: a mill has `motor` parts and no wheels, so it would
      // otherwise be classed as a running engine and shake on the spot.
      const mCane: THREE.Mesh[] = [];
      const mBagasse: THREE.Mesh[] = [];
      const mJuice: THREE.Mesh[] = [];
      const mLevel: THREE.Mesh[] = [];
      const rollerCentres: THREE.Vector3[] = [];
      colorGroup.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const n = ((o.userData.partName as string) ?? "").toLowerCase();
        if (/millcane/.test(n)) mCane.push(o);
        else if (/millbagasse/.test(n)) mBagasse.push(o);
        else if (/milljuice/.test(n)) mJuice.push(o);
        else if (/milllevel/.test(n)) mLevel.push(o);
        // Same exclusions as the drive train: a one-piece rod spanning every
        // shaft has no single centre and would offer a false nip.
        else if (/roller|drum/.test(n) &&
                 !/guard|housing|mount|bracket|shaft|adjust|knob|screw|clamp/.test(n)) rollerCentres.push(centerOf(o));
      });
      isMillRef.current = mCane.length > 0 && rollerCentres.length >= 2;
      if (isMillRef.current) {
        // The NIP the cane is fed into is the gap between the two rollers
        // closest to where the cane is modelled — no hard-coded coordinates, so
        // this still holds after the Param sliders resize the mill.
        const caneAt = centerOf(mCane[0]!);
        const near = [...rollerCentres]
          .sort((a, b) => a.distanceToSquared(caneAt) - b.distanceToSquared(caneAt))
          .slice(0, 2);
        const nip = near.length === 2
          ? near[0]!.clone().add(near[1]!).multiplyScalar(0.5)
          : near[0]!.clone();
        const feed = new THREE.Vector3(nip.x - caneAt.x, 0, nip.z - caneAt.z);
        const feedRun = feed.length();
        const feedDir = feedRun > 1 ? feed.clone().divideScalar(feedRun) : new THREE.Vector3(-1, 0, 0);

        // Bagasse leaves the mill along the line from the nip out to where the
        // discharge part is modelled — i.e. down its chute, away from the rollers.
        // Two strips of bagasse spaced along the chute give the discharge line
        // EXACTLY — the vector between them is the chute. One strip alone can
        // only be measured from the nip, which sits above the chute mouth and
        // so points up the slope rather than down it.
        let outDir = feedDir.clone().negate();
        let outRun = feedRun;
        if (mBagasse.length >= 2) {
          const a = centerOf(mBagasse[0]!), b = centerOf(mBagasse[1]!);
          const out = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
          const len = out.length();
          if (len > 1) {
            outDir = out.clone().divideScalar(len);
            // Three pitches: the leading strip reaches the end of the chute and
            // the trailing one takes its place, with neither running off into air.
            outRun = len * 3;
          }
        } else if (mBagasse.length === 1) {
          const bagAt = centerOf(mBagasse[0]!);
          const out = new THREE.Vector3(bagAt.x - nip.x, 0, bagAt.z - nip.z);
          const len = out.length();
          if (len > 1) { outDir = out.clone().divideScalar(len); outRun = len * 1.6; }
        }
        let levelBase = 0;
        if (mLevel.length) {
          mLevel[0]!.geometry.computeBoundingBox();
          levelBase = mLevel[0]!.geometry.boundingBox!.min.z;
        }
        millRef.current = {
          cane: mCane, bagasse: mBagasse, juice: mJuice, level: mLevel,
          feedDir, feedRun, outDir, outRun, levelBase,
        };
      }

      // Stationary engine: crankcase/cylinder present and no wheels to roll on.
      isEngineRef.current =
        !isVendingRef.current && !isPizzaLineRef.current && !isMillRef.current &&
        hasEngineBody && axles.length === 0;
      // The drive train, solved once: which shaft each rotating part sits on,
      // and the signed speed that shaft turns at. Takes precedence over the
      // generic "anything round spins" rule below, so meshing gears counter-
      // rotate and a small pulley outruns the big one it is belted to.
      const drive = solveDriveTrain(colorGroup, centerOf);

      const nearestAxle = (p: THREE.Vector3): THREE.Vector3 => {
        let best = p, bestD = 250;
        for (const a of axles) {
          const d = Math.hypot(a.x - p.x, a.z - p.z);
          if (d < bestD) { best = a; bestD = d; }
        }
        return best;
      };
      colorGroup.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const name = ((o.userData.partName as string) ?? "").toLowerCase();
        const own = centerOf(o);
        // Vending machine: only the cooling fans rotate. Everything else is
        // driven by the dispense sequence in useFrame, or stays put.
        if (isVendingRef.current) {
          if (/fan/.test(name)) {
            entries.push({ mesh: o, pivot: own, own, speed: WHEEL_SPEED * 3, level: false, shake: false });
          }
          return;
        }
        // Pizza line is driven entirely by the timeline in useFrame — its
        // spinners turn about Z (vertical), not the Y axis the entries loop uses.
        if (isPizzaLineRef.current) return;
        // Mill process parts are moved by the timeline in useFrame, never spun.
        if (isMillRef.current && /millcane|millbagasse|milljuice|milllevel/.test(name)) return;
        // A solved drive train knows this part's real axis, direction and rpm.
        const driven = drive.get(o);
        if (driven) {
          entries.push({ mesh: o, pivot: driven.pivot, own, speed: driven.speed, level: false, shake: false });
          return;
        }
        // A belt or chain can't rigidly rotate — its runs would swing — so it
        // streams instead. Checked here so a mill's V-belt moves with its
        // pulleys rather than sitting dead between them.
        if (/belt/.test(name)) {
          entries.push({ mesh: o, pivot: own, own, speed: 0, level: false, shake: true });
          return;
        }
        // Jockey pulleys spin fast about their OWN centres — before the
        // derailleur exclusion and without snapping to the wheel axle.
        if (/pulley/.test(name)) {
          entries.push({ mesh: o, pivot: own, own, speed: WHEEL_SPEED * 2, level: false, shake: false });
          return;
        }
        // The derailleur cage hangs off the axle but doesn't spin.
        if (/derailleur/.test(name)) return;
        if (/wheel|tire|tyre|hub|cog|sprocket|flywheel|pulley|fan|magneto|rotor/.test(name)) {
          // Engine rotating parts have no wheel axle nearby, so nearestAxle
          // returns their own centre — they spin in place. Spin faster on an
          // engine (drivetrain rpm) than a rolling wheel.
          entries.push({ mesh: o, pivot: nearestAxle(own), own, speed: isEngineRef.current ? WHEEL_SPEED * 3 : WHEEL_SPEED, level: false, shake: false });
        } else if (/pedal/.test(name)) {
          entries.push({ mesh: o, pivot: crankPivot ?? own, own, speed: CRANK_SPEED, level: true, shake: false });
        } else if (/crank|chainring/.test(name)) {
          entries.push({ mesh: o, pivot: crankPivot ?? own, own, speed: CRANK_SPEED, level: false, shake: false });
        } else if (/chain/.test(name)) {
          // A chain loop can't rigidly rotate (its runs would swing) — a
          // rapid millimetre-scale oscillation along the run direction reads
          // as the links streaming by.
          entries.push({ mesh: o, pivot: own, own, speed: 0, level: false, shake: true });
        }
      });
    }
    entriesRef.current = entries;
    const group = colorGroup;
    const vend = vendRef.current;
    return () => {
      for (const e of entriesRef.current) {
        e.mesh.matrix.identity();
        e.mesh.matrixAutoUpdate = true;
        e.mesh.updateMatrix();
      }
      // The dispense-sequence meshes are driven directly, not via entries, so
      // they need resetting too or the coin/can stay parked mid-vend on stop.
      for (const m of [vend.coin, vend.can, vend.flap]) {
        if (!m) continue;
        m.matrix.identity();
        m.matrixAutoUpdate = true;
        m.updateMatrix();
      }
      // Same for the pizza line: its meshes are driven directly, so they need
      // resetting or the arm stays parked mid-swing and product sits off-pitch.
      const pz = pizzaRef.current;
      for (const m of [
        ...pz.flow, ...pz.fixed, ...pz.waiting, ...pz.elbowGrp,
        ...pz.levelGrp, ...pz.jawL, ...pz.jawR, ...pz.cartonBody, ...pz.cartonLid,
        ...pz.presser, ...pz.sealed, ...pz.pack, ...pz.spinZ, ...pz.press,
        // platen/ram/ball were missing here: on stop the press stayed parked
        // mid-stroke, the ram stayed stretched out of its cylinder and the
        // dough ball stayed squashed flat.
        ...pz.platen, ...pz.ram, ...pz.ball, ...pz.dispenser,
      ]) {
        m.matrix.identity();
        m.matrixAutoUpdate = true;
        m.updateMatrix();
      }
      for (const m of [...pz.pack, ...pz.waiting, ...pz.cartonBody, ...pz.cartonLid, ...pz.sealed, ...pz.ball]) m.visible = true;
      pizzaRef.current = {
        flow: [], fixed: [], waiting: [], elbowGrp: [], levelGrp: [],
        jawL: [], jawR: [], cartonBody: [], cartonLid: [], presser: [], sealed: [],
        pack: [], spinZ: [], press: [], platen: [], ram: [], ball: [], dispenser: [],
        armPivot: new THREE.Vector3(),
      };
      isPizzaLineRef.current = false;
      // Same for the mill: cane, bagasse, juice and the jug level are driven
      // directly, so without this a stopped animation leaves a half-eaten
      // billet parked in the rollers and the bagasse hanging off the chute.
      const ml = millRef.current;
      for (const m of [...ml.cane, ...ml.bagasse, ...ml.juice, ...ml.level]) {
        m.matrix.identity();
        m.matrixAutoUpdate = true;
        m.updateMatrix();
        m.visible = true;
      }
      millRef.current = {
        cane: [], bagasse: [], juice: [], level: [],
        feedDir: new THREE.Vector3(), feedRun: 0,
        outDir: new THREE.Vector3(), outRun: 0, levelBase: 0,
      };
      isMillRef.current = false;
      vendRef.current = { coin: null, can: null, flap: null, flapPivot: new THREE.Vector3() };
      isVendingRef.current = false;
      entriesRef.current = [];
      if (group) group.position.set(0, 0, 0);
    };
  }, [colorGroup, enabled, invalidate]);

  /**
   * The coin is a transient prop, not part of the machine: it should not be
   * sitting in front of the cabinet in the static model. Hide any `vendcoin`
   * part unless the animation is actually running. Kept as its own effect so it
   * applies even when `enabled` is false (the main effect skips its body then).
   */
  useEffect(() => {
    if (!colorGroup) return;
    let found: THREE.Mesh | null = null;
    colorGroup.traverse((o) => {
      if (o instanceof THREE.Mesh &&
          /vendcoin/.test(((o.userData.partName as string) ?? "").toLowerCase())) found = o;
    });
    if (!found) return;
    const coinMesh = found as THREE.Mesh;
    coinMesh.visible = !!enabled;
    invalidate();
    return () => { coinMesh.visible = false; invalidate(); };
  }, [colorGroup, enabled, invalidate]);

  /**
   * Same for the juice stream: falling liquid is only true while the mill is
   * running. Frozen mid-air in the static model it reads as a modelling error,
   * so it is hidden unless the animation is playing. The cane on the tray and
   * the juice already in the jug DO stay — they are the machine's contents, not
   * something in motion.
   */
  useEffect(() => {
    if (!colorGroup) return;
    const streams: THREE.Mesh[] = [];
    colorGroup.traverse((o) => {
      if (o instanceof THREE.Mesh &&
          /milljuice/.test(((o.userData.partName as string) ?? "").toLowerCase())) streams.push(o);
    });
    if (!streams.length) return;
    for (const m of streams) m.visible = !!enabled;
    invalidate();
    return () => { for (const m of streams) m.visible = false; invalidate(); };
  }, [colorGroup, enabled, invalidate]);

  const tmpA = useRef(new THREE.Matrix4());
  const tmpB = useRef(new THREE.Matrix4());
  const tmpVec = useRef(new THREE.Vector3());
  useFrame((_, dt) => {
    if (!enabled || !colorGroup) return;
    clockRef.current += Math.min(dt, 0.1);
    const t = clockRef.current;

    // Running engine: fine, fast idle vibration of the whole assembly.
    if (isEngineRef.current) {
      const a = 2.2;
      colorGroup.position.set(
        a * Math.sin(t * 62),
        a * 0.5 * Math.sin(t * 47 + 1.3),
        a * Math.sin(t * 71 + 0.7),
      );
    }
    // ── Vending machine dispense sequence ────────────────────────────────
    // A looping timeline in model-local (Z-up) mm: +X is out through the door,
    // +Z is up. Written as plain translations / one hinge rotation so it uses
    // the same matrix-override contract as the spin path (edit state untouched).
    if (isVendingRef.current) {
      const { coin, can, flap, flapPivot } = vendRef.current;
      const p = t % VEND_CYCLE;
      // smoothstep, so each move eases in and out instead of snapping
      const ease = (x: number) => {
        const c = Math.max(0, Math.min(1, x));
        return c * c * (3 - 2 * c);
      };
      const seg = (from: number, to: number) => ease((p - from) / (to - from));

      if (coin) {
        coin.matrixAutoUpdate = false;
        let dx = 0, dz = 0;
        if (p < 0.3)      { dx = 0; }
        else if (p < 1.3) { dx = -78 * seg(0.3, 1.3); }                       // pushed into the slot
        else              { dx = -78; dz = -340 * seg(1.3, 2.1); }            // drops to the coin changer
        coin.matrix.makeTranslation(dx, 0, dz);
      }
      if (can) {
        can.matrixAutoUpdate = false;
        // Travel stays INSIDE the cabinet: the can never passes through the
        // door skin. It ends in the delivery bin, visible once the flap opens.
        let dx = 0, dz = 0;
        if (p < 2.3)      { dx = 0; }
        else if (p < 3.0) { dx = 36 * seg(2.3, 3.0); }                        // vend motor pushes it off the column
        else if (p < 4.0) { dx = 36; dz = -277 * seg(3.0, 4.0); }             // falls down the chute
        else if (p < 4.5) { dx = 36 + 41 * seg(4.0, 4.5); dz = -277; }        // slides into the delivery bin
        else              { dx = 77; dz = -277; }                             // sits in the bin until reset
        can.matrix.makeTranslation(dx, 0, dz);
      }
      if (flap) {
        flap.matrixAutoUpdate = false;
        // Top-hinged: a NEGATIVE Y rotation swings the lower edge outward (+X).
        let ang = 0;
        if (p >= 3.5 && p < 4.0)      ang = -0.55 * seg(3.5, 4.0);
        else if (p >= 4.0 && p < 4.8) ang = -0.55;
        else if (p >= 4.8 && p < 5.4) ang = -0.55 * (1 - seg(4.8, 5.4));
        flap.matrix
          .makeTranslation(flapPivot.x, flapPivot.y, flapPivot.z)
          .multiply(tmpA.current.makeRotationY(ang))
          .multiply(tmpB.current.makeTranslation(-flapPivot.x, -flapPivot.y, -flapPivot.z));
      }
    }

    // ── Pizza line: belt flow + robot pick-and-pack ──────────────────────
    if (isPizzaLineRef.current) {
      const { flow, elbowGrp, levelGrp, jawL, jawR, cartonBody, cartonLid, presser, sealed, pack, waiting, spinZ, press, platen, ram, ball, dispenser } = pizzaRef.current;
      const ease = (x: number) => {
        const c = Math.max(0, Math.min(1, x));
        return c * c * (3 - 2 * c);
      };
      const p = t % PIZZA_CYCLE;
      const seg = (from: number, to: number) => ease((p - from) / (to - from));

      // Product streams along +X and wraps at one pitch, so each pizza slides
      // into the position its neighbour just left — reads as a continuous belt.
      const slide = ((t + FLOW_PHASE_OFF) * FLOW_SPEED) % FLOW_PITCH;
      for (const m of flow) {
        m.matrixAutoUpdate = false;
        m.matrix.makeTranslation(slide, 0, 0);
      }

      // -- Dough press: ball arrives, platen strokes, base is created. -------
      // The belt wrap is at p = 3.0, and the ball is modelled one pitch (450)
      // upstream of the platen at x -3100, so it reaches x -2650 exactly as the
      // cycle wraps. flowBase is modelled AT -2650, so at the wrap the ball
      // vanishes and the pressed base appears in the same place, on the same
      // frame. The stroke therefore has to close just before 3.0 and lift after.
      let platenA = 0;
      if (p >= 2.4 && p < 2.9) platenA = seg(2.4, 2.9);        // descend
      else if (p < 3.05) platenA = p >= 2.9 ? 1 : 0;           // dwell on the ball
      else if (p < 3.5) platenA = 1 - seg(3.05, 3.5);          // lift clear
      const platenZ = PLATEN_PARK - PLATEN_STROKE * platenA;
      for (const m of platen) {
        m.matrixAutoUpdate = false;
        m.matrix.makeTranslation(0, 0, platenZ - PLATEN_PARK);
      }
      // The ram is a piston rod: its head stays in the cylinder at RAM_TOP and
      // it EXTENDS. Translating it would pull the rod out of its own cylinder.
      const ramScale = (RAM_LEN + PLATEN_STROKE * platenA) / RAM_LEN;
      for (const m of ram) {
        m.matrixAutoUpdate = false;
        m.matrix
          .makeTranslation(0, 0, RAM_TOP)
          .multiply(tmpA.current.makeScale(1, 1, ramScale))
          .multiply(tmpB.current.makeTranslation(0, 0, -RAM_TOP));
      }
      // The ball flattens to exactly the base thickness, driven by the platen
      // face rather than by a timer -- it is squashed because the platen is
      // touching it. Only while it is under the platen: past the wrap it is a
      // fresh ball at the far end of the belt and must be round again.
      const contact = p >= 2.4 && p < 3.0 ? Math.min(BALL_TOP, platenZ) : BALL_TOP;
      const ballSquash = Math.max((contact - BALL_BASE) / (BALL_TOP - BALL_BASE),
                                  BASE_THK / (BALL_TOP - BALL_BASE));
      for (const m of ball) {
        m.matrixAutoUpdate = false;
        m.matrix
          .makeTranslation(slide, 0, BALL_BASE)
          .multiply(tmpA.current.makeScale(1, 1, ballSquash))
          .multiply(tmpB.current.makeTranslation(0, 0, -BALL_BASE));
      }
      // -- Topping-bin metering rotors -------------------------------------
      // Vaned rotors at each hopper throat, spinning about their OWN Y axis at
      // one revolution per pack cycle. With six vanes that is a vane passing
      // the throat every 1.5 s, which reads as continuous metering rather than
      // a hopper that simply leaks. Rotated about each mesh's own bbox centre,
      // so the three rotors turn in place instead of orbiting the middle bin.
      const meterAng = (t / PIZZA_CYCLE) * Math.PI * 2;
      for (const m of dispenser) {
        m.matrixAutoUpdate = false;
        m.geometry.computeBoundingBox();
        const c = m.geometry.boundingBox!.getCenter(new THREE.Vector3());
        m.matrix
          .makeTranslation(c.x, c.y, c.z)
          .multiply(tmpA.current.makeRotationY(meterAng))
          .multiply(tmpB.current.makeTranslation(-c.x, -c.y, -c.z));
      }
      // Cooling fans are the only things that rotate.
      for (const m of spinZ) {
        m.matrixAutoUpdate = false;
        m.geometry.computeBoundingBox();
        const c = m.geometry.boundingBox!.getCenter(new THREE.Vector3());
        m.matrix
          .makeTranslation(c.x, c.y, c.z)
          .multiply(tmpA.current.makeRotationZ(t * WHEEL_SPEED * 2))
          .multiply(tmpB.current.makeTranslation(-c.x, -c.y, -c.z));
      }

      // Sauce spreaders PRESS: the stations sit on the same 450 pitch as the
      // product, so a base is directly underneath exactly when the flow phase
      // wraps. Stroke down through that window and lift clear for the rest of
      // the pitch, rather than spinning in the air over nothing.
      const phase = slide / FLOW_PITCH;                 // 0..1 within one pitch
      const offReg = Math.min(phase, 1 - phase);        // 0 at registration
      const pressAmt = ease(1 - offReg / PRESS_WINDOW); // 1 when a base is under
      for (const m of press) {
        m.matrixAutoUpdate = false;
        m.matrix.makeTranslation(0, 0, -PRESS_DEPTH * pressAmt);
      }

      // Arm timeline: swing to the exit counter, dip, collect, lift, swing to
      // the carton, lower, release, lift. Yaw about the J1 column, dip along Z.
      //
      // The collect instant is deliberately p = 3.0. PIZZA_CYCLE (9s) is three
      // flow periods (450mm / 150mm·s⁻¹ = 3s), so the belt wraps at exactly
      // p = 3.0 — the moment the last base reaches the exit counter at x 1900
      // and then recycles. Arm and belt therefore stay in step: the pizza
      // leaving the counter is the one that appears in the gripper.
      const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
      let el = 0;
      let holding = false;
      // Rest IS the place pose over the carton. Cycle: reach down to the landing
      // end of the bench, collect, swing back over the carton, release.
      // Causal order matters: a base must ARRIVE before the arm goes for it.
      // The belt wraps at p = 3.0, so nothing is on the bench before then and
      // the arm stays parked. Previously it collected at 3.0 regardless, which
      // made the pizza appear in the gripper before it had been delivered.
      if (p < 3.0) {                                   // parked, bench still empty
        el = 0;
      } else if (p < 5.2) {                            // base delivered — reach for it
        el = lerp(0, PICK_EL, seg(3.0, 5.2));
      } else if (p < 5.6) {                            // settled, jaws closing
        el = PICK_EL;
      } else if (p < 7.8) {                            // lift and swing to the carton
        el = lerp(PICK_EL, 0, seg(5.6, 7.8)); holding = true;
      } else if (p < 8.2) {                            // release into the carton
        holding = p < 8.0;
      }

      // Elbow bend, plus a wrist counter-rotation so the paddle stays level —
      // a tilted paddle would tip the pizza off on the way round.
      const jointM = (pv: THREE.Vector3, ang: number) =>
        new THREE.Matrix4()
          .makeTranslation(pv.x, pv.y, pv.z)
          .multiply(tmpA.current.makeRotationY(ang))
          .multiply(tmpB.current.makeTranslation(-pv.x, -pv.y, -pv.z));
      const mEl = jointM(ELBOW_PIVOT, el);
      const mLv = mEl.clone().multiply(jointM(WRIST_PIVOT, -el));

      // Jaws: open on the way down, CLOSE on the rim to take the pizza, hold it
      // through the swing, open again to release. The grip is what makes this a
      // pick rather than the pizza simply appearing in the gripper.
      let jawShut = 0;
      if (p >= 5.2 && p < 5.6)      jawShut = JAW_CLOSE * seg(5.2, 5.6);
      else if (p >= 5.6 && p < 8.0) jawShut = JAW_CLOSE;
      else if (p >= 8.0 && p < 8.4) jawShut = JAW_CLOSE * (1 - seg(8.0, 8.4));
      const mJawL = mLv.clone().multiply(tmpA.current.makeTranslation(0, -jawShut, 0));
      const mJawR = mLv.clone().multiply(tmpA.current.makeTranslation(0, jawShut, 0));

      const apply = (list: THREE.Mesh[], m: THREE.Matrix4) => {
        for (const mesh of list) { mesh.matrixAutoUpdate = false; mesh.matrix.copy(m); }
      };
      apply(elbowGrp, mEl);
      apply(levelGrp, mLv);
      apply(jawL, mJawL);
      apply(jawR, mJawR);
      // Hand-off is timed to the JAWS closing, not to the arm arriving: the
      // bench pizza disappears exactly as the jaws grip and the carried one
      // appears — same place, same instant. The bench is EMPTY before p = 3.0
      // because the belt has not delivered yet.
      for (const m of pack) { m.visible = holding; }
      // Bounded window, NOT `!holding`: the bench holds a pizza only between the
      // belt delivering it (3.0) and the jaws taking it (5.6). Keying off
      // `!holding` made a phantom reappear from 8.0 to 9.0 — after the arm had
      // released and before the next delivery — so the line appeared to produce
      // one more pizza per cycle than it packed.
      for (const m of waiting) { m.visible = p >= 3.0 && p < 5.6; }
      apply(pack, mLv);

      // ── Carton: filled at p 8.0, then runs to the sealer, lid folds shut,
      // press head comes down, sealed carton leaves for delivery. ────────────
      let cartonX = 0, lidShut = 0, pressDrop = 0;
      let cartonShown = true;
      if (p < 1.5) {                                   // run out to the sealer
        cartonX = CARTON_RUN * seg(0.0, 1.5);
      } else if (p < 2.2) {                            // lid folds, press descends
        cartonX = CARTON_RUN;
        lidShut = (Math.PI / 2) * seg(1.5, 2.2);
        pressDrop = -PRESS_DROP * seg(1.5, 2.2);
      } else if (p < 2.6) {                            // sealed, press lifts off
        cartonX = CARTON_RUN; lidShut = Math.PI / 2;
        pressDrop = -PRESS_DROP * (1 - seg(2.2, 2.6));
      } else if (p < 2.9) {                            // carried away for delivery
        cartonShown = false;
      }
      // From 2.9 a fresh empty carton is at the bench, lid open, ready to fill.
      const mCarton = new THREE.Matrix4().makeTranslation(cartonX, 0, 0);
      const mLid = new THREE.Matrix4()
        .makeTranslation(LID_PIVOT.x + cartonX, LID_PIVOT.y, LID_PIVOT.z)
        .multiply(tmpA.current.makeRotationX(lidShut))
        .multiply(tmpB.current.makeTranslation(-LID_PIVOT.x, -LID_PIVOT.y, -LID_PIVOT.z));
      apply(cartonBody, mCarton);
      apply(cartonLid, mLid);
      apply(presser, new THREE.Matrix4().makeTranslation(0, 0, pressDrop));
      // The tray is always there; only its PIZZA waits until the arm delivers.
      for (const m of cartonBody) {
        const isPizza = /cartonpizza/.test(((m.userData.partName as string) ?? "").toLowerCase());
        m.visible = cartonShown && (!isPizza || p >= 8.0 || p < 2.6);
      }
      for (const m of cartonLid) m.visible = cartonShown;

      // Delivery stack COUNTS UP: one carton added each time a sealed one leaves
      // at p = 2.9. Wraps at 6 (pallet collected) so the tally keeps cycling.
      const done = Math.floor(t / PIZZA_CYCLE) + (p >= 2.9 ? 1 : 0);
      const stacked = done % (sealed.length + 1);
      for (let i = 0; i < sealed.length; i++) sealed[i]!.visible = i < stacked;
    }

    // ── Roller mill: feed → crush → juice → discharge ────────────────────
    // The machine's actual job. One cane billet per cycle: it slides down the
    // feed tray, its leading end is taken by the nip and the stick is drawn in
    // and consumed, juice runs from the tap while it is being crushed, the jug
    // level steps up, and the crushed bagasse leaves down the rear chute.
    if (isMillRef.current) {
      const { cane, bagasse, juice, level, feedDir, feedRun, outDir, outRun, levelBase } = millRef.current;
      const p = (t % MILL_CYCLE) / MILL_CYCLE;
      const ease = (x: number) => {
        const c = Math.max(0, Math.min(1, x));
        return c * c * (3 - 2 * c);
      };
      const seg = (from: number, to: number) => ease((p - from) / (to - from));

      // FEED (0 → 0.35): the whole stick slides down the tray until its leading
      // end meets the nip. CRUSH (0.35 → 0.85): that end stays in the nip while
      // the stick shortens — scaled along the feed direction about the nip, so
      // the cane is drawn through and eaten rather than shrinking in place.
      const eaten = p < 0.35 ? 0 : p < 0.85 ? seg(0.35, 0.85) : 1;
      // Rotating the feed direction onto +z lets one axis scale do the work.
      const ang = Math.atan2(feedDir.x, feedDir.z);
      for (const m of cane) {
        m.matrixAutoUpdate = false;
        m.visible = p < 0.85;
        m.geometry.computeBoundingBox();
        const bb = m.geometry.boundingBox!;
        const c = bb.getCenter(tmpVec.current);
        // The nip sits feedRun ahead of where the billet is modelled; the
        // billet's own leading end is half its length ahead. Feeding closes
        // only the gap between the two, so the tip stops AT the rollers
        // instead of driving half the stick out the far side.
        const nipX = c.x + feedDir.x * feedRun;
        const nipZ = c.z + feedDir.z * feedRun;
        const half = ((bb.max.x - bb.min.x) * Math.abs(feedDir.x) + (bb.max.z - bb.min.z) * Math.abs(feedDir.z)) / 2;
        const run = Math.max(0, feedRun - half);
        const fed = p < 0.35 ? run * seg(0, 0.35) : run;
        const k = Math.max(0.001, 1 - eaten);
        m.matrix
          .makeTranslation(nipX + feedDir.x * fed, 0, nipZ + feedDir.z * fed)
          .multiply(tmpA.current.makeRotationY(ang))
          .multiply(tmpB.current.makeScale(1, 1, k))
          .multiply(tmpA.current.makeRotationY(-ang))
          .multiply(tmpB.current.makeTranslation(-nipX, 0, -nipZ));
      }

      // DISCHARGE (0.45 → 1.0): crushed cane leaves down the chute and falls off.
      for (const m of bagasse) {
        m.matrixAutoUpdate = false;
        m.visible = p >= 0.45;
        const s = p < 0.45 ? 0 : outRun * seg(0.45, 1.0);
        m.matrix.makeTranslation(outDir.x * s, 0, outDir.z * s);
      }

      // Juice runs only while cane is actually in the rollers.
      for (const m of juice) m.visible = p >= 0.4 && p < 0.92;

      // The jug fills a step per billet and is emptied when full — a level that
      // only ever rose would sit brim-full for the rest of the session.
      const billet = Math.floor(t / MILL_CYCLE) % MILL_FILLS;
      const filled = Math.min(1, (billet + (p >= 0.4 ? Math.min(1, (p - 0.4) / 0.5) : 0)) / MILL_FILLS);
      for (const m of level) {
        m.matrixAutoUpdate = false;
        m.visible = filled > 0.02;
        m.matrix
          .makeTranslation(0, 0, levelBase)
          .multiply(tmpB.current.makeScale(1, 1, Math.max(0.02, filled)))
          .multiply(tmpA.current.makeTranslation(0, 0, -levelBase));
      }
    }

    if (entriesRef.current.length === 0) { invalidate(); return; }

    for (const e of entriesRef.current) {
      e.mesh.matrixAutoUpdate = false;
      const theta = t * e.speed;
      if (e.shake) {
        // Chain "streaming" illusion: millimetre oscillation along the runs.
        e.mesh.matrix.makeTranslation(3 * Math.sin(t * 30), 0, 0);
      } else if (e.level) {
        // Pedal: orbit the crank centre but stay level — its centre follows
        // the crank circle, its orientation never changes (pure translation).
        const relX = e.own.x - e.pivot.x;
        const relZ = e.own.z - e.pivot.z;
        const cos = Math.cos(theta), sin = Math.sin(theta);
        const dx = (relX * cos + relZ * sin) - relX;
        const dz = (-relX * sin + relZ * cos) - relZ;
        e.mesh.matrix.makeTranslation(dx, 0, dz);
      } else {
        e.mesh.matrix
          .makeTranslation(e.pivot.x, e.pivot.y, e.pivot.z)
          .multiply(tmpA.current.makeRotationY(theta))
          .multiply(tmpB.current.makeTranslation(-e.pivot.x, -e.pivot.y, -e.pivot.z));
      }
    }

    invalidate();
  });
  return null;
}

// ── Viewer component ──────────────────────────────────────────────────────────

export type DrawingShot = { label: string; dataUrl: string; w: number; h: number };
export type CaptureDrawingFn = () => DrawingShot[];

interface Props {
  mesh:        THREE.Mesh | null;
  colorGroup?: THREE.Group | null;
  /** Viewer registers a multi-view capture function here for PDF drawing export. */
  captureRef?: React.MutableRefObject<CaptureDrawingFn | null>;
  /** Called when user right-clicks a part and selects "Edit Part". */
  onEditPart?: (partName: string) => void;
  /** Called whenever the selected part changes (name or null). */
  onPartSelected?: (partName: string | null) => void;
  /** Name of the current model, used in the single-body edit chip label. */
  modelName?: string;
  /** Whole-model uniform scale (1 = original). */
  scale?: number;
  onScaleModel?: (factor: number) => void;
  /** Commit a part move (world-space delta in mm). */
  onMovePart?: (partName: string, delta: [number, number, number]) => void;
  /** Remove a part from the model. */
  onDeletePart?: (partName: string) => void;
  /** Set a part's own in-place scale factor (1 = original size). */
  onScalePart?: (partName: string, factor: number) => void;
  /** Current per-part scale factors, keyed by name — to initialize the scale slider. */
  partScales?: Record<string, number>;
  /** Accumulate a delta rotation (degrees, [x, y, z]) onto a part's own in-place rotation. */
  onRotatePart?: (partName: string, delta: [number, number, number]) => void;
  /**
   * Current per-part accumulated rotations, keyed by name — applied directly for
   * CadQuery/STEP-imported multi-part models (see PartRotations doc comment).
   */
  partRotations?: Record<string, [number, number, number]>;
  /** Duplicate an existing part as a new independent instance. */
  onDuplicatePart?: (partName: string) => void;
  /** Duplicate every part together as one unit — distinct from onDuplicatePart's single-part copy. */
  onDuplicateModel?: () => void;
  /** Recolor a part (hex), overriding its DSL-authored color. */
  onColorPart?: (partName: string, hex: string) => void;
  /** Current per-part color overrides, keyed by name — to initialize the color swatch. */
  partColors?: Record<string, string>;
  /** Cut a hole into a part at a clicked point, along the given snapped axis. */
  onAddHole?: (partName: string, point: [number, number, number], axis: "x" | "y" | "z", diameter: number, depth: number) => void;
  /**
   * Split a single STEP body into independently editable parts, one per
   * top-level solid. Undefined (button hidden) when not applicable — no raw
   * STEP data to explore, or the model is already split into parts.
   */
  onSeparateParts?: () => void;
  /** Merge two parts into one. */
  onAttachParts?: (a: string, b: string) => void;
  /** Revert all direct-manipulation edits. */
  onResetEdits?: () => void;
  /** True when any resize/move/attach/delete edit is active. */
  modelEdited?: boolean;
  /** Changes only on a new base model (not on edits) — drives the view reset. */
  modelKey?: number;
  /**
   * True for CadQuery/STEP-imported models, which have no parametric node tree
   * to rebuild at a new scale — `scale` must be applied as a direct Object3D
   * transform here instead. DSL models already bake scale into rebuilt geometry
   * (via the OCCT worker), so applying it again here would double-scale them.
   */
  scaleAppliesDirectly?: boolean;
  /**
   * Whole-model rotation (degrees [x, y, z]) for CadQuery/STEP-imported models
   * — applied as a direct Object3D transform under the same scaleAppliesDirectly
   * condition, and for the same reason (no parametric tree to rebuild).
   */
  rotation?: [number, number, number];
  /**
   * DOM node (rendered by RightTabs' "Edit" tab) to portal the view/render/
   * resize/parts controls into, instead of floating them over the viewport.
   * Null until that tab's panel div mounts — nothing renders until then.
   */
  editPanelTarget?: HTMLDivElement | null;
  /**
   * Reference size (mm) / mass (g) for the model on screen, sent by the ARC
   * engine after its push (POST /api/preview/target) from the dimensioned
   * drawing or its research. The Dimensions check shows it next to what the
   * geometry measures. Null when the reference gave no numbers.
   */
  dimsTarget?: DimsTarget | null;
  /**
   * The display style (top bar ▸ Display), when the app holds it: shaded with edges, shaded,
   * wireframe. Left out, the viewer keeps a style of its own, starting shaded.
   */
  renderMode?: RenderMode;
  onRenderMode?: (mode: RenderMode) => void;
  /**
   * Sheet metal ▸ Unfold is waiting for the face to unfold from: a click on the model reports the face under
   * the cursor (an ordinal of the model's topology) instead of selecting a part. Null when not picking.
   */
  facePick?: ((ordinal: number) => void) | null;
}

export function Viewer({
  mesh, colorGroup, captureRef, onEditPart, onPartSelected, modelName,
  scale = 1, onScaleModel, onMovePart, onDeletePart, onAttachParts, onResetEdits, modelEdited = false,
  modelKey = 0, scaleAppliesDirectly = false, rotation, editPanelTarget = null,
  onScalePart, partScales, onRotatePart, partRotations, onDuplicatePart, onDuplicateModel, onAddHole, onSeparateParts,
  onColorPart, partColors, dimsTarget = null,
  renderMode: renderModeHeld, onRenderMode, facePick = null,
}: Props) {
  const [renderModeOwn, setRenderModeOwn] = useState<RenderMode>("solid");
  const renderMode = renderModeHeld ?? renderModeOwn;
  const setRenderMode = useCallback((mode: RenderMode) => {
    setRenderModeOwn(mode);
    onRenderMode?.(mode);
  }, [onRenderMode]);
  const [isOrtho, setIsOrtho]         = useState(false);
  const [showGrid, setShowGrid]       = useState(true);
  const [showAxis, setShowAxis]       = useState(false);
  const [showDims, setShowDims]       = useState(false);
  const [showDimsPanel, setShowDimsPanel] = useState(false);
  // Topology edge-lines + vertex-dots overlay. Off by default — on models built
  // from many primitives it renders as dense wireframe clutter. Toggle on only
  // when edge/vertex picking is actually needed.
  const [showEdges, setShowEdges]     = useState(false);
  const [isMeasuring, setIsMeasuring]   = useState(false);
  /** Bumped to reset the tool's picks without reaching into its state. */
  const [measureNonce, setMeasureNonce] = useState(0);
  /**
   * Ctrl/⌘ held — a quick measurement without entering measure mode. While it is
   * down the snap targets (corners, edges) are shown, so it is visible what a
   * click would grab.
   */
  const [ctrlHeld, setCtrlHeld] = useState(false);
  // Snapped picks + what the pair means. Replaces a bare distance: one pick on a
  // hole already answers "how big is this", which is half of what measuring is for.
  const [measure, setMeasure] = useState<MeasureState>({ picks: [], pair: null });
  const [showFloating, setShowFloating] = useState(false);
  const [selectedPart, setSelectedPart] = useState<number | null>(null);
  /** Cabinet doors currently swung open, by their cdoorN id. */
  const [openDoors, setOpenDoors] = useState<Set<number>>(new Set());
  /** Door awaiting confirmation after a click. */
  const [doorPrompt, setDoorPrompt] = useState<{ id: number; name: string } | null>(null);
  // Row of the currently-selected part in the Parts list, so a viewport click
  // can scroll its list entry into view (with 200+ parts it's otherwise off-screen).
  const selectedRowRef = useRef<HTMLDivElement | null>(null);
  // Debounce color-picker commits: browsers fire input events continuously
  // while the user drags inside the native picker, and each commit on a
  // parametric model triggers a full OCCT rebuild — only the resting value
  // matters.
  const colorCommitTimer = useRef<number | null>(null);
  const commitPartColor = (partName: string, hex: string) => {
    if (colorCommitTimer.current !== null) window.clearTimeout(colorCommitTimer.current);
    colorCommitTimer.current = window.setTimeout(() => onColorPart?.(partName, hex), 250);
  };

  // Add-Hole mode: next click on the model places a hole at that point instead
  // of selecting/isolating the part. pendingHole holds the captured click
  // point + snapped axis while the user fills in diameter/depth in the popup.
  const [holeMode, setHoleMode] = useState(false);
  const [pendingHole, setPendingHole] = useState<{
    partName: string; point: [number, number, number]; axis: "x" | "y" | "z";
  } | null>(null);
  const [holeDiameter, setHoleDiameter] = useState(6);
  const [holeDepth, setHoleDepth] = useState(10);
  const [rotateMode, setRotateMode] = useState(false);
  const [bg, setBg]                     = useState<BgColor>(loadBg);
  const [xray, setXray]                 = useState(false);
  const [explode, setExplode]           = useState(0);
  const [hidden, setHidden]             = useState<Set<number>>(() => new Set());
  const [animatePlay, setAnimatePlay]   = useState(false);
  const [ctxMenu, setCtxMenu]           = useState<{ idx: number; x: number; y: number } | null>(null);
  const [moveMode, setMoveMode]         = useState(false);
  const [movedParts, setMovedParts]     = useState<Set<number>>(() => new Set());
  // Part name picked as the source of an "attach" — the next part clicked merges into it.
  const [attachSource, setAttachSource] = useState<string | null>(null);
  // Selected part's world position captured at gizmo drag-start, to commit the delta.
  const dragStartPos = useRef<THREE.Vector3 | null>(null);
  // Selected part's rotation (radians) captured at rotate-gizmo drag-start, to commit the delta.
  const rotateStartRot = useRef<THREE.Euler | null>(null);
  const [wallHeatmap, setWallHeatmap]   = useState(false);
  const [wallMaterial, setWallMaterial] = useState<string>("ABS");
  const [wallStats, setWallStats]       = useState<WallStats | null>(null);

  // Drop stale wall stats when the model changes; the heatmap recomputes on its own.
  useEffect(() => { setWallStats(null); }, [mesh]);
  // Clear stats when the heatmap is switched off so the solid model is shown again.
  useEffect(() => { if (!wallHeatmap) setWallStats(null); }, [wallHeatmap]);

  // The heatmap is "active" only once it has actually built (stats present). The
  // solid model is hidden ONLY then — so a failed/!built heatmap never leaves a
  // blank viewport, and the model always returns when the heatmap is turned off.
  const heatmapActive = wallHeatmap && wallStats !== null;

  const toggleHidden = useCallback((idx: number) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx); else next.add(idx);
      return next;
    });
  }, []);

  // Dismiss context menu on global click
  useEffect(() => {
    if (!ctxMenu) return;
    const dismiss = () => setCtxMenu(null);
    window.addEventListener("click", dismiss, { once: true });
    return () => window.removeEventListener("click", dismiss);
  }, [ctxMenu]);

  // The actual THREE.Mesh of the currently selected part — target for the move/rotate
  // gizmo. For an indivisible single-body model (no colorGroup) the whole mesh IS
  // "the part" — there's nothing else to pick, so it's always the implicit target.
  const selectedMesh = useMemo<THREE.Object3D | null>(() => {
    if (!colorGroup) return mesh ?? null;
    if (selectedPart === null) return null;
    let found: THREE.Object3D | null = null;
    colorGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && o.userData.partIndex === selectedPart) found = o;
    });
    return found;
  }, [colorGroup, selectedPart, mesh]);

  // Reset all manual part moves back to their modelled positions.
  const resetMoves = useCallback(() => {
    if (!colorGroup) return;
    colorGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && typeof obj.userData.partIndex === "number") {
        delete obj.userData.manualOffset;
      }
    });
    setMovedParts(new Set());
  }, [colorGroup]);

  // Persist the viewport background choice across sessions.
  useEffect(() => {
    try { localStorage.setItem(BG_STORAGE_KEY, bg); } catch { /* ignore */ }
  }, [bg]);

  const viewCmdRef:   ViewCmdRef   = useRef(null);
  const orbitCmdRef:  OrbitCmdRef  = useRef(null);
  const orthoZoomRef: OrthoZoomRef = useRef(1);

  const { topologyMap }                              = useTopoContext();
  const { hovered, selected, setHovered, setSelected } = useSelectionContext();

  // Build / rebuild BVH whenever the mesh changes
  useEffect(() => {
    if (!mesh) return;
    buildBVH(mesh.geometry);
  }, [mesh]);

  // Clear stale selection when a NEW base model loads. Keyed on modelKey (not the
  // per-render meshId) so direct-manipulation edits — move / attach / delete /
  // resize — keep the current part selected with its gizmo: a moved part stays
  // fixed and selected, ready to nudge again.
  useEffect(() => {
    setHovered(null);
    setSelected(null);
    setSelectedPart(null);
    setExplode(0);
    setHidden(new Set());
    setMoveMode(false);
    setMovedParts(new Set());
    setAttachSource(null);
    setXray(false); // a fresh model always loads solid — never inherit a prior X-ray/ghosted view
    setAnimatePlay(false);
  }, [modelKey, setHovered, setSelected]);

  // Esc cancels a pending "attach" pick.
  useEffect(() => {
    if (!attachSource) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setAttachSource(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [attachSource]);

  // Exploded view — push each part radially outward from the assembly centre.
  // explode 0 = assembled; 1 = parts pushed out by ~1.2× their offset.
  // Each part's manual move offset (userData.manualOffset, set by the move gizmo)
  // is the BASE position; explode adds on top, so manual moves are preserved.
  useEffect(() => {
    if (!colorGroup) return;
    const baseOf = (obj: THREE.Object3D): THREE.Vector3 =>
      (obj.userData.manualOffset as THREE.Vector3 | undefined)?.clone() ?? new THREE.Vector3(0, 0, 0);
    // Reset all parts to their manual base, then measure the assembly centre.
    colorGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && typeof obj.userData.partIndex === "number") {
        obj.position.copy(baseOf(obj));
      }
    });
    colorGroup.updateMatrixWorld(true);
    const center = new THREE.Box3().setFromObject(colorGroup).getCenter(new THREE.Vector3());
    if (explode > 0) {
      colorGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && typeof obj.userData.partIndex === "number") {
          const pc = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
          const dir = pc.sub(center);
          obj.position.copy(baseOf(obj).add(dir.multiplyScalar(explode * 1.2)));
        }
      });
    }
  }, [colorGroup, explode, movedParts]);

  // Per-part visibility (eye toggle in the parts panel). The whole assembly is
  // also hidden while the wall heatmap is on, so the heatmap clone shows alone.
  useEffect(() => {
    if (!colorGroup) return;
    colorGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && typeof obj.userData.partIndex === "number") {
        obj.visible = !hidden.has(obj.userData.partIndex as number) && !heatmapActive;
      }
    });
  }, [colorGroup, hidden, heatmapActive]);

  // Single-body solid: hide while the wall heatmap is active, restore otherwise.
  // (For assemblies the unified `mesh` is the invisible hit-test body, so this
  //  only affects the single-body solid render.)
  useEffect(() => {
    if (mesh && !colorGroup) mesh.visible = !heatmapActive;
  }, [mesh, colorGroup, heatmapActive]);

  // Derive parts list from colorGroup children that carry partIndex userData
  const parts = useMemo<Array<{ hex: string; name: string }> | null>(() => {
    if (!colorGroup) return null;
    const list: Array<{ hex: string; name: string }> = [];
    colorGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && typeof obj.userData.partIndex === "number") {
        const idx = obj.userData.partIndex as number;
        list[idx] = {
          hex:  (obj.userData.partHex  as string) || "#888",
          name: (obj.userData.partName as string) || `Part ${idx + 1}`,
        };
      }
    });
    return list.length > 1 ? list : null;
  }, [colorGroup]);

  // Dimensions check — measured only while its card is open. `mesh`/`colorGroup`
  // are replaced on every rebuild, and the edit-state deps re-measure after a
  // direct-manipulation edit. A whole-model scale applied as a transform
  // (STEP / CadQuery models) sits at the root, which the measurement ignores
  // on purpose, so it is handed over as a number instead.
  const dimsMetrics = useMemo(
    // (the merged solid when there is one; a pushed multi-part model has none - its parts are measured)
    () => (showDimsPanel
      ? computeModelMetrics(mesh, scaleAppliesDirectly ? scale : 1) ?? computeModelMetrics(colorGroup, scaleAppliesDirectly ? scale : 1)
      : null),
    [showDimsPanel, mesh, colorGroup, scaleAppliesDirectly, scale, modelKey, modelEdited, partScales, partRotations],
  );

  // When the part COUNT changes (delete / attach reindex the list) drop a now-stale
  // selection and any pending attach pick. A plain move keeps the count, so the
  // selection survives and the moved part stays highlighted.
  const partCount = parts?.length ?? 0;
  useEffect(() => {
    setAttachSource(null);
    setSelectedPart((p) => (p !== null && p >= partCount ? null : p));
  }, [partCount]);

  // Part opacity driven by two modes:
  //   • isolation (a part is selected) — selected solid, others nearly hidden
  //   • X-ray (no selection) — every part translucent so internals show through
  useEffect(() => {
    if (!colorGroup) return;
    colorGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && typeof obj.userData.partIndex === "number") {
        const mat = obj.material as THREE.MeshStandardMaterial;
        const idx = obj.userData.partIndex as number;
        const isIsolated = selectedPart !== null && idx === selectedPart;

        let opacity = 1.0;
        if (selectedPart !== null) {
          // While moving a part keep the rest semi-visible for spatial context,
          // instead of the near-invisible 0.08 used for plain isolation.
          opacity = isIsolated ? 1.0 : (moveMode ? 0.35 : 0.08);
        } else if (xray) {
          opacity = 0.22;                          // reveal internal components
        }

        const nextTransparent = opacity < 1.0;
        const nextDepthWrite  = opacity >= 1.0;
        const nextEmissive    = isIsolated ? 0x1a2a3a : 0x000000;

        // Only flag needsUpdate when something actually changed — recompiling
        // WebGL materials on every effect run is expensive and causes micro-hangs.
        if (
          mat.transparent !== nextTransparent ||
          Math.abs(mat.opacity - opacity) > 0.001 ||
          mat.depthWrite  !== nextDepthWrite ||
          (mat.emissive as THREE.Color).getHex() !== nextEmissive
        ) {
          mat.transparent = nextTransparent;
          mat.opacity     = opacity;
          mat.depthWrite  = nextDepthWrite;
          (mat.emissive as THREE.Color).setHex(nextEmissive);
          mat.needsUpdate = true;
        }
      }
    });
  }, [colorGroup, selectedPart, xray, moveMode]);

  // Notify parent whenever selection changes so it can show the edit overlay.
  useEffect(() => {
    if (!onPartSelected) return;
    if (selectedPart === null) { onPartSelected(null); return; }
    let name: string | null = null;
    colorGroup?.traverse((o) => {
      if (o instanceof THREE.Mesh && o.userData.partIndex === selectedPart) {
        name = (o.userData.partName as string) || `Part ${selectedPart + 1}`;
      }
    });
    onPartSelected(name);
  }, [selectedPart, colorGroup, onPartSelected]);

  // Scroll the selected part's row into view in the Parts list whenever the
  // selection changes — so clicking a part in the 3D viewport surfaces its
  // entry (and its highlight) even in a long, scrolled-away list.
  useEffect(() => {
    if (selectedPart === null) return;
    // block:"start" brings the clicked part to the TOP of the (scrollable) parts
    // list so it "comes first"; the row also carries the -sel highlight class.
    selectedRowRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [selectedPart]);

  // Model-space (DSL Z-up) point from a world-space click — undoes the
  // display-only Z-up→Y-up wrapper (<group rotation={MODEL_UP_ROTATION}>) so
  // the captured point lines up with the coordinates holeNode() expects.
  const worldPointToModelSpace = useCallback((p: THREE.Vector3): [number, number, number] => {
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(MODEL_UP_ROTATION[0], MODEL_UP_ROTATION[1], MODEL_UP_ROTATION[2]),
    ).invert();
    const local = p.clone().applyQuaternion(q);
    return [local.x, local.y, local.z];
  }, []);

  // Snap a world-space face normal to whichever cardinal axis it's closest
  // to — holeNode() only supports axis-aligned holes (see modelEdits.ts).
  const snapNormalToAxis = useCallback((worldNormal: THREE.Vector3): "x" | "y" | "z" => {
    const ax = Math.abs(worldNormal.x), ay = Math.abs(worldNormal.y), az = Math.abs(worldNormal.z);
    if (ax >= ay && ax >= az) return "x";
    if (ay >= ax && ay >= az) return "y";
    return "z";
  }, []);

  const captureHoleClick = useCallback((e: ThreeEvent<MouseEvent>, partName: string): boolean => {
    if (!holeMode) return false;
    e.stopPropagation();
    const face = e.face;
    if (!face) return true; // consumed the click, but nothing usable to place
    const worldNormal = face.normal.clone().transformDirection(e.object.matrixWorld).normalize();
    setPendingHole({
      partName,
      point: worldPointToModelSpace(e.point),
      axis: snapNormalToAxis(worldNormal),
    });
    return true;
  }, [holeMode, worldPointToModelSpace, snapNormalToAxis]);

  // Click a colored-part mesh to isolate / de-isolate it
  // Picking the face to unfold from: the face under the cursor, read off the transparent whole-model mesh that
  // carries the topology (a coloured part lying over it is the same surface).
  const pickFace = useCallback((e: ThreeEvent<MouseEvent>): boolean => {
    if (!facePick || !topologyMap) return false;
    e.stopPropagation();
    const hit = mesh ? e.intersections.find((i) => i.object === mesh) : undefined;
    const ref = resolveFaceHit(hit ? hit.faceIndex : null, topologyMap);
    if (ref) facePick(ref.ordinal);
    return true;
  }, [facePick, topologyMap, mesh]);

  const handlePartClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    if (pickFace(e)) return;
    e.stopPropagation(); // prevent transparent selection mesh from intercepting
    const mesh = e.object as THREE.Mesh;
    const idx = mesh.userData.partIndex;
    const name = typeof idx === "number" ? (mesh.userData.partName as string) || `Part ${idx + 1}` : null;
    if (name && captureHoleClick(e, name)) return;
    // A door offers its Open/Close prompt, but is ALSO selected like any other
    // part — it used to return early here, which is why door panels could not
    // be picked, inspected or sent to chat edit. Hinge hardware is excluded
    // from the prompt so clicking a knuckle does not ask to swing the leaf.
    const dm = /cdoor(\d+)/.exec((name ?? "").toLowerCase());
    if (dm && !/hinge/i.test(name ?? "")) {
      setDoorPrompt({ id: parseInt(dm[1]!, 10), name: name! });
    }
    if (typeof idx === "number") {
      setSelectedPart((prev) => (prev === idx ? null : idx));
    }
  }, [captureHoleClick, pickFace]);

  // Double-click a part to jump straight into chat edit mode.
  const handlePartDoubleClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const name = (e.object as THREE.Mesh).userData.partName as string | undefined;
    if (name && onEditPart) onEditPart(name);
  }, [onEditPart]);

  // Tracks "face:N" or "edge:N" to avoid redundant setState calls on hover.
  const lastHoverKeyRef = useRef<string>("");

  // ── Face pointer handlers ──────────────────────────────────────────────────

  const handleFacePointerMove = useCallback((e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (!topologyMap) {
      if (lastHoverKeyRef.current !== "") { lastHoverKeyRef.current = ""; setHovered(null); }
      return;
    }
    const ref = resolveFaceHit(e.faceIndex, topologyMap);
    if (!ref) {
      if (lastHoverKeyRef.current !== "") { lastHoverKeyRef.current = ""; setHovered(null); }
      return;
    }
    const key = `face:${ref.ordinal}`;
    if (lastHoverKeyRef.current === key) return;
    lastHoverKeyRef.current = key;
    setHovered(ref);
  }, [topologyMap, setHovered]);

  const handleFacePointerLeave = useCallback(() => {
    lastHoverKeyRef.current = "";
    setHovered(null);
  }, [setHovered]);

  const handleFaceClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!topologyMap) return;
    const ref = resolveFaceHit(e.faceIndex, topologyMap);
    if (!ref) return;
    setSelected(ref);
  }, [topologyMap, setSelected]);

  // Single-body (no colorGroup / no parts): clicking the mesh shows the edit chip.
  const singleBodyName = modelName || "model";
  const handleSingleBodyClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    if (pickFace(e)) return;
    if (captureHoleClick(e, SINGLE_BODY_PART_NAME)) return;
    handleFaceClick(e);
    onPartSelected?.(singleBodyName);
  }, [captureHoleClick, handleFaceClick, onPartSelected, singleBodyName, pickFace]);

  const handleSingleBodyDoubleClick = useCallback((_e: ThreeEvent<MouseEvent>) => {
    onEditPart?.(singleBodyName);
  }, [onEditPart, singleBodyName]);

  // ── Edge pointer handlers ──────────────────────────────────────────────────

  const handleEdgePointerMove = useCallback((e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (!topologyMap) {
      if (lastHoverKeyRef.current !== "") { lastHoverKeyRef.current = ""; setHovered(null); }
      return;
    }
    const ref = resolveEdgeHit(e.index, topologyMap);
    if (!ref) {
      if (lastHoverKeyRef.current !== "") { lastHoverKeyRef.current = ""; setHovered(null); }
      return;
    }
    const key = `edge:${ref.ordinal}`;
    if (lastHoverKeyRef.current === key) return;
    lastHoverKeyRef.current = key;
    setHovered(ref);
  }, [topologyMap, setHovered]);

  const handleEdgePointerLeave = useCallback(() => {
    lastHoverKeyRef.current = "";
    setHovered(null);
  }, [setHovered]);

  const handleEdgeClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!topologyMap) return;
    const ref = resolveEdgeHit(e.index, topologyMap);
    if (!ref) return;
    setSelected(ref);
  }, [topologyMap, setSelected]);

  // ── Vertex pointer handlers ────────────────────────────────────────────────

  const handleVertexPointerMove = useCallback((e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (!topologyMap) {
      if (lastHoverKeyRef.current !== "") { lastHoverKeyRef.current = ""; setHovered(null); }
      return;
    }
    const ref = resolveVertexHit(e.index, topologyMap);
    if (!ref) {
      if (lastHoverKeyRef.current !== "") { lastHoverKeyRef.current = ""; setHovered(null); }
      return;
    }
    const key = `vertex:${ref.ordinal}`;
    if (lastHoverKeyRef.current === key) return;
    lastHoverKeyRef.current = key;
    setHovered(ref);
  }, [topologyMap, setHovered]);

  const handleVertexPointerLeave = useCallback(() => {
    lastHoverKeyRef.current = "";
    setHovered(null);
  }, [setHovered]);

  const handleVertexClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (!topologyMap) return;
    const ref = resolveVertexHit(e.index, topologyMap);
    if (!ref) return;
    setSelected(ref);
  }, [topologyMap, setSelected]);

  // ── Edge geometry (LineSegments from topology polylines) ────────────────────
  // Segment ordering matches edgeSegmentBuffer: each edge's polyline contributes
  // (N-1) segments in ordinal order, so intersection.index/2 = segmentOrdinal.
  const edgeLinesObject = useMemo(() => {
    if (!topologyMap || topologyMap.edges.length === 0) return null;
    const positions: number[] = [];
    for (const edge of topologyMap.edges) {
      // A seam is where a closed surface - a cylinder, a sphere, a revolved body - is sewn to
      // itself: an edge of the topology, not of the part, and no drawing shows one. It keeps its
      // segments (their order is how a pick finds its edge) but they are given no length, so
      // nothing is drawn and nothing can be picked there.
      for (let i = 0; i < edge.polyline.length - 1; i++) {
        const p0 = edge.polyline[i];
        const p1 = edge.isSeam ? p0 : edge.polyline[i + 1];
        positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      }
    }
    if (positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: "#3a4555" }); // visible on dark bg
    const lines = new THREE.LineSegments(geo, mat);
    lines.renderOrder = 1;
    return lines;
  }, [topologyMap]);

  useEffect(() => {
    return () => { edgeLinesObject?.geometry.dispose(); };
  }, [edgeLinesObject]);

  // ── Vertex geometry (Points from topology vertices) ──────────────────────────
  // point index = vertex ordinal, so resolveVertexHit can use intersection.index directly.
  const vertexPointsObject = useMemo(() => {
    if (!topologyMap || topologyMap.vertices.length === 0) return null;
    const positions: number[] = [];
    for (const v of topologyMap.vertices) {
      positions.push(v.position.x, v.position.y, v.position.z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const mat    = new THREE.PointsMaterial({ color: "#3a4555", size: 5, sizeAttenuation: false });
    const points = new THREE.Points(geo, mat);
    points.renderOrder = 2;
    return points;
  }, [topologyMap]);

  useEffect(() => {
    return () => { vertexPointsObject?.geometry.dispose(); };
  }, [vertexPointsObject]);

  const floatingResult = useMemo(() => {
    if (!showFloating || !mesh) return null;
    return detectFloatingBodies(mesh);
  }, [showFloating, mesh]);

  // Apply render mode to mesh / colorGroup materials
  useEffect(() => {
    const target = colorGroup ?? mesh;
    if (!target) return;
    target.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material as THREE.MeshStandardMaterial;
        if (mat.transparent && mat.opacity === 0) return; // skip hit-test mesh
        mat.wireframe = renderMode === "wireframe";
      }
    });
  }, [mesh, colorGroup, renderMode]);

  // Shaded with edges: every shown mesh carries the lines of its own edges (featureEdgeLines.ts).
  // They are made the first time the style is asked for and kept, hidden, in the other styles.
  // A part that is faded - set aside while another is selected, or seen through in X-ray - has
  // its edges faded with it.
  useEffect(() => {
    const on = renderMode === "edges";
    setEdgeDepthPush(on);
    const shown: THREE.Mesh[] = [];
    if (colorGroup) {
      colorGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && typeof obj.userData.partIndex === "number") shown.push(obj);
      });
    } else if (mesh) {
      shown.push(mesh);
    }
    for (const body of shown) {
      let lines = body.children.find((c): c is FeatureEdgeLines => c instanceof FeatureEdgeLines) ?? null;
      if (!on) { if (lines) lines.visible = false; continue; }
      if (!lines) {
        const edges = edgeGeometryOf(body.geometry);
        if (!edges) continue;                      // nothing to draw: a sphere, or a mesh too large to read
        lines = new FeatureEdgeLines(edges, edgeInk(edgeInkFor(undefined)));
        body.add(lines);
      }
      eachMaterial(body.material, pushFacesBack);
      const face = (Array.isArray(body.material) ? body.material[0] : body.material) as THREE.MeshStandardMaterial | undefined;
      let strength = 1;
      if (colorGroup) {
        if (selectedPart !== null) strength = body.userData.partIndex === selectedPart ? 1 : (moveMode ? 0.35 : 0.08);
        else if (xray) strength = 0.5;
      }
      lines.material = edgeInk(edgeInkFor(face?.color), strength);
      lines.visible = true;
    }
  }, [mesh, colorGroup, renderMode, selectedPart, xray, moveMode]);

  const handleView = useCallback((v: CameraViewName) => {
    viewCmdRef.current?.(v);
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.ctrlKey || e.metaKey) setCtrlHeld(true); };
    const up = (e: KeyboardEvent) => { if (!e.ctrlKey && !e.metaKey) setCtrlHeld(false); };
    // Alt-tabbing away with the key down would otherwise leave it stuck on.
    const clear = () => setCtrlHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, []);

  /** A click is a measurement, so selection/isolation must not also fire. */
  const measuring = isMeasuring || ctrlHeld;

  const orbit = useCallback((dAz: number, dEl: number) => {
    orbitCmdRef.current?.(dAz, dEl);
  }, []);

  // View/render/resize/parts controls — portaled into the sidebar's "Edit" tab
  // (see editPanelTarget doc comment) rather than floating over the viewport.
  const editControls = (
    <>
      <InspectorToolbar
        onView={handleView}
        isOrtho={isOrtho}
        onToggleOrtho={() => setIsOrtho((v) => !v)}
        renderMode={renderMode}
        onRenderMode={setRenderMode}
        showGrid={showGrid}
        onToggleGrid={() => setShowGrid((v) => !v)}
        showAxis={showAxis}
        onToggleAxis={() => setShowAxis((v) => !v)}
        showDims={showDims}
        onToggleDims={() => setShowDims((v) => !v)}
        showDimsPanel={showDimsPanel}
        onToggleDimsPanel={() => setShowDimsPanel((v) => !v)}
        showEdges={showEdges}
        onToggleEdges={() => setShowEdges((v) => !v)}
        isMeasuring={isMeasuring}
        onToggleMeasure={() => setIsMeasuring((v) => !v)}
        showFloating={showFloating}
        onToggleFloating={() => setShowFloating((v) => !v)}
        floatingCount={floatingResult?.bodyCount ?? null}
        wallHeatmap={wallHeatmap}
        onToggleWall={() => setWallHeatmap((v) => !v)}
        hasMesh={!!mesh}
        hasModel={!!mesh || !!colorGroup}
        bg={bg}
        onSetBg={setBg}
        xray={xray}
        onToggleXray={() => setXray((v) => !v)}
        explode={explode}
        onExplodeChange={setExplode}
        hasAssembly={!!parts}
        scale={scale}
        onScaleModel={(f) => onScaleModel?.(f)}
      />

      {/* Part tools — individual pill buttons, their own card above the list */}
      {parts && (
        <div className="edit-tools-row">
          <button
            className={`parts-panel-move-toggle${moveMode ? " parts-panel-move-on" : ""}`}
            onClick={() => { setMoveMode((m) => !m); setRotateMode(false); setHoleMode(false); }}
            title={moveMode ? "Exit move mode" : "Move parts: select a part, then drag the gizmo"}
          >
            <Move size={12} /> Move
          </button>
          {onRotatePart && (
            <button
              className={`parts-panel-move-toggle${rotateMode ? " parts-panel-move-on" : ""}`}
              onClick={() => { setRotateMode((m) => !m); setMoveMode(false); setHoleMode(false); }}
              title={rotateMode ? "Exit rotate mode" : "Rotate parts: select a part, then drag the gizmo"}
            >
              <RotateCw size={12} /> Rotate
            </button>
          )}
          <button
            className={`parts-panel-move-toggle${animatePlay ? " parts-panel-move-on" : ""}`}
            onClick={() => setAnimatePlay((a) => !a)}
            title={animatePlay ? "Stop animation" : "Animate: spin wheels/drivetrain, or run a machine's operating cycle"}
          >
            {animatePlay ? <Pause size={12} /> : <Play size={12} />} {animatePlay ? "Stop" : "Animate"}
          </button>
          {onAddHole && (
            <button
              className={`parts-panel-move-toggle${holeMode ? " parts-panel-move-on" : ""}`}
              onClick={() => { if (scaleAppliesDirectly) return; setHoleMode((m) => !m); setMoveMode(false); setRotateMode(false); setPendingHole(null); }}
              disabled={scaleAppliesDirectly}
              title={
                scaleAppliesDirectly
                  ? "Add Hole needs a parametric model — not available for a CAD-code/STEP-imported result"
                  : holeMode ? "Exit add-hole mode" : "Add hole: click a face to place a hole there"
              }
            >
              <CircleDot size={12} /> Add Hole
            </button>
          )}
        </div>
      )}

      {/* Parts panel — vertical named list, right side of viewport */}
      {parts && (
        <div className="parts-panel" onClick={() => setCtxMenu(null)}>
          <div className="parts-panel-header">
            <span>Parts</span>
          </div>
          {moveMode && !attachSource && (
            <div className="parts-panel-move-hint">
              {selectedPart === null
                ? "Select a part below, then drag the arrows to move it."
                : "Drag the arrows in the viewport to move this part."}
            </div>
          )}
          {rotateMode && !attachSource && (
            <div className="parts-panel-move-hint">
              {selectedPart === null
                ? "Select a part below, then drag the gizmo to rotate it."
                : "Drag the gizmo in the viewport to rotate this part."}
            </div>
          )}
          {holeMode && (
            <div className="parts-panel-move-hint">
              Click a face on the model to place a hole there.
            </div>
          )}
          {pendingHole && (
            <div className="hole-popup" onClick={(e) => e.stopPropagation()}>
              <div className="hole-popup-title">Add hole to {pendingHole.partName}</div>
              <label className="hole-popup-row">
                Diameter (mm)
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={holeDiameter}
                  onChange={(e) => setHoleDiameter(Math.max(0.5, parseFloat(e.target.value) || 0.5))}
                />
              </label>
              <label className="hole-popup-row">
                Depth (mm)
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={holeDepth}
                  onChange={(e) => setHoleDepth(Math.max(0.5, parseFloat(e.target.value) || 0.5))}
                />
              </label>
              <div className="hole-popup-actions">
                <button className="btn" onClick={() => setPendingHole(null)}>Cancel</button>
                <button
                  className="btn primary"
                  onClick={() => {
                    onAddHole?.(pendingHole.partName, pendingHole.point, pendingHole.axis, holeDiameter, holeDepth);
                    setPendingHole(null);
                  }}
                >
                  Add hole
                </button>
              </div>
            </div>
          )}
          {doorPrompt && (
            <div className="hole-popup" onClick={(e) => e.stopPropagation()}>
              <div className="hole-popup-title">
                {openDoors.has(doorPrompt.id) ? "Close" : "Open"} door {doorPrompt.id}?
              </div>
              <div className="hole-popup-actions">
                <button className="btn" onClick={() => setDoorPrompt(null)}>Cancel</button>
                <button
                  className="btn primary"
                  onClick={() => {
                    setOpenDoors((prev) => {
                      const next = new Set(prev);
                      if (next.has(doorPrompt.id)) next.delete(doorPrompt.id);
                      else next.add(doorPrompt.id);
                      return next;
                    });
                    setDoorPrompt(null);
                  }}
                >
                  {openDoors.has(doorPrompt.id) ? "Close" : "Open"}
                </button>
              </div>
            </div>
          )}
          {attachSource && (
            <div className="parts-panel-move-hint parts-panel-attach-hint">
              Attaching <b>{attachSource}</b> — click another part to merge them. Esc to cancel.
            </div>
          )}
          {selectedPart !== null && onScalePart && parts[selectedPart] && (
            <div className="parts-panel-scale-row">
              <span className="parts-panel-scale-label">
                Scale: {(partScales?.[parts[selectedPart]!.name] ?? 1).toFixed(2)}×
              </span>
              <input
                type="range"
                min={0.2}
                max={3}
                step={0.05}
                value={partScales?.[parts[selectedPart]!.name] ?? 1}
                onChange={(e) => onScalePart(parts[selectedPart]!.name, parseFloat(e.target.value))}
                className="parts-panel-scale-slider"
              />
            </div>
          )}
          {parts
            // Render the selected part FIRST (it "comes up" to the top of the
            // list); every other row keeps its original order. `i` stays the
            // part's true index (partIndex) so selection/hide/colour are correct.
            .map((part, idx) => ({ part, idx }))
            .sort((a, b) => (b.idx === selectedPart ? 1 : 0) - (a.idx === selectedPart ? 1 : 0))
            .map(({ part, idx: i }) => (
            <div
              key={i}
              ref={selectedPart === i ? selectedRowRef : null}
              className={`parts-panel-row${selectedPart === i ? " parts-panel-row-sel" : ""}${hidden.has(i) ? " parts-panel-row-hidden" : ""}${attachSource && attachSource !== part.name ? " parts-panel-row-attach" : ""}`}
              onContextMenu={(e) => {
                e.preventDefault();
                setCtxMenu({ idx: i, x: e.clientX, y: e.clientY });
              }}
            >
              <button
                className="parts-panel-main"
                onClick={() => {
                  if (attachSource) {
                    // Attach mode: clicking a different part merges into the source.
                    if (attachSource !== part.name) onAttachParts?.(attachSource, part.name);
                    setAttachSource(null);
                    return;
                  }
                  setSelectedPart((p) => (p === i ? null : i));
                }}
                title={
                  attachSource
                    ? `Merge ${part.name} into ${attachSource}`
                    : selectedPart === i ? "Click to show all" : "Click to isolate"
                }
              >
                <span className="parts-panel-dot" style={{ background: part.hex }} />
                <span className="parts-panel-name" title={part.name}>{displayPartName(part.name)}</span>
              </button>
              {onColorPart && (
                <input
                  type="color"
                  className="parts-panel-color"
                  defaultValue={partColors?.[part.name] ?? part.hex ?? "#888888"}
                  onChange={(e) => commitPartColor(part.name, e.target.value)}
                  title={`Change ${part.name} color`}
                  aria-label={`Change ${part.name} color`}
                  style={{ width: 18, height: 18, padding: 0, border: "none", background: "transparent", cursor: "pointer", flexShrink: 0 }}
                />
              )}
              <button
                className="parts-panel-eye"
                onClick={() => toggleHidden(i)}
                title={hidden.has(i) ? "Show part" : "Hide part"}
                aria-label={hidden.has(i) ? "Show part" : "Hide part"}
              >
                {hidden.has(i) ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
              {onDeletePart && parts.length > 1 && (
                <button
                  className="parts-panel-eye"
                  onClick={() => onDeletePart(part.name)}
                  title={`Remove ${part.name} from the model`}
                  aria-label={`Remove ${part.name} from the model`}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
          {(selectedPart !== null || hidden.size > 0) && (
            <button
              className="parts-panel-showall"
              onClick={() => { setSelectedPart(null); setHidden(new Set()); }}
            >
              Show all
            </button>
          )}
          {onDuplicateModel && (
            <button
              className="parts-panel-showall"
              onClick={onDuplicateModel}
              title="Duplicate every part together as one unit — for a single part, right-click it and choose Duplicate part instead"
            >
              Duplicate whole model
            </button>
          )}
          {modelEdited && (
            <button
              className="parts-panel-showall parts-panel-reset"
              onClick={() => { onResetEdits?.(); resetMoves(); }}
              title="Undo all resize, move, attach and delete edits"
            >
              Reset changes
            </button>
          )}
        </div>
      )}

      {/* Single-body edit tools — the model has no color()-labeled parts to pick
          from individually, so Rotate/Add Hole/Duplicate/Separate act on the whole body. */}
      {!parts && mesh && (onRotatePart || onAddHole || onDuplicatePart || onDuplicateModel || onSeparateParts) && (
        <div className="parts-panel edit-tools-panel">
          <div className="parts-panel-header">
            <span>Edit</span>
          </div>
          <div className="parts-panel-actions">
            {onRotatePart && (
              <button
                className={`parts-panel-action${rotateMode ? " parts-panel-action-on" : ""}`}
                onClick={() => { setRotateMode((m) => !m); setHoleMode(false); }}
                title={rotateMode ? "Exit rotate mode" : "Rotate the model: drag the gizmo"}
              >
                <RotateCw size={16} />
                <span>Rotate</span>
              </button>
            )}
            {onAddHole && (
              <button
                className={`parts-panel-action${holeMode ? " parts-panel-action-on" : ""}`}
                onClick={() => { setHoleMode((m) => !m); setRotateMode(false); setPendingHole(null); }}
                title={holeMode ? "Exit add-hole mode" : "Add hole: click a face to place a hole there"}
              >
                <CircleDot size={16} />
                <span>Add Hole</span>
              </button>
            )}
            {(onDuplicateModel || onDuplicatePart) && (
              <button
                className="parts-panel-action"
                onClick={() => (onDuplicateModel ? onDuplicateModel() : onDuplicatePart!(SINGLE_BODY_PART_NAME))}
                title="Add an offset copy of this model"
              >
                <Copy size={16} />
                <span>Duplicate Model</span>
              </button>
            )}
            {onSeparateParts && (
              <button
                className="parts-panel-action"
                onClick={onSeparateParts}
                title="Split this body into independently movable/rotatable parts, one per disjoint solid"
              >
                <Boxes size={16} />
                <span>Separate</span>
              </button>
            )}
            {onColorPart && (
              <label className="parts-panel-action" title="Change the model's color" style={{ cursor: "pointer" }}>
                <input
                  type="color"
                  defaultValue={
                    partColors?.[SINGLE_BODY_PART_NAME]
                    // a single color()-labelled body is drawn by its color-group mesh;
                    // the main mesh is then only an invisible hit-test surface
                    ?? (colorGroup?.children.find((c) => c instanceof THREE.Mesh)?.userData.partHex as string | undefined)
                    ?? `#${((mesh.material as THREE.MeshStandardMaterial).color?.getHexString?.() ?? "888888")}`
                  }
                  onChange={(e) => commitPartColor(SINGLE_BODY_PART_NAME, e.target.value)}
                  aria-label="Change model color"
                  style={{ width: 18, height: 18, padding: 0, border: "none", background: "transparent", cursor: "pointer" }}
                />
                <span>Color</span>
              </label>
            )}
          </div>
          {rotateMode && (
            <div className="parts-panel-move-hint">Drag the gizmo in the viewport to rotate the model.</div>
          )}
          {holeMode && (
            <div className="parts-panel-move-hint">Click a face on the model to place a hole there.</div>
          )}
          {pendingHole && (
            <div className="hole-popup" onClick={(e) => e.stopPropagation()}>
              <div className="hole-popup-title">Add hole to {pendingHole.partName}</div>
              <label className="hole-popup-row">
                Diameter (mm)
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={holeDiameter}
                  onChange={(e) => setHoleDiameter(Math.max(0.5, parseFloat(e.target.value) || 0.5))}
                />
              </label>
              <label className="hole-popup-row">
                Depth (mm)
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={holeDepth}
                  onChange={(e) => setHoleDepth(Math.max(0.5, parseFloat(e.target.value) || 0.5))}
                />
              </label>
              <div className="hole-popup-actions">
                <button className="btn" onClick={() => setPendingHole(null)}>Cancel</button>
                <button
                  className="btn primary"
                  onClick={() => {
                    onAddHole?.(pendingHole.partName, pendingHole.point, pendingHole.axis, holeDiameter, holeDepth);
                    setPendingHole(null);
                  }}
                >
                  Add hole
                </button>
              </div>
            </div>
          )}
          {modelEdited && (
            <button
              className="parts-panel-showall parts-panel-reset"
              onClick={() => onResetEdits?.()}
              title="Undo all resize, rotate, hole and duplicate edits"
            >
              Reset changes
            </button>
          )}
        </div>
      )}

      {/* Part context menu */}
      {ctxMenu !== null && parts && (
        <div
          className="part-ctx-menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {onEditPart && (
            <button
              className="part-ctx-item"
              onClick={() => {
                onEditPart(parts[ctxMenu.idx]!.name);
                setCtxMenu(null);
              }}
            >
              Edit part
            </button>
          )}
          <button
            className="part-ctx-item"
            onClick={() => {
              setSelectedPart((p) => (p === ctxMenu.idx ? null : ctxMenu.idx));
              setCtxMenu(null);
            }}
          >
            {selectedPart === ctxMenu.idx ? "Show all" : "Isolate"}
          </button>
          <button
            className="part-ctx-item"
            onClick={() => {
              setSelectedPart(ctxMenu.idx);
              setMoveMode(true);
              setCtxMenu(null);
            }}
          >
            Move part
          </button>
          {onRotatePart && (
            <button
              className="part-ctx-item"
              onClick={() => {
                setSelectedPart(ctxMenu.idx);
                setRotateMode(true);
                setCtxMenu(null);
              }}
            >
              Rotate part
            </button>
          )}
          {onDuplicatePart && (
            <button
              className="part-ctx-item"
              onClick={() => {
                onDuplicatePart(parts[ctxMenu.idx]!.name);
                setCtxMenu(null);
              }}
            >
              Duplicate part
            </button>
          )}
          {onAttachParts && parts.length > 1 && (
            <button
              className="part-ctx-item"
              onClick={() => {
                setAttachSource(parts[ctxMenu.idx]!.name);
                setMoveMode(false);
                setSelectedPart(null);
                setCtxMenu(null);
              }}
            >
              Attach to…
            </button>
          )}
          <button
            className="part-ctx-item"
            onClick={() => {
              toggleHidden(ctxMenu.idx);
              setCtxMenu(null);
            }}
          >
            {hidden.has(ctxMenu.idx) ? "Show" : "Hide"}
          </button>
          {onDeletePart && parts.length > 1 && (
            <button
              className="part-ctx-item part-ctx-item-danger"
              onClick={() => {
                onDeletePart(parts[ctxMenu.idx]!.name);
                setCtxMenu(null);
              }}
            >
              Delete part
            </button>
          )}
        </div>
      )}

    </>
  );

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      {editPanelTarget && createDomPortal(editControls, editPanelTarget)}

      {/* Nav-cube orbit arrows (FreeCAD-style) — sit above the orientation cube */}
      <div className="nav-arrows">
        <button className="nav-arrow nav-up"    title="Tilt up"      onClick={() => orbit(0, -30)}><ChevronUp size={15} /></button>
        <button className="nav-arrow nav-left"  title="Rotate left"  onClick={() => orbit(-30, 0)}><ChevronLeft size={15} /></button>
        <button className="nav-arrow nav-home"  title="Fit to view"  onClick={() => handleView("fit")}><Maximize2 size={12} /></button>
        <button className="nav-arrow nav-right" title="Rotate right" onClick={() => orbit(30, 0)}><ChevronRight size={15} /></button>
        <button className="nav-arrow nav-down"  title="Tilt down"    onClick={() => orbit(0, 30)}><ChevronDown size={15} /></button>
      </div>

      {/* Bottom-left HUD: measurement + floating body alerts */}
      <div className="viewport-hud">
        {floatingResult && floatingResult.bodyCount > 1 && (
          <div className="hud-pill hud-pill-warn">
            <span className="hud-icon">⚠</span>
            {floatingResult.bodyCount} disconnected bodies
          </div>
        )}
      </div>

      {/* Measure readout — diameter/radius for one pick, distance + components
          for two. Its own card rather than a HUD pill: an engineering answer is
          several numbers (pitch, ΔX/ΔY/ΔZ, the two diameters), not one. */}
      {(isMeasuring || measure.picks.length > 0) && (
        <MeasurePanel
          picks={measure.picks}
          pair={measure.pair}
          modifierOnly={!isMeasuring}
          onClear={() => setMeasureNonce((n) => n + 1)}
          onClose={() => { setIsMeasuring(false); setMeasureNonce((n) => n + 1); }}
        />
      )}

      {/* Wall-thickness Level 1 readout — material, nominal wall, consistency */}
      {wallHeatmap && mesh && (
        <div className="wall-readout">
          <div className="wall-readout-title">Wall thickness · Level 1</div>
          <select
            className="wall-select"
            value={wallMaterial}
            onChange={(e) => setWallMaterial(e.target.value)}
            title="Injection material"
          >
            {Object.keys(MATERIALS).map((k) => (
              <option key={k} value={k}>{MATERIALS[k]!.name}</option>
            ))}
          </select>
          {wallStats ? (
            (() => {
              const v = materialVerdict(wallStats, wallMaterial);
              const cs = wallStats.consistency;
              const consClass = cs.status === "uniform" ? "wall-ok" : cs.status === "minor" ? "wall-warn" : "wall-bad";
              const consLabel = cs.status === "uniform" ? "Uniform" : cs.status === "minor" ? "Minor variation" : "Inconsistent";
              return (
                <>
                  <div className="wall-row"><span className="wall-k">Material</span><span className="wall-v">{MATERIALS[wallMaterial]!.name} · {v.window}</span></div>
                  <div className="wall-row"><span className="wall-k">Nominal wall</span><span className={`wall-v ${v.withinWindow ? "wall-ok" : "wall-bad"}`}>{wallStats.nominal.toFixed(2)} mm {v.withinWindow ? "✓" : "⚠"}</span></div>
                  <div className="wall-row"><span className="wall-k">Range (p10–p90)</span><span className="wall-v">{wallStats.min.toFixed(2)}–{wallStats.max.toFixed(2)} mm</span></div>
                  <div className="wall-divider" />
                  <div className="wall-row"><span className="wall-k">Consistency</span><span className={`wall-v ${consClass}`}>{consLabel}</span></div>
                  <div className="wall-row"><span className="wall-k">Spread</span><span className="wall-v">±{(cs.spread * 100).toFixed(0)}% · {cs.deviatePct.toFixed(0)}% off-nominal</span></div>
                  <div className="wall-legend">
                    <div className="wall-legend-item"><div className="wall-legend-bar" style={{ background: "#4d94f2" }} />thin</div>
                    <div className="wall-legend-item"><div className="wall-legend-bar" style={{ background: "#45b84f" }} />nominal</div>
                    <div className="wall-legend-item"><div className="wall-legend-bar" style={{ background: "#f0533f" }} />thick</div>
                  </div>
                </>
              );
            })()
          ) : (
            <div className="wall-row"><span className="wall-k">Analysing geometry…</span></div>
          )}
        </div>
      )}

      {/* Dimensions check — measured W×D×H / volume / weight vs the reference */}
      {showDimsPanel && (
        <DimensionsPanel metrics={dimsMetrics} target={dimsTarget} onClose={() => setShowDimsPanel(false)} />
      )}

      <Canvas
        style={{ background: BG_HEX[bg], width: "100%", height: "100%" }}
        dpr={[1, 2]}
        gl={{ antialias: true, preserveDrawingBuffer: true, toneMappingExposure: 0.95, logarithmicDepthBuffer: true }}
        onPointerMissed={() => { setSelected(null); setSelectedPart(null); onPartSelected?.(null); }}
      >
        {/* Scene background — set on the GL scene so it clears correctly even
            when the canvas is opaque (CSS background alone wouldn't show). */}
        <color attach="background" args={[BG_HEX[bg]]} />
        {/* Active camera */}
        {isOrtho ? (
          <OrthographicCamera makeDefault position={[120, 90, 140]} zoom={1} near={0.1} far={1e7} />
        ) : (
          <PerspectiveCamera makeDefault position={[120, 90, 140]} fov={45} near={0.1} far={1e7} />
        )}

        {/* Studio PBR environment so metallic parts reflect realistically */}
        <SceneEnvironment />

        {/* Ambient occlusion + bloom. Set either to false here to disable it —
            AO is the expensive one on very large assemblies. */}
        <PostFx ao bloom />

        {/* Drawing capture (registers multi-view PNG capture for PDF export) */}
        {captureRef && <DrawingCapture captureRef={captureRef} mesh={mesh} colorGroup={colorGroup} />}

        {/* Resize + rotate edits for STEP-imported models — see ModelScale doc comment */}
        {scaleAppliesDirectly && <ModelScale mesh={mesh} colorGroup={colorGroup} scale={scale} rotation={rotation} />}
        {colorGroup && <PartsAnimator colorGroup={colorGroup} enabled={animatePlay} />}
        {scaleAppliesDirectly && colorGroup && partRotations && (
          <PartRotations colorGroup={colorGroup} rotations={partRotations} />
        )}

        {/* Lighting — lower ambient + a strong key & rim gives depth/contrast
            (a flat high-ambient wash is what makes renders look "cartoon"). */}
        {/* Trimmed when the studio environment was added: the env now supplies
            real ambient energy, so the old levels double-counted it and blew the
            highlights out. A WIDE key-to-fill ratio is what gives contrast —
            raising the fills to "see the dark side" is what flattens a render. */}
        <ambientLight intensity={0.15} />
        <directionalLight position={[240, 380, 260]}  intensity={1.35} />
        <directionalLight position={[-220, 140, -160]} intensity={0.35} />
        <directionalLight position={[-60, 60, 260]}   intensity={0.28} />
        <directionalLight position={[0, -120, 0]}      intensity={0.06} />

        {/* Soft contact shadow under the model — grounds it so it reads as a
            real object sitting on a surface, not a floating toy. */}
        <GroundShadow mesh={mesh} colorGroup={colorGroup} />
        <DoorSwing colorGroup={colorGroup} openDoors={openDoors} />

        {/* Edge + vertex raycaster threshold setup */}
        <PickingSetup />

        {/* All model-space geometry lives in one Z-up→Y-up rotation group so the
            model stands upright in the Y-up scene. Picking is unaffected (hit
            resolution uses local indices), and overlays built from local/topology
            coords rotate together with the model and stay aligned. */}
        <group rotation={MODEL_UP_ROTATION}>
          {/* Model — colored group for display, transparent mesh for hit-testing.
              When parts are present the colorGroup owns click events; the transparent
              mesh only handles hover so it can never intercept part-selection clicks.
              Unlike the single-mesh path below, colorGroup has no separate wireframe
              overlay — it stays mounted in every render mode and relies on the
              material-level `mat.wireframe` toggle (set in the effect above) to switch
              its look. Hiding it for "wireframe" here (as the single-mesh path does,
              expecting WireframeOverlay to take over) left multi-part models with
              nothing rendered at all, since WireframeOverlay only ever takes `mesh`. */}
          {colorGroup && (
            <primitive
              object={colorGroup}
              onClick={measuring ? undefined : handlePartClick}
              onDoubleClick={measuring ? undefined : handlePartDoubleClick}
            />
          )}

          {/* Wall-thickness heatmap — overlays while on; the solid
              model below is hidden via .visible (never unmounted) so it always
              returns when the heatmap is switched off. */}
          {mesh && wallHeatmap && renderMode !== "wireframe" && (
            <WallHeatmap mesh={mesh} onStats={setWallStats} />
          )}

          {/* Per-part move gizmo — drag the selected part freely in 3D.
              OrbitControls (makeDefault) is auto-disabled by drei while dragging. */}
          {moveMode && selectedMesh && renderMode !== "wireframe" && (
            <TransformControls
              object={selectedMesh}
              mode="translate"
              size={0.8}
              onMouseDown={() => {
                dragStartPos.current = selectedMesh ? selectedMesh.position.clone() : null;
              }}
              onMouseUp={() => {
                // Commit the drag as a persistent model edit so it survives
                // re-render and flows into export. The delta is taken from the
                // drag-start position so it is independent of any explode offset.
                if (!selectedMesh || !dragStartPos.current || selectedPart === null) return;
                const delta = selectedMesh.position.clone().sub(dragStartPos.current);
                dragStartPos.current = null;
                if (delta.lengthSq() < 1e-9) return;
                const name = (selectedMesh.userData.partName as string) || `Part ${selectedPart + 1}`;
                onMovePart?.(name, [delta.x, delta.y, delta.z]);
              }}
              onObjectChange={() => {
                if (!selectedMesh) return;
                // The mesh position already includes any explode offset; store the
                // raw position as the manual base (move is intended at explode=0).
                selectedMesh.userData.manualOffset = selectedMesh.position.clone();
                if (selectedPart !== null) {
                  setMovedParts((prev) => {
                    if (prev.has(selectedPart)) return prev;
                    const next = new Set(prev);
                    next.add(selectedPart);
                    return next;
                  });
                }
              }}
            />
          )}
          {/* Per-part rotate gizmo — mirrors the move gizmo above but commits an
              accumulated delta rotation instead of a translation. */}
          {rotateMode && selectedMesh && renderMode !== "wireframe" && (
            <TransformControls
              object={selectedMesh}
              mode="rotate"
              size={0.8}
              onMouseDown={() => {
                rotateStartRot.current = selectedMesh ? selectedMesh.rotation.clone() : null;
              }}
              onMouseUp={() => {
                if (!selectedMesh || !rotateStartRot.current) return;
                const start = rotateStartRot.current;
                rotateStartRot.current = null;
                const rad2deg = 180 / Math.PI;
                const delta: [number, number, number] = [
                  (selectedMesh.rotation.x - start.x) * rad2deg,
                  (selectedMesh.rotation.y - start.y) * rad2deg,
                  (selectedMesh.rotation.z - start.z) * rad2deg,
                ];
                if (Math.abs(delta[0]) < 1e-6 && Math.abs(delta[1]) < 1e-6 && Math.abs(delta[2]) < 1e-6) return;
                const name = colorGroup && selectedPart !== null
                  ? (selectedMesh.userData.partName as string) || `Part ${selectedPart + 1}`
                  : SINGLE_BODY_PART_NAME;
                onRotatePart?.(name, delta);
              }}
            />
          )}
          {mesh && renderMode !== "wireframe" && (
            <primitive
              object={mesh}
              onPointerMove={handleFacePointerMove}
              onPointerLeave={handleFacePointerLeave}
              onClick={parts || measuring ? undefined : handleSingleBodyClick}
              onDoubleClick={parts || measuring ? undefined : handleSingleBodyDoubleClick}
            />
          )}

          {/* Edge lines — topology-driven, independent of tessellation density.
              Hidden unless the edges overlay is toggled on (avoids dense
              wireframe clutter on multi-primitive models). */}
          {(showEdges || measuring) && edgeLinesObject && (
            <primitive
              object={edgeLinesObject}
              onPointerMove={handleEdgePointerMove}
              onPointerLeave={handleEdgePointerLeave}
              onClick={measuring ? undefined : handleEdgeClick}
            />
          )}

          {/* Vertex points — one point per vertex, index = ordinal */}
          {(showEdges || measuring) && vertexPointsObject && (
            <primitive
              object={vertexPointsObject}
              onPointerMove={handleVertexPointerMove}
              onPointerLeave={handleVertexPointerLeave}
              onClick={measuring ? undefined : handleVertexClick}
            />
          )}

          {/* Wireframe overlay */}
          {mesh && renderMode === "overlay"   && <WireframeOverlay mesh={mesh} />}
          {mesh && renderMode === "wireframe" && <WireframeOverlay mesh={mesh} />}

          {/* Engineering dimensions (bounding box + L/W/H labels) */}
          <DimensionsOverlay mesh={mesh} visible={showDims} />

          {/* Measure tool — inside the model group, so its picks and markers are
              in model space (Z-up mm) and agree with the topology inspector. */}
          <MeasureTool
            key={measureNonce}
            active={isMeasuring}
            modifier={ctrlHeld}
            mesh={mesh}
            colorGroup={colorGroup ?? null}
            edgeLines={edgeLinesObject}
            vertexPoints={vertexPointsObject}
            topologyMap={topologyMap}
            onChange={setMeasure}
          />

          {/* Floating body overlays — skip body 0 (main), highlight extras */}
          {floatingResult && floatingResult.meshes.slice(1).map((m, i) => (
            <primitive key={`fb-${i}`} object={m} />
          ))}

          {/* Face hover/selection highlight */}
          <HoverHighlight
            mesh={mesh}
            topologyMap={topologyMap}
            hovered={hovered}
            selected={selected}
          />

          {/* Edge hover/selection highlight */}
          <EdgeHighlight
            topologyMap={topologyMap}
            hovered={hovered}
            selected={selected}
          />

          {/* Vertex hover/selection highlight */}
          <VertexHighlight
            topologyMap={topologyMap}
            hovered={hovered}
            selected={selected}
          />
        </group>

        {/* Camera rig (auto-fit + view commands) */}
        <CameraRig
          mesh={mesh}
          colorGroup={colorGroup}
          viewCmdRef={viewCmdRef}
          orbitCmdRef={orbitCmdRef}
          isOrtho={isOrtho}
          orthoZoomRef={orthoZoomRef}
        />

        {/* Ground grid */}
        {showGrid && (
          <Grid
            args={[10000, 10000]}
            cellSize={50}
            cellThickness={0.4}
            sectionSize={500}
            sectionThickness={0.8}
            infiniteGrid
            fadeDistance={8000}
            fadeStrength={2}
            cellColor="#0B4A38"
            sectionColor="#0E7355"
          />
        )}

        {/* World axis lines */}
        <WorldAxis visible={showAxis} />

        {/* Orientation cube — FreeCAD-style: click faces/edges/corners to snap
            to that view (corners give isometric views). */}
        <GizmoHelper alignment="bottom-right" margin={[88, 96]}>
          <GizmoViewcube
            color="#ECE7D0"
            hoverColor="#10A37E"
            textColor="#2A2B2B"
            strokeColor="#8A8A85"
            opacity={0.96}
            faces={["Right", "Left", "Top", "Bottom", "Front", "Back"]}
          />
        </GizmoHelper>

      </Canvas>
    </div>
  );
}
