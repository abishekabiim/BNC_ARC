import * as THREE from "three";

/**
 * Z-up (kernel/DSL) → Y-up (viewer) bridge.
 *
 * The OpenCascade kernel and the DSL are Z-up: box height grows along +Z,
 * cylinders stand on the XY plane, and models grow upward in Z. The three.js
 * viewer — camera, OrbitControls, the drei ground Grid, and the GizmoViewcube
 * (whose "Top" label is the +Y face) — are all Y-up.
 *
 * Rendering Z-up geometry directly in the Y-up scene lays the model on its side
 * and makes the orientation cube and front view orbit around the wrong axis.
 * We bridge the two by displaying the model inside a group rotated -90° about X,
 * which maps model +Z (up) → world +Y (up). This is purely visual: the kernel
 * shape, topology map, and STEP export stay pure Z-up.
 */
export const MODEL_UP_ROTATION: [number, number, number] = [-Math.PI / 2, 0, 0];

const MODEL_UP_EULER = new THREE.Euler(...MODEL_UP_ROTATION);

/**
 * Map a model-space (Z-up) point into viewer world space (Y-up).
 * Returns a new vector; does not mutate the input.
 */
export function modelToWorld(p: THREE.Vector3): THREE.Vector3 {
  return p.clone().applyEuler(MODEL_UP_EULER);
}
