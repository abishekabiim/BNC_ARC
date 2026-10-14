/**
 * The dimension report — the window behind the top bar's "Report" button.
 *
 * Left: what the 2D drawing says (the sheet itself, its overall size, the callouts read off
 * it). Right: what the 3D model on screen measures (size, volume, the radii and flat faces the
 * kernel finds on the solid, its parameters). Below: the two held against each other, one row
 * per callout, with how each row is known — measured on the solid, held by a parameter, or
 * only stated by the engine. A mismatch is the row that stands out.
 *
 * The numbers are assembled in cad/dimension-report.ts; this file only lays them out.
 */
import { useEffect, useRef } from "react";
import { X, FileDown, FileSpreadsheet, ScanSearch, Check, TriangleAlert, CircleHelp, Wrench, LoaderCircle, ImageUp, Hammer, Undo2 } from "lucide-react";
import {
  fmt, show, signed, reportToCsv, verdictBreakdown, STATUS_LABEL, EVIDENCE_LABEL, LEGEND, TOLERANCE_NOTE,
  type DimensionReport, type ReportRow,
} from "../cad/dimension-report";
import { describeSharp, describeTilts } from "../cad/model-facts";
import { REFERENCE_ACCEPT } from "../lib/referenceImages";
import type { FixPlan } from "../cad/direct-fix";

/**
 * "Fix in the model": the report's mismatches corrected in the solid itself (cad/direct-fix.ts) —
 * the way a part imported from a STEP file, which has no history, is corrected. The plan is shown
 * before anything is changed: which rows, by which edit, and for the others why not.
 */
export interface DirectFixProps {
  plan: FixPlan | null;
  /** Why there is no plan to act on (the script changed since the comparison; nothing editable on screen). */
  blocked: string | null;
  /** The fix is being made: what it is doing. */
  busy: string | null;
  onApply: () => void;
  /** Put the model back as it was before the last direct fix (while that is still the model on screen). */
  onUndo?: () => void;
  /** What the last direct fix did, while its model is the one on screen. */
  done: { rows: number; failed: Array<{ callout: string; why: string }> } | null;
}

interface Props {
  report: DimensionReport;
  /** The drawing — as it was given in this session, or the sheets kept with a stored part. */
  images: Array<{ name: string; url: string; dataUrl: string }>;
  /** Download this report as a PDF (the same one the top bar's Report ▸ Download PDF makes). */
  onDownloadPdf: () => void;
  /** That PDF is being made. */
  pdfBusy: boolean;
  /** A comparison is running: what to say while it does. */
  busy: string | null;
  /** Why the model cannot be compared with a drawing right now; null when it can. */
  blocked: string | null;
  /** Compare the model with the drawing it was built from (when there is one). */
  onCompareLast?: () => void;
  /** Compare the model with these drawing files. */
  onCompareFiles: (files: File[]) => void;
  /** Correct the model from the drawing it was compared with. */
  onCorrect?: () => void;
  /** Correct the mismatches in the model directly, without an engine run. */
  fix?: DirectFixProps;
  onClose: () => void;
}

const ICON = { match: Check, corrected: Wrench, mismatch: TriangleAlert, unclear: CircleHelp } as const;

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const fileStem = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "model";
function Row({ row, index }: { row: ReportRow; index: number }) {
  const Icon = ICON[row.status];
  return (
    <tr className={`rep-row rep-${row.status}`}>
      <td className="rep-n">{index}</td>
      <td className="rep-callout">{row.callout}</td>
      <td className="rep-what">{row.what || "—"}</td>
      <td className="rep-num">{show(row.drawing, row.unit)}</td>
      <td className="rep-num">{show(row.model, row.unit)}</td>
      <td className="rep-num">{row.delta === null ? "—" : signed(row.delta)}</td>
      <td className="rep-result"><Icon size={12} /> {STATUS_LABEL[row.status]}</td>
      <td className="rep-by">
        <span className={`rep-chip rep-chip-${row.evidence}`}>{EVIDENCE_LABEL[row.evidence]}</span>
        <span className="rep-evidence">{row.evidenceNote}</span>
      </td>
    </tr>
  );
}

