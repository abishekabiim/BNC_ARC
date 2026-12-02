/**
 * The one gate in front of the OCCT kernel.
 *
 * Every DSL compile in this process goes through here — browser requests, the
 * AI chat path, and the API engine agent alike. That matters: an OCCT build is
 * CPU-bound and effectively single-threaded, so two of them racing turn a
 * four-core box into a stalled one, and a build that wedges holds its core
 * until it is killed. A second, independent compile path would quietly defeat
 * the limit, which is why this lives in its own module rather than inside
 * index.ts where it started.
 *
 * Extracted unchanged from index.ts (the limits, the slot queue and the
 * timeout are the same numbers it used).
 */
import { compileAndRender, type OutputFormat } from "./kernel/index";

/** 32 KB input cap — larger than any real part, small enough to bound parse cost. */
export const DSL_MAX_BYTES = 32 * 1024;
/** 30 s per compile job. */
export const DSL_TIMEOUT_MS = 30_000;
/** Max simultaneous OCCT jobs. */
export const DSL_MAX_CONCURRENT = 2;

let activeCompiles = 0;
const compileQueue: Array<() => void> = [];

function acquireCompileSlot(): Promise<void> {
  if (activeCompiles < DSL_MAX_CONCURRENT) {
    activeCompiles++;
    return Promise.resolve();
  }
  return new Promise((resolve) => compileQueue.push(() => { activeCompiles++; resolve(); }));
}

function releaseCompileSlot(): void {
  activeCompiles--;
  const next = compileQueue.shift();
  if (next) next();
}

/** How many builds are running and waiting — for status output. */
export function compileLoad(): { active: number; queued: number } {
  return { active: activeCompiles, queued: compileQueue.length };
}

/**
 * Compile DSL to the requested format, under the size cap, the concurrency
 * limit and the timeout. Throws on any of the three, and on a kernel error.
 */
export async function compileDslSafe(code: string, fmt: OutputFormat): Promise<Buffer> {
  if (Buffer.byteLength(code, "utf8") > DSL_MAX_BYTES) {
    throw new Error(`DSL input exceeds ${DSL_MAX_BYTES / 1024} KB limit`);
  }
  await acquireCompileSlot();
  try {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("DSL compile timed out (30 s)")), DSL_TIMEOUT_MS),
    );
    return await Promise.race([compileAndRender(code, fmt), timeout]);
  } finally {
    releaseCompileSlot();
  }
}
