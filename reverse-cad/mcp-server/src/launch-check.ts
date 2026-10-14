// Final check: launch the server with the EXACT command from repo .mcp.json
// (node <tsx-cli> <server.ts>) and confirm the MCP handshake + tool list work.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({
  command: "node",
  args: [
    "e:/BNC_ARC/reverse-cad/mcp-server/node_modules/tsx/dist/cli.mjs",
    "e:/BNC_ARC/reverse-cad/mcp-server/src/server.ts",
  ],
  cwd: "e:/BNC_ARC", // simulate Claude Code launching from the project root
});
const client = new Client({ name: "launch-check", version: "1.0.0" });
await client.connect(transport);
const tools = await client.listTools();
console.log("LAUNCH OK — tools:", tools.tools.map((t) => t.name).join(", "));
await client.close();
process.exit(0);
