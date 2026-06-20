import React, { useEffect, useState } from "react";
import type { MutableRefObject } from "react";
import { ListTree, Code2, SlidersHorizontal, Play, ShieldCheck } from "lucide-react";
import { FeatureTree } from "./FeatureTree";
import { ParamPanel } from "./ParamPanel";
import { DfmPanel } from "./DfmPanel";
import type { StepRecord } from "../cad/regen/types";
import type { ParamDef, ParamValues } from "../cad/params";
import type { ReconstructResult } from "../reconstruct";
import type { DfmResult, DfmMaterial } from "../cad/dfm";

type TabName = "tree" | "code" | "params" | "dfm";

interface Props {
  steps: StepRecord[];
  onSelectLine: (line: number) => void;
  reconstructResult: ReconstructResult | null;
  code: string;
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
}

export function RightTabs({
  steps, onSelectLine, reconstructResult,
  code, onCodeChange, onRun, kernelReady, codeRef,
  paramDefs, paramValues, onParamChange,
  dfmResult, dfmMaterial, onDfmMaterialChange,
}: Props) {
  const [tab, setTab] = useState<TabName>("code");
  const [pendingLine, setPendingLine] = useState<number | null>(null);

  // After switching to the Code tab for a tree selection, apply it once visible.
  useEffect(() => {
    if (tab === "code" && pendingLine !== null) {
      onSelectLine(pendingLine);
      setPendingLine(null);
    }
  }, [tab, pendingLine, onSelectLine]);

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
  ];

  return (
    <div className="rtabs">
      <div className="rtab-bar" role="tablist">
        {tabs.map(({ name, label, icon: Icon, badge, badgeSev }) => (
          <button
            key={name}
            role="tab"
            aria-selected={tab === name}
            className={`rtab${tab === name ? " rtab-active" : ""}`}
            onClick={() => setTab(name)}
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
      <div className={`rtab-panel${tab === "tree" ? "" : " rtab-panel-hidden"}`}>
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

      <div className={`rtab-panel rtab-panel-code${tab === "code" ? "" : " rtab-panel-hidden"}`}>
        <div className="editor-head">
          <h2>DSL code</h2>
          <button className="btn" disabled={!kernelReady} onClick={onRun}>
            <Play size={10} fill="currentColor" /> Run
          </button>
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
          placeholder="// generated DSL appears here — edit and press Run (Ctrl/Cmd+Enter)"
        />
        <p className="hint">
          Primitives: <code>box(w,d,h)</code> <code>cylinder(h,r)</code>{" "}
          <code>sphere(r)</code> · Sketch: <code>sketch()</code>{" "}
          <code>extrude(sk,d)</code> <code>revolve(sk,°)</code>{" "}
          · Ops: <code>fillet(s,r)</code> <code>chamfer(s,d)</code>{" "}
          · Params: <code>Param.number("label",def)</code>
        </p>
      </div>

      <div className={`rtab-panel${tab === "dfm" ? "" : " rtab-panel-hidden"}`}>
        <DfmPanel result={dfmResult} material={dfmMaterial} onMaterialChange={onDfmMaterialChange} />
      </div>

      <div className={`rtab-panel${tab === "params" ? "" : " rtab-panel-hidden"}`}>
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
    </div>
  );
}
