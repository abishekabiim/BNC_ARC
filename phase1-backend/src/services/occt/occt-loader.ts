import { logger } from "../../utils/logger.js";

/**
 * opencascade.js is a large WASM module. Instantiate it ONCE per process and
 * share the instance. Initialisation is async (WASM compile + bootstrap); we
 * memoise the promise so concurrent callers await the same init.
 *
 * NOTE: the concrete OpenCascade type is supplied by opencascade.js's generated
 * typings. We alias it as `OC` to keep the rest of the codebase decoupled from
 * the exact import path / version.
 */
export type OC = Awaited<ReturnType<typeof instantiate>>;

let instance: Promise<OC> | null = null;

async function instantiate() {
  // Dynamic import keeps the heavy module out of the cold path until first use.
  const mod = await import("opencascade.js");
  const initOpenCascade = mod.default;
  const oc = await initOpenCascade();
  return oc;
}

export function getOcct(): Promise<OC> {
  if (!instance) {
    logger.info("Initialising OpenCascade (WASM) — one-time per process");
    instance = instantiate()
      .then((oc) => {
        logger.info("OpenCascade ready");
        return oc;
      })
      .catch((err) => {
        // Reset so a later request can retry instead of caching a failure.
        instance = null;
        logger.error({ err }, "OpenCascade initialisation failed");
        throw err;
      });
  }
  return instance;
}

/** Warm the kernel at boot so the first user request isn't slow. */
export async function warmupOcct(): Promise<void> {
  await getOcct();
}
