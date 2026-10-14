/**
 * BNC Arc CAD — MCP server.
 *
 * Exposes the BNC Arc CAD engine (DSL → CadNode → parametric FCStd export) as
 * MCP tools so Claude Code in VS Code can drive model generation directly —
 * Claude Code itself is the "LLM" (covered by your subscription), so NO API key
 * is needed during development. The same deterministic CAD engine is reused
 * verbatim from the web app, so switching to the API-key web path later changes
 * nothing in the geometry/export logic.
 *
 * Tools:
 *   get_dsl_reference  → returns the full DSL spec so the model knows the API
 *   validate_cad       → runs the DSL, reports parts / errors (no file written)
 *   export_fcstd       → runs the DSL and writes an editable .FCStd to disk
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

// ── Reused, unchanged, from the web app (pure-data modules — no browser deps) ──
import { runScript } from "../../frontend/src/cad/executor";
import {
  exportFcstdParametric,
  exportFcstdParametricMultiBody,
} from "../../frontend/src/cad/export/fcstdParametric";
import type { CadNode } from "../../frontend/src/cad/dsl";
// Single source of truth for the DSL reference (same prompt the API path uses).
import { DSL_SPEC } from "../../backend/src/dsl-spec";

// ── Paths ───────────────────────────────────────────────────────────────────

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// mcp-server/src → reverse-cad/exports  (override with BNC_ARC_EXPORT_DIR)
const DEFAULT_EXPORT_DIR =
  process.env.BNC_ARC_EXPORT_DIR ?? path.resolve(__dirname, "../../exports");

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Strip accidental markdown code fences the model might wrap the DSL in. */
function stripFences(code: string): string {
  return code
    .replace(/^\s*```[a-zA-Z]*\s*\n?/, "")
    .replace(/\n?```\s*$/, "")
    .trim();
}

/** Make a filesystem-safe FCStd filename from an arbitrary label. */
function safeFcstdName(name: string): string {
  const base = (name || "BNC_ARC_Model")
    .trim()
    .replace(/\.fcstd$/i, "")
    .replace(/[^A-Za-z0-9_\- ]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 120) || "BNC_ARC_Model";
  return `${base}.FCStd`;
}

/** Count the leaf solids / named parts in a CadNode tree (for a friendly summary). */
function countParts(node: CadNode): { leaves: number; named: string[] } {
  const named: string[] = [];
  let leaves = 0;
  const walk = (n: CadNode): void => {
    switch (n.type) {
      case "box":
      case "cylinder":
      case "sphere":
        leaves++;
        return;
      case "color":
        if (n.label) named.push(n.label);
        walk(n.child);
        return;
      case "union":
      case "subtract":
        walk(n.a);
        walk(n.b);
        return;
      case "translate":
      case "rotate":
      case "fillet":
      case "chamfer":
      case "linearPattern":
      case "circularPattern":
      case "mirror":
        walk(n.child);
        return;
      default:
        return; // extrude/revolve/loft/sweep — opaque leaves
    }
  };
  walk(node);
  return { leaves, named };
}

// ── Server ──────────────────────────────────────────────────────────────────

const server = new McpServer({ name: "bnc-arc-cad", version: "1.0.0" });

server.registerTool(
  "get_dsl_reference",
  {
    title: "Get BNC Arc CAD DSL reference",
    description:
      "Return the full BNC Arc CAD DSL reference (primitives, sketch API, " +
      "operations, transforms, color/assembly rules, sizing guide and worked " +
      "examples). ALWAYS call this first before writing DSL so the generated " +
      "code uses the exact supported API.",
    inputSchema: {},
  },
  async () => ({
    content: [{ type: "text", text: DSL_SPEC }],
  }),
);

const dslInput = {
  dsl: z
    .string()
    .describe(
      "BNC Arc CAD DSL code (bare-assignment style; last line is the final " +
        "shape expression). Call get_dsl_reference first for the exact API.",
    ),
};

