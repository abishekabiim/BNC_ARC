/**
 * Local text embeddings — no API key, no network calls at request time.
 *
 * Uses a small sentence-transformer (all-MiniLM-L6-v2, 384 dims) running
 * in-process via @xenova/transformers. The model weights are downloaded once
 * from the Hugging Face hub on first use and cached under node_modules/
 * .cache (or TRANSFORMERS_CACHE if set); every call after that is fully
 * offline. Used to semantically match a user's prompt against reference-
 * asset categories when keyword matching finds nothing (see
 * ../reference-library.ts).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FeatureExtractionPipeline = (text: string, opts: { pooling: "mean"; normalize: boolean }) => Promise<{ data: Float32Array }>;

const MODEL_ID = "Xenova/all-MiniLM-L6-v2";

let pipelinePromise: Promise<FeatureExtractionPipeline> | null = null;

function loadPipeline(): Promise<FeatureExtractionPipeline> {
  if (!pipelinePromise) {
    pipelinePromise = import("@xenova/transformers").then(({ pipeline }) =>
      pipeline("feature-extraction", MODEL_ID) as unknown as Promise<FeatureExtractionPipeline>,
    );
  }
  return pipelinePromise;
}

/**
 * Embed a piece of text into a 384-dim unit vector (mean-pooled, L2-normalized
 * so cosine similarity reduces to a dot product).
 *
 * Returns undefined instead of throwing when the model can't be loaded (e.g.
 * no network on first-ever run) — callers must treat semantic matching as an
 * optional enhancement over keyword matching, never a hard dependency.
 */
export async function embed(text: string): Promise<number[] | undefined> {
  // Several unit tests stub global fetch to inspect/count LLM API calls.
  // transformers.js's ONNX runtime backend fetches its WASM binary from a
  // CDN via that same global fetch on first use, which would silently
  // inflate those counts. Skipping semantic matching under Vitest keeps
  // test runs offline and deterministic; production behavior is unaffected.
  if (process.env.VITEST) return undefined;
  try {
    const extractor = await loadPipeline();
    const output = await extractor(text, { pooling: "mean", normalize: true });
    return Array.from(output.data);
  } catch (err) {
    console.warn(`[rag] local embedding unavailable, falling back to keyword-only matching: ${(err as Error).message}`);
    return undefined;
  }
}

/** Cosine similarity for two equal-length vectors. Assumes both are already unit-normalized. */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i]! * b[i]!;
  return dot;
}
