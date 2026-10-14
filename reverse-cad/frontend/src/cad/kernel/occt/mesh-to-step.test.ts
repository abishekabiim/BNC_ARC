import { describe, it, expect, beforeAll } from "vitest";
import { meshToFacetedStep, MAX_RENDER_FACES } from "./mesh-to-step";
import { decimateMesh, ensureSimplifierReady } from "./mesh-decimate";
import { parseStl, weldMesh } from "./mesh-to-brep";

beforeAll(async () => { await ensureSimplifierReady(); });

/** Minimal unit-tetrahedron mesh as a WeldedMesh (4 faces, 4 verts). */
function tetra() {
  const tris = [
    [0, 0, 0, 1, 0, 0, 0, 1, 0],
    [0, 0, 0, 0, 1, 0, 0, 0, 1],
    [0, 0, 0, 0, 0, 1, 1, 0, 0],
    [1, 0, 0, 0, 1, 0, 0, 0, 1],
  ];
  return weldMesh(tris);
}

/** Dense triangulated grid in XY with `n`×`n` cells (2 well-shaped tris each). */
function grid(n: number, span = 100) {
  const tris: number[][] = [];
  const s = span / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = i * s, y = j * s;
      const z = (vi: number, vj: number) => Math.sin(vi * 0.7) * Math.cos(vj * 0.7) * 0.5;
      const A = [x, y, z(i, j)], B = [x + s, y, z(i + 1, j)], C = [x + s, y + s, z(i + 1, j + 1)], D = [x, y + s, z(i, j + 1)];
      tris.push([...A, ...B, ...C]);
      tris.push([...A, ...C, ...D]);
    }
  }
  return weldMesh(tris);
}

const decode = (b: Uint8Array) => new TextDecoder().decode(b);

describe("meshToFacetedStep (CAD-openable faceted B-Rep)", () => {
  it("emits a well-formed AP214 STEP with one ADVANCED_FACE/PLANE per triangle", () => {
    const step = decode(meshToFacetedStep(tetra()));
    expect(step.startsWith("ISO-10303-21;")).toBe(true);
    expect(step.trimEnd().endsWith("END-ISO-10303-21;")).toBe(true);
    expect(step).toContain("AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }");
    expect(step).toContain("SHELL_BASED_SURFACE_MODEL");
    expect(step).toContain("OPEN_SHELL");
    expect((step.match(/ADVANCED_FACE/g) ?? []).length).toBe(4);
    expect((step.match(/PLANE\('/g) ?? []).length).toBe(4);
    expect((step.match(/POLY_LOOP/g) ?? []).length).toBe(4);
  });

  it("keeps every triangle when under the render budget", () => {
    const mesh = grid(30);
    expect(mesh.triangles.length / 3).toBeLessThan(MAX_RENDER_FACES);
    const step = decode(meshToFacetedStep(mesh));
    expect((step.match(/ADVANCED_FACE/g) ?? []).length).toBe(mesh.triangles.length / 3);
  });

  it("decimates dense meshes to ~the clean render budget", () => {
    const mesh = grid(260); // ~135k triangles
    expect(mesh.triangles.length / 3).toBeGreaterThan(MAX_RENDER_FACES);
    const { mesh: out, decimated } = decimateMesh(mesh, MAX_RENDER_FACES);
    expect(decimated).toBe(true);
    const n = out.triangles.length / 3;
    expect(n).toBeLessThanOrEqual(MAX_RENDER_FACES * 1.1); // meshopt targets, not a hard cap
    expect(n).toBeGreaterThan(0);
    // No degenerate triangles survive.
    for (let t = 0; t < n; t++) {
      const a = out.triangles[t * 3]!, b = out.triangles[t * 3 + 1]!, c = out.triangles[t * 3 + 2]!;
      expect(a !== b && b !== c && a !== c).toBe(true);
    }
  });

  it("leaves a small mesh untouched", () => {
    const mesh = grid(20);
    const { mesh: out, decimated } = decimateMesh(mesh, MAX_RENDER_FACES);
    expect(out).toBe(mesh);
    expect(decimated).toBe(false);
  });

  it("reports monotonic progress ending at 1", () => {
    const fracs: number[] = [];
    meshToFacetedStep(tetra(), (p) => fracs.push(p.frac));
    expect(fracs.length).toBeGreaterThan(0);
    expect(fracs[fracs.length - 1]).toBe(1);
    for (let i = 1; i < fracs.length; i++) expect(fracs[i]).toBeGreaterThanOrEqual(fracs[i - 1]!);
  });

  it("round-trips a parsed binary STL through the writer", () => {
    const t = tetra();
    const raw: number[][] = [];
    for (let i = 0; i < t.triangles.length / 3; i++) {
      const a = t.triangles[i * 3]!, b = t.triangles[i * 3 + 1]!, c = t.triangles[i * 3 + 2]!;
      raw.push([
        t.positions[a * 3]!, t.positions[a * 3 + 1]!, t.positions[a * 3 + 2]!,
        t.positions[b * 3]!, t.positions[b * 3 + 1]!, t.positions[b * 3 + 2]!,
        t.positions[c * 3]!, t.positions[c * 3 + 1]!, t.positions[c * 3 + 2]!,
      ]);
    }
    const buf = new ArrayBuffer(84 + raw.length * 50);
    const view = new DataView(buf);
    view.setUint32(80, raw.length, true);
    raw.forEach((tr, k) => {
      const off = 84 + k * 50 + 12;
      for (let m = 0; m < 9; m++) view.setFloat32(off + m * 4, tr[m]!, true);
    });
    const mesh = weldMesh(parseStl(new Uint8Array(buf)));
    expect((decode(meshToFacetedStep(mesh)).match(/ADVANCED_FACE/g) ?? []).length).toBe(mesh.triangles.length / 3);
  });
});
