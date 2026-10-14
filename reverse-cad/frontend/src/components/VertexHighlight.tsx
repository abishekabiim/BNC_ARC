import { useMemo } from "react";
import * as THREE from "three";
import type { TopologyMap, EntityRef } from "../cad/topology/types";

interface Props {
  topologyMap: TopologyMap | null;
  hovered:     EntityRef | null;
  selected:    EntityRef | null;
}

const sphereGeo = new THREE.SphereGeometry(1.8, 10, 8);

function buildSphere(
  ordinal: number,
  topo: TopologyMap,
  color: string,
): THREE.Mesh | null {
  const vertex = topo.vertices[ordinal];
  if (!vertex) return null;
  const mat  = new THREE.MeshBasicMaterial({ color, depthTest: false });
  const mesh = new THREE.Mesh(sphereGeo, mat);
  mesh.position.set(vertex.position.x, vertex.position.y, vertex.position.z);
  mesh.renderOrder = 4;
  return mesh;
}

export function VertexHighlight({ topologyMap, hovered, selected }: Props) {
  const hoveredOrdinal  = hovered?.kind  === "vertex" ? hovered.ordinal  : null;
  const selectedOrdinal = selected?.kind === "vertex" ? selected.ordinal : null;

  // Selected always renders in emerald. Sage only when hovering a different vertex.
  const hoveredSphere = useMemo(() => {
    if (!topologyMap || hoveredOrdinal == null) return null;
    if (hoveredOrdinal === selectedOrdinal) return null;
    return buildSphere(hoveredOrdinal, topologyMap, "#7FC0AC");
  }, [topologyMap, hoveredOrdinal, selectedOrdinal]);

  const selectedSphere = useMemo(() => {
    if (!topologyMap || selectedOrdinal == null) return null;
    return buildSphere(selectedOrdinal, topologyMap, "#10A37E");
  }, [topologyMap, selectedOrdinal]);

  return (
    <>
      {hoveredSphere  && <primitive object={hoveredSphere}  />}
      {selectedSphere && <primitive object={selectedSphere} />}
    </>
  );
}
