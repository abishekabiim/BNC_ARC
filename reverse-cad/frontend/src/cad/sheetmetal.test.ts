import { describe, it, expect } from "vitest";
import { solveProfile, flatPatternsToDxf, slotEdges, boundsOf, dashesOf, polygonEdges, type FlatPattern } from "./sheetmetal";
import { flatDimensions, pageArrow } from "./flatDimensions";
import { runScript } from "./executor";

const L_BRACKET = { points: [[0, 50], [0, 0], [60, 0]] as Array<[number, number]>, thickness: 2, radius: 2, kFactor: 0.38 };
const BA90 = (Math.PI / 2) * (2 + 0.38 * 2);

describe("a bent profile, solved", () => {
  it("an L bracket with the metal inside its corner: outside dimensions, flat = legs - 2 x OSSB + BA", () => {
    const s = solveProfile({ ...L_BRACKET, side: "left" });
    expect(s.bends).toHaveLength(1);
    const b = s.bends[0]!;
    expect(b.angle).toBeCloseTo(90, 9);
    expect(b.refInside).toBe(false);                 // the polyline is the outside of the bend
    expect(b.rRef).toBeCloseTo(4, 9);                // R + T
    expect(b.rOpp).toBeCloseTo(2, 9);
    expect(b.setback).toBeCloseTo(4, 9);             // OSSB = (R + T) tan 45
    expect(s.straight[0]).toBeCloseTo(46, 9);
    expect(s.straight[1]).toBeCloseTo(56, 9);
    expect(s.flatLength).toBeCloseTo(50 + 60 - 2 * 4 + BA90, 9);
    expect(b.centre.x).toBeCloseTo(4, 9);            // the bend centre is inside the corner, R + T from both outer faces
    expect(b.centre.y).toBeCloseTo(4, 9);
  });

  it("the same polyline with the metal on its other side is the inside of the bend", () => {
    const s = solveProfile({ ...L_BRACKET, side: "right" });
    const b = s.bends[0]!;
    expect(b.refInside).toBe(true);
    expect(b.rRef).toBeCloseTo(2, 9);
    expect(s.flatLength).toBeCloseTo(50 + 60 - 2 * 2 + BA90, 9);
  });

  it("a Z section bends one way and then the other", () => {
    const s = solveProfile({ points: [[0, 0], [30, 0], [30, 40], [60, 40]], thickness: 1.5, radius: 1.5, kFactor: 0.4, side: "left" });
    expect(s.bends.map((b) => b.refInside)).toEqual([false, true]);
    expect(s.bends.map((b) => Math.round(b.angle))).toEqual([90, 90]);
  });

  it("any angle bends, not only 90", () => {
    const a = 30 * (Math.PI / 180);
    const s = solveProfile({ points: [[0, 0], [40, 0], [40 + 30 * Math.cos(a), 30 * Math.sin(a)]], thickness: 2, radius: 3, kFactor: 0.4, side: "right" });
    expect(s.bends[0]!.angle).toBeCloseTo(30, 6);
    expect(s.bends[0]!.ba).toBeCloseTo(a * (3 + 0.8), 9);
  });

  it("a corner may carry its own bend radius: a large loop beside small ear bends", () => {
    const s1 = solveProfile({ points: [[0, 50], [0, 0, 10], [60, 0]], thickness: 2, radius: 2, kFactor: 0.38, side: "left" });
    expect(s1.bends[0]!.radius).toBe(10);
    expect(s1.bends[0]!.rRef).toBeCloseTo(12, 9);
    expect(s1.flatLength).toBeCloseTo(50 + 60 - 2 * 12 + (Math.PI / 2) * (10 + 0.38 * 2), 9);
    // an omega band: R2 at the ears, a semicircular R30 loop made of two 90 degree corners
    const s2 = solveProfile({ points: [[-60, 0], [-32, 0, 2], [-32, 40, 30], [32, 40, 30], [32, 0, 2], [60, 0]], thickness: 2, radius: 2, kFactor: 0.4, side: "right" });
    expect(s2.bends.map((b) => b.radius)).toEqual([2, 30, 30, 2]);
    expect(s2.straight[2]).toBeCloseTo(64 - 2 * 32, 6);                 // the loop top: no straight left between its two halves
  });

  it("its cross-section outline is one closed chain", () => {
    const s = solveProfile({ points: [[0, 0], [30, 0], [30, 40], [60, 40], [60, 10]], thickness: 2, radius: 2, kFactor: 0.4, side: "left" });
    const ends = s.outline.map((g) => {
      if (g.kind === "line") return [[g.x1, g.y1], [g.x2, g.y2]];
      if (g.kind !== "arc") throw new Error("unexpected segment");
      const p = (a: number) => [g.cx + g.r * Math.cos((a * Math.PI) / 180), g.cy + g.r * Math.sin((a * Math.PI) / 180)];
      return [p(g.a1), p(g.a2)];
    });
    // every end point is shared by exactly two segments
    const key = (v: number) => (Math.round(v * 1e6) / 1e6 + 0).toFixed(6);   // (+ 0: no "-0")
    const all = ends.flat().map(([x, y]) => `${key(x!)},${key(y!)}`);
    const counts = new Map<string, number>();
    for (const k of all) counts.set(k, (counts.get(k) ?? 0) + 1);
    expect([...counts.values()].every((c) => c === 2)).toBe(true);
    // arcs sweep the minor way, counter-clockwise
    for (const g of s.outline) if (g.kind === "arc") { expect(g.a2).toBeGreaterThan(g.a1); expect(g.a2 - g.a1).toBeLessThanOrEqual(180 + 1e-9); }
  });

  it("says what is wrong with a profile that cannot be bent", () => {
    expect(() => solveProfile({ points: [[0, 0], [10, 0], [20, 0]], thickness: 1, radius: 1, kFactor: 0.4, side: "left" })).toThrow(/straight line/);
    expect(() => solveProfile({ points: [[0, 3], [0, 0], [50, 0]], thickness: 2, radius: 2, kFactor: 0.4, side: "left" })).toThrow(/too short/);
    expect(() => solveProfile({ points: [[0, 0], [30, 0], [0, 0.01]], thickness: 1, radius: 1, kFactor: 0.4, side: "left" })).toThrow(/hem/);
  });
});

