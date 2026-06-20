import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import {
  OrbitControls,
  GizmoHelper,
  GizmoViewcube,
  Grid,
  PerspectiveCamera,
  OrthographicCamera,
  TransformControls,
  Html,
} from "@react-three/drei";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { InspectorToolbar } from "./InspectorToolbar";
import { MeasureTool } from "./MeasureTool";
import { HoverHighlight } from "./HoverHighlight";
import { EdgeHighlight }   from "./EdgeHighlight";
import { VertexHighlight } from "./VertexHighlight";
import { detectFloatingBodies } from "../cad/floatingBodies";
import { MODEL_UP_ROTATION } from "../cad/orientation";
import { buildBVH } from "../cad/topology/bvh-picker";
import { resolveFaceHit, resolveEdgeHit, resolveVertexHit } from "../cad/topology/picker";
import { useTopoContext } from "../store/TopoContext";
import { useSelectionContext } from "../store/SelectionContext";
import { Eye, EyeOff, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Maximize2, Move } from "lucide-react";

// ── Public types ──────────────────────────────────────────────────────────────

export type CameraViewName =
  | "fit" | "front" | "back" | "left" | "right" | "top" | "bottom";

export type RenderMode = "solid" | "wireframe" | "overlay";

import { BG_HEX, type BgColor } from "./viewer-constants";
export type { BgColor };

const BG_STORAGE_KEY = "bnc-viewport-bg";

function loadBg(): BgColor {
  try {
    const saved = localStorage.getItem(BG_STORAGE_KEY);
    if (saved === "white" || saved === "grey" || saved === "black") return saved;
  } catch { /* ignore */ }
  return "grey";
}

type OrbitControlsImpl = {
  target: THREE.Vector3;
  update(): void;
  saveState(): void;
  reset(): void;
};

// ── Camera view presets ───────────────────────────────────────────────────────

