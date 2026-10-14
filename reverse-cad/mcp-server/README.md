# BNC Arc CAD — MCP Server

Exposes the **BNC Arc CAD engine** (DSL → CadNode → editable parametric `.FCStd`)
as MCP tools, so you can generate CAD models from **Claude Code inside VS Code**
without any LLM API key during development.

**How it saves the key:** Claude Code itself is the model (covered by your
Claude subscription). It writes the BNC Arc DSL and calls these tools, which run
the **same deterministic CAD engine** the web app uses. When you later switch the
production web app to a direct API key, the geometry/export code is unchanged —
only the "front" layer (Claude Code vs. your backend LLM) differs.

## Tools

| Tool | What it does |
|------|--------------|
| `get_dsl_reference` | Returns the full DSL spec (primitives, sketch API, ops, sizing, examples). Call this first. |
| `validate_cad` | Runs the DSL, reports solids / named parts / params / errors — no file written. |
| `export_fcstd` | Runs the DSL and writes an editable `.FCStd` (hidden operands + valid `<Camera>`, opens clean in BNC CAD). |

Exports default to `reverse-cad/exports/` (override with `BNC_ARC_EXPORT_DIR`,
or pass `directory` to `export_fcstd`).

## Usage in Claude Code

It's already registered in the repo-root [`.mcp.json`](../../.mcp.json). Open the
project in Claude Code (VS Code), approve the `bnc-arc-cad` server when prompted,
then just ask:

> Create a coffee mug and export it as an FCStd.

Claude Code will call `get_dsl_reference` → write DSL → `validate_cad` →
`export_fcstd`, and you'll get the file in `reverse-cad/exports/`.

### Register manually (other machines)

```bash
claude mcp add bnc-arc-cad -- node \
  /abs/path/reverse-cad/mcp-server/node_modules/tsx/dist/cli.mjs \
  /abs/path/reverse-cad/mcp-server/src/server.ts
```

## Dev / test

```bash
npm install
npx tsx src/smoke.ts        # build the mug example → exports/smoke_mug.FCStd
npx tsx src/proto-test.ts   # exercise the MCP protocol (list + call tools)
```

> Note: `export_fcstd` produces parametric Part-workbench geometry. STL/STEP
> export needs the OCCT kernel (browser-side) and is intentionally not in the
> MCP server — use the web app for those.
