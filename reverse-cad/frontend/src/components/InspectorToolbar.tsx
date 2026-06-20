import type { CameraViewName, RenderMode, BgColor } from "./Viewer";
import { BG_HEX } from "./viewer-constants";
import {
  Maximize2, Square, SquareDashed, Layers,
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
  isMeasuring: boolean;
  onToggleMeasure: () => void;
  showFloating: boolean;
  onToggleFloating: () => void;
  floatingCount: number | null;
  bg: BgColor;
  onSetBg: (b: BgColor) => void;
  xray: boolean;
  onToggleXray: () => void;
  explode: number;
  onExplodeChange: (v: number) => void;
  hasAssembly: boolean;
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

export function InspectorToolbar({
  onView, isOrtho, onToggleOrtho, renderMode, onRenderMode,
  showGrid, onToggleGrid, showAxis, onToggleAxis,
  showDims, onToggleDims,
  isMeasuring, onToggleMeasure,
  showFloating, onToggleFloating, floatingCount,
  bg, onSetBg, xray, onToggleXray,
  explode, onExplodeChange, hasAssembly,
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

      {/* Render mode */}
      <div className="itb-group">
        <Btn title="Solid shading"       active={renderMode === "solid"}     onClick={() => onRenderMode("solid")}>
          <Square size={13} />
        </Btn>
        <Btn title="Wireframe"            active={renderMode === "wireframe"} onClick={() => onRenderMode("wireframe")}>
          <SquareDashed size={13} />
        </Btn>
        <Btn title="Solid + edge overlay" active={renderMode === "overlay"}   onClick={() => onRenderMode("overlay")}>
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
      </div>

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
          title="Distance measurement — click two points on the model"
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
    </div>
  );
}
