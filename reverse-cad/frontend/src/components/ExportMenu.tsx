import { useEffect, useRef, useState } from "react";
import {
  Download, ChevronDown, LoaderCircle,
  FileBox, Grid3x3, Layers, FileText, Ruler, PencilRuler,
} from "lucide-react";

export type ExportFormat = "step" | "stp" | "stl" | "brep" | "iges" | "fcstd" | "parametric" | "drawing";

const FORMATS: {
  format: ExportFormat;
  name: string;
  desc: string;
  icon: typeof FileBox;
}[] = [
  { format: "step",    name: "STEP",       desc: "ISO 10303 · universal CAD",     icon: FileBox  },
  { format: "stp",     name: "STP",        desc: "STEP alias · same format",       icon: FileBox  },
  { format: "stl",     name: "STL",        desc: "Triangle mesh · 3D printing",    icon: Grid3x3  },
  { format: "brep",    name: "BREP",       desc: "OpenCASCADE native B-Rep",       icon: Layers   },
  { format: "iges",    name: "IGES",       desc: "Legacy CAD interchange",         icon: FileText },
  { format: "fcstd",   name: "FCStd",      desc: "FreeCAD native format",          icon: Layers   },
  { format: "parametric", name: "Parametric", desc: "FCStd · Part Design · constrained", icon: PencilRuler },
  { format: "drawing", name: "2D Drawing", desc: "Multi-view engineering PDF",     icon: Ruler    },
];

interface Props {
  /** No model yet / kernel not ready. */
  disabled: boolean;
  /** An export is currently running. */
  exporting: boolean;
  onExport: (format: ExportFormat) => void;
}

export function ExportMenu({ disabled, exporting, onExport }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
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

  return (
    <div className="export-wrap" ref={wrapRef}>
      <button
        className="tb-btn"
        disabled={disabled || exporting}
        title={disabled ? "Generate a model first" : "Export model"}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {exporting ? (
          <><LoaderCircle size={13} className="spin" /> Exporting…</>
        ) : (
          <><Download size={13} /> Export <ChevronDown size={12} className={`export-caret${open ? " export-caret-open" : ""}`} /></>
        )}
      </button>
      {open && (
        <div className="export-menu" role="menu">
          {FORMATS.map(({ format, name, desc, icon: Icon }) => (
            <button
              key={format}
              className="export-item"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onExport(format);
              }}
            >
              <span className="export-item-icon"><Icon size={15} /></span>
              <span className="export-item-body">
                <span className="export-item-name">{name}</span>
                <span className="export-item-desc">{desc}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
