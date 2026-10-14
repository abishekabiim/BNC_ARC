/**
 * Sketch wire-closure checker:  npx tsx scripts/check-wire.ts <dsl-file>
 *
 * extrude()/revolve() build a planar face from the sketch wire, which silently
 * produces an UNCAPPED SKIN instead of a solid when the loop doesn't close.
 * Neither the grammar validator nor runScript() catches that — only the OCCT
 * face builder does, at render time in the browser.
 *
 * dsl-spec.geometry.test.ts asserts this, but only for the two examples baked
 * into DSL_SPEC. This runs the same check against any DSL file.
 *
 * NOTE: sk.spline() endpoints ARE tracked here, because a spline's first and
 * last control points are its true endpoints — but be aware the spec's own
 * closure guard ignores spline segments entirely.
 */
import fs from "node:fs";

type Pt = [number, number];
const EPS = 1e-6;
const rad = (d: number) => (d * Math.PI) / 180;
const fmt = (p: Pt) => `(${p[0]}, ${p[1]})`;

const file = process.argv[2];
if (!file) {
  console.error("usage: tsx check-wire.ts <dsl-file>");
  process.exit(2);
}

const src = fs.readFileSync(file, "utf8");
const segs: Array<{ start: Pt; end: Pt; kind: string; line: number }> = [];

src.split("\n").forEach((raw, i) => {
  const l = raw.trim();
  let m: RegExpExecArray | null;
  if ((m = /^sk\.line\(\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\)/.exec(l))) {
    const [x1, y1, x2, y2] = m.slice(1, 5).map(Number) as number[];
    segs.push({ start: [x1!, y1!], end: [x2!, y2!], kind: "line", line: i + 1 });
  } else if ((m = /^sk\.arc\(\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\)/.exec(l))) {
    const [cx, cy, r, a1, a2] = m.slice(1, 6).map(Number) as number[];
    segs.push({
      start: [cx! + r! * Math.cos(rad(a1!)), cy! + r! * Math.sin(rad(a1!))],
      end:   [cx! + r! * Math.cos(rad(a2!)), cy! + r! * Math.sin(rad(a2!))],
      kind: "arc", line: i + 1,
    });
  } else if ((m = /^sk\.spline\(\s*\[(.+)\]\s*\)/.exec(l))) {
    const nums = m[1]!.match(/-?[\d.]+/g)?.map(Number) ?? [];
    if (nums.length >= 4) {
      segs.push({
        start: [nums[0]!, nums[1]!],
        end:   [nums[nums.length - 2]!, nums[nums.length - 1]!],
        kind: "spline", line: i + 1,
      });
    }
  }
});

if (segs.length === 0) {
  console.log("no sk.line / sk.arc / sk.spline segments — nothing to check");
  process.exit(0);
}

const same = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS;
let bad = 0;

for (let i = 1; i < segs.length; i++) {
  if (!same(segs[i]!.start, segs[i - 1]!.end)) {
    console.error(
      `BREAK at line ${segs[i]!.line}: ${segs[i]!.kind} starts ${fmt(segs[i]!.start)} ` +
        `but previous ${segs[i - 1]!.kind} ended ${fmt(segs[i - 1]!.end)}`,
    );
    bad++;
  }
}
if (!same(segs[segs.length - 1]!.end, segs[0]!.start)) {
  console.error(
    `NOT CLOSED: last ${segs[segs.length - 1]!.kind} ends ${fmt(segs[segs.length - 1]!.end)} ` +
      `but wire started ${fmt(segs[0]!.start)}`,
  );
  bad++;
}

const kinds = segs.reduce<Record<string, number>>((a, s) => ((a[s.kind] = (a[s.kind] ?? 0) + 1), a), {});
const summary = Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(", ");

if (bad) {
  console.error(`WIRE OPEN — ${bad} defect(s) across ${segs.length} segments (${summary})`);
  process.exit(1);
}
console.log(`WIRE CLOSED — ${segs.length} segments (${summary}) form one loop`);
