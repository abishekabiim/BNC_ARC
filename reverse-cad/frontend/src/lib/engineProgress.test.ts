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
