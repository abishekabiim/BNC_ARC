import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { featureEdges } from "./feature-edges";

const read = (g: THREE.BufferGeometry, options = {}) =>
  featureEdges(g.getAttribute("position").array as ArrayLike<number>, g.index ? (g.index.array as ArrayLike<number>) : null, options);

/** The segments as sorted "x,y,z x,y,z" strings (ends in a fixed order), so that two readings can be compared. */
function segments(found: Float32Array | null): string[] {
  if (!found) return [];
  const out: string[] = [];
  const at = (i: number) => [found[i]!, found[i + 1]!, found[i + 2]!].map((v) => (Math.abs(v) < 1e-6 ? 0 : v).toFixed(3)).join(",");
  for (let i = 0; i < found.length; i += 6) out.push([at(i), at(i + 3)].sort().join(" "));
  return out.sort();
}

describe("the edges of a part, read from its triangles", () => {
  it("a box meshed face by face has its 12 edges, and no diagonal of a face", () => {
    const box = new THREE.BoxGeometry(10, 20, 30);           // 24 vertices: four of its own per face
    const found = segments(read(box));
    expect(found).toHaveLength(12);
    expect(new Set(found).size).toBe(12);
    // every one runs along one axis only
    for (const s of found) {
      const [a, b] = s.split(" ").map((p) => p.split(",").map(Number));
      expect(a!.filter((v, i) => Math.abs(v - b![i]!) > 1e-6)).toHaveLength(1);
    }
  });

  it("a cylinder has its two rims: neither the seam of its side nor the spokes of its caps", () => {
    const n = 24;
    const cyl = new THREE.CylinderGeometry(5, 5, 12, n);     // the side closes on itself along a seam
    const found = segments(read(cyl));
    expect(found).toHaveLength(2 * n);
    for (const s of found) {
      const [a, b] = s.split(" ").map((p) => p.split(",").map(Number));
      expect(a![1]).toBe(b![1]);                             // each stays at one height (the axis is y)
      expect(Math.hypot(a![0]!, a![2]!)).toBeCloseTo(5, 2);  // and on the rim
    }
  });

  it("a sphere has no edge at all", () => {
    expect(read(new THREE.SphereGeometry(8, 32, 16))).toHaveLength(0);
  });

  it("an edge between two faces is drawn where they are tangent too", () => {
    // Two squares side by side in one plane, each with vertices of its own: the line between them is an edge of the part.
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
      1, 0, 0, 2, 0, 0, 2, 1, 0, 1, 1, 0,
    ], 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const found = segments(read(g));
    expect(found).toContain("1.000,0.000,0.000 1.000,1.000,0.000");
    expect(found).toHaveLength(7);                           // the six of the rim, and the one between
  });

  it("the rim of an open face is drawn", () => {
    expect(segments(read(new THREE.PlaneGeometry(4, 4, 2, 2)))).toHaveLength(8);
  });

  it("a mesh without faces (a triangle soup) is read by the angle its triangles meet at", () => {
    const soup = new THREE.BoxGeometry(10, 20, 30).toNonIndexed();
    expect(segments(read(soup))).toEqual(segments(read(new THREE.BoxGeometry(10, 20, 30))));
    // a soup cylinder: 24 sides meet at 15 degrees - below the 30 it takes, so only the rims are drawn
    const cyl = segments(read(new THREE.CylinderGeometry(5, 5, 12, 24).toNonIndexed()));
    expect(cyl).toHaveLength(48);
    // and with the angle set below that, the 24 lines down its side as well
    expect(segments(read(new THREE.CylinderGeometry(5, 5, 12, 24).toNonIndexed(), { creaseDeg: 10 }))).toHaveLength(72);
  });

  it("one closed skin with every vertex shared is read the same way", () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
    ], 3));
    g.setIndex([
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4,
      1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
    ]);
    expect(segments(read(g))).toHaveLength(12);
  });

  it("a mesh too large to be read gives null, not a long wait", () => {
    expect(read(new THREE.BoxGeometry(1, 1, 1), { maxTriangles: 4 })).toBeNull();
    expect(read(new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), { maxSoupTriangles: 4 })).toBeNull();
  });

  it("an empty mesh has no edges", () => {
    expect(featureEdges(new Float32Array(0), null)).toHaveLength(0);
  });
});