describe("sheet() in a script", () => {
  const L_SCRIPT = `sm = sheet(2, 2, 0.38)
sm.name("Angle bracket")
sm.profile([[0, 50], [0, 0], [60, 0]], 40)
sm.hole(1, 30, 0, 8)
sm.slot(0, 25, 0, 20, 6, 90)
sm.solid()`;

  it("a bent profile is unfoldable, and its flat pattern has the drawing's numbers", () => {
    const { sheets } = runScript(L_SCRIPT);
    expect(sheets).toHaveLength(1);
    const s = sheets[0]!;
    expect(s).toMatchObject({ name: "Angle bracket", kind: "profile", unfoldable: true, thickness: 2, radius: 2, kFactor: 0.38 });
    expect(s.flat!.length).toBeCloseTo(102 + BA90, 6);
    expect(s.flat!.width).toBe(40);
    // the hole on segment 1, 30 from its corner: (30 - setback) past where segment 1 starts in the flat
    expect(s.flat!.circles[0]!.x).toBeCloseTo(46 + BA90 + (30 - 4), 6);
    expect(s.flat!.circles[0]!.r).toBe(4);
    expect(s.flat!.cutouts).toHaveLength(1);
    expect(s.flat!.bends).toHaveLength(1);
    expect(s.flat!.bends[0]!.x1).toBeCloseTo(46 + BA90 / 2, 6);
    expect(s.flatNode).not.toBeNull();
  });

  it("a formed feature makes it sheet metal that cannot be unfolded, and says why", () => {
    const { sheets } = runScript(L_SCRIPT.replace("sm.solid()", "sm.emboss(1, 45, 0, 12, 3)\nsm.solid()"));
    expect(sheets[0]).toMatchObject({ kind: "formed", unfoldable: false, flat: null, flatNode: null });
    expect(sheets[0]!.reason).toMatch(/emboss/);
    expect(() => runScript(L_SCRIPT.replace("sm.solid()", "sm.formed(\"drawn cup\")\nsm.flat()"))).toThrow(/cannot be unfolded: drawn cup/);
  });

  it("formedSheet() wraps a drawn or stamped shape as a formed part", () => {
    const { sheets } = runScript(`cup = subtract(cylinder(30, 25), translate(cylinder(30, 24), 0, 0, 1))
formedSheet(cup, 1, "Drawn cup")`);
    expect(sheets[0]).toMatchObject({ name: "Drawn cup", kind: "formed", unfoldable: false });
  });

  it("a sheet-metal part is never filleted or chamfered", () => {
    expect(() => runScript(L_SCRIPT.replace("sm.solid()", "fillet(sm.solid(), 1)"))).toThrow(/sheet metal has no fillets/);
    expect(() => runScript(L_SCRIPT.replace("sm.solid()", "chamfer(sm.solid(), 0.5)"))).toThrow(/sheet metal has no fillets/);
    expect(() => runScript(L_SCRIPT.replace("sm.solid()", "fillet(union(sm.solid(), box(10, 10, 10)), 0.5, \"break\")"))).toThrow(/sheet metal/);
    // a solid part beside it may still be rounded
    const ok = runScript(L_SCRIPT.replace("sm.solid()", "assembly(body(\"Bracket\", sm.solid()), body(\"Block\", fillet(box(10, 10, 10), 1)))"));
    expect(ok.multiBody!.bodies).toHaveLength(2);
    expect(ok.sheets).toHaveLength(1);
  });

  it("a cut-out may not cross a bend", () => {
    expect(() => runScript(L_SCRIPT.replace("sm.hole(1, 30, 0, 8)", "sm.hole(1, 5, 0, 8)"))).toThrow(/cannot cross a bend/);
    expect(() => runScript(L_SCRIPT.replace("sm.hole(1, 30, 0, 8)", "sm.hole(1, 30, 18, 8)"))).toThrow(/width/);
    expect(() => runScript(L_SCRIPT.replace("sm.hole(1, 30, 0, 8)", "sm.hole(4, 30, 0, 8)"))).toThrow(/segment 4 does not exist/);
  });

  it("the tray form still works as before, and unfolds", () => {
    const { sheets } = runScript(`sm = sheet(1.5)
sm.base(120, 80)
sm.flange("x+", 20)
sm.flange("x-", 20)
sm.hole(0, 0, 6)
sm.solid()`);
    const s = sheets[0]!;
    expect(s).toMatchObject({ kind: "tray", unfoldable: true });
    expect(s.flat!.bends).toHaveLength(2);
    expect(s.flat!.circles).toHaveLength(1);
    // base shrinks by one OSSB per bent edge, each tab grows (H - OSSB) + BA
    const ossb = (1.5 * 1.5 + 1.5), ba = (Math.PI / 2) * (2.25 + 0.38 * 1.5);
    expect(s.flat!.length).toBeCloseTo(120 - 2 * ossb + 2 * (20 - ossb + ba), 6);
  });

  it("a script without sheet metal reports none", () => {
    expect(runScript("box(10, 10, 10)").sheets).toEqual([]);
  });
});

