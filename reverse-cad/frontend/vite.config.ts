import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import http from "http";

// Without an explicit keep-alive agent, the dev proxy opens a brand-new TCP
// connection to the backend for every single proxied request and closes it
// right after — each close leaves a TIME_WAIT socket that Windows holds for
// ~120s. The "ARC" status badge polls /api/preview/status every few seconds;
// over a long dev session that accumulates thousands of TIME_WAIT sockets and
// can exhaust the ephemeral port range, making brand-new connections (even to
// completely unrelated endpoints) hang rather than fail cleanly. Reusing one
// keep-alive connection avoids generating that pile-up in the first place.
const keepAliveAgent = new http.Agent({ keepAlive: true });

// The same TIME_WAIT pile-up the agent above prevents on the Vite→backend leg
// can also happen on the browser→Vite leg: Vite's own dev server defaults to
// Node's 5s keepAliveTimeout, shorter than the 8s MCP status poll interval,
// so the browser's "reusable" connection to Vite is always already dead by
// the next poll. Vite doesn't expose keepAliveTimeout as a server option, so
// this reaches the underlying http.Server via configureServer.
const raiseKeepAliveTimeout = {
  name: "raise-keep-alive-timeout",
  configureServer(viteServer: { httpServer: { keepAliveTimeout: number } | null }) {
    if (viteServer.httpServer) viteServer.httpServer.keepAliveTimeout = 65_000;
  },
};

/**
 * Where the app is mounted. "/" unless VITE_BASE says otherwise:
 *
 *     VITE_BASE=/2dto3d/ npm run build
 *
 * This is what makes the built page work under a sub-path — Vite rewrites the
 * JS chunks, the 50 MB wasm and the web-worker URLs from it. The hand-written
 * absolute "/api/…" strings it cannot see are handled by src/base-path.ts,
 * which reads the same value back out of import.meta.env.BASE_URL.
 *
 * Normalised to a leading and trailing slash, because Vite requires both and
 * an operator writing "2dto3d" should not get a silently broken build.
 */
const base = (() => {
  const raw = process.env.VITE_BASE?.trim();
  if (!raw || raw === "/") return "/";
  return `/${raw.replace(/^\/+|\/+$/g, "")}/`;
})();

export default defineConfig({
  base,
  plugins: [react(), raiseKeepAliveTimeout],
  // opencascade.js ships a large Emscripten glue module + 50MB wasm; keep it out
  // of Vite's dependency pre-bundling (esbuild) which mishandles it.
  optimizeDeps: {
    exclude: ["opencascade.js"],
  },
  server: {
    port: 5174,
    proxy: {
      "/api": {
        // 127.0.0.1, NOT localhost: on Windows, localhost resolves to ::1
        // first, and the IPv6 loopback path to the backend intermittently
        // stalls for tens of seconds under connection churn while IPv4
        // connects instantly — observed as the whole app "hanging".
        target: "http://127.0.0.1:4001",
        changeOrigin: true,
        agent: keepAliveAgent,
      },
    },
    // Allow serving the wasm asset.
    fs: { allow: [".."] },
  },
});