function DirectFix({ fix, mismatches, disabled }: { fix: DirectFixProps; mismatches: number; disabled: boolean }) {
  const plan = fix.plan;
  const rows = plan ? plan.fixes.reduce((n, f) => n + 1 + f.also.length, 0) : 0;
  if (mismatches === 0 && !fix.done && !fix.onUndo) return null;
  const head = fix.blocked ? "Cannot be planned yet"
    : !plan || plan.mismatches === 0 ? "Nothing left to correct"
    : rows === 0 ? `None of the ${plan.mismatches} mismatch${plan.mismatches === 1 ? "" : "es"} can be corrected by a direct edit`
    : `${rows} of ${plan.mismatches} mismatch${plan.mismatches === 1 ? "" : "es"} can be corrected in the model directly`;
  return (
    <section className="rep-card rep-fix" data-role="report-fix">
      <h3 className="rep-h"><span className="rep-tag">[FIX]</span> Correct in the model · {head}</h3>
      {fix.busy && <div className="rep-banner rep-banner-busy"><LoaderCircle size={13} className="spin" /> {fix.busy}</div>}
      {fix.done && (
        <div className="rep-fix-done" data-role="report-fix-done">
          {fix.done.rows > 0 && <span><Check size={12} /> {fix.done.rows} row{fix.done.rows === 1 ? "" : "s"} corrected directly — measured again below. Export ▾ → STEP gives the corrected file.</span>}
          {fix.done.failed.map((f) => (
            <span key={f.callout + f.why} className="rep-fix-failed"><TriangleAlert size={12} /> {f.callout}: not made — {f.why}</span>
          ))}
        </div>
      )}
      {fix.blocked && <div className="rep-hint">{fix.blocked}.</div>}
      {plan && (plan.fixes.length > 0 || plan.skipped.length > 0) && (
        <ul className="rep-fix-list">
          {plan.fixes.map((f) => (
            <li key={f.key} className="rep-fix-can">
              <span className="rep-fix-mark"><Wrench size={11} /> edit</span>
              <span><b>{f.callout}</b>{f.what ? ` — ${f.what}` : ""}: {f.says}
                {f.also.length > 0 ? ` · ${f.also.length} more row${f.also.length === 1 ? "" : "s"} come${f.also.length === 1 ? "s" : ""} right with it` : ""}</span>
            </li>
          ))}
          {plan.skipped.map((s) => (
            <li key={s.key} className="rep-fix-cannot">
              <span className="rep-fix-mark"><CircleHelp size={11} /> not</span>
              <span><b>{s.callout}</b>{s.what ? ` — ${s.what}` : ""}: {s.why}.</span>
            </li>
          ))}
        </ul>
      )}
      <div className="rep-compare">
        {plan && plan.fixes.length > 0 && (
          <button
            className="tb-btn tb-btn-feature" disabled={disabled || !!fix.busy || !!fix.blocked} data-role="report-fix-apply"
            title="Edits the solid itself: each correction is added to the script as an offset(…) line, proven by a build, and the rows are measured again"
            onClick={fix.onApply}
          >
            <Hammer size={13} /> Fix {rows} in the model
          </button>
        )}
        {fix.onUndo && (
          <button className="tb-btn" disabled={disabled || !!fix.busy} data-role="report-fix-undo" title="Puts the model back as it was before the direct fix" onClick={fix.onUndo}>
            <Undo2 size={13} /> Undo the direct fix
          </button>
        )}
      </div>
      <div className="rep-hint">
        A direct edit changes the solid as it stands — a flat face is moved (with the rounds that blend into it), the part is made
        longer or shorter where its cross-section is constant, a hole or pin is resized, a parameter is set. It is how a part
        imported from a STEP file, which has no history, is corrected. Nothing is edited by guess: a row that does not say where it
        is measured, a round between two faces, an angle or a missing feature is left to the script or to “Correct the model”.
      </div>
    </section>
  );
}

