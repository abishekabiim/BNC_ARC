/**
 * Measures what the persistent build cache actually saves.
 *
 * Pass 1 builds every part cold. Pass 2 rebuilds the SAME CadNode tree, which
 * is the situation after a parameter change for every part that does not depend
 * on the changed param — the regen engine hands those steps back their original
 * nodes. Pass 2 should therefore be near-zero.
 */
import fs from "node:fs";
import initOpenCascade from "opencascade.js/dist/node.js";
import { OcctOps } from "../src/cad/kernel/occt/ops";
import { runScript } from "../src/cad/executor";
import { extractColoredParts, build, withBuildCache } from "../src/cad/evaluate";

const file = process.argv[2];
if (!file) { console.error("usage: cache-bench <file.dsl>"); process.exit(1); }

async function main() {
  const src = fs.readFileSync(file!, "utf8");
  const oc = await initOpenCascade();
  const ops = new OcctOps(oc as never);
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
  console.log(`parts: ${parts.length}`);

  const pass = (label: string) => {
    const t0 = Date.now();
    let ok = 0;
    withBuildCache(() => {
      for (const p of parts) {
        try { if (build(p.node, kernel as never)) ok++; } catch { /* count only */ }
      }
    });
    const ms = Date.now() - t0;
    console.log(`${label}: ${ms} ms  (${ok}/${parts.length} built)`);
    return ms;
  };

  const cold = pass("PASS 1 cold      ");
  const warm = pass("PASS 2 same nodes");
  const pct = cold > 0 ? Math.round((1 - warm / cold) * 100) : 0;
  console.log(`\nunchanged-part rebuild cost cut by ${pct}%  (${cold} ms -> ${warm} ms)`);
}

void main();
