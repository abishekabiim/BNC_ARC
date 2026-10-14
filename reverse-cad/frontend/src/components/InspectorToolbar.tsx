import { useEffect, useRef, useState } from "react";
import type { CameraViewName, RenderMode, BgColor } from "./Viewer";
import { BG_HEX } from "./viewer-constants";
import { DisplayStyleIcon } from "./DisplayMenu";
import {
  Maximize2, SquareDashed, Layers,
  Grid3x3, Ruler, Hexagon, ScanEye,
} from "lucide-react";

interface Props {
  onView: (v: CameraViewName) => void;
  isOrtho: boolean;
  onToggleOrtho: () => void;
  renderMode: RenderMode;
  onRenderMode: (m: RenderMode) => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  showAxis: boolean;
  onToggleAxis: () => void;
  showDims: boolean;
  onToggleDims: () => void;
  /** Dimensions check card — measured W×D×H, volume, weight vs the reference drawing. */
  showDimsPanel: boolean;
  onToggleDimsPanel: () => void;
  showEdges: boolean;
  onToggleEdges: () => void;
  isMeasuring: boolean;
  onToggleMeasure: () => void;
  showFloating: boolean;
  onToggleFloating: () => void;
  floatingCount: number | null;
  wallHeatmap: boolean;
  onToggleWall: () => void;
  hasMesh: boolean;
  /** True whenever ANY model is displayed — single mesh or multi-part colorGroup.
   *  Gates Resize, which (via ModelScale) works on either. hasMesh alone would
   *  hide Resize for multi-part assemblies, whose geometry lives in colorGroup. */
  hasModel: boolean;
  bg: BgColor;
  onSetBg: (b: BgColor) => void;
  xray: boolean;
  onToggleXray: () => void;
  explode: number;
  onExplodeChange: (v: number) => void;
  hasAssembly: boolean;
  /** Whole-model uniform scale (1 = original). */
  scale: number;
  onScaleModel: (factor: number) => void;
}

const BG_OPTIONS: { value: BgColor; label: string }[] = [
  { value: "white", label: "White background" },
  { value: "grey",  label: "Grey background" },
  { value: "black", label: "Black background" },
];

function Btn({
  children, title, active, onClick,
}: { children: React.ReactNode; title: string; active?: boolean; onClick: () => void }) {
  return (
    <button
      className={`itb-btn${active ? " itb-active" : ""}`}
      title={title}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/**
 * Debounced resize slider. Dragging a native <input type="range"> fires
 * onChange on every pixel of movement — wired directly to onScaleModel, each
 * tick used to trigger a full model rebuild (an OCCT worker geometry rebuild
 * for parametric models), so a single drag gesture could queue dozens of
 * rebuilds and the visible result lagged seconds behind the cursor. The
 * slider position/percentage now update instantly from local state for a
 * smooth feel, while the actual (expensive) rebuild only fires once — on
 * release, or after a short pause for keyboard-driven changes.
 */
function ResizeSlider({ scale, onScaleModel }: { scale: number; onScaleModel: (factor: number) => void }) {
  const [local, setLocal] = useState(scale);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stay in sync when scale changes externally (e.g. Reset button).
  useEffect(() => setLocal(scale), [scale]);

  const commit = (value: number) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    onScaleModel(value);
  };
  const scheduleCommit = (value: number) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => onScaleModel(value), 180);
  };

  useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current); }, []);

  return (
    <>
      <input
        type="range"
        className="itb-explode"
        min={0.25}
        max={3}
        step={0.05}
        value={local}
        title={`Resize whole model (${Math.round(local * 100)}%)`}
        onChange={(e) => {
          const v = Number(e.target.value);
          setLocal(v);
          scheduleCommit(v);
        }}
        onPointerUp={() => commit(local)}
        onKeyUp={() => commit(local)}
      />
      <button
        className={`itb-btn${scale !== 1 ? " itb-active" : ""}`}
        style={{ minWidth: 42 }}
        title="Scale (click to reset to 100%)"
        onClick={() => { setLocal(1); commit(1); }}
      >
        {Math.round(local * 100)}%
      </button>
    </>
  );
}

