import { useCallback, useEffect, useRef, useState } from "react";
import { Upload, LoaderCircle, Zap, Cpu, AlertTriangle, CheckCircle, Info, ChevronDown, ChevronRight } from "lucide-react";
import {
  MATERIALS, parseStepFile, runDFMAnalysis, buildLocalReport,
  type DFMConfig, type DFMIssue, type DFMReport, type StepGeometry,
} from "../cad/injection-dfm";

/* ─── Sub-components ─────────────────────────────────────────────────────────── */

function ScoreRing({ score, status }: { score: number; status: DFMReport["overall_status"] }) {
  const r = 30, circ = 2 * Math.PI * r;
  const fill = circ - (score / 100) * circ;
  const colour = status === "PASS" ? "var(--green)" : status === "FAIL" ? "var(--red)" : "var(--orange)";
  return (
    <div className="idfm-score-ring-wrap">
      <svg width="76" height="76" viewBox="0 0 76 76">
        <circle cx="38" cy="38" r={r} fill="none" stroke="rgba(236,231,208,0.10)" strokeWidth="7" />
        <circle
          cx="38" cy="38" r={r} fill="none"
          stroke={colour} strokeWidth="7"
          strokeDasharray={circ} strokeDashoffset={fill}
          strokeLinecap="round"
          transform="rotate(-90 38 38)"
          style={{ transition: "stroke-dashoffset 0.6s ease" }}
        />
        <text x="38" y="41" textAnchor="middle" dominantBaseline="middle"
          fill={colour} fontSize="14" fontWeight="700" fontFamily="Inter,sans-serif">
          {score}
        </text>
      </svg>
      <span className={`idfm-status-chip idfm-status-${status.toLowerCase()}`}>{status}</span>
    </div>
  );
}

function DistBar({ segments }: { segments: { label: string; pct: number; colour: string }[] }) {
  return (
    <div className="idfm-dist-bar">
      {segments.filter(s => s.pct > 0.5).map((s, i) => (
        <div
          key={i}
          className="idfm-dist-seg"
          style={{ width: `${s.pct}%`, background: s.colour }}
          title={`${s.label}: ${s.pct.toFixed(0)}%`}
        />
      ))}
    </div>
  );
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const colour = value >= 80 ? "var(--green)" : value >= 55 ? "var(--orange)" : "var(--red)";
  return (
    <div className="idfm-score-bar-row">
      <span className="idfm-score-bar-label">{label}</span>
      <div className="idfm-score-bar-track">
        <div className="idfm-score-bar-fill" style={{ width: `${value}%`, background: colour }} />
      </div>
      <span className="idfm-score-bar-val" style={{ color: colour }}>{value}</span>
    </div>
  );
}

