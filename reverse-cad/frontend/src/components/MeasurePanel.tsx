/**
 * Measure readout — what the two picks (or the single one) actually mean.
 *
 * One pick reports the feature itself: a hole gives Ø, R, circumference and its
 * centre. Two picks give the distance, its per-axis components, and whatever
 * the pair means in engineering terms — hole pitch, wall thickness, the angle
 * between two faces (see cad/measure.ts).
 */
import { X } from "lucide-react";
import { factsFor, type MeasureSnap, type PairMeasurement } from "../cad/measure";

interface Props {
  picks: MeasureSnap[];
  pair: PairMeasurement | null;
  /** Opened by a Ctrl+click rather than the ruler button — say how to keep going. */
  modifierOnly?: boolean;
  onClear: () => void;
  onClose: () => void;
}

const mm = (v: number, dp = 2) =>
  `${v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })} mm`;
const deg = (rad: number) => `${((rad * 180) / Math.PI).toFixed(2)}°`;

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="wall-row">
      <span className="wall-k">{label}</span>
      <span className={`wall-v${strong ? " meas-strong" : ""}`}>{value}</span>
    </div>
  );
}

export function MeasurePanel({ picks, pair, modifierOnly = false, onClear, onClose }: Props) {
  const a = picks[0];
  const b = picks[1];

  return (
    <div className="meas-panel" role="dialog" aria-label="Measurement">
      <div className="dims-head">
        <span className="wall-readout-title" style={{ margin: 0 }}>Measure</span>
        <div className="meas-head-actions">
          {picks.length > 0 && (
            <button className="meas-clear" onClick={onClear} title="Clear the current measurement">Clear</button>
          )}
          <button className="dims-close" onClick={onClose} title="Exit measure mode" aria-label="Exit measure mode">
            <X size={12} />
          </button>
        </div>
      </div>

      {picks.length === 0 && (
        <div className="dims-note">
          Click a feature to measure it, then a second one for the distance between them.
          Picks snap to corners, then edges, then faces — a hole or fillet reports its true
          diameter, not the facets it is drawn with.
        </div>
      )}

      {modifierOnly && picks.length > 0 && (
        <div className="dims-note">
          Hold <b>Ctrl</b> and click a second feature for the distance. The ruler button keeps
          measure mode on so you can keep clicking without the key.
        </div>
      )}

      {a && (
        <>
          <div className="dims-section">{b ? "A" : "Selected"} · {a.label}</div>
          {!b && factsFor(a).map((f) => <Row key={f.label} label={f.label} value={f.value} strong={f.label === "Diameter"} />)}
        </>
      )}

      {b && (
        <>
          <div className="dims-section">B · {b.label}</div>
          <div className="wall-divider" />
          <div className="dims-section">{pair?.headline ?? "Distance"}</div>

          {pair && (
            <>
              {/* The headline number first: the pitch or thickness when the pair
                  has one, otherwise the straight-line distance. */}
              {pair.axisDistance != null && (
                <Row label="Centre distance" value={mm(pair.axisDistance)} strong />
              )}
              {pair.perpendicular != null && (
                <Row label="Perpendicular" value={mm(pair.perpendicular)} strong />
              )}
              <Row
                label="Straight-line"
                value={mm(pair.distance)}
                strong={pair.axisDistance == null && pair.perpendicular == null}
              />
              <Row label="ΔX" value={mm(pair.delta.x)} />
              <Row label="ΔY" value={mm(pair.delta.y)} />
              <Row label="ΔZ" value={mm(pair.delta.z)} />
              {pair.angle != null && <Row label="Angle" value={deg(pair.angle)} />}
              {pair.notes.map((n) => <div className="dims-note" key={n}>{n}</div>)}
            </>
          )}

          {/* Both features' own properties stay available — the reason you
              measured hole-to-hole is usually to check the holes too. */}
          {[a, b].map((s, i) => {
            const facts = factsFor(s!).filter((f) => f.label === "Diameter" || f.label === "Radius");
            if (facts.length === 0) return null;
            return (
              <div key={i}>
                <div className="dims-section">{i === 0 ? "A" : "B"} feature</div>
                {facts.map((f) => <Row key={f.label} label={f.label} value={f.value} />)}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
