import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import logo from "./logo.png";
import * as THREE from "three";
import { generateCode, modifyCode, clarifyPrompt } from "./api";
import { evaluate } from "./cad/evaluate";
import type { MultiBodyResult } from "./cad/executor";
import { createKernel } from "./cad/kernel";
import { OpenCascadeKernel } from "./cad/kernel/opencascade-kernel";
import { Viewer, type CaptureDrawingFn } from "./components/Viewer";
import { exportDrawingPdf, exportVectorDrawingPdf, hasVectorGeometry } from "./cad/export/drawingExport";
import { SettingsModal } from "./components/SettingsModal";
import { LeftPanel } from "./components/LeftPanel";
import type { ChatMessage } from "./components/ChatPanel";
import { buildReply } from "./lib/chatReply";
import { RightTabs } from "./components/RightTabs";
import { ExportMenu, type ExportFormat } from "./components/ExportMenu";
import { loadSettings, type Settings } from "./lib/settings";
import { RegenEngine } from "./cad/regen/engine";
import { TopoProvider } from "./store/TopoContext";
import { SelectionProvider } from "./store/SelectionContext";
import { InspectorPanel } from "./components/inspector/InspectorPanel";
import type { CadNode } from "./cad/dsl";
import type { ParamDef, ParamValues } from "./cad/params";
import { analyzeDfm, type DfmResult, type DfmMaterial } from "./cad/dfm";
import type { StepRecord } from "./cad/regen/types";
import type { GenerateResponse } from "./types";
import type { ReconstructResult } from "./reconstruct";
import type { TopologyMap } from "./cad/topology/types";
import {
  Settings as SettingsIcon, TriangleAlert, Upload, Box, X,
} from "lucide-react";
import { validateExport } from "./cad/export/validator";
import { PartPropertyPanel } from "./components/PartPropertyPanel";
import { extractPartParams, applyParamEdit, type PartParam } from "./cad/dslPartParams";
import { exportFcstdParametric, exportFcstdParametricMultiBody } from "./cad/export/fcstdParametric";

const SAMPLES = ["coffee mug", "car", "table", "laptop", "gear", "chair", "bottle", "wrench"];
let historyIdCounter = 0;

// Phrases that signal "start a brand-new object" rather than tweak the current one.
const NEW_OBJECT_RE =
  /^(new\b|now\s+(make|create|build|generate)|create\s+a\b|make\s+a\b|build\s+a\b|generate\s+a\b|instead\b|start\s+over|reset\b)/i;

// Phrases that mean "delete the current model" — no API call, just clear state.
const DELETE_RE = /^(delete|clear|remove|reset|erase|wipe)\b.{0,40}$/i;

/**
 * Lightweight gate for the clarification pre-step: only bother asking the model
 * when the prompt looks under-specified. A request with dimensions/numbers or
 * several descriptive words is detailed enough to build directly.
 */
function looksVague(prompt: string): boolean {
  const t = prompt.trim();
  if (!t) return false;
  if (/\d/.test(t)) return false;            // has a number / dimension
  return t.split(/\s+/).length <= 6;          // short, no numbers → likely vague
}

