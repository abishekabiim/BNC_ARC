/**
 * STEP 8 — AnthropicProvider integration tests.
 *
 * Verifies that:
 *   1. decompose() + buildGenerationPrompt() are wired into generate().
 *   2. Every failure in the decomposition path falls back to the baseline
 *      prompt without affecting the generation pipeline.
 *   3. The existing retry loop, GenerateResult shape, and multi-turn
 *      self-correction messages are fully preserved.
 *
 * Mock strategy:
 *   - vi.mock("../cad/decomposition") replaces the entire decomposition barrel
 *     so decompose.ts's module-level `new Anthropic()` never runs (no key
 *     required for these tests).
 *   - Global fetch is stubbed to simulate Anthropic API responses without
 *     real network calls.
 */

import { vi } from "vitest";

// ── Hoist mock refs so they are available inside the vi.mock factory ─────────
const mockDecompose = vi.hoisted(() => vi.fn());
const mockBuildGenerationPrompt = vi.hoisted(() => vi.fn());

// Replace the entire decomposition barrel — prevents decompose.ts's
// module-level `new Anthropic()` from executing.
vi.mock("../cad/decomposition", () => ({
  decompose: mockDecompose,
  buildGenerationPrompt: mockBuildGenerationPrompt,
}));

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { AnthropicProvider } from "./anthropic";

// ── Fixtures ─────────────────────────────────────────────────────────────────

// VALID_DSL must be DSL that extractCode() recognises AND validateDsl()
// accepts — the provider now validates every reply before returning it, so a
// snippet that merely looks like code is not enough. A CadQuery snippet here
// fails with `undefined variable "cq"`, which is what it should do.
// (checked against validateDsl directly: a bare `body` on the last line is
// rejected — the last line must be a shape expression or an assignment.)
const VALID_DSL = "body = box(80, 50, 30)\nfillet(body, 3)";

// INVALID_DSL must produce an empty string from extractCode() so that
// `lastCode` is falsy and the retry loop continues. An empty API response
// body achieves this reliably.
const INVALID_DSL = "";

const FAKE_MANIFEST = {
  objectType: "gear",
  components: [],
  assemblyHints: [],
  generatorRequired: false,
};

/**
 * Build a successful Anthropic API response with the given DSL text.
 *
 * Carries BOTH shapes deliberately. The auxiliary calls (research, vision,
 * critique) read a whole response through `json()`; the generation call asks
 * for `stream: true` and reassembles SSE text deltas, so it needs `body`. A
 * mock with only `json()` makes every generation test fail inside readStream
 * with "returned an empty response" — which says nothing about the real code.
 */
function apiResponse(text: string): Response {
  const sse =
    `event: content_block_delta\n` +
    `data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text } })}\n\n` +
    `event: message_stop\n` +
    `data: ${JSON.stringify({ type: "message_stop" })}\n\n`;

  return {
    ok: true,
    json: vi.fn().mockResolvedValue({ content: [{ type: "text", text }] }),
    text: vi.fn().mockResolvedValue(""),
    body: {
      getReader() {
        let sent = false;
        return {
          read: async () => {
            if (sent) return { done: true, value: undefined };
            sent = true;
            return { done: false, value: new TextEncoder().encode(sse) };
          },
        };
      },
    },
  } as unknown as Response;
}

/** Build a failed Anthropic API response (non-2xx). */
function apiError(status: number, body: string): Response {
  return {
    ok: false,
    status,
    text: vi.fn().mockResolvedValue(body),
  } as unknown as Response;
}

// ── Test setup ───────────────────────────────────────────────────────────────

let mockFetch: ReturnType<typeof vi.fn>;
let provider: AnthropicProvider;

