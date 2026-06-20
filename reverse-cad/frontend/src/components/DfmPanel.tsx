import type { DfmResult, DfmIssue, DfmSeverity, DfmMaterial } from "../cad/dfm";
import { DFM_MATERIALS } from "../cad/dfm";

interface Props {
  result: DfmResult | null;
  material: DfmMaterial;
  onMaterialChange: (m: DfmMaterial) => void;
}

const MATERIAL_ORDER: DfmMaterial[] = ["plastic", "resin", "metal"];

function MaterialSelector({ material, onMaterialChange }: { material: DfmMaterial; onMaterialChange: (m: DfmMaterial) => void }) {
  return (
    <div className="dfm-material">
      <span className="dfm-material-label">Process</span>
      <div className="dfm-material-tabs">
        {MATERIAL_ORDER.map((m) => (
          <button
            key={m}
            className={`dfm-material-tab${material === m ? " dfm-material-tab-active" : ""}`}
            onClick={() => onMaterialChange(m)}
            title={DFM_MATERIALS[m].process}
          >
            {DFM_MATERIALS[m].label}
          </button>
        ))}
      </div>
    </div>
  );
}

function fmt(n: number, dec = 1): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: dec, minimumFractionDigits: dec });
}

const SEVERITY_ICON: Record<DfmSeverity, string> = {
  error:   "✕",
  warning: "⚠",
  info:    "ℹ",
};

function IssueCard({ issue }: { issue: DfmIssue }) {
  return (
    <div className={`dfm-issue dfm-issue-${issue.severity}`}>
      <div className="dfm-issue-header">
        <span className={`dfm-issue-icon dfm-icon-${issue.severity}`}>
          {SEVERITY_ICON[issue.severity]}
        </span>
        <span className="dfm-issue-title">{issue.title}</span>
        {issue.value !== undefined && (
          <span className="dfm-issue-value">
            {fmt(issue.value, issue.unit === "%" ? 0 : 2)}{issue.unit ?? ""}
          </span>
        )}
      </div>
      <p className="dfm-issue-detail">{issue.detail}</p>
    </div>
  );
}

export function DfmPanel({ result, material, onMaterialChange }: Props) {
  if (!result) {
    return (
      <div className="dfm-panel">
        <MaterialSelector material={material} onMaterialChange={onMaterialChange} />
        <div className="rtab-empty">
          <p>No model</p>
          <p className="rtab-empty-sub">Generate or run a model to see DFM analysis.</p>
        </div>
      </div>
    );
  }

  const { issues, stats, errorCount, warningCount } = result;
  const infoCount = issues.filter((i) => i.severity === "info").length;

  return (
    <div className="dfm-panel">
      <MaterialSelector material={material} onMaterialChange={onMaterialChange} />

      {/* ── Summary badges ─────────────────────────────────────────── */}
      <div className="dfm-summary">
        {errorCount > 0 && (
          <span className="dfm-badge dfm-badge-error">{errorCount} error{errorCount !== 1 ? "s" : ""}</span>
        )}
        {warningCount > 0 && (
          <span className="dfm-badge dfm-badge-warn">{warningCount} warning{warningCount !== 1 ? "s" : ""}</span>
        )}
        {infoCount > 0 && (
          <span className="dfm-badge dfm-badge-info">{infoCount} info</span>
        )}
        {errorCount === 0 && warningCount === 0 && (
          <span className="dfm-badge dfm-badge-ok">Pass</span>
        )}
      </div>

      {/* ── Issue cards ─────────────────────────────────────────────── */}
      <div className="dfm-issues">
        {issues
          .sort((a, b) => {
            const rank: Record<DfmSeverity, number> = { error: 0, warning: 1, info: 2 };
            return rank[a.severity] - rank[b.severity];
          })
          .map((issue) => (
            <IssueCard key={issue.code} issue={issue} />
          ))}
      </div>

      {/* ── Stats ────────────────────────────────────────────────────── */}
      <div className="dfm-stats">
        <div className="dfm-stats-title">Model stats</div>
        <div className="dfm-stat-row">
          <span className="dfm-stat-label">Bounding box</span>
          <span className="dfm-stat-value">
            {fmt(stats.bbox.w)} × {fmt(stats.bbox.d)} × {fmt(stats.bbox.h)} mm
          </span>
        </div>
        <div className="dfm-stat-row">
          <span className="dfm-stat-label">Volume</span>
          <span className="dfm-stat-value">{fmt(stats.volumeMm3, 0)} mm³</span>
        </div>
        <div className="dfm-stat-row">
          <span className="dfm-stat-label">Surface area</span>
          <span className="dfm-stat-value">{fmt(stats.surfaceAreaMm2, 0)} mm²</span>
        </div>
        <div className="dfm-stat-row">
          <span className="dfm-stat-label">Wall est.</span>
          <span className="dfm-stat-value">{fmt(stats.wallThicknessEst)} mm</span>
        </div>
        <div className="dfm-stat-row">
          <span className="dfm-stat-label">Overhangs</span>
          <span className="dfm-stat-value">{fmt(stats.overhangPct, 0)}%</span>
        </div>
        <div className="dfm-stat-row">
          <span className="dfm-stat-label">Sharp edges</span>
          <span className="dfm-stat-value">{stats.nonSmoothEdges.toLocaleString()}</span>
        </div>
        <div className="dfm-stat-row">
          <span className="dfm-stat-label">Triangles</span>
          <span className="dfm-stat-value">{stats.triangleCount.toLocaleString()}</span>
        </div>
      </div>
    </div>
  );
}
