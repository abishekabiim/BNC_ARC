import { useEffect, useRef, useState } from "react";
import {
  PencilRuler, ChevronDown, LoaderCircle, FileBox, FolderOpen, ImageUp,
  ScanSearch, BookOpenCheck, FileUp, RotateCcw, Download,
} from "lucide-react";
import { REFERENCE_ACCEPT } from "../lib/referenceImages";
import type { StandardsInfo } from "../api";

/** What the button is doing right now, shown in place of its label. */
export type ParametricStage = null | "step" | "building" | "converting" | "checking";

interface Props {
  /** Kernel not ready. */
  disabled: boolean;
  stage: ParametricStage;
  /** Name of the STEP file brought in with "Import STEP", if one is loaded. */
  importedStepName: string | null;
  /** A generation is already running, so a new drawing cannot be queued from here. */
  generating: boolean;
  /** Convert the STEP that is already imported. */
  onConvertImported: () => void;
  /** Open this STEP file, show it, convert it, download it. */
  onStepFile: (file: File) => void;
  /** Build the 3D model from these drawing files, then download it as a parametric file. */
  onDrawingFiles: (files: File[]) => void;

  /** Why the model on screen cannot be checked against a drawing right now; null when it can. */
  checkBlocked?: string | null;
  /** Compare the model on screen with these drawing files, and correct it where they differ. */
  onCheckDrawing?: (files: File[]) => void;
  /** The drawing the model on screen was built from in this session, if any. */
  lastDrawingName?: string | null;
  /** The same check, against that drawing. */
  onCheckLastDrawing?: () => void;

  /** The modelling standard in force (null until the backend has answered). */
  standards?: StandardsInfo | null;
  /** Make this file the standard every conversion is written to. */
  onLoadStandards?: (file: File) => void;
  /** Back to the default standard. */
  onResetStandards?: () => void;
  /** Download the standard in force, as a file to edit. */
  onDownloadStandards?: () => void;
}

const STAGE_LABEL: Record<Exclude<ParametricStage, null>, string> = {
  step: "Converting STEP…",
  building: "Building 3D…",
  converting: "Converting…",
  checking: "Checking drawing…",
};

/**
 * Top-bar "Parametric" button.
 *
 *   Convert   — the two ways to a fully constrained FCStd without building the model here
 *               first: from a STEP file, or from a 2D drawing. (The model already on screen
 *               is exported from Export → Parametric.)
 *   Check     — hold the model on screen against a 2D drawing, callout by callout, and
 *               correct what differs. This is how a model that came in as a STEP, or a
 *               2D → 3D build that turned out wrong, is put right.
 *   Standard  — the team's modelling standard (a skill file) that every conversion is
 *               written to: names, parameter labels, a parameter table, what must hold.
 */