beforeEach(() => {
  mockFetch = vi.fn();
  vi.stubGlobal("fetch", mockFetch);
  mockDecompose.mockReset();
  mockBuildGenerationPrompt.mockReset();
  provider = new AnthropicProvider("test-api-key");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. Decomposition path — prompt routing
// ─────────────────────────────────────────────────────────────────────────────

describe("AnthropicProvider — decomposition prompt routing", () => {
  it("uses the baseline prompt when decompose returns null", async () => {
    mockDecompose.mockResolvedValue(null);
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: gear");
    // calls[0]=visualResearch(empty so no ref appended), calls[1]=generation
    mockFetch
      .mockResolvedValueOnce(apiResponse(""))          // visualResearch → no ref text
      .mockResolvedValue(apiResponse(VALID_DSL));      // generation

    await provider.generate("gear");

    const body = JSON.parse(mockFetch.mock.calls[1][1].body);
    expect(body.messages[0].content).toBe("Create a 3D model: gear");
    expect(mockBuildGenerationPrompt).toHaveBeenCalledWith("gear", null);
  });

  it("uses the enriched prompt when decompose returns a manifest", async () => {
    const enriched =
      "Create a 3D model: gear\n\n## Component Manifest\nObject type: gear";
    mockDecompose.mockResolvedValue(FAKE_MANIFEST);
    mockBuildGenerationPrompt.mockReturnValue(enriched);
    // calls[0]=visualResearch(empty so no ref appended), calls[1]=generation
    mockFetch
      .mockResolvedValueOnce(apiResponse(""))          // visualResearch → no ref text
      .mockResolvedValue(apiResponse(VALID_DSL));      // generation

    await provider.generate("gear");

    const body = JSON.parse(mockFetch.mock.calls[1][1].body);
    expect(body.messages[0].content).toBe(enriched);
    expect(body.messages[0].content).toContain("## Component Manifest");
  });

  it("falls back gracefully and completes when decompose throws unexpectedly", async () => {
    mockDecompose.mockRejectedValue(new Error("unexpected boom"));
    // With parallelisation, .catch(() => null) converts the rejection to null,
    // so buildGenerationPrompt IS still called (with null manifest).
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: gear");
    // calls[0]=visualResearch(empty so no ref appended), calls[1]=generation
    mockFetch
      .mockResolvedValueOnce(apiResponse(""))          // visualResearch → no ref text
      .mockResolvedValue(apiResponse(VALID_DSL));      // generation

    const result = await provider.generate("gear");

    expect(result.code).toBeTruthy();
    expect(mockBuildGenerationPrompt).toHaveBeenCalledWith("gear", null);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. buildGenerationPrompt argument contract
// ─────────────────────────────────────────────────────────────────────────────

describe("AnthropicProvider — buildGenerationPrompt argument contract", () => {
  it("calls buildGenerationPrompt with the raw prompt and decompose's return value", async () => {
    mockDecompose.mockResolvedValue(FAKE_MANIFEST);
    mockBuildGenerationPrompt.mockReturnValue(
      "Create a 3D model: gear\n\n## Component Manifest\nObject type: gear",
    );
    mockFetch.mockResolvedValue(apiResponse(VALID_DSL));

    await provider.generate("gear");

    expect(mockBuildGenerationPrompt).toHaveBeenCalledTimes(1);
    expect(mockBuildGenerationPrompt).toHaveBeenCalledWith("gear", FAKE_MANIFEST);
  });

  it("is called with null manifest when decompose throws (parallel .catch converts rejection)", async () => {
    mockDecompose.mockRejectedValue(new Error("boom"));
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: gear");
    mockFetch.mockResolvedValue(apiResponse(VALID_DSL));

    await provider.generate("gear");

    // .catch(() => null) on the parallel decompose call means buildGenerationPrompt
    // is still called, just with null instead of a manifest.
    expect(mockBuildGenerationPrompt).toHaveBeenCalledTimes(1);
    expect(mockBuildGenerationPrompt).toHaveBeenCalledWith("gear", null);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Generation retry loop — preserved behaviour
// ─────────────────────────────────────────────────────────────────────────────

describe("AnthropicProvider — generation retry loop", () => {
  it("returns attempts=1 and correct GenerateResult shape on first-try success", async () => {
    mockDecompose.mockResolvedValue(null);
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: test");
    mockFetch.mockResolvedValue(apiResponse(VALID_DSL));

    const result = await provider.generate("test");

    expect(result.attempts).toBe(1);
    expect(result.code).toBe(VALID_DSL);
    expect(result.provider).toBe("anthropic");
    expect(typeof result.model).toBe("string");
  });

  it("returns attempts=3 and valid code when the first two attempts fail", async () => {
    mockDecompose.mockResolvedValue(null);
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: test");
    // calls[0] = visualResearch, calls[1-3] = generation attempts
    mockFetch
      .mockResolvedValueOnce(apiResponse(""))            // visualResearch
      .mockResolvedValueOnce(apiResponse(INVALID_DSL))   // attempt 1
      .mockResolvedValueOnce(apiResponse(INVALID_DSL))   // attempt 2
      .mockResolvedValueOnce(apiResponse(VALID_DSL));    // attempt 3

    const result = await provider.generate("test");

    expect(result.attempts).toBe(3);
    expect(result.code).toBe(VALID_DSL);
    // 1 research + 3 generation + 1 critique. The critique pass runs once after
    // a successful attempt (see wantsCritique in generate), and this count was
    // never updated when it was added — it asserted 4 and the code made 5.
    expect(mockFetch).toHaveBeenCalledTimes(5);
  });

  it("throws after MAX_ATTEMPTS when every attempt returns no code", async () => {
    mockDecompose.mockResolvedValue(null);
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: test");
    // All fetches return empty body — extractCode returns "" on every attempt.
    mockFetch.mockResolvedValue(apiResponse(INVALID_DSL));

    await expect(provider.generate("test")).rejects.toThrow(
      "DSL generation failed after 5 attempts",
    );
    expect(mockFetch).toHaveBeenCalledTimes(6); // 1 research + 5 generation
  });

  it("throws when the Anthropic API returns a non-2xx status", async () => {
    mockDecompose.mockResolvedValue(null);
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: test");
    mockFetch.mockResolvedValue(apiError(429, "rate limit exceeded"));

    // sanitizeAiError converts 429 into a BNC-branded message (no provider name).
    await expect(provider.generate("test")).rejects.toThrow(
      "BNC AI rate limit reached",
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Multi-turn self-correction messages
// ─────────────────────────────────────────────────────────────────────────────

describe("AnthropicProvider — self-correction messages", () => {
  it("appends assistant + user-correction messages after a failed attempt", async () => {
    mockDecompose.mockResolvedValue(null);
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: test");
    // calls[0]=visualResearch, calls[1]=attempt1(fail: no code extracted),
    // calls[2]=attempt2(pass: DSL extracted and validated)
    mockFetch
      .mockResolvedValueOnce(apiResponse(""))             // visualResearch
      .mockResolvedValueOnce(apiResponse(INVALID_DSL))   // attempt 1 — empty → no code
      .mockResolvedValueOnce(apiResponse(VALID_DSL));    // attempt 2 (retry)

    await provider.generate("test");

    // calls[2] is the retry: must carry 3 messages: original user + assistant + correction
    const retryBody = JSON.parse(mockFetch.mock.calls[2][1].body);
    expect(retryBody.messages).toHaveLength(3);
    expect(retryBody.messages[1].role).toBe("assistant");
    expect(retryBody.messages[2].role).toBe("user");
    // The "nothing came back" correction, distinct from the "it did not
    // validate" one — this attempt returned no code at all.
    expect(retryBody.messages[2].content).toContain(
      "Your response did not contain any DSL.",
    );
  });

  it("correction message names the DSL and what it must end with", async () => {
    mockDecompose.mockResolvedValue(null);
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: test");
    // calls[0]=visualResearch, calls[1]=attempt1(fail), calls[2]=attempt2(pass)
    mockFetch
      .mockResolvedValueOnce(apiResponse(""))             // visualResearch
      .mockResolvedValueOnce(apiResponse(INVALID_DSL))   // attempt 1
      .mockResolvedValueOnce(apiResponse(VALID_DSL));    // attempt 2 (retry)

    await provider.generate("test");

    const retryBody = JSON.parse(mockFetch.mock.calls[2][1].body);
    const correctionMsg = retryBody.messages[2].content as string;
    // It must state the language and the one structural rule the validator
    // enforces, or the retry tends to come back shaped the same way.
    expect(correctionMsg).toContain("CAD DSL");
    expect(correctionMsg).toContain("shape expression or assignment");
  });

  it("feeds a validation error back verbatim when the DSL did not validate", async () => {
    mockDecompose.mockResolvedValue(null);
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: test");
    // A CadQuery snippet is now INVALID input: the validator rejects it with
    // `undefined variable "cq"`, and that exact message must reach the model.
    mockFetch
      .mockResolvedValueOnce(apiResponse(""))                                          // visualResearch
      .mockResolvedValueOnce(apiResponse("result = cq.Workplane('XY').box(80, 50, 30)")) // attempt 1
      .mockResolvedValueOnce(apiResponse(VALID_DSL));                                  // attempt 2

    await provider.generate("test");

    const retryBody = JSON.parse(mockFetch.mock.calls[2][1].body);
    const correctionMsg = retryBody.messages[2].content as string;
    expect(correctionMsg).toContain("That DSL did not validate");
    expect(correctionMsg).toContain('undefined variable "cq"');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Decompose called exactly once per generate() invocation
// ─────────────────────────────────────────────────────────────────────────────

describe("AnthropicProvider — decompose call count", () => {
  it("calls decompose exactly once even when generation retries multiple times", async () => {
    mockDecompose.mockResolvedValue(null);
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: test");
    mockFetch
      .mockResolvedValueOnce(apiResponse(INVALID_DSL))
      .mockResolvedValueOnce(apiResponse(INVALID_DSL))
      .mockResolvedValueOnce(apiResponse(VALID_DSL));

    await provider.generate("test");

    expect(mockDecompose).toHaveBeenCalledTimes(1);
    // 1 research + 2 generation + 1 critique: the third mock is consumed by the
    // research call, so generation succeeds on its second attempt.
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it("calls decompose exactly once when generation succeeds on the first attempt", async () => {
    mockDecompose.mockResolvedValue(FAKE_MANIFEST);
    mockBuildGenerationPrompt.mockReturnValue("Create a 3D model: gear");
    mockFetch.mockResolvedValue(apiResponse(VALID_DSL));

    await provider.generate("gear");

    expect(mockDecompose).toHaveBeenCalledTimes(1);
  });
});
