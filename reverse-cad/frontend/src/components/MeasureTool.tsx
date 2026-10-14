/**
 * Snapping measure tool — lives inside the model's Z-up group in the Canvas.
 *
 * Two ways in, because checking one diameter should not cost a mode switch:
 *   • Ctrl (or ⌘) + click, any time — measures without leaving what you were doing
 *   • the ruler button, for a run of measurements without holding a key
 *
 * Click 1 → snap + report that feature (a hole gives Ø and R on its own)
 * Click 2 → snap + report the distance between the two
 * Click 3 → starts a new measurement
 *
 * Picks snap to real topology, in priority order vertex → edge → face, because
 * a measurement taken off a triangle is a measurement of the tessellation: a
 * bore meshed as 32 facets reads a chord, never the diameter. The snapped
 * entity carries the kernel's own radius/centre/normal (see cad/measure.ts).
 *
 * Rendered as a child of the model group, so every coordinate here is MODEL
 * space (Z-up, mm) and matches the Dimensions check and the topology inspector.
 */
import { useRef, useEffect, useState, useMemo, useCallback } from "react";
import { useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { resolveFaceHit, resolveEdgeHit, resolveVertexHit } from "../cad/topology/picker";
import { snapFromEntity, measurePair, type MeasureSnap } from "../cad/measure";
import type { TopologyMap, Vec3 } from "../cad/topology/types";

export interface MeasureState {
  picks: MeasureSnap[];
  pair: ReturnType<typeof measurePair> | null;
}

interface Props {
  /** Measure mode: every click measures. */
  active: boolean;
  /** Ctrl/⌘ is down: this click measures even outside measure mode. */
  modifier: boolean;
  mesh: THREE.Mesh | null;
  colorGroup: THREE.Group | null;
  edgeLines: THREE.LineSegments | null;
  vertexPoints: THREE.Points | null;
  topologyMap: TopologyMap | null;
  onChange: (s: MeasureState) => void;
}

/** A drag that ends on the model is an orbit, not a pick. */
const CLICK_SLOP_PX = 5;
/** Snap radius as a fraction of the model's size — ~1 % reads as "near enough". */
const SNAP_FRACTION = 0.012;

const toVec3 = (v: THREE.Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z });
const toThree = (v: Vec3): THREE.Vector3 => new THREE.Vector3(v.x, v.y, v.z);

