/**
 * Design-for-Manufacturability (DFM) analysis.
 * Runs on a Three.js BufferGeometry (Z-up model space) and returns a
 * structured report: issues by severity + quantitative stats.
 *
 * All geometry is computed from raw position data (not pre-computed normals)
 * so the result is independent of smooth/flat shading choices.
 */

import * as THREE from "three";

// ── Types ─────────────────────────────────────────────────────────────────────

export type DfmSeverity = "error" | "warning" | "info";

export interface DfmIssue {
  severity: DfmSeverity;
  code: string;
  title: string;
  detail: string;
  value?: number;
  unit?: string;
}

export interface DfmStats {
  bbox: { w: number; d: number; h: number };
  minDimension: number;
  maxDimension: number;
  surfaceAreaMm2: number;
  volumeMm3: number;
  wallThicknessEst: number;
  triangleCount: number;
  overhangPct: number;
  nonSmoothEdges: number;
}

export type DfmMaterial = "plastic" | "resin" | "metal";

export interface DfmResult {
  issues: DfmIssue[];
  stats: DfmStats;
  errorCount: number;
  warningCount: number;
  material: DfmMaterial;
}

interface MaterialProfile {
  label: string;
  process: string;
  minFeature: number;   // hard error below this (mm)
  warnFeature: number;  // warning below this (mm)
  minWall: number;      // thin-wall warning below this (mm)
  overhangMatters: boolean; // additive processes need supports; CNC does not
}

/** Process-specific DFM thresholds (researched typical limits). */
export const DFM_MATERIALS: Record<DfmMaterial, MaterialProfile> = {
  plastic: { label: "Plastic (FDM)",  process: "FDM 3D printing",  minFeature: 0.5, warnFeature: 1.2, minWall: 0.8, overhangMatters: true },
  resin:   { label: "Resin (SLA)",    process: "SLA resin printing", minFeature: 0.3, warnFeature: 0.6, minWall: 0.4, overhangMatters: true },
  metal:   { label: "Metal (CNC)",    process: "CNC machining",    minFeature: 0.4, warnFeature: 1.0, minWall: 0.6, overhangMatters: false },
};

// ── Constants ─────────────────────────────────────────────────────────────────

/** A face overhangs when its outward normal's Z component is < −cos(45°). */
const OVERHANG_COS = Math.cos((45 * Math.PI) / 180); // ≈ 0.707

/** Edges where adjacent face normals have dot < this are "non-smooth". */
const SMOOTH_DOT = 0.9; // faces deviating by more than ~26° are flagged

/** Quantize positions to this precision (mm) to merge near-coincident vertices. */
const QUANT = 1e4; // 0.1 µm resolution

function posKey(x: number, y: number, z: number): string {
  return `${Math.round(x * QUANT)},${Math.round(y * QUANT)},${Math.round(z * QUANT)}`;
}

// ── Core analysis ─────────────────────────────────────────────────────────────

