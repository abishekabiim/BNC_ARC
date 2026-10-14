/**
 * "Does the model actually measure what the drawing says?" — as a check that
 * passes or fails, rather than something a build reports and a reader eyeballs.
 *
 * A 2D → 3D build is only correct if its overall size matches the drawing, and
 * until now that comparison lived in prose: the engine printed a bounding box,
 * the instructions said to check it, and nothing caught it when that did not
 * happen. Feeding the drawing's own numbers in turns it into an exit code.
 *
 * Sizes are EXTENTS in millimetres — w = X, d = Y, h = Z — the same convention
 * as the Dimensions panel (cad/dimensions.ts) and the reference `target.json`,
 * so one set of numbers means the same thing everywhere.
 */

export interface Size3 { w: number; d: number; h: number }

/** ±0.5 mm, matching the tolerance the worker instructions state for a drawing. */
export const DEFAULT_BBOX_TOLERANCE = 0.5;

/**
 * Parse `"31.2x47x10"` — also `"31.2 × 47 × 10"` or `"31.2X47X10"`. Returns null
 * for anything not three positive numbers, so a typo fails loudly instead of
 * silently checking against garbage.
 */
export function parseExpectedSize(text: string): Size3 | null {
  const parts = text.trim().split(/\s*[x×X*]\s*/);
  if (parts.length !== 3) return null;
  const [w, d, h] = parts.map(Number);
  if (![w, d, h].every((n) => Number.isFinite(n) && n! >= 0)) return null;
  return { w: w!, d: d!, h: h! };
}

export interface AxisCheck {
  axis: "W (X)" | "D (Y)" | "H (Z)";
  actual: number;
  expected: number;
  delta: number;
  ok: boolean;
}

export interface BboxCheck {
  ok: boolean;
  rows: AxisCheck[];
  tolerance: number;
}

/**
 * Compare measured extents against the drawing's. An expected value of 0 means
 * "not stated on the drawing" and is skipped rather than treated as a target of
 * zero — a thickness the drawing omits must not fail the build.
 */
export function compareSize(actual: Size3, expected: Size3, tolerance = DEFAULT_BBOX_TOLERANCE): BboxCheck {
  const axes: Array<[AxisCheck["axis"], number, number]> = [
    ["W (X)", actual.w, expected.w],
    ["D (Y)", actual.d, expected.d],
    ["H (Z)", actual.h, expected.h],
  ];
  const rows: AxisCheck[] = [];
  for (const [axis, a, e] of axes) {
    if (!(e > 0)) continue;
    const delta = a - e;
    rows.push({ axis, actual: a, expected: e, delta, ok: Math.abs(delta) <= tolerance });
  }
  return { ok: rows.every((r) => r.ok), rows, tolerance };
}

/** The comparison as a table, for a build log someone has to act on. */
export function formatSizeCheck(check: BboxCheck): string {
  if (check.rows.length === 0) return "DIMENSION CHECK: nothing to compare — no expected size given.";
  const n = (v: number) => v.toFixed(2).padStart(9);
  const lines = check.rows.map(
    (r) => `  ${r.ok ? "ok  " : "FAIL"} ${r.axis}  built ${n(r.actual)}  drawing ${n(r.expected)}  ` +
           `off by ${(r.delta >= 0 ? "+" : "") + r.delta.toFixed(2)} mm`,
  );
  const head = check.ok
    ? `DIMENSION CHECK PASSED (±${check.tolerance} mm)`
    : `DIMENSION CHECK FAILED (±${check.tolerance} mm) — the model does not match the drawing`;
  return [head, ...lines].join("\n");
}
