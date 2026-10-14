/**
 * Headless OCCT part check:  npx tsx scripts/occt-check.ts <dsl-file>
 *
 * Builds every color()-tagged part with the REAL OpenCascade kernel — the same
 * one the browser uses — and reports OK/FAIL per part with its bounding box.
 *
 * This is the check that was missing. `validate-cli` only evaluates the node
 * tree, and `inspect-cli` uses ThreeJsKernel, which lacks extrude/fillet/mirror
 * and therefore skips most parts. Worse, `evaluate()` in the app swallows a
 * part that fails to build (console.warn + skip), so a broken part is visually
 * indistinguishable from one you never modelled.
 *
 * Exits non-zero if any part fails to build.
 */
import fs from "node:fs";
import * as THREE from "three";
// @ts-expect-error - node entry point ships no bundled types path
import initOpenCascade from "opencascade.js/dist/node.js";
import { runScript } from "../src/cad/executor";
import { extractColoredParts, build, withBuildCache } from "../src/cad/evaluate";
import { OcctOps } from "../src/cad/kernel/occt/ops";

const file = process.argv[2];
if (!file) {
  console.error("usage: tsx occt-check.ts <dsl-file>");
  process.exit(2);
}

const pad = (n: number) => (n >= 0 ? " " : "") + n.toFixed(0).padStart(6);

/** Recover declaration order names: `name = color(...)` in source order. */
function partNames(src: string): string[] {
  const out: string[] = [];
  for (const line of src.split("\n")) {
    const m = /^(\w+)\s*=\s*color\(/.exec(line.trim());
    if (m) out.push(m[1]!);
  }
  return out;
}

async function main() {
  const src = fs.readFileSync(file!, "utf8");
  const names = partNames(src);

  console.log("loading OpenCascade wasm (headless)...");
  const oc = await initOpenCascade();
  const ops = new OcctOps(oc as never);

  // Thin CadKernel facade: forward every call straight to OcctOps, exactly as
  // OpenCascadeKernel does. Built as a Proxy so we don't have to restate all
  // ~30 delegating methods (and can't drift from them).
  const kernel = new Proxy({ name: "opencascade" } as Record<string, unknown>, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      const v = (ops as unknown as Record<string, unknown>)[prop];
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(ops) : v;
    },
    has() { return true; },
  });

  const { node } = runScript(src);
  const parts = extractColoredParts(node) ?? [];
  console.log(`color() parts found: ${parts.length}  (names parsed: ${names.length})\n`);

  let ok = 0;
  const failed: string[] = [];

  // Mirror evaluate(): memoise shared sub-trees so timings reflect what the app
  // actually pays. Without this, every part derived from the body rebuilds it.
  withBuildCache(() => {
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    // Prefer the label baked into color(shape, hex, label) — declaration order
    // does not always match the union-chain order the kernel walks, so the
    // parsed variable names can drift out of alignment.
    const name = p.label ?? names[i] ?? "?";
    try {
      const t0 = Date.now();
      const shape = build(p.node, kernel as never);
      const mesh = ops.toMesh(shape as never);
      const ms = Date.now() - t0;
      const bb = new THREE.Box3().setFromObject(mesh.mesh);
      if (!isFinite(bb.min.x)) throw new Error("empty mesh (no geometry produced)");
      console.log(
        `  [${String(i).padStart(2)}] OK   ${name.padEnd(13)} ${p.hex}  ` +
          `${String(ms).padStart(6)}ms  ` +
          `tris=${String(mesh.triangleCount).padStart(6)}  ` +
          `X[${pad(bb.min.x)}..${pad(bb.max.x)}] ` +
          `Y[${pad(bb.min.y)}..${pad(bb.max.y)}] ` +
          `Z[${pad(bb.min.z)}..${pad(bb.max.z)}]`,
      );
      ok++;
    } catch (e) {
      console.log(`  [${String(i).padStart(2)}] FAIL ${name.padEnd(13)} ${p.hex}  :: ${(e as Error).message}`);
      failed.push(name);
    }
  }
  });

  console.log(`\n${ok}/${parts.length} parts built`);
  if (failed.length) console.log(`FAILED: ${failed.join(", ")}`);

  // Parts building individually is NOT sufficient: the app renders the whole
  // final union. A 50-deep boolean chain can fail even when every operand is
  // fine, and then nothing appears in the viewport at all.
  console.log("\nbuilding FULL assembly (what the viewport renders)...");
  try {
    const whole = build(node, kernel as never);
    const wm = ops.toMesh(whole as never);
    const wb = new THREE.Box3().setFromObject(wm.mesh);
    if (!isFinite(wb.min.x)) throw new Error("empty mesh (no geometry produced)");
    console.log(
      `ASSEMBLY OK  tris=${wm.triangleCount}  ` +
        `X[${pad(wb.min.x)}..${pad(wb.max.x)}] Y[${pad(wb.min.y)}..${pad(wb.max.y)}] Z[${pad(wb.min.z)}..${pad(wb.max.z)}]`,
    );
  } catch (e) {
    console.log(`ASSEMBLY FAILED :: ${(e as Error).message}`);
    process.exit(1);
  }

  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error(`HARNESS ERROR: ${(e as Error).stack ?? e}`);
  process.exit(1);
});
