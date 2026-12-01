import * as THREE from "three";
import { MeshBVH, acceleratedRaycast } from "three-mesh-bvh";

// Patch once at module load time.
// acceleratedRaycast falls back to the default raycast when boundsTree is absent,
// so applying it globally is safe.
THREE.Mesh.prototype.raycast = acceleratedRaycast as typeof THREE.Mesh.prototype.raycast;

export function buildBVH(geometry: THREE.BufferGeometry): void {
  if (!geometry.boundsTree) {
    // indirect: a plain MeshBVH REORDERS the geometry's index to build itself, and then a hit's faceIndex no
    // longer matches the topology's faceIndexBuffer or the face triangle ranges the highlights draw — a click on
    // a wall resolved to a tiny round face somewhere else. Indirect keeps the index as the kernel wrote it.
    // (three-mesh-bvh 0.8 has the option, its typings do not.)
    geometry.boundsTree = new MeshBVH(geometry, { indirect: true } as ConstructorParameters<typeof MeshBVH>[1]);
  }
}

export function hasBVH(geometry: THREE.BufferGeometry): boolean {
  return geometry.boundsTree != null;
}
