import { useRef, useEffect } from "react";
import * as THREE from "three";
import { isStale } from "../cad/topology/picker";
import type { TopologyMap, EntityRef } from "../cad/topology/types";

interface HoverHighlightProps {
  mesh:        THREE.Mesh | null;
  topologyMap: TopologyMap | null;
  hovered:     EntityRef | null;
  selected:    EntityRef | null;
}

export function HoverHighlight({ mesh, topologyMap, hovered, selected }: HoverHighlightProps) {
  const meshRef = useRef<THREE.Mesh | null>(null);
  const geoRef  = useRef<THREE.BufferGeometry | null>(null);

  useEffect(() => {
    const hlMesh = meshRef.current;
    if (!hlMesh || !topologyMap || !mesh) {
      if (hlMesh) hlMesh.visible = false;
      return;
    }

    // selected takes visual priority over hovered
    const showSel = selected != null && !isStale(selected, topologyMap);
    const entity  = showSel ? selected : hovered;

    if (!entity || entity.kind !== "face" || isStale(entity, topologyMap)) {
      hlMesh.visible = false;
      return;
    }

    const face = topologyMap.faces[entity.ordinal];
    if (!face || face.triangleEnd <= face.triangleStart) {
      hlMesh.visible = false;
      return;
    }

    const srcGeo = mesh.geometry;
    const srcPos = srcGeo.getAttribute("position") as THREE.BufferAttribute;
    const srcIdx = srcGeo.index;
    if (!srcIdx) { hlMesh.visible = false; return; }

    const triCount = face.triangleEnd - face.triangleStart;
    const posArr   = new Float32Array(triCount * 9);

    for (let t = 0; t < triCount; t++) {
      const base = (face.triangleStart + t) * 3;
      for (let v = 0; v < 3; v++) {
        const vi                  = srcIdx.getX(base + v);
        posArr[t * 9 + v * 3]     = srcPos.getX(vi);
        posArr[t * 9 + v * 3 + 1] = srcPos.getY(vi);
        posArr[t * 9 + v * 3 + 2] = srcPos.getZ(vi);
      }
    }

    const newGeo = new THREE.BufferGeometry();
    newGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));

    geoRef.current?.dispose();
    geoRef.current = newGeo;
    hlMesh.geometry = newGeo;

    const mat   = hlMesh.material as THREE.MeshBasicMaterial;
    mat.color.set(showSel ? "#10A37E" : "#7FC0AC");
    mat.opacity = showSel ? 0.5 : 0.25;

    hlMesh.visible = true;
  }, [selected, hovered, topologyMap, mesh]);

  useEffect(() => {
    return () => { geoRef.current?.dispose(); };
  }, []);

  return (
    <mesh ref={meshRef} visible={false} renderOrder={2}>
      <meshBasicMaterial
        transparent
        depthTest={false}
        side={THREE.DoubleSide}
        polygonOffset
        polygonOffsetFactor={-1}
        polygonOffsetUnits={-4}
      />
    </mesh>
  );
}
