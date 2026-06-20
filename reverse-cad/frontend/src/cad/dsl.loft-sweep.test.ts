/**
 * IR wiring tests for loft, sweep, and spline.
 * Verifies that the DSL scope correctly builds the IR nodes — no OCCT needed.
 */

import { describe, it, expect } from "vitest";
import { createDslScope } from "./dsl";

describe("loft() IR node", () => {
  it("builds a loft node with 2 sketches", () => {
    const { sketch, loft } = createDslScope();
    const sk1 = sketch("xy").rectangle(0, 0, 100, 100);
    const sk2 = sketch("xy").rectangle(0, 0, 50, 50);
    const shape = loft(sk1, sk2);
    expect(shape.node.type).toBe("loft");
    if (shape.node.type === "loft") {
      expect(shape.node.sketches).toHaveLength(2);
      expect(shape.node.sketches[0]?.plane).toBe("xy");
      expect(shape.node.sketches[1]?.plane).toBe("xy");
    }
  });

  it("builds a loft node with 3 sketches", () => {
    const { sketch, loft } = createDslScope();
    const sk1 = sketch("xy").circle(0, 0, 50);
    const sk2 = sketch("xy").circle(0, 0, 80);
    const sk3 = sketch("xy").circle(0, 0, 30);
    const shape = loft(sk1, sk2, sk3);
    expect(shape.node.type).toBe("loft");
    if (shape.node.type === "loft") {
      expect(shape.node.sketches).toHaveLength(3);
    }
  });

  it("throws when fewer than 2 sketches are passed", () => {
    const { sketch, loft } = createDslScope();
    const sk = sketch("xy").circle(0, 0, 50);
    expect(() => loft(sk)).toThrow("loft() requires at least 2 sketches.");
  });
});

describe("sweep() IR node", () => {
  it("builds a sweep node with profile and path", () => {
    const { sketch, sweep } = createDslScope();
    const profile = sketch("xy").circle(0, 0, 20);
    const path    = sketch("xz").arc(0, 0, 200, 0, 90);
    const shape = sweep(profile, path);
    expect(shape.node.type).toBe("sweep");
    if (shape.node.type === "sweep") {
      expect(shape.node.profile.plane).toBe("xy");
      expect(shape.node.path.plane).toBe("xz");
    }
  });
});

describe("sk.spline() segment", () => {
  it("adds a spline segment to the sketch definition", () => {
    const { sketch } = createDslScope();
    const sk = sketch("xy").spline([[0, 0], [50, 100], [100, 0]]);
    const def = sk.toDef();
    expect(def.segments).toHaveLength(1);
    expect(def.segments[0]?.kind).toBe("spline");
    if (def.segments[0]?.kind === "spline") {
      expect(def.segments[0].points).toHaveLength(3);
    }
  });
});
