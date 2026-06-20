/**
 * Verifies the Z-up (kernel/DSL) → Y-up (viewer) display rotation.
 *
 * Bug it guards: the model was rendered Z-up in a Y-up scene, so it lay on its
 * side and the orientation cube / front view orbited around the wrong axis.
 * MODEL_UP_ROTATION must map model +Z (up) → world +Y (up) and keep the model's
 * length axis (+X) unchanged.
 */

import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { MODEL_UP_ROTATION, modelToWorld } from "./orientation";

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

describe("orientation — Z-up model → Y-up viewer", () => {
  it("maps model up (+Z) to world up (+Y)", () => {
    const w = modelToWorld(new THREE.Vector3(0, 0, 1));
    expect(near(w.x, 0)).toBe(true);
    expect(near(w.y, 1)).toBe(true);
    expect(near(w.z, 0)).toBe(true);
  });

  it("keeps the length axis (+X) unchanged", () => {
    const w = modelToWorld(new THREE.Vector3(1, 0, 0));
    expect(near(w.x, 1)).toBe(true);
    expect(near(w.y, 0)).toBe(true);
    expect(near(w.z, 0)).toBe(true);
  });

  it("maps the ground plane (model z=0) onto world y=0", () => {
    // Several points on the model's ground plane must all land on world y=0,
    // so the model sits flat on the viewer's Y-up ground grid.
    for (const [x, y] of [[0, 0], [550, 75], [-550, -75]]) {
      const w = modelToWorld(new THREE.Vector3(x, y, 0));
      expect(near(w.y, 0)).toBe(true);
    }
  });

  it("places a wheel (model z=radius) above the ground in world Y", () => {
    const radius = 225;
    const w = modelToWorld(new THREE.Vector3(550, 0, radius));
    expect(near(w.y, radius)).toBe(true); // lifted up in world Y
    expect(near(w.x, 550)).toBe(true);    // still along the length axis
  });

  it("rotation preserves distances (rigid transform)", () => {
    const a = modelToWorld(new THREE.Vector3(-550, 0, 225));
    const b = modelToWorld(new THREE.Vector3(550, 0, 225));
    // Wheelbase in model space is 1100mm; must be preserved after rotation.
    expect(near(a.distanceTo(b), 1100)).toBe(true);
  });

  it("exposes a -90° rotation about X", () => {
    expect(MODEL_UP_ROTATION).toEqual([-Math.PI / 2, 0, 0]);
  });
});
