/**
 * A script read out of an imported STEP is built with the app's own kernel before it is offered.
 */
import { describe, expect, it } from "vitest";
import { buildScript, differs, parseBuild } from "./script-check";

describe("what the build tool printed", () => {
  it("a build: its volume and size", () => {
    expect(parseBuild("coloured parts: 0\nROOT SIZE: 82.60 x 82.57 x 300.00 mm  (W x D x H)\nVOLUME: 1078662.2 mm3\n"))
      .toEqual({ kind: "built", volume: 1078662.2, size: [82.6, 82.57, 300] });
  });

  it("a boolean the kernel got wrong, caught by its own checks", () => {
    const b = parseBuild("ROOT FAILED :: subtract() reported success but the result is BIGGER than what it cut from\n  target: ...\n");
    expect(b).toEqual({ kind: "failed", reason: "subtract() reported success but the result is BIGGER than what it cut from" });
  });

  it("a script that does not run", () => {
    expect(parseBuild("junk\nError: Runtime error in DSL: body2 is not defined\n")).toEqual({ kind: "failed", reason: "Runtime error in DSL: body2 is not defined" });
  });
});

describe("is what was built the part?", () => {
  const size = [82.6, 82.6, 300];
  it("yes, within the tolerance", () => {
    expect(differs({ kind: "built", volume: 1078662.2, size: [82.6, 82.57, 300] }, 1078660.6, size, 0.005)).toBeNull();
  });

  it("no: a cut that came back corrupt has a negative volume and raises no error", () => {
    expect(differs({ kind: "built", volume: -3601.4, size: [82.57, 82.52, 269.05] }, 1078660.6, size, 0.005)).toMatch(/volume -3601\.4/);
  });

  it("no: material lost", () => {
    expect(differs({ kind: "built", volume: 40223.1, size: [80.11, 77.03, 29.81] }, 1078660.6, size, 0.005)).toMatch(/96\.27% off/);
  });

  it("no: the right volume in the wrong shape", () => {
    expect(differs({ kind: "built", volume: 1078660, size: [82.6, 82.6, 310] }, 1078660.6, size, 0.005)).toMatch(/300\.00 mm/);
  });

  it("no: it did not build", () => {
    expect(differs({ kind: "failed", reason: "union() failed" }, 100, null, 0.005)).toBe("union() failed");
  });
});

describe("a build with the app's kernel", () => {
  it("a plate with a hole through it: 60 x 40 x 10 less a bore of 10", async () => {
    const built = await buildScript("plate = box(60, 40, 10)\nhole = cylinder(10, 5, 5)\npart = subtract(plate, hole)\npart\n");
    if (built.kind === "unavailable") return;                           // no build tool beside this server
    expect(built.kind).toBe("built");
    if (built.kind !== "built") return;
    expect(built.volume).toBeCloseTo(60 * 40 * 10 - Math.PI * 25 * 10, 0);
    expect(built.size).toEqual([60, 40, 10]);
  }, 180_000);
});
