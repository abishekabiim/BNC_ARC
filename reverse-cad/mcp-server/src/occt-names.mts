// usage: npx tsx reverse-cad/mcp-server/src/occt-names.mts <text> [<text> ...]
// Which OpenCascade classes this build of opencascade.js has: every exported name containing one of the texts.
// (A class the C++ library has may be missing here, or carry a numbered constructor suffix: _1, _2, ...)
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const occtNode = require.resolve("opencascade.js/dist/node.js");
const init = (await import(pathToFileURL(occtNode).href)).default as (o?: unknown) => Promise<Record<string, unknown>>;
const oc = await init({ mainWasm: path.join(path.dirname(occtNode), "opencascade.full.wasm") });
const names = Object.keys(oc);
for (const text of process.argv.slice(2)) {
  const hit = names.filter((n) => n.toLowerCase().includes(text.toLowerCase())).sort();
  console.log(`${text}: ${hit.length ? hit.join("  ") : "(none)"}`);
}
