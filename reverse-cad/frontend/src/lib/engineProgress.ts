/**
 * How far along the ARC engine is, in the only terms worth putting on screen:
 * it is creating, or it is about to finish.
 *
 * The engine reports its literal tool step ("reading req-1788501240738-p1.jpg"),
 * which is diagnostic noise to someone waiting for a model — the user's rule
 * (2026-09-04): *"no need to say all these details, just say ARC is creating,
 * almost done when it's about to finish."* So the step is collapsed to a phase.
 *
 * Keyed off the TOOL name, not the step text: tool ids are a fixed vocabulary
 * the backend controls (describeToolUse in mcp-worker.ts), while the step
 * sentence is prose that gets reworded.
 */
import type { ArcWorkerActivity } from "../api";

export type EnginePhase = "creating" | "almost";

/**
 * Under the one-push rule a run validates, pushes, then marks done — so these
 * three tools ARE the endgame. Everything else (reading the drawing, planning,
 * researching, writing DSL) is still the middle of the job.
 */
const CLOSING_TOOLS = new Set([
  // ARC, through the MCP CAD tools.
  "mcp__bnc-arc-cad__validate_cad",
  "mcp__bnc-arc-cad__preview_in_browser",
  "mcp__bnc-arc-cad__mark_request_done",
  "mcp__bnc-arc-cad__export_fcstd",
  // AI, through the API engine: the same tools, without the MCP prefix (they
  // are called in-process, so there is no server name to qualify them with).
  // Without these an AI run shows "creating…" to the very end and never says
  // it is almost done.
  "validate_cad",
  "preview_in_browser",
  "mark_request_done",
  "export_fcstd",
]);

export function enginePhase(activity?: ArcWorkerActivity | null): EnginePhase {
  return activity?.tool && CLOSING_TOOLS.has(activity.tool) ? "almost" : "creating";
}

/**
 * What to call the engine on screen. Both switch positions run the same
 * engine, so the name follows the switch the user is looking at rather than
 * the machinery underneath: saying "ARC" to someone who chose AI reads as the
 * wrong thing having run.
 */
export type EngineName = "ARC" | "AI";

export function enginePhaseLabel(phase: EnginePhase, engine: EngineName = "ARC"): string {
  return phase === "almost" ? `${engine} is almost done…` : `${engine} is creating…`;
}
