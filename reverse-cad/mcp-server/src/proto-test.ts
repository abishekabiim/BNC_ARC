// Protocol test: spin up the server as a real MCP stdio subprocess and talk to
// it exactly the way Claude Code does — list tools, then call them.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const transport = new StdioClientTransport({
  command: "npx",
  args: ["tsx", path.join(__dirname, "server.ts")],
  cwd: path.resolve(__dirname, ".."),
});

const client = new Client({ name: "proto-test", version: "1.0.0" });

const text = (r: { content?: Array<{ type: string; text?: string }> }) =>
  (r.content ?? []).map((c) => c.text ?? "").join("\n");

const mug = `outer = cylinder(95, 48)
inner = cylinder(88, 41)
inner = translate(inner, 0, 0, 7)
body = subtract(outer, inner)
body = color(body, "#d8d8d8")
ringO = cylinder(14, 28)
ringI = cylinder(20, 18)
ring = subtract(ringO, ringI)
ring = rotateX(ring, 90)
handle = translate(ring, 55, 0, 52)
handle = color(handle, "#d8d8d8")
union(body, handle)`;

await client.connect(transport);

const tools = await client.listTools();
console.log("TOOLS:", tools.tools.map((t) => t.name).join(", "));

const ref = await client.callTool({ name: "get_dsl_reference", arguments: {} });
console.log("\nget_dsl_reference ->", text(ref as never).length, "chars");

const v = await client.callTool({ name: "validate_cad", arguments: { dsl: mug } });
console.log("\nvalidate_cad ->\n" + text(v as never));

const e = await client.callTool({
  name: "export_fcstd",
  arguments: { dsl: mug, filename: "proto_mug" },
});
console.log("\nexport_fcstd ->\n" + text(e as never));

await client.close();
console.log("\nPROTO_DONE");
process.exit(0);