function computeViewPreset(
  view: CameraViewName,
  mesh: THREE.Mesh | null,
  camera: THREE.PerspectiveCamera,
): { pos: THREE.Vector3; target: THREE.Vector3; up: THREE.Vector3; near: number; far: number } {
  let center = new THREE.Vector3(0, 25, 0);
  let dist   = 300;

  if (mesh) {
    // The mesh is rendered inside the Z-up→Y-up rotation group, so fold the
    // parent transform into its world matrix before measuring its world AABB.
    mesh.updateWorldMatrix(true, false);
    const box = new THREE.Box3().setFromObject(mesh);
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
      const elev = 0.55, azim = Math.PI / 4;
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
  mesh, viewCmdRef, orbitCmdRef, isOrtho, orthoZoomRef,
}: {
  mesh: THREE.Mesh | null;
  viewCmdRef: ViewCmdRef;
  orbitCmdRef: OrbitCmdRef;
  isOrtho: boolean;
  orthoZoomRef: OrthoZoomRef;
}) {
  const { camera, invalidate } = useThree();
  const ctrlRef = useRef<OrbitControlsImpl | null>(null);
  const hasFit  = useRef(false);

  // Incremental orbit (FreeCAD-style nav-cube arrows) — turntable around target.
  useEffect(() => {
    orbitCmdRef.current = (dAzDeg: number, dElDeg: number) => {
      const cam = camera as THREE.PerspectiveCamera;
      const target = ctrlRef.current ? ctrlRef.current.target.clone() : new THREE.Vector3();
      cam.up.set(0, 1, 0); // keep a consistent turntable up-axis
      const offset = cam.position.clone().sub(target);
      const sph = new THREE.Spherical().setFromVector3(offset);
      sph.theta += THREE.MathUtils.degToRad(dAzDeg);
      sph.phi = THREE.MathUtils.clamp(sph.phi + THREE.MathUtils.degToRad(dElDeg), 0.08, Math.PI - 0.08);
      offset.setFromSpherical(sph);
      cam.position.copy(target.add(offset));
      cam.lookAt(ctrlRef.current ? ctrlRef.current.target : new THREE.Vector3());
      if (ctrlRef.current) { ctrlRef.current.update(); ctrlRef.current.saveState(); }
      invalidate();
    };
  }, [camera, orbitCmdRef, invalidate]);

  // Auto-fit when mesh changes
  useEffect(() => {
    if (!mesh) return;
    hasFit.current = false;
  }, [mesh]);

  // Wire toolbar commands into CameraRig
  useEffect(() => {
    viewCmdRef.current = (view: CameraViewName) => {
      const cam = camera as THREE.PerspectiveCamera;
      const preset = computeViewPreset(view, mesh, cam);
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
  }, [camera, mesh, viewCmdRef, invalidate, isOrtho, orthoZoomRef]);

  // First fit on mesh load
  useEffect(() => {
    if (!mesh || hasFit.current) return;
    hasFit.current = true;
    const cam = camera as THREE.PerspectiveCamera;
    const preset = computeViewPreset("fit", mesh, cam);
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
  }, [mesh, camera, invalidate]);

  return (
    <OrbitControls
      ref={ctrlRef as never}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      zoomSpeed={1.2}
      rotateSpeed={0.7}
      minDistance={0.1}
      maxDistance={1e6}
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
 * Generates a neutral PBR environment (procedural RoomEnvironment — no network)
 * and assigns it as scene.environment so MeshStandardMaterial metals get real
 * reflections. Without this, metalness>0 renders nearly black.
 */
function SceneEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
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
 * Registers a multi-view capture function (FRONT/TOP/RIGHT/ISOMETRIC) used by
 * the 2D-drawing PDF export. Renders the model alone into an offscreen white
 * scene (no grid/gizmo/axes), captures each view as a PNG, then restores the
 * live scene. Requires preserveDrawingBuffer on the GL context.
 */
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

      // Force every part opaque + visible for the drawing (X-ray/hide may be on).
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
      wrap.add(root.clone(true));
      tmp.add(wrap);
      tmp.add(new THREE.AmbientLight(0xffffff, 0.8));
      const d1 = new THREE.DirectionalLight(0xffffff, 1.0); d1.position.set(200, 300, 200); tmp.add(d1);
      const d2 = new THREE.DirectionalLight(0xffffff, 0.45); d2.position.set(-150, 100, -100); tmp.add(d2);

      const cam = (camera as THREE.PerspectiveCamera).clone();
      const views: { label: string; v: CameraViewName }[] = [
        { label: "FRONT", v: "front" },
        { label: "TOP", v: "top" },
        { label: "RIGHT", v: "right" },
        { label: "ISOMETRIC", v: "fit" },
      ];
      const shots: DrawingShot[] = [];
      for (const { label, v } of views) {
        const preset = computeViewPreset(v, mesh, cam);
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
 * the model's local geometry coordinates (matching the DFM bounding box).
 */
function DimensionsOverlay({ mesh, visible }: { mesh: THREE.Mesh | null; visible: boolean }) {
  const helper = useMemo(() => {
    if (!mesh) return null;
    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    if (!bb || bb.isEmpty()) return null;
    const box = new THREE.Box3(bb.min.clone(), bb.max.clone());
    const h = new THREE.Box3Helper(box, new THREE.Color("#4a90d9"));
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

/** Wireframe overlay mesh (sibling to the solid mesh). */
function WireframeOverlay({ mesh }: { mesh: THREE.Mesh | null }) {
  if (!mesh) return null;
  const wfGeo = new THREE.WireframeGeometry(mesh.geometry);
  const wfMat = new THREE.LineBasicMaterial({ color: "#60a5fa", opacity: 0.35, transparent: true });
  const wf    = new THREE.LineSegments(wfGeo, wfMat);
  wf.position.copy(mesh.position);
  wf.rotation.copy(mesh.rotation);
  wf.scale.copy(mesh.scale);
  return <primitive object={wf} />;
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
}

export function Viewer({ mesh, colorGroup, captureRef, onEditPart, onPartSelected, modelName }: Props) {
  const [renderMode, setRenderMode]   = useState<RenderMode>("solid");
  const [isOrtho, setIsOrtho]         = useState(false);
  const [showGrid, setShowGrid]       = useState(true);
  const [showAxis, setShowAxis]       = useState(false);
  const [showDims, setShowDims]       = useState(false);
  const [isMeasuring, setIsMeasuring]   = useState(false);
  const [measuredDist, setMeasuredDist] = useState<number | null>(null);
  const [showFloating, setShowFloating] = useState(false);
  const [selectedPart, setSelectedPart] = useState<number | null>(null);
  const [bg, setBg]                     = useState<BgColor>(loadBg);
  const [xray, setXray]                 = useState(false);
  const [explode, setExplode]           = useState(0);
  const [hidden, setHidden]             = useState<Set<number>>(() => new Set());
  const [ctxMenu, setCtxMenu]           = useState<{ idx: number; x: number; y: number } | null>(null);
  const [moveMode, setMoveMode]         = useState(false);
  const [movedParts, setMovedParts]     = useState<Set<number>>(() => new Set());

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

  // The actual THREE.Mesh of the currently selected part — target for the move gizmo.
  const selectedMesh = useMemo<THREE.Object3D | null>(() => {
    if (!colorGroup || selectedPart === null) return null;
    let found: THREE.Object3D | null = null;
    colorGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && o.userData.partIndex === selectedPart) found = o;
    });
    return found;
  }, [colorGroup, selectedPart]);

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

  // Clear stale selection when a new model loads
  useEffect(() => {
    setHovered(null);
    setSelected(null);
    setSelectedPart(null);
    setExplode(0);
    setHidden(new Set());
    setMoveMode(false);
    setMovedParts(new Set());
  }, [topologyMap?.meshId, setHovered, setSelected]);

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

  // Per-part visibility (eye toggle in the parts panel).
  useEffect(() => {
    if (!colorGroup) return;
    colorGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && typeof obj.userData.partIndex === "number") {
        obj.visible = !hidden.has(obj.userData.partIndex as number);
      }
    });
  }, [colorGroup, hidden]);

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

        mat.transparent = opacity < 1.0;
        mat.opacity     = opacity;
        // Disable depth-write while translucent so stacked internal parts layer
        // correctly instead of z-fighting / hiding each other.
        mat.depthWrite  = opacity >= 1.0;
        (mat.emissive as THREE.Color).setHex(isIsolated ? 0x1a2a3a : 0x000000);
        mat.needsUpdate = true;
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

  // Click a colored-part mesh to isolate / de-isolate it
  const handlePartClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation(); // prevent transparent selection mesh from intercepting
    const idx = (e.object as THREE.Mesh).userData.partIndex;
    if (typeof idx === "number") {
      setSelectedPart((prev) => (prev === idx ? null : idx));
    }
  }, []);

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
    handleFaceClick(e);
    onPartSelected?.(singleBodyName);
  }, [handleFaceClick, onPartSelected, singleBodyName]);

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
      for (let i = 0; i < edge.polyline.length - 1; i++) {
        const p0 = edge.polyline[i];
        const p1 = edge.polyline[i + 1];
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

  const handleView = useCallback((v: CameraViewName) => {
    viewCmdRef.current?.(v);
  }, []);

  const orbit = useCallback((dAz: number, dEl: number) => {
    orbitCmdRef.current?.(dAz, dEl);
  }, []);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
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
        isMeasuring={isMeasuring}
        onToggleMeasure={() => setIsMeasuring((v) => !v)}
        showFloating={showFloating}
        onToggleFloating={() => setShowFloating((v) => !v)}
        floatingCount={floatingResult?.bodyCount ?? null}
        bg={bg}
        onSetBg={setBg}
        xray={xray}
        onToggleXray={() => setXray((v) => !v)}
        explode={explode}
        onExplodeChange={setExplode}
        hasAssembly={!!parts}
      />

      {/* Parts panel — vertical named list, right side of viewport */}
      {parts && (
        <div className="parts-panel" onClick={() => setCtxMenu(null)}>
          <div className="parts-panel-header">
            <span>Parts</span>
            <button
              className={`parts-panel-move-toggle${moveMode ? " parts-panel-move-on" : ""}`}
              onClick={() => setMoveMode((m) => !m)}
              title={moveMode ? "Exit move mode" : "Move parts: select a part, then drag the gizmo"}
            >
              <Move size={11} /> Move
            </button>
          </div>
          {moveMode && (
            <div className="parts-panel-move-hint">
              {selectedPart === null
                ? "Select a part below, then drag the arrows to move it."
                : "Drag the arrows in the viewport to move this part."}
            </div>
          )}
          {parts.map((part, i) => (
            <div
              key={i}
              className={`parts-panel-row${selectedPart === i ? " parts-panel-row-sel" : ""}${hidden.has(i) ? " parts-panel-row-hidden" : ""}`}
              onContextMenu={(e) => {
                e.preventDefault();
                setCtxMenu({ idx: i, x: e.clientX, y: e.clientY });
              }}
            >
              <button
                className="parts-panel-main"
                onClick={() => setSelectedPart((p) => (p === i ? null : i))}
                title={selectedPart === i ? "Click to show all" : "Click to isolate"}
              >
                <span className="parts-panel-dot" style={{ background: part.hex }} />
                <span className="parts-panel-name">{part.name}</span>
              </button>
              <button
                className="parts-panel-eye"
                onClick={() => toggleHidden(i)}
                title={hidden.has(i) ? "Show part" : "Hide part"}
                aria-label={hidden.has(i) ? "Show part" : "Hide part"}
              >
                {hidden.has(i) ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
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
          {movedParts.size > 0 && (
            <button
              className="parts-panel-showall"
              onClick={resetMoves}
              title="Return all moved parts to their original positions"
            >
              Reset positions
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
          <button
            className="part-ctx-item"
            onClick={() => {
              toggleHidden(ctxMenu.idx);
              setCtxMenu(null);
            }}
          >
            {hidden.has(ctxMenu.idx) ? "Show" : "Hide"}
          </button>
        </div>
      )}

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
        {measuredDist !== null && (
          <div className="hud-pill hud-pill-measure">
            <span className="hud-icon">⬌</span>
            {measuredDist.toFixed(2)} mm
          </div>
        )}
      </div>

      <Canvas
        style={{ background: BG_HEX[bg], width: "100%", height: "100%" }}
        gl={{ antialias: true, preserveDrawingBuffer: true }}
        onPointerMissed={() => { setSelected(null); setSelectedPart(null); onPartSelected?.(null); }}
      >
        {/* Scene background — set on the GL scene so it clears correctly even
            when the canvas is opaque (CSS background alone wouldn't show). */}
        <color attach="background" args={[BG_HEX[bg]]} />
        {/* Active camera */}
        {isOrtho ? (
          <OrthographicCamera makeDefault position={[120, 90, 140]} zoom={1} />
        ) : (
          <PerspectiveCamera makeDefault position={[120, 90, 140]} fov={45} near={0.1} far={1e7} />
        )}

        {/* Neutral PBR environment so metallic parts reflect realistically */}
        <SceneEnvironment />

        {/* Drawing capture (registers multi-view PNG capture for PDF export) */}
        {captureRef && <DrawingCapture captureRef={captureRef} mesh={mesh} colorGroup={colorGroup} />}

        {/* Lighting */}
        <ambientLight intensity={0.55} />
        <directionalLight position={[200, 300, 200]}  intensity={1.2} castShadow />
        <directionalLight position={[-150, 100, -100]} intensity={0.5} />
        <directionalLight position={[0, -100, 0]}      intensity={0.15} />

        {/* Edge + vertex raycaster threshold setup */}
        <PickingSetup />

        {/* All model-space geometry lives in one Z-up→Y-up rotation group so the
            model stands upright in the Y-up scene. Picking is unaffected (hit
            resolution uses local indices), and overlays built from local/topology
            coords rotate together with the model and stay aligned. */}
        <group rotation={MODEL_UP_ROTATION}>
          {/* Model — colored group for display, transparent mesh for hit-testing.
              When parts are present the colorGroup owns click events; the transparent
              mesh only handles hover so it can never intercept part-selection clicks. */}
          {colorGroup && renderMode !== "wireframe" && (
            <primitive object={colorGroup} onClick={handlePartClick} onDoubleClick={handlePartDoubleClick} />
          )}

          {/* Per-part move gizmo — drag the selected part freely in 3D.
              OrbitControls (makeDefault) is auto-disabled by drei while dragging. */}
          {moveMode && selectedMesh && renderMode !== "wireframe" && (
            <TransformControls
              object={selectedMesh}
              mode="translate"
              size={0.8}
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
          {mesh && renderMode !== "wireframe" && (
            <primitive
              object={mesh}
              onPointerMove={handleFacePointerMove}
              onPointerLeave={handleFacePointerLeave}
              onClick={parts ? undefined : handleSingleBodyClick}
              onDoubleClick={parts ? undefined : handleSingleBodyDoubleClick}
            />
          )}

          {/* Edge lines — topology-driven, independent of tessellation density */}
          {edgeLinesObject && (
            <primitive
              object={edgeLinesObject}
              onPointerMove={handleEdgePointerMove}
              onPointerLeave={handleEdgePointerLeave}
              onClick={handleEdgeClick}
            />
          )}

          {/* Vertex points — one point per vertex, index = ordinal */}
          {vertexPointsObject && (
            <primitive
              object={vertexPointsObject}
              onPointerMove={handleVertexPointerMove}
              onPointerLeave={handleVertexPointerLeave}
              onClick={handleVertexClick}
            />
          )}

          {/* Wireframe overlay */}
          {mesh && renderMode === "overlay"   && <WireframeOverlay mesh={mesh} />}
          {mesh && renderMode === "wireframe" && <WireframeOverlay mesh={mesh} />}

          {/* Engineering dimensions (bounding box + L/W/H labels) */}
          <DimensionsOverlay mesh={mesh} visible={showDims} />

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
            cellColor="#23282f"
            sectionColor="#2e3540"
          />
        )}

        {/* World axis lines */}
        <WorldAxis visible={showAxis} />

        {/* Orientation cube — FreeCAD-style: click faces/edges/corners to snap
            to that view (corners give isometric views). */}
        <GizmoHelper alignment="bottom-right" margin={[88, 96]}>
          <GizmoViewcube
            color="#d2d6dc"
            hoverColor="#4a90d9"
            textColor="#23272e"
            strokeColor="#8a929c"
            opacity={0.96}
            faces={["Right", "Left", "Top", "Bottom", "Front", "Back"]}
          />
        </GizmoHelper>

        {/* Distance measurement — operates in world space (raycast hit points)
            and self-manages via scene.add, so it stays outside the rotation
            group and aligns naturally with the rotated mesh. */}
        <MeasureTool
          active={isMeasuring}
          mesh={mesh}
          onDistance={setMeasuredDist}
        />
      </Canvas>
    </div>
  );
}