export function InspectorToolbar({
  onView, isOrtho, onToggleOrtho, renderMode, onRenderMode,
  showGrid, onToggleGrid, showAxis, onToggleAxis,
  showDims, onToggleDims,
  showDimsPanel, onToggleDimsPanel,
  showEdges, onToggleEdges,
  isMeasuring, onToggleMeasure,
  showFloating, onToggleFloating, floatingCount,
  wallHeatmap, onToggleWall, hasMesh, hasModel,
  bg, onSetBg, xray, onToggleXray,
  explode, onExplodeChange, hasAssembly,
  scale, onScaleModel,
}: Props) {
  return (
    <div className="inspector-toolbar">
      {/* Camera presets */}
      <div className="itb-group">
        <Btn title="Fit — frame model in view" onClick={() => onView("fit")}>
          <Maximize2 size={13} />
        </Btn>
        <span className="itb-group-label">VIEW</span>
        <Btn title="Front view  (+Y)" onClick={() => onView("front")}>Fr</Btn>
        <Btn title="Back view   (−Y)" onClick={() => onView("back")}>Bk</Btn>
        <Btn title="Left view   (−X)" onClick={() => onView("left")}>L</Btn>
        <Btn title="Right view  (+X)" onClick={() => onView("right")}>R</Btn>
        <Btn title="Top view    (+Z)" onClick={() => onView("top")}>T</Btn>
        <Btn title="Bottom view (−Z)" onClick={() => onView("bottom")}>Bt</Btn>
      </div>

      <div className="itb-sep" />

      {/* Projection */}
      <div className="itb-group">
        <Btn
          title={isOrtho ? "Orthographic — click for Perspective" : "Perspective — click for Orthographic"}
          active={isOrtho}
          onClick={onToggleOrtho}
        >
          {isOrtho ? "Ortho" : "Persp"}
        </Btn>
      </div>

      <div className="itb-sep" />

      {/* Display style — the same choice as the top bar's Display menu, plus a look at the mesh */}
      <div className="itb-group">
        <Btn title="Shaded with edges — faces, and every edge of the part" active={renderMode === "edges"} onClick={() => onRenderMode("edges")}>
          <DisplayStyleIcon mode="edges" size={13} />
        </Btn>
        <Btn title="Shaded — faces only, no edges" active={renderMode === "solid"} onClick={() => onRenderMode("solid")}>
          <DisplayStyleIcon mode="solid" size={13} />
        </Btn>
        <Btn title="Wireframe" active={renderMode === "wireframe"} onClick={() => onRenderMode("wireframe")}>
          <DisplayStyleIcon mode="wireframe" size={13} />
        </Btn>
        <Btn title="Shaded with the mesh — the triangles the faces are drawn with" active={renderMode === "overlay"} onClick={() => onRenderMode("overlay")}>
          <Layers size={13} />
        </Btn>
        <Btn
          title="X-ray — make parts translucent to see internal components"
          active={xray}
          onClick={onToggleXray}
        >
          <ScanEye size={13} />
        </Btn>
      </div>

      <div className="itb-sep" />

      {/* Display toggles */}
      <div className="itb-group">
        <Btn title="Toggle ground grid"    active={showGrid} onClick={onToggleGrid}>
          <Grid3x3 size={13} />
        </Btn>
        <Btn title="Toggle XYZ world axes" active={showAxis} onClick={onToggleAxis}>Axes</Btn>
        <Btn title="Toggle dimensions (bounding box L×W×H in mm)" active={showDims} onClick={onToggleDims}>Dim</Btn>
        <Btn title="Toggle edge/vertex overlay for picking (off by default — avoids wireframe clutter). To see the part with its edges, use Display ▸ Shaded with edges." active={showEdges} onClick={onToggleEdges}>Edges</Btn>
      </div>

      {hasModel && (
        <>
          <div className="itb-sep" />
          {/* Dimensions check — the numbers behind the Dim overlay, plus volume and
              weight, compared with the reference drawing's values when known. */}
          <div className="itb-group">
            <span className="itb-group-label">CHECK</span>
            <Btn
              title="Dimensions check — measured width, depth, height, volume and weight, compared with the reference drawing / PDF"
              active={showDimsPanel}
              onClick={onToggleDimsPanel}
            >
              <SquareDashed size={13} /> Dimensions
            </Btn>
          </div>
        </>
      )}

      <div className="itb-sep" />

      {/* Background color */}
      <div className="itb-group">
        <span className="itb-group-label">BG</span>
        {BG_OPTIONS.map(({ value, label }) => (
          <button
            key={value}
            className={`itb-swatch${bg === value ? " itb-swatch-active" : ""}`}
            style={{ background: BG_HEX[value] }}
            title={label}
            aria-label={label}
            aria-pressed={bg === value}
            onClick={() => onSetBg(value)}
          />
        ))}
      </div>

      {hasModel && (
        <>
          <div className="itb-sep" />
          {/* Resize — uniform scale of the whole model */}
          <div className="itb-group">
            <span className="itb-group-label">RESIZE</span>
            <ResizeSlider scale={scale} onScaleModel={onScaleModel} />
          </div>
        </>
      )}

      {hasAssembly && (
        <>
          <div className="itb-sep" />
          <div className="itb-group">
            <span className="itb-group-label">EXPLODE</span>
            <input
              type="range"
              className="itb-explode"
              min={0}
              max={1}
              step={0.02}
              value={explode}
              title={`Exploded view (${Math.round(explode * 100)}%)`}
              onChange={(e) => onExplodeChange(Number(e.target.value))}
            />
          </div>
        </>
      )}

      <div className="itb-sep" />

      {/* Measure */}
      <div className="itb-group">
        <Btn
          title="Measure — click a feature for its diameter/radius, or two for the distance between them (snaps to corners, edges and holes). Ctrl+click measures any time without this button."
          active={isMeasuring}
          onClick={onToggleMeasure}
        >
          <Ruler size={13} />
        </Btn>
      </div>

      <div className="itb-sep" />

      {/* Floating body detection */}
      <div className="itb-group">
        <Btn
          title="Detect disconnected floating bodies"
          active={showFloating}
          onClick={onToggleFloating}
        >
          <Hexagon size={13} />
          {floatingCount !== null && floatingCount > 1 && (
            <span style={{ fontSize: 10 }}>{floatingCount}</span>
          )}
        </Btn>
      </div>

      {hasMesh && (
        <>
          <div className="itb-sep" />
          {/* Wall-thickness heatmap (Level 1 DFM) */}
          <div className="itb-group">
            <Btn
              title="Wall thickness — Level 1 DFM heatmap (green = nominal, blue = thin, red = thick)"
              active={wallHeatmap}
              onClick={onToggleWall}
            >
              Wall
            </Btn>
          </div>
        </>
      )}
    </div>
  );
}
