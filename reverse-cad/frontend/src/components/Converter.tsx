import { useCallback, useEffect, useRef, useState } from "react";
import { Upload, LoaderCircle, Download, CheckCircle, AlertTriangle, Info, FlaskConical, Eye } from "lucide-react";

interface Props {
  kernel: { name: string } | null;
  kernelReady: boolean;
  onSendToDFM?: (bytes: Uint8Array, name: string) => void;
  /** Show the converted model in the 3D workspace (renders the source mesh). */
  onViewMesh?: (file: File) => void;
}

type Status = "idle" | "converting" | "done" | "error";

const STEPS = [
  "Reading file…",
  "Parsing triangles…",
  "Segmenting planar regions…",
  "Sewing & building solid…",
  "Writing STEP…",
];

const MAX_FILE_BYTES  = 500 * 1024 * 1024; // 500 MB — hard reject
const LARGE_FILE_BYTES = 50 * 1024 * 1024; // 50 MB — show "running off main thread" hint

type WorkerReply =
  | { type: "ready" }
  | { type: "progress"; id: number; phase: string; frac: number }
  | { type: "done";  id: number; step: ArrayBuffer; faceted: boolean }
  | { type: "error"; id: number; message: string };

/** Compact "2m 05s" / "45s" formatting for elapsed / remaining times. */
function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const s = Math.round(sec);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

function readTriCount(bytes: Uint8Array): number {
  if (bytes.byteLength < 84) return 0;
  // Detect ASCII STL only for small files (large ASCII STLs are rare)
  if (bytes.byteLength < 1_000_000) {
    const head = new TextDecoder("ascii", { fatal: false }).decode(bytes.slice(0, 6));
    if (/^\s*solid/i.test(head)) {
      return (new TextDecoder().decode(bytes).match(/\bfacet\b/gi) ?? []).length;
    }
  }
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
}

type Pending = { resolve: (v: Uint8Array) => void; reject: (e: Error) => void };

