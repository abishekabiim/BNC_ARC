import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    // WASM loading requires CJS globals. Use the module evaluator mode
    // that preserves CJS semantics for .cjs files and their dependencies.
    sequence: {
      concurrent: false,
    },
  },
  resolve: {
    conditions: ["node", "require", "default"],
  },
});
