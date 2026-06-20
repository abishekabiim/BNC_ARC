import { unpackFaceRef, type TopologyMap, type EntityRef } from "./types";
import { topoNameFromFace, topoNameFromEdge } from "./topo-naming";

export function resolveFaceHit(
  faceIndex: number | null | undefined,
  topo: TopologyMap,
): EntityRef | null {
  if (faceIndex == null) return null;
  const packed = topo.faceIndexBuffer[faceIndex];
  if (packed == null) return null;
  const { faceOrdinal } = unpackFaceRef(packed);
  if (faceOrdinal >= topo.faces.length) return null;
  const face = topo.faces[faceOrdinal];
  if (!face) return null;
  return {
    kind:     "face",
    ordinal:  faceOrdinal,
    stableId: face.stableId,
    meshId:   topo.meshId,
    name:     face.stableId ? topoNameFromFace(face) : undefined,
  };
}

/**
 * Resolve a LineSegments intersection index to an edge EntityRef.
 * THREE.LineSegments raycaster sets intersection.index to the start-vertex
 * index of the nearest segment; divide by 2 to get the segment ordinal,
 * then look up edgeSegmentBuffer for the edge ordinal.
 */
export function resolveEdgeHit(
  lineIndex: number | null | undefined,
  topo: TopologyMap,
): EntityRef | null {
  if (lineIndex == null) return null;
  const segmentOrdinal = Math.floor(lineIndex / 2);
  const edgeOrdinal = topo.edgeSegmentBuffer[segmentOrdinal];
  if (edgeOrdinal == null) return null;
  if (edgeOrdinal >= topo.edges.length) return null;
  const edge = topo.edges[edgeOrdinal];
  if (!edge) return null;
  return {
    kind:     "edge",
    ordinal:  edgeOrdinal,
    stableId: edge.stableId,
    meshId:   topo.meshId,
    name:     edge.stableId ? topoNameFromEdge(edge) : undefined,
  };
}

/**
 * Resolve a Points intersection index to a vertex EntityRef.
 * THREE.Points raycaster sets intersection.index to the point index,
 * which equals the vertex ordinal because vertexPointsObject is built
 * in vertices[] ordinal order.
 */
export function resolveVertexHit(
  pointIndex: number | null | undefined,
  topo: TopologyMap,
): EntityRef | null {
  if (pointIndex == null) return null;
  if (pointIndex >= topo.vertices.length) return null;
  const vertex = topo.vertices[pointIndex];
  if (!vertex) return null;
  return {
    kind:     "vertex",
    ordinal:  pointIndex,
    stableId: vertex.stableId,
    meshId:   topo.meshId,
  };
}

/**
 * Returns true when a previously resolved EntityRef is no longer valid against
 * the current topology. Checks meshId first (fast path for same-regen refs),
 * then falls back to stableId lookup so refs that survived a regen are not
 * incorrectly marked stale.
 */
export function isStale(ref: EntityRef | null, topo: TopologyMap | null): boolean {
  if (!ref || !topo) return true;

  // Same mesh generation: ordinal is still valid.
  if (ref.meshId === topo.meshId) return false;

  // Different mesh generation: check whether stableId survived the regen.
  if (ref.stableId) {
    const records =
      ref.kind === "face"   ? topo.faces   :
      ref.kind === "edge"   ? topo.edges   :
                              topo.vertices;
    return !records.some((r) => r.stableId === ref.stableId);
  }

  // No stableId (legacy ref): fall back to ordinal bounds check.
  if (ref.kind === "face")   return ref.ordinal >= topo.faces.length;
  if (ref.kind === "edge")   return ref.ordinal >= topo.edges.length;
  if (ref.kind === "vertex") return ref.ordinal >= topo.vertices.length;
  return false;
}
