import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import logo from "./logo.png";
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { generateCode, modifyCode, submitMcpRequest, getMcpRequestStatus, getWorkerStatus, cancelMcpRequests, exportParametricFcstd, importStepScript, summariseStepScript, summariseDrawingCheck, getStandards, loadStandardsFile, resetStandards, summariseStandards, answerMcpQuestion, recordRecentDownload, fetchRecentFile, fetchRecentScript, type StandardsInfo, type McpRequestState, type DrawingCheck, type RecentProject } from "./api";
import { bakeParamValues, hasModelLines } from "./cad/bake-params";
import { makeMaterial, extractColoredParts } from "./cad/evaluate";
import { buildParametricBodies, summariseParametricReport, notParametric, type ParametricPayload } from "./cad/export/parametricPayload";
import { ParametricMenu, type ParametricStage } from "./components/ParametricMenu";
import { ReportPanel } from "./components/ReportPanel";
import { ReportMenu } from "./components/ReportMenu";
import { DisplayMenu } from "./components/DisplayMenu";
import { TypeMenu } from "./components/TypeMenu";
import { EXPORTS_BY_TYPE, loadModelType, saveModelType, typeOfModel, typeInstruction, type ModelType } from "./lib/modelType";
import { flatPatternsToDxf, boundsOf } from "./cad/sheetmetal";
import { readSheetMetal, sheetInfoFromReading, placedFlatSolid, reasonOnly, SHEET_CLASS_NAME, type SheetReading } from "./cad/sheet-unfold";
import { partsList } from "./lib/partsList";
import { loadDisplayStyle, saveDisplayStyle, type RenderMode } from "./components/viewer-constants";
import { buildDimensionReport, attentionCount } from "./cad/dimension-report";
import { planDirectFix, applyDirectFixChecked, comparisonAfterFix, geometryEditBlock, summariseFix } from "./cad/direct-fix";
import { downloadReportPdf } from "./cad/export/reportPdf";
import { asJpegs } from "./lib/reportPictures";
import { modelFacts } from "./cad/model-facts";
import { filesToReferences, MAX_REFERENCE_IMAGES, MAX_PDF_PAGES } from "./lib/referenceImages";
import { runScript, type MultiBodyResult } from "./cad/executor";
import type { NamedBody } from "./cad/dsl";
import type { GeomData } from "./cad/kernel/occt/evaluate.worker";
import { ensureImportedSolids, importedKeys, importedSolidsToSend } from "./cad/imported-solids";
import {
  applyModelEdits, IDENTITY_EDITS, hasEdits,
  type ModelEdits, type Vec3, modelParts, SINGLE_BODY_PART_NAME,
} from "./cad/modelEdits";
import { createKernel } from "./cad/kernel";
import { OpenCascadeKernel } from "./cad/kernel/opencascade-kernel";
import { parseStl } from "./cad/kernel/occt/mesh-to-brep";
import { Viewer, type CaptureDrawingFn } from "./components/Viewer";
import { captureThumbOffscreen } from "./lib/thumbCapture";
import { nameFromFile } from "./lib/recentProjects";
import { exportDrawingPdf, exportVectorDrawingPdf, hasVectorGeometry } from "./cad/export/drawingExport";
import { SettingsModal } from "./components/SettingsModal";
import { EngineStatusBadge } from "./components/EngineStatusBadge";
import { McpStatusBadge } from "./components/McpStatusBadge";
import { UndoButton } from "./components/UndoButton";
import { LeftPanel } from "./components/LeftPanel";
import type { ChatMessage, SentImage } from "./components/ChatPanel";
import { buildReply } from "./lib/chatReply";
import { RightTabs, type WorkspacePage } from "./components/RightTabs";
import { RecentProjectsPage } from "./components/RecentProjectsPage";
import { ExportMenu, type ExportFormat } from "./components/ExportMenu";
import { loadSettings, type Settings } from "./lib/settings";
import { RegenEngine } from "./cad/regen/engine";
import { TopoProvider } from "./store/TopoContext";
import { SelectionProvider } from "./store/SelectionContext";
import { InspectorPanel } from "./components/inspector/InspectorPanel";
import type { CadNode } from "./cad/dsl";
import type { ParamDef, ParamValues } from "./cad/params";
import type { StepRecord } from "./cad/regen/types";
import type { GenerateResponse } from "./types";
import type { ReconstructResult } from "./reconstruct";
import type { TopologyMap } from "./cad/topology/types";
import {
  Settings as SettingsIcon, TriangleAlert, Upload, Box, X,
} from "lucide-react";
import { computeModelMetrics, type DimsTarget } from "./cad/dimensions";
import { enginePhase, enginePhaseLabel, type EnginePhase } from "./lib/engineProgress";
import { validateExport } from "./cad/export/validator";
import { PartPropertyPanel } from "./components/PartPropertyPanel";
import { extractPartParams, applyParamEdit, type PartParam } from "./cad/dslPartParams";
import { exportFcstdParametric, exportFcstdParametricMultiBody } from "./cad/export/fcstdParametric";

const SAMPLES = [
  "coffee mug", "car", "table", "laptop", "gear", "chair", "bottle", "wrench",
  "flange", "L bracket", "hex bolt", "pulley", "bearing housing", "sheet metal bracket", "pipe elbow", "knob",
];
let historyIdCounter = 0;
let _evalIdCounter   = 0;

// Reconstruct Three.js Mesh / Group from serialized geometry sent by the worker.
// Runs on the main thread (fast — just wires typed-array buffers into BufferGeometry).
function reconstructGeom(gd: GeomData): { mainMesh: THREE.Mesh; cg: THREE.Group | null } {
  const makeGeo = (sg: GeomData["mainGeom"]): THREE.BufferGeometry => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(sg.positions, 3));
    if (sg.normals.length > 0) geo.setAttribute("normal", new THREE.BufferAttribute(sg.normals, 3));
    if (sg.indices.length > 0) geo.setIndex(new THREE.BufferAttribute(sg.indices, 1));
    return geo;
  };

  // Main mesh: transparent (hit-test only) when multi-color; visible otherwise.
  let mainMat: THREE.Material;
  if (gd.colorParts && gd.colorParts.length > 0) {
    mainMat = new THREE.MeshPhongMaterial({ transparent: true, opacity: 0, depthWrite: false });
  } else if (gd.mainHex) {
    mainMat = makeMaterial(gd.mainHex);
  } else {
    mainMat = new THREE.MeshStandardMaterial({ color: "#cdd2d8", metalness: 0.15, roughness: 0.65, side: THREE.DoubleSide });
  }
  const mainMesh = new THREE.Mesh(makeGeo(gd.mainGeom), mainMat);

  let cg: THREE.Group | null = null;
  if (gd.colorParts && gd.colorParts.length > 0) {
    cg = new THREE.Group();
    for (const part of gd.colorParts) {
      const m = new THREE.Mesh(makeGeo(part.geom), makeMaterial(part.hex, part.partName));
      m.userData = { partIndex: part.partIndex, partHex: part.hex, partName: part.partName };
      cg.add(m);
    }
  }
  return { mainMesh, cg };
}

// Phrases that signal "start a brand-new object" rather than tweak the current one.
const NEW_OBJECT_RE =
  /^(new\b|now\s+(make|create|build|generate)|create\s+a\b|make\s+a\b|build\s+a\b|generate\s+a\b|instead\b|start\s+over|reset\b)/i;

// Phrases that mean "delete the current model" — no API call, just clear state.
const DELETE_RE = /^(delete|clear|remove|reset|erase|wipe)\b.{0,40}$/i;

/**
 * The two lines the chat shows while the ARC engine works — one per real phase,
 * and nothing more. Earlier versions appended the elapsed minutes and the
 * engine's live tool step (e.g. "reading electric-motor.dsl"), which read as
 * noise and made a normal wait feel like a stall; that detail now lives on the
 * ARC badge tooltip, where it costs nothing unless you hover.
 *
 * CLAIMING — queued in the backend, waiting for the worker to pick it up
 *            (normally milliseconds; longer only if the worker is busy).
 * CREATING — a worker has the request and is building the model.
 */
/**
 * What the engine is called on screen. Both switch positions run the SAME
 * engine; only the credential differs. So the name follows the switch the
 * user chose — telling someone who picked AI that "ARC is creating" reads
 * as the wrong thing having run.
 */
type EngineWord = "ARC" | "AI";
const engineWord = (e: string): EngineWord => (e === "ai" ? "AI" : "ARC");
const ARC_CLAIMING = (w: EngineWord) => `${w} is claiming the request…`;
/** While a drawing check runs: nothing is being created, a model is being held against its drawing. */
const ARC_CHECKING = (w: EngineWord) => `✓ Your request was accepted · ${w} is checking the model against the drawing…`;
/** The same, when nothing is to be corrected: the model is only held against the drawing (top bar ▸ Report). */
const ARC_COMPARING = (w: EngineWord) => `✓ Your request was accepted · ${w} is comparing the model with the drawing…`;
/** The engine has asked something (a plastic or cast part's draft angle) and builds once it is answered. */
const ARC_ASKING = (w: EngineWord) => `${w} is waiting for your answer…`;

/** The drawing a comparison was made with, as the Report window shows and exports it. */
type ReportDrawing = { name: string; images: Array<{ name: string; url: string; dataUrl: string }> };
/**
 * The ARC engine's comparison of a model with its drawing, callout by callout — what the top
 * bar's Report shows beside the app's own measurements. It belongs to ONE script: `dsl`.
 */
type EngineReport = {
  check: DrawingCheck;
  /** build: written by the 2D → 3D run · check: a check that corrected · compare: one that did not · stored: sent with a stored model */
  kind: "build" | "check" | "compare" | "stored";
  at: number;
  dsl: string;
  /** PARAMS as it stood for the script that was compared. */
  paramsThen: ParamValues;
  drawing: ReportDrawing | null;
};
const NO_NOTES: string[] = [];
/** The sheets the library keeps with a stored part — served by the backend, fetched when the report is downloaded. */
function storedDrawing(report: DrawingCheck): ReportDrawing | null {
  const sheets = report.sheets ?? [];
  if (sheets.length === 0) return null;
  return { name: sheets.map((s) => s.name).join(", "), images: sheets.map((s) => ({ name: s.name, url: s.url, dataUrl: s.url })) };
}
function reportDrawing(d: { images: SentImage[]; name: string } | null): ReportDrawing | null {
  if (!d || d.images.length === 0) return null;
  return {
    name: d.name,
    images: d.images.map((im) => {
      const dataUrl = im.base64.startsWith("data:") ? im.base64 : `data:${im.mimeType};base64,${im.base64}`;
      return { name: im.label, url: dataUrl, dataUrl };
    }),
  };
}
/** A STEP larger than this (base64) is shown as it is and not read into an editable script: the reading would run for many minutes. */
const MAX_EDITABLE_STEP_B64 = 12_000_000;
/**
 * Shown from the instant the request is claimed until the model is on screen,
 * so the acceptance is never a flash you can miss — claiming takes about a
 * millisecond, while the build that follows takes seconds to minutes.
 */
const ARC_CREATING = (w: EngineWord) => `✓ Your request was accepted · ${w} is creating…`;
/**
 * Same two phases the viewport banner shows, so the chat never sits on
 * "creating…" while the banner already says the build is wrapping up.
 */
const ARC_ALMOST = (w: EngineWord) => `✓ Your request was accepted · ${w} is almost done…`;
const arcCreatingLabel = (phase: EnginePhase, w: EngineWord): string =>
  phase === "almost" ? ARC_ALMOST(w) : ARC_CREATING(w);
/**
 * A request can be PENDING for two completely different reasons, and saying
 * "claiming" for both is what makes a queued prompt look like a dead app: the
 * engine may have nothing to do yet, or it may be part-way through an earlier
 * model and simply not up to yours. The second case is a wait with an end in
 * sight, so it says so — and says where in the line you are.
 */
function arcQueuedLabel(position: number | null | undefined, w: EngineWord): string {
  if (position == null || position <= 0) return ARC_CLAIMING(w);
  if (position === 1) return `${w} is finishing an earlier request · yours is next…`;
  return `${w} is busy · your request is #${position} in the queue…`;
}

/** Chunked to avoid "Maximum call stack size exceeded" from spreading a large Uint8Array. */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/** Muted industrial palette for anonymous parts (Separate into parts / Duplicate) — no semantic name to match against, unlike the CadQuery PARTS-dict color lookup. */
const ANON_PART_PALETTE = ["#4e6779", "#334155", "#475569", "#374151", "#64748b", "#2d3a4a", "#4b5563", "#6b7280"];
/**
 * Offset for a duplicated part/model — scaled to the source's own footprint
 * instead of a flat 20mm. A fixed offset visually disappears for anything
 * bigger than a small bracket (the copy mostly overlaps the original, so
 * "Duplicate" looks like it did nothing) and overshoots for tiny parts.
 */
/**
 * Make a CAD export actually identifiable on disk.
 *
 * Exports were arriving as "step", then "step (2)" … "step (7)": the name came
 * from the typed prompt, which is EMPTY for any model pushed in over MCP, so
 * `${slug}.step` collapsed to ".step" — a file with no stem. The browser fell
 * back to the extension as the name and deduplicated every subsequent download.
 *
 * Guarantees a non-empty stem, strips characters that are illegal in Windows
 * filenames, and stamps the time so repeated exports of the same model sit
 * beside each other in date order instead of piling up as (1), (2), (3).
 */
