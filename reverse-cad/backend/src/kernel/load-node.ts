/**
 * Singleton WASM loader for Node.js.
 *
 * opencascade.full.js is an Emscripten-compiled module that uses CJS globals
 * (__dirname, require()) internally. It cannot run in an ESM/Vite execution
 * context where those globals are undefined.
 *
 * Solution: delegate to occt-loader.cjs — a `.cjs` file that Node/Vitest always
 * executes in CommonJS mode, so CJS globals are properly defined regardless of
 * the surrounding module system.
 *
 * Calling loadOcctNode() twice returns the same cached Promise — idempotent.
 */
import { createRequire } from "module";
import { pathToFileURL } from "url";
import path from "path";

// A require function anchored at this file — used to load our own .cjs shim.
const _req = createRequire(
  typeof __filename !== "undefined"
    ? pathToFileURL(__filename).href
    : pathToFileURL(path.join(process.cwd(), "_anchor_.js")).href,
);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { loadOcct } = _req("./occt-loader.cjs") as { loadOcct: (opts?: any) => Promise<any> };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cached: Promise<any> | null = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function loadOcctNode(): Promise<any> {
  if (!cached) {
    const start = Date.now();
    cached = loadOcct().then((oc: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      console.log(`[occt] WASM ready in ${Date.now() - start}ms`);
      return oc;
    });
  }
  return cached;
}
