import { useState, useEffect, useCallback, useRef } from "react";
import { Plug, PlugZap, Loader2, Check, Cloud, Cpu } from "lucide-react";
import { getEngineStatus, setEngineMode, setClientEngineMode, type EngineStatus } from "../api";

/**
 * Header badge + switch for the BNC Arc engine.
 *
 * Shows the current connection (Local / Cloud / Not connected) and, on click,
 * opens a menu to SWITCH between:
 *   • Local · no key  — keyless procedural engine
 *   • Cloud · API key — the configured LLM provider (only if a key is set)
 *
 * Switching calls POST /api/engine/mode and re-reads status — no restart.
 */
export function EngineStatusBadge() {
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const probe = useCallback(async () => {
    setBusy(true);
    const s = await getEngineStatus();
    setStatus(s);
    setBusy(false);
    setTried(true);
  }, []);

  useEffect(() => { void probe(); }, [probe]);

  // Keep the API client in sync: in Local mode it must NOT send a saved key.
  useEffect(() => {
    setClientEngineMode(status?.mode === "local" ? "local" : "cloud");
  }, [status?.mode]);

  // Close the menu on outside click.
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const connected = !!status?.connected;
  const mode = status?.mode;

  const switchMode = async (target: "local" | "cloud") => {
    setError(null);
    if (target === mode) { setOpen(false); return; }
    setBusy(true);
    try {
      const s = await setEngineMode(target);
      setStatus(s);
      setOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  let label: string;
  let dotClass: string;
  if (busy && !status) { label = "Connecting…"; dotClass = "engine-dot pending"; }
  else if (!connected) { label = tried ? "Not connected" : "Connect engine"; dotClass = "engine-dot off"; }
  else if (mode === "local") { label = "Engine: Local · no key"; dotClass = "engine-dot ok"; }
  else { label = "Engine: Cloud"; dotClass = "engine-dot ok"; }

  // Not reachable → button just retries the probe (no menu).
  if (!connected && tried) {
    return (
      <button className="tb-btn engine-badge engine-offline" onClick={() => void probe()} disabled={busy} title="Backend not reachable. Start it (npm run dev in /backend), then click to retry.">
        {busy ? <Loader2 size={13} className="engine-spin" /> : <Plug size={13} />}
        <span className="engine-label">{busy ? "Connecting…" : "Not connected"}</span>
        <span className="engine-dot off" />
      </button>
    );
  }

  return (
    <div className="engine-wrap" ref={ref}>
      <button
        className={`tb-btn engine-badge ${connected ? "engine-on" : ""}`}
        onClick={() => setOpen((o) => !o)}
        disabled={busy && !status}
        title="Click to switch engine (Local ↔ Cloud)"
      >
        {busy ? <Loader2 size={13} className="engine-spin" /> : connected ? <PlugZap size={13} /> : <Plug size={13} />}
        <span className="engine-label">{label}</span>
        <span className={dotClass} />
      </button>

      {open && (
        <div className="engine-menu">
          <div className="engine-menu-title">Generation engine</div>

          <button className="engine-opt" onClick={() => void switchMode("local")} disabled={busy}>
            <Cpu size={14} />
            <span className="engine-opt-main">
              <span className="engine-opt-name">Local · no key</span>
              <span className="engine-opt-sub">
                {status?.localLLM?.available
                  ? `Generators + local LLM (${status.localLLM.model}) — any object, no key`
                  : "Procedural generators only — no API key"}
              </span>
            </span>
            {mode === "local" && <Check size={14} className="engine-opt-check" />}
          </button>

          <button
            className="engine-opt"
            onClick={() => void switchMode("cloud")}
            disabled={busy || !status?.cloudAvailable}
            title={status?.cloudAvailable ? "" : "No API key configured — add one in backend/.env or Settings."}
          >
            <Cloud size={14} />
            <span className="engine-opt-main">
              <span className="engine-opt-name">Cloud · API key</span>
              <span className="engine-opt-sub">
                {status?.cloudAvailable ? "Full AI generation of any prompt" : "No API key configured"}
              </span>
            </span>
            {mode === "cloud" && <Check size={14} className="engine-opt-check" />}
          </button>

          {error && <div className="engine-menu-err">{error}</div>}
        </div>
      )}
    </div>
  );
}