export function safeDownloadName(filename: string): string {
  const dot = filename.lastIndexOf(".");
  // A leading dot means the caller produced an extension with NO stem — the
  // ".step" case that started this. Treat it as extension-only, not as a
  // stem that happens to begin with a dot.
  const hasExt = dot >= 0 && dot < filename.length - 1;
  const rawExt = hasExt ? filename.slice(dot + 1) : "";
  const ext = rawExt.replace(/[^\w]/g, "").toLowerCase() || "dat";
  // Strip characters illegal in Windows filenames, then fold whitespace to
  // hyphens. Hyphens are the separator, so they are deliberately kept.
  const stem = (dot > 0 ? filename.slice(0, dot) : dot === 0 ? "" : filename)
    .replace(/[<>:"/\\|?*]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  const d = new Date();
  const p2 = (n: number) => String(n).padStart(2, "0");
  const stamp =
    `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}` +
    `-${p2(d.getHours())}${p2(d.getMinutes())}`;
  return `${stem || "anvil-draw-3d-model"}-${stamp}.${ext}`;
}

function duplicateOffsetFor(source: THREE.Object3D): THREE.Vector3 {
  const size = new THREE.Box3().setFromObject(source).getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.y, 20);
  return new THREE.Vector3(span * 1.15, span * 1.15, 0);
}

export default function App() {
  const [prompt, setPrompt] = useState("");
  const [code, setCode] = useState("");
  const [codeLanguage, setCodeLanguage] = useState<"dsl" | "python">("dsl");
  const [mesh, setMesh] = useState<THREE.Mesh | null>(null);
  const [colorGroup, setColorGroup] = useState<THREE.Group | null>(null);
  const [topologyMap, setTopologyMap] = useState<TopologyMap | null>(null);
  // How the model is drawn (top bar ▸ Display): shaded with edges, shaded, wireframe. Kept between visits.
  const [displayStyle, setDisplayStyle] = useState<RenderMode>(loadDisplayStyle);
  const onDisplayStyle = useCallback((mode: RenderMode) => { setDisplayStyle(mode); saveDisplayStyle(mode); }, []);
  // What kind of object is made (top bar ▸ Type): part design, sheet metal or assembly. It goes with every
  // request to the engines and decides the Export menu. Kept between visits.
  const [modelType, setModelType] = useState<ModelType>(loadModelType);
  const onModelType = useCallback((t: ModelType) => { setModelType(t); saveModelType(t); }, []);
  const modelTypeRef = useRef(modelType);
  modelTypeRef.current = modelType;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [genFailed, setGenFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingEditPart, setPendingEditPart] = useState<string | null>(null);
  const [selectedPartName, setSelectedPartName] = useState<string | null>(null);
  const [kernelReady, setKernelReady] = useState(false);
  // Base model from the DSL (unedited). The direct-manipulation edits below are
  // an overlay applied on top to produce the effective model that is rendered
  // and exported.
  const [lastNode, setLastNode] = useState<CadNode | null>(null);
  const [lastMultiBody, setLastMultiBody] = useState<MultiBodyResult | null>(null);
  const [edits, setEdits] = useState<ModelEdits>(IDENTITY_EDITS);
  // Bumped only when a genuinely NEW base model loads (generate / modify / import /
  // clear). The viewer resets selection + move mode on this key — NOT on every
  // re-render — so a moved/edited part stays selected with its gizmo in place.
  const [modelKey, setModelKey] = useState(0);
  // Raw STEP bytes from the last CadQuery execution — used for direct download,
  // and as the working copy that Separate/Duplicate/Add Hole read and replace.
  const [rawStepData, setRawStepData] = useState<string | null>(null);
  // The as-generated STEP bytes, untouched by Separate/Duplicate/Add Hole —
  // kept so "Reset changes" can restore a STEP model exactly (those tools
  // have no parametric edits overlay to fall back to; see scaleAppliesDirectly).
  const pristineStepDataRef = useRef<string | null>(null);
  // True once Separate/Duplicate/Add Hole has touched a STEP model — these
  // don't go through `edits`, so modelEdited needs this to also show "Reset
  // changes" and know to restore from pristineStepDataRef.
  const [stepDirectlyEdited, setStepDirectlyEdited] = useState(false);
  // Mount point for Viewer's view/render/resize/parts controls — portaled into
  // the sidebar's "Edit" tab instead of floating over the 3D viewport. State
  // (not a plain ref) so Viewer re-renders once RightTabs mounts the target div.
  const [editPanelEl, setEditPanelEl] = useState<HTMLDivElement | null>(null);
  // The full-page workspace that fills the content area, opened from its sidebar tab
  // (Recent Projects).
  const [page, setPage] = useState<WorkspacePage | null>(null);
  // The name of the object on screen where the app was told it by a FILE: a STEP that was
  // imported, a project opened from Recent Projects. null = not told (the typed request stands
  // in, as it always has); "" = a file whose name says nothing. The engine's own name for a
  // model it built (dimsTarget.name) goes before both.
  const [modelTitle, setModelTitle] = useState<string | null>(null);
  const [stepExporting,  setStepExporting]  = useState(false);
  const [stlExporting,   setStlExporting]   = useState(false);
  const [brepExporting,  setBrepExporting]  = useState(false);
  const [igesExporting,  setIgesExporting]  = useState(false);
  const [stpExporting,   setStpExporting]   = useState(false);
  const [fcstdExporting, setFcstdExporting] = useState(false);
  const [parametricExporting, setParametricExporting] = useState(false);
  // Top-bar "Parametric" button. The STEP brought in with Import STEP is kept so it can
  // be converted as it is — the DSL in the Code tab is only an approximation of it.
  const [importedStep, setImportedStep] = useState<{ name: string; base64: string } | null>(null);
  // The team's modelling standard (a skill file) that every STEP → parametric conversion is written to.
  const [standardsInfo, setStandardsInfo] = useState<StandardsInfo | null>(null);
  // How far the STEP on screen is on its way to an editable script (makeStepEditable) — said of
  // the mesh it was read for, so it stops applying the moment another model is shown.
  const [stepScript, setStepScript] = useState<{ shown: unknown; state: "reading" | "ready" | "failed" } | null>(null);
  // A drawing check is running (Parametric ▸ Check against 2D drawing).
  const [drawingChecking, setDrawingChecking] = useState<false | "checking" | "comparing">(false);
  // The drawing the model on screen was built from in this session, kept so the model can be checked against it.
  const lastDrawingRef = useRef<{ images: SentImage[]; urls: string[]; name: string } | null>(null);
  const [lastDrawingName, setLastDrawingName] = useState<string | null>(null);
  // Top-bar "Report": the engine's comparison of the model on screen with its drawing. It arrives
  // with a 2D → 3D build's push, or from a drawing check, and is kept with the script it is of.
  const [engineReport, setEngineReport] = useState<EngineReport | null>(null);
  const engineReportRef = useRef<EngineReport | null>(null);
  engineReportRef.current = engineReport;
  const [showReport, setShowReport] = useState(false);
  // What the kernel could not build as written — said of the solid whose topology this is.
  const [kernelNotes, setKernelNotes] = useState<{ of: TopologyMap | null; notes: string[] }>({ of: null, notes: NO_NOTES });
  const [stepConverting, setStepConverting] = useState(false);
  // "2D drawing → Parametric": building = the ARC engine is modelling the drawing;
  // ready = the model is on screen and waits for the export below to pick it up.
  const [drawingToParametric, setDrawingToParametric] = useState<null | "building" | "ready">(null);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [reconstructing, setReconstructing] = useState(false);
  const [reconstructResult, setReconstructResult] = useState<ReconstructResult | null>(null);
  const [paramDefs, setParamDefs] = useState<ParamDef[]>([]);
  const [paramValues, setParamValues] = useState<ParamValues>({});
  // (read inside the long-lived request loop, which would otherwise hold what it started with)
  const codeNowRef = useRef(code);
  codeNowRef.current = code;
  const paramValuesNowRef = useRef(paramValues);
  paramValuesNowRef.current = paramValues;
  const [featureSteps, setFeatureSteps] = useState<StepRecord[]>([]);
  const [fallbackInfo, setFallbackInfo] = useState<{ stepId: string } | null>(null);
  const [genStatus, setGenStatus] = useState<string | null>(null);
  // Which half of the ARC lifecycle is running, mirrored into the VIEWPORT so
  // the project window says what is happening too. The chat panel is where the
  // prompt was typed, but a user watching the model area saw only an empty
  // stage with no sign that anything had been accepted.
  const [arcPhase, setArcPhase] = useState<"claiming" | "creating" | "asking" | null>(null);
  /**
   * What the ARC engine is building right now, regardless of whether THIS tab
   * asked for it. The toolbar badge has always known this from the worker
   * heartbeat; the chat only knew about its own request, so a reload (which
   * clears the thread) left the chat silent while the badge said "Building…".
   */
  const [engineActivity, setEngineActivity] = useState<string | null>(null);
  // How far along the engine is, as a phase — not its literal tool step. A
  // drawing build shows nothing until its single push, so the viewport needs to
  // say the run is alive and roughly where it is, without naming files.
  const [enginePhaseNow, setEnginePhaseNow] = useState<EnginePhase>("creating");
  /**
   * The same value, readable from inside the request-polling loop. That loop is
   * a long-lived async closure, so reading the state variable there would pin
   * whatever it was when the loop started and the chat would never move off
   * "creating…".
   */
  const enginePhaseRef = useRef<EnginePhase>("creating");
  // Reference size / mass for the model on screen — the engine sends it after
  // its push from the dimensioned drawing or its research; the next push clears it.
  const [dimsTarget, setDimsTarget] = useState<DimsTarget | null>(null);

  const stepUploadRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLTextAreaElement>(null);
  const captureRef = useRef<CaptureDrawingFn | null>(null);
  const prevMesh = useRef<THREE.Mesh | null>(null);
  const prevColorGroupRef = useRef<THREE.Group | null>(null);
  const engineRef = useRef<RegenEngine | null>(null);
  // Set true to skip the next debounced auto-preview — used after a STEP import
  // sets the code so it doesn't auto-render over the faithful imported mesh.
  const suppressPreviewRef = useRef(false);
  // Set true by applyResult, which renders the base model synchronously; the
  // edits effect then skips the redundant re-render its state change triggers.
  const skipEditRenderRef = useRef(false);
  const evaluateWorkerRef = useRef<Worker | null>(null);
  // Pieces kept from an imported file that this worker has already been handed (cad/imported-solids.ts).
  const sentSolidsRef = useRef(new Set<string>());
  // True while the OCCT worker is building geometry. A heavy model can take
  // tens of seconds, during which the viewport still shows the PREVIOUS model
  // (or the empty state) with no other clue — making a slow build and a failed
  // build look identical. Surfaced as a "Building…" badge in the viewport.
  const [building, setBuilding] = useState(false);
  /**
   * How far through the geometry build we are, 0-100, or null when nothing is
   * building. A 71-part model takes minutes in OCCT; "Building geometry…" alone
   * cannot be told apart from a hang, or from a model that is simply missing
   * parts.
   */
  const [buildPct, setBuildPct] = useState<number | null>(null);
  const pendingEvalRef    = useRef(new Map<number, { resolve: (d: GeomData | null) => void; reject: (e: Error) => void }>());
  const latestEvalIdRef   = useRef(0);
  // Tracks the last code string sent to the evaluate worker so the auto-preview
  // effect can skip a redundant rebuild when busy→false fires after onSend.
  const lastBuiltCodeRef  = useRef<string>("");
  /**
   * True only when the CODE EDITOR was typed in. The auto-preview exists for
   * that one case, but it keyed off any `code` change and on the effect simply
   * re-running — so a push, or a dev hot reload, could kick off a second full
   * rebuild of a model that was already on screen. On an 87-part car that is
   * minutes of work nobody asked for. A push renders once, itself, and then
   * nothing rebuilds until the user types or sends another prompt.
   */
  const codeTypedRef = useRef(false);
  // DSL queued via MCP preview_in_browser before the OCCT kernel was ready.
  const pendingPreviewRef = useRef<string | null>(null);
  // Live-slider throttle: coalesce rapid param drags into one rebuild per
  // animation frame (avoids a backlog of evals so the model tracks the slider
  // instead of only catching up on release). Refs hold the latest values +
  // which labels changed since the last committed rebuild.
  const paramRafRef      = useRef<number | null>(null);
  const paramLatestRef   = useRef<ParamValues>({});
  const paramChangedRef  = useRef<Set<string>>(new Set());
  // Chat box engine: "ai" = normal generate path; "mcp" = Claude Code bridge.
  // ARC by default: the backend's auto worker claims every prompt within
  // milliseconds and needs no API key, so it is the path that always works.
  // Defaulting to "ai" meant a prompt typed straight after a reload silently
  // bypassed the worker and required a key.
  const [chatEngine, setChatEngine] = useState<"ai" | "mcp">("mcp");
  // High by default. Effort buys care in reading the drawing and building to it,
  // which is the whole point of a 2D -> 3D build; it was briefly dropped to
  // medium to chase a 2-minute budget, and the user reversed that trade
  // (2026-09-04): they would rather wait than get a model that does not match.
  // Medium stays one click away for a quick look.
  const [chatEffort, setChatEffort] = useState<"medium" | "high" | "xhigh">("high");

  const kernel = useMemo(() => createKernel("opencascade"), []);

  // Build + tessellate a model via the evaluate worker (off main thread).
  // Returns the triangle count, or null if no shape was produced / cancelled.
  const renderModel = useCallback(
    async (finalNode: CadNode | null, multiBodies: NamedBody[] | null, skipSelectionMesh = false): Promise<number | null> => {
      const disposeOld = (oldMesh: THREE.Mesh | null, oldCg: THREE.Group | null, next: THREE.Mesh | null) => {
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (oldMesh && oldMesh !== next) oldMesh.geometry.dispose();
          oldCg?.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry.dispose();
              if (Array.isArray(obj.material)) (obj.material as THREE.Material[]).forEach((m) => m.dispose());
              else (obj.material as THREE.Material | undefined)?.dispose();
            }
          });
        }));
      };

      if (!finalNode && (!multiBodies || multiBodies.length === 0)) {
        const oldMesh = prevMesh.current;
        const oldCg   = prevColorGroupRef.current;
        prevMesh.current = null;
        prevColorGroupRef.current = null;
        setMesh(null); setColorGroup(null); setTopologyMap(null);
        disposeOld(oldMesh, oldCg, null);
        return null;
      }

      const w = evaluateWorkerRef.current;
      if (!w) { setError("Kernel worker not ready."); return null; }

      // A model may name pieces kept exactly from an imported file: their geometry has to be here
      // before it is built (it is fetched once, and handed to the worker once).
      const tree = [finalNode, multiBodies];
      if (importedKeys(tree).length) {
        try { await ensureImportedSolids(importedKeys(tree)); }
        catch (e) { setError((e as Error).message); return null; }
      }

      // Bump the request ID. Any pending older request is cancelled (resolved null).
      const id = ++_evalIdCounter;
      latestEvalIdRef.current = id;
      for (const [pid, p] of pendingEvalRef.current) {
        if (pid < id) { p.resolve(null); pendingEvalRef.current.delete(pid); }
      }

      setBuilding(true);
      setBuildPct(0);
      w.postMessage({
        type: "eval", id, node: finalNode ?? null, multiBodies: multiBodies ?? null, skipSelectionMesh,
        solids: importedSolidsToSend(tree, sentSolidsRef.current),
      });

      let geomData: GeomData | null;
      try {
        geomData = await new Promise<GeomData | null>((resolve, reject) => {
          pendingEvalRef.current.set(id, { resolve, reject });
        });
      } catch (e) {
        if (latestEvalIdRef.current === id) { setError((e as Error).message); setBuilding(false); setBuildPct(null); }
        else if (!pendingEvalRef.current.has(latestEvalIdRef.current)) { setBuilding(false); setBuildPct(null); }
        return null;
      }

      // Discard stale results — a newer request superseded this one. The newer
      // request normally owns the building flag and clears it, so it is left
      // set. But if that newer build is no longer in flight (it finished, was
      // itself superseded, or its worker died), nothing will ever clear the
      // flag and the progress overlay sticks on screen over a model that is
      // already displayed. Clear it here in that case.
      if (latestEvalIdRef.current !== id) {
        if (!pendingEvalRef.current.has(latestEvalIdRef.current)) {
          setBuilding(false);
          setBuildPct(null);
        }
        return null;
      }

      setBuilding(false);
      setBuildPct(null);
      if (!geomData) { return null; }

      const { mainMesh, cg } = reconstructGeom(geomData);

      const oldMesh = prevMesh.current;
      const oldCg   = prevColorGroupRef.current;
      prevMesh.current = mainMesh;
      prevColorGroupRef.current = cg;
      setMesh(mainMesh);
      setColorGroup(cg);
      setTopologyMap(geomData.topologyMap);
      setKernelNotes({ of: geomData.topologyMap, notes: geomData.notes?.length ? geomData.notes : NO_NOTES });
      // A model the kernel could not build as written is shown - and said to be that.
      setError(geomData.notes?.length
        ? `Built, but not exactly as written — ${geomData.notes.slice(0, 2).join("; ")}${geomData.notes.length > 2 ? `; and ${geomData.notes.length - 2} more` : ""}.`
        : null);
      disposeOld(oldMesh, oldCg, mainMesh);

      return geomData.triangleCount;
    },
    [],
  );

  const applyResult = useCallback(
    async (result: ReturnType<RegenEngine["run"]>, _info?: Partial<GenerateResponse>, skipSelectionMesh = false): Promise<number | null> => {
      setFeatureSteps(result.steps);
      setParamDefs(result.paramDefs);

      if (!result.finalNode) {
        setError(result.error ?? "DSL produced no shape.");
        setColorGroup(null);
        setFallbackInfo(null);
        setLastNode(null);
        setLastMultiBody(null);
        return null;
      }

      if (result.usedFallbackNode && result.fallbackStepId) {
        setFallbackInfo({ stepId: result.fallbackStepId });
      } else {
        setFallbackInfo(null);
      }

      // Store the new base model and clear any direct-manipulation edits — they
      // belong to the previous model. Set the skip flag BEFORE state updates so
      // the effective useEffect sees it and skips its redundant re-render.
      skipEditRenderRef.current = true;
      setLastNode(result.finalNode);
      setLastMultiBody(result.multiBodies ? { bodies: result.multiBodies } : null);
      setEdits(IDENTITY_EDITS);
      setModelKey((k) => k + 1);
      return renderModel(result.finalNode, result.multiBodies, skipSelectionMesh);
    },
    [renderModel],
  );

  // Effective model = base model + active edits (resize / move / attach / delete).
  const effective = useMemo(
    () => applyModelEdits(lastNode, lastMultiBody, edits),
    [lastNode, lastMultiBody, edits],
  );

  // The model on screen run once more as a script: its sheet-metal parts (each one's flat pattern, or why
  // it has none) and whether it is an assembly — the type it plainly is (lib/modelType.ts).
  const modelRun = useMemo(() => {
    if (codeLanguage !== "dsl" || (!lastNode && !lastMultiBody) || !lastBuiltCodeRef.current.trim()) return null;
    try { return runScript(lastBuiltCodeRef.current, paramValues); } catch { return null; }
  }, [lastNode, lastMultiBody, paramValues, codeLanguage]); // eslint-disable-line react-hooks/exhaustive-deps
  const sheets = useMemo(() => modelRun?.sheets ?? [], [modelRun]);
  const typeOnScreen = typeOfModel(modelRun);
  // A model that plainly is sheet metal or an assembly sets the type, so that the Export menu offers its formats.
  useEffect(() => {
    if (typeOnScreen) { setModelType(typeOnScreen); saveModelType(typeOnScreen); }
  }, [typeOnScreen, lastNode, lastMultiBody]);

  // Sheet metal ▸ Unfold: the flat blanks take the folded parts' place in the viewport until Fold. Exports
  // keep exporting the folded part (DXF is the flat one).
  const [unfolded, setUnfolded] = useState(false);
  // Unfold first asks for the face to unfold from, as a sheet-metal CAD program does: while picking, a click on
  // the model names the face. That face stays where it is, the rest lies flat beside it, and the flat pattern
  // (DXF, drawing) is read from its side. Until one is picked, the largest wall is the fixed face.
  const [pickingFace, setPickingFace] = useState(false);
  const [fixedFace, setFixedFace] = useState<number | null>(null);
  const [pickNote, setPickNote] = useState<string | null>(null);
  useEffect(() => { setUnfolded(false); setPickingFace(false); setFixedFace(null); setPickNote(null); }, [lastNode, lastMultiBody]);
  // The part read as sheet metal from its SOLID (sheet-unfold.ts) — whether it unfolds is decided by its CLASS:
  //   bent (normal sheet metal) and flat unfold; formed (sheet metal forming) does not; "none" is not sheet metal.
  // The solid has every cut the script made after bending and every part it joined, so its flat pattern is the
  // part as made. Read for a one-body model when the script made sheet parts or the type is Sheet metal; while
  // the flat blank is on screen the folded solid's reading stands.
  const foldedTopoRef = useRef<TopologyMap | null>(null);
  if (!unfolded) foldedTopoRef.current = topologyMap;
  const topoForSheet = unfolded ? foldedTopoRef.current : topologyMap;
  const sheetHints = useMemo(() => ({
    kFactor: sheets[0]?.kFactor ?? undefined, thickness: sheets[0]?.thickness,
    formedReason: sheets.find((x) => !x.unfoldable)?.reason ?? null,
  }), [sheets]);
  const sheetReading = useMemo(() => {
    if (lastMultiBody || (colorGroup && colorGroup.children.length > 1)) return null;
    if (!topoForSheet || topoForSheet.faces.length === 0) return null;
    if (!sheets.length && modelType !== "sheet") return null;
    return readSheetMetal(topoForSheet, { ...sheetHints, baseFace: fixedFace }, sheets[0]?.name ?? "Sheet part");
  }, [topoForSheet, sheets, sheetHints, fixedFace, modelType, lastMultiBody, colorGroup]);
  // What the sheet-metal bar, Unfold, DXF and the 2D drawing work from: the solid's reading when it is sheet
  // metal; else the script's own sheet parts (an assembly, a model without topology).
  const shownSheets = useMemo(
    () => (sheetReading && sheetReading.class !== "none" ? [sheetInfoFromReading(sheetReading, sheets[0]?.name ?? "Sheet part")] : sheets),
    [sheetReading, sheets],
  );
  const sheetClass = sheetReading
    ? sheetReading.class
    : shownSheets.length ? (shownSheets.every((x) => x.unfoldable) ? "bent" : "formed") : null;
  const unfoldable = useMemo(() => shownSheets.filter((x) => x.unfoldable && x.flatNode && x.flat), [shownSheets]);
  /** Show the flat: one part read from its solid lies where the part is, its fixed face in place; the script's
   *  own sheet parts (an assembly) lie side by side. */
  const showFlat = useCallback((reading: SheetReading | null) => {
    const placed = reading ? placedFlatSolid(reading) : null;
    if (placed) {
      setUnfolded(true);
      void renderModel({ type: "color", hex: "#b9c0c8", label: `${reading!.flat?.name ?? "Sheet part"} - flat`, child: placed }, null);
      return;
    }
    if (!unfoldable.length) return;
    let node: CadNode | null = null;
    let x = 0;
    for (const s of unfoldable) {
      const b = boundsOf(s.flat!);
      const placed: CadNode = {
        type: "translate", x: x - b.x0, y: -(b.y0 + b.y1) / 2, z: 0,
        child: { type: "color", hex: "#b9c0c8", label: `${s.name} - flat`, child: s.flatNode! },
      };
      node = node ? { type: "union", a: node, b: placed } : placed;
      x += b.x1 - b.x0 + Math.max(20, (b.x1 - b.x0) * 0.15);
    }
    setUnfolded(true);
    void renderModel(node, null);
  }, [unfoldable, renderModel]);
  const onToggleUnfold = useCallback(() => {
    if (unfolded) {
      setUnfolded(false);
      void renderModel(effective.finalNode, effective.multiBodies);
      return;
    }
    if (pickingFace) { setPickingFace(false); setPickNote(null); return; }
    if (!unfoldable.length) return;
    // a part read from its solid: first the face to unfold from
    if (sheetReading?.class === "bent") { setPickingFace(true); setPickNote(null); return; }
    showFlat(null);
  }, [unfolded, pickingFace, unfoldable, sheetReading, effective, renderModel, showFlat]);
  const onFacePicked = useCallback((ordinal: number) => {
    if (!topoForSheet) return;
    const r = readSheetMetal(topoForSheet, { ...sheetHints, baseFace: ordinal }, sheets[0]?.name ?? "Sheet part");
    if (r.fixedFaceRefused || !r.flat) { setPickNote(`Not that one: ${r.fixedFaceRefused ?? reasonOnly(r.reason)}`); return; }
    setFixedFace(ordinal);
    setPickingFace(false);
    setPickNote(null);
    showFlat(r);
  }, [topoForSheet, sheetHints, sheets, showFlat]);
  const onUnfoldFromLargest = useCallback(() => {
    if (!topoForSheet) return;
    setFixedFace(null);
    setPickingFace(false);
    setPickNote(null);
    showFlat(readSheetMetal(topoForSheet, sheetHints, sheets[0]?.name ?? "Sheet part"));
  }, [topoForSheet, sheetHints, sheets, showFlat]);
  // Esc stops picking.
  useEffect(() => {
    if (!pickingFace) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setPickingFace(false); setPickNote(null); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickingFace]);

  // True for CadQuery/STEP-imported models — no parametric CadNode tree to
  // rebuild, so scale/rotate/hole/duplicate edits apply as direct Object3D/
  // shape operations instead of through applyModelEdits (see Viewer's
  // scaleAppliesDirectly prop doc comment).
  const scaleAppliesDirectly = !lastNode && !lastMultiBody;

  // Re-render whenever the effective model changes (i.e. the user edits). The
  // applyResult-driven base render is skipped here via the ref to avoid a double
  // build of the same geometry.
  //
  // CadQuery/STEP-imported models have no parametric node tree (lastNode/
  // lastMultiBody are null), so applyModelEdits always returns {finalNode: null}
  // for them regardless of the edit. renderModel(null, null) treats that as
  // "user deleted everything" and clears the viewport — which is correct for
  // DSL models but would wipe a perfectly fine imported mesh just because the
  // resize slider moved. Skip the rebuild entirely for those; Viewer applies
  // scale directly to the imported mesh instead (see scaleAppliesDirectly prop).
  useEffect(() => {
    if (skipEditRenderRef.current) { skipEditRenderRef.current = false; return; }
    if (!lastNode && !lastMultiBody) return;
    void renderModel(effective.finalNode, effective.multiBodies);
  }, [effective, renderModel, lastNode, lastMultiBody]);

  const renderCode = useCallback(
    async (
      src: string,
      info?: Partial<GenerateResponse>,
      overrides?: ParamValues,
      // Live ARC pushes pass true: see the note where the preview calls this.
      skipSelectionMesh = false,
    ): Promise<number | null> => {
      lastBuiltCodeRef.current = src;
      if (!engineRef.current || engineRef.current.getLastCode() !== src) {
        engineRef.current = new RegenEngine();
      }
      const result = engineRef.current.run(src, overrides ?? paramValues);
      return applyResult(result, info, skipSelectionMesh);
    },
    [applyResult, paramValues],
  );

  /**
   * A STEP on screen has no history, so nothing in it can be edited — whether it was imported
   * or arrived as the result of a 2D → 3D build. Its features are read back out of the solid
   * by the CAD kernel on the backend (the same reading the Parametric export makes) and come
   * back as this app's own script, its dimensions declared as parameters: that is what fills
   * PARAMS, and what a drawing check corrects. The geometry already in the viewport stays;
   * the script takes over the moment a parameter is changed.
   */
  const makeStepEditable = useCallback((name: string, base64: string, shown: unknown) => {
    setStepScript({ shown, state: "reading" });
    setError("Reading the part's features to make it editable…");
    void importStepScript(name, base64)
      .then(({ script, report }) => {
        // Another model has been loaded since: this answer is about a part no longer shown.
        if (prevMesh.current !== shown) return;
        const defs = runScript(script).paramDefs;
        suppressPreviewRef.current = true;
        engineRef.current = null;
        setCodeLanguage("dsl");
        setCode(script);
        setParamDefs(defs);
        setParamValues({});
        setStepScript({ shown, state: "ready" });
        setError(summariseStepScript(report, defs.length));
      })
      .catch((e: unknown) => {
        if (prevMesh.current !== shown) return;
        setStepScript({ shown, state: "failed" });
        setError(`The part is shown as imported. It could not be made editable: ${(e as Error).message}.`);
      });
  }, []);

  // Render a real STEP file's actual geometry directly (no DSL evaluation) —
  // used by the MCP live-preview path when pushing a curated reference file's
  // real B-Rep mesh instead of an approximated/generated shape. Mirrors the
  // stepData branch in the normal generate/modify flow, minus PARTS-dict
  // per-part coloring (curated single-solid reference files don't need it).
  const renderStepData = useCallback(
    // `editableAs`: read the part's features into an editable script once it is shown (see
    // makeStepEditable), under this name. Left out where the Code tab holds something else
    // that made the STEP (CadQuery source), which the script must not replace.
    async (base64: string, editableAs?: string): Promise<void> => {
      if (!(kernel instanceof OpenCascadeKernel)) return;
      setEngineReport(null);
      await kernel.init();
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const faithful = kernel.importStepMesh(bytes);

      setRawStepData(base64);
      pristineStepDataRef.current = base64;
      lastPartsRefRef.current = null;
      setStepDirectlyEdited(false);

      if (prevMesh.current) prevMesh.current.geometry.dispose();
      prevMesh.current = faithful.mesh;
      setMesh(faithful.mesh);
      setColorGroup(null);
      setTopologyMap(faithful.topologyMap);
      setLastNode(null);
      setLastMultiBody(null);
      setEdits(IDENTITY_EDITS);
      setModelKey((k) => k + 1);
      skipEditRenderRef.current = true;
      setParamDefs([]);
      setFeatureSteps([]);
      setFallbackInfo(null);
      if (editableAs && base64.length <= MAX_EDITABLE_STEP_B64) makeStepEditable(editableAs, base64, faithful.mesh);
    },
    [kernel, makeStepEditable],
  );

  // Execute edited CadQuery Python code server-side and update the display —
  // previously the Code tab's Python mode had NO working Run button at all
  // (just a disabled "Server-side" label), so editing the code never changed
  // the model. /api/cq-exec already exists (used internally by /api/modify)
  // but nothing in the UI called it directly for a manual edit-and-run.
  const runCadQueryCode = useCallback(
    async (src: string): Promise<void> => {
      setBusy(true);
      setError(null);
      setGenStatus("Running CadQuery…");
      try {
        const res = await fetch("/api/cq-exec", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code: src }),
        });
        const data = (await res.json()) as { stepData?: string; parts?: Record<string, string>; error?: string };
        if (!res.ok || !data.stepData) {
          setError(data.error ?? "CadQuery execution failed.");
          return;
        }
        suppressPreviewRef.current = true;
        await renderStepData(data.stepData);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setGenStatus(null);
        setBusy(false);
      }
    },
    [renderStepData],
  );

  // Render REAL extracted part geometry as a multi-part model. Each entry in
  // partsRef names a STEP file under the backend's reference-parts dir
  // (real solids extracted from a curated reference assembly); they're
  // fetched as raw binary (a single detailed part can be ~95 MB — far too
  // big for the JSON preview payload) and imported one by one into a color
  // group, so the parts panel / move / color / delete all work on them.
  const renderStepParts = useCallback(
    async (partsRef: string[], exportRef?: string, partsCategory?: string): Promise<void> => {
      if (!(kernel instanceof OpenCascadeKernel)) return;
      await kernel.init();
      // Category-scoped part files (any acquired reference category) vs the
      // legacy flat route (seed mountain-cycle parts dir). A "temp:" prefix
      // routes to the session-only temp store instead — used for AI Chat
      // edits that must never be written into the reference assets folder.
      const partUrl = (f: string) => f.startsWith("temp:")
        ? `/api/preview-temp/${encodeURIComponent(f.slice(5))}`
        : partsCategory
          ? `/api/reference-parts/${encodeURIComponent(partsCategory)}/${encodeURIComponent(f)}`
          : `/api/reference-parts/${encodeURIComponent(f)}`;

      const partHexFor = (n: string): string => {
        // The rules below were tuned for the Royal Enfield motorcycle
        // ("frame" -> near-black, "chain"/"seat" -> near-black, etc.) — correct
        // for that category, but they silently render a light-colored bicycle
        // frame invisible-black against the dark viewport. Branch on category
        // so bicycle-style references (e.g. "mountain cycle") get their own
        // palette instead of inheriting the motorcycle defaults.
        if (partsCategory && !partsCategory.toLowerCase().includes("enfield") && !partsCategory.toLowerCase().includes("motorcycle")) {
          if (n.includes("bridge")) return "#eef0f2"; // generated frame connectors — match the frame
          if (n.includes("grip")) return "#141414";
          if (n.includes("tire") || n.includes("tyre")) return "#141414";
          if (n.includes("rim") || n.includes("wheel") || n.includes("hub")) return "#eef0f2";
          if (n.includes("frame")) return "#eef0f2";
          if (n.includes("fork")) return "#c81e2e";
          if (n.includes("saddle") || n.includes("seat")) return "#e8e3d5";
          if (n.includes("handlebar") || n.includes("bar")) return "#1a1a1a";
          if (n.includes("crank") || n.includes("pedal")) return "#c9ccd1";
          if (n.includes("fender") || n.includes("mudguard")) return "#181818";
          if (n.includes("chain")) return "#2a2a2a";
          if (n.includes("derailleur") || n.includes("cog") || n.includes("sprocket")) return "#8a8f98";
          if (n.includes("axle") || n.includes("guard")) return "#3a4a5a";
          if (n.includes("engine") || n.includes("motor") || n.includes("crankcase")) return "#242424"; // dark cast-metal motor
          return "#c9ccd1";
        }
        // Motorcycle-specific clusters (checked before the bicycle-era rules
        // below so e.g. "tail lamp" doesn't fall through to a generic default,
        // and "frame core"/"switch pods" still hit their intended rule).
        if (n.includes("headlamp")) return "#7d828b";
        if (n.includes("tail") && n.includes("lamp")) return "#a11515";
        if (n.includes("indicator")) return "#e8820a";
        if (n.includes("switch")) return "#161616";
        if (n.includes("mirror")) return "#7d828b";
        if (n.includes("box")) return "#161616";
        if (n.includes("grip")) return "#1a5fd6";
        if (n.includes("tire") || n.includes("tyre")) return "#141414";
        // Wheel is one grouped part (tire+rim+hub+disc+spokes all in one
        // file, per the user's correction not to over-split). pbrFromLabel
        // in evaluate.ts treats "wheel" as bare steel (metalness 0.85,
        // envMapIntensity 1.3) — under flat studio lighting a reflective
        // material at that metalness washes out toward white even from a
        // moderately dark base hex, which is what was happening at #3a3a3a;
        // #202020 is dark enough to survive that wash-out and still read as
        // a wheel, not chrome.
        if (n.includes("wheel")) return "#202020";
        // Bicycle-frame default was near-white (#dfe3f2) and bicycle-fork was
        // red (#c62828) — wrong for a motorcycle frame/fork; black frame +
        // chrome fork lowers match the real Bullet/Classic look this
        // reference folder's tank/engine colors already assume.
        if (n.includes("frame")) return "#161616";
        if (n.includes("fork")) return "#7d828b";
        if (n.includes("saddle") || n.includes("seat")) return "#161616";
        if (n.includes("handlebar")) return "#1a1a1a";
        if (n.includes("crank") || n.includes("pedal")) return "#222222";
        // Real Bullet/Classic fenders are chrome, not black — also makes the
        // fender visually distinct from the black seat/tool-box/air-filter-box
        // it sits directly against, instead of all four reading as one blob.
        if (n.includes("fender") || n.includes("mudguard")) return "#7d828b";
        if (n.includes("chain")) return "#1a1a1a";
        if (n.includes("hub")) return "#7d828b";
        if (n.includes("tank")) return "#7a1f1f";
        // "engine-guard" contains "engine" — check "guard" first so the crash
        // bar gets its own color, not the engine block's grey. Latest
        // reference photo (wide front-on crash bar) is chrome, not black.
        if (n.includes("guard")) return "#7d828b";
        if (n.includes("engine") || n.includes("gearbox")) return "#9aa0a8";
        // Real reference photo: chrome header pipe transitioning to a BLACK
        // matte muffler body with a small chrome tip cap — "tip" checked
        // first so silencer-tip.step doesn't inherit the body's black, and
        // both are checked before the generic "exhaust"/"pipe" chrome rule.
        if (n.includes("tip")) return "#7d828b";
        if (n.includes("silencer")) return "#1a1a1a";
        if (n.includes("exhaust") || n.includes("pipe")) return "#7d828b";
        // Checklist-driven parts added in the 29-item pass (shocks, swingarm,
        // stands, controls, instrument cluster, side panel, foot pegs).
        if (n.includes("shock")) return "#3a3a3a";
        if (n.includes("swingarm")) return "#161616";
        if (n.includes("stand")) return "#161616";
        if (n.includes("control")) return "#1a1a1a";
        if (n.includes("instrument") || n.includes("cluster")) return "#161616";
        if (n.includes("panel")) return "#161616";
        if (n.includes("peg")) return "#1a1a1a";
        if (n.includes("brake")) return "#8a8f98";
        return "#8a8f98";
      };

      // Binary STL section -> mesh. Oversized reference assemblies (193MB BNC
      // challenger) are pre-tessellated server-side into binary STL; parsing
      // one here is a straight typed-array copy — no OCCT, no B-Rep parse —
      // so even a 2m 758-solid assembly opens in seconds instead of freezing.
      const stlToMesh = (bytes: Uint8Array): { mesh: THREE.Mesh; triangleCount: number } => {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const triangleCount = view.getUint32(80, true);
        const positions = new Float32Array(triangleCount * 9);
        let o = 84;
        for (let t = 0; t < triangleCount; t++) {
          o += 12; // skip the STL per-face normal — we recompute creased normals below
          for (let v = 0; v < 3; v++) {
            const i = t * 9 + v * 3;
            positions[i] = view.getFloat32(o, true);
            positions[i + 1] = view.getFloat32(o + 4, true);
            positions[i + 2] = view.getFloat32(o + 8, true);
            o += 12;
          }
          o += 2; // attribute byte count
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        // Smooth shading like a real CAD render: average normals across faces
        // that meet below the crease angle (curved surfaces go smooth) while
        // keeping sharper edges (panels, boxes) crisp instead of melted.
        const smooth = toCreasedNormals(geometry, THREE.MathUtils.degToRad(40));
        return { mesh: new THREE.Mesh(smooth), triangleCount };
      };

      const group = new THREE.Group();
      const failed: string[] = [];
      const report: string[] = [];
      let idx = 0;
      for (const file of partsRef) {
        const name = file.replace(/^temp:/, "").replace(/\.(step|stp|stl)$/i, "").replace(/-/g, " ");
        try {
          setGenStatus(`Loading real part: ${name}…`);
          // Cache-buster: part files are re-extracted in place, and a stale
          // cached copy silently renders the WRONG geometry under this name.
          const res = await fetch(`${partUrl(file)}?v=${Date.now()}`, { cache: "no-store" });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const bytes = new Uint8Array(await res.arrayBuffer());
          const r = /\.stl$/i.test(file) ? stlToMesh(bytes) : kernel.importStepMesh(bytes);
          const hex = partHexFor(name);
          r.mesh.material = makeMaterial(hex, name);
          r.mesh.userData = { partIndex: idx, partName: name, partHex: hex };
          // A single bad vertex would poison the bounding sphere and frustum-
          // cull the whole part invisible; these are display meshes, skipping
          // the cull is free insurance.
          r.mesh.frustumCulled = false;
          group.add(r.mesh);
          idx++;
          // Per-part build report — surfaced in the Code tab so a part that
          // imports but renders nothing is diagnosable without devtools.
          r.mesh.geometry.computeBoundingBox();
          const b = r.mesh.geometry.boundingBox;
          const size = b ? `${(b.max.x - b.min.x).toFixed(0)}×${(b.max.y - b.min.y).toFixed(0)}×${(b.max.z - b.min.z).toFixed(0)}` : "?";
          report.push(`# ${name}: ${r.triangleCount} tris, ${bytes.length} bytes, size ${size}`);
          console.log(`[preview-parts] ${report[report.length - 1]}`);
        } catch (e) {
          console.warn(`[preview-parts] "${name}" failed:`, e);
          failed.push(name);
          report.push(`# ${name}: FAILED — ${(e as Error).message}`);
        }
      }
      setGenStatus(null);
      setError(failed.length > 0 ? `Failed to load part${failed.length > 1 ? "s" : ""}: ${failed.join(", ")}` : null);
      setCode(`# Real reference part geometry — imported from extracted part files, not generated.\n${report.join("\n")}`);
      if (group.children.length === 0) return;

      // Export source: the combined single-document STEP of every part —
      // without it the Export menu has nothing to serialize (no rawStepData,
      // no parametric node). Converted to base64 in chunks; a ~40 MB binary
      // blows the call stack if spread into String.fromCharCode at once.
      let combinedB64: string | null = null;
      if (exportRef) {
        try {
          setGenStatus("Preparing export document…");
          const res = await fetch(`${partUrl(exportRef)}?v=${Date.now()}`, { cache: "no-store" });
          if (res.ok) {
            const buf = new Uint8Array(await res.arrayBuffer());
            let bin = "";
            const CHUNK = 0x8000;
            for (let i = 0; i < buf.length; i += CHUNK) {
              bin += String.fromCharCode(...buf.subarray(i, i + CHUNK));
            }
            combinedB64 = btoa(bin);
          }
        } catch (e) {
          console.warn("[preview-parts] export document failed:", e);
        } finally {
          setGenStatus(null);
        }
      }

      setRawStepData(combinedB64);
      pristineStepDataRef.current = combinedB64;
      // Remember how this model was assembled so Reset can rebuild the real
      // multi-part model (re-importing the combined document would collapse
      // it into one flat merged mesh, losing named parts and colors).
      lastPartsRefRef.current = { partsRef, exportRef, partsCategory };
      setStepDirectlyEdited(false);

      const oldMesh = prevMesh.current;
      const oldCg = prevColorGroupRef.current;
      prevMesh.current = null;
      prevColorGroupRef.current = group;
      setMesh(null);
      setColorGroup(group);
      setTopologyMap(null);
      setLastNode(null);
      setLastMultiBody(null);
      setEdits(IDENTITY_EDITS);
      setModelKey((k) => k + 1);
      skipEditRenderRef.current = true;
      setParamDefs([]);
      setFeatureSteps([]);
      setFallbackInfo(null);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (oldMesh) oldMesh.geometry.dispose();
        oldCg?.traverse((obj) => {
          if (obj instanceof THREE.Mesh) obj.geometry.dispose();
        });
      }));
    },
    [kernel],
  );

  const onParamChange = useCallback(
    (label: string, value: number) => {
      // Update the slider value immediately (UI stays responsive) and record
      // the change; the actual geometry rebuild is coalesced to one per frame.
      // paramLatestRef accumulates the truth across a rapid drag burst, where
      // the `paramValues` closure would otherwise be stale between renders.
      const next = { ...paramValues, ...paramLatestRef.current, [label]: value };
      paramLatestRef.current = next;
      paramChangedRef.current.add(label);
      setParamValues(next);
      if (paramRafRef.current !== null) return; // a rebuild is already scheduled this frame
      paramRafRef.current = requestAnimationFrame(() => {
        paramRafRef.current = null;
        const values = paramLatestRef.current;
        const changed = paramChangedRef.current;
        paramChangedRef.current = new Set();
        const src = code.trim() ? code : (lastBuiltCodeRef.current ?? "");
        if (!src.trim()) return;
        // Fast incremental rebuild when the engine already holds this source —
        // only the steps depending on the changed params (via paramDeps) and
        // their downstream re-run; the rest reuse cached results. Falls back to
        // a full run if the engine isn't built for the current source.
        if (engineRef.current && engineRef.current.getLastCode() === src) {
          // Drag fast path: skip the invisible merged selection solid. Building
          // it is an N-way boolean union that costs more than every visible
          // part combined (measured: 9.4s -> 3.0s on an 18-part car), and it
          // contributes nothing on screen. Picking keeps using the previous
          // selection mesh until the next full build refreshes it.
          void applyResult(engineRef.current.rerun(changed, values), undefined, true);
        } else {
          void renderCode(src, undefined, values);
        }
      });
    },
    [paramValues, code, renderCode, applyResult],
  );

  // Unified chat send: handles a pending clarification answer, routes to
  // generate or modify, runs a smart clarification pre-step for vague new
  // requests, and fills in a deterministic reply once the model is rendered.
  const onSend = useCallback(
    async (
      text: string, images?: SentImage[], imagePreviewUrls?: string[],
      // `check`: a drawing check — nothing is built; this script (the model on screen) is held
      // against the attached drawing by the ARC engine and corrected where the two differ.
      // `check.reportOnly`: the same comparison, but nothing is corrected (top bar ▸ Report).
      opts?: { engine?: "ai" | "mcp"; check?: { modelDsl: string; reportOnly?: boolean } },
    ): Promise<boolean | void> => {
      const trimmed = text.trim();
      const hasImages = !!images?.length;
      if ((!trimmed && !hasImages) || busy || !kernelReady) return;
      // A caller that needs the ARC engine (the top bar's drawing → parametric) says so;
      // the chat itself goes by its own selector.
      const engine = opts?.engine ?? chatEngine;

      // ── MCP engine ─────────────────────────────────────────────────────────
      // Hand the prompt to Claude Code (running in VS Code) via the backend
      // request bridge. The model itself arrives through the live-preview SSE
      // (preview_in_browser), so here we just queue + poll for completion.
      // Both switch positions take this path now. They differ only in the
      // transport passed below — AI on the Claude API, ARC on the installed
      // Claude Code — so a model is created, built, checked and pushed the
      // same way either way.
      if ((engine === "mcp" || engine === "ai") && (trimmed || hasImages)) {
        // What to call the engine in this run's messages: the switch the user
        // is looking at, not the machinery underneath.
        const w = engineWord(engine);
        const uid = ++historyIdCounter;
        const aid = ++historyIdCounter;
        // Forward EVERY attached image (a PDF's pages, several views) with any
        // text layer as the reference the worker models from — the backend
        // saves them and hands Claude Code their paths.
        const refImages = images && images.length > 0
          ? images.map((i) => ({ base64: i.base64, mimeType: i.mimeType, name: i.label, text: i.text }))
          : null;
        const workingLabel = () => (opts?.check ? (opts.check.reportOnly ? ARC_COMPARING(w) : ARC_CHECKING(w)) : arcCreatingLabel(enginePhaseRef.current, w));
        // PARAMS as the checked script has it (a check sends the script with these values written in).
        const paramsAtRequest = paramValuesNowRef.current;
        if (!opts?.check) {
          // The drawing a model is built from is kept: the model can later be checked against it.
          lastDrawingRef.current = images && images.length > 0
            ? { images, urls: imagePreviewUrls ?? [], name: images.map((i) => i.label).filter(Boolean).join(", ") || "the attached drawing" }
            : null;
          setLastDrawingName(lastDrawingRef.current?.name ?? null);
        }
        setMessages((prev) => [
          ...prev,
          { id: uid, role: "user" as const, text: trimmed || "(reference image)", images: imagePreviewUrls },
          { id: aid, role: "assistant" as const, text: "", status: "pending" as const, kind: "generate" },
        ]);
        setBusy(true); setGenFailed(false); setError(null);
        setGenStatus(ARC_CLAIMING(w));
        setArcPhase("claiming");
        setPrompt(trimmed);
        setModelTitle(null);
        const finishM = (patch: Partial<ChatMessage>) =>
          setMessages((prev) => prev.map((m) => (m.id === aid ? { ...m, ...patch } : m)));
        // True only when THIS request put a model on screen (not just "the engine finished").
        let modelArrived = false;
        try {
          previewArrivedRef.current = false;
          previewRenderedRef.current = false;
          const { id, status: submitStatus, worker } = await submitMcpRequest(
            trimmed, chatEffort, refImages, opts?.check ?? null, modelTypeRef.current,
            // The switch decides the credential, not the method: ARC runs the
            // installed Claude Code on the subscription, AI runs the same
            // engine over the Claude API.
            engine === "ai" ? "api" : "cli",
          );
          // One steady line while the engine works — "ARC is creating…" and
          // nothing else. It used to report the elapsed minutes and the live
          // tool step ("reading electric-motor.dsl"); the user asked for the
          // plain message, so per-step detail stays in the ARC badge tooltip
          // where it is only seen on hover.
          const autoWorker = worker?.enabled === true;
          // The backend claims and launches inside the submit call, so an idle
          // worker has ALREADY taken the request by the time this resolves.
          // Reading that back means the acceptance shows at once instead of
          // after the first 1.5s poll — the claim is the fast part, and the
          // user should never watch "claiming…" for a build already running.
          const claimedOnSubmit = submitStatus === "claimed";
          setArcPhase(claimedOnSubmit ? "creating" : "claiming");
          setGenStatus(
            claimedOnSubmit
              ? workingLabel()
              : autoWorker || !worker
                ? ARC_CLAIMING(w)
                : `No ARC worker (${worker.reason ?? "unavailable"}) — waiting for a Claude Code session…`,
          );
          let done = false;
          let timedOut = false;
          // Time-based budgets instead of a fixed 10-min poll count: a request
          // may sit PENDING behind another build while the worker is busy, and
          // a big model can legitimately take 10+ min once CLAIMED. Without an
          // auto worker a pending request is only ever claimed by a person, so
          // give up sooner and say why.
          const startedAt = Date.now();
          const PENDING_BUDGET_MS = autoWorker ? 45 * 60_000 : 3 * 60_000;
          const CLAIMED_BUDGET_MS = 45 * 60_000;
          let claimedAt: number | null = null;
          // "✓ Model created." must land WITH the model, never before it. That
          // means waiting for the geometry build to finish, not for the push to
          // arrive and not for the engine's mark-done call — both of those fire
          // while the kernel is still building, which printed the tick over the
          // previous model with "Building geometry…" still on screen.
          while (!done && !timedOut) {
            await new Promise((r) => setTimeout(r, 1500));
            // (a drawing check writes its findings AFTER it pushes the corrected model: it is
            // finished when the engine says so, not when the model lands)
            if (previewRenderedRef.current && !opts?.check) { done = true; break; }
            let s: McpRequestState;
            try {
              s = await getMcpRequestStatus(id);
            } catch (e) {
              if ((e as Error).message === "Request not found.") {
                throw new Error("The backend restarted and lost this request — please send it again.");
              }
              throw e;
            }
            if (s.status === "error") throw new Error(s.error || "Generation failed.");
            if (s.status === "done") {
              // The engine has finished, but if it pushed a model the browser
              // may still be building it — keep waiting so the tick and the
              // model land together. Only finish here when nothing was pushed,
              // which would otherwise hang until the timeout.
              if (!previewArrivedRef.current || previewRenderedRef.current) { done = true; break; }
              setGenStatus(workingLabel());
              setArcPhase("creating");
              if (Date.now() - startedAt > CLAIMED_BUDGET_MS) timedOut = true;
              continue;
            }
            if (s.status === "claimed") {
              if (claimedAt == null) claimedAt = Date.now();
              // The engine's question (a plastic or cast part's draft angle) goes into this request's
              // bubble, where it is answered. An answer given here a moment ago is not taken back by a
              // status that was read before it arrived.
              const q = s.question;
              if (q) {
                setMessages((prev) => prev.map((m) => (m.id === aid
                  ? { ...m, question: { requestId: id, text: q.text, suggestions: q.suggestions, unit: q.unit, answer: q.answer ?? m.question?.answer ?? null, gaveUp: q.gaveUp } }
                  : m)));
              }
              const waitingForAnswer = !!q && !q.answered && !q.gaveUp;
              setGenStatus(waitingForAnswer ? ARC_ASKING(w) : workingLabel());
              setArcPhase(waitingForAnswer ? "asking" : "creating");
              // (the time the user takes to answer is not the engine's)
              if (waitingForAnswer) claimedAt = Date.now();
              else if (Date.now() - claimedAt > CLAIMED_BUDGET_MS) timedOut = true;
            } else {
              // Still PENDING. Waiting BEHIND another build is a different
              // thing from not having been picked up, and the user needs to be
              // able to tell them apart — repeatedly re-sending a prompt that
              // was merely queued is what killed three builds in a row. The
              // engine's live tool step still stays on the badge, out of the chat.
              setGenStatus(arcQueuedLabel(s.position, w));
              setArcPhase("claiming");
              if (Date.now() - startedAt > PENDING_BUDGET_MS) timedOut = true;
            }
          }
          setGenStatus(null);
          setArcPhase(null);
          modelArrived = done && previewRenderedRef.current;
          let doneText = "✓ Model created.";
          if (done && opts?.check) {
            const fin = await getMcpRequestStatus(id).catch(() => null);
            doneText = summariseDrawingCheck(fin?.check ?? null, modelArrived, opts.check.reportOnly === true);
            // What the check found is this model's dimension report from here on (top bar ▸ Report).
            if (fin?.check) {
              setEngineReport({
                check: fin.check, kind: opts.check.reportOnly ? "compare" : "check", at: Date.now(),
                dsl: codeNowRef.current,
                // (a corrected model arrived as a new script: its parameters stand at their defaults)
                paramsThen: modelArrived ? {} : paramsAtRequest,
                drawing: reportDrawing(lastDrawingRef.current),
              });
            }
          } else if (done && modelArrived && engineReportRef.current?.kind === "build") {
            // The build's own accounting of the drawing's callouts came with the model: say what it found.
            const rep = engineReportRef.current.check;
            const n = rep.callouts.length;
            const off = attentionCount(rep);
            doneText += off === 0
              ? `\nDimension report: all ${n} callout${n === 1 ? "" : "s"} of the drawing agree with the model — see Report in the top bar.`
              : `\nDimension report: ${off} of ${n} callout${n === 1 ? "" : "s"} ${off === 1 ? "does" : "do"} not match the drawing — see Report in the top bar.`;
          } else if (done && modelArrived && hasImages && !engineReportRef.current) {
            // A build's own report travels with its push. A run that wrote it late is asked for it,
            // a few times and no more (every poll is a socket through the dev proxy).
            const pushed = codeNowRef.current;
            const drawing = reportDrawing(lastDrawingRef.current);
            void (async () => {
              for (let i = 0; i < 12; i++) {
                const s = await getMcpRequestStatus(id).catch(() => null);
                if (codeNowRef.current !== pushed || engineReportRef.current) return;
                if (s?.report) {
                  setEngineReport({ check: s.report, kind: "build", at: Date.now(), dsl: pushed, paramsThen: {}, drawing });
                  return;
                }
                if (!s || s.status === "error" || (s.status === "done" && i >= 2)) return;
                await new Promise((r) => setTimeout(r, 8000));
              }
            })();
          }
          finishM(
            done
              ? { text: doneText, status: "done" }
              : {
                  text: claimedAt != null
                    ? "The ARC engine claimed this request but never finished it. Try again or simplify the prompt."
                    : autoWorker
                      ? "The ARC worker never picked this up. Check the ARC badge for its status."
                      : `No ARC worker picked this up${worker?.reason ? ` — ${worker.reason}` : ""}. Start the backend's auto worker (see the ARC badge) or claim it from a Claude Code session.`,
                  status: "error",
                },
          );
        } catch (e) {
          setGenStatus(null); setGenFailed(true);
          finishM({ text: `✗ ${(e as Error).message}`, status: "error" });
        } finally {
          setBusy(false);
          setArcPhase(null);
        }
        return modelArrived;
      }

      // Delete / clear intent — wipe the model without calling the API.
      if (DELETE_RE.test(trimmed) && code.trim()) {
        const uid = ++historyIdCounter;
        const aid = ++historyIdCounter;
        const delMesh = prevMesh.current;
        const delCg   = prevColorGroupRef.current;
        prevMesh.current = null;
        prevColorGroupRef.current = null;
        setCode(""); setMesh(null); setColorGroup(null); setTopologyMap(null);
        setEngineReport(null);
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (delMesh) delMesh.geometry.dispose();
          delCg?.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry.dispose();
              if (Array.isArray(obj.material)) (obj.material as THREE.Material[]).forEach((m) => m.dispose());
              else (obj.material as THREE.Material | undefined)?.dispose();
            }
          });
        }));
        setLastNode(null); setLastMultiBody(null); setParamDefs([]); setParamValues({});
        setEdits(IDENTITY_EDITS); setModelKey((k) => k + 1);
        engineRef.current = null; setPrompt(""); setError(null);
        setMessages((prev) => [
          ...prev,
          { id: uid, role: "user" as const, text: trimmed },
          { id: aid, role: "assistant" as const, text: "Model cleared. What would you like to build next?", status: "done" as const },
        ]);
        return;
      }

      // Resolve intent: are we generating or modifying?
      const hasModel = !!code.trim();
      const isNewObject = NEW_OBJECT_RE.test(trimmed);
      const kind: "generate" | "modify" = !hasModel || isNewObject || hasImages ? "generate" : "modify";
      // (another object altogether: the comparison on file is not of it)
      if (kind === "generate") setEngineReport(null);
      const genPrompt = trimmed;
      const objectName = trimmed;

      const userId = ++historyIdCounter;
      const asstId = ++historyIdCounter;
      const newMsgs: ChatMessage[] = [
        { id: userId, role: "user" as const, text: trimmed || "(reference image)", images: imagePreviewUrls },
        { id: asstId, role: "assistant" as const, text: "", status: "pending" as const, kind },
      ];
      setMessages((prev) => [...prev, ...newMsgs]);

      setBusy(true);
      setGenFailed(false);
      setError(null);
      setGenStatus(null);

      const finish = (patch: Partial<ChatMessage>) =>
        setMessages((prev) => prev.map((m) => (m.id === asstId ? { ...m, ...patch } : m)));

      try {
        let res: GenerateResponse;
        if (kind === "generate") {
          setParamDefs([]);
          setParamValues({});
          setSelectedPartName(null);
          engineRef.current = null;
          res = await generateCode(`${typeInstruction(modelTypeRef.current)}\n\n${genPrompt}`, setGenStatus, images);
          setPrompt(genPrompt);
        } else {
          res = await modifyCode(code, `${typeInstruction(modelTypeRef.current)}\n\n${genPrompt}`, setGenStatus, codeLanguage);
        }
        setGenStatus(null);
        const lang = res.codeLanguage ?? "dsl";
        setCodeLanguage(lang);
        // Suppress the 1500ms auto-preview for Python — it can't run locally.
        if (lang === "python") suppressPreviewRef.current = true;
        setCode(res.code);

        // CadQuery path: render STEP directly via the kernel's STEP importer.
        if (res.stepData && kernel instanceof OpenCascadeKernel) {
          await kernel.init();
          const bytes = Uint8Array.from(atob(res.stepData), (c) => c.charCodeAt(0));
          const faithful = kernel.importStepMesh(bytes);

          // Store raw STEP base64 so the Export button can download it directly.
          setRawStepData(res.stepData);
          pristineStepDataRef.current = res.stepData;
          setStepDirectlyEdited(false);

          // Build per-part colorGroup when the Python code defined a PARTS dict.
          // Colors are semantic — based on what the part actually is, not a rainbow array.
          const getPartColor = (name: string, idx: number): string => {
            const n = name.toLowerCase().replace(/[-_ ]/g, "");
            // ── Rubber / tyres ────────────────────────────────────────────
            if (/tyre|tire|rubber/.test(n)) return "#111111";
            // ── Wheels / rims ─────────────────────────────────────────────
            if (/wheel|rim/.test(n)) return "#2a2a2a";
            // ── Bicycle frame tubes ───────────────────────────────────────
            if (/frame|chassis|chasis|spar|strut|truss|mainfr/.test(n)) return "#4a5568";
            if (/downtube|toptube|seattube|headtube|chainstay|seatstay/.test(n)) return "#4a5568";
            // ── Fork ──────────────────────────────────────────────────────
            if (/fork/.test(n)) return "#5a6578";
            // ── Seat / saddle ─────────────────────────────────────────────
            if (/seat|saddle|cushion|upholster/.test(n)) return "#3b1a0a";
            if (/seatpost|seatrod|seatpillar/.test(n)) return "#4a5568";
            // ── Handlebar ────────────────────────────────────────────────
            if (/handlebar|handle/.test(n)) return "#374151";
            // ── Belt / conveyor ───────────────────────────────────────────
            if (/beltsurface|conveyorbelt/.test(n)) return "#1c1208";
            if (/belt|conveyor/.test(n)) return "#5c3d1e";
            // ── Rollers / drums ───────────────────────────────────────────
            if (/roller|drum|pulley/.test(n)) return "#475569";
            // ── Screens / displays ────────────────────────────────────────
            if (/screen|display|monitor/.test(n)) return "#0f172a";
            // ── Hoppers / tanks / bins ────────────────────────────────────
            if (/hopper|bin|reservoir|funnel/.test(n)) return "#94a3b8";
            // ── Robotic arm — ORDER MATTERS: most-specific first ──────────
            // Base platform (very dark, heavy)
            if (/robotbase|armbase/.test(n)) return "#0f172a";
            if (/^base$/.test(n)) return "#111827";
            // Waist / first rotating body
            if (/waist/.test(n)) return "#1e293b";
            // Joints / flanges between links (slightly lighter = visible contrast)
            if (/joint|flange|disk|disc/.test(n)) return "#475569";
            // Shoulder
            if (/shoulder/.test(n)) return "#334155";
            // Upper arm / forearm / elbow links
            if (/upperarm|forearm|elbow/.test(n)) return "#3d5a73";
            // Wrist assembly
            if (/wrist/.test(n)) return "#2d3a4a";
            // Generic arm links
            if (/^link\d|link/.test(n)) return "#4e6779";
            // Gripper / jaw / finger / claw → orange (industrial)
            if (/jaw|finger|claw|gripper|endeffector|eef|tool/.test(n)) return "#b45309";
            // ── Motorcycle-specific ───────────────────────────────────────
            if (/fueltank/.test(n)) return "#1a1a2e";
            if (/fairing|cowling/.test(n)) return "#1e3a5f";
            if (/swingarm|swingarm/.test(n)) return "#374151";
            if (/fender|mudguard/.test(n)) return "#1e293b";
            if (/footpeg|footrest|peg/.test(n)) return "#4b5563";
            // ── F1 car ────────────────────────────────────────────────────
            if (/halo/.test(n)) return "#1e293b";
            if (/sidepod/.test(n)) return "#1e3a5f";
            if (/wing|diffuser/.test(n)) return "#0f172a";
            if (/floor/.test(n)) return "#374151";
            // ── General structural ────────────────────────────────────────
            if (/leg|stand|foot|pedestal|mount/.test(n)) return "#6b7280";
            if (/base|platform/.test(n)) return "#4b5563";
            if (/rail|beam|crossbeam|brace/.test(n)) return "#4b5563";
            if (/cabinet|housing|enclosure|cover|casing/.test(n)) return "#d1d5db";
            // ── Pipes / exhaust ───────────────────────────────────────────
            if (/pipe|duct|exhaust/.test(n)) return "#78716c";
            // ── Motor / engine ────────────────────────────────────────────
            if (/motor|engine|pump|actuator/.test(n)) return "#1e293b";
            // ── Panels / controls ─────────────────────────────────────────
            if (/panel|controlpanel|controlbox/.test(n)) return "#c4b5a0";
            // ── Springs / shocks ──────────────────────────────────────────
            if (/spring|shock|suspension/.test(n)) return "#6366f1";
            // ── Body / hull ───────────────────────────────────────────────
            if (/body|torso|fuselage|hull/.test(n)) return "#6b7280";
            // ── Drivetrain ────────────────────────────────────────────────
            if (/crank|pedal|chain|drivetrain|gear/.test(n)) return "#374151";
            // ── Dispenser / sauce ─────────────────────────────────────────
            if (/dispenser|nozzle|spray|sauce/.test(n)) return "#94a3b8";
            // ── Food ──────────────────────────────────────────────────────
            if (/pizza|topping|dough/.test(n)) return "#c2855a";
            // ── Grip / pad (non-handlebar) ────────────────────────────────
            if (/grip|pad/.test(n)) return "#374151";
            // ── Fallback: varied muted industrial palette ─────────────────
            const FALLBACK = ["#4e6779","#334155","#475569","#374151","#64748b","#2d3a4a","#4b5563","#6b7280"];
            return FALLBACK[idx % FALLBACK.length]!;
          };
          const partEntries = res.parts ? Object.entries(res.parts) : [];
          let cqColorGroup: THREE.Group | null = null;
          if (partEntries.length > 1) {
            const group = new THREE.Group();
            for (let pi = 0; pi < partEntries.length; pi++) {
              const [partName, partB64] = partEntries[pi]!;
              try {
                const pb = Uint8Array.from(atob(partB64), (c) => c.charCodeAt(0));
                const pr = kernel.importStepMesh(pb);
                const hex = getPartColor(partName, pi);
                (pr.mesh.material as THREE.MeshStandardMaterial).color.set(hex);
                pr.mesh.userData.partIndex = pi;
                pr.mesh.userData.partName = partName;
                pr.mesh.userData.partHex = hex;
                group.add(pr.mesh);
              } catch (pe) {
                console.warn(`[cq-parts] "${partName}" failed:`, pe);
              }
            }
            if (group.children.length > 1) cqColorGroup = group;
          }

          if (prevMesh.current) prevMesh.current.geometry.dispose();
          if (cqColorGroup) {
            prevMesh.current = null;
            setMesh(null);
            setColorGroup(cqColorGroup);
          } else {
            prevMesh.current = faithful.mesh;
            setMesh(faithful.mesh);
            setColorGroup(null);
          }
          setTopologyMap(faithful.topologyMap);
          setLastNode(null); setLastMultiBody(null);
          setEdits(IDENTITY_EDITS); setModelKey((k) => k + 1);
          skipEditRenderRef.current = true;
          setParamDefs([]); setFeatureSteps([]); setFallbackInfo(null);
          const tris = faithful.mesh.geometry.index
            ? faithful.mesh.geometry.index.count / 3
            : (faithful.mesh.geometry.attributes.position?.count ?? 0) / 3;
          if (res.warning) setError(res.warning);
          finish({ text: buildReply(kind, objectName, res, Math.round(tris)), status: res.warning ? "error" : "done" });
        } else if (res.codeLanguage === "python") {
          // CadQuery code but execution failed (no stepData).
          setParamDefs([]); setFeatureSteps([]); setFallbackInfo(null);
          const msg = res.warning ?? "CadQuery execution failed. Check the Code tab for the Python.";
          setError(msg);
          finish({ text: `⚠ ${msg}`, status: "error" });
        } else {
          // Legacy DSL path.
          engineRef.current = new RegenEngine();
          const result = engineRef.current.run(res.code, {});
          const tris = await applyResult(result, res);
          if (res.warning) setError(res.warning);
          finish({ text: buildReply(kind, objectName, res, tris), status: res.warning ? "error" : "done" });
        }
      } catch (e) {
        const msg = (e as Error).message;
        setGenFailed(true);
        setError(msg);
        setGenStatus(null);
        finish({ text: `✗ ${msg}`, status: "error" });
      } finally {
        setBusy(false);
      }
    },
    [busy, kernelReady, code, applyResult, chatEngine, chatEffort],
  );

  const onEditPart = useCallback((partName: string) => {
    setPendingEditPart(`Modify the ${partName} part: `);
    setSelectedPartName(null); // dismiss overlay once editing starts
  }, []);

  /* ─── Direct-manipulation edits (resize / move / attach / delete) ───────── */

  // Resize the whole model. factor is the absolute scale (1 = original).
  const onScaleModel = useCallback((factor: number) => {
    setEdits((e) => ({ ...e, scale: Math.min(20, Math.max(0.05, factor)) }));
  }, []);

  // Commit a move-gizmo drag: accumulate the world-space delta onto the part.
  const onMovePart = useCallback((partName: string, delta: Vec3) => {
    if (delta[0] === 0 && delta[1] === 0 && delta[2] === 0) return;
    setEdits((e) => {
      const cur = e.offsets[partName] ?? [0, 0, 0];
      return {
        ...e,
        offsets: { ...e.offsets, [partName]: [cur[0] + delta[0], cur[1] + delta[1], cur[2] + delta[2]] },
      };
    });
  }, []);

  // Remove a part. The displayed mesh is dropped DIRECTLY for instant feedback
  // (a removal needs no new geometry — going through the parametric rebuild
  // re-runs the whole OCCT boolean tree, tens of seconds on a complex model;
  // same reasoning as onColorPart). The edit is still stored so export and any
  // future geometry rebuild stay consistent.
  const onDeletePart = useCallback((partName: string) => {
    if (colorGroup) {
      const removed: THREE.Mesh[] = [];
      const kept: THREE.Object3D[] = [];
      for (const c of colorGroup.children.slice()) {
        if (c instanceof THREE.Mesh && c.userData.partName === partName) removed.push(c);
        else kept.push(c);
      }
      if (removed.length > 0) {
        // Reindex so partIndex stays contiguous — the Viewer's parts list is
        // built positionally from partIndex, and a gap would leave a hole in
        // its array (same contiguous layout a full rebuild would produce).
        const group = new THREE.Group();
        let idx = 0;
        for (const c of kept) {
          if (c instanceof THREE.Mesh && typeof c.userData.partIndex === "number") c.userData.partIndex = idx++;
          group.add(c);
        }
        setColorGroup(group);
        // Defer dispose until after the swapped-in group has rendered.
        requestAnimationFrame(() => requestAnimationFrame(() => {
          removed.forEach((m) => m.geometry.dispose());
        }));
        if (scaleAppliesDirectly) {
          setStepDirectlyEdited(true);
        } else {
          // Parametric: the visual removal already happened — skip the
          // immediate full rebuild that storing the edit would otherwise
          // trigger.
          skipEditRenderRef.current = true;
        }
      }
    }
    // ALWAYS record the deletion — direct/parts models used to return early
    // here, so exports (which filter part files by edits.deleted) still
    // contained every deleted part.
    setEdits((e) => (e.deleted.includes(partName) ? e : { ...e, deleted: [...e.deleted, partName] }));
    setSelectedPartName(null);
  }, [colorGroup, scaleAppliesDirectly]);

  // Merge two parts into one. Folds into an existing attach group if either part
  // is already grouped, so chained attaches keep building a single body.
  const onAttachParts = useCallback((a: string, b: string) => {
    if (!a || !b || a === b) return;
    setEdits((e) => {
      const groups = e.attach.map((g) => [...g]);
      const gi = groups.findIndex((g) => g.includes(a) || g.includes(b));
      if (gi >= 0) {
        if (!groups[gi]!.includes(a)) groups[gi]!.push(a);
        if (!groups[gi]!.includes(b)) groups[gi]!.push(b);
      } else {
        groups.push([a, b]);
      }
      return { ...e, attach: groups };
    });
  }, []);

  // Set a part's own in-place scale factor (absolute, not a delta — mirrors onScaleModel).
  const onScalePart = useCallback((partName: string, factor: number) => {
    setEdits((e) => ({
      ...e,
      partScale: { ...e.partScale, [partName]: Math.min(20, Math.max(0.05, factor)) },
    }));
  }, []);

  // Commit a rotate-gizmo drag: accumulate the delta rotation (degrees) onto the part.
  const onRotatePart = useCallback((partName: string, delta: Vec3) => {
    if (delta[0] === 0 && delta[1] === 0 && delta[2] === 0) return;
    setEdits((e) => {
      const cur = e.rotations[partName] ?? [0, 0, 0];
      return {
        ...e,
        rotations: { ...e.rotations, [partName]: [cur[0] + delta[0], cur[1] + delta[1], cur[2] + delta[2]] },
      };
    });
  }, []);

  // Recolor one part. The displayed mesh is recolored DIRECTLY (a color is
  // just a material — going through the parametric rebuild would re-run the
  // whole OCCT boolean tree, tens of seconds on a complex model, for a change
  // that needs none of it). For parametric models the override is ALSO stored
  // in edits.colors so applyModelEdits bakes it into any future rebuild and
  // into STEP/STL export; skipEditRenderRef suppresses the immediate rebuild
  // that storing it would otherwise trigger.
  const onColorPart = useCallback((partName: string, hex: string) => {
    const recolor = (m: THREE.Mesh) => {
      // Clone first: color-group meshes may share a material instance, and
      // mutating a shared one would recolor every part at once.
      const mat = (m.material as THREE.Material).clone() as THREE.MeshStandardMaterial;
      mat.color.set(hex);
      m.material = mat;
      m.userData.partHex = hex;
    };

    // A model with no separable parts recolors as ONE object: every visible mesh
    // takes the color, whatever color() label the DSL happened to give it.
    const wholeModel = partName === SINGLE_BODY_PART_NAME;

    if (colorGroup) {
      let found = false;
      colorGroup.traverse((o) => {
        if (o instanceof THREE.Mesh && (wholeModel || o.userData.partName === partName)) { recolor(o); found = true; }
      });
      if (found) {
        // New Group identity so the Viewer re-derives its parts list (dots)
        // and the demand-frameloop canvas repaints — same pattern as
        // onDuplicatePart's direct path.
        const group = new THREE.Group();
        colorGroup.children.slice().forEach((c) => group.add(c));
        setColorGroup(group);
      }
      if (scaleAppliesDirectly) {
        setStepDirectlyEdited(true);
      } else {
        skipEditRenderRef.current = true;
        setEdits((e) => ({ ...e, colors: { ...e.colors, [partName]: hex } }));
      }
      return;
    }

    if (mesh && scaleAppliesDirectly) {
      recolor(mesh);
      setStepDirectlyEdited(true);
      return;
    }

    // Single-body parametric model (no per-part meshes): store the override
    // and let the normal edit-driven rebuild repaint it.
    setEdits((e) => ({ ...e, colors: { ...e.colors, [partName]: hex } }));
  }, [scaleAppliesDirectly, colorGroup, mesh]);

  // Duplicate an existing part as a new, offset copy. CadQuery/STEP models
  // (scaleAppliesDirectly) have no CadNode to append a duplicates entry onto,
  // so those clone the actual THREE.Mesh directly instead of touching `edits`.
  const onDuplicatePart = useCallback((sourceName: string) => {
    if (scaleAppliesDirectly) {
      if (colorGroup) {
        let source: THREE.Mesh | null = null;
        colorGroup.traverse((o) => {
          if (o instanceof THREE.Mesh && o.userData.partName === sourceName) source = o;
        });
        if (!source) return;
        const src = source as THREE.Mesh;
        const existingNames = new Set<string>();
        colorGroup.traverse((o) => {
          if (o instanceof THREE.Mesh && o.userData.partName) existingNames.add(o.userData.partName as string);
        });
        let n = 1;
        let name = `${sourceName} copy`;
        while (existingNames.has(name)) { n += 1; name = `${sourceName} copy ${n}`; }
        const dup = src.clone();
        dup.material = (src.material as THREE.Material).clone();
        dup.position.copy(src.position).add(duplicateOffsetFor(src));
        const newIndex = colorGroup.children.length;
        dup.userData = { ...src.userData, partIndex: newIndex, partName: name };
        const group = new THREE.Group();
        colorGroup.children.slice().forEach((c) => group.add(c));
        group.add(dup);
        setColorGroup(group);
        setStepDirectlyEdited(true);
        return;
      }
      if (mesh) {
        const hex = `#${(mesh.material as THREE.MeshStandardMaterial).color?.getHexString?.() ?? "888888"}`;
        mesh.userData.partIndex = 0;
        mesh.userData.partName = "Part 1";
        mesh.userData.partHex = hex;
        const dup = mesh.clone();
        dup.material = (mesh.material as THREE.Material).clone();
        dup.position.copy(mesh.position).add(duplicateOffsetFor(mesh));
        dup.userData = { partIndex: 1, partName: "Part 1 copy", partHex: hex };
        const group = new THREE.Group();
        group.add(mesh);
        group.add(dup);
        setMesh(null);
        setColorGroup(group);
        setStepDirectlyEdited(true);
      }
      return;
    }
    setEdits((e) => {
      const existingNames = new Set([
        ...modelParts(lastNode, lastMultiBody)?.map((p) => p.name) ?? [],
        ...e.duplicates.map((d) => d.name),
      ]);
      let n = 1;
      let name = `${sourceName} copy`;
      while (existingNames.has(name)) { n += 1; name = `${sourceName} copy ${n}`; }
      return { ...e, duplicates: [...e.duplicates, { source: sourceName, name, offset: [20, 20, 0] }] };
    });
  }, [scaleAppliesDirectly, colorGroup, mesh, lastNode, lastMultiBody]);

  // Duplicate the WHOLE model — every current part, offset together as one
  // unit — as opposed to onDuplicatePart, which copies a single named part.
  // Distinct button in the UI so "duplicate this one piece" vs "duplicate
  // everything" is the user's explicit choice, not inferred from selection.
  const onDuplicateModel = useCallback(() => {
    if (scaleAppliesDirectly) {
      if (colorGroup) {
        const existingNames = new Set<string>();
        colorGroup.traverse((o) => {
          if (o instanceof THREE.Mesh && o.userData.partName) existingNames.add(o.userData.partName as string);
        });
        const sources = colorGroup.children.filter(
          (c): c is THREE.Mesh => c instanceof THREE.Mesh && typeof c.userData.partIndex === "number",
        );
        let nextIndex = colorGroup.children.length;
        // One offset for the WHOLE assembly's footprint, applied to every part
        // so the copy moves as a single unit clear of the original — not a
        // per-part offset, which would scatter the parts relative to each other.
        const wholeModelOffset = duplicateOffsetFor(colorGroup);
        const clones = sources.map((src) => {
          const baseName = (src.userData.partName as string) || "Part";
          let n = 1;
          let name = `${baseName} copy`;
          while (existingNames.has(name)) { n += 1; name = `${baseName} copy ${n}`; }
          existingNames.add(name);
          const dup = src.clone();
          dup.material = (src.material as THREE.Material).clone();
          dup.position.copy(src.position).add(wholeModelOffset);
          dup.userData = { ...src.userData, partIndex: nextIndex++, partName: name };
          return dup;
        });
        const group = new THREE.Group();
        colorGroup.children.slice().forEach((c) => group.add(c));
        clones.forEach((c) => group.add(c));
        setColorGroup(group);
        setStepDirectlyEdited(true);
        return;
      }
      onDuplicatePart(SINGLE_BODY_PART_NAME); // plain mesh — "the model" is the only part there is
      return;
    }
    const currentParts = modelParts(lastNode, lastMultiBody);
    if (!currentParts) {
      onDuplicatePart(SINGLE_BODY_PART_NAME); // indivisible DSL body — same reasoning as above
      return;
    }
    setEdits((e) => {
      const existingNames = new Set([...currentParts.map((p) => p.name), ...e.duplicates.map((d) => d.name)]);
      const newDuplicates = currentParts.map((p) => {
        let n = 1;
        let name = `${p.name} copy`;
        while (existingNames.has(name)) { n += 1; name = `${p.name} copy ${n}`; }
        existingNames.add(name);
        return { source: p.name, name, offset: [20, 20, 0] as Vec3 };
      });
      return { ...e, duplicates: [...e.duplicates, ...newDuplicates] };
    });
  }, [scaleAppliesDirectly, colorGroup, lastNode, lastMultiBody, onDuplicatePart]);

  // Cut a hole into a part at a clicked point, along the snapped axis. For a
  // CadQuery/STEP single body this runs a real OCCT boolean subtract (see
  // addHoleToStep doc comment) instead of appending to `edits.holes`, since
  // there's no CadNode tree for that overlay to apply to. Not yet supported
  // for a STEP multi-part colorGroup — each part's own STEP bytes aren't kept
  // separately, only the whole assembly's — so that case is disabled in the UI.
  const onAddHole = useCallback((
    partName: string, point: [number, number, number], axis: "x" | "y" | "z", diameter: number, depth: number,
  ) => {
    if (scaleAppliesDirectly) {
      if (colorGroup || !rawStepData || !(kernel instanceof OpenCascadeKernel)) return;
      void (async () => {
        setError(null);
        try {
          await kernel.init();
          const bytes = Uint8Array.from(atob(rawStepData), (c) => c.charCodeAt(0));
          const { stepBytes, meshResult } = kernel.addHoleToStep(bytes, point, axis, diameter, depth);
          if (prevMesh.current) prevMesh.current.geometry.dispose();
          prevMesh.current = meshResult.mesh;
          setMesh(meshResult.mesh);
          setTopologyMap(meshResult.topologyMap);
          setRawStepData(bytesToBase64(stepBytes));
          setStepDirectlyEdited(true);
        } catch (e) {
          setError(`Add hole failed: ${(e as Error).message}`);
        }
      })();
      return;
    }
    setEdits((e) => ({ ...e, holes: [...e.holes, { partName, point, axis, diameter, depth }] }));
  }, [scaleAppliesDirectly, colorGroup, rawStepData, kernel]);

  // Separate a single STEP body into independently selectable/movable/rotatable
  // parts, one per top-level solid — turns a plain (non-PARTS-dict) CadQuery/
  // STEP result that happens to contain several disjoint solids into the same
  // colorGroup representation a PARTS-dict result already gets.
  const onSeparateParts = useCallback(async () => {
    if (!rawStepData || colorGroup || !(kernel instanceof OpenCascadeKernel)) return;
    setError(null);
    try {
      await kernel.init();
      const bytes = Uint8Array.from(atob(rawStepData), (c) => c.charCodeAt(0));
      const results = kernel.importStepMeshParts(bytes);
      if (!results) {
        setError("This model is a single solid — nothing to separate into parts.");
        return;
      }
      const group = new THREE.Group();
      results.forEach((r, i) => {
        const hex = ANON_PART_PALETTE[i % ANON_PART_PALETTE.length]!;
        const mat = r.mesh.material as THREE.MeshStandardMaterial;
        mat.color?.set?.(hex);
        r.mesh.userData.partIndex = i;
        r.mesh.userData.partName = `Part ${i + 1}`;
        r.mesh.userData.partHex = hex;
        group.add(r.mesh);
      });
      if (prevMesh.current) prevMesh.current.geometry.dispose();
      prevMesh.current = null;
      setMesh(null);
      setColorGroup(group);
      setTopologyMap(null);
      setSelectedPartName(null);
      setStepDirectlyEdited(true);
      setModelKey((k) => k + 1);
    } catch (e) {
      setError(`Separate into parts failed: ${(e as Error).message}`);
    }
  }, [rawStepData, colorGroup, kernel]);

  const onResetEdits = useCallback(() => {
    setEdits(IDENTITY_EDITS);
    if (!stepDirectlyEdited) return;
    setStepDirectlyEdited(false); // clear regardless — even if restore below can't run, don't get stuck
    // Parts-assembled model: rebuild the real multi-part model from its part
    // files. Re-importing the pristine COMBINED document instead would
    // collapse everything into one flat merged mesh (uniform color, no named
    // parts) — exactly the broken state Reset used to leave behind.
    if (lastPartsRefRef.current) {
      const { partsRef, exportRef, partsCategory } = lastPartsRefRef.current;
      void renderStepParts(partsRef, exportRef, partsCategory);
      return;
    }
    const pristine = pristineStepDataRef.current;
    if (pristine && kernel instanceof OpenCascadeKernel) {
      void (async () => {
        try {
          await kernel.init();
          const bytes = Uint8Array.from(atob(pristine), (c) => c.charCodeAt(0));
          const faithful = kernel.importStepMesh(bytes);
          if (prevMesh.current) prevMesh.current.geometry.dispose();
          prevMesh.current = faithful.mesh;
          setMesh(faithful.mesh);
          setColorGroup(null);
          setTopologyMap(faithful.topologyMap);
          setRawStepData(pristine);
          setModelKey((k) => k + 1);
        } catch (e) {
          setError(`Reset failed: ${(e as Error).message}`);
        }
      })();
    }
  }, [stepDirectlyEdited, kernel, renderStepParts]);

  const modelEdited = useMemo(() => hasEdits(edits) || stepDirectlyEdited, [edits, stepDirectlyEdited]);

  // Params for the selected part — re-computed on every code change.
  const partParams = useMemo(
    () => (selectedPartName && code ? extractPartParams(code, selectedPartName) : []),
    [code, selectedPartName],
  );

  const onPartParamChange = useCallback(
    (param: PartParam, newValue: number) => {
      const newCode = applyParamEdit(code, param.charStart, param.charEnd, newValue);
      setCode(newCode);
      void renderCode(newCode);
    },
    [code, renderCode],
  );

  // Launch the evaluate worker once on mount. It loads OCCT WASM off the main
  // thread and signals "ready" when done. kernelReady gates all renders.
  //
  // Auto-recovers on crash: previously, w.onerror just showed an error toast
  // and left the dead worker in place forever — kernelReady only ever gets
  // set true by a "ready" message, which a crashed worker can never send
  // again, so the whole app was permanently stuck on "Loading kernel…" until
  // a full page refresh. Now it respawns a fresh worker (up to 3 attempts)
  // instead.
  useEffect(() => {
    let cancelled = false;
    let currentWorker: Worker | null = null;
    let retryCount = 0;
    const MAX_RETRIES = 3;

    const spawn = () => {
      const w = new Worker(
        new URL("./cad/kernel/occt/evaluate.worker.ts", import.meta.url),
        { type: "module" },
      );
      currentWorker = w;
      evaluateWorkerRef.current = w;
      sentSolidsRef.current = new Set();          // (a new worker has been handed nothing yet)

      w.onmessage = (e: MessageEvent) => {
        const msg = e.data as { type: string; id?: number; geomData?: GeomData; message?: string; done?: number; total?: number };
        if (msg.type === "ready") { setKernelReady(true); retryCount = 0; return; }
        // Only the LATEST evaluate drives the bar — a superseded build still
        // draining its parts would otherwise drag the number backwards.
        if (msg.type === "progress" && msg.id === latestEvalIdRef.current) {
          const total = msg.total ?? 0;
          setBuildPct(total > 0 ? Math.min(100, Math.round(((msg.done ?? 0) / total) * 100)) : null);
          return;
        }
        if ((msg.type === "result" || msg.type === "empty") && msg.id !== undefined) {
          const p = pendingEvalRef.current.get(msg.id);
          if (p) { pendingEvalRef.current.delete(msg.id); p.resolve(msg.geomData ?? null); }
        }
        if (msg.type === "error" && msg.id !== undefined) {
          const p = pendingEvalRef.current.get(msg.id);
          if (p) { pendingEvalRef.current.delete(msg.id); p.reject(new Error(msg.message ?? "Eval error")); }
        }
      };
      w.onerror = (ev) => {
        const msg = ev.message ?? "Worker crashed";
        for (const [, p] of pendingEvalRef.current) p.reject(new Error(msg));
        pendingEvalRef.current.clear();
        setKernelReady(false);
        if (cancelled) return;
        w.terminate();
        if (retryCount < MAX_RETRIES) {
          retryCount++;
          setError(`Kernel error: ${msg} — restarting (attempt ${retryCount}/${MAX_RETRIES})…`);
          setTimeout(() => { if (!cancelled) spawn(); }, 500);
        } else {
          setError(`Kernel error: ${msg} — restart failed after ${MAX_RETRIES} attempts. Please refresh the page.`);
        }
      };

      w.postMessage({ type: "warmup" });
    };

    spawn();

    return () => {
      cancelled = true;
      currentWorker?.terminate();
      evaluateWorkerRef.current = null;
      for (const [, p] of pendingEvalRef.current) p.reject(new Error("Worker terminated"));
      pendingEvalRef.current.clear();
    };
  }, []);

  // Keep latest renderCode / kernelReady in refs so the SSE handler can use them
  // WITHOUT re-creating the EventSource (which would drop pushes mid-reconnect).
  const renderCodeRef = useRef(renderCode);
  useEffect(() => { renderCodeRef.current = renderCode; }, [renderCode]);
  const renderStepDataRef = useRef(renderStepData);
  useEffect(() => { renderStepDataRef.current = renderStepData; }, [renderStepData]);
  const renderStepPartsRef = useRef(renderStepParts);
  useEffect(() => { renderStepPartsRef.current = renderStepParts; }, [renderStepParts]);
  const kernelReadyRef = useRef(kernelReady);
  useEffect(() => { kernelReadyRef.current = kernelReady; }, [kernelReady]);
  const pendingPreviewStepDataRef = useRef<string | null>(null);
  const pendingPreviewPartsRef = useRef<{ partsRef: string[]; exportRef?: string; partsCategory?: string } | null>(null);
  /** How the current parts-model was assembled — lets Reset rebuild it exactly. */
  const lastPartsRefRef = useRef<{ partsRef: string[]; exportRef?: string; partsCategory?: string } | null>(null);
  // Set on every incoming preview push — a payload has ARRIVED and the kernel
  // is now building it.
  const previewArrivedRef = useRef(false);
  // Set when that build actually FINISHES and the model is on screen. The chat
  // bubble waits for this one, not for `previewArrivedRef`: a payload arrives
  // in milliseconds but a 270-part assembly takes many seconds to build, so
  // completing on arrival printed "✓ Model created." over the PREVIOUS model
  // while "Building geometry…" was still running.
  const previewRenderedRef = useRef(false);

  // Shared handler for an incoming preview payload, whichever channel it
  // arrived through (live SSE push, or a mount-time catch-up fetch for a
  // push that happened before this tab connected). Stable across renders —
  // reads only refs — so it's safe to use from an effect with `[]` deps.
  const applyPreviewPayload = useCallback(
    (payload: { dsl?: string; stepData?: string; partsRef?: string[]; exportRef?: string; partsCategory?: string }) => {
      const { dsl, stepData, partsRef, exportRef, partsCategory } = payload;
      if (dsl || stepData || partsRef?.length) {
        previewArrivedRef.current = true;
        previewRenderedRef.current = false;
      }
      // `finally`, not `then`: a build that fails must still release the chat
      // bubble, or it would spin until the timeout on a bad model.
      const markRendered = () => { previewRenderedRef.current = true; };
      if (partsRef?.length) {
        suppressPreviewRef.current = true;
        setCode("# Real reference part geometry — imported from extracted part files, not generated.");
        setCodeLanguage("python");
        if (kernelReadyRef.current) {
          void renderStepPartsRef.current(partsRef, exportRef, partsCategory).finally(markRendered);
        } else {
          pendingPreviewPartsRef.current = { partsRef, exportRef, partsCategory };
        }
        return;
      }
      if (stepData) {
        suppressPreviewRef.current = true;
        setCode("# Verified reference geometry — imported directly, not generated.");
        setCodeLanguage("python");
        if (kernelReadyRef.current) {
          // A 2D → 3D result that arrives as a STEP is read into an editable script, like an import.
          void renderStepDataRef.current(stepData, "ARC model").finally(markRendered);
        } else {
          pendingPreviewStepDataRef.current = stepData;
        }
        return;
      }
      if (!dsl) return;
      suppressPreviewRef.current = true;
      // (the model is a script again — a STEP imported earlier is no longer what is on screen)
      setImportedStep(null);
      setCodeLanguage("dsl");
      setCode(dsl);
      engineRef.current = new RegenEngine();
      if (kernelReadyRef.current) {
        // skipSelectionMesh: a live push is "show me this model", and the
        // invisible merged solid built for exact edge/face picking is an N-way
        // union that roughly DOUBLES the build (18 parts: 3.3s alone, 6.9s with
        // it — see MERGE_PART_LIMIT in cad/evaluate.ts). It is already skipped
        // automatically above 48 parts, so the app runs without it every day on
        // big assemblies. Parts, the parts tree, colours and every cdoorN
        // interaction are unaffected; press Run in the Code panel to rebuild
        // with topology picking when you actually need it.
        void renderCodeRef.current(dsl, undefined, undefined, true).finally(markRendered);
      } else {
        // Kernel not ready yet — queue it; the flush effect renders it.
        pendingPreviewRef.current = dsl;
      }
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Safety net for the build overlay: a model is on screen and NOTHING is being
  // evaluated, so by definition nothing is building. The flag is deliberately
  // left set when a build is superseded (the newer one owns it), and every path
  // that could drop it on the floor leaves the overlay stuck over a finished
  // model. This states the invariant once instead of guarding each path.
  useEffect(() => {
    if (!building) return;
    if (!mesh && !colorGroup) return;
    if (pendingEvalRef.current.size > 0) return;
    setBuilding(false);
    setBuildPct(null);
  }, [building, mesh, colorGroup]);

  // A refresh abandons whatever the engine was doing FOR THE PAGE THAT JUST
  // WENT AWAY. The thread and the viewport start empty, so a run that kept
  // going would push a model into a page that never asked for it — which is
  // what made a "clean" reload fill itself back in a few seconds later.
  // Runs once per mount, before the preview stream is subscribed.
  //
  // Keyed on performance.timeOrigin, which is fixed for a page load and changes
  // only when the page is actually (re)loaded. A dev hot reload re-runs this
  // module and remounts the tree WITHOUT a new navigation, and a StrictMode
  // double-mount does the same — either would otherwise cancel a build the user
  // had just asked for. Editing a source file must never kill their request.
  useEffect(() => {
    const KEY = "bnc-arc-cancelled-for-load";
    const loadId = String(Math.round(performance.timeOrigin));
    try {
      if (sessionStorage.getItem(KEY) === loadId) return;
      sessionStorage.setItem(KEY, loadId);
    } catch {
      // Private mode / storage blocked: fall back to cancelling once per mount,
      // which is still right for a real reload.
    }
    void cancelMcpRequests("Cancelled — the browser was refreshed.");
  }, []);

  // Mirror the engine's own state into the chat. Same heartbeat the ARC badge
  // polls, so the two can never disagree.
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      const w = await getWorkerStatus();
      if (!alive) return;
      // `delivered` = the model is already on screen and the run is only
      // persisting reference files. That is backend work: reporting it left a
      // finished model captioned "ARC is saving this model…", and the chat
      // still saying "ARC is creating…" under a "Model created." bubble.
      if (!w?.busy || !w.current || w.current.delivered) {
        setEngineActivity(null);
        setEnginePhaseNow("creating");
        enginePhaseRef.current = "creating";
        return;
      }
      const what = w.current.prompt ? `“${w.current.prompt}”` : `request #${w.current.id}`;
      // (`w` here is the worker status, not the engine word — hence the call.)
      setEngineActivity(`${engineWord(chatEngine)} is creating ${what}…`);
      const phase = enginePhase(w.current.activity);
      setEnginePhaseNow(phase);
      enginePhaseRef.current = phase;
    };
    void poll();
    // 8 s, matching the ARC badge. Polling faster over a multi-hour session
    // piles up TIME_WAIT sockets through the Vite proxy (one per request) and
    // eventually exhausts the ephemeral port range — the reason the badge was
    // slowed from 2.5 s. A build takes minutes, so 8 s is plenty.
    const id = setInterval(poll, 8000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  // MCP live-preview — subscribe to backend SSE and render incoming DSL (or,
  // for a curated reference file, real STEP bytes) instantly.
  //
  // HARD RECONNECT on error: the browser's native EventSource retry can give
  // up permanently after a backend restart (the tab then keeps sending chat
  // prompts fine while every push lands with clients: 0 — observed 2026-08-19,
  // where only a manual reload revived the stream). On error the source is
  // torn down and recreated after a short backoff, forever, so a backend
  // restart can never strand an open tab again.
  //
  // HEARTBEAT: a stream can also die WITHOUT an error event. On 2026-10-09 an
  // open tab sat for three days with its EventSource "open" while the backend
  // counted no client at all — the model sent to it never arrived, and with no
  // model on screen Export and Report stayed greyed out. The backend now writes
  // {"type":"ping"} every 15 s; a stream that has been silent for 45 s is dead,
  // whatever it claims, and is replaced.
  useEffect(() => {
    let es: EventSource | null = null;
    let retryTimer: number | null = null;
    let disposed = false;
    let lastBeat = Date.now();
    const connect = () => {
      if (disposed) return;
      lastBeat = Date.now();
      es = new EventSource("/api/preview/stream");
      es.onmessage = (e) => {
        lastBeat = Date.now();
        try {
          const parsed = JSON.parse(e.data as string) as { type: string; dsl?: string; stepData?: string; partsRef?: string[]; exportRef?: string; partsCategory?: string; target?: DimsTarget | null; report?: DrawingCheck; requestId?: string };
          // The engine's reference numbers for the model on screen (sent after its push).
          if (parsed.type === "target") { setDimsTarget(parsed.target ?? null); return; }
          if (parsed.type !== "preview") return;
          // A new model: the reference numbers belonged to the previous one — and so did its name.
          setDimsTarget(null);
          setModelTitle(null);
          // (a model that no engine run pushed — a stored one, shown from elsewhere — was not built from
          // the drawing this session last used: that drawing is not its drawing)
          if (!parsed.requestId) { lastDrawingRef.current = null; setLastDrawingName(null); }
          // So did the comparison with its drawing. This model's own comes with it: the one the
          // engine's 2D → 3D run wrote before pushing, or the one kept with a stored model.
          setEngineReport(parsed.report && parsed.dsl
            ? {
                check: parsed.report, kind: parsed.requestId ? "build" : "stored", at: Date.now(), dsl: parsed.dsl,
                paramsThen: {}, drawing: (parsed.requestId ? reportDrawing(lastDrawingRef.current) : null) ?? storedDrawing(parsed.report),
              }
            : null);
          applyPreviewPayload(parsed);
        } catch { /* ignore malformed events */ }
      };
      es.onerror = () => {
        es?.close();
        es = null;
        if (!disposed && retryTimer === null) {
          retryTimer = window.setTimeout(() => { retryTimer = null; connect(); }, 3000);
        }
      };
    };
    connect();
    const revive = () => {
      if (disposed || Date.now() - lastBeat < 45_000) return;
      es?.close();
      es = null;
      if (retryTimer !== null) { window.clearTimeout(retryTimer); retryTimer = null; }
      connect();
    };
    const watchdog = window.setInterval(revive, 10_000);
    // (a tab coming back to the front checks at once: its timers ran slowly while it was hidden)
    const onVisible = () => { if (document.visibilityState === "visible") revive(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      window.clearInterval(watchdog);
      document.removeEventListener("visibilitychange", onVisible);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      es?.close();
    };
  }, [applyPreviewPayload]);

  // A refresh starts CLEAN — no mount-time catch-up of the last pushed model.
  //
  // This used to fetch /api/preview/latest on mount so that a push made while
  // the tab was closed (clients: 0) wasn't lost. That also meant a reload
  // silently restored the previous model and re-ran a full rebuild, so there
  // was no way to get back to an empty viewport without restarting the
  // backend. Reload is now the reliable way to clear everything.
  //
  // Live pushes to an OPEN tab still arrive over the SSE stream above; only
  // the replay-on-load behaviour is gone. To re-render the last model after a
  // refresh, push it again (or press Run in the Code panel).

  // Flush any queued MCP preview DSL/stepData/parts once the OCCT kernel finishes loading.
  // Each path marks the render complete, same as the live-push path above, so a
  // model queued while the kernel was still loading also releases the chat
  // bubble only once it is actually on screen.
  useEffect(() => {
    if (!kernelReady) return;
    const markRendered = () => { previewRenderedRef.current = true; };
    if (pendingPreviewPartsRef.current) {
      const pending = pendingPreviewPartsRef.current;
      pendingPreviewPartsRef.current = null;
      void renderStepParts(pending.partsRef, pending.exportRef, pending.partsCategory).finally(markRendered);
      return;
    }
    if (pendingPreviewStepDataRef.current) {
      const stepData = pendingPreviewStepDataRef.current;
      pendingPreviewStepDataRef.current = null;
      void renderStepData(stepData, "ARC model").finally(markRendered);
      return;
    }
    if (!pendingPreviewRef.current) return;
    const dsl = pendingPreviewRef.current;
    pendingPreviewRef.current = null;
    engineRef.current = new RegenEngine();
    // Same fast path as the live push above (skip the merged selection mesh).
    void renderCode(dsl, undefined, undefined, true).finally(markRendered);
  }, [kernelReady, renderCode, renderStepData, renderStepParts]);

  // Live DSL preview — re-render 700ms after the user stops typing in the code editor.
  useEffect(() => {
    // Skip the auto-preview that an import triggers (keeps the faithful mesh).
    if (suppressPreviewRef.current) { suppressPreviewRef.current = false; return; }
    // Only a real edit in the code editor may trigger this. Everything else
    // that sets `code` (a live push, a STEP import, a generated result) renders
    // itself exactly once and must not be rebuilt behind the user's back.
    if (!codeTypedRef.current) return;
    // Only auto-build when the code has a shape primitive the validator accepts —
    // avoids erroring on empty/comment-only code (e.g. a display-only import).
    // Never auto-run CadQuery Python — it requires server-side execution.
    if (!kernelReady || busy || codeLanguage === "python" || !/\b(box|cylinder|sphere|extrude|revolve)\s*\(/.test(code)) return;
    // Skip if this exact code was already built (e.g. busy→false after onSend)
    if (code === lastBuiltCodeRef.current) return;
    const t = setTimeout(() => { codeTypedRef.current = false; void renderCode(code); }, 1500);
    return () => clearTimeout(t);
  }, [code, codeLanguage, kernelReady, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ─── CAD export ──────────────────────────────────────────────────────── */

  // Recent Projects: what the app hands over is also kept there (assigned below, once this
  // render knows the model's name — read at the moment of the download, hence a ref).
  const rememberDownloadRef = useRef<(bytes: Uint8Array, fileName: string) => void>(() => {});

  const triggerDownload = useCallback(
    (bytes: Uint8Array, filename: string, mime: string) => {
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const blob = new Blob([buf], { type: mime });
      const url = URL.createObjectURL(blob);
      const saved = safeDownloadName(filename);
      const a = document.createElement("a");
      a.href = url; a.download = saved; a.click();
      URL.revokeObjectURL(url);
      rememberDownloadRef.current(bytes, saved);
    },
    [],
  );

  // What the object on screen is called: the engine's name for a part it built from a drawing,
  // else the name of the file it came from, else the request that was typed.
  const objectName = (dimsTarget?.name?.trim() || (modelTitle !== null ? modelTitle : prompt)).trim();

  // `prompt` is empty for any model pushed in over MCP rather than typed in the
  // browser, which collapsed the name to ".step" — the browser then saved it as
  // "step" and deduplicated every later export to "step (2)", "step (7)"...
  // safeDownloadName() supplies the fallback and the timestamp.
  const slug = objectName.replace(/\s+/g, "-").toLowerCase();

  // Every model file handed over is listed under Recent Projects: the file, the object's name,
  // a picture of what is on screen, and — for a model built here — its script with the PARAMS
  // values it was exported at, so that it opens again as the model and not as an imported file.
  rememberDownloadRef.current = (bytes, fileName) => {
    if (!/\.(step|stp|stl|fcstd|igs|iges|brep)$/i.test(fileName)) return;   // (a standards file is not an object)
    // Nothing downloaded while a sheet-metal part is unfolded is kept: the list is of objects as made, and
    // its picture would be the flat blank on screen (the user, 2026-10-22).
    if (unfolded) return;
    if (bytes.byteLength > 26 * 1024 * 1024) return;                          // (more than one request carries)
    const root = colorGroup ?? mesh;
    const built = codeLanguage === "dsl" && !!(effective.finalNode || effective.multiBodies) ? lastBuiltCodeRef.current : null;
    const script = built && built.trim() ? bakeParamValues(built, paramValues) : null;
    const name = objectName || null;
    const base64 = bytesToBase64(bytes);
    // (after the click: the picture takes a moment to render, the download does not wait for it)
    window.setTimeout(() => {
      let thumb: string | null = null;
      try { thumb = root ? captureThumbOffscreen(root) : null; } catch { /* listed without a picture */ }
      void recordRecentDownload({ fileName, base64, name, script, thumb }).catch(() => { /* the download itself went through */ });
    }, 0);
  };

  // Parts-assembled models: when parts have been deleted in the viewer, the
  // pre-built combined document still contains them — rebuild the export
  // server-side from only the SURVIVING part files. Returns null when this
  // model isn't parts-assembled or nothing was deleted (caller falls through
  // to its normal path).
  const buildSurvivorExport = useCallback(async (): Promise<Uint8Array | null> => {
    const src = lastPartsRefRef.current;
    if (!src || edits.deleted.length === 0) return null;
    const deleted = new Set(edits.deleted);
    const nameOf = (f: string) => f.replace(/\.(step|stp)$/i, "").replace(/-/g, " ");
    const files = src.partsRef.filter((f) => !deleted.has(nameOf(f)));
    if (files.length === 0) return null;
    const res = await fetch("/api/reference-parts/combine", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ files, category: src.partsCategory }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(err?.error ?? `combine failed (HTTP ${res.status})`);
    }
    return new Uint8Array(await res.arrayBuffer());
  }, [edits.deleted]);

  const onDownloadStep = useCallback(async () => {
    setStepExporting(true); setError(null);
    try {
      const survivors = await buildSurvivorExport();
      if (survivors) {
        triggerDownload(survivors, `${slug}.step`, "application/octet-stream");
        return;
      }
      // CadQuery path: download the STEP that was generated server-side.
      if (rawStepData && !effective.finalNode && !effective.multiBodies) {
        const bytes = Uint8Array.from(atob(rawStepData), (c) => c.charCodeAt(0));
        triggerDownload(bytes, `${slug}.step`, "application/octet-stream");
        return;
      }
      if (!(kernel instanceof OpenCascadeKernel)) return;
      await kernel.init();
      const bytes = effective.multiBodies
        ? kernel.exportStepMultiBody({ bodies: effective.multiBodies })
        : effective.finalNode ? kernel.exportStep(effective.finalNode) : null;
      if (!bytes) return;
      const v = validateExport(bytes, "step");
      if (!v.ok) throw new Error(v.error);
      triggerDownload(bytes, `${slug}.step`, "application/octet-stream");
    } catch (e) { setError(`STEP export failed: ${(e as Error).message}`);
    } finally { setStepExporting(false); }
  }, [rawStepData, effective, kernel, slug, triggerDownload, buildSurvivorExport]);

  const onDownloadStl = useCallback(async () => {
    if (!effective.finalNode || !(kernel instanceof OpenCascadeKernel)) return;
    await kernel.init();
    setStlExporting(true); setError(null);
    try {
      const bytes = kernel.exportStl(effective.finalNode);
      const v = validateExport(bytes, "stl");
      if (!v.ok) throw new Error(v.error);
      triggerDownload(bytes, `${slug}.stl`, "model/stl");
    } catch (e) { setError(`STL export failed: ${(e as Error).message}`);
    } finally { setStlExporting(false); }
  }, [effective, kernel, slug, triggerDownload]);

  const onDownloadBrep = useCallback(async () => {
    if (!effective.finalNode || !(kernel instanceof OpenCascadeKernel)) return;
    await kernel.init();
    setBrepExporting(true); setError(null);
    try {
      const bytes = kernel.exportBrep(effective.finalNode);
      const v = validateExport(bytes, "brep");
      if (!v.ok) throw new Error(v.error);
      triggerDownload(bytes, `${slug}.brep`, "application/octet-stream");
    } catch (e) { setError(`BREP export failed: ${(e as Error).message}`);
    } finally { setBrepExporting(false); }
  }, [effective, kernel, slug, triggerDownload]);

  const onDownloadIges = useCallback(async () => {
    if (!effective.finalNode || !(kernel instanceof OpenCascadeKernel)) return;
    await kernel.init();
    setIgesExporting(true); setError(null);
    try {
      const bytes = kernel.exportIges(effective.finalNode);
      const v = validateExport(bytes, "iges");
      if (!v.ok) throw new Error(v.error);
      triggerDownload(bytes, `${slug}.igs`, "application/octet-stream");
    } catch (e) { setError(`IGES export failed: ${(e as Error).message}`);
    } finally { setIgesExporting(false); }
  }, [effective, kernel, slug, triggerDownload]);

  const onDownloadStp = useCallback(async () => {
    setStpExporting(true); setError(null);
    try {
      const survivors = await buildSurvivorExport();
      if (survivors) {
        triggerDownload(survivors, `${slug}.stp`, "application/octet-stream");
        return;
      }
      if (rawStepData && !effective.finalNode && !effective.multiBodies) {
        const bytes = Uint8Array.from(atob(rawStepData), (c) => c.charCodeAt(0));
        triggerDownload(bytes, `${slug}.stp`, "application/octet-stream");
        return;
      }
      if (!(kernel instanceof OpenCascadeKernel)) return;
      await kernel.init();
      const bytes = effective.multiBodies
        ? kernel.exportStepMultiBody({ bodies: effective.multiBodies })
        : effective.finalNode ? kernel.exportStep(effective.finalNode) : null;
      if (!bytes) return;
      const v = validateExport(bytes, "step");
      if (!v.ok) throw new Error(v.error);
      triggerDownload(bytes, `${slug}.stp`, "application/octet-stream");
    } catch (e) { setError(`STP export failed: ${(e as Error).message}`);
    } finally { setStpExporting(false); }
  }, [rawStepData, effective, kernel, slug, triggerDownload, buildSurvivorExport]);

  const onDownloadFcstd = useCallback(async () => {
    if (!effective.finalNode && !effective.multiBodies) return;
    setFcstdExporting(true); setError(null);
    try {
      // Multi-body models (assembly/body DSL): export each named body separately
      // so FreeCAD shows chassis, keyboard, trackpad… instead of a single Fusion015.
      const result = effective.multiBodies
        ? exportFcstdParametricMultiBody(effective.multiBodies, prompt || slug)
        : exportFcstdParametric(effective.finalNode!, prompt || slug);

      if (!result.supported) {
        // Entirely unsupported (e.g. pure extrude model) — fall back to BREP
        if (kernel instanceof OpenCascadeKernel && effective.finalNode) {
          const bytes = kernel.exportFcstd(effective.finalNode);
          triggerDownload(bytes, `${slug}.FCStd`, "application/zip");
          setError("Exported as read-only geometry (model uses complex features). Edit in ANVIL DRAW 3D.");
        } else {
          setError("This model cannot be exported to FCStd.");
        }
        return;
      }

      triggerDownload(result.bytes, `${slug}.FCStd`, "application/zip");
      // Only surface the warning if it mentions something the user should know about
      if (result.warnings.length > 0) {
        setError(`FCStd exported. Note: ${result.warnings[0]}`);
      }
    } catch (e) { setError(`FCStd export failed: ${(e as Error).message}`);
    } finally { setFcstdExporting(false); }
  }, [effective, kernel, slug, prompt, triggerDownload]);

  /**
   * Parametric FCStd: the backend rebuilds the model in the BNC CAD / FreeCAD
   * kernel as PartDesign bodies of sketch-driven features (Pad, Pocket,
   * Revolution, Groove, Fillet …), constrains every sketch with the kernel's
   * own solver until none has a free degree of freedom, and verifies the result
   * against this model's STEP. A model built here sends its feature tree; an
   * imported STEP is sent as-is and its features are recognised from the solid.
   */
  const onDownloadParametric = useCallback(async () => {
    const hasTree = !!(effective.finalNode || effective.multiBodies);
    if (!hasTree && !rawStepData) return;
    setParametricExporting(true); setError(null);
    try {
      let payload: ParametricPayload;
      // A model that keeps pieces of an imported file as they are has no feature tree for those
      // pieces: its solid is read instead, as the STEP it came from would be.
      const keepsImported = importedKeys([effective.finalNode, effective.multiBodies]).length > 0;
      if (hasTree && keepsImported) {
        if (!(kernel instanceof OpenCascadeKernel)) throw new Error("the geometry kernel is not ready yet");
        await kernel.init();
        await ensureImportedSolids(importedKeys([effective.finalNode, effective.multiBodies]));
        const step = effective.multiBodies
          ? kernel.exportStepMultiBody({ bodies: effective.multiBodies })
          : kernel.exportStep(effective.finalNode!);
        payload = { name: objectName || slug, bodies: null, raws: {}, step: bytesToBase64(step) };
      } else if (hasTree) {
        if (!(kernel instanceof OpenCascadeKernel)) throw new Error("the geometry kernel is not ready yet");
        await kernel.init();
        // Same split the STEP export makes: assembly bodies, else labelled colour parts, else one body.
        const coloured = effective.finalNode ? extractColoredParts(effective.finalNode) : null;
        const bodies = effective.multiBodies
          ? effective.multiBodies.map((b) => ({ name: b.name, color: b.color, node: b.node }))
          : coloured && coloured.length > 1
            ? coloured.map((p, i) => ({ name: p.label ?? `Part${i + 1}`, color: p.hex, node: p.node }))
            : [{ name: slug, node: effective.finalNode! }];
        const built = buildParametricBodies(bodies, (n) => kernel.exportStep(n));
        const step = effective.multiBodies
          ? kernel.exportStepMultiBody({ bodies: effective.multiBodies })
          : kernel.exportStep(effective.finalNode!);
        payload = { name: objectName || slug, bodies: built.bodies, raws: built.raws, step: bytesToBase64(step) };
      } else {
        payload = { name: prompt || slug, bodies: null, raws: {}, step: rawStepData };
      }
      const { bytes, report } = await exportParametricFcstd(payload);
      // Parametric means parametric: a file that holds fixed geometry is not handed over as one.
      const refused = notParametric(report);
      if (refused) { setError(refused); return; }
      triggerDownload(bytes, `${slug}-parametric.FCStd`, "application/zip");
      const note = report.warnings?.length ? ` Note: ${report.warnings[0]}.` : "";
      setError(summariseParametricReport(report) + note);
    } catch (e) { setError(`Parametric export failed: ${(e as Error).message}`);
    } finally { setParametricExporting(false); }
  }, [effective, kernel, rawStepData, slug, prompt, triggerDownload]);

  const onDownloadDrawing = useCallback(() => {
    setError(null);
    // The model's size in model space (Z up, mm), as the Dimensions check measures it.
    const size = computeModelMetrics(mesh) ?? computeModelMetrics(colorGroup);
    const meta = {
      name: prompt || "part",
      bbox: size ? { w: size.w, d: size.d, h: size.h } : null,
      triangleCount: size?.triangleCount,
      // the pages the model's type adds: flat patterns of its sheet-metal parts, the parts list of an assembly
      pages: {
        flats: unfoldable.map((s) => s.flat!),
        formed: shownSheets.filter((s) => !s.unfoldable).map((s) => ({ name: s.name, reason: s.reason ?? "it is formed" })),
        bom: modelType === "assembly" || typeOnScreen === "assembly" ? partsList(colorGroup) : undefined,
      },
    };
    try {
      // Prefer a true vector engineering drawing via OCCT hidden-line removal.
      if (effective.finalNode && kernel instanceof OpenCascadeKernel) {
        try {
          const views = kernel.exportDrawingViews(effective.finalNode);
          if (hasVectorGeometry(views)) {
            exportVectorDrawingPdf(views, meta);
            return;
          }
        } catch {
          // HLR unavailable / failed — fall through to rendered-view fallback.
        }
      }
      // Fallback: rendered raster views.
      const shots = captureRef.current?.() ?? [];
      if (shots.length === 0) {
        setError("Drawing export failed: no model to capture.");
        return;
      }
      exportDrawingPdf(shots, meta);
    } catch (e) {
      setError(`Drawing export failed: ${(e as Error).message}`);
    }
  }, [prompt, mesh, colorGroup, effective, kernel, unfoldable, shownSheets, modelType, typeOnScreen]);

  /** Sheet metal: the flat pattern(s) as a DXF (sheetmetal.ts) — outline, cut-outs, bend lines with their notes. */
  const onDownloadDxf = useCallback(() => {
    setError(null);
    if (!unfoldable.length) {
      setError(shownSheets.length
        ? `DXF: ${shownSheets[0]!.name} cannot be unfolded — ${reasonOnly(shownSheets[0]!.reason) || "it is formed"}.`
        : sheetReading?.class === "none"
          ? `DXF: the part on screen is not sheet metal — ${sheetReading.reason}.`
          : "DXF: there is no sheet-metal part on screen. Make one with Type ▸ Sheet metal.");
      return;
    }
    const dxf = flatPatternsToDxf(unfoldable.map((s) => s.flat!));
    triggerDownload(new TextEncoder().encode(dxf), `${slug || "flat-pattern"}-flat.dxf`, "application/dxf");
  }, [unfoldable, shownSheets, sheetReading, slug, triggerDownload]);

  const onExport = useCallback((format: ExportFormat) => {
    if (format === "step")  void onDownloadStep();
    else if (format === "stp")   void onDownloadStp();
    else if (format === "stl")   void onDownloadStl();
    else if (format === "brep")  void onDownloadBrep();
    else if (format === "iges")  void onDownloadIges();
    else if (format === "fcstd") void onDownloadFcstd();
    else if (format === "parametric") void onDownloadParametric();
    else if (format === "drawing") onDownloadDrawing();
    else if (format === "dxf") onDownloadDxf();
  }, [onDownloadStep, onDownloadStp, onDownloadStl, onDownloadBrep, onDownloadIges, onDownloadFcstd, onDownloadParametric, onDownloadDrawing, onDownloadDxf]);

  /**
   * Evaluate DSL code into geometry using the SAME shared OCCT worker the main
   * viewport uses, but WITHOUT touching any App-level mesh/colorGroup/viewport
   * state — a trial build (the direct fix proves each edit with one, and asks
   * it for the exact box).
   */
  const buildIsolated = useCallback(async (dslCode: string, opts?: { exactBox?: boolean }): Promise<GeomData> => {
    const w = evaluateWorkerRef.current;
    if (!w) throw new Error("Kernel worker not ready.");
    const engine = new RegenEngine();
    const result = engine.run(dslCode, {});
    if (!result.finalNode) throw new Error(result.error ?? "DSL produced no shape.");

    const id = ++_evalIdCounter;
    latestEvalIdRef.current = id;
    for (const [pid, p] of pendingEvalRef.current) {
      if (pid < id) { p.resolve(null); pendingEvalRef.current.delete(pid); }
    }
    const tree = [result.finalNode, result.multiBodies ?? null];
    await ensureImportedSolids(importedKeys(tree));
    w.postMessage({
      type: "eval", id, node: result.finalNode, multiBodies: result.multiBodies ?? null,
      solids: importedSolidsToSend(tree, sentSolidsRef.current),
      // (the solid's box measured on its surfaces: only a build that needs an exact overall size asks)
      ...(opts?.exactBox ? { exactBox: true } : {}),
    });
    const geomData = await new Promise<GeomData | null>((resolve, reject) => {
      pendingEvalRef.current.set(id, { resolve, reject });
    });
    if (!geomData) throw new Error("No geometry produced.");
    return geomData;
  }, []);
  /* ─── STEP import + reconstruction ──────────────────────────────────── */

  const onReconstructStep = useCallback(
    async (file: File) => {
      if (!(kernel instanceof OpenCascadeKernel)) return;
      await kernel.init();
      setReconstructing(true); setError(null);
      setReconstructResult(null); setParamDefs([]); setParamValues({});
      setFeatureSteps([]); setFallbackInfo(null);
      engineRef.current = null;
      lastDrawingRef.current = null; setLastDrawingName(null);
      setEngineReport(null);
      // What is exported from an imported file carries the file's name.
      setModelTitle(nameFromFile(file.name));
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        // Kept as it is for Parametric → Convert imported STEP.
        setImportedStep({ name: file.name, base64: bytesToBase64(bytes) });

        // 1) Show the ACTUAL geometry so the viewport matches the source CAD
        //    (shells, pockets, walls) — not the reverse-engineered guess.
        const faithful = kernel.importStepMesh(bytes);
        if (prevMesh.current) prevMesh.current.geometry.dispose();
        prevMesh.current = faithful.mesh;
        setMesh(faithful.mesh);
        setColorGroup(null);
        setTopologyMap(faithful.topologyMap);
        // Clear the base model + edits and keep the edits effect from rendering
        // over the faithful imported mesh we just set.
        setLastNode(null);
        setLastMultiBody(null);
        setEdits(IDENTITY_EDITS);
        setModelKey((k) => k + 1);
        skipEditRenderRef.current = true;

        // 2) Reverse-engineer an editable parametric DSL into the Code tab.
        //    Press Run to switch the viewport to the parametric reconstruction.
        //    Suppress the auto-preview so the DSL doesn't replace the faithful mesh.
        suppressPreviewRef.current = true;
        try {
          const result = kernel.reconstructStep(bytes);
          setReconstructResult(result);
          setCode(result.dsl);
        } catch {
          setCode("// Faithful STEP import shown.\n// Reverse-engineering to DSL was not possible for this part.");
        }

        // 3) The part's real features, as an editable script with its dimensions as
        //    parameters. Read by the CAD kernel on the backend (the same reading the
        //    Parametric export makes), so it arrives a little after the part is on screen.
        //    The imported geometry stays in the viewport; the script takes over the moment
        //    a parameter is changed.
        makeStepEditable(file.name.replace(/\.(step|stp)$/i, ""), bytesToBase64(bytes), faithful.mesh);
      } catch (e) {
        setError(`STEP import failed: ${(e as Error).message}`);
      } finally { setReconstructing(false); }
    },
    [kernel, makeStepEditable],
  );

  /**
   * Display a mesh (from the Converter's source STL) directly in the workbench
   * via Three.js — no OCCT round-trip. This is how a dense organic mesh becomes
   * visible at full quality: STEP B-Rep can't shade millions of organic faces,
   * but the browser renders the raw triangles instantly.
   */
  const onViewMesh = useCallback(
    async (file: File) => {
      setReconstructing(true); setError(null);
      setReconstructResult(null); setParamDefs([]); setParamValues({});
      engineRef.current = null;
      setModelTitle(nameFromFile(file.name));
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const tris = parseStl(bytes);
        if (tris.length === 0) throw new Error("No triangles found in the mesh.");

        const positions = new Float32Array(tris.length * 9);
        for (let i = 0; i < tris.length; i++) positions.set(tris[i]!, i * 9);

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();

        const material = new THREE.MeshStandardMaterial({
          color: "#cdd2d8", metalness: 0.15, roughness: 0.65, side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geometry, material);

        if (prevMesh.current) prevMesh.current.geometry.dispose();
        prevMesh.current = mesh;
        setMesh(mesh);
        setColorGroup(null);
        // Display-only mesh — no B-Rep topology, so face/edge picking is disabled.
        setTopologyMap(null);
        setLastNode(null);
        setLastMultiBody(null);
        setEdits(IDENTITY_EDITS);
        setModelKey((k) => k + 1);
        skipEditRenderRef.current = true;
        setFeatureSteps([]);
        setFallbackInfo(null);
        suppressPreviewRef.current = true;
        setCode(
          "// Mesh view — converted model shown as raw geometry (display only).\n" +
          "// Organic meshes render here at full quality; STEP B-Rep is for mechanical parts.",
        );
      } catch (e) {
        setError(`Mesh view failed: ${(e as Error).message}`);
      } finally {
        setReconstructing(false);
      }
    },
    [],
  );

  /* ─── Recent Projects ─── */

  /**
   * Bring a downloaded object back into the workbench. One that was built here opens as the
   * model it was — its script, at the values it was exported with; a file opens the way
   * Import STEP opens it (an STL as the mesh it is).
   */
  const onOpenRecent = useCallback(
    async (project: RecentProject) => {
      const title = project.named ? project.name : "";
      const script = project.script ? await fetchRecentScript(project.id) : null;
      if (script) {
        setPage(null);
        setDimsTarget(null);
        lastDrawingRef.current = null; setLastDrawingName(null);
        setEngineReport(null);
        setReconstructResult(null); setParamValues({});
        applyPreviewPayload({ dsl: script });
        setModelTitle(title);
        return;
      }
      if (project.format !== "STEP" && project.format !== "STL") throw new Error(`a ${project.format} file is opened in BNC CAD — download it`);
      const bytes = await fetchRecentFile(project.id);
      const file = new File([bytes as BlobPart], project.fileName, { type: "application/octet-stream" });
      setPage(null);
      setDimsTarget(null);
      if (project.format === "STL") await onViewMesh(file); else await onReconstructStep(file);
      setModelTitle(title);
    },
    [applyPreviewPayload, onReconstructStep, onViewMesh],
  );

  /** A picture of a downloaded file for its card, rendered beside the viewport, never in it. */
  const renderRecentThumb = useCallback(
    async (project: RecentProject, bytes: Uint8Array): Promise<string | null> => {
      let shown: THREE.Mesh;
      if (project.format === "STL") {
        const tris = parseStl(bytes);
        if (tris.length === 0) return null;
        const positions = new Float32Array(tris.length * 9);
        for (let i = 0; i < tris.length; i++) positions.set(tris[i]!, i * 9);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geometry.computeVertexNormals();
        shown = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: "#cdd2d8", metalness: 0.15, roughness: 0.65, side: THREE.DoubleSide }));
      } else {
        if (!(kernel instanceof OpenCascadeKernel)) return null;
        await kernel.init();
        shown = kernel.importStepMesh(bytes).mesh;
      }
      try {
        return captureThumbOffscreen(shown);
      } finally {
        shown.geometry.dispose();
        const m = shown.material;
        (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      }
    },
    [kernel],
  );

  /* ─── Top-bar "Parametric": STEP file or 2D drawing → fully constrained FCStd ─── */

  /**
   * A STEP file carries no history, so the backend reads features back out of the solid
   * (extrusions, turned profiles, holes, fillets, chamfers), constrains every sketch and
   * checks the result against the STEP itself. Works on the file as given — not on the
   * approximate DSL the Code tab shows for an imported STEP.
   */
  const convertStepToParametric = useCallback(
    async (fileName: string, base64: string) => {
      setStepConverting(true); setError(null);
      try {
        const base = fileName.replace(/\.(step|stp)$/i, "");
        const { bytes, report } = await exportParametricFcstd({ name: base, bodies: null, raws: {}, step: base64 });
        // Parametric means parametric: a file that holds fixed geometry is not handed over as one.
        const refused = notParametric(report);
        if (refused) { setError(refused); return; }
        triggerDownload(bytes, `${base.replace(/\s+/g, "-").toLowerCase()}-parametric.FCStd`, "application/zip");
        const note = report.warnings?.length ? ` Note: ${report.warnings[0]}.` : "";
        setError(summariseParametricReport(report) + note);
      } catch (e) {
        setError(`STEP → parametric failed: ${(e as Error).message}`);
      } finally { setStepConverting(false); }
    },
    [triggerDownload],
  );

  const onStepFileToParametric = useCallback(
    async (file: File) => {
      const base64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
      const converting = convertStepToParametric(file.name, base64);  // runs on the backend…
      await onReconstructStep(file);                                  // …while the part is shown here
      await converting;
    },
    [convertStepToParametric, onReconstructStep],
  );

  /**
   * The drawing goes to the ARC engine exactly as if it had been attached in the chat
   * (so the chat shows the build), and the model it produces is exported as a
   * parametric file the moment it is on screen.
   */
  const onDrawingToParametric = useCallback(
    async (files: File[]) => {
      if (busy || !kernelReady) return;
      setError(null);
      let refs: Awaited<ReturnType<typeof filesToReferences>>;
      try {
        refs = await filesToReferences(files, MAX_REFERENCE_IMAGES, MAX_PDF_PAGES);
      } catch (e) {
        setError(`Could not read the drawing: ${(e as Error).message}`);
        return;
      }
      if (refs.images.length === 0) {
        setError("Choose the drawing as an image (PNG, JPG, WebP), a PDF or an SVG.");
        return;
      }
      setDrawingToParametric("building");
      const images: SentImage[] = refs.images.map((r) => ({ base64: r.base64, mimeType: r.mime, label: r.name, text: r.text }));
      const arrived = await onSend(
        "Create a 3D model of this drawing", images, refs.images.map((r) => r.objectUrl), { engine: chatEngine },
      );
      setDrawingToParametric(arrived === true ? "ready" : null);  // a failed build has said why in the chat
    },
    [busy, kernelReady, onSend],
  );

  /* ─── The engine's question in the chat (a plastic or cast part's draft angle) ─── */

  const onAnswerQuestion = useCallback(async (requestId: string, answer: string) => {
    const text = answer.trim();
    if (!text) return;
    const set = (value: string | null) => setMessages((prev) => prev.map((m) => (
      m.question?.requestId === requestId ? { ...m, question: { ...m.question, answer: value } } : m)));
    set(text);                                    // shown at once; the engine reads it within a second
    try {
      await answerMcpQuestion(requestId, text);
    } catch (e) {
      set(null);
      setError(`Your answer did not reach ARC: ${(e as Error).message}`);
    }
  }, []);

  /* ─── Top-bar "Parametric": check the model on screen against a 2D drawing ─── */

  // Why the model on screen cannot be checked right now (null: it can). A check corrects a
  // SCRIPT, so the model must be one: a STEP still being read, or one that could not be read,
  // has nothing in it to correct.
  const stepScriptState = stepScript && stepScript.shown === mesh ? stepScript.state : null;
  const checkBlocked: string | null =
    !kernelReady ? "The geometry kernel is still loading"
    : stepScriptState === "reading" ? "The part is still being read into an editable model"
    : stepScriptState === "failed" ? "This part could not be made editable — nothing to correct"
    : codeLanguage !== "dsl" || !hasModelLines(code) ? "Needs an editable model on screen"
    : null;

  /**
   * The model on screen — as its script, with the PARAMS panel's values as they stand — goes
   * to the ARC engine together with the drawing. The engine lists the drawing's callouts,
   * holds each against the script's parameters, corrects only what differs, and pushes the
   * corrected model; what it found, callout by callout, lands in the chat.
   */
  const runDrawingCheck = useCallback(
    // `reportOnly`: compare and report — nothing is corrected (the Report window's button).
    async (images: SentImage[], urls: string[], reportOnly = false) => {
      if (busy) return;
      if (checkBlocked) { setError(`${checkBlocked}.`); return; }
      setDrawingChecking(reportOnly ? "comparing" : "checking"); setError(null);
      // The drawing a model is held against is its drawing from here on.
      lastDrawingRef.current = { images, urls, name: images.map((i) => i.label).filter(Boolean).join(", ") || "the attached drawing" };
      setLastDrawingName(lastDrawingRef.current.name);
      try {
        await onSend(
          reportOnly ? "Compare this model with the drawing and report what differs" : "Check this model against the drawing and correct what differs",
          images, urls,
          { engine: "mcp", check: { modelDsl: bakeParamValues(code, paramValues), reportOnly } },
        );
      } finally { setDrawingChecking(false); }
    },
    [busy, checkBlocked, onSend, code, paramValues],
  );

  const onCheckAgainstDrawing = useCallback(
    async (files: File[], reportOnly = false) => {
      let refs: Awaited<ReturnType<typeof filesToReferences>>;
      try {
        refs = await filesToReferences(files, MAX_REFERENCE_IMAGES, MAX_PDF_PAGES);
      } catch (e) {
        setError(`Could not read the drawing: ${(e as Error).message}`);
        return;
      }
      if (refs.images.length === 0) {
        setError("Choose the drawing as an image (PNG, JPG, WebP), a PDF or an SVG.");
        return;
      }
      const images: SentImage[] = refs.images.map((r) => ({ base64: r.base64, mimeType: r.mime, label: r.name, text: r.text }));
      await runDrawingCheck(images, refs.images.map((r) => r.objectUrl), reportOnly);
    },
    [runDrawingCheck],
  );

  const onCheckLastDrawing = useCallback(() => {
    const d = lastDrawingRef.current;
    if (d) void runDrawingCheck(d.images, d.urls);
  }, [runDrawingCheck]);

  /* ─── Top-bar "Parametric": the modelling standard (a skill file) ─── */

  useEffect(() => {
    let alive = true;
    void getStandards().then((r) => { if (alive && r) setStandardsInfo(r.standards); });
    return () => { alive = false; };
  }, []);

  const onLoadStandards = useCallback(async (file: File) => {
    try {
      const info = await loadStandardsFile(file.name, await file.text());
      setStandardsInfo(info);
      setError(summariseStandards(info));
    } catch (e) {
      setError(`The standards file was not loaded: ${(e as Error).message}`);
    }
  }, []);

  const onResetStandards = useCallback(async () => {
    try {
      const info = await resetStandards();
      setStandardsInfo(info);
      setError(summariseStandards(info));
    } catch (e) {
      setError(`Could not go back to the default standard: ${(e as Error).message}`);
    }
  }, []);

  const onDownloadStandards = useCallback(async () => {
    const r = await getStandards();
    if (!r) { setError("The standard could not be fetched from the backend."); return; }
    triggerDownload(new TextEncoder().encode(r.text), r.standards.source === "loaded" ? r.standards.fileName : "SKILL.md", "text/markdown");
  }, [triggerDownload]);

  // The export runs from an effect, not from the handler above: only a render that
  // already holds the new model has an onDownloadParametric that can see it.
  useEffect(() => {
    if (drawingToParametric !== "ready" || busy) return;
    setDrawingToParametric(null);
    if (effective.finalNode || effective.multiBodies || rawStepData) void onDownloadParametric();
    else setError("The 3D model was built, but from stored part files — it has no feature tree to convert.");
  }, [drawingToParametric, busy, effective, rawStepData, onDownloadParametric]);

  /* ─── Top-bar "Report": the 2D drawing against the 3D model ─── */

  // The kernel's notes are of one solid; another model on screen has none of them.
  const reportNotes = kernelNotes.of === topologyMap ? kernelNotes.notes : NO_NOTES;
  const reportStale = !!engineReport && codeLanguage === "dsl" && engineReport.dsl.trim() !== code.trim();
  const reportAttention = useMemo(
    () => attentionCount(engineReport?.check, reportNotes, { defs: paramDefs, values: paramValues, then: engineReport?.paramsThen }),
    [engineReport, reportNotes, paramDefs, paramValues],
  );
  // The report of the model on screen, measured now.
  const reportNow = useCallback(
    () => buildDimensionReport({
      title: dimsTarget?.name ?? null,
      // (the merged solid when there is one; a pushed multi-part model has none - its parts are measured)
      metrics: computeModelMetrics(mesh, scaleAppliesDirectly ? edits.scale : 1)
        ?? computeModelMetrics(colorGroup, scaleAppliesDirectly ? edits.scale : 1),
      target: dimsTarget,
      facts: modelFacts(topologyMap),
      paramDefs,
      paramValues,
      paramValuesThen: engineReport?.paramsThen,
      kernelNotes: reportNotes,
      comparison: engineReport?.check ?? null,
      comparisonKind: engineReport?.kind,
      comparisonAt: engineReport?.at ?? null,
      drawingName: engineReport?.drawing?.name ?? lastDrawingName,
      drawingPages: engineReport?.drawing?.images.length ?? 0,
      stale: reportStale,
    }),
    // (edits and modelKey: a part moved or scaled in place is the same mesh object, measuring differently)
    [mesh, colorGroup, scaleAppliesDirectly, edits, modelKey, dimsTarget, topologyMap, paramDefs, paramValues, reportNotes, engineReport, lastDrawingName, reportStale], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // For the window: measured when it is opened, and again whenever the model or its parameters change under it.
  const dimensionReport = useMemo(() => (showReport ? reportNow() : null), [showReport, reportNow]);
  const [reportPdfBusy, setReportPdfBusy] = useState(false);
  /**
   * The report as a PDF, of the model as it stands on screen: the drawing's sheets, pictures of
   * the model (front, top, right, isometric — taken now), its measurements, every dimension.
   */
  const onReportPdf = useCallback(async () => {
    if (reportPdfBusy) return;
    setReportPdfBusy(true); setError(null);
    try {
      const report = reportNow();
      const drawing = (engineReport?.drawing ?? reportDrawing(lastDrawingRef.current))?.images ?? [];
      const sheets = await asJpegs(drawing.map((i) => ({ name: i.name, src: i.dataUrl })), 1800);
      const views = await asJpegs((captureRef.current?.() ?? []).map((v) => ({ name: v.label, src: v.dataUrl })), 1400, true);
      const stem = report.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "model";
      downloadReportPdf({ report, sheets, views }, `dimension-report-${stem}.pdf`);
    } catch (e) {
      setError(`The report PDF could not be made: ${(e as Error).message}`);
    } finally { setReportPdfBusy(false); }
  }, [reportPdfBusy, reportNow, engineReport]);
  const reportImages = useMemo(
    () => (showReport ? (engineReport?.drawing ?? reportDrawing(lastDrawingRef.current))?.images ?? [] : []),
    // (lastDrawingName changes whenever the drawing kept in the ref does)
    [showReport, engineReport, lastDrawingName], // eslint-disable-line react-hooks/exhaustive-deps
  );

  /* ─── Report ▸ "Fix in the model": the mismatches corrected in the solid itself ───
     The user's question (2026-10-13): "can we edit STP directly based on mismatches identified".
     A part imported from a STEP file has no history to correct, so the solid is edited as it
     stands (cad/direct-fix.ts plans it, OcctOps.moveFaces / stretch / resizeRound do it). The
     plan is made from the report on screen and shown before anything changes. */
  const fixBlocked: string | null =
    codeLanguage !== "dsl" || !hasModelLines(code) ? "There is no editable model on screen to correct (a part still being read from its STEP file becomes one in a minute or two)"
    : reportStale ? "The script has changed since the comparison was made — compare with the drawing again, and its mismatches can be corrected"
    : null;
  const fixPlan = useMemo(
    () => (showReport && dimensionReport && !fixBlocked
      ? planDirectFix({ report: dimensionReport, topo: topologyMap, paramDefs, paramValues, noGeometryEdits: geometryEditBlock(code) })
      : null),
    [showReport, dimensionReport, fixBlocked, topologyMap, paramDefs, paramValues, code],
  );
  const [fixing, setFixing] = useState<string | null>(null);
  /** The model as it was before the last direct fix — offered back while the fixed script is still the one on screen (`of`). */
  const [fixUndo, setFixUndo] = useState<{ of: string; code: string; paramValues: ParamValues; report: EngineReport | null } | null>(null);
  const [fixDone, setFixDone] = useState<{ of: string; rows: number; failed: Array<{ callout: string; why: string }> } | null>(null);
  const onFixDirectly = useCallback(async () => {
    if (!fixPlan || fixPlan.fixes.length === 0 || !dimensionReport || fixing || busy || building) return;
    const before = { code, paramValues, report: engineReport };
    setError(null);
    try {
      let plan = fixPlan;
      if (plan.needsExactBox) {
        // An overall size that ends in a curve is read off triangles, a few hundredths short: the
        // kernel measures the solid's surfaces before the part is made longer or shorter by the difference.
        setFixing("Measuring the solid exactly before it is edited…");
        const exactBox = (await buildIsolated(bakeParamValues(code, paramValues), { exactBox: true })).topologyMap.exactBox;
        if (exactBox) plan = planDirectFix({ report: dimensionReport, topo: topologyMap, paramDefs, paramValues, noGeometryEdits: geometryEditBlock(code), exactBox });
      }
      const n = plan.fixes.length;
      setFixing(`Editing the model — ${n} correction${n === 1 ? "" : "s"}, each proven by a build before it is kept…`);
      const done = await applyDirectFixChecked(
        code, plan, paramValues,
        async (candidate) => (await buildIsolated(candidate)).notes ?? [],
        reportNotes,
      );
      const failed = done.failed.map((f) => ({ callout: f.fix.callout, why: f.why }));
      if (done.applied.length === 0) {
        setFixDone({ of: code, rows: 0, failed });
        setError(summariseFix(plan, done));
        return;
      }
      // The edited script is the model from here on: PARAMS as it stood is written into it.
      suppressPreviewRef.current = true;
      engineRef.current = null;
      paramLatestRef.current = {};
      setCode(done.code);
      setParamValues({});
      setFixing("Showing the edited model…");
      await renderCode(done.code, undefined, {});
      if (before.report) {
        setEngineReport({
          ...before.report,
          check: comparisonAfterFix(before.report.check, { ...plan, fixes: done.applied }, done.renamed),
          dsl: done.code, paramsThen: {}, at: Date.now(),
        });
      }
      setFixUndo({ of: done.code, ...before });
      setFixDone({ of: done.code, rows: done.applied.reduce((sum, f) => sum + 1 + f.also.length, 0), failed });
      setError(summariseFix(plan, done));
    } catch (e) {
      setError(`The direct fix could not be made: ${(e as Error).message}`);
    } finally { setFixing(null); }
  }, [fixPlan, dimensionReport, fixing, busy, building, code, paramValues, engineReport, buildIsolated, topologyMap, paramDefs, reportNotes, renderCode]);
  const onUndoFix = useCallback(async () => {
    const u = fixUndo;
    if (!u || fixing || busy || building) return;
    setFixing("Putting the model back as it was before the direct fix…");
    try {
      suppressPreviewRef.current = true;
      engineRef.current = null;
      paramLatestRef.current = u.paramValues;
      setCode(u.code);
      setParamValues(u.paramValues);
      await renderCode(u.code, undefined, u.paramValues);
      setEngineReport(u.report);
      setFixUndo(null);
      setFixDone(null);
      setError("The direct fix was undone: the model is as it was before it.");
    } finally { setFixing(null); }
  }, [fixUndo, fixing, busy, building, renderCode]);

  const parametricStage: ParametricStage =
    stepConverting ? "step"
    : drawingChecking ? "checking"
    : drawingToParametric === "building" ? "building"
    : drawingToParametric === "ready" || parametricExporting ? "converting"
    : null;

  const anyExporting = stepExporting || stlExporting || brepExporting || igesExporting || stpExporting || fcstdExporting || parametricExporting;
  const hasModel = (!!effective.finalNode || !!rawStepData || !!colorGroup) && kernel instanceof OpenCascadeKernel;

  return (
    <TopoProvider topologyMap={topologyMap}>
    <SelectionProvider>
    <>
    <div className="app">

      {/* ── Topbar ─────────────────────────────────────────────── */}
      <header className="topbar">
        <div className="brand">
          <img src={logo} alt="ANVIL DRAW 3D" className="brand-logo" />
          <span className="brand-name">ANVIL DRAW 3D</span>
        </div>
        <div className="topbar-right">
          <UndoButton />
          <McpStatusBadge engine={chatEngine} />
          <EngineStatusBadge />
          <TypeMenu type={modelType} onType={onModelType} onScreen={typeOnScreen} />
          <ExportMenu
            disabled={!hasModel || !kernelReady}
            exporting={anyExporting}
            onExport={onExport}
            formats={EXPORTS_BY_TYPE[modelType]}
            unavailable={unfoldable.length ? undefined : {
              dxf: shownSheets.length
                ? `${shownSheets[0]!.name} is formed sheet metal and cannot be unfolded: ${reasonOnly(shownSheets[0]!.reason)}`
                : sheetReading?.class === "none"
                ? `Not sheet metal: ${sheetReading.reason}`
                : "No sheet-metal part on screen — make one with Type ▸ Sheet metal",
            }}
          />
          {kernel instanceof OpenCascadeKernel && (
            <>
              <input
                ref={stepUploadRef}
                type="file"
                accept=".step,.stp"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onReconstructStep(f);
                  e.target.value = "";
                }}
              />
              <button
                className="tb-btn"
                disabled={reconstructing || !kernelReady}
                title="Upload a STEP file and reverse-engineer it to parametric DSL"
                onClick={() => stepUploadRef.current?.click()}
              >
                {reconstructing ? "Analysing…" : <><Upload size={13} /> Import STEP</>}
              </button>
              <ParametricMenu
                disabled={!kernelReady}
                stage={parametricStage}
                importedStepName={importedStep?.name ?? null}
                generating={busy}
                onConvertImported={() => { if (importedStep) void convertStepToParametric(importedStep.name, importedStep.base64); }}
                onStepFile={(f) => void onStepFileToParametric(f)}
                onDrawingFiles={(files) => void onDrawingToParametric(files)}
                checkBlocked={checkBlocked}
                onCheckDrawing={(files) => void onCheckAgainstDrawing(files)}
                lastDrawingName={lastDrawingName}
                onCheckLastDrawing={onCheckLastDrawing}
                standards={standardsInfo}
                onLoadStandards={(f) => void onLoadStandards(f)}
                onResetStandards={() => void onResetStandards()}
                onDownloadStandards={() => void onDownloadStandards()}
              />
              {/* (whatever is on screen can be reported on: a model the kernel cannot export still measures) */}
              <ReportMenu
                disabled={!mesh && !colorGroup}
                attention={reportAttention}
                making={reportPdfBusy}
                onPdf={() => void onReportPdf()}
                onView={() => setShowReport(true)}
              />
            </>
          )}
          <DisplayMenu mode={displayStyle} onMode={onDisplayStyle} />
          <span className="tag">{kernel.name}</span>
          {!kernelReady && (
            <span className="muted">
              <span className="muted-dot" /> loading
            </span>
          )}
          <button
            className="tb-btn tb-btn-icon"
            title={`API Settings (${settings[settings.active].apiKey ? settings.active : "no key"})`}
            onClick={() => setShowSettings(true)}
          >
            <SettingsIcon size={14} />
          </button>
        </div>
      </header>

      {!kernelReady && <div className="kernel-loading-bar" />}

      {/* ── 3-panel main area ──────────────────────────────────── */}
      <div className="app-main">

        {/* Left — Code / Tree / Params workspace */}
        <RightTabs
          steps={featureSteps}
          onSelectLine={(line) => {
            const ta = codeRef.current;
            if (!ta) return;
            const lines = ta.value.split("\n");
            const pos = lines.slice(0, line).reduce((s, l) => s + l.length + 1, 0);
            ta.focus();
            ta.setSelectionRange(pos, pos + (lines[line]?.length ?? 0));
          }}
          reconstructResult={reconstructResult}
          code={code}
          codeLanguage={codeLanguage}
          onCodeChange={(c) => { codeTypedRef.current = true; setCode(c); }}
          onRun={() => (codeLanguage === "python" ? runCadQueryCode(code) : renderCode(code))}
          kernelReady={kernelReady}
          codeRef={codeRef}
          paramDefs={paramDefs}
          paramValues={paramValues}
          onParamChange={onParamChange}
          editPanelRef={setEditPanelEl}
          onOpenPage={setPage}
          onClosePage={() => setPage(null)}
          page={page}
        />

        {/* A workspace fills the content area (left nav stays visible) instead of
            taking over the whole screen. */}
        {page === "recent" && (
          <RecentProjectsPage
            onClose={() => setPage(null)}
            onOpen={onOpenRecent}
            renderThumb={kernelReady ? renderRecentThumb : null}
          />
        )}

        {!page && <>
        {/* Center — 3D Viewport */}
        <section className="viewport-section">
          {error && (
            <div className="toast-error">
              <TriangleAlert size={13} />
              <span>{error}</span>
              <button className="toast-close" onClick={() => setError(null)}>
                <X size={13} />
              </button>
            </div>
          )}
          {fallbackInfo && (
            <div className="fallback-warning">
              <TriangleAlert size={13} />
              <div className="fallback-warning-body">
                <strong>Partial model rendered</strong>
                <div>Original assembly failed.</div>
                <div>Showing last successful feature: <code>{fallbackInfo.stepId}</code></div>
              </div>
            </div>
          )}

          {/* Build indicator — a heavy model takes tens of seconds in the OCCT
              worker, and until now the viewport looked identical whether it was
              building or had failed. */}
          {building && (
            <div className="viewport-building" role="status" aria-live="polite">
              Building geometry…
            </div>
          )}

          {/* The build itself, centred in the stage. A big honest number beats a
              spinner on a model that takes minutes: it separates slow from stuck,
              and from a model that is genuinely missing parts. */}
          {/* Shown for the WHOLE creation, not just the geometry build: from the
              moment ARC takes the request through to the model on screen. While
              ARC is still writing the model there is no honest percentage to
              report — nothing is built yet — so the figure sits at 0 and the bar
              sweeps to show it is working. Once geometry starts, both become
              real: the count comes from parts actually built and tessellated. */}
          {/* Once a model is on screen the job is visibly done, so this goes —
              even if ARC is still doing follow-up work, which the badge reports
              separately. It stays only while geometry is actually building, or
              while ARC is working and there is nothing to look at yet. */}
          {(building || ((arcPhase || engineActivity) && !mesh && !colorGroup)) && (
            <div className="viewport-progress" role="progressbar"
                 aria-valuenow={building ? buildPct ?? 0 : undefined}
                 aria-valuemin={0} aria-valuemax={100}
                 aria-label={building ? "Building geometry" : "Creating model"}>
              <div className="viewport-progress-pct">{building ? buildPct ?? 0 : 0}<span>%</span></div>
              <div className="viewport-progress-track">
                <div
                  className={`viewport-progress-fill${building ? "" : " viewport-progress-sweep"}`}
                  style={building ? { width: `${buildPct ?? 0}%` } : undefined}
                />
              </div>
            </div>
          )}

          {/* ARC lifecycle in the project window. "Building geometry…" only
              covers the last few seconds in the OCCT worker; everything before
              it — the claim and the whole generation — used to leave this area
              blank, so an accepted request looked like a dead app. */}
          {(arcPhase || engineActivity) && !building && (
            <div className="viewport-arc" role="status" aria-live="polite">
              <span className="viewport-arc-dots"><i /><i /><i /></span>
              <span className="viewport-arc-label">
                {/* Two states only. Once the model is delivered the banner is
                    gone entirely — `delivered` clears engineActivity and the
                    request poll clears arcPhase, so there is no post-done
                    caption for backend file writes to hide behind. */}
                {arcPhase === "claiming"
                  ? "ARC is claiming the request…"
                  : arcPhase === "asking"
                  ? "ARC is waiting for your answer in the chat…"
                  // "creating" until the run reaches validate → push → done,
                  // then "almost done". Nothing more: the tool step it reports
                  // ("reading req-1788501240738-p1.jpg") is diagnostic noise to
                  // someone waiting for a model.
                  : enginePhaseLabel(enginePhaseNow, engineWord(chatEngine))}
              </span>
            </div>
          )}

          {/* Sheet metal on screen: unfold it to its flat pattern, take the flat pattern as DXF — or why not. */}
          {sheetClass && (sheetClass === "bent" || sheetClass === "formed" || modelType === "sheet") && (mesh || colorGroup) && (
            <div className="sheet-bar" data-role="sheet-bar" title={sheetReading?.reason ?? shownSheets[0]?.reason ?? undefined}>
              <span className="sheet-bar-label" data-role="sheet-class">{SHEET_CLASS_NAME[sheetClass]}</span>
              <span className="sheet-bar-info" data-role="sheet-bar-info">
                {pickingFace
                  ? (pickNote ?? "Click the face to unfold from — it stays in place")
                  : sheetClass === "none"
                  ? "It does not unfold: its thickness is not constant"
                  : sheetClass === "formed"
                    ? "Sheet metal forming — it does not unfold"
                    : unfoldable.length === 1
                      ? `Flat ${unfoldable[0]!.flat!.length.toFixed(1)} × ${unfoldable[0]!.flat!.width.toFixed(1)} · T${Math.round(unfoldable[0]!.thickness * 100) / 100} · ${unfoldable[0]!.flat!.bends.length} bend${unfoldable[0]!.flat!.bends.length === 1 ? "" : "s"}${unfolded && sheetReading ? (fixedFace !== null ? " · from the face picked" : " · from the largest face") : ""}`
                      : `${unfoldable.length} flat patterns`}
              </span>
              {pickingFace && (
                <button className="sheet-bar-btn" data-role="unfold-largest" title="Unfold from the part's largest flat face" onClick={onUnfoldFromLargest}>
                  Largest face
                </button>
              )}
              {sheetClass !== "none" && (
                <>
                  <button
                    className={`sheet-bar-btn${unfolded || pickingFace ? " sheet-bar-btn-on" : ""}`}
                    data-role="unfold"
                    disabled={sheetClass !== "bent" || !unfoldable.length || building}
                    title={sheetClass === "bent"
                      ? (unfolded ? "Fold it back" : pickingFace ? "Stop picking" : "Unfold it: then click the face to unfold from")
                      : sheetClass === "flat"
                        ? "It is already flat"
                        : `Formed sheet metal does not unfold: ${reasonOnly(shownSheets[0]?.reason ?? sheetReading?.reason) || "it is formed"}`}
                    onClick={onToggleUnfold}
                  >
                    {unfolded ? "Fold" : pickingFace ? "Cancel" : "Unfold"}
                  </button>
                  <button className="sheet-bar-btn" data-role="sheet-dxf" disabled={!unfoldable.length} title={unfoldable.length ? "Download the flat pattern as DXF" : "Formed sheet metal has no flat pattern"} onClick={onDownloadDxf}>
                    DXF
                  </button>
                </>
              )}
            </div>
          )}

          {/* Empty state — hide when either a single mesh or a colorGroup is loaded */}
          {!mesh && !colorGroup && !busy && !building && !arcPhase && !engineActivity && (
            <div className="viewport-empty" aria-hidden="true">
              <Box size={52} strokeWidth={0.7} className="empty-icon" />
              <p className="empty-title">No model yet</p>
              <p className="empty-sub">Describe a part in the chat panel on the right to get started</p>
            </div>
          )}

          <Viewer
            mesh={mesh}
            colorGroup={colorGroup}
            captureRef={captureRef}
            onEditPart={onEditPart}
            onPartSelected={setSelectedPartName}
            modelName={objectName || undefined}
            scale={edits.scale}
            scaleAppliesDirectly={scaleAppliesDirectly}
            onScaleModel={onScaleModel}
            onMovePart={onMovePart}
            onDeletePart={onDeletePart}
            onAttachParts={onAttachParts}
            onResetEdits={onResetEdits}
            onScalePart={onScalePart}
            partScales={edits.partScale}
            onRotatePart={onRotatePart}
            partRotations={edits.rotations}
            rotation={edits.rotations[SINGLE_BODY_PART_NAME] ?? [0, 0, 0]}
            onDuplicatePart={onDuplicatePart}
            onDuplicateModel={onDuplicateModel}
            onColorPart={onColorPart}
            partColors={edits.colors}
            onAddHole={onAddHole}
            onSeparateParts={rawStepData && !colorGroup ? onSeparateParts : undefined}
            modelEdited={modelEdited}
            modelKey={modelKey}
            editPanelTarget={editPanelEl}
            dimsTarget={dimsTarget}
            renderMode={displayStyle}
            onRenderMode={onDisplayStyle}
            facePick={pickingFace ? onFacePicked : null}
          />
          <InspectorPanel />

          {/* Inline property panel — FreeCAD-style direct param editing */}
          {selectedPartName && (
            <PartPropertyPanel
              partName={selectedPartName}
              params={partParams}
              onEdit={onPartParamChange}
              onClose={() => setSelectedPartName(null)}
              onEditInChat={() => onEditPart(selectedPartName)}
            />
          )}
        </section>

        {/* Right — Chat / Converter */}
        <LeftPanel
          messages={messages}
          onSend={onSend}
          pendingEditPart={pendingEditPart}
          onPendingEditPartConsumed={() => setPendingEditPart(null)}
          busy={busy}
          kernelReady={kernelReady}
          genStatus={genStatus}
          genFailed={genFailed}
          samples={SAMPLES}
          kernel={kernel}
          onViewMesh={onViewMesh}
          engine={chatEngine}
          onEngineChange={setChatEngine}
          effort={chatEffort}
          onEffortChange={setChatEffort}
          engineActivity={engineActivity}
          onAnswer={(requestId, answer) => void onAnswerQuestion(requestId, answer)}
        />
        </>}

      </div>
    </div>

    {showReport && dimensionReport && (
      <ReportPanel
        report={dimensionReport}
        images={reportImages}
        onDownloadPdf={() => void onReportPdf()}
        pdfBusy={reportPdfBusy}
        busy={drawingChecking === "comparing" ? "ARC is comparing the model with the drawing — the table fills in when it has finished."
          : drawingChecking === "checking" ? "ARC is checking the model against the drawing and correcting what differs."
          : null}
        blocked={busy && !drawingChecking ? "A model is being generated — wait for it to finish" : checkBlocked}
        onCompareLast={lastDrawingName ? () => { const d = lastDrawingRef.current; if (d) void runDrawingCheck(d.images, d.urls, true); } : undefined}
        onCompareFiles={(files) => void onCheckAgainstDrawing(files, true)}
        onCorrect={lastDrawingName ? onCheckLastDrawing : undefined}
        fix={{
          plan: fixPlan,
          blocked: fixBlocked,
          busy: fixing,
          onApply: () => void onFixDirectly(),
          onUndo: fixUndo && fixUndo.of === code ? () => void onUndoFix() : undefined,
          done: fixDone && fixDone.of === code ? fixDone : null,
        }}
        onClose={() => setShowReport(false)}
      />
    )}

    {showSettings && (
      <SettingsModal
        onClose={() => setShowSettings(false)}
        onSave={(s) => setSettings(s)}
      />
    )}
    </>
    </SelectionProvider>
    </TopoProvider>
  );
}
