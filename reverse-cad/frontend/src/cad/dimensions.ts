/**
 * Dimensions check — what the geometry on screen actually measures, against
 * what the reference (a dimensioned drawing / PDF the ARC engine read, or its
 * research) says it should measure.
 *
 * Everything is measured in MODEL space (Z-up, mm) — the frame the "Dim"
 * bounding-box overlay and the drawing export use, so they agree. Transforms on
 * parts INSIDE an assembly (a moved or scaled part) are applied; transforms at
 * or above the root are not: the display group's Z-up → Y-up rotation is a
 * rendering convenience, and a whole-model scale applied as a transform is
 * passed in as a number instead (see `uniformScale`).
 */
import * as THREE from "three";

export interface ModelMetrics {
  /** X extent (mm). */
  w: number;
  /** Y extent (mm). */
  d: number;
  /** Z extent (mm). */
  h: number;
  diagonal: number;
  volumeMm3: number;
  surfaceAreaMm2: number;
  triangleCount: number;
  meshCount: number;
}

/** Reference numbers for the model on screen — mirrors PreviewTarget in backend/src/index.ts. */
export interface DimsTarget {
  /** Part name (drawing title block) — also the reference-library folder the model was saved under. */
  name?: string;
  w?: number;
  d?: number;
  h?: number;
  massG?: number;
  material?: string;
  source?: string;
  note?: string;
}

export interface DensityOption { label: string; gPerCm3: number }

/** Common engineering materials (g/cm³). Keys are what the dropdown stores. */
export const DENSITIES: Record<string, DensityOption> = {
  abs:       { label: "ABS",            gPerCm3: 1.04 },
  pla:       { label: "PLA",            gPerCm3: 1.24 },
  petg:      { label: "PETG",           gPerCm3: 1.27 },
  nylon:     { label: "Nylon PA12",     gPerCm3: 1.01 },
  resin:     { label: "Resin (SLA)",    gPerCm3: 1.18 },
  aluminium: { label: "Aluminium 6061", gPerCm3: 2.70 },
  steel:     { label: "Mild steel",     gPerCm3: 7.85 },
  stainless: { label: "Stainless 304",  gPerCm3: 8.00 },
  brass:     { label: "Brass",          gPerCm3: 8.50 },
  copper:    { label: "Copper",         gPerCm3: 8.96 },
  titanium:  { label: "Titanium Gr5",   gPerCm3: 4.43 },
};
export const DEFAULT_DENSITY_KEY = "aluminium";

/** Map a drawing's free-text material ("Aluminium 6061-T6", "SS304") onto a DENSITIES key. */
export function densityKeyFor(material: string | undefined | null): string | null {
  if (!material) return null;
  const m = material.toLowerCase();
  // Sheet and structural steels are named by their standard or grade, often with no word "steel" at all:
  // "IS 513 CR3" (the battery box door, 2026-10-24) fell through every alias and its weight was worked out as
  // aluminium — 309 g for an 898 g part, a mismatch that was the app's own.
  const aliases: Array<[string, RegExp]> = [
    ["stainless", /stainless|\bss ?[234]\d\d\b|\bsus ?\d{3}\b|inox/],
    ["steel",     new RegExp([
      "steel", "mild", "\\bms\\b", "\\ben\\d", "\\bc45\\b", "\\b10\\d\\d\\b",
      "\\bis ?(513|1079|2062|10748|11513)\\b",              // Indian standards: CR sheet, HR sheet, structural
      "\\bcr ?[1-5]\\b", "\\bhr ?[1-5]\\b", "\\bcrca\\b", "\\bcrc\\b", "\\bhrpo\\b", "\\bhrc\\b",
      "\\bgi\\b", "\\bgp\\b", "galvani[sz]", "\\bd[cdx] ?0?\\d\\d\\b",   // galvanised; EN 10130/10111 DC01…, DD11…
      "\\bs ?(235|275|355|420|460)", "\\be ?(250|350|410|450)\\b", "\\bst ?(37|42|52)\\b",
      "\\bsp[ch][ce]\\b", "\\bsgcc\\b",                       // JIS SPCC / SPHC / SGCC
    ].join("|"))],
    ["aluminium", /alu|\bal ?\d{4}\b|\baa ?\d{4}\b|\b[1-7]\d{3}-?[th]\d+\b/],
    ["titanium",  /titan|\bti-?6/],
    ["brass",     /brass/],
    ["copper",    /copper|\bcu\b/],
    ["nylon",     /nylon|\bpa ?12\b|\bpa ?6\b/],
    ["petg",      /petg/],
    ["pla",       /\bpla\b/],
    ["abs",       /\babs\b/],
    ["resin",     /resin|\bsla\b/],
  ];
  for (const [key, re] of aliases) if (re.test(m)) return key;
  return null;
}

