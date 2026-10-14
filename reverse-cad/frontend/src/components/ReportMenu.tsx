import { useEffect, useRef, useState } from "react";
import { ClipboardCheck, ChevronDown, FileDown, Table2, LoaderCircle } from "lucide-react";

interface Props {
  /** Nothing is on screen to report on. */
  disabled: boolean;
  /** Rows of the comparison that do not match the drawing — flagged on the button. */
  attention: number;
  /** A PDF is being made. */
  making: boolean;
  /** Download the report of the model on screen as a PDF. */
  onPdf: () => void;
  /** Open the report on screen (compare with a drawing, CSV). */
  onView: () => void;
}

/**
 * Top-bar "Report" button — available the moment a model is on screen.
 *
 *   Download PDF   the dimension report as a PDF: the 2D drawing, pictures and measurements of
 *                  the 3D model, and every dimension with whether it matches
 *   View report    the same report on screen, where the model can also be compared with a
 *                  drawing and the table taken as CSV
 */
export function ReportMenu({ disabled, attention, making, onPdf, onView }: Props) {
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

  return (
    <div className="export-wrap" ref={wrapRef}>
      <button
        className={`tb-btn${attention > 0 ? " tb-btn-flag" : ""}`}
        disabled={disabled || making}
        data-role="report-button"
        title={disabled ? "A model has to be on screen first"
          : attention > 0 ? `Dimension report — ${attention} ${attention === 1 ? "item does" : "items do"} not match the drawing`
          : "Dimension report — the 2D drawing against the 3D model, as a PDF or on screen"}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {making ? (
          <><LoaderCircle size={13} className="spin" /> Making PDF…</>
        ) : (
          <>
            <ClipboardCheck size={13} /> Report
            {attention > 0 && <span className="tb-count">{attention}</span>}
            <ChevronDown size={12} className={`export-caret${open ? " export-caret-open" : ""}`} />
          </>
        )}
      </button>
      {open && (
        <div className="export-menu" role="menu">
          <button className="export-item" role="menuitem" data-role="report-pdf" onClick={() => { setOpen(false); onPdf(); }}>
            <span className="export-item-icon"><FileDown size={15} /></span>
            <span className="export-item-body">
              <span className="export-item-name">Download PDF</span>
              <span className="export-item-desc">Drawing · model · every dimension</span>
            </span>
          </button>
          <button className="export-item" role="menuitem" data-role="report-view" onClick={() => { setOpen(false); onView(); }}>
            <span className="export-item-icon"><Table2 size={15} /></span>
            <span className="export-item-body">
              <span className="export-item-name">View report</span>
              <span className="export-item-desc">On screen · compare with a drawing · CSV</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