export function analyzeDfm(mesh: THREE.Mesh, material: DfmMaterial = "plastic"): DfmResult | null {
  const profile = DFM_MATERIALS[material];
  const geom = mesh.geometry;
  const posAttr = geom.attributes["position"] as THREE.BufferAttribute | undefined;
  if (!posAttr) return null;

  const pos = posAttr.array as Float32Array;
  const vertexCount = pos.length / 3;
  const idxBuf = geom.index?.array as Uint16Array | Uint32Array | undefined;
  const triCount = idxBuf ? idxBuf.length / 3 : vertexCount / 3;
  if (triCount < 4) return null;

  // Accessors ---
  const vi = (f: number, c: number): number =>
    idxBuf ? idxBuf[f * 3 + c]! : f * 3 + c;
  const vx = (i: number): number => pos[i * 3]!;
  const vy = (i: number): number => pos[i * 3 + 1]!;
  const vz = (i: number): number => pos[i * 3 + 2]!;

  // ── Bounding box ────────────────────────────────────────────────────────────
  geom.computeBoundingBox();
  const bb = geom.boundingBox!;
  const bbW = bb.max.x - bb.min.x;
  const bbD = bb.max.y - bb.min.y;
  const bbH = bb.max.z - bb.min.z;
  const minDim = Math.min(bbW, bbD, bbH);
  const maxDim = Math.max(bbW, bbD, bbH);

  // ── Per-triangle normals, areas, overhang, volume ───────────────────────────
  const tnx = new Float32Array(triCount);
  const tny = new Float32Array(triCount);
  const tnz = new Float32Array(triCount);

  let surfaceArea = 0;
  let overhangArea = 0;
  let volume = 0;

  for (let i = 0; i < triCount; i++) {
    const a = vi(i, 0), b = vi(i, 1), c = vi(i, 2);
    const ax = vx(a), ay = vy(a), az = vz(a);
    const bx = vx(b), by = vy(b), bz = vz(b);
    const cx = vx(c), cy = vy(c), cz = vz(c);

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;

    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    const area = len / 2;
    surfaceArea += area;

    if (len > 1e-12) {
      tnx[i] = nx / len;
      tny[i] = ny / len;
      tnz[i] = nz / len;
    }

    if (tnz[i]! < -OVERHANG_COS) overhangArea += area;

    // Signed-volume contribution (divergence theorem on tetrahedra).
    volume +=
      (ax * (by * cz - bz * cy) +
       bx * (cy * az - cz * ay) +
       cx * (ay * bz - az * by)) / 6;
  }

  volume = Math.abs(volume);
  const overhangPct = surfaceArea > 0 ? (overhangArea / surfaceArea) * 100 : 0;
  // 3V/A → exact for sphere, approximates average wall thickness for shells.
  const wallThicknessEst = surfaceArea > 0 ? (3 * volume) / surfaceArea : 0;

  // ── Edge adjacency (position-based so normal seams don't break the map) ─────
  // Map each vertex index to its canonical (first-seen) index at that position.
  const posToCanon = new Map<string, number>();
  const canon = new Int32Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) {
    const k = posKey(vx(i), vy(i), vz(i));
    if (!posToCanon.has(k)) posToCanon.set(k, i);
    canon[i] = posToCanon.get(k)!;
  }

  // Edge key → first-triangle index (or -1 once processed).
  const edgeFirstTri = new Map<string, number>();
  let nonSmoothEdges = 0;

  for (let i = 0; i < triCount; i++) {
    for (let j = 0; j < 3; j++) {
      const va = canon[vi(i, j)]!;
      const vb = canon[vi(i, (j + 1) % 3)]!;
      const key = va < vb ? `${va}-${vb}` : `${vb}-${va}`;
      const prev = edgeFirstTri.get(key);
      if (prev === undefined) {
        edgeFirstTri.set(key, i);
      } else if (prev >= 0) {
        // Second triangle sharing this edge — compute dihedral.
        const dot =
          tnx[prev]! * tnx[i]! +
          tny[prev]! * tny[i]! +
          tnz[prev]! * tnz[i]!;
        if (dot < SMOOTH_DOT) nonSmoothEdges++;
        edgeFirstTri.set(key, -1); // mark processed
      }
    }
  }

  // ── Classify issues (thresholds are material/process-specific) ───────────────
  const issues: DfmIssue[] = [];

  // Minimum dimension / micro-feature
  if (minDim < profile.minFeature) {
    issues.push({
      severity: "error",
      code: "DFM-001",
      title: "Feature too small",
      detail: `Minimum dimension is ${minDim.toFixed(2)} mm — below ${profile.minFeature} mm is not reliably producible by ${profile.process}.`,
      value: minDim, unit: "mm",
    });
  } else if (minDim < profile.warnFeature) {
    issues.push({
      severity: "warning",
      code: "DFM-002",
      title: "Very thin feature",
      detail: `Minimum dimension ${minDim.toFixed(2)} mm is near the limit for ${profile.process} (recommended ≥ ${profile.warnFeature} mm).`,
      value: minDim, unit: "mm",
    });
  }

  // Aspect ratio
  const aspectRatio = minDim > 0 ? maxDim / minDim : 0;
  if (aspectRatio > 20) {
    issues.push({
      severity: "warning",
      code: "DFM-003",
      title: "High aspect ratio",
      detail: `Part is ${aspectRatio.toFixed(0)}× longer than its narrowest side — risk of warping (3D printing) or deflection (machining).`,
      value: aspectRatio,
    });
  }

  // Wall thickness (meaningful only if volume is substantial and part is thin-walled)
  if (wallThicknessEst > 0.01 && wallThicknessEst < profile.minWall) {
    issues.push({
      severity: "warning",
      code: "DFM-004",
      title: "Thin walls",
      detail: `Estimated average wall ≈ ${wallThicknessEst.toFixed(2)} mm — below the ${profile.minWall} mm minimum for ${profile.process}.`,
      value: wallThicknessEst, unit: "mm",
    });
  }

  // Overhangs — only relevant for additive processes (printing), not CNC.
  if (profile.overhangMatters) {
    if (overhangPct > 25) {
      issues.push({
        severity: "warning",
        code: "DFM-005",
        title: "Large overhangs",
        detail: `${overhangPct.toFixed(0)}% of surface overhangs > 45°. ${profile.process} needs support structures — consider reorienting or adding supports.`,
        value: overhangPct, unit: "%",
      });
    } else if (overhangPct > 8) {
      issues.push({
        severity: "info",
        code: "DFM-006",
        title: "Minor overhangs",
        detail: `${overhangPct.toFixed(0)}% of surface overhangs > 45°. Some support material may be needed for ${profile.process}.`,
        value: overhangPct, unit: "%",
      });
    }
  }

  // Sharp edges — for metal, deburring/stress-raiser concern; for plastic, mold flow.
  if (nonSmoothEdges > 0) {
    const sharpDetail = material === "metal"
      ? `${nonSmoothEdges} sharp edge${nonSmoothEdges !== 1 ? "s" : ""}. Add chamfer()/fillet() to reduce stress concentration and deburring cost in CNC parts.`
      : `${nonSmoothEdges} sharp edge${nonSmoothEdges !== 1 ? "s" : ""}. Add fillet()/chamfer() to inside corners for better mold flow, casting, and fatigue resistance.`;
    issues.push({
      severity: "info",
      code: "DFM-007",
      title: "Sharp edges",
      detail: sharpDetail,
      value: nonSmoothEdges,
    });
  }

  if (issues.length === 0) {
    issues.push({
      severity: "info",
      code: "DFM-OK",
      title: "No issues detected",
      detail: "Model passes basic DFM checks. Verify with your specific process, tolerances, and material.",
    });
  }

  const errorCount   = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  return {
    issues,
    stats: {
      bbox: { w: bbW, d: bbD, h: bbH },
      minDimension: minDim,
      maxDimension: maxDim,
      surfaceAreaMm2: surfaceArea,
      volumeMm3: volume,
      wallThicknessEst,
      triangleCount: triCount,
      overhangPct,
      nonSmoothEdges,
    },
    errorCount,
    warningCount,
    material,
  };
}
