/**
 * Dimensions check — the floating card behind the toolbar's "Dimensions"
 * button. Reports what the model on screen actually measures (W × D × H,
 * volume, surface area, weight for a chosen material) and, when the reference
 * gave numbers — a dimensioned drawing / PDF the ARC engine read, or values
 * typed here off the sheet — how far the geometry is from them.
 */
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import {
  compareToTarget, densityKeyFor, massGrams,
  DENSITIES, DEFAULT_DENSITY_KEY, DEFAULT_TOLERANCE,
  type DimsTarget, type ModelMetrics,
} from "../cad/dimensions";

interface Props {
  metrics: ModelMetrics | null;
  /** Reference numbers the engine sent for this model (POST /api/preview/target), if any. */
  target: DimsTarget | null;
  onClose: () => void;
}

type Expected = { w: string; d: string; h: string; massG: string };
const EMPTY: Expected = { w: "", d: "", h: "", massG: "" };
// Values typed off a sheet survive a reload — they are the user's, not the model's.
const EXPECTED_KEY = "bnc-arc-dims-expected";

function loadExpected(): Expected {
  try {
    const raw = localStorage.getItem(EXPECTED_KEY);
    if (raw) return { ...EMPTY, ...(JSON.parse(raw) as Partial<Expected>) };
  } catch { /* no storage — start blank */ }
  return EMPTY;
}

const fmt = (n: number, dp = 2) => n.toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp });
const num = (s: string): number | undefined => {
  const n = Number(s);
  return s.trim() !== "" && Number.isFinite(n) ? n : undefined;
};
const weight = (g: number) => (g >= 1000 ? `${fmt(g / 1000, 3)} kg` : `${fmt(g, 1)} g`);

