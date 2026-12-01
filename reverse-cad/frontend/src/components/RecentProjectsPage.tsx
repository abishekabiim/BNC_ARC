import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box, Check, CheckCircle2, Download, Folder, FolderPlus, History, ImageIcon, LoaderCircle, Pencil,
  RefreshCw, Search, TriangleAlert, X,
} from "lucide-react";
import {
  addRecentFolder, fetchRecentFile, listRecentProjects, recentFileUrl, recentThumbUrl, removeRecentFolder,
  removeRecentProject, renameRecentProject, restoreRecentHidden, saveRecentThumb,
  type RecentFolder, type RecentProject,
} from "../api";
import {
  canOpen, filterProjects, formatBytes, formatDay, formatTime, formatsIn, groupByMonth, shortFolder, withoutPicture,
} from "../lib/recentProjects";

interface Props {
  onClose: () => void;
  /** Bring an entry into the workbench (the page is closed by whoever opens it). Throws with the reason when it cannot. */
  onOpen: (project: RecentProject) => Promise<void>;
  /**
   * A picture of a model file, rendered without touching the viewport. Null while the geometry
   * kernel is still loading.
   */
  renderThumb: ((project: RecentProject, bytes: Uint8Array) => Promise<string | null>) | null;
}

/**
 * Recent Projects — every object the user has downloaded from the app, newest first, under its
 * own name: the files in the folders they keep their downloads in, and every download the app has
 * recorded since. Fills the content area beside the left nav, like Training.
 */