export function massGrams(volumeMm3: number, gPerCm3: number): number {
  return (volumeMm3 / 1000) * gPerCm3;
}

/**
 * Measure every visible mesh under `root` in the root's own space. Volume is
 * the divergence-theorem sum per mesh (absolute value per mesh, so winding
 * does not matter); parts that interpenetrate are each counted in full.
 * Returns null when there is nothing to measure.
 */
export function computeModelMetrics(root: THREE.Object3D | null | undefined, uniformScale = 1): ModelMetrics | null {
  if (!root) return null;
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const toModel = new THREE.Matrix4();
  const box = new THREE.Box3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3(), bc = new THREE.Vector3();
  let volume = 0, area = 0, tris = 0, meshes = 0;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
    // Overlay helpers (highlights, measure markers) are not model geometry.
    if (obj.name.startsWith("__") || obj.userData?.overlay) return;
    const geom = obj.geometry as THREE.BufferGeometry;
    const pos = geom.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const idx = geom.index;
    const triCount = Math.floor((idx ? idx.count : pos.count) / 3);
    if (triCount === 0) return;
    meshes++;
    tris += triCount;
    toModel.multiplyMatrices(rootInv, obj.matrixWorld);
    let signed = 0;
    for (let f = 0; f < triCount; f++) {
      const i0 = idx ? idx.getX(f * 3) : f * 3;
      const i1 = idx ? idx.getX(f * 3 + 1) : f * 3 + 1;
      const i2 = idx ? idx.getX(f * 3 + 2) : f * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(toModel);
      b.fromBufferAttribute(pos, i1).applyMatrix4(toModel);
      c.fromBufferAttribute(pos, i2).applyMatrix4(toModel);
      box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      area += n.crossVectors(ab, ac).length() / 2;
      // Signed volume of the tetrahedron (origin, a, b, c).
      signed += a.dot(bc.crossVectors(b, c)) / 6;
    }
    volume += Math.abs(signed);
  });

  if (meshes === 0 || box.isEmpty()) return null;
  const s = uniformScale > 0 ? uniformScale : 1;
  const size = box.getSize(new THREE.Vector3()).multiplyScalar(s);
  return {
    w: size.x,
    d: size.y,
    h: size.z,
    diagonal: size.length(),
    volumeMm3: volume * s * s * s,
    surfaceAreaMm2: area * s * s,
    triangleCount: tris,
    meshCount: meshes,
  };
}

export interface DimsCheckRow {
  key: "w" | "d" | "h" | "massG";
  label: string;
  unit: "mm" | "g";
  actual: number;
  expected: number;
  delta: number;
  ok: boolean;
}

export interface DimsTolerance { mm: number; pct: number }
/** A dimension passes within ±0.5 mm or ±2 %, whichever is looser; mass within ±0.5 g or ±2 %. */
export const DEFAULT_TOLERANCE: DimsTolerance = { mm: 0.5, pct: 2 };

export function compareToTarget(
  m: ModelMetrics,
  target: DimsTarget | null | undefined,
  massG: number | null,
  tol: DimsTolerance = DEFAULT_TOLERANCE,
): DimsCheckRow[] {
  if (!target) return [];
  const rows: DimsCheckRow[] = [];
  const dims: Array<["w" | "d" | "h", string, number]> = [
    ["w", "Width (X)", m.w],
    ["d", "Depth (Y)", m.d],
    ["h", "Height (Z)", m.h],
  ];
  for (const [key, label, actual] of dims) {
    const expected = target[key];
    if (typeof expected !== "number") continue;
    const delta = actual - expected;
    rows.push({ key, label, unit: "mm", actual, expected, delta, ok: Math.abs(delta) <= Math.max(tol.mm, (expected * tol.pct) / 100) });
  }
  if (typeof target.massG === "number" && massG !== null) {
    const delta = massG - target.massG;
    rows.push({
      key: "massG", label: "Weight", unit: "g", actual: massG, expected: target.massG, delta,
      ok: Math.abs(delta) <= Math.max(0.5, (target.massG * tol.pct) / 100),
    });
  }
  return rows;
}