export default function App() {
  const [prompt, setPrompt] = useState("");
  const [code, setCode] = useState("");
  const [mesh, setMesh] = useState<THREE.Mesh | null>(null);
  const [colorGroup, setColorGroup] = useState<THREE.Group | null>(null);
  const [topologyMap, setTopologyMap] = useState<TopologyMap | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [clarifyState, setClarifyState] = useState<{ basePrompt: string; msgId: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [genFailed, setGenFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingEditPart, setPendingEditPart] = useState<string | null>(null);
  const [selectedPartName, setSelectedPartName] = useState<string | null>(null);
  const [kernelReady, setKernelReady] = useState(false);
  const [lastNode, setLastNode] = useState<CadNode | null>(null);
  const [lastMultiBody, setLastMultiBody] = useState<MultiBodyResult | null>(null);
  const [stepExporting,  setStepExporting]  = useState(false);
  const [stlExporting,   setStlExporting]   = useState(false);
  const [brepExporting,  setBrepExporting]  = useState(false);
  const [igesExporting,  setIgesExporting]  = useState(false);
  const [stpExporting,   setStpExporting]   = useState(false);
  const [fcstdExporting, setFcstdExporting] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [reconstructing, setReconstructing] = useState(false);
  const [reconstructResult, setReconstructResult] = useState<ReconstructResult | null>(null);
  const [paramDefs, setParamDefs] = useState<ParamDef[]>([]);
  const [paramValues, setParamValues] = useState<ParamValues>({});
  const [featureSteps, setFeatureSteps] = useState<StepRecord[]>([]);
  const [fallbackInfo, setFallbackInfo] = useState<{ stepId: string } | null>(null);
  const [genStatus, setGenStatus] = useState<string | null>(null);
  const [dfmResult, setDfmResult] = useState<DfmResult | null>(null);
  const [dfmMaterial, setDfmMaterial] = useState<DfmMaterial>("plastic");

  const stepUploadRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLTextAreaElement>(null);
  const captureRef = useRef<CaptureDrawingFn | null>(null);
  const prevMesh = useRef<THREE.Mesh | null>(null);
  const engineRef = useRef<RegenEngine | null>(null);

  const kernel = useMemo(() => createKernel("opencascade"), []);

  const applyResult = useCallback(
    (result: ReturnType<RegenEngine["run"]>, _info?: Partial<GenerateResponse>): number | null => {
      setFeatureSteps(result.steps);
      setParamDefs(result.paramDefs);

      if (!result.finalNode) {
        setError(result.error ?? "DSL produced no shape.");
        setColorGroup(null);
        setFallbackInfo(null);
        return null;
      }

      if (result.usedFallbackNode && result.fallbackStepId) {
        setFallbackInfo({ stepId: result.fallbackStepId });
      } else {
        setFallbackInfo(null);
      }

      try {
        let m: THREE.Mesh;
        let cg: THREE.Group | null = null;
        let triangleCount: number;
        let topo: import("./cad/topology/types").TopologyMap;

        if (result.multiBodies !== null && kernel instanceof OpenCascadeKernel) {
          // Multi-body path: each body rendered as its own mesh inside a Group.
          // The merged union mesh is invisible and used only for raycasting/topology.
          const mbResult = kernel.evaluateMultiBody({ bodies: result.multiBodies });
          const group = new THREE.Group();
          let totalTris = 0;
          for (const entry of mbResult.bodies) {
            group.add(entry.mesh.mesh);
            totalTris += entry.mesh.triangleCount;
          }
          m = mbResult.merged.mesh;
          cg = group;
          triangleCount = totalTris;
          topo = mbResult.merged.topologyMap;
          setLastMultiBody({ bodies: result.multiBodies });
        } else {
          // Single-body path: unchanged.
          const r = evaluate(result.finalNode, kernel);
          m = r.mesh;
          cg = r.colorGroup ?? null;
          triangleCount = r.triangleCount;
          topo = r.topologyMap;
          setLastMultiBody(null);
        }

        if (prevMesh.current) prevMesh.current.geometry.dispose();
        prevMesh.current = m;
        setMesh(m);
        setColorGroup(cg);
        setTopologyMap(topo);
        setLastNode(result.finalNode);
        setError(null);
        return triangleCount;
      } catch (e) {
        setError((e as Error).message);
        return null;
      }
    },
    [kernel],
  );

  const renderCode = useCallback(
    (src: string, info?: Partial<GenerateResponse>, overrides?: ParamValues) => {
      if (!engineRef.current || engineRef.current.getLastCode() !== src) {
        engineRef.current = new RegenEngine();
      }
      const result = engineRef.current.run(src, overrides ?? paramValues);
      applyResult(result, info);
    },
    [applyResult, paramValues],
  );

  const onParamChange = useCallback(
    (label: string, value: number) => {
      const next = { ...paramValues, [label]: value };
      setParamValues(next);
      if (!engineRef.current) return;
      const result = engineRef.current.rerun(new Set([label]), next);
      applyResult(result);
    },
    [paramValues, applyResult],
  );

  // Unified chat send: handles a pending clarification answer, routes to
  // generate or modify, runs a smart clarification pre-step for vague new
  // requests, and fills in a deterministic reply once the model is rendered.
  const onSend = useCallback(
    async (text: string, imageBase64?: string, imageMime?: string, imagePreviewUrl?: string) => {
      const trimmed = text.trim();
      // Empty is allowed only when answering a clarification (Skip = use base prompt).
      if ((!trimmed && !imageBase64 && !clarifyState) || busy || !kernelReady) return;

      // Delete / clear intent — wipe the model without calling the API.
      if (DELETE_RE.test(trimmed) && code.trim()) {
        const uid = ++historyIdCounter;
        const aid = ++historyIdCounter;
        // Dispose geometry so GPU memory is freed immediately.
        if (prevMesh.current) { prevMesh.current.geometry.dispose(); prevMesh.current = null; }
        setCode(""); setMesh(null); setColorGroup(null); setTopologyMap(null);
        setLastNode(null); setLastMultiBody(null); setParamDefs([]); setParamValues({});
        engineRef.current = null; setPrompt(""); setError(null);
        setMessages((prev) => [
          ...prev,
          { id: uid, role: "user" as const, text: trimmed },
          { id: aid, role: "assistant" as const, text: "Model cleared. What would you like to build next?", status: "done" as const },
        ]);
        return;
      }

      // Resolve intent: are we answering a clarification, generating, or modifying?
      let kind: "generate" | "modify";
      let genPrompt: string;   // prompt sent to the API
      let objectName: string;  // used to phrase the reply
      const answeringClarify = clarifyState !== null;

      if (clarifyState) {
        kind = "generate";
        genPrompt = trimmed ? `${clarifyState.basePrompt} — ${trimmed}` : clarifyState.basePrompt;
        objectName = clarifyState.basePrompt;
        // Lock the clarify card so its chips/buttons stop accepting input.
        const lockId = clarifyState.msgId;
        setMessages((prev) => prev.map((m) => (m.id === lockId ? { ...m, status: "done" } : m)));
        setClarifyState(null);
      } else {
        const hasModel = !!code.trim();
        const isNewObject = NEW_OBJECT_RE.test(trimmed);
        kind = !hasModel || isNewObject || !!imageBase64 ? "generate" : "modify";
        genPrompt = trimmed;
        objectName = trimmed;
      }

      const userId = ++historyIdCounter;
      const asstId = ++historyIdCounter;
      // Skip = user clicked "Skip clarification" with no text — don't add a redundant user bubble
      // (the original prompt is already visible; just show the new assistant pending bubble).
      const isSkip = answeringClarify && !trimmed && !imageBase64;
      const newMsgs: ChatMessage[] = [
        ...(isSkip ? [] : [{ id: userId, role: "user" as const, text: trimmed || "(reference image)", image: imagePreviewUrl }]),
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
        // Smart clarification pre-step — fresh, vague, text-only generate only.
        if (kind === "generate" && !answeringClarify && !imageBase64 && looksVague(genPrompt)) {
          setGenStatus("Understanding your request…");
          const c = await clarifyPrompt(genPrompt);
          if (c.needsClarification && c.questions?.length) {
            finish({
              status: "clarify",
              text: c.message ?? "A couple of quick questions to get this right:",
              questions: c.questions,
            });
            setClarifyState({ basePrompt: genPrompt, msgId: asstId });
            setGenStatus(null);
            setBusy(false);
            return; // wait for the user's answer
          }
          setGenStatus(null);
        }

        let res: GenerateResponse;
        if (kind === "generate") {
          setParamDefs([]);
          setParamValues({});
          setSelectedPartName(null);
          engineRef.current = null;
          res = await generateCode(genPrompt, setGenStatus, imageBase64, imageMime);
          setPrompt(genPrompt);
        } else {
          res = await modifyCode(code, genPrompt, setGenStatus);
        }
        setGenStatus(null);
        setCode(res.code);
        engineRef.current = new RegenEngine();
        const result = engineRef.current.run(res.code, {});
        const tris = applyResult(result, res);
        if (res.warning) setError(res.warning);
        finish({ text: buildReply(kind, objectName, res, tris), status: res.warning ? "error" : "done" });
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
    [busy, kernelReady, code, clarifyState, applyResult],
  );

  // Skip clarification: dismiss the card, don't generate anything.
  const onSkipClarify = useCallback(() => {
    if (!clarifyState) return;
    const lockId = clarifyState.msgId;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === lockId
          ? { ...m, status: "done" as const, text: "No problem — just type what you'd like to build whenever you're ready." }
          : m,
      ),
    );
    setClarifyState(null);
  }, [clarifyState]);

  const onEditPart = useCallback((partName: string) => {
    setPendingEditPart(`Modify the ${partName} part: `);
    setSelectedPartName(null); // dismiss overlay once editing starts
  }, []);

  // Params for the selected part — re-computed on every code change.
  const partParams = useMemo(
    () => (selectedPartName && code ? extractPartParams(code, selectedPartName) : []),
    [code, selectedPartName],
  );

  const onPartParamChange = useCallback(
    (param: PartParam, newValue: number) => {
      const newCode = applyParamEdit(code, param.charStart, param.charEnd, newValue);
      setCode(newCode);
      renderCode(newCode);
    },
    [code, renderCode],
  );

  useEffect(() => {
    let cancelled = false;
    setError(null);
    kernel
      .init()
      .then(() => { if (!cancelled) setKernelReady(true); })
      .catch((e) => { if (!cancelled) setError(`Kernel init failed: ${(e as Error).message}`); });
    return () => { cancelled = true; };
  }, [kernel]);

  // Live DSL preview — re-render 700ms after the user stops typing in the code editor.
  useEffect(() => {
    if (!kernelReady || busy || !code.trim()) return;
    const t = setTimeout(() => renderCode(code), 700);
    return () => clearTimeout(t);
  }, [code, kernelReady, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Recompute DFM whenever the model or the selected material changes.
  useEffect(() => {
    setDfmResult(mesh ? analyzeDfm(mesh, dfmMaterial) : null);
  }, [mesh, dfmMaterial]);

  /* ─── CAD export ──────────────────────────────────────────────────────── */

  const triggerDownload = useCallback(
    (bytes: Uint8Array, filename: string, mime: string) => {
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const blob = new Blob([buf], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = filename; a.click();
      URL.revokeObjectURL(url);
    },
    [],
  );

  const slug = prompt.replace(/\s+/g, "-").toLowerCase();

  const onDownloadStep = useCallback(async () => {
    if (!(kernel instanceof OpenCascadeKernel)) return;
    setStepExporting(true); setError(null);
    try {
      const bytes = lastMultiBody
        ? kernel.exportStepMultiBody(lastMultiBody)
        : lastNode ? kernel.exportStep(lastNode) : null;
      if (!bytes) return;
      const v = validateExport(bytes, "step");
      if (!v.ok) throw new Error(v.error);
      triggerDownload(bytes, `${slug}.step`, "application/octet-stream");
    } catch (e) { setError(`STEP export failed: ${(e as Error).message}`);
    } finally { setStepExporting(false); }
  }, [lastNode, lastMultiBody, kernel, slug, triggerDownload]);

  const onDownloadStl = useCallback(async () => {
    if (!lastNode || !(kernel instanceof OpenCascadeKernel)) return;
    setStlExporting(true); setError(null);
    try {
      const bytes = kernel.exportStl(lastNode);
      const v = validateExport(bytes, "stl");
      if (!v.ok) throw new Error(v.error);
      triggerDownload(bytes, `${slug}.stl`, "model/stl");
    } catch (e) { setError(`STL export failed: ${(e as Error).message}`);
    } finally { setStlExporting(false); }
  }, [lastNode, kernel, slug, triggerDownload]);

  const onDownloadBrep = useCallback(async () => {
    if (!lastNode || !(kernel instanceof OpenCascadeKernel)) return;
    setBrepExporting(true); setError(null);
    try {
      const bytes = kernel.exportBrep(lastNode);
      const v = validateExport(bytes, "brep");
      if (!v.ok) throw new Error(v.error);
      triggerDownload(bytes, `${slug}.brep`, "application/octet-stream");
    } catch (e) { setError(`BREP export failed: ${(e as Error).message}`);
    } finally { setBrepExporting(false); }
  }, [lastNode, kernel, slug, triggerDownload]);

  const onDownloadIges = useCallback(async () => {
    if (!lastNode || !(kernel instanceof OpenCascadeKernel)) return;
    setIgesExporting(true); setError(null);
    try {
      const bytes = kernel.exportIges(lastNode);
      const v = validateExport(bytes, "iges");
      if (!v.ok) throw new Error(v.error);
      triggerDownload(bytes, `${slug}.igs`, "application/octet-stream");
    } catch (e) { setError(`IGES export failed: ${(e as Error).message}`);
    } finally { setIgesExporting(false); }
  }, [lastNode, kernel, slug, triggerDownload]);

  const onDownloadStp = useCallback(async () => {
    if (!(kernel instanceof OpenCascadeKernel)) return;
    setStpExporting(true); setError(null);
    try {
      const bytes = lastMultiBody
        ? kernel.exportStepMultiBody(lastMultiBody)
        : lastNode ? kernel.exportStep(lastNode) : null;
      if (!bytes) return;
      const v = validateExport(bytes, "step");
      if (!v.ok) throw new Error(v.error);
      triggerDownload(bytes, `${slug}.stp`, "application/octet-stream");
    } catch (e) { setError(`STP export failed: ${(e as Error).message}`);
    } finally { setStpExporting(false); }
  }, [lastNode, lastMultiBody, kernel, slug, triggerDownload]);

  const onDownloadFcstd = useCallback(async () => {
    if (!lastNode && !lastMultiBody) return;
    setFcstdExporting(true); setError(null);
    try {
      // Multi-body models (assembly/body DSL): export each named body separately
      // so FreeCAD shows chassis, keyboard, trackpad… instead of a single Fusion015.
      const result = lastMultiBody
        ? exportFcstdParametricMultiBody(lastMultiBody.bodies, prompt || slug)
        : exportFcstdParametric(lastNode!, prompt || slug);

      if (!result.supported) {
        // Entirely unsupported (e.g. pure extrude model) — fall back to BREP
        if (kernel instanceof OpenCascadeKernel && lastNode) {
          const bytes = kernel.exportFcstd(lastNode);
          triggerDownload(bytes, `${slug}.FCStd`, "application/zip");
          setError("Exported as read-only geometry (model uses complex features). Edit in BNC Arc AI.");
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
  }, [lastNode, lastMultiBody, kernel, slug, prompt, triggerDownload]);

  const onDownloadDrawing = useCallback(() => {
    setError(null);
    const meta = {
      name: prompt || "part",
      bbox: dfmResult?.stats.bbox ?? null,
      triangleCount: dfmResult?.stats.triangleCount,
    };
    try {
      // Prefer a true vector engineering drawing via OCCT hidden-line removal.
      if (lastNode && kernel instanceof OpenCascadeKernel) {
        try {
          const views = kernel.exportDrawingViews(lastNode);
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
  }, [prompt, dfmResult, lastNode, kernel]);

  const onExport = useCallback((format: ExportFormat) => {
    if (format === "step")  void onDownloadStep();
    else if (format === "stp")   void onDownloadStp();
    else if (format === "stl")   void onDownloadStl();
    else if (format === "brep")  void onDownloadBrep();
    else if (format === "iges")  void onDownloadIges();
    else if (format === "fcstd") void onDownloadFcstd();
    else if (format === "drawing") onDownloadDrawing();
  }, [onDownloadStep, onDownloadStp, onDownloadStl, onDownloadBrep, onDownloadIges, onDownloadFcstd, onDownloadDrawing]);

  /* ─── STEP import + reconstruction ──────────────────────────────────── */

  const onReconstructStep = useCallback(
    async (file: File) => {
      if (!(kernel instanceof OpenCascadeKernel)) return;
      setReconstructing(true); setError(null);
      setReconstructResult(null); setParamDefs([]); setParamValues({});
      engineRef.current = null;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const result = kernel.reconstructStep(bytes);
        setReconstructResult(result);
        setCode(result.dsl);
        engineRef.current = new RegenEngine();
        const regenResult = engineRef.current.run(result.dsl, {});
        applyResult(regenResult, { provider: undefined, model: "OCCT (reconstruct)", attempts: 1 });
      } catch (e) {
        setError(`Reconstruction failed: ${(e as Error).message}`);
      } finally { setReconstructing(false); }
    },
    [kernel, applyResult],
  );

  const anyExporting = stepExporting || stlExporting || brepExporting || igesExporting || stpExporting || fcstdExporting;
  const hasModel = !!lastNode && kernel instanceof OpenCascadeKernel;

  return (
    <TopoProvider topologyMap={topologyMap}>
    <SelectionProvider>
    <>
    <div className="app">

      {/* ── Topbar ─────────────────────────────────────────────── */}
      <header className="topbar">
        <div className="brand">
          <img src={logo} alt="BNC ARC" className="brand-logo" />
          <span className="brand-name">BNC ARC</span>
        </div>
        <div className="topbar-right">
          <ExportMenu
            disabled={!hasModel || !kernelReady}
            exporting={anyExporting}
            onExport={onExport}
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
            </>
          )}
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
          onCodeChange={setCode}
          onRun={() => renderCode(code)}
          kernelReady={kernelReady}
          codeRef={codeRef}
          paramDefs={paramDefs}
          paramValues={paramValues}
          onParamChange={onParamChange}
          dfmResult={dfmResult}
          dfmMaterial={dfmMaterial}
          onDfmMaterialChange={setDfmMaterial}
        />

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

          {/* Empty state */}
          {!mesh && !busy && (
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
            modelName={prompt || undefined}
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

        {/* Right — Chat / Converter / DFM tools */}
        <LeftPanel
          messages={messages}
          onSend={onSend}
          onSkipClarify={onSkipClarify}
          pendingEditPart={pendingEditPart}
          onPendingEditPartConsumed={() => setPendingEditPart(null)}
          busy={busy}
          kernelReady={kernelReady}
          genStatus={genStatus}
          genFailed={genFailed}
          samples={SAMPLES}
          kernel={kernel}
        />

      </div>
    </div>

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
