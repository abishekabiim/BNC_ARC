/**
 * Distance measurement tool — lives inside the r3f Canvas.
 *
 * Click 1 → pick point A on mesh surface
 * Click 2 → pick point B → draws line + reports distance
 * Click 3 → resets and starts a new measurement
 */

import { useRef, useEffect, useState } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

interface MeasState {
  ptA: THREE.Vector3 | null;
  ptB: THREE.Vector3 | null;
}

interface Props {
  active: boolean;
  mesh: THREE.Mesh | null;
  onDistance: (d: number | null) => void;
}

export function MeasureTool({ active, mesh, onDistance }: Props) {
  const { camera, gl, scene } = useThree();
  const [state, setState] = useState<MeasState>({ ptA: null, ptB: null });

  const lineRef    = useRef<THREE.Line | null>(null);
  const markerARef = useRef<THREE.Mesh | null>(null);
  const markerBRef = useRef<THREE.Mesh | null>(null);

  // Create scene objects once
  useEffect(() => {
    const group = new THREE.Group();
    group.name = "__measure__";

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const lineMat = new THREE.LineBasicMaterial({ color: "#facc15" });
    const line = new THREE.Line(lineGeo, lineMat);
    line.visible = false;

    const dotGeo = new THREE.SphereGeometry(2, 8, 6);
    const dotMat = new THREE.MeshBasicMaterial({ color: "#facc15" });
    const mA = new THREE.Mesh(dotGeo, dotMat);
    const mB = new THREE.Mesh(dotGeo, dotMat.clone());
    mA.visible = false;
    mB.visible = false;

    group.add(line, mA, mB);
    scene.add(group);

    lineRef.current    = line;
    markerARef.current = mA;
    markerBRef.current = mB;

    return () => {
      scene.remove(group);
      lineGeo.dispose();
      lineMat.dispose();
      dotGeo.dispose();
      dotMat.dispose();
    };
  }, [scene]);

  // Sync Three.js objects from state
  useEffect(() => {
    const { ptA, ptB } = state;
    const line = lineRef.current;
    const mA   = markerARef.current;
    const mB   = markerBRef.current;
    if (!line || !mA || !mB) return;

    mA.visible = !!ptA;
    mB.visible = !!ptB;
    if (ptA) mA.position.copy(ptA);
    if (ptB) mB.position.copy(ptB);

    if (ptA && ptB) {
      (line.geometry as THREE.BufferGeometry).setFromPoints([ptA, ptB]);
      line.visible = true;
      onDistance(ptA.distanceTo(ptB));
    } else {
      line.visible = false;
      if (!ptA) onDistance(null);
    }
  }, [state, onDistance]);

  // Reset when deactivated
  useEffect(() => {
    if (!active) {
      setState({ ptA: null, ptB: null });
      onDistance(null);
    }
  }, [active, onDistance]);

  // Click handler on the WebGL canvas
  useEffect(() => {
    if (!active || !mesh) return;
    const canvas = gl.domElement;
    const rc     = new THREE.Raycaster();

    const handleClick = (e: MouseEvent) => {
      const rect  = canvas.getBoundingClientRect();
      const ndc   = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width)  *  2 - 1,
        ((e.clientY - rect.top)  / rect.height) * -2 + 1,
      );
      rc.setFromCamera(ndc, camera);
      const hits = rc.intersectObject(mesh, true);
      if (hits.length === 0) return;

      const pt = hits[0]!.point.clone();
      setState((prev) => {
        // If no ptA, or both already set → start fresh
        if (!prev.ptA || prev.ptB) return { ptA: pt, ptB: null };
        return { ptA: prev.ptA, ptB: pt };
      });
    };

    canvas.addEventListener("click", handleClick);
    return () => canvas.removeEventListener("click", handleClick);
  }, [active, mesh, camera, gl]);

  return null;
}
