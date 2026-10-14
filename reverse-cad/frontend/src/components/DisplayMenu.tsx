import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { DISPLAY_STYLES, type RenderMode } from "./viewer-constants";

/**
 * A cube drawn the way the style draws a part: faces with edges, faces alone, or edges alone.
 * (Any other style is shown as faces alone.)
 */
export function DisplayStyleIcon({ mode, size = 15 }: { mode: RenderMode; size?: number }) {
  const faces = mode !== "wireframe";
  const edges = mode === "edges" || mode === "wireframe";
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      {faces && (
        <>
          <path d="M8 1.5 14 5 8 8.5 2 5Z" fill="currentColor" opacity={0.62} />
          <path d="M2 5 8 8.5V14.5L2 11Z" fill="currentColor" opacity={0.36} />
          <path d="M14 5V11L8 14.5V8.5Z" fill="currentColor" opacity={0.18} />
        </>
      )}
      {edges && (
        <path
          d="M8 1.5 14 5V11L8 14.5 2 11V5ZM2 5 8 8.5 14 5M8 8.5V14.5"
          stroke="currentColor" strokeWidth={1.1} strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

interface Props {
  /** The style the viewport is drawn in. */
  mode: RenderMode;
  onMode: (mode: RenderMode) => void;
}

/**
 * Top-bar "Display" button — how the model is drawn, as in a CAD program:
 *
 *   Shaded with edges   the faces, and every edge of the part over them
 *   Shaded              the faces alone
 *   Wireframe           no faces
 *
 * The choice is kept for the next model and the next visit.
 */
export function DisplayMenu({ mode, onMode }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const current = DISPLAY_STYLES.find((s) => s.mode === mode);

  return (
    <div className="export-wrap" ref={wrapRef}>
      <button
        className="tb-btn"
        data-role="display-button"
        title={`Display style — ${current ? current.name : "Mesh overlay"}. How the model is drawn: shaded with edges, shaded, or wireframe.`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <DisplayStyleIcon mode={mode} size={13} /> Display
        <ChevronDown size={12} className={`export-caret${open ? " export-caret-open" : ""}`} />
      </button>
      {open && (
        <div className="export-menu display-menu" role="menu">
          {DISPLAY_STYLES.map((style) => (
            <button
              key={style.mode}
              className={`export-item${style.mode === mode ? " display-item-on" : ""}`}
              role="menuitemradio"
              aria-checked={style.mode === mode}
              data-role={`display-${style.mode}`}
              onClick={() => { setOpen(false); onMode(style.mode); }}
            >
              <span className="export-item-icon"><DisplayStyleIcon mode={style.mode} /></span>
              <span className="export-item-body">
                <span className="export-item-name">{style.name}</span>
                <span className="export-item-desc">{style.desc}</span>
              </span>
              <span className="display-item-check">{style.mode === mode && <Check size={14} />}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
