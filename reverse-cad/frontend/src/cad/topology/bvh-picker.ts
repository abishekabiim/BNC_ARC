import * as THREE from "three";
import { MeshBVH, acceleratedRaycast } from "three-mesh-bvh";

// Patch once at module load time.
// acceleratedRaycast falls back to the default raycast when boundsTree is absent,
// so applying it globally is safe.
THREE.Mesh.prototype.raycast = acceleratedRaycast as typeof THREE.Mesh.prototype.raycast;

export function buildBVH(geometry: THREE.BufferGeometry): void {
  if (!geometry.boundsTree) {
    geometry.boundsTree = new MeshBVH(geometry);
  }
}

export function hasBVH(geometry: THREE.BufferGeometry): boolean {
  return geometry.boundsTree != null;
}
