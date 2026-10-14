/**
 * The build-progress feed behind the centred percentage in the viewport.
 *
 * A 71-part car takes minutes in OCCT. Without progress the UI can only say
 * "Building geometry…" for all of it, which is indistinguishable from a hang —
 * and from a model that is genuinely missing parts. These assert the two things
 * the overlay depends on: that it MOVES, and that it REACHES the end (so the
 * overlay clears rather than sticking on screen over a finished model).
 */
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { runScript } from "./executor";
import { evaluate } from "./evaluate";
import type { CadKernel } from "./kernel/types";

/**
 * A stand-in kernel: evaluate() only needs handles it can pass back to us and a
 * toMesh that returns something mesh-shaped. Using the real OCCT kernel here
 * would make the test take minutes, which is the very problem being tested.
 */
function stubKernel(): CadKernel<object> {
  const h = () => ({});
  const mesh = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
    return {
      mesh: new THREE.Mesh(g, new THREE.MeshBasicMaterial()),
      triangleCount: 1,
      topologyMap: {
        meshId: 0, faces: [], edges: [], vertices: [], bodies: [],
        faceIndexBuffer: new Uint32Array(), edgeSegmentBuffer: new Uint32Array(),
      },
    };
  };
  return new Proxy({} as CadKernel<object>, {
    get: (_t, prop) => (prop === "toMesh" ? mesh : h),
  });
}

const THREE_PARTS = `
a = box(10, 10, 10)
a = color(a, "#ff0000")
b = box(10, 10, 10)
b = translate(b, 20, 0, 0)
b = color(b, "#00ff00")
c = box(10, 10, 10)
c = translate(c, 40, 0, 0)
c = color(c, "#0000ff")
union(union(a, b), c)
`;

describe("evaluate — build progress", () => {
  it("reports monotonically and finishes at 100%", () => {
    const { node } = runScript(THREE_PARTS) as unknown as { node: never };
    const seen: Array<[number, number]> = [];
    evaluate(node, stubKernel(), { onProgress: (done, total) => seen.push([done, total]) });

    expect(seen.length).toBeGreaterThan(1);
    const total = seen[0]![1];
    // Three parts: built, tessellated, plus one slot for the merge.
    expect(total).toBe(3 * 2 + 1);
    // Never goes backwards — a bar that jumps back reads as broken.
    for (let i = 1; i < seen.length; i++) expect(seen[i]![0]).toBeGreaterThanOrEqual(seen[i - 1]![0]);
    // Starts at zero so the overlay can appear before any work lands...
    expect(seen[0]![0]).toBe(0);
    // ...and ENDS at the total, which is what lets the overlay clear instead of
    // sticking on screen over a model that is already displayed.
    expect(seen[seen.length - 1]![0]).toBe(total);
  });

  it("moves as soon as the FIRST part is picked up, not only when it completes", () => {
    // The body is usually part one and can dominate the whole build; reporting
    // only on completion left the bar on 0% for most of it.
    const { node } = runScript(THREE_PARTS) as unknown as { node: never };
    const seen: number[] = [];
    evaluate(node, stubKernel(), { onProgress: (done) => seen.push(done) });
    expect(seen[0]).toBe(0);
    expect(seen[1]).toBe(1);
  });
});
