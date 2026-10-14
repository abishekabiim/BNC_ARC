import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { solveDriveTrain } from "./Viewer";

/**
 * A part shaped and placed like the real one: the solver only ever reads a
 * mesh's bounding box (centre + radius in x/z) and its `partName`, so a box of
 * the right size at the right place stands in for the real solid exactly.
 */
function part(name: string, cx: number, cz: number, radius: number): THREE.Mesh {
  const g = new THREE.BoxGeometry(radius * 2, 40, radius * 2);
  g.translate(cx, 0, cz);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  m.userData.partName = name;
  return m;
}

function group(...meshes: THREE.Mesh[]): THREE.Group {
  const g = new THREE.Group();
  for (const m of meshes) g.add(m);
  return g;
}

const centerOf = (o: THREE.Mesh) => {
  o.geometry.computeBoundingBox();
  return o.geometry.boundingBox!.getCenter(new THREE.Vector3());
};

const solve = (g: THREE.Group) => solveDriveTrain(g, centerOf);

// The stored sugarcane crusher, to scale: three 67.5 rollers on an equilateral
// 145 triangle, an equal gear on each shaft, a 150 driven pulley on the rear
// roller and a 45 motor pulley belted to it.
function caneMill(): THREE.Group {
  return group(
    part("rollerFront", 72.5, 860, 67.5),
    part("rollerRear", -72.5, 860, 67.5),
    part("rollerTop", 0, 985.5, 67.5),
    part("gearA", 72.5, 860, 75.5),
    part("gearB", -72.5, 860, 75.5),
    part("gearC", 0, 985.5, 75.5),
    part("bigPulley", -72.5, 860, 150),
    part("motorPulley", -140, 350, 45),
    part("gearGuard", 0, 920, 170),
    part("bearingHousings", 0, 920, 118),
    part("rollerShafts", 0, 923, 89.5),
    // Pressure screws above the top roller. Named for the roller they set, and
    // close enough to it to look like a meshing pair.
    part("rollerAdjusters", 0, 1112, 42),
  );
}

const speedOf = (m: Map<THREE.Mesh, { speed: number }>, g: THREE.Group, name: string) => {
  for (const [mesh, spin] of m) if (mesh.userData.partName === name) return spin.speed;
  return undefined;
};

describe("solveDriveTrain — three-roller cane mill", () => {
  it("counter-rotates each roller against the one it shares a nip with", () => {
    const g = caneMill();
    const m = solve(g);
    const top = speedOf(m, g, "rollerTop")!;
    const front = speedOf(m, g, "rollerFront")!;
    const rear = speedOf(m, g, "rollerRear")!;
    // Both nips are top-against-a-bottom-roller, so the top must oppose BOTH.
    // Getting this wrong makes a nip push the cane back out instead of drawing
    // it in — the whole point of the machine.
    expect(Math.sign(top)).toBe(-Math.sign(front));
    expect(Math.sign(top)).toBe(-Math.sign(rear));
    expect(Math.sign(front)).toBe(Math.sign(rear));
    // Equal gears — equal speeds.
    expect(Math.abs(front)).toBeCloseTo(Math.abs(top), 6);
  });

  it("puts a gear on the same shaft as its roller, turning identically", () => {
    const g = caneMill();
    const m = solve(g);
    expect(speedOf(m, g, "gearA")).toBe(speedOf(m, g, "rollerFront"));
    expect(speedOf(m, g, "gearC")).toBe(speedOf(m, g, "rollerTop"));
  });

  it("steps the belt UP to the motor pulley, without reversing it", () => {
    const g = caneMill();
    const m = solve(g);
    const big = speedOf(m, g, "bigPulley")!;
    const small = speedOf(m, g, "motorPulley")!;
    // A belt does not cross, so no sign change; ω ∝ 1/r gives 150/45.
    expect(Math.sign(small)).toBe(Math.sign(big));
    expect(small / big).toBeCloseTo(150 / 45, 6);
    // The driven pulley shares the rear roller's shaft and speed.
    expect(big).toBe(speedOf(m, g, "rollerRear"));
  });

  it("leaves guards, bearing housings and the multi-shaft rod alone", () => {
    const g = caneMill();
    const m = solve(g);
    // These merely have a drive word in the name; the shaft rod is one solid
    // spanning all three axes and has no single centre to turn about.
    expect(speedOf(m, g, "gearGuard")).toBeUndefined();
    expect(speedOf(m, g, "bearingHousings")).toBeUndefined();
    expect(speedOf(m, g, "rollerShafts")).toBeUndefined();
    // Reported from the viewport: the adjuster knobs were turning with the mill.
    expect(speedOf(m, g, "rollerAdjusters")).toBeUndefined();
  });

  it("pivots every part on its SHAFT centre, not its own lopsided bbox", () => {
    const g = caneMill();
    const m = solve(g);
    for (const [mesh, spin] of m) {
      if (mesh.userData.partName !== "bigPulley") continue;
      expect(spin.pivot.x).toBeCloseTo(-72.5, 6);
      expect(spin.pivot.z).toBeCloseTo(860, 6);
    }
  });
});

describe("solveDriveTrain — general", () => {
  it("still matches a name carrying a material suffix", () => {
    // color()'s optional third argument appends a material the renderer strips
    // for display, so every drive rule must match on a substring, not the whole name.
    const g = group(part("gearDrivePolishedStainless", 0, 0, 60), part("gearDrivenSteel", 90, 0, 30));
    expect(solve(g).size).toBe(2);
  });

  it("reverses a simple two-gear pair and scales speed by the radius ratio", () => {
    const g = group(part("gearDrive", 0, 0, 60), part("gearDriven", 90, 0, 30));
    const m = solve(g);
    const a = speedOf(m, g, "gearDrive")!;
    const b = speedOf(m, g, "gearDriven")!;
    expect(Math.sign(b)).toBe(-Math.sign(a));
    expect(Math.abs(b / a)).toBeCloseTo(2, 6); // r 60 → 30 doubles the speed
  });

  it("leaves gears that are too far apart to touch uncoupled", () => {
    const g = group(part("gearDrive", 0, 0, 60), part("gearFar", 400, 0, 30));
    expect(solve(g).size).toBe(0);
  });

  it("returns nothing for a model with no drive parts at all", () => {
    expect(solve(group(part("tableTopOak", 0, 0, 500), part("legSteel", 100, 0, 20))).size).toBe(0);
  });
});
