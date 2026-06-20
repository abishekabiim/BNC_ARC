import type { OpenCascadeInstance } from "opencascade.js";
// Import the Emscripten glue + wasm DIRECTLY (not the package's index.js, whose
// bare `import ... .wasm` is rejected by Vite). `?url` gives Vite a served URL
// for the 50MB binary; we feed it to the module via `locateFile` — the same
// thing index.js does internally, without the unsupported ESM-wasm import.
import ocFullJS from "opencascade.js/dist/opencascade.full.js";
import ocWasmUrl from "opencascade.js/dist/opencascade.full.wasm?url";

type OcctModuleFactory = new (config: {
  locateFile: (path: string) => string;
}) => Promise<OpenCascadeInstance>;

let cached: Promise<OpenCascadeInstance> | null = null;

export function loadOcctBrowser(): Promise<OpenCascadeInstance> {
  if (!cached) {
    const Factory = ocFullJS as unknown as OcctModuleFactory;
    cached = (new Factory({
      locateFile: (path: string) => (path.endsWith(".wasm") ? ocWasmUrl : path),
    }) as unknown) as Promise<OpenCascadeInstance>;
  }
  return cached;
}
