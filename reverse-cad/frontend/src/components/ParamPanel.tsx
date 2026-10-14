import type { ParamDef, ParamValues } from "../cad/params";

interface Props {
  defs: ParamDef[];
  values: ParamValues;
  onChange: (label: string, value: number) => void;
}

function detectUnit(label: string): string {
  const l = label.toLowerCase();
  if (l.includes("angle") || l.includes("deg") || l.endsWith("°")) return "°";
  if (l.includes("count") || l.includes("qty") || l.includes("num")) return "";
  if (l.includes("percent") || l.endsWith("%")) return "%";
  return "mm";
}

export function ParamPanel({ defs, values, onChange }: Props) {
  if (defs.length === 0) return null;

  return (
    <div className="param-panel">
      <div className="param-panel-header">
        <span className="param-panel-title">Parameters</span>
        <span className="param-panel-count">{defs.length}</span>
      </div>
      {/* The cards scroll; the header stays put, so the count is still visible
          when a model exposes more parameters than fit the panel. */}
      <div className="param-list">
      {defs.map((def) => {
        const current    = def.label in values ? values[def.label]! : def.defaultVal;
        const isModified = current !== def.defaultVal;
        const pct        = ((current - def.min) / (def.max - def.min)) * 100;
        const unit       = detectUnit(def.label);

        return (
          <div key={def.label} className={`param-card${isModified ? " param-card-mod" : ""}`}>
            <div className="param-card-top">
              <span className="param-name">{def.label}</span>
              <div className="param-val-row">
                <input
                  type="number"
                  className="param-num"
                  min={def.min}
                  max={def.max}
                  step={def.step}
                  value={current}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!isNaN(v)) {
                      onChange(def.label, Math.min(def.max, Math.max(def.min, v)));
                    }
                  }}
                />
                {unit && <span className="param-unit">{unit}</span>}
                {isModified && (
                  <button
                    className="param-reset-btn"
                    title={`Reset to default (${def.defaultVal})`}
                    onClick={() => onChange(def.label, def.defaultVal)}
                  >
                    ↺
                  </button>
                )}
              </div>
            </div>

            <div className="param-track-wrap">
              <input
                type="range"
                className="param-range"
                min={def.min}
                max={def.max}
                step={def.step}
                value={current}
                style={{ "--pct": `${pct.toFixed(1)}%` } as React.CSSProperties}
                onChange={(e) => onChange(def.label, Number(e.target.value))}
              />
            </div>

            <div className="param-bounds">
              <span>{def.min}</span>
              {isModified && (
                <span className="param-default-dot" title={`Default: ${def.defaultVal}`}>
                  default {def.defaultVal}
                </span>
              )}
              <span>{def.max}</span>
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}