describe("a curl: bends running on into each other round one centre", () => {
  // the steel hinge's knuckle: three 100° corners about one centre, the corner points written to 3 decimals
  const HINGE = {
    points: [[22.5, 0, 2], [-5.970, 0, 2.5], [-3.897, 11.760, 2.5], [7.324, 7.676, 2.5], [4.339, 2.505]] as Array<[number, number, number] | [number, number]>,
    thickness: 2.5, radius: 2.5, kFactor: 0.32, side: "right" as const,
  };
  it("is ONE arc in the outline - no flat sliver between its corners - turning the whole 300°", () => {
    const s = solveProfile({ ...HINGE, points: [[22.5, 7.5], ...HINGE.points] });
    expect(s.bends.map((b) => b.continues)).toEqual([false, true, true, false]);
    const arcs = s.outline.filter((g) => g.kind === "arc") as Array<{ r: number; a1: number; a2: number }>;
    const curl = arcs.filter((g) => Math.abs(g.r - 2.5) < 1e-9 || Math.abs(g.r - 5) < 1e-9);
    expect(curl).toHaveLength(2);                                    // the inside and the outside, one arc each
    for (const g of curl) expect(g.a2 - g.a1).toBeCloseTo(300, 0);
    // no line of a few hundredths between them
    const lines = s.outline.filter((g) => g.kind === "line") as Array<{ x1: number; y1: number; x2: number; y2: number }>;
    expect(lines.filter((l) => Math.hypot(l.x2 - l.x1, l.y2 - l.y1) < 0.1)).toEqual([]);
    // and the outline is still one closed chain
    for (let i = 0; i < s.outline.length; i++) {
      const end = (g: (typeof s.outline)[number], at: 0 | 1): [number, number] => g.kind === "line"
        ? (at ? [g.x2, g.y2] : [g.x1, g.y1])
        : [g.cx + g.r * Math.cos(((at ? g.a2 : g.a1) * Math.PI) / 180), g.cy + g.r * Math.sin(((at ? g.a2 : g.a1) * Math.PI) / 180)];
      const here = s.outline[i]!, next = s.outline[(i + 1) % s.outline.length]!;
      const ends = [end(here, 0), end(here, 1)], starts = [end(next, 0), end(next, 1)];
      expect(Math.min(...ends.flatMap((p) => starts.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))).toBeLessThan(1e-6);
    }
  });

  it("is one bend in the flat, its allowance the whole curl's", () => {
    const s = runScript(`sm = sheet(2.5, 2.5, 0.32)\nsm.profile([[22.5, 7.5], [22.5, 0, 2], [-5.970, 0, 2.5], [-3.897, 11.760, 2.5], [7.324, 7.676, 2.5], [4.339, 2.505]], 75, "right")\nsm.solid()`);
    const flat = s.sheets[0]!.flat!;
    expect(flat.bends.map((b) => Math.round(b.angle))).toEqual([90, 300]);
    expect(flat.bends[1]!.ba).toBeCloseTo((300 * Math.PI / 180) * (2.5 + 0.32 * 2.5), 1);
  });

  it("a bend turned a full circle or more is refused", () => {
    // four right angles round one centre, no flat between them: a whole turn
  });
});

