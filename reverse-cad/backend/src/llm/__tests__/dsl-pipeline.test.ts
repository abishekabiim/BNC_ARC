/**
 * Phase 5 — DSL pipeline tests.
 *
 * Verifies that:
 *   1. MockProvider.generate() returns codeLanguage === "dsl" and code that
 *      passes validateDsl().
 *   2. MockProvider templates produce valid DSL for mug, box, and tube prompts.
 *   3. CloudflareProvider.generate() propagates codeLanguage === "dsl" when
 *      the upstream API returns a valid DSL snippet.
 *   4. OllamaProvider.generate() returns codeLanguage === "dsl" on both the
 *      validated-success path and the best-effort fallback path.
 *   5. LocalProvider generator fast-path result has codeLanguage === "dsl".
 *
 * These are unit tests — no real network calls, no OCCT compilation.
 * The compileAndRender() import in LocalProvider is mocked to avoid loading
 * the WASM kernel.
 */

import { vi } from "vitest";

// ── Hoist mock refs ───────────────────────────────────────────────────────────

const mockCompileAndRender = vi.hoisted(() => vi.fn());

// Mock the OCCT kernel so LocalProvider's compileAndRender() call is a no-op.
vi.mock("../../kernel/index", () => ({
  compileAndRender: mockCompileAndRender,
}));

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { MockProvider } from "../mock";
import { CloudflareProvider } from "../cloudflare";
import { OllamaProvider } from "../ollama";
import { LocalProvider } from "../local";
import { validateDsl } from "../../dsl-validator";

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Build a successful Cloudflare/OpenAI-compatible chat completion response. */
function cfResponse(content: string): Response {
  return {
    ok: true,
    json: vi.fn().mockResolvedValue({
      choices: [{ message: { content } }],
    }),
    text: vi.fn().mockResolvedValue(""),
  } as unknown as Response;
}

/** Build a successful Ollama /api/chat response. */
function ollamaResponse(content: string): Response {
  return {
    ok: true,
    json: vi.fn().mockResolvedValue({
      message: { content },
    }),
    text: vi.fn().mockResolvedValue(""),
  } as unknown as Response;
}

/** A minimal DSL snippet that passes validateDsl(). */
const VALID_DSL_SNIPPET = "box(80, 50, 30)";

// ── Test setup ────────────────────────────────────────────────────────────────

let mockFetch: ReturnType<typeof vi.fn>;

