import type { GenerateResponse } from "./types";
import { loadSettings, getActiveConfig } from "./lib/settings";
import type { ParametricPayload, ParametricReport } from "./cad/export/parametricPayload";
import { ensureImportedSolids } from "./cad/imported-solids";

/** A trained object as reported by GET /api/training/objects. */
export interface TrainingObject {
  slug: string;
  name: string;
  createdAt: number;
  imageCount: number;
  validateCount: number;
}

/**
 * Upload reference photos of an object under a name — the Training tab's
 * "train" action. The backend stores them as a new reference-image category
 * and folds the name into categories.json, so a later prompt containing this
 * name is matched by the existing reference-grounding pipeline (same
 * mechanism the curated categories like "royal enfield" already use).
 */
export async function uploadTrainingImages(
  name: string,
  images: { base64: string; mimeType: string }[],
): Promise<{ slug: string; name: string; imageCount: number }> {
  const res = await fetch("/api/training/upload", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, images }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; slug?: string; name?: string; imageCount?: number };
  if (!res.ok) throw new Error(data.error || "Failed to upload training photos.");
  return { slug: data.slug!, name: data.name!, imageCount: data.imageCount! };
}

/** List every object trained so far (name + live photo count), newest last. */
export async function listTrainingObjects(): Promise<TrainingObject[]> {
  const res = await fetch("/api/training/objects");
  if (!res.ok) throw new Error("Failed to load trained objects.");
  const data = (await res.json()) as { objects: TrainingObject[] };
  return data.objects;
}

/**
 * Upload validation photos for a trained object — ground-truth images the
 * worker checks the generated model against to make it exact. Stored separately
 * from the training photos so they don't affect reference matching.
 */