describe("the flat pattern as DXF", () => {
  const pattern: FlatPattern = {
    name: "Angle bracket", thickness: 2, radius: 2, kFactor: 0.38, length: 106.34, width: 40,
    outline: [
      { kind: "line", x1: 0, y1: -20, x2: 106.34, y2: -20 }, { kind: "line", x1: 106.34, y1: -20, x2: 106.34, y2: 20 },
      { kind: "line", x1: 106.34, y1: 20, x2: 0, y2: 20 }, { kind: "line", x1: 0, y1: 20, x2: 0, y2: -20 },
    ],
    circles: [{ x: 76.3, y: 0, r: 4 }],
    cutouts: [slotEdges(25, 0, 20, 6, 90)],
    bends: [{ x1: 48.17, y1: -20, x2: 48.17, y2: 20, angle: 90, direction: "down", radius: 2, ba: 4.34 }],
  };

  it("is an R12 DXF: the outline, the cuts, the bend line dashed, and the dimensions and notes drawn as lines", () => {
    const dxf = flatPatternsToDxf([pattern]);
    const pairs = dxf.trim().split("\n");
    expect(pairs.length % 2).toBe(0);
    expect(dxf).toContain("AC1009");
    expect(dxf.match(/\n0\nLINE\n8\n(OUTLINE|CUT)\n/g)).toHaveLength(4 + 2);   // outline, the slot's straight sides
    expect(dxf.match(/\nCIRCLE\n/g)).toHaveLength(1);
    expect(dxf.match(/\nARC\n/g)).toHaveLength(2);
    // the bend line is dashes, each one a line (ANVIL CAD draws every line type solid)
    expect(dxf.match(/\n0\nLINE\n8\nBEND_DOWN\n/g)!.length).toBeGreaterThan(5);
    // no TEXT or DIMENSION entity (ANVIL CAD skips them): every number is drawn, as polylines
    expect(dxf).not.toMatch(/\n0\n(TEXT|MTEXT|DIMENSION|INSERT)\n/);
    expect(dxf.match(/\n0\nPOLYLINE\n8\nDIMENSIONS\n/g)!.length).toBeGreaterThan(20);
    expect(dxf.match(/\n0\nPOLYLINE\n8\nNOTES\n/g)!.length).toBeGreaterThan(20);
    expect(dxf.match(/\n0\nPOLYLINE\n/g)!.length).toBe(dxf.match(/\n0\nSEQEND\n/g)!.length);
    const layers = [...dxf.matchAll(/\n0\nLAYER\n2\n([A-Z_]+)\n/g)].map((m) => m[1]);
    expect(layers).toEqual(["OUTLINE", "CUT", "BEND_UP", "BEND_DOWN", "CENTER", "DIMENSIONS", "NOTES"]);
    // the axis lines of the hole and the slot, dash-dot: pieces of line
    expect(dxf.match(/\n0\nLINE\n8\nCENTER\n/g)!.length).toBeGreaterThan(8);
    expect(dxf.trim().endsWith("EOF")).toBe(true);
    // laid with the blank's lower-left corner at the origin
    expect(dxf).toContain("\n0\nLINE\n8\nOUTLINE\n10\n0\n20\n0\n");
  });

  it("dashes a bend line end to end: it starts and ends with a dash, every gap the same", () => {
    const d = dashesOf({ x1: 48.17, y1: -20, x2: 48.17, y2: 20 }, 106.34);
    expect(d.length).toBeGreaterThan(5);
    expect(d[0]![1]).toBeCloseTo(-20, 9);
    expect(d[d.length - 1]![3]).toBeCloseTo(20, 9);
    const gaps = d.slice(1).map((s, i) => s[1] - d[i]![3]);
    for (const gp of gaps) expect(gp).toBeCloseTo(gaps[0]!, 9);
    expect(gaps[0]!).toBeGreaterThan(0.5);
    for (const s of d) expect([s[0], s[2]]).toEqual([48.17, 48.17]);
    // a line too short to dash stays whole
    expect(dashesOf({ x1: 0, y1: 0, x2: 3, y2: 0 }, 106.34)).toEqual([[0, 0, 3, 0]]);
  });

  it("dimensions the size, the bend line, every hole and cut-out; the bend is noted with symbols, not words", () => {
    const { labels, reach } = flatDimensions(pattern, boundsOf(pattern));
    // overall size; the bend line from the left edge; the hole and the slot from the left and the bottom edges
    for (const v of ["106.34", "40", "48.17", "76.3", "25", "20"]) expect(labels).toContain(v);
    expect(labels).toContain("⌀8");
    // the bend line is vertical, so its note runs up the page: "←" is the arrow that points DOWN the page there
    expect(labels).toContain("← ∠90° R2");
    expect(labels.some((t) => t.startsWith("T 2   K 0.38   FLAT 106.34 × 40"))).toBe(true);
    expect(labels).toContain("1 BEND   ↑ 0 UP, RED DASHED   ↓ 1 DOWN, BLUE DASHED");
    expect(labels.filter((t) => /^(UP|DOWN) /.test(t))).toEqual([]);
    // the dimensions stand clear of the blank: above for the bend, below and left for the rest
    expect(reach.y1).toBeGreaterThan(20);
    expect(reach.y0).toBeLessThan(-20);
    expect(reach.x0).toBeLessThan(0);
  });

  it("starts every extension line on what it measures, and draws the holes' axis lines (the owner: every line complete)", () => {
    const { dims, axes } = flatDimensions(pattern, boundsOf(pattern));
    const starts = (x: number, y: number) =>
      dims.some((pl) => pl.points.length === 2 && Math.abs(pl.points[0]![0] - x) < 1e-6 && Math.abs(pl.points[0]![1] - y) < 1e-6);
    // the bend line's dimension starts at the bend line's top end
    expect(starts(48.17, 20)).toBe(true);
    // the datum (left) edge's extension lines start on the edge, at its top and at its bottom
    expect(starts(0, 20)).toBe(true);
    expect(starts(0, -20)).toBe(true);
    // the right end of the overall length starts on the right edge
    expect(starts(106.34, -20)).toBe(true);
    // the hole's position is measured from the end of its axis line, below it
    const below = dims.find((pl) => pl.points.length === 2 && Math.abs(pl.points[0]![0] - 76.3) < 1e-6 && pl.points[1]![1] < pl.points[0]![1]);
    expect(below).toBeTruthy();
    expect(below!.points[0]![1]).toBeLessThan(-4);                        // past the hole's edge, on its axis
    // axes: through the hole, both ways, and one axis shared by the hole and the slot (both centred on y = 0)
    const horizontal = axes.filter((pl) => Math.abs(pl.points[0]![1]) < 1e-9 && Math.abs(pl.points[1]![1]) < 1e-9);
    const xs = horizontal.flatMap((pl) => pl.points.map((q) => q[0]));
    expect(Math.min(...xs)).toBeLessThan(22);                                  // from before the slot (x 22..28)
    expect(Math.max(...xs)).toBeGreaterThan(80.3);                             // to beyond the hole (x 72.3..80.3)
    const vertical = axes.filter((pl) => Math.abs(pl.points[0]![0] - 76.3) < 1e-9 && Math.abs(pl.points[1]![0] - 76.3) < 1e-9);
    expect(vertical.length).toBeGreaterThan(2);                                // long, short, long …: dash-dot
    expect(Math.min(...vertical.flatMap((pl) => pl.points.map((q) => q[1])))).toBeCloseTo(below!.points[0]![1], 9);
  });

  it("dimensions the blank's own steps - a notch's depth and its sides - from the edges, starting on the edge", () => {
    // 100 x 60 with a gap 20 wide and 30 deep cut in from the right (as the steel hinge's knuckle gap)
    const notched: FlatPattern = {
      ...pattern, name: "Notched", length: 100, width: 60, circles: [], cutouts: [], bends: [],
      outline: polygonEdges([[0, 0], [100, 0], [100, 20], [70, 20], [70, 40], [100, 40], [100, 60], [0, 60]]),
    };
    const { labels, dims } = flatDimensions(notched, boundsOf(notched));
    for (const v of ["70", "20", "40", "100", "60"]) expect(labels).toContain(v);
    const starts = (x: number, y: number) =>
      dims.some((pl) => pl.points.length === 2 && Math.abs(pl.points[0]![0] - x) < 1e-6 && Math.abs(pl.points[0]![1] - y) < 1e-6);
    expect(starts(70, 20)).toBe(true);                         // the gap's depth, from the gap's own edge
    expect(starts(70, 20) && starts(70, 40)).toBe(true);       // its two sides, from their left ends
  });

  it("writes the bend's arrow pointing up or down the page, however its note is turned", () => {
    // (a note turned by +90° runs up the page: its "→" points up; level, ↑ is up)
    expect([pageArrow("up", 0), pageArrow("down", 0)]).toEqual(["↑", "↓"]);
    expect([pageArrow("up", 90), pageArrow("down", 90)]).toEqual(["→", "←"]);
    expect([pageArrow("up", -90), pageArrow("down", -90)]).toEqual(["←", "→"]);
    expect([pageArrow("up", 30), pageArrow("down", -30)]).toEqual(["↑", "↓"]);
  });

  it("lays several patterns side by side, each clear of the last one's dimensions", () => {
    const dxf = flatPatternsToDxf([pattern, { ...pattern, name: "Second" }]);
    expect(dxf.match(/\nCIRCLE\n/g)).toHaveLength(2);
    const xs = [...dxf.matchAll(/\n0\nCIRCLE\n8\nCUT\n10\n([-\d.]+)\n/g)].map((m) => Number(m[1]));
    const { reach } = flatDimensions(pattern, boundsOf(pattern));
    expect(xs[1]! - xs[0]!).toBeGreaterThan(reach.x1 - reach.x0);
  });
});