beforeEach(() => {
  mockFetch = vi.fn();
  vi.stubGlobal("fetch", mockFetch);
  mockCompileAndRender.mockReset();
  // Default: compileAndRender resolves with an empty buffer (geometry not under test).
  mockCompileAndRender.mockResolvedValue(Buffer.from(""));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. MockProvider — codeLanguage and DSL validity
// ─────────────────────────────────────────────────────────────────────────────

describe("MockProvider — codeLanguage and DSL validity", () => {
  it("returns codeLanguage === 'dsl' for any prompt", async () => {
    const provider = new MockProvider();
    const result = await provider.generate("a box");
    expect(result.codeLanguage).toBe("dsl");
  });

  it("returns code that passes validateDsl() for any prompt", async () => {
    const provider = new MockProvider();
    const result = await provider.generate("a box");
    const validation = validateDsl(result.code);
    expect(validation.ok).toBe(true);
  });

  it("returns provider === 'mock'", async () => {
    const provider = new MockProvider();
    const result = await provider.generate("a box");
    expect(result.provider).toBe("mock");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. MockProvider — template DSL validity (mug, box, tube)
// ─────────────────────────────────────────────────────────────────────────────

describe("MockProvider — template DSL validity", () => {
  const provider = new MockProvider();

  it("mug template produces valid DSL", async () => {
    const result = await provider.generate("a mug");
    const validation = validateDsl(result.code);
    expect(validation.ok).toBe(true);
  });

  it("box template produces valid DSL", async () => {
    const result = await provider.generate("a box");
    const validation = validateDsl(result.code);
    expect(validation.ok).toBe(true);
  });

  it("tube template produces valid DSL", async () => {
    const result = await provider.generate("a tube");
    const validation = validateDsl(result.code);
    expect(validation.ok).toBe(true);
  });

  it("mug template result has codeLanguage === 'dsl'", async () => {
    const result = await provider.generate("a coffee mug");
    expect(result.codeLanguage).toBe("dsl");
  });

  it("box template result has codeLanguage === 'dsl'", async () => {
    const result = await provider.generate("a block");
    expect(result.codeLanguage).toBe("dsl");
  });

  it("tube template result has codeLanguage === 'dsl'", async () => {
    const result = await provider.generate("a pipe");
    expect(result.codeLanguage).toBe("dsl");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. CloudflareProvider — codeLanguage on success
// ─────────────────────────────────────────────────────────────────────────────

describe("CloudflareProvider — codeLanguage on success", () => {
  // Cloudflare key format: "accountId:apiToken"
  const provider = new CloudflareProvider("test-account:test-token");

  it("returns codeLanguage === 'dsl' when the API returns valid DSL", async () => {
    mockFetch.mockResolvedValue(cfResponse(VALID_DSL_SNIPPET));

    const result = await provider.generate("a box");

    expect(result.codeLanguage).toBe("dsl");
  });

  it("returns provider === 'cloudflare'", async () => {
    mockFetch.mockResolvedValue(cfResponse(VALID_DSL_SNIPPET));

    const result = await provider.generate("a box");

    expect(result.provider).toBe("cloudflare");
  });

  it("returns code that passes validateDsl() when API returns valid DSL", async () => {
    mockFetch.mockResolvedValue(cfResponse(VALID_DSL_SNIPPET));

    const result = await provider.generate("a box");

    const validation = validateDsl(result.code);
    expect(validation.ok).toBe(true);
  });

  it("returns attempts === 1 on first-try success", async () => {
    mockFetch.mockResolvedValue(cfResponse(VALID_DSL_SNIPPET));

    const result = await provider.generate("a box");

    expect(result.attempts).toBe(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. OllamaProvider — codeLanguage on both success and fallback paths
// ─────────────────────────────────────────────────────────────────────────────

describe("OllamaProvider — codeLanguage on validated success", () => {
  const provider = new OllamaProvider("qwen2.5-coder");

  it("returns codeLanguage === 'dsl' when DSL validates on first attempt", async () => {
    mockFetch.mockResolvedValue(ollamaResponse(VALID_DSL_SNIPPET));

    const result = await provider.generate("a box");

    expect(result.codeLanguage).toBe("dsl");
  });

  it("returns attempts === 1 and valid code on first-attempt success", async () => {
    mockFetch.mockResolvedValue(ollamaResponse(VALID_DSL_SNIPPET));

    const result = await provider.generate("a box");

    expect(result.attempts).toBe(1);
    const validation = validateDsl(result.code);
    expect(validation.ok).toBe(true);
  });

  it("returns provider === 'local' on success", async () => {
    mockFetch.mockResolvedValue(ollamaResponse(VALID_DSL_SNIPPET));

    const result = await provider.generate("a box");

    expect(result.provider).toBe("local");
  });
});

describe("OllamaProvider — codeLanguage on best-effort fallback", () => {
  const provider = new OllamaProvider("qwen2.5-coder");

  it("returns codeLanguage === 'dsl' even when both attempts fail validation", async () => {
    // Return an empty body on both attempts — extractCode("") is "" which
    // fails validateDsl (empty code).
    mockFetch.mockResolvedValue(ollamaResponse(""));

    const result = await provider.generate("a box");

    // Both attempts fail; OllamaProvider returns best-effort draft with warning.
    expect(result.codeLanguage).toBe("dsl");
  });

  it("returns a warning string when best-effort fallback is used", async () => {
    mockFetch.mockResolvedValue(ollamaResponse(""));

    const result = await provider.generate("a box");

    expect(result.warning).toBeDefined();
    expect(typeof result.warning).toBe("string");
  });

  it("returns attempts === 2 on best-effort fallback", async () => {
    mockFetch.mockResolvedValue(ollamaResponse(""));

    const result = await provider.generate("a box");

    expect(result.attempts).toBe(2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. LocalProvider — generator fast-path result has codeLanguage === "dsl"
// ─────────────────────────────────────────────────────────────────────────────

describe("LocalProvider — generator fast-path codeLanguage", () => {
  it("returns codeLanguage === 'dsl' for a mug prompt (generator fast-path)", async () => {
    // LocalProvider.generate() calls tryGenerators() which detects "mug" and
    // returns deterministic DSL without any LLM call. No fetch is needed.
    const provider = new LocalProvider();
    const result = await provider.generate("a mug");

    expect(result.codeLanguage).toBe("dsl");
  });

  it("returns provider === 'generator' for a mug prompt", async () => {
    const provider = new LocalProvider();
    const result = await provider.generate("a mug");

    expect(result.provider).toBe("generator");
  });

  it("returns valid DSL code for a mug prompt", async () => {
    const provider = new LocalProvider();
    const result = await provider.generate("a mug");

    const validation = validateDsl(result.code);
    expect(validation.ok).toBe(true);
  });

  it("returns codeLanguage === 'dsl' for a car prompt (generator fast-path)", async () => {
    const provider = new LocalProvider();
    const result = await provider.generate("a car");

    expect(result.codeLanguage).toBe("dsl");
  });

  it("returns codeLanguage === 'dsl' for a drone prompt (generator fast-path)", async () => {
    const provider = new LocalProvider();
    const result = await provider.generate("a drone");

    expect(result.codeLanguage).toBe("dsl");
  });
});
