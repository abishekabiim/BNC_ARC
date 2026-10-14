import { describe, it, expect, beforeAll } from "vitest";
import { loadOcctNode } from "../load-node";
import { OcctNodeOps } from "../occt-node-ops";
import { evalIR } from "../eval-ir";
import { compileDsl } from "../../dsl/index";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let oc: any;

beforeAll(async () => {
  oc = await loadOcctNode();
}, 60_000);

describe("evalIR", () => {
  it("evaluates a simple box program and returns a shape", () => {
    const result = compileDsl("b = box(100, 50, 30)\nb");
    expect(result.ok).toBe(true);

    const ops = new OcctNodeOps(oc);
    try {
      const shape = evalIR(result.program, ops);
      expect(shape).toBeDefined();
      expect(typeof shape.delete).toBe("function");
    } finally {
      ops.dispose();
    }
  });

  it("evaluates union(box, box) and returns a shape", () => {
    const result = compileDsl("a = box(10, 10, 10)\nb = box(5, 5, 5)\nunion(a, b)");
    expect(result.ok).toBe(true);

    const ops = new OcctNodeOps(oc);
    try {
      const shape = evalIR(result.program, ops);
      expect(shape).toBeDefined();
    } finally {
      ops.dispose();
    }
  });

  it("throws when program has no final value", () => {
    const result = compileDsl("");
    // Empty program — finalValue is null
    const ops = new OcctNodeOps(oc);
    try {
      expect(() => evalIR(result.program, ops)).toThrow("DSL program has no final value");
    } finally {
      ops.dispose();
    }
  });

  it('extrudes a circle sketch to produce a cylinder-like shape', async () => {
    const oc = await loadOcctNode();
    const ops = new OcctNodeOps(oc);
    try {
      const { compileDsl } = await import('../../dsl/index.js');
      const r = compileDsl(`
sk = sketch("xy")
sk.circle(0, 0, 10)
result = extrude(sk, 20)
result
`);
      expect(r.ok).toBe(true);
      expect(r.program.sketchCalls).toHaveLength(1);
      const shape = evalIR(r.program, ops);
      expect(shape).toBeDefined();
      expect(typeof shape).toBe('object');
    } finally {
      ops.dispose();
    }
  });
});
