import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // opencascade.js ships a large Emscripten glue module + 50MB wasm; keep it out
  // of Vite's dependency pre-bundling (esbuild) which mishandles it.
  optimizeDeps: {
    exclude: ["opencascade.js"],
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
    },
    // Allow serving the wasm asset.
    fs: { allow: [".."] },
  },
});
