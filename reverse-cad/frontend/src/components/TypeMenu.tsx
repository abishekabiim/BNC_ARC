import { useEffect, useRef, useState } from "react";
import { Box, PanelTop, Boxes, Check, ChevronDown } from "lucide-react";
import { MODEL_TYPES, modelTypeName, type ModelType } from "../lib/modelType";

const ICON: Record<ModelType, typeof Box> = { part: Box, sheet: PanelTop, assembly: Boxes };

interface Props {
  type: ModelType;
  onType: (type: ModelType) => void;
  /** The model on screen is of this type (when it plainly is one). */
  onScreen: ModelType | null;
}

/**
 * Top-bar "Type" button — what kind of object is made, as a CAD program asks before a new file:
 * Part design, Sheet metal or Assembly. The next request is built that way, and the Export menu
 * offers that type's formats. The choice is kept for the next visit.
 */
export function TypeMenu({ type, onType, onScreen }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const Icon = ICON[type];
  return (
    <div className="export-wrap" ref={wrapRef}>
      <button
        className="tb-btn"
        data-role="type-button"
        title={`Model type — ${modelTypeName(type)}. What the next object is made as, and which exports are offered.`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon size={13} /> Type: {modelTypeName(type)}
        <ChevronDown size={12} className={`export-caret${open ? " export-caret-open" : ""}`} />
      </button>
      {open && (
        <div className="export-menu type-menu" role="menu">
          <div className="type-menu-head">What to make</div>
          {MODEL_TYPES.map((m) => {
            const ItemIcon = ICON[m.type];
            return (
              <button
                key={m.type}
                className={`export-item${m.type === type ? " display-item-on" : ""}`}
                role="menuitemradio"
                aria-checked={m.type === type}
                data-role={`type-${m.type}`}
                onClick={() => { setOpen(false); onType(m.type); }}
              >
                <span className="export-item-icon"><ItemIcon size={15} /></span>
                <span className="export-item-body">
                  <span className="export-item-name">{m.name}</span>
                  <span className="export-item-desc">{m.desc}</span>
                </span>
                <span className="display-item-check">{m.type === type && <Check size={14} />}</span>
              </button>
            );
          })}
          <div className="type-menu-note">
            {onScreen && onScreen !== type
              ? `The model on screen is ${modelTypeName(onScreen).toLowerCase()}. The type applies to the next object you make.`
              : "Applies to the next object you make, and sets the Export menu."}
          </div>
        </div>
      )}
    </div>
  );
}
