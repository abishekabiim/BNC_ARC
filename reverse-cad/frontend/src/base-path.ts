/**
 * Makes the app work when it is served under a sub-path.
 *
 * The app is mounted at the site root in development and in a plain
 * deployment, but a host can put it somewhere else — the AWC deployment serves
 * it at `/2dto3d/`. Vite's `base` already fixes the things it generates: the
 * JS chunks, the 50 MB wasm, the web workers. It cannot fix the ~36 hand-
 * written absolute paths in this codebase (`fetch("/api/worker/status")`,
 * `new EventSource("/api/preview/stream")`), because those are strings it has
 * no way to recognise.
 *
 * Under `/2dto3d/` those strings resolve to the SITE ROOT, where this backend
 * is not mounted — so every call lands on whatever else lives there (for AWC,
 * the sign-in page) and the app looks broken in a way that points nowhere.
 *
 * Two ways to fix that: rewrite every call site, or prefix them once at the
 * door. This does the second. One place to get right, nothing to remember when
 * adding a call, and it covers EventSource too — which `fetch` wrappers miss,
 * and which is exactly the stream that delivers models.
 *
 * At the root (`BASE_URL === "/"`) this installs nothing at all: PREFIX is
 * empty and both globals are left untouched, so a normal deployment behaves
 * byte-for-byte as before.
 *
 * Build for a sub-path with:   VITE_BASE=/2dto3d/ npm run build
 */

/**
 * The mount point, without its trailing slash: "" at the root, "/2dto3d"
 * under a sub-path. Vite replaces import.meta.env.BASE_URL at build time.
 */
export const BASE_PREFIX: string = (import.meta.env.BASE_URL ?? "/").replace(/\/+$/, "");

/**
 * An API path, resolved against the mount point.
 *
 * New code can call this directly; existing code does not have to, because
 * installBasePath() prefixes the same paths at the door. Both routes produce
 * the same URL, so mixing them is safe.
 */
export function apiUrl(path: string): string {
  return path.startsWith("/api/") || path === "/api" ? BASE_PREFIX + path : path;
}

/** True for the strings this should rewrite — an absolute API path, nothing else. */
function isApiPath(u: string): boolean {
  return u.startsWith("/api/") || u === "/api";
}

/**
 * The global object. In a browser this IS `window`; naming it this way lets
 * the module — and its tests — run under Node too, where `window` does not
 * exist and adding a DOM environment just to test two string rewrites would be
 * a dependency for nothing.
 */
const g = globalThis as unknown as {
  fetch: typeof fetch;
  EventSource?: typeof EventSource;
  location?: Location;
};

let installed = false;

/**
 * Prefix absolute /api paths for the whole page. Idempotent, and a no-op at
 * the site root.
 */
export function installBasePath(): void {
  if (installed || !BASE_PREFIX) return;
  installed = true;

  // ── fetch ────────────────────────────────────────────────────────────────
  const realFetch = g.fetch.bind(g);
  g.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === "string" && isApiPath(input)) {
      return realFetch(BASE_PREFIX + input, init);
    }
    // A URL object carries an origin already, so only its pathname can match.
    if (input instanceof URL && isApiPath(input.pathname)) {
      const next = new URL(input.href);
      next.pathname = BASE_PREFIX + next.pathname;
      return realFetch(next, init);
    }
    // A Request is rebuilt rather than mutated — its url is read-only.
    if (typeof Request !== "undefined" && input instanceof Request) {
      const parsed = new URL(input.url, g.location?.href);
      if (parsed.origin === g.location?.origin && isApiPath(parsed.pathname)) {
        parsed.pathname = BASE_PREFIX + parsed.pathname;
        return realFetch(new Request(parsed.href, input), init);
      }
    }
    return realFetch(input, init);
  }) as typeof window.fetch;

  // ── EventSource ──────────────────────────────────────────────────────────
  // The live status and the model push are server-sent events. EventSource
  // does not go through fetch, so a fetch-only patch leaves the one stream the
  // app most depends on pointing at the wrong origin.
  const RealEventSource = g.EventSource;
  if (RealEventSource) {
    const Patched = function (this: unknown, url: string | URL, init?: EventSourceInit) {
      const u = typeof url === "string" && isApiPath(url) ? BASE_PREFIX + url : url;
      return new RealEventSource(u, init);
    } as unknown as typeof EventSource;
    // Keep CONNECTING/OPEN/CLOSED and instanceof working for callers.
    Patched.prototype = RealEventSource.prototype;
    Object.defineProperties(Patched, {
      CONNECTING: { value: RealEventSource.CONNECTING },
      OPEN: { value: RealEventSource.OPEN },
      CLOSED: { value: RealEventSource.CLOSED },
    });
    g.EventSource = Patched;
  }
}

// Installed on import, not from a call in main.tsx.
//
// ES imports are hoisted and evaluated before the importing module's body
// runs, so `import … ; installBasePath()` in main.tsx would patch the globals
// only AFTER App.tsx and everything it imports had been evaluated. Any
// module-scope request in that graph would already have gone to the wrong
// place. Evaluating it here, from the first import in the entry point, closes
// that window.
//
// Guarded by `installed`, so a test calling installBasePath() again is a
// no-op, and absent entirely at the site root.
if (typeof globalThis !== "undefined") installBasePath();
