/**
 * evaluate.ts dispatch tests for loft and sweep.
 * Uses a mock kernel that records calls — no OCCT needed.
 */

import { describe, it, expect, vi } from "vitest";
import { build } from "./evaluate";
import type { CadKernel, MeshResult } from "./kernel/types";
import type { CadNode } from "./dsl";

const MESH_RESULT = {} as MeshResult;

function makeMockKernel(): CadKernel<string> {
  return {
    name: "mock",
    init: async () => {},
    box: () => "box",
    cylinder: () => "cyl",
    sphere: () => "sph",
    union: (a, b) => `union(${a},${b})`,
    subtract: (a, b) => `subtract(${a},${b})`,
    translate: (s) => `translate(${s})`,
    rotate: (s) => `rotate(${s})`,
    toMesh: () => MESH_RESULT,
    loft: vi.fn((_sketches) => "lofted"),
    sweep: vi.fn((_profile, _path) => "swept"),
  };
}

const RECT_SKETCH = { plane: "xy" as const, segments: [{ kind: "rect" as const, x: 0, y: 0, w: 100, h: 100 }] };
const CIRCLE_SKETCH = { plane: "xy" as const, segments: [{ kind: "circle" as const, cx: 0, cy: 0, r: 50 }] };

describe("build() dispatches loft node to kernel.loft", () => {
  it("calls kernel.loft with the sketch definitions", () => {
    const k = makeMockKernel();
    const node: CadNode = { type: "loft", sketches: [RECT_SKETCH, CIRCLE_SKETCH] };
    const result = build(node, k);
    expect(result).toBe("lofted");
    expect(k.loft).toHaveBeenCalledOnce();
    expect(k.loft).toHaveBeenCalledWith([RECT_SKETCH, CIRCLE_SKETCH]);
  });

  it("throws when kernel does not implement loft", () => {
    const k = makeMockKernel();
    delete (k as Partial<typeof k>).loft;
    const node: CadNode = { type: "loft", sketches: [RECT_SKETCH, CIRCLE_SKETCH] };
    expect(() => build(node, k)).toThrow("Active kernel does not support loft().");
  });
});

describe("build() dispatches sweep node to kernel.sweep", () => {
  it("calls kernel.sweep with profile and path sketch definitions", () => {
    const k = makeMockKernel();
    const node: CadNode = { type: "sweep", profile: CIRCLE_SKETCH, path: RECT_SKETCH };
    const result = build(node, k);
    expect(result).toBe("swept");
    expect(k.sweep).toHaveBeenCalledOnce();
    expect(k.sweep).toHaveBeenCalledWith(CIRCLE_SKETCH, RECT_SKETCH);
  });

  it("throws when kernel does not implement sweep", () => {
    const k = makeMockKernel();
    delete (k as Partial<typeof k>).sweep;
    const node: CadNode = { type: "sweep", profile: CIRCLE_SKETCH, path: RECT_SKETCH };
    expect(() => build(node, k)).toThrow("Active kernel does not support sweep().");
  });
});
