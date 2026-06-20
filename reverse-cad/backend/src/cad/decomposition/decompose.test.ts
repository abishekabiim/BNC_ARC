import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";

// Hoist mockCreate so it is available inside the vi.mock factory (which is
// itself hoisted above all imports by Vitest).
const mockCreate = vi.hoisted(() => vi.fn());

vi.mock("@anthropic-ai/sdk", () => ({
  // Must use a regular function (not an arrow) so it can be called with `new`.
  default: vi.fn(function () {
    return { messages: { create: mockCreate } };
  }),
}));

import { decompose } from "./decompose";
import type { DecompositionResult } from "./types";
import { CANONICAL_EXAMPLES } from "./examples";

// First canonical example (EXAMPLE_SPUR_GEAR) used as the success fixture.
const VALID_EXAMPLE = CANONICAL_EXAMPLES[0];

function makeResponse(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

// ─────────────────────────────────────────────────────────────────────────────
// Success path
// ─────────────────────────────────────────────────────────────────────────────

describe("decompose — success path", () => {
  beforeEach(() => mockCreate.mockReset());

  it("returns a DecompositionResult when the LLM returns valid JSON", async () => {
    mockCreate.mockResolvedValueOnce(makeResponse(JSON.stringify(VALID_EXAMPLE)));
    const result = await decompose("spur gear");
    expect(result).not.toBeNull();
    expect((result as DecompositionResult).objectType).toBe("gear");
  });

  it("applies G4 enforcement — generatorRequired is true even when LLM returned false", async () => {
    const tampered = { ...VALID_EXAMPLE, generatorRequired: false };
    mockCreate.mockResolvedValueOnce(makeResponse(JSON.stringify(tampered)));
    const result = await decompose("spur gear");
    expect(result).not.toBeNull();
    expect((result as DecompositionResult).generatorRequired).toBe(true);
  });

  it("passes the prompt string as the user message content", async () => {
    mockCreate.mockResolvedValueOnce(makeResponse(JSON.stringify(VALID_EXAMPLE)));
    await decompose("mountain bicycle");
    expect(mockCreate).toHaveBeenCalledOnce();
    const callArgs = mockCreate.mock.calls[0][0] as { messages: { content: string }[] };
    expect(callArgs.messages[0].content).toBe("mountain bicycle");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// JSON parse failures
// ─────────────────────────────────────────────────────────────────────────────

describe("decompose — JSON parse failures", () => {
  beforeEach(() => mockCreate.mockReset());

  it("returns null for plain-text response", async () => {
    mockCreate.mockResolvedValueOnce(makeResponse("Here is the component list:"));
    expect(await decompose("gear")).toBeNull();
  });

  it("returns null for empty string response", async () => {
    mockCreate.mockResolvedValueOnce(makeResponse(""));
    expect(await decompose("gear")).toBeNull();
  });

  it("returns null for whitespace-only response", async () => {
    mockCreate.mockResolvedValueOnce(makeResponse("   \n  \t  "));
    expect(await decompose("gear")).toBeNull();
  });

  it("returns null for truncated JSON", async () => {
    mockCreate.mockResolvedValueOnce(makeResponse('{"objectType": "gear"'));
    expect(await decompose("gear")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Validation failures
// ─────────────────────────────────────────────────────────────────────────────

describe("decompose — validation failures", () => {
  beforeEach(() => mockCreate.mockReset());

  it("returns null when components array is empty (G6)", async () => {
    const invalid = { ...VALID_EXAMPLE, components: [] };
    mockCreate.mockResolvedValueOnce(makeResponse(JSON.stringify(invalid)));
    expect(await decompose("gear")).toBeNull();
  });

  it("returns null when all components have an unknown canonicalType", async () => {
    const invalid = {
      ...VALID_EXAMPLE,
      components: [
        {
          id: "x",
          canonicalType: "invented_type_xyz",
          quantity: 1,
          required: true,
          sizeHint: {},
          generatorTrigger: false,
        },
      ],
    };
    mockCreate.mockResolvedValueOnce(makeResponse(JSON.stringify(invalid)));
    expect(await decompose("gear")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// API failures
// ─────────────────────────────────────────────────────────────────────────────

describe("decompose — API failures", () => {
  beforeEach(() => mockCreate.mockReset());

  it("returns null when the SDK throws a generic Error", async () => {
    mockCreate.mockRejectedValueOnce(new Error("network error"));
    expect(await decompose("gear")).toBeNull();
  });

  it("returns null when the SDK throws an auth error", async () => {
    mockCreate.mockRejectedValueOnce(new Error("401 Unauthorized"));
    expect(await decompose("gear")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Timeout
// ─────────────────────────────────────────────────────────────────────────────

describe("decompose — timeout", () => {
  beforeEach(() => {
    mockCreate.mockReset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns null when the API does not respond within timeoutMs", async () => {
    // Never-resolving mock — only the decompose timeout timer exists.
    mockCreate.mockImplementation(() => new Promise(() => { /* never resolves */ }));
    const resultPromise = decompose("gear", { timeoutMs: 1_000 });
    await vi.runAllTimersAsync();
    expect(await resultPromise).toBeNull();
  });

  it("returns a result when the API responds before timeoutMs elapses", async () => {
    // Mock resolves after 100 ms; decompose timeout is 5 000 ms.
    mockCreate.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(makeResponse(JSON.stringify(VALID_EXAMPLE))), 100)
        )
    );
    const resultPromise = decompose("gear", { timeoutMs: 5_000 });
    await vi.runAllTimersAsync();
    expect(await resultPromise).not.toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Content block edge cases
// ─────────────────────────────────────────────────────────────────────────────

describe("decompose — content block edge cases", () => {
  beforeEach(() => mockCreate.mockReset());

  it("returns null when the content array is empty", async () => {
    mockCreate.mockResolvedValueOnce({ content: [] });
    expect(await decompose("gear")).toBeNull();
  });

  it("returns null when the first block is not a text block", async () => {
    mockCreate.mockResolvedValueOnce({
      content: [{ type: "tool_use", id: "t1", name: "fn", input: {} }],
    });
    expect(await decompose("gear")).toBeNull();
  });
});
