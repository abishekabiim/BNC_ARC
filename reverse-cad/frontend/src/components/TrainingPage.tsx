import { useCallback, useEffect, useRef, useState } from "react";
import {
  GraduationCap, LoaderCircle, Trash2, UploadCloud, X, CheckCircle2, Images, ShieldCheck,
} from "lucide-react";
import { downscaleImageBlob, blobToBase64 } from "../lib/imageUtils";
import {
  uploadTrainingImages, uploadValidationImages, listTrainingObjects, deleteTrainingObject,
  type TrainingObject,
} from "../api";

interface PendingPhoto { file: File; previewUrl: string; }
type Mode = "none" | "train" | "validate";

/**
 * Full-screen Training workspace (fills the content area beside the app's left
 * nav — not a separate page). It's card-driven: the Train + Validate cards act
 * as the entry points. Nothing else shows until one is picked — click Train to
 * reveal the train-an-object form, or Validate to import ground-truth images for
 * a trained object. Success shows a 3-second toast. Backend flow unchanged
 * (photos stored as a reference-image category; typing the name later grounds
 * generation; validation photos kept separate for the exactness check).
 */
export function TrainingPage({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("none");
  const [name, setName] = useState("");
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [objects, setObjects] = useState<TrainingObject[] | null>(null);
  const [validatingSlug, setValidatingSlug] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const validateRef = useRef<HTMLInputElement | null>(null);
  const validateTargetRef = useRef<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  // Transient success popup — auto-dismisses after 3 seconds.
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  const refreshObjects = useCallback(async () => {
    try { setObjects(await listTrainingObjects()); }
    catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void refreshObjects(); }, [refreshObjects]);
  useEffect(() => () => { pending.forEach((p) => URL.revokeObjectURL(p.previewUrl)); }, [pending]);
  useEffect(() => () => { if (toastTimer.current) window.clearTimeout(toastTimer.current); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pickMode = useCallback((m: Mode) => {
    setError(null);
    setMode((cur) => (cur === m ? "none" : m));
  }, []);

  const addFiles = useCallback((files: FileList | File[]) => {
    const imgs = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (imgs.length === 0) { setError("Please choose image files."); return; }
    setError(null);
    setPending((prev) => [...prev, ...imgs.map((file) => ({ file, previewUrl: URL.createObjectURL(file) }))]);
  }, []);
  const removePending = useCallback((idx: number) => {
    setPending((prev) => {
      const removed = prev[idx];
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
  }, []);

  const onTrain = useCallback(async () => {
    const trimmed = name.trim();
    if (!trimmed) { setError("Give the object a name first."); return; }
    if (pending.length === 0) { setError("Add at least one photo."); return; }
    setBusy(true); setError(null);
    setStatus(`Uploading ${pending.length} photo${pending.length > 1 ? "s" : ""}…`);
    try {
      const images = await Promise.all(pending.map(async (p) => {
        const d = await downscaleImageBlob(p.file);
        return { base64: await blobToBase64(d), mimeType: d.type };
      }));
      const result = await uploadTrainingImages(trimmed, images);
      setStatus(null);
      showToast(`Trained "${result.name}" — ${result.imageCount} photo${result.imageCount > 1 ? "s" : ""} stored.`);
      pending.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPending([]); setName("");
      await refreshObjects();
    } catch (e) { setError((e as Error).message); setStatus(null); }
    finally { setBusy(false); }
  }, [name, pending, refreshObjects, showToast]);

  const onDelete = useCallback(async (slug: string) => {
    try { await deleteTrainingObject(slug); await refreshObjects(); }
    catch (e) { setError((e as Error).message); }
  }, [refreshObjects]);

  const onPickValidation = useCallback((slug: string) => {
    validateTargetRef.current = slug;
    validateRef.current?.click();
  }, []);
  const onValidationFiles = useCallback(async (files: FileList) => {
    const slug = validateTargetRef.current;
    if (!slug) return;
    const imgs = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (imgs.length === 0) { setError("Please choose image files."); return; }
    setValidatingSlug(slug); setError(null);
    setStatus(`Uploading ${imgs.length} validation photo${imgs.length > 1 ? "s" : ""}…`);
    try {
      const images = await Promise.all(imgs.map(async (f) => {
        const d = await downscaleImageBlob(f);
        return { base64: await blobToBase64(d), mimeType: d.type };
      }));
      const result = await uploadValidationImages(slug, images);
      setStatus(null);
      showToast(`Added validation photos — ${result.validateCount} total.`);
      await refreshObjects();
    } catch (e) { setError((e as Error).message); setStatus(null); }
    finally { setValidatingSlug(null); validateTargetRef.current = null; }
  }, [refreshObjects, showToast]);

  const hasObjects = objects !== null && objects.length > 0;

  return (
    <div className="tpage">
      <div className="tpage-glow tpage-glow-a" />
      <div className="tpage-glow tpage-glow-b" />

      <header className="tpage-bar">
        <div className="tpage-brand">
          <span className="tpage-brand-mark"><GraduationCap size={17} /></span>
          <span>Object Training</span>
        </div>
        <button className="tpage-close" onClick={onClose} title="Close (Esc)" aria-label="Close training">
          <X size={18} />
        </button>
      </header>

      <div className="tpage-scroll">
        {/* Hero */}
        <section className="tpage-hero">
          <div className="tpage-hero-badge">Object Training</div>
          <h1 className="tpage-hero-title">Bring your <span className="tpage-grad">objects</span><br />to life.</h1>
          <p className="tpage-hero-sub">
            Teach ARC to recognise and build your own objects. Pick <strong>Train</strong> to
            teach it from photos, or <strong>Validate</strong> to add ground-truth
            images that keep the built model exact.
          </p>
        </section>

        {/* Module cards — Train + Validate. Clicking one reveals its flow below. */}
        <section className="tpage-section">
          <div className="tpage-section-label">Modules</div>
          <div className="tpage-module-grid tpage-module-grid-2">
            <button
              type="button"
              className={`tpage-module tpage-module-accent${mode === "train" ? " tpage-module-active" : ""}`}
              onClick={() => pickMode("train")}
            >
              <span className="tpage-module-icon"><GraduationCap size={18} /></span>
              <div className="tpage-module-name">Train</div>
              <div className="tpage-module-desc">Teach ARC an object from your own photos.</div>
            </button>
            <button
              type="button"
              className={`tpage-module tpage-module-accent${mode === "validate" ? " tpage-module-active" : ""}`}
              onClick={() => pickMode("validate")}
            >
              <span className="tpage-module-icon"><ShieldCheck size={18} /></span>
              <div className="tpage-module-name">Validate</div>
              <div className="tpage-module-desc">Import ground-truth images so the built model stays exact.</div>
            </button>
          </div>
        </section>

        {/* Train flow — only after Train is clicked */}
        {mode === "train" && (
          <section className="tpage-section">
            <div className="tpage-section-label">Train an object</div>
            <div className="tpage-card">
              <label className="tpage-label" htmlFor="tpage-name">Object name</label>
              <input
                id="tpage-name" className="tpage-input" type="text"
                placeholder='e.g. "vintage scooter" or "acme bracket v2"'
                value={name} onChange={(e) => setName(e.target.value)} disabled={busy}
              />
              <div
                className="tpage-dropzone"
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }}
              >
                <UploadCloud size={26} />
                <span>Click or drop photos here</span>
                <span className="tpage-dropzone-sub">Multiple angles give the best result</span>
                <input ref={fileRef} type="file" accept="image/*" multiple hidden
                  onChange={(e) => { if (e.target.files?.length) addFiles(e.target.files); e.target.value = ""; }} />
              </div>
              {pending.length > 0 && (
                <div className="tpage-thumb-grid">
                  {pending.map((p, i) => (
                    <div key={p.previewUrl} className="tpage-thumb">
                      <img src={p.previewUrl} alt="" />
                      <button className="tpage-thumb-remove" onClick={() => removePending(i)} disabled={busy} aria-label="Remove photo"><X size={11} /></button>
                    </div>
                  ))}
                </div>
              )}
              <button className="tpage-train-btn" onClick={onTrain} disabled={busy || !name.trim() || pending.length === 0}>
                {busy ? <LoaderCircle size={14} className="spin" /> : <GraduationCap size={14} />}
                {busy ? "Training…" : `Train${pending.length > 0 ? ` · ${pending.length}` : ""}`}
              </button>
              {status && <p className="tpage-status">{status}</p>}
              {error && <p className="tpage-error">⚠ {error}</p>}
            </div>
          </section>
        )}

        {/* Validate flow — only after Validate is clicked */}
        {mode === "validate" && (
          <section className="tpage-section">
            <div className="tpage-section-label">Validate an object — import ground-truth images</div>
            {!hasObjects ? (
              <div className="tpage-empty">
                <ShieldCheck size={30} />
                <p>Nothing to validate yet</p>
                <p className="tpage-empty-sub">Train an object first, then come back to import validation images.</p>
              </div>
            ) : (
              <>
                <div className="tpage-object-grid">
                  {objects!.map((o) => (
                    <div key={o.slug} className="tpage-object-card">
                      <div className="tpage-object-thumb">
                        <img src={`/api/training/${encodeURIComponent(o.slug)}/thumb`} alt={o.name}
                          onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
                      </div>
                      <div className="tpage-object-body">
                        <div className="tpage-object-name" title={o.name}>{o.name}</div>
                        <div className="tpage-object-meta">
                          <span><Images size={11} /> {o.imageCount}</span>
                          <span><ShieldCheck size={11} /> {o.validateCount}</span>
                        </div>
                        <div className="tpage-object-actions">
                          <button className="tpage-obj-validate" onClick={() => onPickValidation(o.slug)} disabled={validatingSlug !== null}>
                            {validatingSlug === o.slug ? <LoaderCircle size={12} className="spin" /> : <UploadCloud size={12} />} Import images
                          </button>
                          <button className="tpage-obj-delete" onClick={() => onDelete(o.slug)} title={`Remove ${o.name}`} aria-label={`Remove ${o.name}`}><Trash2 size={12} /></button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                {status && <p className="tpage-status">{status}</p>}
                {error && <p className="tpage-error">⚠ {error}</p>}
              </>
            )}
          </section>
        )}
      </div>

      {toast && (
        <div className="tpage-toast" role="status">
          <CheckCircle2 size={16} /> {toast}
        </div>
      )}

      <input ref={validateRef} type="file" accept="image/*" multiple hidden
        onChange={(e) => { if (e.target.files?.length) void onValidationFiles(e.target.files); e.target.value = ""; }} />
    </div>
  );
}
