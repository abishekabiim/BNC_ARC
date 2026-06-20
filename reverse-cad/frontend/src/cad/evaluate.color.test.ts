/**
 * Regression test for color extraction through transform wrappers.
 *
 * Bug: extractColoredParts/extractUnionColors only walked `color` and `union`
 * nodes. A colored sub-assembly that was later rotated/translated (e.g. a wheel)
 * produced a `translate(rotate(union(color, color)))` node — the walker hit the
 * `translate` and returned null, which poisoned the entire union chain and made
 * the whole model fall back to flat-gray rendering.
 */

import { describe, it, expect } from "vitest";
import { runScript } from "./executor";
import { extractColoredParts } from "./evaluate";

describe("extractColoredParts — transform descent", () => {
  it("finds colors through translate + rotate wrappers (single wheel)", () => {
    const dsl = `
tire = cylinder(120, 225)
tire = color(tire, "#111111")
hub = cylinder(120, 26)
hub = color(hub, "#888888")
wheel = union(tire, hub)
wheel = rotateX(wheel, 90)
translate(wheel, -550, 0, 225)`;
    const { node } = runScript(dsl);
    const parts = extractColoredParts(node);
    expect(parts).not.toBeNull();
    expect(parts!.map((p) => p.hex).sort()).toEqual(["#111111", "#888888"]);
    // Each extracted part must still carry the translate so it renders in place.
    for (const p of parts!) {
      expect(p.node.type).toBe("translate");
    }
  });

  it("colors survive when a transformed wheel is unioned with a colored frame", () => {
    const dsl = `
frame = box(980, 38, 38)
frame = color(frame, "#2196F3")
tire = cylinder(120, 225)
tire = color(tire, "#111111")
wheel = rotateX(tire, 90)
wheel = translate(wheel, 550, 0, 225)
union(frame, wheel)`;
    const { node } = runScript(dsl);
    const parts = extractColoredParts(node);
    expect(parts).not.toBeNull();
    expect(parts!.map((p) => p.hex).sort()).toEqual(["#111111", "#2196F3"]);
  });

  it("extracts every color from the full BNC Challenger assembly", () => {
    // Mirror of backend bnc-challenger-generator.ts output shape: many colored
    // leaves, wheels rotated+translated, assembled via nested unions.
    const dsl = `
rTire = cylinder(120, 225)
rTire = color(rTire, "#111111")
rHub = cylinder(120, 26)
rHub = color(rHub, "#888888")
rWheel = union(rTire, rHub)
rWheel = rotateX(rWheel, 90)
rWheel = translate(rWheel, -550, 0, 225)
fTire = cylinder(120, 225)
fTire = color(fTire, "#111111")
fHub = cylinder(120, 26)
fHub = color(fHub, "#888888")
fWheel = union(fTire, fHub)
fWheel = rotateX(fWheel, 90)
fWheel = translate(fWheel, 550, 0, 225)
frameBot = box(980, 38, 38)
frameBot = translate(frameBot, 0, 0, 118)
frameBot = color(frameBot, "#2196F3")
battery = box(780, 145, 455)
battery = color(battery, "#1a1a1a")
seat = box(490, 195, 52)
seat = color(seat, "#222222")
chassis = union(union(frameBot, battery), seat)
union(union(chassis, rWheel), fWheel)`;
    const { node } = runScript(dsl);
    const parts = extractColoredParts(node);
    expect(parts).not.toBeNull();
    // 2 (rWheel) + 2 (fWheel) + frame + battery + seat = 7 colored parts
    expect(parts!).toHaveLength(7);
    expect(parts!.some((p) => p.hex === "#2196F3")).toBe(true); // blue frame
    expect(parts!.some((p) => p.hex === "#1a1a1a")).toBe(true); // battery
  });
});