export function ParametricMenu({
  disabled, stage, importedStepName, generating, onConvertImported, onStepFile, onDrawingFiles,
  checkBlocked = null, onCheckDrawing, lastDrawingName = null, onCheckLastDrawing,
  standards = null, onLoadStandards, onResetStandards, onDownloadStandards,
}: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stepRef = useRef<HTMLInputElement>(null);
  const drawingRef = useRef<HTMLInputElement>(null);
  const checkRef = useRef<HTMLInputElement>(null);
  const standardsRef = useRef<HTMLInputElement>(null);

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

  const busy = stage !== null;
  const cannotCheck = generating ? "A model is being generated — wait for it to finish" : checkBlocked;
  const standardLine = standards
    ? `${standards.name}${standards.version ? ` v${standards.version}` : ""} · ${standards.source === "loaded" ? standards.fileName : "default"}`
    : "…";

  return (
    <div className="export-wrap" ref={wrapRef}>
      <input
        ref={stepRef}
        type="file"
        accept=".step,.stp"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onStepFile(f);
          e.target.value = "";
        }}
      />
      <input
        ref={drawingRef}
        type="file"
        accept={REFERENCE_ACCEPT}
        multiple
        style={{ display: "none" }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) onDrawingFiles(files);
          e.target.value = "";
        }}
      />
      <input
        ref={checkRef}
        type="file"
        accept={REFERENCE_ACCEPT}
        multiple
        data-role="check-drawing"
        style={{ display: "none" }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) onCheckDrawing?.(files);
          e.target.value = "";
        }}
      />
      <input
        ref={standardsRef}
        type="file"
        accept=".md,.markdown,.json,.txt"
        data-role="standards-file"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onLoadStandards?.(f);
          e.target.value = "";
        }}
      />
      <button
        className="tb-btn tb-btn-feature"
        disabled={disabled || busy}
        title="Convert a STEP file or a 2D drawing into a parametric Part Design FCStd, check the model against a drawing, or choose the modelling standard"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {busy ? (
          <><LoaderCircle size={13} className="spin" /> {STAGE_LABEL[stage]}</>
        ) : (
          <><PencilRuler size={13} /> Parametric <ChevronDown size={12} className={`export-caret${open ? " export-caret-open" : ""}`} /></>
        )}
      </button>
      {open && (
        <div className="export-menu parametric-menu" role="menu">
          <div className="parametric-menu-head">Convert to parametric · Part Design FCStd</div>
          {importedStepName && (
            <button
              className="export-item"
              role="menuitem"
              onClick={() => { setOpen(false); onConvertImported(); }}
            >
              <span className="export-item-icon"><FileBox size={15} /></span>
              <span className="export-item-body">
                <span className="export-item-name">Convert imported STEP</span>
                <span className="export-item-desc" title={importedStepName}>{importedStepName}</span>
              </span>
            </button>
          )}
          <button
            className="export-item"
            role="menuitem"
            onClick={() => { setOpen(false); stepRef.current?.click(); }}
          >
            <span className="export-item-icon"><FolderOpen size={15} /></span>
            <span className="export-item-body">
              <span className="export-item-name">STEP file → Parametric</span>
              <span className="export-item-desc">Open a .step · convert · download</span>
            </span>
          </button>
          <button
            className="export-item"
            role="menuitem"
            disabled={generating}
            title={generating ? "A model is being generated — wait for it to finish" : undefined}
            onClick={() => { setOpen(false); drawingRef.current?.click(); }}
          >
            <span className="export-item-icon"><ImageUp size={15} /></span>
            <span className="export-item-body">
              <span className="export-item-name">2D drawing → Parametric</span>
              <span className="export-item-desc">Image, PDF or SVG · build 3D · download</span>
            </span>
          </button>

          {onCheckDrawing && (
            <>
              <div className="parametric-menu-head parametric-menu-sub">Check the model against a drawing</div>
              <button
                className="export-item"
                role="menuitem"
                disabled={!!cannotCheck}
                title={cannotCheck ?? "Compares every callout of the drawing with the model's parameters and corrects what differs"}
                onClick={() => { setOpen(false); checkRef.current?.click(); }}
              >
                <span className="export-item-icon"><ScanSearch size={15} /></span>
                <span className="export-item-body">
                  <span className="export-item-name">Check against 2D drawing…</span>
                  <span className="export-item-desc">{cannotCheck ?? "Image, PDF or SVG · compare callouts · correct"}</span>
                </span>
              </button>
              {lastDrawingName && onCheckLastDrawing && (
                <button
                  className="export-item"
                  role="menuitem"
                  disabled={!!cannotCheck}
                  title={cannotCheck ?? `Check against ${lastDrawingName}`}
                  onClick={() => { setOpen(false); onCheckLastDrawing(); }}
                >
                  <span className="export-item-icon"><ScanSearch size={15} /></span>
                  <span className="export-item-body">
                    <span className="export-item-name">Check against the drawing it was built from</span>
                    <span className="export-item-desc" title={lastDrawingName}>{lastDrawingName}</span>
                  </span>
                </button>
              )}
            </>
          )}

          {onLoadStandards && (
            <>
              <div className="parametric-menu-head parametric-menu-sub">Modelling standard · skill file</div>
              <div
                className="parametric-standard"
                title={standards ? `${standards.description}${standards.problems.length ? `\n\nNot understood: ${standards.problems.join("; ")}` : ""}` : undefined}
              >
                <BookOpenCheck size={14} />
                <span className="parametric-standard-name">{standardLine}</span>
                {standards && standards.problems.length > 0 && (
                  <span className="parametric-standard-flag">{standards.problems.length} ignored</span>
                )}
              </div>
              <button
                className="export-item"
                role="menuitem"
                onClick={() => { setOpen(false); standardsRef.current?.click(); }}
              >
                <span className="export-item-icon"><FileUp size={15} /></span>
                <span className="export-item-body">
                  <span className="export-item-name">Load standards file…</span>
                  <span className="export-item-desc">SKILL.md or .json · applies to every conversion</span>
                </span>
              </button>
              {onDownloadStandards && (
                <button
                  className="export-item"
                  role="menuitem"
                  onClick={() => { setOpen(false); onDownloadStandards(); }}
                >
                  <span className="export-item-icon"><Download size={15} /></span>
                  <span className="export-item-body">
                    <span className="export-item-name">Download the standard in force</span>
                    <span className="export-item-desc">Every rule, ready to edit</span>
                  </span>
                </button>
              )}
              {standards?.source === "loaded" && onResetStandards && (
                <button
                  className="export-item"
                  role="menuitem"
                  onClick={() => { setOpen(false); onResetStandards(); }}
                >
                  <span className="export-item-icon"><RotateCcw size={15} /></span>
                  <span className="export-item-body">
                    <span className="export-item-name">Use the default standard</span>
                    <span className="export-item-desc">Drop {standards.fileName}</span>
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