export function DimensionsPanel({ metrics, target, onClose }: Props) {
  const [densityKey, setDensityKey] = useState(DEFAULT_DENSITY_KEY);
  const [expected, setExpected] = useState<Expected>(loadExpected);

  // A drawing that names its material picks the density for you.
  useEffect(() => {
    const k = densityKeyFor(target?.material);
    if (k) setDensityKey(k);
  }, [target?.material]);
  useEffect(() => {
    try { localStorage.setItem(EXPECTED_KEY, JSON.stringify(expected)); } catch { /* ignore */ }
  }, [expected]);

  const density = DENSITIES[densityKey] ?? DENSITIES[DEFAULT_DENSITY_KEY]!;
  const massG = metrics ? massGrams(metrics.volumeMm3, density.gPerCm3) : null;

  // The engine's numbers win; anything typed here fills the gaps it left.
  const effectiveTarget = useMemo<DimsTarget | null>(() => {
    const merged: DimsTarget = {
      w: target?.w ?? num(expected.w),
      d: target?.d ?? num(expected.d),
      h: target?.h ?? num(expected.h),
      massG: target?.massG ?? num(expected.massG),
    };
    const any = [merged.w, merged.d, merged.h, merged.massG].some((v) => v !== undefined);
    return any ? merged : null;
  }, [target, expected]);

  const rows = metrics ? compareToTarget(metrics, effectiveTarget, massG) : [];
  const allOk = rows.length > 0 && rows.every((r) => r.ok);
  const fixed = (k: "w" | "d" | "h" | "massG"): number | undefined => (typeof target?.[k] === "number" ? target[k] : undefined);

  return (
    <div className="dims-panel" role="dialog" aria-label="Dimensions check">
      <div className="dims-head">
        <span className="wall-readout-title" style={{ margin: 0 }}>Dimensions check</span>
        <button className="dims-close" onClick={onClose} title="Close" aria-label="Close dimensions check">
          <X size={12} />
        </button>
      </div>

      {!metrics ? (
        <div className="wall-row"><span className="wall-k">No model geometry to measure.</span></div>
      ) : (
        <>
          <div className="dims-section">Measured · model space</div>
          <div className="wall-row"><span className="wall-k">Width (X)</span><span className="wall-v">{fmt(metrics.w)} mm</span></div>
          <div className="wall-row"><span className="wall-k">Depth (Y)</span><span className="wall-v">{fmt(metrics.d)} mm</span></div>
          <div className="wall-row"><span className="wall-k">Height (Z)</span><span className="wall-v">{fmt(metrics.h)} mm</span></div>
          <div className="wall-row"><span className="wall-k">Diagonal</span><span className="wall-v">{fmt(metrics.diagonal)} mm</span></div>
          <div className="wall-row"><span className="wall-k">Volume</span><span className="wall-v">{fmt(metrics.volumeMm3 / 1000)} cm³</span></div>
          <div className="wall-row"><span className="wall-k">Surface area</span><span className="wall-v">{fmt(metrics.surfaceAreaMm2 / 100)} cm²</span></div>
          <div className="wall-row"><span className="wall-k">Weight</span><span className="wall-v">{massG !== null ? weight(massG) : "—"}</span></div>
          <select
            className="wall-select dims-material"
            value={densityKey}
            onChange={(e) => setDensityKey(e.target.value)}
            title="Material — sets the density used for weight"
          >
            {Object.entries(DENSITIES).map(([k, v]) => (
              <option key={k} value={k}>{v.label} · {v.gPerCm3} g/cm³</option>
            ))}
          </select>
          {metrics.meshCount > 1 && (
            <div className="dims-note">{metrics.meshCount} parts · overlapping parts are each counted in full.</div>
          )}

          <div className="wall-divider" />
          <div className="dims-section">
            Reference{target?.name ? ` · ${target.name}` : ""}{target?.source ? ` · ${target.source}` : ""}
          </div>
          <div className="dims-note">
            {target
              ? `From the engine${target.material ? ` · ${target.material}` : ""}${target.note ? ` · ${target.note}` : ""}`
              : "Type the drawing's overall size and weight to compare."}
          </div>
          <div className="dims-inputs">
            {(["w", "d", "h"] as const).map((k) => (
              <label key={k} className="dims-input" title={`${k.toUpperCase()} extent from the drawing (mm)`}>
                <span>{k.toUpperCase()} mm</span>
                <input
                  type="number" inputMode="decimal" placeholder="—"
                  value={fixed(k) !== undefined ? String(fixed(k)) : expected[k]}
                  disabled={fixed(k) !== undefined}
                  onChange={(e) => setExpected((s) => ({ ...s, [k]: e.target.value }))}
                />
              </label>
            ))}
            <label className="dims-input" title="Weight from the drawing (g)">
              <span>Wt g</span>
              <input
                type="number" inputMode="decimal" placeholder="—"
                value={fixed("massG") !== undefined ? String(fixed("massG")) : expected.massG}
                disabled={fixed("massG") !== undefined}
                onChange={(e) => setExpected((s) => ({ ...s, massG: e.target.value }))}
              />
            </label>
          </div>

          {rows.length > 0 && (
            <>
              {rows.map((r) => {
                const dp = r.unit === "g" ? 1 : 2;
                return (
                  <div className="wall-row" key={r.key}>
                    <span className="wall-k">{r.label}</span>
                    <span className={`wall-v ${r.ok ? "wall-ok" : "wall-bad"}`}>
                      {fmt(r.actual, dp)} / {fmt(r.expected, dp)} {r.unit} · {r.delta >= 0 ? "+" : ""}{fmt(r.delta, dp)} {r.ok ? "✓" : "✗"}
                    </span>
                  </div>
                );
              })}
              <div className={`dims-verdict ${allOk ? "wall-ok" : "wall-bad"}`}>
                {allOk ? "Matches the reference" : "Does not match the reference"}
                {" · "}tol ±{DEFAULT_TOLERANCE.mm} mm / ±{DEFAULT_TOLERANCE.pct}%
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
