/**
 * The picking BVH must not reorder the mesh: a hit's faceIndex is looked up in the topology's faceIndexBuffer,
 * which follows the triangle order the kernel wrote. A plain MeshBVH reorders the index, and a click on a wall
 * of a sheet part resolved to a tiny round face elsewhere.
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildBVH } from "./bvh-picker";

describe("picking BVH", () => {
  it("keeps the triangle order, so a hit names the triangle that was hit", () => {
    const g = new THREE.BoxGeometry(10, 10, 10, 8, 8, 8);
    const before = Array.from(g.index!.array);
    buildBVH(g);
    expect(Array.from(g.index!.array)).toEqual(before);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    const hit = new THREE.Raycaster(new THREE.Vector3(2.3, 1.7, 20), new THREE.Vector3(0, 0, -1)).intersectObject(mesh)[0]!;
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const v = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, before[i]!);
    const tri = new THREE.Triangle(v(3 * hit.faceIndex!), v(3 * hit.faceIndex! + 1), v(3 * hit.faceIndex! + 2));
    expect(tri.containsPoint(hit.point)).toBe(true);
    expect(Math.abs(tri.getPlane(new THREE.Plane()).distanceToPoint(hit.point))).toBeLessThan(1e-9);
  });
});
