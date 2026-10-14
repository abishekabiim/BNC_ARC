import { describe, it, expect } from "vitest";
import { validateDsl } from "./validator";

/**
 * The shape-usage guard. `loft` and `sweep` belong in it: the DSL spec tells
 * authors extrude() is an open shell and a profiled plate must be built as
 * loft(profile@z0, profile@z1) — so rejecting a loft-only script rejected the
 * construction the spec mandates.
 */
describe("validateDsl — shape-usage guard", () => {
  const loftOnly = `
skA = sketch("xz", 0)
skA.line(0, 0, 20, 0)
skA.arc(20, 5, 5, -90, 90)
skA.line(20, 10, 0, 10)
skA.arc(0, 5, 5, 90, 270)
skB = sketch("xz", 6)
skB.line(0, 0, 20, 0)
skB.arc(20, 5, 5, -90, 90)
skB.line(20, 10, 0, 10)
skB.arc(0, 5, 5, 90, 270)
part = loft(skA, skB)
`.trim();

  it("accepts a loft-only profiled plate — no token primitive needed", () => {
    expect(validateDsl(loftOnly).ok).toBe(true);
  });

  it("accepts sweep, and the primitives it always did", () => {
    expect(validateDsl('p = sketch("xy")\nq = sketch("xz")\npart = sweep(p, q)').ok).toBe(true);
    for (const s of ["box(1,2,3)", "cylinder(5, 2)", "sphere(4)", "revolve(sk)", "sheet(2)", "extrude(sk, 5)"]) {
      expect(validateDsl(`part = ${s}`).ok).toBe(true);
    }
  });

  it("still rejects a script that produces no geometry at all", () => {
    const r = validateDsl('sk = sketch("xz")\nsk.line(0, 0, 1, 1)');
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.error).toMatch(/at least one shape/);
    expect(r.ok === false && r.error).toMatch(/loft/);   // the message names what is allowed
  });
});
