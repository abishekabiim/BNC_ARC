/**
 * 2-D geometric constraint solver — Gauss-Newton with numerical Jacobian.
 *
 * Variables: flat array [x0, y0, x1, y1, ...] for all points.
 * Constraints each contribute one or two residual equations f_i(vars) = 0.
 * The solver iterates  Δx = -(J^T J + λI)^{-1} J^T f  until ||f|| < TOL.
 */

export type ConstraintKind =
  | "coincident"
  | "horizontal"
  | "vertical"
  | "parallel"
  | "perpendicular"
  | "equal"
  | "fixed"
  | "distance"
  | "angle"
  | "pointOnLine";

export interface SPoint { x: number; y: number; }

export interface SSeg { p1: number; p2: number; }

export interface SConstraint {
  kind: ConstraintKind;
  /** Point indices (into the SPoint array). */
  pts: number[];
  /** Segment indices (into the SSeg array). */
  segs: number[];
  /** Distance value (for "distance"), angle in degrees (for "angle"). */
  value?: number;
  /** Target coordinates (for "fixed"). */
  x?: number;
  y?: number;
}

export interface SolveResult {
  points: SPoint[];
  converged: boolean;
  iterations: number;
  residualError: number;
}

// ── Solver ────────────────────────────────────────────────────────────────────

const EPS_J  = 1e-7;   // finite-difference step for Jacobian
const TOL    = 1e-9;   // convergence tolerance
const MAX_IT = 150;    // iteration cap

