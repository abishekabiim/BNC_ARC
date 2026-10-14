import React, { useCallback, useEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { ListTree, Code2, SlidersHorizontal, Play, ShieldCheck, Edit3, ImagePlus, GraduationCap, History } from "lucide-react";
import { FeatureTree } from "./FeatureTree";
import { ParamPanel } from "./ParamPanel";
import { DfmPanel } from "./DfmPanel";
import { ImageAnglesPanel } from "./ImageAnglesPanel";
import type { StepRecord } from "../cad/regen/types";
import type { ParamDef, ParamValues } from "../cad/params";
import type { ReconstructResult } from "../reconstruct";
import type { DfmResult, DfmMaterial } from "../cad/dfm";

/** Modules that fill the content area beside the nav instead of opening a panel in it. */
export type WorkspacePage = "training" | "recent";
type TabName = "tree" | "code" | "params" | "dfm" | "edit" | "angles" | WorkspacePage;
const isPage = (name: TabName): name is WorkspacePage => name === "training" || name === "recent";

interface Props {
  steps: StepRecord[];
  onSelectLine: (line: number) => void;
  reconstructResult: ReconstructResult | null;
  code: string;
  codeLanguage?: "dsl" | "python";
  onCodeChange: (code: string) => void;
  onRun: () => void;
  kernelReady: boolean;
  codeRef: MutableRefObject<HTMLTextAreaElement | null>;
  paramDefs: ParamDef[];
  paramValues: ParamValues;
  onParamChange: (label: string, value: number) => void;
  dfmResult: DfmResult | null;
  dfmMaterial: DfmMaterial;
  onDfmMaterialChange: (m: DfmMaterial) => void;
  /** Mount point for the viewport's edit controls (view/render/resize/parts),
   *  portaled here from Viewer.tsx so they render inside this tab instead of
   *  floating over the 3D viewport. Callback ref — Viewer re-renders once set. */
  editPanelRef: (el: HTMLDivElement | null) => void;
  /** "Use in AI Chat" from the Image Generate tab — sends the photo + the
   *  6 rendered-angle screenshots as a prompt to kick off/refine CAD generation. */
  onUseAnglesInChat?: (text: string, images: { base64: string; mimeType: string; label: string }[], previewUrls: string[]) => void;
  /** Image Generate tab: generate a first-pass model from the uploaded photo,
   *  then return real screenshots of it from 6 standard angles. */
  onGenerateAndCapture: (image: { base64: string; mimeType: string }, name: string) => Promise<{ label: string; dataUrl: string }[]>;
  /** Image Generate tab, "Generate Image" mode: AI-generate a reference photo from a text description. */
  onGenerateImage?: (name: string) => Promise<{ base64: string; mimeType: string }>;
  /** Open a full-screen workspace — Training, Recent Projects (fills the content
   *  area; the left nav stays visible so it isn't a separate page). */
  onOpenPage?: (page: WorkspacePage) => void;
  /** Close the workspace — called when another tab is picked while it's open. */
  onClosePage?: () => void;
  /** The workspace that is open, if any (so its nav tab shows active). */
  page?: WorkspacePage | null;
}

export function RightTabs({
  steps, onSelectLine, reconstructResult,
  code, codeLanguage = "dsl", onCodeChange, onRun, kernelReady, codeRef,
  paramDefs, paramValues, onParamChange,
  dfmResult, dfmMaterial, onDfmMaterialChange,
  editPanelRef, onUseAnglesInChat, onGenerateAndCapture, onGenerateImage, onOpenPage,
  onClosePage, page = null,
}: Props) {
  // null = collapsed — sidebar alone is shown, no content pane reserved.
  // Clicking the already-active tab collapses it; clicking another opens it.
  const [tab, setTab] = useState<TabName | null>("code");
  const [pendingLine, setPendingLine] = useState<number | null>(null);

  // After switching to the Code tab for a tree selection, apply it once visible.
  useEffect(() => {
    if (tab === "code" && pendingLine !== null) {
      onSelectLine(pendingLine);
      setPendingLine(null);
    }
  }, [tab, pendingLine, onSelectLine]);

  // ── Drag-to-resize (right edge) ──────────────────────────────────────────
  // Only meaningful when a tab is open — collapsed width is fixed (sidebar only).
  const PANEL_MIN = 260;
  const PANEL_MAX = 640;
  const [panelWidth, setPanelWidth] = useState(370);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const onResizePointerDown = useCallback((e: React.PointerEvent) => {
    if (tab === null) return; // nothing to resize while collapsed
    dragRef.current = { startX: e.clientX, startWidth: panelWidth };
    setDragging(true);
    e.preventDefault();
  }, [tab, panelWidth]);

  useEffect(() => {
    if (!dragging) return;
    // Fast drags can otherwise select page text (code textarea, chat, etc.)
    // as the pointer sweeps over other elements mid-drag.
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const delta = e.clientX - dragRef.current.startX;
      const next = Math.min(PANEL_MAX, Math.max(PANEL_MIN, dragRef.current.startWidth + delta));
      setPanelWidth(next);
    };
    const onUp = () => { dragRef.current = null; setDragging(false); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging]);

  const dfmBadge = dfmResult
    ? dfmResult.errorCount + dfmResult.warningCount || undefined
    : undefined;

  const tabs: { name: TabName; label: string; icon: typeof Code2; badge?: number; badgeSev?: "error" | "warn" }[] = [
    { name: "tree",   label: "Tree",   icon: ListTree },
    { name: "code",   label: "Code",   icon: Code2 },
    { name: "params", label: "Params", icon: SlidersHorizontal, badge: paramDefs.length || undefined },
    {
      name: "dfm", label: "DFM", icon: ShieldCheck,
      badge: dfmBadge,
      badgeSev: dfmResult?.errorCount ? "error" : dfmResult?.warningCount ? "warn" : undefined,
    },
    { name: "edit", label: "Edit", icon: Edit3 },
    { name: "angles", label: "Image Generate", icon: ImagePlus },
    { name: "training", label: "Training", icon: GraduationCap },
    { name: "recent", label: "Recent Projects", icon: History },
  ];

  // While a workspace (Training, Recent Projects) is open we show only the
  // vertical nav (no content panel) so it doesn't sit beside the full-screen page.
  const activeTab = page ? null : tab;

  return (
    <div
      className={`rtabs${activeTab === null ? " rtabs-collapsed" : ""}${dragging ? " rtabs-resizing" : ""}`}
      style={activeTab !== null ? { width: panelWidth } : undefined}
    >
      <div className="rtab-bar" role="tablist">
        {tabs.map(({ name, label, icon: Icon, badge, badgeSev }) => (
          <button
            key={name}
            role="tab"
            aria-selected={isPage(name) ? page === name : (!page && tab === name)}
            className={`rtab${(isPage(name) ? page === name : (!page && tab === name)) ? " rtab-active" : ""}`}
            onClick={() => {
              // A workspace fills the content area rather than toggling a sidebar
              // panel — open it and leave the current tab state untouched.
              if (isPage(name)) { onOpenPage?.(name); return; }
              // Picking any other module closes the workspace and shows that panel.
              onClosePage?.();
              setTab((t) => (t === name ? null : name));
            }}
          >
            <Icon size={13} />
            {label}
            {badge !== undefined && (
              <span className={`rtab-badge${badgeSev ? ` rtab-badge-${badgeSev}` : ""}`}>{badge}</span>
            )}
          </button>
        ))}
      </div>

      {/* Panels stay mounted so the code textarea ref/selection survive tab switches. */}
      <div className={`rtab-panel${activeTab === "tree" ? "" : " rtab-panel-hidden"}`}>
        {steps.length === 0 ? (
          <div className="rtab-empty">
            <ListTree size={20} />
            <p>No features yet</p>
            <p className="rtab-empty-sub">Generate or run DSL code to populate the feature tree.</p>
          </div>
        ) : (
          <FeatureTree
            steps={steps}
            onSelectLine={(line) => {
              setTab("code");
              setPendingLine(line);
            }}
          />
        )}
        {reconstructResult && (
          <div className="reconstruct-info">
            <div className="reconstruct-title">Reconstruction report</div>
            <div className="reconstruct-stats">
              <span>{reconstructResult.faceCount} faces</span>
              <span>{reconstructResult.planeFaceCount} planes</span>
              <span>{reconstructResult.cylFaceCount} cylinders</span>
              {reconstructResult.otherFaceCount > 0 && (
                <span className="warn">{reconstructResult.otherFaceCount} other</span>
              )}
              <span>
                {reconstructResult.features.length} feature
                {reconstructResult.features.length !== 1 ? "s" : ""}
              </span>
            </div>
            <div className="reconstruct-bbox">
              BBox: {reconstructResult.boundingBox.width.toFixed(1)} ×{" "}
              {reconstructResult.boundingBox.depth.toFixed(1)} ×{" "}
              {reconstructResult.boundingBox.height.toFixed(1)} mm
            </div>
            {reconstructResult.warnings.length > 0 && (
              <div className="reconstruct-warnings">
                {reconstructResult.warnings.map((w, i) => (
                  <div key={i} className="reconstruct-warning">⚠ {w}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className={`rtab-panel rtab-panel-code${activeTab === "code" ? "" : " rtab-panel-hidden"}`}>
        <div className="editor-head">
          <h2>{codeLanguage === "python" ? "Python (CadQuery)" : "DSL code"}</h2>
          {codeLanguage === "python" ? (
            <button
              className="btn"
              disabled={!code.trim()}
              title={code.trim() ? "Run this CadQuery code server-side and update the model" : "Nothing to run yet"}
              onClick={onRun}
            >
              <Play size={10} fill="currentColor" /> Run
            </button>
          ) : (
            <button
              className="btn"
              disabled={!kernelReady || !/\b(box|cylinder|sphere|extrude|revolve)\s*\(/.test(code)}
              title={/\b(box|cylinder|sphere|extrude|revolve)\s*\(/.test(code)
                ? "Build the model from this DSL"
                : "Add a shape (box / cylinder / sphere / extrude / revolve) to run"}
              onClick={onRun}
            >
              <Play size={10} fill="currentColor" /> Run
            </button>
          )}
        </div>
        <textarea
          ref={codeRef as React.RefObject<HTMLTextAreaElement>}
          className="code"
          value={code}
          spellCheck={false}
          onChange={(e) => onCodeChange(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") onRun();
          }}
          placeholder={codeLanguage === "python"
            ? "# CadQuery Python — edit and press Run (Ctrl/Cmd+Enter) to rebuild"
            : "// generated DSL appears here — edit and press Run (Ctrl/Cmd+Enter)"}
        />
        <p className="hint">
          Primitives: <code>box(w,d,h)</code> <code>cylinder(h,r)</code>{" "}
          <code>sphere(r)</code> · Sketch: <code>sketch()</code>{" "}
          <code>extrude(sk,d)</code> <code>revolve(sk,°)</code>{" "}
          · Ops: <code>fillet(s,r)</code> <code>chamfer(s,d)</code>{" "}
          · Params: <code>Param.number("label",def)</code>
        </p>
      </div>

      <div className={`rtab-panel${activeTab === "dfm" ? "" : " rtab-panel-hidden"}`}>
        <DfmPanel result={dfmResult} material={dfmMaterial} onMaterialChange={onDfmMaterialChange} />
      </div>

      <div className={`rtab-panel${activeTab === "params" ? "" : " rtab-panel-hidden"}`}>
        {paramDefs.length === 0 ? (
          <div className="rtab-empty">
            <SlidersHorizontal size={20} />
            <p>No parameters</p>
            <p className="rtab-empty-sub">
              Generated models expose key dimensions as live sliders automatically.
              You can also add them manually:
            </p>
            <pre className="rtab-empty-code">{`W = Param.number("Width", 330)
H = Param.number("Height", 95)
R = Param.number("Fillet", 4, 0, 20)`}</pre>
          </div>
        ) : (
          <ParamPanel defs={paramDefs} values={paramValues} onChange={onParamChange} />
        )}
      </div>

      {/* Portal target — Viewer.tsx renders the view/render/resize/parts controls
          here instead of floating them over the 3D viewport. */}
      <div className={`rtab-panel edit-tab-content${activeTab === "edit" ? "" : " rtab-panel-hidden"}`} ref={editPanelRef} />

      <div className={`rtab-panel${activeTab === "angles" ? "" : " rtab-panel-hidden"}`}>
        <ImageAnglesPanel onUseInChat={onUseAnglesInChat} onGenerateAndCapture={onGenerateAndCapture} onGenerateImage={onGenerateImage} />
      </div>

      {activeTab !== null && (
        <div
          className="rtabs-resize-handle"
          onPointerDown={onResizePointerDown}
          title="Drag to resize"
        />
      )}
    </div>
  );
}