export function RecentProjectsPage({ onClose, onOpen, renderThumb }: Props) {
  const [projects, setProjects] = useState<RecentProject[] | null>(null);
  const [folders, setFolders] = useState<RecentFolder[]>([]);
  const [hidden, setHidden] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  // An entry whose only copy is the one kept here is asked about before it goes (it cannot be shown again).
  const [confirming, setConfirming] = useState<string | null>(null);
  const [rendering, setRendering] = useState<{ id: string; done: number; of: number } | null>(null);
  const [folderDraft, setFolderDraft] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const alive = useRef(true);
  const stopRendering = useRef(false);

  const say = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listRecentProjects();
      if (!alive.current) return;
      setProjects(list.projects); setFolders(list.folders); setHidden(list.hidden); setError(null);
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void refresh();
    return () => {
      alive.current = false; stopRendering.current = true;
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, [refresh]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (renaming) setRenaming(null); else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, renaming]);

  const all = projects ?? [];
  const formats = useMemo(() => formatsIn(all), [all]);
  const shown = useMemo(() => filterProjects(all, query, format), [all, query, format]);
  const groups = useMemo(() => groupByMonth(shown), [shown]);
  const unpictured = useMemo(() => withoutPicture(all), [all]);
  // Cards are numbered through the whole list, newest = 001.
  const numberOf = useMemo(() => new Map(all.map((p, i) => [p.id, i + 1])), [all]);

  const open = useCallback(async (p: RecentProject) => {
    if (opening || !canOpen(p)) return;
    setOpening(p.id); setError(null);
    try { await onOpen(p); }
    catch (e) { if (alive.current) setError(`${p.name}: ${(e as Error).message}`); }
    finally { if (alive.current) setOpening(null); }
  }, [onOpen, opening]);

  const commitRename = useCallback(async () => {
    if (!renaming) return;
    const { id, draft } = renaming;
    setRenaming(null);
    const before = all.find((p) => p.id === id);
    if (!before || draft.trim() === before.name) return;
    try { await renameRecentProject(id, draft); await refresh(); }
    catch (e) { setError((e as Error).message); }
  }, [renaming, all, refresh]);

  // A card stands for every download of its object: taking it off takes them all (the next older one
  // would otherwise take its place), so that is asked first when it is more than one file, or a copy only
  // the app has.
  const remove = useCallback(async (p: RecentProject) => {
    if ((!p.folder || p.copies > 1) && confirming !== p.id) { setConfirming(p.id); return; }
    setConfirming(null);
    try {
      await removeRecentProject(p.id);
      await refresh();
      say(p.copies > 1
        ? `"${p.name}" is off the list — all ${p.copies} downloads. Files in your folders stay where they are.`
        : p.folder ? `"${p.name}" is off the list. The file stays in its folder.` : `"${p.name}" was removed.`);
    } catch (e) { setError((e as Error).message); }
  }, [refresh, say, confirming]);

  /** Render pictures for the given entries, one after the other (reading a STEP holds the page for a moment). */
  const renderPictures = useCallback(async (list: RecentProject[]) => {
    if (!renderThumb || rendering || list.length === 0) return;
    stopRendering.current = false;
    let made = 0;
    for (let i = 0; i < list.length; i++) {
      if (stopRendering.current || !alive.current) break;
      const p = list[i]!;
      setRendering({ id: p.id, done: i, of: list.length });
      // (two frames: the card shows that it is being rendered before the kernel takes the page)
      await new Promise((r) => setTimeout(r, 80));
      try {
        const bytes = await fetchRecentFile(p.id);
        const dataUrl = await renderThumb(p, bytes);
        if (!dataUrl) continue;
        await saveRecentThumb(p.id, dataUrl);
        made++;
        if (alive.current) setProjects((cur) => cur?.map((q) => (q.id === p.id ? { ...q, thumbAt: Date.now() } : q)) ?? cur);
      } catch { /* this one stays without a picture; the next is tried */ }
    }
    if (!alive.current) return;
    setRendering(null);
    if (list.length > 1) say(`${made} of ${list.length} previews rendered.`);
    else if (made === 0) say("This file could not be rendered.");
  }, [renderThumb, rendering, say]);

  const addFolder = useCallback(async () => {
    const path = folderDraft.trim();
    if (!path || folderBusy) return;
    setFolderBusy(true); setFolderError(null);
    try { await addRecentFolder(path); setFolderDraft(""); await refresh(); }
    catch (e) { setFolderError((e as Error).message); }
    finally { setFolderBusy(false); }
  }, [folderDraft, folderBusy, refresh]);

  const dropFolder = useCallback(async (path: string) => {
    try { await removeRecentFolder(path); await refresh(); }
    catch (e) { setFolderError((e as Error).message); }
  }, [refresh]);

  const restore = useCallback(async () => {
    try { const n = await restoreRecentHidden(); await refresh(); say(`${n} ${n === 1 ? "entry is" : "entries are"} back on the list.`); }
    catch (e) { setError((e as Error).message); }
  }, [refresh, say]);

  const filtered = query.trim() !== "" || format !== null;

  return (
    <div className="tpage rproj" data-role="recent-projects">
      <header className="tpage-bar">
        <div className="tpage-brand">
          <span className="tpage-brand-mark"><History size={17} /></span>
          <span>Recent Projects</span>
        </div>
        <button className="tpage-close" onClick={onClose} title="Close (Esc)" aria-label="Close recent projects">
          <X size={18} />
        </button>
      </header>

      <div className="tpage-scroll">
        <section className="rproj-head">
          <div className="rproj-head-text">
            <div className="tpage-hero-badge">Recent Projects</div>
            <h1 className="rproj-title">Your <span className="tpage-grad">objects</span>, newest first.</h1>
            <p className="rproj-sub">
              Every model downloaded from ANVIL DRAW 3D, under its own name. Open one to continue working on it, or
              download it again.
            </p>
          </div>
          <dl className="rproj-stats">
            <div><dt>Objects</dt><dd data-role="recent-count">{String(all.length).padStart(2, "0")}</dd></div>
            <div><dt>Folders</dt><dd>{String(folders.length).padStart(2, "0")}</dd></div>
            <div><dt>Latest</dt><dd>{all[0] ? formatDay(all[0].at) : "—"}</dd></div>
          </dl>
        </section>

        <section className="rproj-tools">
          <label className="rproj-search">
            <Search size={13} />
            <input
              type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, file or folder" aria-label="Search recent projects"
            />
          </label>
          {formats.length > 1 && (
            <div className="rproj-keys" role="group" aria-label="Format">
              <button className={`rproj-key${format === null ? " rproj-key-on" : ""}`} onClick={() => setFormat(null)}>All</button>
              {formats.map((f) => (
                <button key={f} className={`rproj-key${format === f ? " rproj-key-on" : ""}`} onClick={() => setFormat(format === f ? null : f)}>{f}</button>
              ))}
            </div>
          )}
          <span className="rproj-tools-gap" />
          {rendering ? (
            <button className="rproj-tool" data-role="recent-render" onClick={() => { stopRendering.current = true; }} title="Stop after the one being rendered">
              <LoaderCircle size={12} className="spin" /> Rendering {rendering.done + 1} / {rendering.of}
            </button>
          ) : unpictured.length > 0 && (
            <button
              className="rproj-tool" data-role="recent-render" disabled={!renderThumb}
              onClick={() => void renderPictures(unpictured)}
              title={renderThumb ? "Render a picture of every object that has none" : "The geometry kernel is still loading"}
            >
              <ImageIcon size={12} /> Render previews · {unpictured.length}
            </button>
          )}
          <button className="rproj-tool" onClick={() => void refresh()} disabled={loading} title="Read the folders again">
            <RefreshCw size={12} className={loading ? "spin" : undefined} /> Refresh
          </button>
        </section>

        {error && (
          <p className="rproj-error" role="alert">
            <TriangleAlert size={13} /> <span>{error}</span>
            <button onClick={() => setError(null)} aria-label="Dismiss"><X size={12} /></button>
          </p>
        )}

        {projects === null ? (
          <div className="tpage-empty rproj-empty"><LoaderCircle size={26} className="spin" /><p>Reading your projects…</p></div>
        ) : all.length === 0 ? (
          <div className="tpage-empty rproj-empty">
            <History size={30} />
            <p>No projects yet</p>
            <p className="tpage-empty-sub">
              A model you download with Export or Parametric appears here. To list files you already have, add the
              folder you keep them in below.
            </p>
          </div>
        ) : shown.length === 0 ? (
          <div className="tpage-empty rproj-empty">
            <Search size={26} />
            <p>Nothing matches</p>
            <p className="tpage-empty-sub">
              <button className="rproj-link" onClick={() => { setQuery(""); setFormat(null); }}>Clear the search</button>
            </p>
          </div>
        ) : groups.map((g) => (
          <section className="tpage-section rproj-group" key={g.key}>
            <div className="tpage-section-label rproj-group-label">
              <span>{g.label}</span><span className="rproj-group-rule" /><span>{String(g.items.length).padStart(2, "0")}</span>
            </div>
            <div className="rproj-grid">
              {g.items.map((p) => {
                const isOpening = opening === p.id;
                const isRendering = rendering?.id === p.id;
                const openable = canOpen(p);
                const number = String(numberOf.get(p.id) ?? 0).padStart(3, "0");
                return (
                  <article key={p.id} className={`rproj-card${isOpening ? " rproj-card-busy" : ""}`} data-role="recent-card" data-id={p.id}>
                    <button
                      type="button" className="rproj-thumb" disabled={!!opening}
                      onClick={() => (openable ? void open(p) : undefined)}
                      title={openable ? `Open ${p.name}` : `${p.format} files are opened in BNC CAD — download it`}
                    >
                      {p.thumbAt !== null ? (
                        <img src={recentThumbUrl(p)} alt="" loading="lazy" draggable={false} />
                      ) : (
                        <span className="rproj-thumb-none">
                          {isRendering ? <LoaderCircle size={22} className="spin" /> : <Box size={30} strokeWidth={0.9} />}
                          <span>{isRendering ? "Rendering" : "No preview"}</span>
                        </span>
                      )}
                      <span className="rproj-index">[{number}]</span>
                      <span className="rproj-chips">
                        <span className="rproj-chip">{p.format}</span>
                        {p.parametric && <span className="rproj-chip rproj-chip-quiet">Parametric</span>}
                        {p.script && <span className="rproj-chip rproj-chip-quiet" title="Opens as the model it was built as, with its parameters">Editable</span>}
                      </span>
                      {isOpening && <span className="rproj-thumb-busy"><LoaderCircle size={20} className="spin" /> Opening</span>}
                    </button>

                    <div className="rproj-body">
                      {renaming?.id === p.id ? (
                        <form className="rproj-rename" onSubmit={(e) => { e.preventDefault(); void commitRename(); }}>
                          <input
                            autoFocus value={renaming.draft} maxLength={120} aria-label="Object name"
                            onChange={(e) => setRenaming({ id: p.id, draft: e.target.value })}
                            onBlur={() => void commitRename()}
                            onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setRenaming(null); } }}
                            placeholder="Name of the object"
                          />
                          <button type="submit" title="Save the name" aria-label="Save the name" onMouseDown={(e) => e.preventDefault()}><Check size={13} /></button>
                        </form>
                      ) : (
                        <div className="rproj-name-row">
                          <h3 className={`rproj-name${p.named ? "" : " rproj-name-none"}`} title={p.named ? p.name : "No name is known for this object — give it one"}>{p.name}</h3>
                          <button
                            className="rproj-icon" title={p.named ? "Rename" : "Name this object"} aria-label="Rename"
                            onClick={() => setRenaming({ id: p.id, draft: p.named ? p.name : "" })}
                          ><Pencil size={12} /></button>
                        </div>
                      )}
                      <div className="rproj-meta">
                        <span>{formatDay(p.at)}</span><i /><span>{formatTime(p.at)}</span><i /><span>{formatBytes(p.bytes)}</span>
                        {p.copies > 1 && <><i /><span className="rproj-copies" title={`Downloaded ${p.copies} times — this is the newest`}>{p.copies} downloads</span></>}
                      </div>
                      <div className="rproj-where" title={p.folder ? `${p.folder}\\${p.fileName}` : `${p.fileName} — kept by ANVIL DRAW 3D`}>
                        <Folder size={11} />
                        <span>{p.folder ? shortFolder(p.folder) : "Kept by ANVIL DRAW 3D"}</span>
                      </div>
                      <div className="rproj-file" title={p.fileName}>{p.fileName}</div>
                    </div>

                    <div className="rproj-actions">
                      <button
                        className="rproj-btn rproj-btn-main" data-role="recent-open" disabled={!openable || !!opening}
                        onClick={() => void open(p)}
                        title={openable ? "Open it in the workbench" : `${p.format} files are opened in BNC CAD`}
                      >{isOpening ? "Opening…" : "Open"}</button>
                      <a className="rproj-btn" href={recentFileUrl(p.id)} download={p.fileName} title={`Download ${p.fileName} again`}>
                        <Download size={12} /> Download
                      </a>
                      {confirming === p.id ? (
                        <button
                          className="rproj-btn rproj-btn-confirm" autoFocus onClick={() => void remove(p)} onBlur={() => setConfirming(null)}
                          title={p.copies > 1
                            ? `Takes all ${p.copies} downloads of it off the list. Files in your folders stay; copies kept by ANVIL DRAW 3D are deleted.`
                            : "This copy is the only one ANVIL DRAW 3D has. It is deleted."}
                        >Remove?</button>
                      ) : (
                        <button
                          className="rproj-icon rproj-icon-box" aria-label="Remove" onClick={() => void remove(p)}
                          title={p.copies > 1
                            ? `Take it off this list — all ${p.copies} downloads of it`
                            : p.folder ? "Take it off this list (the file stays in its folder)" : "Remove it (the copy kept by ANVIL DRAW 3D is deleted)"}
                        ><X size={13} /></button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}

        {projects !== null && filtered && shown.length > 0 && (
          <p className="tpage-status rproj-count">{shown.length} of {all.length} shown</p>
        )}

        <section className="tpage-section rproj-sources">
          <div className="tpage-section-label rproj-group-label">
            <span>Where your downloads are</span><span className="rproj-group-rule" />
          </div>
          <p className="rproj-sources-note">
            Downloads made here are added by themselves. Files you keep in a folder are read from it as they are —
            nothing in the folder is changed.
          </p>
          <ul className="rproj-folders">
            {folders.map((f, i) => (
              <li key={f.path} className={f.ok ? undefined : "rproj-folder-bad"}>
                <span className="rproj-folder-no">[{String(i + 1).padStart(2, "0")}]</span>
                <span className="rproj-folder-path" title={f.path}>{f.path}</span>
                <span className="rproj-folder-count">{f.ok ? `${f.count} ${f.count === 1 ? "file" : "files"}` : f.error ?? "Not readable"}</span>
                <button className="rproj-icon" title="Stop reading this folder (its files stay as they are)" aria-label="Remove folder" onClick={() => void dropFolder(f.path)}><X size={12} /></button>
              </li>
            ))}
          </ul>
          <form className="rproj-folder-add" onSubmit={(e) => { e.preventDefault(); void addFolder(); }}>
            <input
              value={folderDraft} onChange={(e) => { setFolderDraft(e.target.value); setFolderError(null); }}
              placeholder="Paste a folder's full path, for example D:\CAD\exports" aria-label="Folder path" spellCheck={false}
            />
            <button type="submit" className="rproj-btn" disabled={!folderDraft.trim() || folderBusy}>
              {folderBusy ? <LoaderCircle size={12} className="spin" /> : <FolderPlus size={12} />} Add folder
            </button>
          </form>
          {folderError && <p className="rproj-error" role="alert"><TriangleAlert size={13} /> <span>{folderError}</span></p>}
          {hidden > 0 && (
            <p className="tpage-status rproj-hidden">
              {hidden} taken off the list · <button className="rproj-link" onClick={() => void restore()}>Show {hidden === 1 ? "it" : "them"} again</button>
            </p>
          )}
        </section>
      </div>

      {toast && <div className="tpage-toast" role="status"><CheckCircle2 size={16} /> {toast}</div>}
    </div>
  );
}