export function solveConstraints(
  points: SPoint[],
  segs: SSeg[],
  constraints: SConstraint[],
): SolveResult {
  if (points.length === 0 || constraints.length === 0) {
    return { points: points.map(p => ({ ...p })), converged: true, iterations: 0, residualError: 0 };
  }

  const n = points.length * 2;
  const v = points.flatMap(p => [p.x, p.y]);

  // Determine which variables are locked by "fixed" constraints
  const locked = new Array<boolean>(n).fill(false);
  for (const c of constraints) {
    if (c.kind === "fixed" && c.pts.length > 0) {
      locked[c.pts[0]! * 2]     = true;
      locked[c.pts[0]! * 2 + 1] = true;
    }
  }

  // Coordinate accessors
  const gx = (v: number[], i: number) => v[i * 2]!;
  const gy = (v: number[], i: number) => v[i * 2 + 1]!;
  const sp = (si: number): [number, number] => segs[si] ? [segs[si]!.p1, segs[si]!.p2] : [0, 0];

  function residuals(v: number[]): number[] {
    const r: number[] = [];
    for (const c of constraints) {
      const [p0 = 0, p1 = 0] = c.pts;
      const [s0, s1] = c.segs;
      const [sa, sb] = s0 !== undefined ? sp(s0) : [0, 0];
      const [sc, sd] = s1 !== undefined ? sp(s1) : [0, 0];

      switch (c.kind) {
        case "coincident":
          r.push(gx(v, p0) - gx(v, p1), gy(v, p0) - gy(v, p1));
          break;

        case "horizontal":
          if (s0 !== undefined) {
            r.push(gy(v, sa) - gy(v, sb));
          } else {
            r.push(gy(v, p0) - gy(v, p1));
          }
          break;

        case "vertical":
          if (s0 !== undefined) {
            r.push(gx(v, sa) - gx(v, sb));
          } else {
            r.push(gx(v, p0) - gx(v, p1));
          }
          break;

        case "parallel": {
          const dx1 = gx(v, sb) - gx(v, sa), dy1 = gy(v, sb) - gy(v, sa);
          const dx2 = gx(v, sd) - gx(v, sc), dy2 = gy(v, sd) - gy(v, sc);
          r.push(dx1 * dy2 - dy1 * dx2);
          break;
        }

        case "perpendicular": {
          const dx1 = gx(v, sb) - gx(v, sa), dy1 = gy(v, sb) - gy(v, sa);
          const dx2 = gx(v, sd) - gx(v, sc), dy2 = gy(v, sd) - gy(v, sc);
          r.push(dx1 * dx2 + dy1 * dy2);
          break;
        }

        case "equal": {
          const d1sq = (gx(v,sb)-gx(v,sa))**2 + (gy(v,sb)-gy(v,sa))**2;
          const d2sq = (gx(v,sd)-gx(v,sc))**2 + (gy(v,sd)-gy(v,sc))**2;
          r.push(d1sq - d2sq);
          break;
        }

        case "fixed":
          r.push(gx(v, p0) - (c.x ?? 0), gy(v, p0) - (c.y ?? 0));
          break;

        case "distance": {
          const dx = gx(v, p1) - gx(v, p0), dy = gy(v, p1) - gy(v, p0);
          const d = Math.sqrt(dx * dx + dy * dy);
          r.push(d - (c.value ?? 0));
          break;
        }

        case "angle": {
          // Line makes angle θ with X axis: sin(θ)·dx − cos(θ)·dy = 0
          const theta = ((c.value ?? 0) * Math.PI) / 180;
          const dx = gx(v, sb) - gx(v, sa), dy = gy(v, sb) - gy(v, sa);
          r.push(Math.sin(theta) * dx - Math.cos(theta) * dy);
          break;
        }

        case "pointOnLine": {
          // p0 lies on line sa-sb: cross product of (sb-sa) × (p0-sa) = 0
          const dx = gx(v, sb) - gx(v, sa), dy = gy(v, sb) - gy(v, sa);
          r.push(dy * (gx(v, p0) - gx(v, sa)) - dx * (gy(v, p0) - gy(v, sa)));
          break;
        }
      }
    }
    return r;
  }

  let converged = false;
  let iter = 0;
  let finalErr = 0;

  for (iter = 0; iter < MAX_IT; iter++) {
    const res = residuals(v);
    finalErr = Math.sqrt(res.reduce((s, r) => s + r * r, 0));
    if (finalErr < TOL) { converged = true; break; }

    const m = res.length;

    // Numerical Jacobian (only for free variables)
    const J: number[][] = Array.from({ length: m }, () => new Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      if (locked[j]) continue;
      const saved = v[j]!;
      v[j] = saved + EPS_J;
      const rp = residuals(v);
      v[j] = saved;
      for (let i = 0; i < m; i++) J[i]![j] = (rp[i]! - res[i]!) / EPS_J;
    }

    // J^T J and J^T r
    const JtJ: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
    const Jtr: number[] = new Array(n).fill(0);
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < n; j++) {
        Jtr[j] += J[i]![j]! * res[i]!;
        for (let k = 0; k < n; k++) JtJ[j]![k] += J[i]![j]! * J[i]![k]!;
      }
    }

    // Damping: λ = 1e-4 · max(diag)
    const maxD = Math.max(1e-10, ...Array.from({ length: n }, (_, i) => JtJ[i]![i]!));
    for (let i = 0; i < n; i++) JtJ[i]![i] += 1e-4 * maxD;

    const delta = solveLinear(JtJ, Jtr.map(g => -g));
    for (let j = 0; j < n; j++) {
      if (!locked[j]) v[j] += delta[j]!;
    }
  }

  return {
    points: Array.from({ length: points.length }, (_, i) => ({ x: v[i * 2]!, y: v[i * 2 + 1]! })),
    converged,
    iterations: iter,
    residualError: finalErr,
  };
}

// ── Gaussian elimination with partial pivoting ────────────────────────────────

function solveLinear(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]!]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row]![col]!) > Math.abs(M[maxRow]![col]!)) maxRow = row;
    }
    [M[col], M[maxRow]] = [M[maxRow]!, M[col]!];

    const pivot = M[col]![col]!;
    if (Math.abs(pivot) < 1e-14) continue;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const f = M[row]![col]! / pivot;
      for (let j = col; j <= n; j++) M[row]![j] -= f * M[col]![j]!;
    }
  }

  return M.map((row, i) => {
    const p = row[i]!;
    return Math.abs(p) < 1e-14 ? 0 : row[n]! / p;
  });
}