export async function uploadValidationImages(
  slug: string,
  images: { base64: string; mimeType: string }[],
): Promise<{ validateCount: number }> {
  const res = await fetch(`/api/training/${encodeURIComponent(slug)}/validate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ images }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; validateCount?: number };
  if (!res.ok) throw new Error(data.error || "Failed to upload validation photos.");
  return { validateCount: data.validateCount ?? 0 };
}

/** Remove a trained object's photos and registry entries. */
export async function deleteTrainingObject(slug: string): Promise<void> {
  const res = await fetch(`/api/training/${encodeURIComponent(slug)}`, { method: "DELETE" });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || "Failed to delete trained object.");
  }
}

/**
 * The engine mode the badge last reported. In "local" mode the client does NOT
 * attach the saved API key to generate/modify requests — so Local mode
 * can never spend API credits even if a key is configured in Settings. The
 * backend enforces the same rule; this just avoids sending the key at all.
 */
let clientEngineMode: "local" | "cloud" = "cloud";
export function setClientEngineMode(mode: "local" | "cloud"): void {
  clientEngineMode = mode;
}
/** Saved provider config for a request, or null when in keyless Local mode. */
function activeConfigForRequest(): ReturnType<typeof getActiveConfig> {
  return clientEngineMode === "local" ? null : getActiveConfig(loadSettings());
}

/** Local engine connection status (from GET /api/engine/status). */
export interface EngineStatus {
  connected: boolean;
  provider: string;
  mode: "local" | "cloud";
  keylessGeneration: boolean;
  fcstdExport: boolean;
  keylessObjects: string[];
  /** True when an API key is configured so "Cloud" can be selected. */
  cloudAvailable: boolean;
  /** Local LLM (Ollama) — when available, Local mode can create ANY prompt, no key. */
  localLLM?: { available: boolean; model: string | null };
}

/**
 * MCP request bridge — submit a prompt typed in the BROWSER chat box (Engine:
 * MCP) to be fulfilled by Claude Code running in VS Code. Returns the queued
 * request id; the model itself arrives via the live-preview SSE stream.
 *
 * Every attached image is forwarded — a PDF's pages, several views of one
 * object — each with its text layer when it has one, so the Claude Code worker
 * can model from the exact drawing. The backend saves them to disk and hands
 * the worker their paths (the MCP text channel can't carry image bytes).
 */
export type McpRequestImage = { base64: string; mimeType: string; name?: string; text?: string };

export async function submitMcpRequest(
  prompt: string,
  effort: string,
  images?: McpRequestImage[] | null,
  /**
   * A drawing check: nothing is built — this script (the model on screen) is compared with the drawing
   * and corrected. `reportOnly`: compared only — what differs is reported, nothing is changed.
   */
  check?: { modelDsl: string; reportOnly?: boolean } | null,
): Promise<{ id: string; status?: string; duplicateOf?: string; worker?: ArcWorkerStatus }> {
  const body: Record<string, unknown> = { prompt, effort };
  if (check) { body.kind = "drawing-check"; body.modelDsl = check.modelDsl; if (check.reportOnly) body.reportOnly = true; }
  const valid = (images ?? []).filter((i) => i.base64);
  if (valid.length) body.images = valid;
  const res = await fetch("/api/mcp-request", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const d = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(d.error || "Failed to queue the request.");
  }
  // `duplicateOf` = the backend attached this to a request already in flight
  // for the same prompt rather than queueing a second build; the returned id is
  // that running request's, so polling it is exactly right.
  return (await res.json()) as { id: string; status?: string; duplicateOf?: string; worker?: ArcWorkerStatus };
}

/**
 * Heartbeat of the backend's ARC auto worker (mirrors WorkerStatus in
 * backend/src/mcp-worker.ts). `enabled` = it will claim prompts right now;
 * otherwise `reason` says why not (disabled, no binary, not logged in).
 */
export type ArcWorkerStatus = {
  enabled: boolean;
  reason?: string;
  bin: string | null;
  binSource: string;
  auth: "unknown" | "ok" | "not_logged_in" | "error";
  permissionMode: string;
  /** false = the model on screen at done is final; the engine will not push again for that request. */
  refineAfterDone?: boolean;
  busy: boolean;
  current?: {
    id: string; prompt: string; startedAt: number; pid?: number; adopted?: boolean;
    /** Model delivered; only backend file writes remain — the app reports nothing from here. */
    delivered?: boolean;
    activity?: ArcWorkerActivity; lastText?: string;
  };
  pending: number;
  completed: number;
  failed: number;
  lastError?: string;
  lastFinishedAt?: number;
  lastRun?: { id: string; status: "done" | "error"; numTurns?: number; durationMs?: number };
};

/** Latest step from the worker's Claude event stream, e.g. "validating parts with the CAD kernel". */
export type ArcWorkerActivity = { step: string; tool?: string; at: number; toolCalls: number };

export type McpRequestState = {
  id: string;
  status: "pending" | "claimed" | "done" | "error";
  error: string | null;
  /** 1-based place in the pending line, null once claimed/finished. */
  position?: number | null;
  attempts?: number;
  claimedBy?: "worker" | "external" | null;
  /** Present while the auto worker is running this request. */
  activity?: ArcWorkerActivity | null;
  kind?: "drawing-check" | null;
  /** What the engine asked the user while its run waits, and the answer once given. */
  question?: McpQuestion | null;
  /** A drawing check's findings, once the run has written them. */
  check?: DrawingCheck | null;
  /** A 2D → 3D build's own dimension report (it also arrives with the model's push). */
  report?: DrawingCheck | null;
};

/**
 * A question the ARC engine put to the user while its run waits (mirrors publicQuestion in
 * backend/src/ask.ts). Today that is one thing: the draft angle of a plastic or cast part whose
 * drawing does not state it.
 */
export interface McpQuestion {
  text: string;
  /** Answers offered as one-click choices. */
  suggestions: string[];
  /** "deg" for an angle; shown after each suggestion. */
  unit: string | null;
  askedAt: number;
  answered: boolean;
  answer: string | null;
  /** Nobody answered in time: the engine went on with an assumed value. */
  gaveUp: boolean;
}

/** The user's answer to the engine's question, from the chat. */
export async function answerMcpQuestion(id: string, answer: string): Promise<void> {
  const res = await fetch(`/api/mcp-request/${id}/answer`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ answer }),
  });
  if (!res.ok) {
    const d = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(d.error || "The answer could not be sent.");
  }
}

/** What a drawing check found, callout by callout (mirrors readDrawingCheck in backend/src/index.ts). */
export interface DrawingCheck {
  /** The model was corrected (and pushed). */
  changed: boolean;
  summary: string;
  /** The drawing sheets kept with a stored part, as URLs (the backend adds them to a pushed report). */
  sheets?: Array<{ name: string; url: string }>;
  /** The part the table is of (a build's report names it; the backend makes it the model's target). */
  part?: { name?: string; w?: number; d?: number; h?: number; massG?: number; material?: string; source?: string; note?: string };
  callouts: Array<{
    callout: string;
    what: string;
    /** The label of the parameter that says this callout, if one does. */
    parameter: string | null;
    model: number | string | null;
    drawing: number | string | null;
    /** ok · mismatch · missing · corrected · added · removed · unclear */
    status: string;
    /** How the engine knows the model's value: measured · parameter · derived. */
    basis?: string;
    /** Where on the solid the length can be measured: two of its flat faces along an axis, or its whole extent. */
    at?: { axis: "x" | "y" | "z"; overall?: boolean; from?: number; to?: number };
  }>;
}

/**
 * The chat's account of a drawing check: how many callouts agreed, what was corrected (from
 * what to what), and what could not be settled. Never "corrected" without a model on screen
 * to show for it.
 */
export function summariseDrawingCheck(check: DrawingCheck | null | undefined, modelArrived: boolean, compareOnly = false): string {
  if (!check) {
    return modelArrived
      ? "✓ Model corrected against the drawing. (The engine left no comparison report.)"
      : "The check finished, but the engine left no comparison report — nothing was changed.";
  }
  const rows = check.callouts;
  const show = (v: number | string | null) => (v === null ? "—" : String(v));
  // A comparison that changes nothing: what differs is listed, and the table is under Report.
  const differ = rows.filter((r) => r.status === "mismatch" || r.status === "missing");
  if (compareOnly || differ.length > 0) {
    const open = rows.filter((r) => r.status === "unclear");
    const same = rows.filter((r) => r.status === "ok").length;
    const count = `${rows.length} callout${rows.length === 1 ? "" : "s"}`;
    return [
      differ.length === 0
        ? `✓ Compared with the drawing: ${count}${open.length ? `, ${same} agree with the model` : ", all agree with the model"}. Nothing was changed.`
        : `Compared with the drawing: ${count} — ${same} agree, ${differ.length} ${differ.length === 1 ? "does" : "do"} not match. Nothing was changed.`,
      ...differ.map((r) => `✗ ${r.callout}${r.what ? ` (${r.what})` : ""}: ${r.status === "missing" ? "not in the model" : `model ${show(r.model)}, drawing ${show(r.drawing)}`}${r.parameter ? ` — ${r.parameter}` : ""}`),
      ...(open.length ? ["Not settled — check these yourself:", ...open.map((r) => `? ${r.callout}${r.what ? ` — ${r.what}` : ""}`)] : []),
      "The full table is under Report in the top bar.",
    ].join("\n");
  }
  const fixed = rows.filter((r) => r.status === "corrected" || r.status === "added" || r.status === "removed");
  const unclear = rows.filter((r) => r.status === "unclear");
  const agreed = rows.filter((r) => r.status === "ok").length;
  const n = `${rows.length} callout${rows.length === 1 ? "" : "s"}`;
  const head = fixed.length === 0
    ? `✓ Checked against the drawing: ${n}${unclear.length ? `, ${agreed} agree with the model` : ", all agree with the model"}. Nothing was changed.`
    : modelArrived
      ? `✓ Checked against the drawing: ${n} — ${agreed} agreed, ${fixed.length} corrected.`
      : `Checked against the drawing: ${n} — ${fixed.length} differ, but the corrected model did not reach the viewport. The model on screen is unchanged.`;
  const lines = fixed.map((r) => {
    const change = r.status === "added" ? "added" : r.status === "removed" ? "removed" : `${show(r.model)} → ${show(r.drawing)}`;
    return `• ${r.callout}${r.what ? ` (${r.what})` : ""}: ${change}${r.parameter ? ` — ${r.parameter}` : ""}`;
  });
  const doubts = unclear.map((r) => `? ${r.callout}${r.what ? ` — ${r.what}` : ""}`);
  return [
    head,
    ...lines,
    ...(doubts.length ? ["Not settled — check these yourself:", ...doubts] : []),
    ...(check.summary ? [check.summary] : []),
  ].join("\n");
}

/** The modelling standard in force (mirrors Standards in backend/src/standards.ts). */
export interface StandardsInfo {
  name: string;
  version: string | null;
  description: string;
  /** "default": the one shipped with the app. "loaded": the team's own file. */
  source: "default" | "loaded";
  fileName: string;
  /** The file has a rules block the converter could read. */
  hasRules: boolean;
  /** What in the file was not understood, and is ignored. */
  problems: string[];
  rules: Record<string, unknown>;
  loadedAt: number | null;
}

/** The standard every conversion is written to, and its text. Null when the backend is unreachable. */
export async function getStandards(): Promise<{ standards: StandardsInfo; text: string } | null> {
  try {
    const res = await fetch("/api/standards");
    if (!res.ok) return null;
    const data = (await res.json()) as { standards?: StandardsInfo; text?: string };
    return data.standards ? { standards: data.standards, text: data.text ?? "" } : null;
  } catch {
    return null;
  }
}

/** Makes a file (a skill file in Markdown, or its rules as JSON) the standard in force. */
export async function loadStandardsFile(fileName: string, text: string): Promise<StandardsInfo> {
  const res = await fetch("/api/standards", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ fileName, text }),
  });
  const data = (await res.json().catch(() => ({}))) as { standards?: StandardsInfo; error?: string };
  if (!res.ok || !data.standards) throw new Error(data.error ?? `the backend answered ${res.status}`);
  return data.standards;
}

/** Back to the default standard. */
export async function resetStandards(): Promise<StandardsInfo> {
  const res = await fetch("/api/standards", { method: "DELETE" });
  const data = (await res.json().catch(() => ({}))) as { standards?: StandardsInfo; error?: string };
  if (!res.ok || !data.standards) throw new Error(data.error ?? `the backend answered ${res.status}`);
  return data.standards;
}

/** One line for the status bar after a standard was loaded: what it now governs, and what of it was ignored. */
export function summariseStandards(s: StandardsInfo): string {
  const which = `"${s.name}"${s.version ? ` v${s.version}` : ""}`;
  if (s.source === "default") return `The default standard ${which} is in force again.`;
  const sections = Object.keys(s.rules);
  const governs = s.hasRules && sections.length
    ? `It sets: ${sections.join(", ").replace(/_/g, " ")}.`
    : "It has no rules the converter can apply, so conversions keep their defaults; the ARC engine still reads it.";
  const ignored = s.problems.length
    ? ` Not understood, and ignored: ${s.problems.slice(0, 4).join("; ")}${s.problems.length > 4 ? `; and ${s.problems.length - 4} more` : ""}.`
    : "";
  return `Standard ${which} loaded from ${s.fileName}: every STEP → parametric conversion is now written to it. ${governs}${s.hasRules ? ignored : ""}`;
}

/** Poll an MCP request's status (pending → claimed → done | error). */
export async function getMcpRequestStatus(id: string): Promise<McpRequestState> {
  const res = await fetch(`/api/mcp-request/${id}`);
  if (!res.ok) throw new Error("Request not found.");
  return (await res.json()) as McpRequestState;
}

/**
 * Abandon everything the engine has in flight. Called once when the app mounts:
 * a refresh clears the thread and the viewport, so a build still running for
 * the page that just went away would otherwise push its model into the clean
 * one. Best-effort — a backend that is down needs no telling.
 */
export async function cancelMcpRequests(reason: string): Promise<void> {
  try {
    await fetch("/api/mcp-requests/cancel", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason }),
    });
  } catch { /* backend not up — nothing to cancel */ }
}

/**
 * Parametric FCStd export. The backend rebuilds the model inside the BNC CAD /
 * FreeCAD kernel as sketch-driven features with every sketch fully constrained,
 * checks it against the model's STEP, and returns the file plus its report.
 */
export async function exportParametricFcstd(
  payload: ParametricPayload,
): Promise<{ bytes: Uint8Array; report: ParametricReport }> {
  const res = await fetch("/api/export/parametric", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as { fcstd?: string; report?: ParametricReport; error?: string };
  if (!res.ok || !data.fcstd) {
    throw new Error(data.error ?? data.report?.error ?? `The backend answered ${res.status}.`);
  }
  const bytes = Uint8Array.from(atob(data.fcstd), (c) => c.charCodeAt(0));
  return { bytes, report: data.report ?? { ok: true } };
}

/** What the backend says about the script it wrote for an imported STEP. */
export interface StepScriptReport {
  ok: boolean;
  error?: string;
  /** The features the script was written from reproduce the STEP solid (checked in the CAD kernel). */
  script_checked?: boolean;
  /** ...and nothing had to be left out of the script. */
  script_complete?: boolean;
  /** What the script has no word for and leaves out: a fillet on chosen edges. */
  script_left_out?: Array<{ what: string; volume_mm3: number | null }>;
  /** How much of the part's volume the script says. */
  script_volume_pct?: number | null;
  /**
   * Pieces no feature could be read for, which the script keeps exactly as they are in the file
   * (box(w, d, h, "imported:<key>") — cad/imported-solids.ts). They are in the model; they have no parameters.
   */
  script_fixed?: Array<{ key: string; what: string; volume_mm3: number }>;
  /** How much of the part's volume is driven by parameters (the rest is kept as it is). */
  script_parametric_pct?: number | null;
  /** The parameters the script declares, as the converter wrote them. */
  script_params?: Array<{ label: string; value: number }>;
  /**
   * Set when features WERE read but this app's kernel does not rebuild the part from them (why):
   * the part is then kept whole, exactly as in the file, instead.
   */
  script_features_not_rebuilt?: string;
  /**
   * The script as built by THIS app's kernel before it was offered: its volume, and how far
   * that is from the part's. null: it could not be built on the server (nothing to check with).
   */
  script_built?: { volume_mm3: number; deviation_pct: number | null } | null;
  /**
   * Set where the CAD kernel had rebuilt facets as true arcs: "arcs" if the app builds that,
   * "as drawn" if it does not and the outlines are as they are in the file.
   */
  script_outlines?: "arcs" | "as drawn";
  /** The modelling standard the script was written to, and what of it was applied. */
  standards?: { name?: string; version?: string | null; applied?: string[]; source?: "default" | "loaded" };
  reference_volume_mm3?: number;
  seconds?: number;
}

/**
 * An imported STEP has no history, so there is nothing in it to edit. The backend reads
 * its features back out of the solid and returns them as this app's own model script,
 * with the part's dimensions declared as parameters — which is what makes the PARAMS
 * panel, and editing, work on an imported part.
 */
export async function importStepScript(
  name: string,
  stepBase64: string,
): Promise<{ script: string; report: StepScriptReport }> {
  const res = await fetch("/api/import/step-script", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, step: stepBase64 }),
  });
  const data = (await res.json().catch(() => ({}))) as { script?: string; report?: StepScriptReport; solids?: string[]; error?: string };
  if (!res.ok || !data.script) {
    throw new Error(data.error ?? data.report?.error ?? `the backend answered ${res.status}`);
  }
  // The pieces the script keeps as they are: fetched now, so that the first parameter change rebuilds at once.
  await ensureImportedSolids(data.solids ?? []);
  return { script: data.script, report: data.report ?? { ok: true } };
}

/**
 * One line for the status bar: what an imported part's parameters cover, and what a
 * rebuild from them would lose. Never says "editable" without saying what is missing.
 */
export function summariseStepScript(report: StepScriptReport, paramCount: number): string {
  const params = `${paramCount} parameter${paramCount === 1 ? "" : "s"} in PARAMS`;
  const left = report.script_left_out ?? [];
  const built = report.script_built;
  const checked = built && typeof built.deviation_pct === "number"
    ? ` Rebuilt from them to check: volume within ${Math.max(built.deviation_pct, 0.001).toFixed(3)}% of the STEP.`
    : "";
  const facets = report.script_outlines === "as drawn"
    ? " Its curved outlines are kept as the facets in the file (this kernel cannot cut through them as true arcs)."
    : "";
  const std = report.standards;
  const standard = std?.source === "loaded" && std.applied?.length
    ? ` Parameters labelled to the standard "${std.name ?? "loaded"}".`
    : "";
  // What no feature was read for is kept exactly as it is in the file: in the model, without parameters.
  const fixed = report.script_fixed ?? [];
  // (kept geometry is not out of reach: where a drawing says it differs, the solid itself is edited - cad/direct-fix.ts)
  const direct = " Where a drawing says the kept shape differs, Report ▸ Correct in the model edits it directly.";
  if (fixed.length) {
    const lost = (report.script_left_out ?? []).length
      ? ` ${(report.script_left_out ?? []).length} fillet / chamfer feature(s) on chosen edges are not in the editable model.` : "";
    const labels = report.script_params?.map((q) => q.label);
    const sizeOnly = labels?.length ? labels.every((l) => /^size percent/i.test(l)) : paramCount <= 1;
    if (sizeOnly) {
      const whyKept = report.script_features_not_rebuilt
        ? "Its features were read, but this kernel does not rebuild the part from them, so the shape is kept"
        : "No feature could be read from its shape, so the shape is kept";
      return `Imported part is editable: ${params} (its size). ${whyKept} ` +
        `exactly as in the file (fixed geometry) — holes, cuts and bosses can be added to it.${checked}${direct}${lost}${standard}`;
    }
    const reach = typeof report.script_parametric_pct === "number" ? report.script_parametric_pct : null;
    const share = reach !== null && reach >= 0.05 && reach < 99.95 ? ` (they reach ${reach.toFixed(1)}% of the part's volume)` : "";
    const rest = fixed.length === 1 ? "The rest of its shape" : `${fixed.length} pieces of its shape`;
    return `Imported part is editable: ${params}, read from its features${share}. ${rest} could not be read as features and ` +
      `${fixed.length === 1 ? "is" : "are"} kept exactly as in the file (fixed geometry).${checked} Changing a parameter rebuilds the whole part.${direct}${facets}${lost}${standard}`;
  }
  if (report.script_complete) {
    return `Imported part is editable: ${params}, read from its features.${checked} Changing one rebuilds the part.${facets}${standard}`;
  }
  const counts = new Map<string, number>();
  for (const l of left) {
    const what = l.what === "fillet" || l.what === "chamfer" ? l.what : "fixed piece";
    counts.set(what, (counts.get(what) ?? 0) + 1);
  }
  const missing = [...counts].map(([what, n]) => `${n} ${what}${n === 1 ? "" : "s"}`).join(", ");
  const share = typeof report.script_volume_pct === "number" && report.script_volume_pct < 99.95
    ? ` (the parameters cover ${report.script_volume_pct.toFixed(1)}% of the volume)` : "";
  const caution = report.script_checked ? "" : " The features read may not match the part exactly.";
  return `Imported part is partly editable: ${params}.` +
    (missing ? ` Not in the editable model: ${missing}${share} — changing a parameter rebuilds the part without them.` : "") +
    caution + facets;
}

/** The auto worker's heartbeat, or null when the backend is unreachable. */
export async function getWorkerStatus(): Promise<ArcWorkerStatus | null> {
  try {
    const res = await fetch("/api/worker/status");
    if (!res.ok) return null;
    return (await res.json()) as ArcWorkerStatus;
  } catch {
    return null;
  }
}

/**
 * Probe the local BNC Arc engine. Resolves to its status, or null if the
 * backend isn't reachable (so the badge can show "not connected").
 */
export async function getEngineStatus(): Promise<EngineStatus | null> {
  try {
    const res = await fetch("/api/engine/status");
    if (!res.ok) return null;
    return (await res.json()) as EngineStatus;
  } catch {
    return null;
  }
}

/**
 * Switch the active engine at runtime. Returns the new status on success, or
 * throws with the backend's reason (e.g. Cloud requested but no API key).
 */
export async function setEngineMode(mode: "local" | "cloud"): Promise<EngineStatus> {
  const res = await fetch("/api/engine/mode", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<EngineStatus> & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Failed to switch to ${mode}.`);
  return data as EngineStatus;
}

export async function modifyCode(
  currentCode: string,
  instruction: string,
  onStatus?: (msg: string) => void,
  codeLanguage?: "dsl" | "python",
): Promise<GenerateResponse> {
  const config = activeConfigForRequest();

  const body: Record<string, string> = { currentCode, instruction };
  if (codeLanguage) body.codeLanguage = codeLanguage;
  if (config) {
    body.provider = config.provider;
    body.apiKey   = config.apiKey;
    body.model    = config.model;
  }

  return new Promise((resolve, reject) => {
    fetch("/api/modify", {
      method: "POST",
      headers: { "content-type": "application/json", "accept": "text/event-stream" },
      body: JSON.stringify(body),
    })
      .then((res) => {
        if (!res.ok) {
          return res.json()
            .then((j: { error?: string }) => { throw new Error(j.error ?? `HTTP ${res.status}`); })
            .catch(() => { throw new Error(`HTTP ${res.status}`); });
        }
        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let settled = false;
        function pump(): void {
          if (settled) return;
          reader.read().then(({ done, value }) => {
            if (settled) return;
            if (done) {
              settled = true;
              reject(new Error("Stream ended without a result."));
              return;
            }
            buffer += decoder.decode(value, { stream: true });
            const parts = buffer.split("\n\n");
            buffer = parts.pop() ?? "";
            for (const part of parts) {
              for (const line of part.split("\n")) {
                if (!line.startsWith("data: ")) continue;
                try {
                  const event = JSON.parse(line.slice(6)) as Record<string, unknown>;
                  if (event.type === "status" && onStatus) onStatus(event.message as string);
                  else if (event.type === "done") { settled = true; resolve(event as unknown as GenerateResponse); return; }
                  else if (event.type === "error") { settled = true; reject(new Error(event.message as string)); return; }
                } catch { /* ignore malformed SSE */ }
              }
            }
            pump();
          }).catch((e: unknown) => { if (!settled) { settled = true; reject(e); } });
        }
        pump();
      })
      .catch(reject);
  });
}

export interface GenerateImage {
  base64: string;
  mimeType: string;
  label?: string;
}

export async function generateCode(
  prompt: string,
  onStatus?: (msg: string) => void,
  images?: GenerateImage[],
): Promise<GenerateResponse> {
  const config = activeConfigForRequest();

  const body: Record<string, unknown> = { prompt };
  if (config) {
    body.provider = config.provider;
    body.apiKey   = config.apiKey;
    body.model    = config.model;
  }
  if (images?.length) body.images = images;

  return new Promise((resolve, reject) => {
    fetch("/api/generate", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "accept": "text/event-stream",
      },
      body: JSON.stringify(body),
    })
      .then((res) => {
        if (!res.ok) {
          return res
            .json()
            .then((j: { error?: string }) => {
              throw new Error(j.error ?? `HTTP ${res.status}`);
            })
            .catch(() => {
              throw new Error(`HTTP ${res.status}`);
            });
        }

        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let settled = false;

        function pump(): void {
          if (settled) return;
          reader
            .read()
            .then(({ done, value }) => {
              if (settled) return;
              if (done) {
                settled = true;
                reject(new Error("Stream ended without a result."));
                return;
              }

              buffer += decoder.decode(value, { stream: true });

              // SSE messages are separated by double newlines.
              const parts = buffer.split("\n\n");
              buffer = parts.pop() ?? "";

              for (const part of parts) {
                for (const line of part.split("\n")) {
                  if (!line.startsWith("data: ")) continue;
                  try {
                    const event = JSON.parse(line.slice(6)) as Record<string, unknown>;
                    if (event.type === "status" && onStatus) {
                      onStatus(event.message as string);
                    } else if (event.type === "done") {
                      settled = true; resolve(event as unknown as GenerateResponse); return;
                    } else if (event.type === "error") {
                      settled = true; reject(new Error(event.message as string)); return;
                    }
                  } catch {
                    // ignore malformed SSE line
                  }
                }
              }

              pump();
            })
            .catch((e: unknown) => { if (!settled) { settled = true; reject(e); } });
        }

        pump();
      })
      .catch(reject);
  });
}

/* ─── Recent Projects: the objects the user has downloaded (backend/src/recent-projects.ts) ─── */

/** One downloaded file, as GET /api/recent-projects lists it. */
export interface RecentProject {
  id: string;
  /** The object's name: given by the app or the user, else read from the file name. */
  name: string;
  /** False when no name is known for it. */
  named: boolean;
  /** A parametric export. */
  parametric: boolean;
  fileName: string;
  format: string;
  bytes: number;
  /** When it was downloaded (ms). */
  at: number;
  /** The watched folder it is in, or null when only the app's own copy exists. */
  folder: string | null;
  origin: "download" | "folder";
  /** When its picture was made (ms), or null when it has none. */
  thumbAt: number | null;
  /** The script it was built from is kept with it. */
  script: boolean;
}
export interface RecentFolder { path: string; ok: boolean; count: number; error?: string }
export interface RecentList { projects: RecentProject[]; folders: RecentFolder[]; hidden: number }

async function recentCall(url: string, init: RequestInit | undefined, failed: string): Promise<Record<string, unknown>> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(typeof data.error === "string" && data.error ? data.error : failed);
  return data;
}
const jsonBody = (method: string, body: unknown): RequestInit =>
  ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export async function listRecentProjects(): Promise<RecentList> {
  const data = await recentCall("/api/recent-projects", undefined, "The list of recent projects could not be read.");
  return { projects: (data.projects as RecentProject[]) ?? [], folders: (data.folders as RecentFolder[]) ?? [], hidden: Number(data.hidden) || 0 };
}

/** Tell the backend about a download the app has just made, so that it is listed under Recent Projects. */
export async function recordRecentDownload(d: { fileName: string; base64: string; name?: string | null; script?: string | null; thumb?: string | null }): Promise<void> {
  await recentCall("/api/recent-projects", jsonBody("POST", d), "The download could not be added to Recent Projects.");
}

export const recentFileUrl = (id: string): string => `/api/recent-projects/${id}/file`;
export const recentThumbUrl = (p: RecentProject): string => `/api/recent-projects/${p.id}/thumb?v=${p.thumbAt ?? 0}`;

export async function fetchRecentFile(id: string): Promise<Uint8Array> {
  const res = await fetch(recentFileUrl(id));
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || "This file could not be read.");
  }
  return new Uint8Array(await res.arrayBuffer());
}

/** The script a recorded download was built from, or null when none is kept. */
export async function fetchRecentScript(id: string): Promise<string | null> {
  const res = await fetch(`/api/recent-projects/${id}/script`);
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { script?: string };
  return typeof data.script === "string" && data.script.trim() ? data.script : null;
}

export async function saveRecentThumb(id: string, dataUrl: string): Promise<void> {
  await recentCall(`/api/recent-projects/${id}/thumb`, jsonBody("PUT", { dataUrl }), "The picture could not be kept.");
}
export async function renameRecentProject(id: string, name: string): Promise<void> {
  await recentCall(`/api/recent-projects/${id}`, jsonBody("PATCH", { name }), "The name could not be changed.");
}
export async function removeRecentProject(id: string): Promise<void> {
  await recentCall(`/api/recent-projects/${id}`, { method: "DELETE" }, "The entry could not be removed.");
}
export async function addRecentFolder(path: string): Promise<void> {
  await recentCall("/api/recent-projects/folders", jsonBody("POST", { path }), "The folder could not be added.");
}
export async function removeRecentFolder(path: string): Promise<void> {
  await recentCall("/api/recent-projects/folders", jsonBody("DELETE", { path }), "The folder could not be removed.");
}
/** Show again what was taken off the list. Returns how many entries came back. */
export async function restoreRecentHidden(): Promise<number> {
  const data = await recentCall("/api/recent-projects/restore", { method: "POST" }, "The hidden entries could not be restored.");
  return Number(data.restored) || 0;
}
