/**
 * "Are the drawing's holes actually in the model?" — the check that overall size
 * cannot make.
 *
 * A plate can measure exactly right and still be wrong where it matters. The
 * coupling plate (request #19, 2026-09-04) passed its bounding-box check on all
 * three axes to 0.00 mm while carrying **six** R3 holes on a bolt circle the
 * drawing dimensions with **eight**. Nothing in the pipeline could see that: the
 * extents were perfect, so the build was reported as matching.
 *
 * Counting cylindrical faces by radius catches it. A through-hole of radius r
 * contributes a cylindrical face of radius r, so "the drawing says 8 × R3" is a
 * question the built solid can answer directly.
 *
 * Only the radii actually listed are checked. A profile's own flank radii
 * (R100, R50, R29 on that plate) are cylindrical faces too, and demanding they
 * be declared would make the check tedious enough to skip.
 */

export interface HoleSpec { radius: number; count: number }

/** Radii within this (mm) are the same feature — kernel radii are floats. */
export const RADIUS_MATCH_TOLERANCE = 0.05;

/**
 * Parse `"R3x8,R4x8,R11x1"` — the drawing's hole callouts. Also accepts a bare
 * `"3x8"`, and `×` for the multiplier. Returns null on anything malformed so a
 * typo fails loudly rather than silently checking nothing.
 */
export function parseExpectedHoles(text: string): HoleSpec[] | null {
  const parts = text.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const out: HoleSpec[] = [];
  for (const p of parts) {
    const m = /^r?([0-9]*\.?[0-9]+)\s*[x×]\s*([0-9]+)$/i.exec(p);
    if (!m) return null;
    const radius = Number(m[1]);
    const count = Number(m[2]);
    if (!Number.isFinite(radius) || radius <= 0 || !Number.isInteger(count) || count < 0) return null;
    // Two specs for the same radius cannot be allocated unambiguously: the
    // matcher claims every face within tolerance so that EXTRA holes show up,
    // which means the first spec would swallow the second's faces. Reject it as
    // the malformed input it is instead of silently mis-reporting.
    if (out.some((s) => Math.abs(s.radius - radius) <= RADIUS_MATCH_TOLERANCE)) return null;
    out.push({ radius, count });
  }
  return out;
}

export interface HoleCheckRow {
  radius: number;
  expected: number;
  actual: number;
  ok: boolean;
}

export interface HoleCheck {
  ok: boolean;
  rows: HoleCheckRow[];
  /** Cylindrical radii present in the model that were not asked about, for context. */
  others: Array<{ radius: number; count: number }>;
  tolerance: number;
}

/**
 * Compare the model's cylindrical-face radii against the drawing's hole list.
 * `actual` is one entry per cylindrical face, as the topology reports them.
 *
 * Every face within tolerance of a spec is claimed by it — deliberately, so that
 * a model with NINE R3 holes reports an extra rather than quietly passing a
 * check for eight. Duplicate radii in the spec are rejected at parse time, which
 * is what keeps that greedy claim unambiguous.
 */
export function compareHoles(
  actual: number[],
  expected: HoleSpec[],
  tolerance = RADIUS_MATCH_TOLERANCE,
): HoleCheck {
  const claimed = new Array(actual.length).fill(false);
  const rows: HoleCheckRow[] = [];
  for (const spec of expected) {
    let found = 0;
    for (let i = 0; i < actual.length; i++) {
      if (claimed[i]) continue;
      if (Math.abs(actual[i]! - spec.radius) <= tolerance) {
        claimed[i] = true;
        found++;
      }
    }
    rows.push({ radius: spec.radius, expected: spec.count, actual: found, ok: found === spec.count });
  }
  // Whatever the drawing did not ask about — usually the profile's own flanks.
  const others = new Map<number, number>();
  actual.forEach((r, i) => {
    if (claimed[i]) return;
    const k = Math.round(r * 100) / 100;
    others.set(k, (others.get(k) ?? 0) + 1);
  });
  return {
    ok: rows.every((r) => r.ok),
    rows,
    others: [...others.entries()]
      .map(([radius, count]) => ({ radius, count }))
      .sort((a, b) => b.radius - a.radius),
    tolerance,
  };
}

/** The comparison as a table, naming exactly how many of which hole are missing. */
export function formatHoleCheck(check: HoleCheck): string {
  if (check.rows.length === 0) return "HOLE CHECK: nothing to compare — no hole list given.";
  const lines = check.rows.map((r) => {
    const miss = r.actual - r.expected;
    const note = miss === 0 ? "" : miss < 0 ? `  (${-miss} MISSING)` : `  (${miss} unexpected extra)`;
    return `  ${r.ok ? "ok  " : "FAIL"} R${r.radius}`.padEnd(14) +
           `expected ${String(r.expected).padStart(3)}   found ${String(r.actual).padStart(3)}${note}`;
  });
  const head = check.ok
    ? "HOLE CHECK PASSED"
    : "HOLE CHECK FAILED — the model does not have the drawing's holes";
  const others = check.others.length
    ? "\n  (other cylindrical faces, not checked: " +
      check.others.map((o) => `R${o.radius}x${o.count}`).join(", ") + ")"
    : "";
  return [head, ...lines].join("\n") + others;
}
