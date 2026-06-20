import type { ParsedShape } from "../occt/kernel.types.js";
import type { FaceAccessor } from "../occt/kernel.types.js";

/**
 * Face detection = topological enumeration of faces from the parsed shape.
 * In Phase 1 this is a thin wrapper over the kernel's face iterator, but it is
 * its own service so later phases (filtering seam faces, merging coplanar faces,
 * adjacency graph seeding) have a home without touching the kernel.
 */
export class FaceDetectionService {
  /**
   * Visit each detected face. The accessor is only valid inside the callback.
   * Returns the number of faces visited.
   */
  detect(shape: ParsedShape, onFace: (face: FaceAccessor, index: number) => void): number {
    let count = 0;
    shape.forEachFace((face, index) => {
      onFace(face, index);
      count = index + 1;
    });
    return count;
  }
}

export const faceDetectionService = new FaceDetectionService();
