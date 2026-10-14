/**
 * CJS loader shim for opencascade.full.js.
 *
 * MUST be .cjs so it always executes in a CommonJS context.
 *
 * Problem: opencascade.full.js is an Emscripten output that:
 *   1. Uses CJS globals (__dirname, require) at module-level (IIFE scope)
 *   2. Ends with `export default Module` (ESM syntax)
 *   3. Requires __dirname to be defined when the IIFE executes
 *
 * In Vitest's module runner, even .cjs files don't get __dirname injected
 * into the modules they require(). We use vm.Script to execute the module
 * source in a patched sandbox where all CJS globals are explicitly provided.
 *
 * The ESM `export default Module` is replaced with `module.exports = Module`
 * before execution so vm.Script can handle it as plain CommonJS.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

// Resolve the wasm binary path
const occtJsPath = (function() {
  try {
    return fs.realpathSync(require.resolve("opencascade.js/dist/opencascade.full.js"));
  } catch (_) {
    return path.resolve(__dirname, "../../..", "node_modules", "opencascade.js", "dist", "opencascade.full.js");
  }
})();
const occtDir = path.dirname(occtJsPath);
const wasmPath = path.join(occtDir, "opencascade.full.wasm");

function buildFactory() {
  let source = fs.readFileSync(occtJsPath, "utf8");

  // Replace the ESM export with a CJS assignment so vm.Script can parse it
  source = source.replace(/^export\s+default\s+(\w+)\s*;?\s*$/m, "module.exports = $1;");

  const fakeModule = { exports: {} };

  // Provide all CJS globals and browser/Node globals that Emscripten expects
  const sandbox = {
    // CJS globals — this is what opencascade.full.js needs at its IIFE scope
    __dirname: occtDir,
    __filename: occtJsPath,
    require: require,
    module: fakeModule,
    exports: fakeModule.exports,
    // Node.js process and core globals
    process: process,
    Buffer: Buffer,
    console: console,
    global: global,
    // Timer APIs used by Emscripten
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    setInterval: setInterval,
    clearInterval: clearInterval,
    setImmediate: typeof setImmediate !== "undefined" ? setImmediate : setTimeout,
    clearImmediate: typeof clearImmediate !== "undefined" ? clearImmediate : clearTimeout,
    // Web APIs that Emscripten checks for (undefined in Node — set to undefined)
    document: undefined,
    window: undefined,
    importScripts: undefined,
    Worker: undefined,
    // URL / encoding APIs
    URL: typeof URL !== "undefined" ? URL : undefined,
    URLSearchParams: typeof URLSearchParams !== "undefined" ? URLSearchParams : undefined,
    TextDecoder: typeof TextDecoder !== "undefined" ? TextDecoder : undefined,
    TextEncoder: typeof TextEncoder !== "undefined" ? TextEncoder : undefined,
    // Performance
    performance: typeof performance !== "undefined" ? performance : undefined,
  };

  const context = vm.createContext(sandbox);
  const script = new vm.Script(source, { filename: occtJsPath });
  script.runInContext(context);

  const exported = sandbox.module.exports;
  if (typeof exported === "function") return exported;
  if (exported && typeof exported.default === "function") return exported.default;

  throw new Error("Could not extract OpenCascade factory from opencascade.full.js");
}

let _factory = null;

function getFactory() {
  if (!_factory) _factory = buildFactory();
  return _factory;
}

/**
 * Returns a Promise<OpenCascadeInstance>.
 */
function loadOcct(extraOpts) {
  const factory = getFactory();
  return factory(
    Object.assign(
      { locateFile: function(p) { return p.endsWith(".wasm") ? wasmPath : p; } },
      extraOpts || {}
    )
  );
}

module.exports = { loadOcct };