function IssueCard({ issue }: { issue: DFMIssue }) {
  const [open, setOpen] = useState(false);
  const sevClass = `idfm-sev-${issue.severity.toLowerCase()}`;
  const icon =
    issue.severity === "CRITICAL" ? <AlertTriangle size={11} /> :
    issue.severity === "WARNING"  ? <AlertTriangle size={11} /> :
    issue.severity === "PASS"     ? <CheckCircle size={11} /> :
    <Info size={11} />;

  return (
    <div className={`idfm-issue ${sevClass}`}>
      <button className="idfm-issue-header" onClick={() => setOpen(o => !o)}>
        <span className={`idfm-sev-icon ${sevClass}`}>{icon}</span>
        <span className="idfm-issue-title">{issue.title}</span>
        <span className="idfm-issue-meas">{issue.measured_value}</span>
        {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
      </button>
      {open && (
        <div className="idfm-issue-body">
          <div className="idfm-issue-row">
            <span className="idfm-issue-key">Required</span>
            <span>{issue.required_value}</span>
          </div>
          <div className="idfm-issue-row">
            <span className="idfm-issue-key">Location</span>
            <span>{issue.location}</span>
          </div>
          <p className="idfm-issue-desc">{issue.description}</p>
          <div className="idfm-issue-rec">
            <span className="idfm-issue-key">Fix</span>
            <span>{issue.recommendation}</span>
          </div>
          <div className="idfm-issue-footer">
            <span className="idfm-chip-cat">{issue.category}</span>
            <span className={`idfm-chip-effort idfm-effort-${issue.effort.toLowerCase()}`}>{issue.effort} effort</span>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Configure Tab ──────────────────────────────────────────────────────────── */

const SURFACE_FINISHES = ["Smooth (SPI A1)", "Matte (SPI B2)", "Textured (SPI D1)", "High Gloss (SPI A2)"];
const PULL_DIRECTIONS  = ["+Z", "+Y", "+X"];

function ConfigureTab({
  config, onConfig, apiKey, onApiKey,
  onFileLoad, running, onAnalyse, onLocal, hasGeometry,
}: {
  config: DFMConfig;
  onConfig: (c: Partial<DFMConfig>) => void;
  apiKey: string;
  onApiKey: (k: string) => void;
  onFileLoad: (file: File) => void;
  running: boolean;
  onAnalyse: () => void;
  onLocal: () => void;
  hasGeometry: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFile = useCallback((f: File) => { onFileLoad(f); }, [onFileLoad]);

  return (
    <div className="idfm-configure">
      {/* STEP file upload */}
      <div className="idfm-section">
        <div className="idfm-section-title">STEP File</div>
        <input
          ref={fileRef} type="file" accept=".step,.stp"
          style={{ display: "none" }}
          onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }}
        />
        <div
          className={`idfm-dropzone${dragging ? " idfm-dropzone-active" : ""}`}
          role="button" tabIndex={0}
          onClick={() => fileRef.current?.click()}
          onKeyDown={e => { if (e.key === "Enter" || e.key === " ") fileRef.current?.click(); }}
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
        >
          <Upload size={22} strokeWidth={1.4} className="idfm-drop-icon" />
          <span className="idfm-drop-label">{dragging ? "Drop to load" : "Drop STEP or click to browse"}</span>
          <span className="idfm-drop-hint">.step / .stp files</span>
        </div>
      </div>

      {/* Material */}
      <div className="idfm-section">
        <div className="idfm-section-title">Material</div>
        <div className="idfm-material-grid">
          {Object.entries(MATERIALS).map(([key, mat]) => (
            <button
              key={key}
              className={`idfm-material-tile${config.material === key ? " idfm-material-active" : ""}`}
              onClick={() => onConfig({ material: key })}
            >
              <span className="idfm-mat-name">{mat.name}</span>
              <span className="idfm-mat-wall">{mat.minWall}–{mat.maxWall}</span>
            </button>
          ))}
        </div>
        {config.material && (
          <div className="idfm-mat-detail">
            {(() => {
              const m = MATERIALS[config.material]!;
              return `Shrink: ${m.shrink}% · Warp: ${m.warpRisk} · ${m.moldTemp} · ${m.injPress}`;
            })()}
          </div>
        )}
      </div>

      {/* Settings */}
      <div className="idfm-section">
        <div className="idfm-section-title">Process Settings</div>
        <div className="idfm-field">
          <label className="idfm-field-label">Draft Angle Target (°)</label>
          <input
            type="number" min="0.5" max="5" step="0.5"
            className="idfm-input"
            value={config.draftTarget}
            onChange={e => onConfig({ draftTarget: parseFloat(e.target.value) || 1.5 })}
          />
        </div>
        <div className="idfm-field">
          <label className="idfm-field-label">Surface Finish</label>
          <select className="idfm-input" value={config.surfaceFinish}
            onChange={e => onConfig({ surfaceFinish: e.target.value })}>
            {SURFACE_FINISHES.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
        <div className="idfm-field">
          <label className="idfm-field-label">Pull Direction</label>
          <div className="idfm-pull-row">
            {PULL_DIRECTIONS.map(d => (
              <button key={d}
                className={`idfm-pull-btn${config.pullDirection === d ? " idfm-pull-active" : ""}`}
                onClick={() => onConfig({ pullDirection: d })}
              >{d}</button>
            ))}
          </div>
        </div>
      </div>

      {/* API key */}
      <div className="idfm-section">
        <div className="idfm-section-title">AI API Key <span className="idfm-optional">(for AI report)</span></div>
        <input
          type="password" className="idfm-input" placeholder="Paste your API key…"
          value={apiKey} onChange={e => onApiKey(e.target.value)}
          autoComplete="off"
        />
        <div className="idfm-api-note">Stored in memory only — never persisted.</div>
      </div>

      {/* Actions */}
      <div className="idfm-section idfm-actions">
        <button
          className="idfm-btn-primary"
          disabled={!hasGeometry || running || !apiKey.trim()}
          onClick={onAnalyse}
        >
          {running
            ? <><LoaderCircle size={13} className="spin" /> Analysing…</>
            : <><Zap size={13} /> Analyse with AI</>}
        </button>
        <button
          className="idfm-btn-secondary"
          disabled={!hasGeometry || running}
          onClick={onLocal}
        >
          <Cpu size={13} /> Local Analysis
        </button>
        {!hasGeometry && (
          <div className="idfm-hint">Upload a STEP file first to run analysis.</div>
        )}
      </div>
    </div>
  );
}

/* ─── Geometry Tab ───────────────────────────────────────────────────────────── */

function GeometryTab({ g, config }: { g: StepGeometry; config: DFMConfig }) {
  const mat = MATERIALS[config.material]!;
  return (
    <div className="idfm-geometry">

      {/* Bounding box */}
      <div className="idfm-card">
        <div className="idfm-card-title">Bounding Box</div>
        <div className="idfm-bbox">
          <div className="idfm-bbox-dim"><span>W</span><strong>{g.dx.toFixed(1)}</strong><span>mm</span></div>
          <div className="idfm-bbox-sep">×</div>
          <div className="idfm-bbox-dim"><span>D</span><strong>{g.dy.toFixed(1)}</strong><span>mm</span></div>
          <div className="idfm-bbox-sep">×</div>
          <div className="idfm-bbox-dim"><span>H</span><strong>{g.dz.toFixed(1)}</strong><span>mm</span></div>
        </div>
        <div className="idfm-meta-row">
          <span>{g.faceCount} faces</span>
          <span>{g.vertexCount.toLocaleString()} vertices</span>
          <span>{g.volume.toFixed(1)} cm³</span>
        </div>
      </div>

      {/* Wall thickness */}
      <div className="idfm-card">
        <div className="idfm-card-title">Wall Thickness</div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Min (p10)</span>
          <span className={`idfm-kv-val ${g.wallMin < mat.minWall ? "idfm-val-bad" : "idfm-val-ok"}`}>
            {g.wallMin.toFixed(2)} mm
          </span>
        </div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Nominal (p50)</span>
          <span className="idfm-kv-val">{g.wallNominal.toFixed(2)} mm</span>
        </div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Max (p90)</span>
          <span className={`idfm-kv-val ${g.wallMax > mat.maxWall ? "idfm-val-warn" : "idfm-val-ok"}`}>
            {g.wallMax.toFixed(2)} mm
          </span>
        </div>
        <div className="idfm-kv-row idfm-kv-limit">
          <span className="idfm-kv-label">Spec ({config.material})</span>
          <span className="idfm-kv-muted">{mat.minWall}–{mat.maxWall} mm</span>
        </div>
        <div className="idfm-dist-label">
          <span style={{ color: "var(--red)" }}>{"<1"}</span>
          <span>1–2.5</span>
          <span>2.5–4</span>
          <span style={{ color: "var(--orange)" }}>{"4+"}</span>
        </div>
        <DistBar segments={[
          { label: "< 1 mm",   pct: g.wallDistrib.below1,  colour: "var(--red)" },
          { label: "1–2.5 mm", pct: g.wallDistrib.w1to2p5,  colour: "var(--green)" },
          { label: "2.5–4 mm", pct: g.wallDistrib.w2p5to4,  colour: "var(--blue-hover)" },
          { label: "> 4 mm",   pct: g.wallDistrib.above4,   colour: "var(--orange)" },
        ]} />
      </div>

      {/* Draft angles */}
      <div className="idfm-card">
        <div className="idfm-card-title">Draft Angles</div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Minimum</span>
          <span className={`idfm-kv-val ${g.draftMin < config.draftTarget ? "idfm-val-bad" : "idfm-val-ok"}`}>
            {g.draftMin.toFixed(2)}°
          </span>
        </div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Faces failing</span>
          <span className={`idfm-kv-val ${g.draftFailCount > 0 ? "idfm-val-bad" : "idfm-val-ok"}`}>
            {g.draftFailCount} / {g.draftFaceCount}
          </span>
        </div>
        <div className="idfm-dist-label">
          <span style={{ color: "var(--red)" }}>0°</span>
          <span style={{ color: "var(--orange)" }}>low</span>
          <span style={{ color: "var(--green)" }}>ok</span>
          <span>part.</span>
        </div>
        <DistBar segments={[
          { label: "Vertical (0°)", pct: g.draftDistrib.vertical,  colour: "var(--red)" },
          { label: "Low draft",     pct: g.draftDistrib.lowDraft,  colour: "var(--orange)" },
          { label: "Adequate",      pct: g.draftDistrib.adequate,  colour: "var(--green)" },
          { label: "Parting",       pct: g.draftDistrib.parting,   colour: "rgba(236,231,208,0.22)" },
        ]} />
      </div>

      {/* Features */}
      <div className="idfm-card">
        <div className="idfm-card-title">Features</div>
        <div className="idfm-feature-grid">
          <div className="idfm-feat"><span className="idfm-feat-val">{g.bossCount}</span><span>Bosses</span></div>
          <div className="idfm-feat"><span className="idfm-feat-val">{g.ribCount}</span><span>Ribs</span></div>
          <div className={`idfm-feat ${g.undercutFaces > 0 ? "idfm-feat-warn" : ""}`}>
            <span className="idfm-feat-val">{g.undercutFaces}</span><span>Undercuts</span>
          </div>
          <div className={`idfm-feat ${g.sharpEdges > 3 ? "idfm-feat-warn" : ""}`}>
            <span className="idfm-feat-val">{g.sharpEdges}</span><span>Sharp edges</span>
          </div>
        </div>
        {g.sideActionNeeded && (
          <div className="idfm-flag-warn">Side action required</div>
        )}
      </div>

      {/* Flow metrics */}
      <div className="idfm-card">
        <div className="idfm-card-title">Flow Metrics</div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Flow L/T ratio</span>
          <span className={`idfm-kv-val ${g.flowLTratio > mat.flowLTmax ? "idfm-val-bad" : "idfm-val-ok"}`}>
            {g.flowLTratio.toFixed(1)} <span className="idfm-kv-muted">/ {mat.flowLTmax} max</span>
          </span>
        </div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Surface area</span>
          <span className="idfm-kv-val">{g.surfaceArea.toFixed(1)} cm²</span>
        </div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Symmetry X / Y</span>
          <span className="idfm-kv-val">{g.symmetryX}% / {g.symmetryY}%</span>
        </div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Large flat areas</span>
          <span className={`idfm-kv-val ${g.largeFlatAreas > 1 ? "idfm-val-warn" : ""}`}>
            {g.largeFlatAreas}
          </span>
        </div>
      </div>

    </div>
  );
}

/* ─── Report Tab ─────────────────────────────────────────────────────────────── */

function ReportTab({ report }: { report: DFMReport }) {
  const [showPriority, setShowPriority] = useState(false);
  return (
    <div className="idfm-report">

      {/* Overall */}
      <div className="idfm-overall">
        <ScoreRing score={report.overall_score} status={report.overall_status} />
        <p className="idfm-summary">{report.summary}</p>
      </div>

      {/* Sub-scores */}
      <div className="idfm-card">
        <div className="idfm-card-title">Analysis Scores</div>
        <ScoreBar label="Wall Thickness"  value={report.metrics.wall_thickness_score} />
        <ScoreBar label="Draft Angles"    value={report.metrics.draft_angle_score} />
        <ScoreBar label="Undercuts"       value={report.metrics.undercut_score} />
        <ScoreBar label="Ejection"        value={report.metrics.ejection_score} />
        <ScoreBar label="Corner Radii"    value={report.metrics.corner_radius_score} />
      </div>

      {/* Issues */}
      <div className="idfm-card">
        <div className="idfm-card-title">Issues ({report.issues.length})</div>
        <div className="idfm-issues-list">
          {report.issues
            .slice()
            .sort((a, b) => {
              const order = { CRITICAL: 0, WARNING: 1, INFO: 2, PASS: 3 };
              return (order[a.severity] ?? 4) - (order[b.severity] ?? 4);
            })
            .map((issue, i) => <IssueCard key={i} issue={issue} />)}
        </div>
      </div>

      {/* Revision priority */}
      <div className="idfm-card">
        <button className="idfm-card-toggle" onClick={() => setShowPriority(o => !o)}>
          <span className="idfm-card-title">Revision Priority</span>
          {showPriority ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </button>
        {showPriority && (
          <ol className="idfm-priority-list">
            {report.revision_priority.map((item, i) => <li key={i}>{item}</li>)}
          </ol>
        )}
      </div>

      {/* Tooling summary */}
      <div className="idfm-card">
        <div className="idfm-card-title">Tooling Summary</div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Gate type</span>
          <span className="idfm-kv-val">{report.gate_type}</span>
        </div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Gate location</span>
          <span className="idfm-kv-val">{report.gate_location}</span>
        </div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Parting line</span>
          <span className="idfm-kv-val">{report.parting_line}</span>
        </div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Tool complexity</span>
          <span className={`idfm-kv-val idfm-complexity-${report.tool_complexity.toLowerCase().replace(" ", "-")}`}>
            {report.tool_complexity}
          </span>
        </div>
        <div className="idfm-kv-row">
          <span className="idfm-kv-label">Est. cycle time</span>
          <span className="idfm-kv-val">{report.cycle_time_est_sec} s</span>
        </div>
      </div>

    </div>
  );
}

/* ─── Main Panel ─────────────────────────────────────────────────────────────── */

type InnerTab = "configure" | "geometry" | "report";

export interface PendingStep {
  bytes: Uint8Array;
  name: string;
}

export function InjectionDFMPanel({
  pendingStep, onImportStep,
}: {
  pendingStep?: PendingStep | null;
  /** Also render the uploaded STEP in the 3D viewport (reconstruct). */
  onImportStep?: (file: File) => void;
}) {
  const [tab, setTab]         = useState<InnerTab>("configure");
  const [config, setConfig]   = useState<DFMConfig>({
    material: "ABS", draftTarget: 1.5,
    surfaceFinish: "Smooth (SPI A1)", pullDirection: "+Z",
  });
  const [apiKey, setApiKey]   = useState("");
  const [geometry, setGeometry] = useState<StepGeometry | null>(null);
  const [partName, setPartName] = useState("Part");
  const [report, setReport]   = useState<DFMReport | null>(null);
  const [running, setRunning] = useState(false);
  const [loadMsg, setLoadMsg] = useState<string | null>(null);

  const mergeConfig = useCallback((partial: Partial<DFMConfig>) => {
    setConfig(c => ({ ...c, ...partial }));
  }, []);

  /* Auto-load when Converter sends a STEP via "Check DFM" */
  useEffect(() => {
    if (!pendingStep) return;
    setLoadMsg("Parsing STEP from Converter…");
    setReport(null);
    try {
      const text = new TextDecoder().decode(pendingStep.bytes);
      setPartName(pendingStep.name);
      const g = parseStepFile(text, config);
      setGeometry(g);
      setLoadMsg(`Loaded: ${g.faceCount} faces, ${g.vertexCount.toLocaleString()} vertices`);
      setTab("geometry");
    } catch {
      setLoadMsg("Failed to parse STEP from Converter.");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingStep]);

  const handleFileLoad = useCallback(async (file: File) => {
    setLoadMsg("Parsing STEP…");
    setReport(null);
    try {
      const text = await file.text();
      const name = file.name.replace(/\.(step|stp)$/i, "");
      setPartName(name);
      const g = parseStepFile(text, config);
      setGeometry(g);
      setLoadMsg(`Loaded: ${g.faceCount} faces, ${g.vertexCount.toLocaleString()} vertices`);
      setTab("geometry");
      // Also render the model on the workbench so it's not just numbers.
      onImportStep?.(file);
    } catch {
      setLoadMsg("Failed to parse STEP file.");
    }
  }, [config, onImportStep]);

  const handleAnalyse = useCallback(async () => {
    if (!geometry) return;
    setRunning(true);
    setReport(null);
    try {
      const r = await runDFMAnalysis(geometry, config, apiKey.trim(), partName);
      setReport(r);
      setTab("report");
    } finally {
      setRunning(false);
    }
  }, [geometry, config, apiKey, partName]);

  const handleLocal = useCallback(() => {
    if (!geometry) return;
    const r = buildLocalReport(geometry, config, partName);
    setReport(r);
    setTab("report");
  }, [geometry, config, partName]);

  return (
    <div className="idfm-panel">
      {/* Sub-tab bar */}
      <div className="idfm-tab-bar">
        {(["configure", "geometry", "report"] as InnerTab[]).map((t) => (
          <button
            key={t}
            className={`idfm-tab${tab === t ? " idfm-tab-active" : ""}${t === "geometry" && !geometry ? " idfm-tab-disabled" : ""}${t === "report" && !report ? " idfm-tab-disabled" : ""}`}
            onClick={() => {
              if (t === "geometry" && !geometry) return;
              if (t === "report" && !report) return;
              setTab(t);
            }}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {loadMsg && (
        <div className="idfm-load-msg">{loadMsg}</div>
      )}

      <div className="idfm-scroll">
        {tab === "configure" && (
          <ConfigureTab
            config={config} onConfig={mergeConfig}
            apiKey={apiKey} onApiKey={setApiKey}
            onFileLoad={handleFileLoad}
            running={running}
            onAnalyse={handleAnalyse}
            onLocal={handleLocal}
            hasGeometry={geometry !== null}
          />
        )}
        {tab === "geometry" && geometry && (
          <GeometryTab g={geometry} config={config} />
        )}
        {tab === "report" && report && (
          <ReportTab report={report} />
        )}
      </div>
    </div>
  );
}
