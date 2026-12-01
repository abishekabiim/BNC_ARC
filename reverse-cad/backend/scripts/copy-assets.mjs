/**
 * Copies the non-TypeScript files under src/ into dist/, keeping their paths.
 *
 * `tsc` emits only what it compiles, so anything beside the TypeScript — today
 * `src/kernel/occt-loader.cjs`, which load-node.js requires at runtime — is
 * simply absent from a built backend. `npm start` then dies on the first
 * require with MODULE_NOT_FOUND, while `npm run dev` is fine because tsx runs
 * straight from src/. Copying the whole non-TS set rather than that one file
 * keeps the next one added from reintroducing the same crash.
 */
import { cp, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, "..", "src");
const DIST = join(here, "..", "dist");

/** Every file under `dir` that tsc would not have emitted. */
async function assets(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      // Tests never ship; __tests__ / __benchmarks__ hold fixtures we don't want.
      if (entry.name.startsWith("__") || entry.name === "node_modules") continue;
      out.push(...(await assets(full)));
    } else if (!/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

if (!existsSync(DIST)) {
  console.error("copy-assets: no dist/ — run tsc first.");
  process.exit(1);
}

const files = await assets(SRC);
for (const file of files) {
  const target = join(DIST, relative(SRC, file));
  await mkdir(dirname(target), { recursive: true });
  await cp(file, target);
}
console.log(`copy-assets: ${files.length} file(s) copied into dist/`);
