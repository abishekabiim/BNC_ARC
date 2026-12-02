/**
 * The sub-path prefix — exercising the real module, not a copy of its rules.
 *
 * This is code that fails SILENTLY in both directions: too little and every
 * API call goes to the site root under /2dto3d/; too much and it mangles the
 * provider URLs shown in Settings or double-prefixes a path. Both read as
 * "the app is broken" with nothing pointing here.
 *
 * BASE_PREFIX is fixed when the module is evaluated, so each case stubs
 * import.meta.env.BASE_URL, resets the module registry and imports it fresh.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

type Mod = typeof import("./base-path");

/** Load base-path.ts as if the app had been built with this base. */
async function loadWith(baseUrl: string): Promise<Mod> {
  vi.resetModules();
  vi.stubEnv("BASE_URL", baseUrl);
  return import("./base-path");
}

let realFetch: typeof globalThis.fetch;
let realES: typeof EventSource;

beforeEach(() => {
  realFetch = globalThis.fetch;
  realES = globalThis.EventSource;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  globalThis.EventSource = realES;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("apiUrl, under a sub-path", () => {
  it("prefixes absolute API paths", async () => {
    const { apiUrl, BASE_PREFIX } = await loadWith("/2dto3d/");
    expect(BASE_PREFIX).toBe("/2dto3d");
    expect(apiUrl("/api/worker/status")).toBe("/2dto3d/api/worker/status");
    expect(apiUrl("/api/preview/stream")).toBe("/2dto3d/api/preview/stream");
    expect(apiUrl("/api")).toBe("/2dto3d/api");
  });

  it("leaves anything that is not an absolute API path alone", async () => {
    const { apiUrl } = await loadWith("/2dto3d/");
    // Provider base URLs are shown in Settings — rewriting these would be bad.
    expect(apiUrl("https://api.anthropic.com/v1/messages")).toBe("https://api.anthropic.com/v1/messages");
    expect(apiUrl("https://api.groq.com/openai/v1")).toBe("https://api.groq.com/openai/v1");
    expect(apiUrl("/apiary/thing")).toBe("/apiary/thing");   // looks like /api, isn't
    expect(apiUrl("/assets/index.js")).toBe("/assets/index.js");
    expect(apiUrl("api/health")).toBe("api/health");          // relative already resolves
  });

  it("does not double-prefix a path that already carries the base", async () => {
    const { apiUrl } = await loadWith("/2dto3d/");
    expect(apiUrl("/2dto3d/api/health")).toBe("/2dto3d/api/health");
  });

  it("tolerates a base written without slashes", async () => {
    const { BASE_PREFIX, apiUrl } = await loadWith("/2dto3d");  // no trailing slash
    expect(BASE_PREFIX).toBe("/2dto3d");
    expect(apiUrl("/api/health")).toBe("/2dto3d/api/health");
  });
});

describe("at the site root, nothing is installed", () => {
  it("apiUrl is identity and the globals are untouched", async () => {
    const before = globalThis.fetch;
    const { apiUrl, BASE_PREFIX } = await loadWith("/");
    expect(BASE_PREFIX).toBe("");
    expect(apiUrl("/api/worker/status")).toBe("/api/worker/status");
    // The module self-installs on import; at the root that must be a no-op.
    expect(globalThis.fetch).toBe(before);
  });
});

describe("the installed wrappers", () => {
  it("rewrites a string URL passed to fetch, and only an API one", async () => {
    const seen: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      seen.push(String(input));
      return new Response("{}");
    }) as unknown as typeof globalThis.fetch;

    await loadWith("/2dto3d/");   // installs over the spy above

    await globalThis.fetch("/api/worker/status");
    await globalThis.fetch("https://api.anthropic.com/v1/messages");
    expect(seen).toEqual(["/2dto3d/api/worker/status", "https://api.anthropic.com/v1/messages"]);
  });

  it("rewrites the EventSource URL — it never goes through fetch", async () => {
    const seen: string[] = [];
    class FakeES {
      static readonly CONNECTING = 0;
      static readonly OPEN = 1;
      static readonly CLOSED = 2;
      constructor(url: string | URL) { seen.push(String(url)); }
    }
    globalThis.EventSource = FakeES as unknown as typeof EventSource;

    await loadWith("/2dto3d/");

    new globalThis.EventSource("/api/preview/stream");
    expect(seen).toEqual(["/2dto3d/api/preview/stream"]);
  });

  it("keeps EventSource's readyState constants reachable after patching", async () => {
    class FakeES {
      static readonly CONNECTING = 0;
      static readonly OPEN = 1;
      static readonly CLOSED = 2;
      constructor(_u: string | URL) { /* no-op */ }
    }
    globalThis.EventSource = FakeES as unknown as typeof EventSource;
    await loadWith("/2dto3d/");
    expect(globalThis.EventSource.OPEN).toBe(1);
    expect(globalThis.EventSource.CLOSED).toBe(2);
  });

  it("installs once, however many times it is called", async () => {
    const mod = await loadWith("/2dto3d/");
    const afterFirst = globalThis.fetch;
    mod.installBasePath();
    mod.installBasePath();
    expect(globalThis.fetch).toBe(afterFirst);
  });
});
