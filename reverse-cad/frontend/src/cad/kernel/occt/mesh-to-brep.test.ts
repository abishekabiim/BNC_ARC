import { describe, it, expect } from "vitest";
import {
  parseStl,
  weldMesh,
  segmentPlanarRegions,
  extractRegionLoops,
} from "./mesh-to-brep";

/* ─── synthetic STL builders ───────────────────────────────────────────────── */

/** 12 triangles of a unit cube [0,1]^3 with outward-facing CCW winding. */
function cubeTriangles(): number[][] {
  const quads: { v: number[][]; }[] = [
    // -Z (normal 0,0,-1): CCW seen from below
    { v: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
    // +Z
    { v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
    // -Y
    { v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
    // +Y
    { v: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
    // -X
    { v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
    // +X
    { v: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  ];
  const tris: number[][] = [];
  for (const { v } of quads) {
    tris.push([...v[0]!, ...v[1]!, ...v[2]!]);
    tris.push([...v[0]!, ...v[2]!, ...v[3]!]);
  }
  return tris;
}

function binaryStl(tris: number[][], headerText = "", trailingBytes = 0, headerCountOverride?: number): Uint8Array {
  const buf = new ArrayBuffer(84 + tris.length * 50 + trailingBytes);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < Math.min(headerText.length, 80); i++) bytes[i] = headerText.charCodeAt(i);
  view.setUint32(80, headerCountOverride ?? tris.length, true);
  tris.forEach((t, i) => {
    const off = 84 + i * 50 + 12;
    for (let k = 0; k < 9; k++) view.setFloat32(off + k * 4, t[k]!, true);
  });
  return bytes;
}

function asciiStl(tris: number[][], pad = 0, eol = "\n"): Uint8Array {
  let s = `solid test${eol}`;
  for (const t of tris) {
    s += `  facet normal 0 0 0${eol}    outer loop${eol}`;
    s += `      vertex ${t[0]} ${t[1]} ${t[2]}${eol}`;
    s += `      vertex ${t[3]} ${t[4]} ${t[5]}${eol}`;
    s += `      vertex ${t[6]} ${t[7]} ${t[8]}${eol}`;
    s += `    endloop${eol}  endfacet${eol}`;
  }
  s += `endsolid test${eol}`;
  if (pad > 0) s += " ".repeat(pad);
  return new TextEncoder().encode(s);
}

/* ─── parseStl ─────────────────────────────────────────────────────────────── */

describe("parseStl", () => {
  it("parses a plain binary STL", () => {
    const tris = parseStl(binaryStl(cubeTriangles()));
    expect(tris).toHaveLength(12);
  });

  it("parses a binary STL whose header starts with 'solid'", () => {
    const tris = parseStl(binaryStl(cubeTriangles(), "solid exported-from-cad"));
    expect(tris).toHaveLength(12);
  });

  it("parses an ASCII STL", () => {
    const tris = parseStl(asciiStl(cubeTriangles()));
    expect(tris).toHaveLength(12);
    expect(tris[0]!.slice(0, 3)).toEqual([0, 0, 0]);
  });

  it("parses an ASCII STL larger than 1MB", () => {
    const many: number[][] = [];
    const cube = cubeTriangles();
    for (let i = 0; i < 3000; i++) {
      for (const t of cube) many.push(t.map((v, k) => v + (k % 3 === 0 ? i * 2 : 0)));
    }
    const data = asciiStl(many);
    expect(data.byteLength).toBeGreaterThan(1_000_000);
    expect(parseStl(data)).toHaveLength(36_000);
  });

  it("parses ASCII with CRLF line endings", () => {
    expect(parseStl(asciiStl(cubeTriangles(), 0, "\r\n"))).toHaveLength(12);
  });

  it("parses ASCII with scientific notation", () => {
    const t = [[1.5e-3, 0, 0, 1e2, 0, 0, 0, 1E+1, 0]];
    const tris = parseStl(asciiStl(t));
    expect(tris).toHaveLength(1);
    expect(tris[0]![0]).toBeCloseTo(0.0015);
    expect(tris[0]![3]).toBeCloseTo(100);
    expect(tris[0]![7]).toBeCloseTo(10);
  });

  it("recovers a binary STL with trailing bytes", () => {
    const tris = parseStl(binaryStl(cubeTriangles(), "", 7));
    expect(tris).toHaveLength(12);
  });

  it("recovers a binary STL with a wrong (too large) header count", () => {
    const tris = parseStl(binaryStl(cubeTriangles(), "", 0, 9_999_999));
    expect(tris).toHaveLength(12);
  });

  it("returns [] for garbage", () => {
    expect(parseStl(new Uint8Array(10))).toHaveLength(0);
    expect(parseStl(new TextEncoder().encode("hello world, not an stl at all"))).toHaveLength(0);
  });

  it("skips degenerate triangles", () => {
    const degen = [[0, 0, 0, 0, 0, 0, 1, 1, 1]];
    expect(parseStl(binaryStl([...cubeTriangles(), ...degen]))).toHaveLength(12);
  });
});

/* ─── weldMesh ─────────────────────────────────────────────────────────────── */

describe("weldMesh", () => {
  it("welds the cube to 8 vertices and 12 triangles", () => {
    const mesh = weldMesh(cubeTriangles());
    expect(mesh.positions.length / 3).toBe(8);
    expect(mesh.triangles.length / 3).toBe(12);
    expect(mesh.normals.length / 3).toBe(12);
  });

  it("computes unit normals", () => {
    const mesh = weldMesh(cubeTriangles());
    for (let i = 0; i < mesh.normals.length; i += 3) {
      const len = Math.hypot(mesh.normals[i]!, mesh.normals[i + 1]!, mesh.normals[i + 2]!);
      expect(len).toBeCloseTo(1, 6);
    }
  });

  it("welds nearly-identical vertices (ASCII rounding)", () => {
    const tris = [
      [0, 0, 0, 1, 0, 0, 0, 1, 0],
      [1.0000000001, 0, 0, 1, 1, 0, 0, 1.0000000001, 0],
    ];
    const mesh = weldMesh(tris);
    expect(mesh.positions.length / 3).toBe(4);
  });
});

/* ─── segmentPlanarRegions ─────────────────────────────────────────────────── */

describe("segmentPlanarRegions", () => {
  it("segments the cube into exactly 6 planar regions of 2 triangles", () => {
    const mesh = weldMesh(cubeTriangles());
    const regions = segmentPlanarRegions(mesh);
    expect(regions).toHaveLength(6);
    for (const r of regions) expect(r).toHaveLength(2);
  });

  it("keeps parallel-but-disconnected faces in separate regions", () => {
    // Two coplanar squares side by side but NOT sharing an edge
    const sq = (ox: number): number[][] => [
      [ox, 0, 0, ox + 1, 0, 0, ox + 1, 1, 0],
      [ox, 0, 0, ox + 1, 1, 0, ox, 1, 0],
    ];
    const mesh = weldMesh([...sq(0), ...sq(5)]);
    const regions = segmentPlanarRegions(mesh);
    expect(regions).toHaveLength(2);
  });
});

/* ─── extractRegionLoops ───────────────────────────────────────────────────── */

describe("extractRegionLoops", () => {
  it("extracts a 4-vertex outer loop from a cube face (collinear simplification)", () => {
    const mesh = weldMesh(cubeTriangles());
    const regions = segmentPlanarRegions(mesh);
    for (const region of regions) {
      const loops = extractRegionLoops(mesh, region);
      expect(loops).not.toBeNull();
      expect(loops!.outer).toHaveLength(4);
      expect(loops!.holes).toHaveLength(0);
    }
  });

  it("finds the hole loop in an annular plate", () => {
    // Square plate [0,4]^2 with square hole [1,3]^2 — 8 triangles around the hole
    const o = [[0, 0], [4, 0], [4, 4], [0, 4]];
    const h = [[1, 1], [3, 1], [3, 3], [1, 3]];
    const tris: number[][] = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      // CCW winding (normal +Z): outer[i] → outer[j] → hole[i]
      tris.push([o[i]![0]!, o[i]![1]!, 0, o[j]![0]!, o[j]![1]!, 0, h[i]![0]!, h[i]![1]!, 0]);
      tris.push([o[j]![0]!, o[j]![1]!, 0, h[j]![0]!, h[j]![1]!, 0, h[i]![0]!, h[i]![1]!, 0]);
    }
    const mesh = weldMesh(tris);
    const regions = segmentPlanarRegions(mesh);
    expect(regions).toHaveLength(1);
    const loops = extractRegionLoops(mesh, regions[0]!);
    expect(loops).not.toBeNull();
    expect(loops!.outer).toHaveLength(4);
    expect(loops!.holes).toHaveLength(1);
    expect(loops!.holes[0]!).toHaveLength(4);
    // outer loop spans [0,4], hole spans [1,3]
    const xs = loops!.outer.map((p) => p[0]!);
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(4);
    const hxs = loops!.holes[0]!.map((p) => p[0]!);
    expect(Math.min(...hxs)).toBe(1);
    expect(Math.max(...hxs)).toBe(3);
  });

  it("outer loop winds CCW wrt +Z and hole winds CW (annular plate)", () => {
    const o = [[0, 0], [4, 0], [4, 4], [0, 4]];
    const h = [[1, 1], [3, 1], [3, 3], [1, 3]];
    const tris: number[][] = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      tris.push([o[i]![0]!, o[i]![1]!, 0, o[j]![0]!, o[j]![1]!, 0, h[i]![0]!, h[i]![1]!, 0]);
      tris.push([o[j]![0]!, o[j]![1]!, 0, h[j]![0]!, h[j]![1]!, 0, h[i]![0]!, h[i]![1]!, 0]);
    }
    const mesh = weldMesh(tris);
    const loops = extractRegionLoops(mesh, segmentPlanarRegions(mesh)[0]!)!;
    const signedAreaZ = (pts: number[][]) => {
      let s = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
        s += a[0]! * b[1]! - b[0]! * a[1]!;
      }
      return s / 2;
    };
    expect(signedAreaZ(loops.outer)).toBeGreaterThan(0);   // CCW
    expect(signedAreaZ(loops.holes[0]!)).toBeLessThan(0);  // CW
  });
});
