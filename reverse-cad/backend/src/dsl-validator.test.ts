/**
 * STEP 9 — DSL validator regression suite.
 *
 * Verifies that:
 *   1. All existing legacy operations (box, cylinder, sphere, union, subtract,
 *      translate, rotateX/Y/Z) continue to be accepted.
 *   2. All new ForgeCAD operations (sketch, extrude, revolve, fillet, chamfer,
 *      circularPattern, linearPattern, mirror, Param.number) are accepted.
 *   3. extrude() and revolve() satisfy the primitive-check gate so DSL that
 *      uses only these (without box/cylinder/sphere) is still valid.
 *   4. Blocked constructs (loops, functions, arrow functions, new, dynamic
 *      import) are still rejected.
 *   5. The last-line shape-expression requirement is preserved.
 *   6. Backward-compatibility: empty input and the canonical coffee mug DSL
 *      behave as before.
 */

import { describe, it, expect } from "vitest";
import { validateDsl } from "./dsl-validator";
import { DSL_SPEC } from "./dsl-spec";

// ─────────────────────────────────────────────────────────────────────────────
// 1. Existing operations remain valid
// ─────────────────────────────────────────────────────────────────────────────

describe("validateDsl — existing operations remain valid", () => {
  it("accepts box(w, d, h) as a standalone expression", () => {
    expect(validateDsl("box(100, 60, 40)").ok).toBe(true);
  });

  it("accepts cylinder(h, r) with two arguments", () => {
    expect(validateDsl("cylinder(80, 30)").ok).toBe(true);
  });

  it("accepts cylinder(h, rBottom, rTop) cone frustum variant", () => {
    expect(validateDsl("cylinder(60, 25, 10)").ok).toBe(true);
  });

  it("accepts sphere(r)", () => {
    expect(validateDsl("sphere(25)").ok).toBe(true);
  });

  it("accepts union(a, b)", () => {
    const code = "a = box(20, 20, 20)\nb = sphere(15)\nunion(a, b)";
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts subtract(a, b)", () => {
    const code = "outer = cylinder(50, 30)\nbore = cylinder(52, 10)\nsubtract(outer, bore)";
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts translate, rotateX, rotateY, rotateZ", () => {
    const code = [
      "c = cylinder(40, 20)",
      "c = rotateX(c, 90)",
      "c = rotateY(c, 45)",
      "c = rotateZ(c, 30)",
      "c = translate(c, 10, 20, 30)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts a multi-line DSL using all legacy operations together", () => {
    const code = [
      "base = box(100, 80, 20)",
      "post = cylinder(60, 10)",
      "ball = sphere(12)",
      "post = translate(post, 0, 0, 20)",
      "ball = translate(ball, 0, 0, 92)",
      "r1 = union(base, post)",
      "r1 = subtract(r1, cylinder(62, 5))",
      "union(r1, ball)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. New ForgeCAD operations are accepted
// ─────────────────────────────────────────────────────────────────────────────

describe("validateDsl — new ForgeCAD operations accepted", () => {
  it("accepts extrude(sk, depth)", () => {
    const code = [
      'sk = sketch("xz")',
      "sk.line(0, 0, 20, 0)",
      "sk.line(20, 0, 20, 30)",
      "sk.line(20, 30, 0, 30)",
      "sk.line(0, 30, 0, 0)",
      "extrude(sk, 50)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts revolve(sk)", () => {
    const code = [
      'sk = sketch("xz")',
      "sk.line(10, 0, 40, 0)",
      "sk.line(40, 0, 40, 30)",
      "sk.line(40, 30, 10, 30)",
      "sk.line(10, 30, 10, 0)",
      "revolve(sk)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts fillet(shape, radius)", () => {
    const code = "body = box(40, 30, 20)\nfillet(body, 3)";
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts chamfer(shape, distance)", () => {
    const code = "body = cylinder(40, 20)\nchamfer(body, 3)";
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts circularPattern(shape, count)", () => {
    const code = [
      "spoke = box(60, 8, 12)",
      "spoke = translate(spoke, 30, 0, 0)",
      "hub = cylinder(14, 14)",
      "spokes = circularPattern(spoke, 6)",
      "union(hub, spokes)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts linearPattern(shape, count, dx)", () => {
    const code = [
      "bolt = cylinder(20, 4)",
      "plate = box(150, 30, 10)",
      "bolt = translate(bolt, -60, 0, 10)",
      "bolts = linearPattern(bolt, 5, 30)",
      "union(plate, bolts)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it('accepts mirror(shape, "yz")', () => {
    const code = [
      "half = box(60, 100, 30)",
      "half = translate(half, 30, 0, 0)",
      'mirror(half, "yz")',
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts Param.number usage", () => {
    const code = [
      'R = Param.number("Radius", 40)',
      "outer = cylinder(50, R)",
      "inner = cylinder(52, 20)",
      "subtract(outer, inner)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts sketch method calls as standalone expression statements", () => {
    const code = [
      'sk = sketch("xz")',
      "sk.rectangle(8, 0, 20, 20)",
      "revolve(sk)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. extrude / revolve satisfy the primitive-check gate
// ─────────────────────────────────────────────────────────────────────────────

describe("validateDsl — extrude/revolve satisfy primitive check", () => {
  it("accepts DSL using only extrude() — no box/cylinder/sphere required", () => {
    const code = [
      'sk = sketch("xy")',
      "sk.circle(0, 0, 25)",
      "extrude(sk, 40)",
    ].join("\n");
    const result = validateDsl(code);
    expect(result.ok).toBe(true);
  });

  it("accepts DSL using only revolve() — no box/cylinder/sphere required", () => {
    const code = [
      'sk = sketch("xz")',
      "sk.line(5, 0, 30, 0)",
      "sk.line(30, 0, 30, 25)",
      "sk.line(30, 25, 5, 25)",
      "sk.line(5, 25, 5, 0)",
      "revolve(sk)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("rejects DSL that uses no shape-creating operations (only union/fillet etc.)", () => {
    const code = "r = union(a, b)\nr = fillet(r, 5)";
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("shape operation");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Blocked constructs are still rejected
// ─────────────────────────────────────────────────────────────────────────────

describe("validateDsl — blocked constructs are still rejected", () => {
  it("rejects while loops", () => {
    const code = "body = box(10, 10, 10)\nwhile(true){}\nunion(body, body)";
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("while");
  });

  it("rejects for loops", () => {
    const code = "body = box(10, 10, 10)\nfor(var i=0;i<3;i++){}\nunion(body, body)";
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("for");
  });

  it("rejects function declarations", () => {
    const code = "body = box(10, 10, 10)\nfunction foo(){}\nunion(body, body)";
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("function");
  });

  it("rejects arrow functions", () => {
    const code = "body = box(10, 10, 10)\nfoo = () => box(1, 1, 1)\nunion(body, body)";
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("arrow");
  });

  it("rejects new expressions", () => {
    const code = "body = new box(10, 10, 10)\nunion(body, body)";
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("new");
  });

  it("rejects dynamic import()", () => {
    const code = "x = import('./foo')\nbody = box(10, 10, 10)\nunion(body, body)";
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("import");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Last-line shape-expression requirement
// ─────────────────────────────────────────────────────────────────────────────

describe("validateDsl — last-line check", () => {
  it("accepts a bare function call on the last line", () => {
    const code = "a = box(80, 50, 30)\nunion(a, a)";
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts an assignment expression on the last line", () => {
    const code = "a = box(80, 50, 30)\nresult = union(a, a)";
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts a return statement on the last line (legacy format)", () => {
    const code = "const body = box(80, 50, 30);\nreturn body;";
    expect(validateDsl(code).ok).toBe(true);
  });

  it("rejects a bare numeric literal as the last line", () => {
    const code = "body = box(80, 50, 30)\ntranslated = translate(body, 0, 0, 0)\n42";
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("Last line");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Backward-compatibility meta-checks
// ─────────────────────────────────────────────────────────────────────────────

describe("validateDsl — backward compatibility", () => {
  it("rejects empty DSL input and reports an empty-input error", () => {
    const result = validateDsl("");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/empty/i);
  });

  it("accepts the canonical coffee mug DSL (no new operations)", () => {
    const mug = [
      "outer = cylinder(95, 48)",
      "inner = cylinder(88, 41)",
      "inner = translate(inner, 0, 0, 7)",
      "body = subtract(outer, inner)",
      "ringO = cylinder(14, 28)",
      "ringI = cylinder(20, 18)",
      "ring = subtract(ringO, ringI)",
      "ring = rotateX(ring, 90)",
      "handle = translate(ring, 55, 0, 52)",
      "union(body, handle)",
    ].join("\n");
    expect(validateDsl(mug).ok).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. DSL_SPEC examples validate successfully (regression guard)
// ─────────────────────────────────────────────────────────────────────────────

describe("DSL_SPEC examples validate successfully", () => {
  function getSpecExamples(): Array<[string, string]> {
    const entries: Array<[string, string]> = [];
    for (const section of DSL_SPEC.split(/\n### /).slice(1)) {
      const nl = section.indexOf("\n");
      entries.push([section.slice(0, nl).trim(), section.slice(nl + 1).trim()]);
    }
    return entries;
  }

  const examples = getSpecExamples();

  it("DSL_SPEC contains exactly 14 examples", () => {
    expect(examples).toHaveLength(14);
  });

  for (const [name, code] of examples) {
    it(`passes validateDsl: ${name}`, () => {
      const result = validateDsl(code);
      expect(result.ok, `Expected ok=true but got error: ${result.error}`).toBe(true);
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. P0.1 — Undefined variable check
// ─────────────────────────────────────────────────────────────────────────────

describe("validateDsl — P0.1 undefined variable check", () => {
  it("rejects a variable used on the RHS that is never defined", () => {
    const code = [
      "a = box(10, 10, 10)",
      "b = union(a, z)",   // z is never defined
      "union(a, b)",
    ].join("\n");
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('"z"');
  });

  it("rejects case-mismatched name: defines wheelFront, uses wheel_front", () => {
    const code = [
      "frame = box(500, 30, 280)",
      "wheelFront = cylinder(40, 330)",
      "assembly = union(wheel_front, frame)",  // wheel_front ≠ wheelFront
    ].join("\n");
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('"wheel_front"');
  });

  it("rejects a forward reference — variable used before its defining line", () => {
    const code = [
      "assembly = union(a, b)",  // a and b not yet defined
      "a = box(10, 10, 10)",
      "b = cylinder(10, 5)",
    ].join("\n");
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('"a"');
  });

  it("rejects a self-reference on the first definition line", () => {
    const code = [
      "x = box(10, 10, 10)",
      "body = union(body, x)",  // body not defined before this line
    ].join("\n");
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('"body"');
  });

  it("accepts re-assignment using the same variable when previously defined", () => {
    const code = [
      "body = box(100, 80, 20)",
      "post = cylinder(60, 10)",
      "body = union(body, post)",  // body IS defined on line 1 — valid re-assignment
      "union(body, post)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts inline DSL-scope calls as function arguments without prior definition", () => {
    const code = [
      "rim = cylinder(20, 60)",
      "core = subtract(rim, cylinder(20, 15))",  // inline cylinder() is always in scope
      "fillet(core, 2)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts Param.number — Param is always in scope, .number is a property access", () => {
    const code = [
      'R = Param.number("Radius", 40)',
      "outer = cylinder(50, R)",
      "inner = cylinder(52, 20)",
      "subtract(outer, inner)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("does not flag sketch method calls as undefined — sk.line is a property access", () => {
    const code = [
      'sk = sketch("xz")',
      "sk.line(10, 0, 40, 0)",
      "sk.line(40, 0, 40, 30)",
      "sk.line(40, 30, 10, 30)",
      "sk.line(10, 30, 10, 0)",
      "revolve(sk)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("accepts Math.round and similar globals without requiring a prior definition", () => {
    const code = [
      "body = box(100, 100, 100)",
      "body = translate(body, Math.round(50), 0, 0)",
      "fillet(body, 2)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("does not flag string literal contents as identifier references", () => {
    // The word "undefined_name" inside quotes must never be treated as a variable reference
    const code = [
      'W = Param.number("undefined_name", 100)',
      "base = box(W, 60, 40)",
      "cylinder(20, 10)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("reports the line number of the first undefined reference", () => {
    const code = [
      "a = box(10, 10, 10)",
      "b = cylinder(5, 5)",
      "c = union(a, missing)",  // missing is undefined — line 3
      "union(b, c)",
    ].join("\n");
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("line 3");
  });

  it("reports the first undefined reference encountered, not subsequent ones", () => {
    const code = [
      "a = union(x, y)",  // x is encountered first — y should not appear in the error
      "cylinder(10, 5)",
    ].join("\n");
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('"x"');
    expect(result.error).not.toContain('"y"');
  });

  it("does not flag the exponent letter in scientific-notation literals", () => {
    // 1e-3 / 2.5e3 must not be parsed as a reference to a variable named `e`.
    const code = [
      "tol = box(1e-3, 2.5e3, 1.0E+2)",
      "body = cylinder(5e1, 3e0)",
      "union(tol, body)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("does not flag leading-dot floats or hex literals", () => {
    const code = [
      "a = box(.5, .25e2, 10)",
      "b = cylinder(0xFF, 5)",
      "union(a, b)",
    ].join("\n");
    expect(validateDsl(code).ok).toBe(true);
  });

  it("still rejects a genuine undefined var named `e` (not part of a number)", () => {
    const code = [
      "a = box(10, 10, 10)",
      "b = union(a, e)",  // bare `e` — genuinely undefined
      "union(a, b)",
    ].join("\n");
    const result = validateDsl(code);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('"e"');
  });
});