server.registerTool(
  "validate_cad",
  {
    title: "Validate BNC Arc CAD DSL",
    description:
      "Evaluate DSL code WITHOUT writing a file. Returns whether it builds, " +
      "the number of solids, and any named color() parts — use it to iterate " +
      "on the model before exporting.",
    inputSchema: dslInput,
  },
  async ({ dsl }) => {
    const code = stripFences(dsl);
    try {
      const { node, multiBody, paramDefs } = runScript(code);
      const { leaves, named } = countParts(node);
      const bodies = multiBody?.bodies.map((b) => b.name) ?? [];
      const lines = [
        "✅ DSL is valid and builds.",
        `Solids: ${leaves}`,
        named.length ? `Named parts (color): ${named.join(", ")}` : "Named parts: none",
        bodies.length ? `Assembly bodies: ${bodies.join(", ")}` : "Assembly: single body",
        paramDefs.length
          ? `Parameters: ${paramDefs.map((p) => p.label).join(", ")}`
          : "Parameters: none",
      ];
      return { content: [{ type: "text", text: lines.join("\n") }] };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: `❌ DSL error: ${(err as Error).message}` }],
      };
    }
  },
);

server.registerTool(
  "export_fcstd",
  {
    title: "Export BNC Arc model to FCStd",
    description:
      "Evaluate DSL code and write an editable, parametric FreeCAD/BNC CAD " +
      ".FCStd file to disk (Part::Box/Cylinder/Cone/Sphere/Fuse/Cut/Fillet, " +
      "with intermediate operands hidden and a valid Camera so it opens with " +
      "no errors). Returns the absolute file path plus any export warnings.",
    inputSchema: {
      ...dslInput,
      filename: z
        .string()
        .optional()
        .describe("Output file name (without path). '.FCStd' is added if missing."),
      directory: z
        .string()
        .optional()
        .describe(
          "Absolute output directory. Defaults to <repo>/reverse-cad/exports " +
            "(or $BNC_ARC_EXPORT_DIR).",
        ),
    },
  },
  async ({ dsl, filename, directory }) => {
    const code = stripFences(dsl);
    try {
      const { node, multiBody } = runScript(code);
      const outName = safeFcstdName(filename ?? "BNC_ARC_Model");
      const modelName = outName.replace(/\.FCStd$/i, "");

      const result =
        multiBody && multiBody.bodies.length > 0
          ? exportFcstdParametricMultiBody(multiBody.bodies, modelName)
          : exportFcstdParametric(node, modelName);

      const outDir = directory ?? DEFAULT_EXPORT_DIR;
      fs.mkdirSync(outDir, { recursive: true });
      const outPath = path.join(outDir, outName);
      fs.writeFileSync(outPath, Buffer.from(result.bytes));

      const { leaves, named } = countParts(node);
      const lines = [
        `✅ Exported FCStd: ${outPath}`,
        `Size: ${(result.bytes.length / 1024).toFixed(1)} KB · ${leaves} solid(s)` +
          (named.length ? ` · parts: ${named.join(", ")}` : ""),
        result.supported
          ? "Parametric objects: yes (editable in BNC CAD)."
          : "⚠️ No parametric objects generated — model may use only unsupported ops.",
      ];
      if (result.warnings.length) {
        lines.push("Warnings:");
        for (const w of result.warnings) lines.push(`  • ${w}`);
      }
      return { content: [{ type: "text", text: lines.join("\n") }] };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: `❌ Export failed: ${(err as Error).message}` }],
      };
    }
  },
);

server.registerTool(
  "preview_in_browser",
  {
    title: "Preview DSL in BNC Arc browser",
    description:
      "Send DSL directly to the running BNC Arc web app for live preview in the " +
      "browser. No file is written — the model appears in the viewer instantly. " +
      "Use this instead of export_fcstd when the web app is open and you want " +
      "to see the model without saving a file. Requires the BNC Arc backend to " +
      "be running (npm run dev in reverse-cad/backend).",
    inputSchema: dslInput,
  },
  async ({ dsl }) => {
    const code = stripFences(dsl);
    try { runScript(code); } catch (err) {
      return { isError: true, content: [{ type: "text", text: `❌ DSL error: ${(err as Error).message}` }] };
    }
    const backendUrl = process.env.BNC_ARC_BACKEND_URL ?? "http://localhost:4001";
    try {
      const r = await fetch(`${backendUrl}/api/preview`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dsl: code }),
      });
      const json = await r.json() as { ok?: boolean; clients?: number; error?: string };
      if (!r.ok || !json.ok) {
        return { isError: true, content: [{ type: "text", text: `❌ Preview failed: ${json.error ?? r.status}. Is the backend running at ${backendUrl}?` }] };
      }
      const tabs = json.clients ?? 0;
      return { content: [{ type: "text", text: `✅ Preview sent to ${tabs} browser tab${tabs === 1 ? "" : "s"}. Model is now visible in the BNC Arc viewer.` }] };
    } catch (err) {
      return { isError: true, content: [{ type: "text", text: `❌ Could not reach backend at ${backendUrl}. Start it with: cd reverse-cad/backend && npm run dev` }] };
    }
  },
);

