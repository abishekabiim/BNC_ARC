import { useMemo, useEffect } from "react";
import * as THREE from "three";
import type { TopologyMap, EntityRef } from "../cad/topology/types";

interface Props {
  topologyMap: TopologyMap | null;
  hovered:     EntityRef | null;
  selected:    EntityRef | null;
}

function buildEdgeLines(
  ordinal: number,
  topo: TopologyMap,
  color: string,
): THREE.LineSegments | null {
  const edge = topo.edges[ordinal];
  if (!edge || edge.polyline.length < 2) return null;
  const positions: number[] = [];
  for (let i = 0; i < edge.polyline.length - 1; i++) {
    const p0 = edge.polyline[i];
    const p1 = edge.polyline[i + 1];
    positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({ color, depthTest: false });
  const lines = new THREE.LineSegments(geo, mat);
  lines.renderOrder = 3;
  return lines;
}

export function EdgeHighlight({ topologyMap, hovered, selected }: Props) {
  const hoveredOrdinal  = hovered?.kind  === "edge" ? hovered.ordinal  : null;
  const selectedOrdinal = selected?.kind === "edge" ? selected.ordinal : null;

  // Selected always renders in emerald. Sage only when hovering a different edge.
  const hoveredLines = useMemo(() => {
    if (!topologyMap || hoveredOrdinal == null) return null;
    if (hoveredOrdinal === selectedOrdinal) return null; // selected (blue) takes precedence
    return buildEdgeLines(hoveredOrdinal, topologyMap, "#7FC0AC"); // sage
  }, [topologyMap, hoveredOrdinal, selectedOrdinal]);

  const selectedLines = useMemo(() => {
    if (!topologyMap || selectedOrdinal == null) return null;
    return buildEdgeLines(selectedOrdinal, topologyMap, "#10A37E"); // emerald
  }, [topologyMap, selectedOrdinal]);

  useEffect(() => {
    return () => { hoveredLines?.geometry.dispose(); };
  }, [hoveredLines]);

  useEffect(() => {
    return () => { selectedLines?.geometry.dispose(); };
  }, [selectedLines]);

  return (
    <>
      {hoveredLines  && <primitive object={hoveredLines}  />}
      {selectedLines && <primitive object={selectedLines} />}
    </>
  );
}