export function Converter({ kernel: _kernel, kernelReady: _kernelReady, onSendToDFM, onViewMesh }: Props) {
  const fileRef      = useRef<HTMLInputElement>(null);
  const sourceFileRef = useRef<File | null>(null); // source STL, for "View in workspace"
  const workerRef    = useRef<Worker | null>(null);
  const pendingRef   = useRef<Map<number, Pending>>(new Map());
  const idRef        = useRef(0);
  const sewStartRef  = useRef(0);
  const fracRef      = useRef(-1); // latest worker fraction (read inside the timer)

  const [status,      setStatus]      = useState<Status>("idle");
  const [fileName,    setFileName]    = useState<string | null>(null);
  const [fileSize,    setFileSize]    = useState<number>(0);
  const [triCount,    setTriCount]    = useState<number | null>(null);
  const [stepIdx,     setStepIdx]     = useState(0);
  const [elapsed,     setElapsed]     = useState(0);
  const [convFrac,    setConvFrac]    = useState(-1);   // 0..1 worker progress, -1 = unknown
  const [convPhase,   setConvPhase]   = useState("");
  const [etaSec,      setEtaSec]      = useState<number | null>(null);
  const [resultBytes, setResultBytes] = useState<Uint8Array | null>(null);
  const [errorMsg,    setErrorMsg]    = useState<string | null>(null);
  const [dragging,    setDragging]    = useState(false);
  const [isLargeFile, setIsLargeFile] = useState(false);
  const [isFaceted,   setIsFaceted]   = useState(false);

  // Elapsed timer + ETA estimate — active while the worker phase (≥3) runs.
  // ETA = elapsed × (1 − frac) / frac, refreshed twice a second.
  useEffect(() => {
    if (status !== "converting" || stepIdx < 3) { setElapsed(0); setEtaSec(null); return; }
    sewStartRef.current = Date.now();
    const id = setInterval(() => {
      const el = (Date.now() - sewStartRef.current) / 1000;
      setElapsed(Math.floor(el));
      const frac = fracRef.current;
      // Only estimate once meaningfully underway, to avoid wild early guesses.
      if (frac > 0.03 && frac < 1 && el > 1) {
        setEtaSec(el * (1 - frac) / frac);
      } else if (frac >= 1) {
        setEtaSec(0);
      }
    }, 500);
    return () => clearInterval(id);
  }, [status, stepIdx]);

  // Create the conversion worker once on mount and immediately warm up OCCT so
  // the first file conversion skips the 2–3 s WASM load delay.
  useEffect(() => {
    const w = new Worker(
      new URL("../cad/kernel/occt/converter.worker.ts", import.meta.url),
      { type: "module" },
    );

    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const msg = e.data;
      if (msg.type === "progress") {
        if (pendingRef.current.has(msg.id)) {
          fracRef.current = msg.frac;
          setConvFrac(msg.frac);
          setConvPhase(msg.phase);
        }
      } else if (msg.type === "done") {
        const p = pendingRef.current.get(msg.id);
        if (p) {
          if (msg.faceted) setIsFaceted(true);
          p.resolve(new Uint8Array(msg.step));
          pendingRef.current.delete(msg.id);
        }
      } else if (msg.type === "error") {
        const p = pendingRef.current.get(msg.id);
        if (p) { p.reject(new Error(msg.message)); pendingRef.current.delete(msg.id); }
      }
    };

    w.onerror = (e) => {
      for (const [, p] of pendingRef.current) p.reject(new Error(e.message ?? "Worker error"));
      pendingRef.current.clear();
    };

    workerRef.current = w;
    w.postMessage({ type: "warmup" }); // load OCCT WASM in background

    return () => { w.terminate(); workerRef.current = null; };
  }, []);

  const convertViaWorker = useCallback((bytes: Uint8Array): Promise<Uint8Array> => {
    return new Promise<Uint8Array>((resolve, reject) => {
      const w = workerRef.current;
      if (!w) { reject(new Error("Converter worker not initialised.")); return; }
      const id = ++idRef.current;
      pendingRef.current.set(id, { resolve, reject });
      // Transfer the ArrayBuffer — zero-copy handoff for large files
      w.postMessage({ type: "convert" as const, id, buf: bytes.buffer }, [bytes.buffer]);
    });
  }, []);

  const convert = useCallback(async (file: File) => {
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg(
        `File is ${(file.size / 1024 / 1024).toFixed(0)} MB — maximum supported size is 500 MB.`,
      );
      setStatus("error");
      return;
    }

    sourceFileRef.current = file; // keep the source mesh for "View in workspace"
    setStatus("converting");
    setFileName(file.name);
    setFileSize(file.size);
    setResultBytes(null);
    setErrorMsg(null);
    setTriCount(null);
    setIsFaceted(false);
    setConvFrac(-1);
    setConvPhase("");
    setEtaSec(null);
    fracRef.current = -1;
    setIsLargeFile(file.size > LARGE_FILE_BYTES);

    try {
      const tick = () => new Promise<void>((r) => setTimeout(r, 16));

      // Step 0 — read from disk
      setStepIdx(0); await tick();
      const bytes = new Uint8Array(await file.arrayBuffer());

      // Step 1 — count triangles (pure JS, instant)
      setStepIdx(1); await tick();
      setTriCount(readTriCount(bytes));

      // Step 2 — yield so React renders triangle count
      setStepIdx(2); await tick();

      // Step 3 — heavy OCCT work runs in the worker thread (non-blocking)
      setStepIdx(3);
      const stepData = await convertViaWorker(bytes);
      // Note: `bytes.buffer` is now transferred (detached) — do not access it below

      setStepIdx(4); await tick();
      setResultBytes(stepData);
      setStatus("done");
    } catch (e) {
      setErrorMsg((e as Error).message ?? "Conversion failed.");
      setStatus("error");
    }
  }, [convertViaWorker]);

  const pickFile = useCallback(() => fileRef.current?.click(), []);

  const onFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void convert(f);
    e.target.value = "";
  }, [convert]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) void convert(f);
  }, [convert]);

  const downloadStep = useCallback(() => {
    if (!resultBytes || !fileName) return;
    const base = fileName.replace(/\.stl$/i, "");
    const buf  = resultBytes.buffer.slice(
      resultBytes.byteOffset,
      resultBytes.byteOffset + resultBytes.byteLength,
    ) as ArrayBuffer;
    const blob = new Blob([buf], { type: "application/octet-stream" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href = url; a.download = `${base}.step`; a.click();
    URL.revokeObjectURL(url);
  }, [resultBytes, fileName]);

  const reset = useCallback(() => {
    setStatus("idle");
    setFileName(null);
    setFileSize(0);
    setTriCount(null);
    setResultBytes(null);
    setErrorMsg(null);
    setStepIdx(0);
    setElapsed(0);
    setConvFrac(-1);
    setConvPhase("");
    setEtaSec(null);
    fracRef.current = -1;
    setIsLargeFile(false);
    setIsFaceted(false);
  }, []);

  return (
    <div className="converter">
      <div className="panel-section-title">STL → STEP Converter</div>
      <div className="panel-section-sub">
        Upload an STL mesh — download a B-Rep STEP solid usable in any CAD tool.
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".stl"
        style={{ display: "none" }}
        onChange={onFileChange}
      />

      {/* Drop zone — hidden while converting */}
      {status !== "converting" && (
        <div
          className={`conv-dropzone${dragging ? " conv-dropzone-active" : ""}`}
          role="button"
          tabIndex={0}
          onClick={pickFile}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") pickFile(); }}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          aria-label="Drop STL file here or click to browse"
        >
          <Upload size={28} strokeWidth={1.2} className="conv-drop-icon" />
          <span className="conv-drop-label">
            {dragging ? "Drop to convert" : status === "done" ? "Drop another STL" : "Drop STL or click to browse"}
          </span>
          <span className="conv-drop-hint">.stl files only · binary or ASCII · up to 500 MB</span>
        </div>
      )}

      {/* Step progress */}
      {status === "converting" && (
        <div className="conv-progress-wrap">
          <div className="conv-progress-header">
            <LoaderCircle size={14} className="spin" />
            <span className="conv-progress-file">{fileName}</span>
            {fileSize > 0 && (
              <span className="conv-progress-size">
                ({(fileSize / 1024 / 1024).toFixed(1)} MB)
              </span>
            )}
          </div>

          {isLargeFile && (
            <div className="conv-offthread-notice">
              Converting in background — page stays responsive
            </div>
          )}

          {/* High-poly curved mesh note — shown once triangle count is known */}
          {triCount !== null && triCount > 50_000 && stepIdx >= 2 && (
            <div className="conv-curved-warn">
              <AlertTriangle size={11} />
              High triangle count ({triCount.toLocaleString()}). The downloaded STEP is simplified to
              open and shade in any CAD viewer. Use “View in workspace” to see the full-detail model.
            </div>
          )}

          <div className="conv-steps">
            {STEPS.map((label, i) => {
              const done    = i < stepIdx;
              const active  = i === stepIdx;
              return (
                <div
                  key={i}
                  className={`conv-step${done ? " conv-step-done" : active ? " conv-step-active" : " conv-step-wait"}`}
                >
                  <span className="conv-step-dot">
                    {done ? "✓" : active ? <LoaderCircle size={10} className="spin" /> : "·"}
                  </span>
                  <span className="conv-step-label">
                    {label}
                    {active && i === 1 && triCount !== null && (
                      <span className="conv-step-info"> {triCount.toLocaleString()} tris</span>
                    )}
                    {active && i === 3 && elapsed > 0 && (
                      <span className="conv-step-info"> {fmtDuration(elapsed)}</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Live progress bar + ETA — driven by worker fraction during the heavy phase */}
          {stepIdx >= 3 && convFrac >= 0 && (
            <div className="conv-progress-bar-wrap">
              <div className="conv-progress-bar-track">
                <div
                  className="conv-progress-bar-fill"
                  style={{ width: `${Math.round(Math.min(1, Math.max(0, convFrac)) * 100)}%` }}
                />
              </div>
              <div className="conv-progress-bar-meta">
                <span>{convPhase || "Working"} · {Math.round(convFrac * 100)}%</span>
                <span>
                  {fmtDuration(elapsed)} elapsed
                  {etaSec !== null && convFrac < 1 && <> · ~{fmtDuration(etaSec)} left</>}
                </span>
              </div>
            </div>
          )}

          {triCount !== null && (
            <div className="conv-tri-badge">{triCount.toLocaleString()} triangles</div>
          )}
        </div>
      )}

      {/* Done */}
      {status === "done" && resultBytes && (
        <div className="conv-result">
          <div className="conv-status conv-status-ok">
            <CheckCircle size={15} />
            <span>
              Converted&nbsp;<strong>{fileName}</strong>
              {triCount !== null && (
                <span className="conv-size"> · {triCount.toLocaleString()} tris</span>
              )}
              <span className="conv-size"> → {
                resultBytes.byteLength >= 1024 * 1024
                  ? `${(resultBytes.byteLength / 1024 / 1024).toFixed(1)} MB`
                  : `${(resultBytes.byteLength / 1024).toFixed(1)} KB`
              } STEP</span>
              {isFaceted && (
                <span className="conv-faceted-tag"> · CAD-ready</span>
              )}
            </span>
          </div>
          {isFaceted && (
            <div className="conv-faceted-note">
              Curved/organic mesh — the downloaded STEP is a simplified faceted B-Rep that opens and
              shades in any CAD viewer (imagetostl, BNC CAD, …). For the <strong>full-detail</strong>
              model, click <strong>View in workspace</strong> below — it renders every triangle here
              in the browser.
            </div>
          )}
          <div className="conv-actions">
            <button className="conv-btn-dl" onClick={downloadStep}>
              <Download size={13} /> Download STEP
            </button>
            <button className="conv-btn-reset" onClick={reset} title="Convert another file">
              Convert another
            </button>
          </div>
          {onViewMesh && sourceFileRef.current && (
            <button
              className="conv-btn-view"
              onClick={() => { if (sourceFileRef.current) onViewMesh(sourceFileRef.current); }}
              title="Show the converted model in the 3D workspace (full quality)"
            >
              <Eye size={13} /> View in workspace
            </button>
          )}
          {onSendToDFM && (
            <button
              className="conv-btn-dfm"
              onClick={() => {
                const name = fileName?.replace(/\.stl$/i, "") ?? "Part";
                onSendToDFM(resultBytes, name);
              }}
            >
              <FlaskConical size={13} /> Check DFM
            </button>
          )}
        </div>
      )}

      {/* Error */}
      {status === "error" && (
        <div className="conv-result">
          <div className="conv-status conv-status-err">
            <AlertTriangle size={15} />
            <span>{errorMsg ?? "Conversion failed."}</span>
          </div>
          <button className="conv-btn-reset" onClick={reset}>Try again</button>
        </div>
      )}

      {/* Quality note */}
      <div className="conv-quality-note">
        <Info size={11} />
        <span>
          <strong>Flat surfaces</strong> (walls, lids, flanges) export as smooth analytical planes.
          <strong> Curved surfaces</strong> (spheres, fillets, cylinders from STL mesh) remain faceted
          — for fully smooth curved STEP, generate the model directly in BNC ARC and use Export → STEP.
        </span>
      </div>

      <div className="conv-info">
        <div className="conv-info-title">How it works</div>
        <ol className="conv-info-list">
          <li>Parses binary or ASCII STL — any size up to 500 MB</li>
          <li>Welds shared vertices; segments connected planar regions</li>
          <li>One B-Rep face per planar region (with holes) — flat walls become single clean faces</li>
          <li>Sews faces; tries to form a closed solid</li>
          <li>Exports as ISO 10303 STEP AP214</li>
        </ol>
        <p className="conv-info-note">
          Conversion runs in a background thread — the page stays fully responsive even for large files.
        </p>
        <p className="conv-info-note">
          Tip: watertight meshes with flat faces produce the cleanest STEP output.
        </p>
      </div>
    </div>
  );
}