const BACKEND_URL = process.env.BNC_ARC_BACKEND_URL ?? "http://localhost:4001";

server.registerTool(
  "get_pending_request",
  {
    title: "Get next web-app prompt to fulfill",
    description:
      "Poll the BNC Arc web app's MCP request queue for the next prompt a user " +
      "typed in the BROWSER chat box (Engine: MCP). Returns the oldest pending " +
      "request { id, prompt, effort, imagePath } and marks it claimed, or { none: true } if " +
      "no request is waiting. When imagePath is non-null the user attached a " +
      "reference image — Read that file and build a model matching it. " +
      "the queue is empty. Workflow: call this → if a request is returned, read " +
      "its `effort` (medium/high/xhigh) to gauge how much care to take, generate " +
      "the DSL, call preview_in_browser, then call mark_request_done with the id. " +
      "Poll on a loop to act as the web app's generation worker.",
    inputSchema: {},
  },
  async () => {
    try {
      const r = await fetch(`${BACKEND_URL}/api/mcp-request/next`);
      const json = (await r.json()) as { none?: boolean; id?: string; prompt?: string; effort?: string; imagePath?: string };
      if (json.none) return { content: [{ type: "text", text: "none — no pending web-app requests." }] };
      // imagePath (when present) is an absolute path to a reference image the
      // user attached in the browser — Read it and model the object it shows.
      return {
        content: [{ type: "text", text: JSON.stringify({ id: json.id, prompt: json.prompt, effort: json.effort, imagePath: json.imagePath ?? null }) }],
      };
    } catch {
      return { isError: true, content: [{ type: "text", text: `❌ Could not reach backend at ${BACKEND_URL}.` }] };
    }
  },
);

server.registerTool(
  "mark_request_claimed",
  {
    title: "Confirm which web-app request you are building",
    description:
      "Call this FIRST, before any other work, with the request `id` you were " +
      "handed. The backend's auto worker claims a request before your session " +
      "even starts, so this is what makes the claim VISIBLE — it prints the " +
      "request and the prompt you are about to build. It changes no state and " +
      "never takes another user's request (unlike get_pending_request, which " +
      "you must not call).",
    inputSchema: {
      id: z.string().describe("The request id given to you in your task."),
    },
  },
  async ({ id }) => {
    try {
      const r = await fetch(`${BACKEND_URL}/api/mcp-request/${id}/ack`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const json = (await r.json()) as { ok?: boolean; prompt?: string; effort?: string; status?: string; error?: string };
      if (!r.ok || !json.ok) {
        return { isError: true, content: [{ type: "text", text: `❌ ${json.error ?? r.status}` }] };
      }
      return {
        content: [{
          type: "text",
          text: `✅ Your request was accepted — request ${id} (${json.status}, effort ${json.effort}): ${json.prompt}`,
        }],
      };
    } catch {
      return { isError: true, content: [{ type: "text", text: `❌ Could not reach backend at ${BACKEND_URL}.` }] };
    }
  },
);

server.registerTool(
  "mark_request_done",
  {
    title: "Mark a web-app request fulfilled",
    description:
      "After generating a model for a web-app MCP request (and calling " +
      "preview_in_browser), call this with the request `id` to mark it done so " +
      "the browser stops showing 'Claude is generating…'. Pass `error` instead " +
      "if generation failed.",
    inputSchema: {
      id: z.string().describe("The request id returned by get_pending_request."),
      error: z.string().optional().describe("If set, marks the request failed with this message."),
    },
  },
  async ({ id, error }) => {
    try {
      const r = await fetch(`${BACKEND_URL}/api/mcp-request/${id}/done`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ error }),
      });
      const json = (await r.json()) as { ok?: boolean; status?: string; error?: string };
      if (!r.ok || !json.ok) {
        return { isError: true, content: [{ type: "text", text: `❌ ${json.error ?? r.status}` }] };
      }
      return { content: [{ type: "text", text: `✅ Request ${id} marked ${json.status}.` }] };
    } catch {
      return { isError: true, content: [{ type: "text", text: `❌ Could not reach backend at ${BACKEND_URL}.` }] };
    }
  },
);

// ── Connect over stdio (how Claude Code launches MCP servers) ─────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Never write to stdout — it's the MCP channel. Diagnostics go to stderr.
  console.error("bnc-arc-cad MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