export function ReportPanel({ report, images, onDownloadPdf, pdfBusy, busy, blocked, onCompareLast, onCompareFiles, onCorrect, fix, onClose }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const { verdict: v, drawing: d, model } = report;
  const m = model.metrics;
  const facts = model.facts;
  const rows = [...report.overall, ...report.callouts];
  const tone = v.ok === null ? "none" : v.ok ? "ok" : "bad";
  const radii = (list: Array<{ radius: number; count: number }>) =>
    list.length ? list.map((r) => `R${fmt(r.radius)} × ${r.count}`).join("  ·  ") : "none";
  const stated = (n: number | undefined) => (n === undefined ? "—" : fmt(n));
  const drawingSize = [d.size.w, d.size.d, d.size.h].some((x) => x !== undefined)
    ? `${stated(d.size.w)} × ${stated(d.size.d)} × ${stated(d.size.h)} mm` : "not stated";
  const kinds = (Object.entries(d.kinds) as Array<[string, number]>).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`).join(" · ");
  const compareTitle = blocked ?? "Reads every callout of the drawing and holds it against the model — nothing is changed";
  const engineLine =
    report.engine?.kind === "build" ? "Compared by the ARC engine when it built this model"
    : report.engine?.kind === "check" ? "Compared and corrected by the ARC engine"
    : report.engine?.kind === "compare" ? "Compared by the ARC engine on request"
    : report.engine?.kind === "stored" ? "Comparison kept with this model in the library"
    : null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box rep-box" role="dialog" aria-label="Dimension report" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header rep-header">
          <div>
            <span className="rep-eyebrow">Dimension report · 2D drawing against 3D model</span>
            <div className="modal-title rep-title">{report.title}</div>
          </div>
          <div className="rep-actions">
            <button
              className="tb-btn tb-btn-feature" disabled={pdfBusy || (rows.length === 0 && !m)} data-role="report-download-pdf"
              title="The whole report as a PDF: the drawing, pictures and measurements of the model, every dimension"
              onClick={onDownloadPdf}
            >
              {pdfBusy ? <><LoaderCircle size={13} className="spin" /> Making PDF…</> : <><FileDown size={13} /> Download PDF</>}
            </button>
            <button
              className="tb-btn" disabled={rows.length === 0}
              title="The comparison table as a spreadsheet"
              onClick={() => download(`dimension-report-${fileStem(report.title)}.csv`, reportToCsv(report), "text/csv")}
            >
              <FileSpreadsheet size={13} /> CSV
            </button>
            <button className="modal-close" onClick={onClose} title="Close" aria-label="Close the report"><X size={15} /></button>
          </div>
        </div>

        <div className="rep-body">
          <div className={`rep-verdict rep-verdict-${tone}`} data-role="report-verdict">
            <span className="rep-verdict-mark">{tone === "ok" ? <Check size={18} /> : tone === "bad" ? <TriangleAlert size={18} /> : <CircleHelp size={18} />}</span>
            <div>
              <div className="rep-verdict-head">{v.headline}</div>
              <div className="rep-verdict-sub">{verdictBreakdown(v)}</div>
            </div>
          </div>

          {report.stale && (
            <div className="rep-banner">
              The script has been edited since the engine compared it with the drawing. Rows held by a parameter follow the
              PARAMS panel; rows the engine stated are of the earlier script — compare again to refresh them.
            </div>
          )}
          {busy && <div className="rep-banner rep-banner-busy"><LoaderCircle size={13} className="spin" /> {busy}</div>}
          {fix && <DirectFix fix={fix} mismatches={v.mismatch} disabled={!!busy} />}

          <div className="rep-cols">
            <section className="rep-card">
              <h3 className="rep-h"><span className="rep-tag">[001]</span> 2D drawing</h3>
              {images.length > 0 && (
                <div className="rep-sheets">
                  {images.map((im) => <img key={im.url} src={im.url} alt={im.name} title={im.name} />)}
                </div>
              )}
              <dl className="rep-kv">
                <dt>Drawing</dt><dd>{d.name ?? "not attached in this session"}{d.pages > 1 ? ` · ${d.pages} pages` : ""}</dd>
                <dt>Part name</dt><dd>{d.partName ?? "—"}</dd>
                <dt>Overall size (X × Y × Z)</dt><dd>{drawingSize}</dd>
                <dt>Material</dt><dd>{d.material ?? "not stated"}</dd>
                <dt>Weight</dt><dd>{d.massG !== null ? `${fmt(d.massG, 1)} g` : "not stated"}</dd>
                <dt>Callouts read</dt><dd>{d.calloutCount > 0 ? `${d.calloutCount} — ${kinds}` : "none yet"}</dd>
                {d.note && (<><dt>Note</dt><dd>{d.note}</dd></>)}
              </dl>
              <div className="rep-compare">
                <input
                  ref={fileRef} type="file" accept={REFERENCE_ACCEPT} multiple data-role="report-drawing" style={{ display: "none" }}
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    if (files.length > 0) onCompareFiles(files);
                    e.target.value = "";
                  }}
                />
                {onCompareLast && (
                  <button className="tb-btn tb-btn-feature" disabled={!!blocked || !!busy} title={compareTitle} onClick={onCompareLast}>
                    <ScanSearch size={13} /> Compare with this drawing
                  </button>
                )}
                <button className="tb-btn" disabled={!!blocked || !!busy} title={compareTitle} onClick={() => fileRef.current?.click()}>
                  <ImageUp size={13} /> {onCompareLast ? "Another drawing…" : "Compare with a drawing…"}
                </button>
                {onCorrect && v.mismatch > 0 && (
                  <button
                    className="tb-btn" disabled={!!blocked || !!busy}
                    title={blocked ?? "The engine sets each differing dimension to the drawing's value and shows the corrected model"}
                    onClick={onCorrect}
                  >
                    <Wrench size={13} /> Correct the model
                  </button>
                )}
              </div>
              {blocked && <div className="rep-hint">{blocked}.</div>}
            </section>

            <section className="rep-card">
              <h3 className="rep-h"><span className="rep-tag">[002]</span> 3D model</h3>
              {!m ? (
                <div className="rep-hint">No geometry on screen to measure.</div>
              ) : (
                <dl className="rep-kv">
                  <dt>Size (X × Y × Z)</dt><dd>{fmt(m.w)} × {fmt(m.d)} × {fmt(m.h)} mm</dd>
                  <dt>Volume</dt><dd>{fmt(m.volumeMm3 / 1000)} cm³</dd>
                  <dt>Surface area</dt><dd>{fmt(m.surfaceAreaMm2 / 100)} cm²</dd>
                  <dt>Weight</dt><dd>{model.massG !== null ? `${fmt(model.massG, 1)} g · ${model.material}` : "—"}</dd>
                  {facts ? (
                    <>
                      <dt>Faces · edges</dt>
                      <dd>{facts.faceCount} ({facts.surfaces.map((s) => `${s.type} ${s.count}`).join(", ")}) · {facts.edgeCount}</dd>
                      <dt>Cylindrical faces</dt><dd>{radii(facts.cylinders)}</dd>
                      {facts.spheres.length > 0 && (<><dt>Spherical faces</dt><dd>{radii(facts.spheres)}</dd></>)}
                      {facts.cones.length > 0 && (
                        <><dt>Conical faces</dt><dd>{facts.cones.map((c) => `R${fmt(c.baseRadius)} → R${fmt(c.topRadius)} × ${c.count}`).join("  ·  ")}</dd></>
                      )}
                      <dt>Circular edges</dt><dd>{radii(facts.circles)}</dd>
                      {(["x", "y", "z"] as const).map((a) => (
                        <FlatFaces key={a} axis={a.toUpperCase()} at={facts.planes[a]} />
                      ))}
                      {facts.tilted.length > 0 && (<><dt>Tilted flat faces</dt><dd>{describeTilts(facts.tilted)}</dd></>)}
                      {facts.sharp && (<><dt>Sharp edges</dt><dd>{describeSharp(facts.sharp)}</dd></>)}
                    </>
                  ) : (
                    <><dt>Faces and radii</dt><dd>not read for this model — press Run in the Code panel to build it with its surfaces</dd></>
                  )}
                </dl>
              )}
              {model.params.length > 0 && (
                <>
                  <h4 className="rep-h4">Parameters · {model.params.length}</h4>
                  <dl className="rep-kv rep-params">
                    {model.params.map((p) => (
                      <ParamLine key={p.label} label={p.label} value={p.value} edited={p.edited} was={p.defaultVal} />
                    ))}
                  </dl>
                </>
              )}
            </section>
          </div>

          <section className="rep-card rep-table-card">
            <h3 className="rep-h"><span className="rep-tag">[003]</span> Drawing against model</h3>
            {rows.length === 0 ? (
              <div className="rep-hint">
                No drawing figures have been compared with this model yet. A model built from a drawing arrives with its
                comparison; for any other model, choose its drawing above.
              </div>
            ) : (
              <div className="rep-table-wrap">
                <table className="rep-table" data-role="report-table">
                  <thead>
                    <tr>
                      <th>#</th><th>Callout</th><th>What it dimensions</th>
                      <th className="rep-num">Drawing</th><th className="rep-num">Model</th><th className="rep-num">Difference</th>
                      <th>Result</th><th>Checked by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, i) => <Row key={row.key} row={row} index={i + 1} />)}
                  </tbody>
                </table>
              </div>
            )}
            {(engineLine || report.engine?.summary) && (
              <div className="rep-engine">
                {engineLine}{report.engine?.at ? ` · ${new Date(report.engine.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
                {report.engine?.summary ? ` — ${report.engine.summary}` : ""}
              </div>
            )}
          </section>

          {model.kernelNotes.length > 0 && (
            <section className="rep-card">
              <h3 className="rep-h"><span className="rep-tag">[004]</span> Not built as written</h3>
              <ul className="rep-notes">
                {model.kernelNotes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            </section>
          )}

          <div className="rep-legend">
            {LEGEND.map(([word, meaning]) => <span key={word}><b>{word}</b> — {meaning} </span>)}
            {TOLERANCE_NOTE}
          </div>
        </div>
      </div>
    </div>
  );
}

function FlatFaces({ axis, at }: { axis: string; at: number[] }) {
  if (at.length === 0) return null;
  const shown = at.length > 14 ? [...at.slice(0, 13).map((v) => fmt(v)), `… ${at.length - 13} more`] : at.map((v) => fmt(v));
  return (<><dt>Flat faces at {axis}</dt><dd>{shown.join("  ·  ")}</dd></>);
}

function ParamLine({ label, value, edited, was }: { label: string; value: number; edited: boolean; was: number }) {
  return (
    <>
      <dt title={label}>{label}</dt>
      <dd className={edited ? "rep-edited" : undefined}>{fmt(value)}{edited ? ` · edited (script: ${fmt(was)})` : ""}</dd>
    </>
  );
}
