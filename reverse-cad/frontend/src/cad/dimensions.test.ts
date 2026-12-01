import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { computeModelMetrics, massGrams, compareToTarget, densityKeyFor, DENSITIES } from "./dimensions";

describe("computeModelMetrics", () => {
  it("measures a box in model space: W×D×H, volume, area", () => {
    const m = computeModelMetrics(new THREE.Mesh(new THREE.BoxGeometry(10, 20, 30)))!;
    expect(m.w).toBeCloseTo(10);
    expect(m.d).toBeCloseTo(20);
    expect(m.h).toBeCloseTo(30);
    expect(m.diagonal).toBeCloseTo(Math.hypot(10, 20, 30));
    expect(m.volumeMm3).toBeCloseTo(6000, 3);
    expect(m.surfaceAreaMm2).toBeCloseTo(2 * (10 * 20 + 20 * 30 + 10 * 30), 3);
    expect(m.triangleCount).toBe(12);
    expect(m.meshCount).toBe(1);
  });

  it("applies part transforms inside an assembly but not the display group's own rotation", () => {
    const group = new THREE.Group();
    const a = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10));
    const b = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10));
    b.position.set(20, 0, 0);
    group.add(a, b);
    const display = new THREE.Group();
    display.rotation.x = -Math.PI / 2; // the viewer's Z-up → Y-up convenience
    display.add(group);
    display.updateMatrixWorld(true);
    const m = computeModelMetrics(group)!;
    expect(m.w).toBeCloseTo(30); // −5 … 25
    expect(m.d).toBeCloseTo(10);
    expect(m.h).toBeCloseTo(10);
    expect(m.volumeMm3).toBeCloseTo(2000, 3);
    expect(m.meshCount).toBe(2);
  });

  it("scales lengths, areas and volumes by a whole-model scale applied as a transform", () => {
    const m = computeModelMetrics(new THREE.Mesh(new THREE.BoxGeometry(10, 20, 30)), 2)!;
    expect([m.w, m.d, m.h]).toEqual([20, 40, 60]);
    expect(m.volumeMm3).toBeCloseTo(48_000, 3);
    expect(m.surfaceAreaMm2).toBeCloseTo(4 * 2200, 3);
  });

  it("skips hidden parts and returns null when nothing is measurable", () => {
    const group = new THREE.Group();
    const a = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10));
    a.visible = false;
    group.add(a);
    expect(computeModelMetrics(group)).toBeNull();
    expect(computeModelMetrics(null)).toBeNull();
  });
});

describe("mass + target comparison", () => {
  it("converts mm³ to grams via density", () => {
    expect(massGrams(6000, DENSITIES.aluminium!.gPerCm3)).toBeCloseTo(16.2, 6);
  });

  it("maps a drawing's material text onto a density", () => {
    expect(densityKeyFor("Aluminium 6061-T6")).toBe("aluminium");
    expect(densityKeyFor("Stainless steel 304")).toBe("stainless");
    expect(densityKeyFor("Mild Steel EN8")).toBe("steel");
    expect(densityKeyFor("PLA")).toBe("pla");
    expect(densityKeyFor("unobtainium")).toBeNull();
    // sheet and structural steels named by standard or grade only (the battery box door's "IS 513 CR3" was
    // weighed as aluminium: 309 g for an 898 g part)
    for (const m of ["IS 513 CR3, THK 1.6 mm", "IS 2062 E250", "CRCA 1.2 mm", "HRPO 3 mm", "GI sheet 0.8", "MS plate",
      "DC01", "S355JR", "SPCC", "ST37", "IS 1079 HR2"]) expect(densityKeyFor(m), m).toBe("steel");
    expect(densityKeyFor("SS 202")).toBe("stainless");
    expect(densityKeyFor("SUS304")).toBe("stainless");
    for (const m of ["6061-T6", "AA5052", "5052-H32"]) expect(densityKeyFor(m), m).toBe("aluminium");
    expect(densityKeyFor(undefined)).toBeNull();
  });

  it("flags each dimension and the weight against the tolerance", () => {
    const m = computeModelMetrics(new THREE.Mesh(new THREE.BoxGeometry(10, 20, 30)))!;
    const rows = compareToTarget(m, { w: 10, d: 20.3, h: 32, massG: 16 }, 16.2);
    expect(rows.map((r) => [r.key, r.ok])).toEqual([["w", true], ["d", true], ["h", false], ["massG", true]]);
    expect(rows.find((r) => r.key === "h")!.delta).toBeCloseTo(-2);
    // Only the fields the reference actually gave are compared.
    expect(compareToTarget(m, { h: 30 }, null).map((r) => r.key)).toEqual(["h"]);
    expect(compareToTarget(m, null, null)).toEqual([]);
    expect(compareToTarget(m, { note: "no numbers" }, null)).toEqual([]);
  });
});