export function MeasureTool({ active, modifier, mesh, colorGroup, edgeLines, vertexPoints, topologyMap, onChange }: Props) {
  const { camera, gl } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const [picks, setPicks] = useState<MeasureSnap[]>([]);

  // Model size drives both the snap tolerance and the marker size, so the tool
  // behaves the same on a 20 mm clip and a 2 m frame.
  const modelSize = useMemo(() => {
    const src = mesh ?? colorGroup;
    if (!src) return 100;
    const box = new THREE.Box3();
    src.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry) {
        o.geometry.computeBoundingBox();
        if (o.geometry.boundingBox) box.union(o.geometry.boundingBox);
      }
    });
    if (box.isEmpty()) return 100;
    return Math.max(box.getSize(new THREE.Vector3()).length(), 1);
  }, [mesh, colorGroup]);

  const pair = useMemo(
    () => (picks.length === 2 ? measurePair(picks[0]!, picks[1]!) : null),
    [picks],
  );

  useEffect(() => { onChange({ picks, pair }); }, [picks, pair, onChange]);

  // Picks are NOT cleared when the key comes up or the mode is switched off — a
  // Ctrl+click measurement that vanished the moment you released Ctrl would be
  // unreadable. They live until cleared explicitly (the parent remounts this
  // component) or the model is rebuilt, which invalidates every ordinal.
  useEffect(() => { setPicks([]); }, [topologyMap]);

  const pick = useCallback((ndc: THREE.Vector2): MeasureSnap | null => {
    if (!topologyMap) return null;
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, camera);
    const tol = modelSize * SNAP_FRACTION;
    rc.params.Points = { threshold: tol };
    rc.params.Line = { threshold: tol };

    // Snap targets are only trustworthy once they are IN the scene: an object
    // React has not mounted yet still carries an identity matrixWorld, while the
    // model sits under the Z-up rotation group — raycasting it would resolve a
    // confidently wrong entity. Ctrl+click can beat the re-render that mounts
    // them, so check rather than assume. Face picking still works meanwhile.
    const inScene = (o: THREE.Object3D | null): boolean => !!o && !!o.parent;

    // Vertices win over edges, edges over faces: the more precise the entity,
    // the more likely it is what someone aiming at a corner meant.
    if (inScene(vertexPoints)) {
      const hit = rc.intersectObject(vertexPoints!, false)[0];
      if (hit) {
        const snap = snapFromEntity(resolveVertexHit(hit.index, topologyMap), topologyMap);
        if (snap) return snap;
      }
    }
    if (inScene(edgeLines)) {
      const hit = rc.intersectObject(edgeLines!, false)[0];
      if (hit) {
        const snap = snapFromEntity(resolveEdgeHit(hit.index, topologyMap), topologyMap);
        if (snap) return snap;
      }
    }
    const target = mesh ?? colorGroup;
    if (target) {
      const hit = rc.intersectObject(target, true)[0];
      if (hit) {
        // The hit point is world space; the group this tool sits in is the model frame.
        const local = groupRef.current ? groupRef.current.worldToLocal(hit.point.clone()) : hit.point.clone();
        return snapFromEntity(resolveFaceHit(hit.faceIndex, topologyMap), topologyMap, toVec3(local));
      }
    }
    return null;
  }, [camera, mesh, colorGroup, edgeLines, vertexPoints, topologyMap, modelSize]);

  // Always listening: whether a click measures is decided per event, so Ctrl+click
  // works without the parent having to arm anything first.
  useEffect(() => {
    const canvas = gl.domElement;
    let downX = 0, downY = 0;

    const onDown = (e: PointerEvent) => { downX = e.clientX; downY = e.clientY; };
    const onUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      // The modifier is read off the EVENT, not from React state: a key that went
      // down before this component last rendered is still held on the event.
      if (!active && !e.ctrlKey && !e.metaKey) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > CLICK_SLOP_PX) return; // orbit drag
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        ((e.clientY - rect.top) / rect.height) * -2 + 1,
      );
      const snap = pick(ndc);
      if (!snap) return;
      setPicks((prev) => (prev.length >= 2 ? [snap] : [...prev, snap]));
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
    };
  }, [active, gl, pick]);

  // Marks only — no line drawn between the picks (the user's call, 2026-09-04).
  // A dimension line across the part hid the very geometry being measured, and
  // the two marks already say where the measurement was taken; the numbers live
  // in the readout panel.
  const dotR = Math.max(modelSize * 0.006, 0.15);

  // The group must stay mounted even when idle: it is this tool's model-space
  // frame, used to convert a world-space ray hit before any pick exists.
  if (!active && !modifier && picks.length === 0) return <group ref={groupRef} />;

  const mid = picks.length === 2
    ? toThree(picks[0]!.point).add(toThree(picks[1]!.point)).multiplyScalar(0.5)
    : null;

  return (
    <group ref={groupRef}>
      {picks.map((p, i) => (
        <mesh key={i} position={toThree(p.point)} renderOrder={6}>
          <sphereGeometry args={[dotR, 16, 12]} />
          <meshBasicMaterial color={i === 0 ? "#ECE7D0" : "#10A37E"} depthTest={false} />
        </mesh>
      ))}
      {mid && pair && (
        <Html position={mid} center zIndexRange={[16, 0]}>
          <div className="measure-tag">{(pair.axisDistance ?? pair.perpendicular ?? pair.distance).toFixed(2)} mm</div>
        </Html>
      )}
      {picks.length === 1 && picks[0]!.radius != null && (
        <Html position={toThree(picks[0]!.point)} center zIndexRange={[16, 0]}>
          <div className="measure-tag">Ø {(picks[0]!.radius! * 2).toFixed(2)} mm</div>
        </Html>
      )}
    </group>
  );
}
