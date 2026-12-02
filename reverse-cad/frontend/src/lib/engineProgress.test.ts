import { describe, it, expect } from "vitest";
import { enginePhase, enginePhaseLabel } from "./engineProgress";

const act = (tool?: string) => ({ step: "whatever the engine called it", tool, at: 0, toolCalls: 1 });

describe("enginePhase", () => {
  it("stays 'creating' through the work, whatever file it happens to be reading", () => {
    for (const t of ["Read", "Glob", "Grep", "Write", "Edit", "Bash", "WebSearch", "TodoWrite",
                     "mcp__bnc-arc-cad__get_dsl_reference", "mcp__bnc-arc-cad__mark_request_claimed"]) {
      expect(enginePhase(act(t))).toBe("creating");
    }
    expect(enginePhase(act(undefined))).toBe("creating");
    expect(enginePhase(null)).toBe("creating");
    expect(enginePhase()).toBe("creating");
  });

  it("says 'almost' once the run reaches validate → push → done", () => {
    expect(enginePhase(act("mcp__bnc-arc-cad__validate_cad"))).toBe("almost");
    expect(enginePhase(act("mcp__bnc-arc-cad__preview_in_browser"))).toBe("almost");
    expect(enginePhase(act("mcp__bnc-arc-cad__mark_request_done"))).toBe("almost");
    expect(enginePhase(act("mcp__bnc-arc-cad__export_fcstd"))).toBe("almost");
  });

  it("gives the two labels the viewport shows, and nothing else", () => {
    expect(enginePhaseLabel("creating")).toBe("ARC is creating…");
    expect(enginePhaseLabel("almost")).toBe("ARC is almost done…");
    // No filenames, ids or tool names leak into what the user reads.
    for (const l of [enginePhaseLabel("creating"), enginePhaseLabel("almost")]) {
      expect(l).not.toMatch(/req-|\.jpg|mcp__|#\d/);
    }
  });
});

// ── AI mode: the same engine, reached over the API ────────────────────────────
//
// The API agent calls its tools in-process, so they carry no MCP server prefix.
// Keying the end-phase only off the prefixed names left an AI run saying
// "creating…" right through validate, push and done — it never once reported
// that it was nearly finished.

describe("enginePhase — the API engine's unprefixed tools", () => {
  it("says 'almost' for the same four steps without the mcp__ prefix", () => {
    expect(enginePhase(act("validate_cad"))).toBe("almost");
    expect(enginePhase(act("preview_in_browser"))).toBe("almost");
    expect(enginePhase(act("mark_request_done"))).toBe("almost");
    expect(enginePhase(act("export_fcstd"))).toBe("almost");
  });

  it("still stays 'creating' for the API engine's mid-run tools", () => {
    for (const t of ["get_dsl_reference", "read_file", "write_file", "list_dir", "ask_user", "web_search"]) {
      expect(enginePhase(act(t))).toBe("creating");
    }
  });
});

describe("enginePhaseLabel — names the engine the user chose", () => {
  it("says AI in AI mode and ARC in ARC mode", () => {
    expect(enginePhaseLabel("creating", "AI")).toBe("AI is creating…");
    expect(enginePhaseLabel("almost", "AI")).toBe("AI is almost done…");
    expect(enginePhaseLabel("creating", "ARC")).toBe("ARC is creating…");
    expect(enginePhaseLabel("almost", "ARC")).toBe("ARC is almost done…");
  });

  it("defaults to ARC when no engine is given, so old call sites are unchanged", () => {
    expect(enginePhaseLabel("creating")).toBe("ARC is creating…");
  });

  it("leaks no filenames, ids or tool names in either engine's labels", () => {
    for (const e of ["AI", "ARC"] as const) {
      for (const p of ["creating", "almost"] as const) {
        expect(enginePhaseLabel(p, e)).not.toMatch(/req-|\.jpg|mcp__|#\d/);
      }
    }
  });
});
