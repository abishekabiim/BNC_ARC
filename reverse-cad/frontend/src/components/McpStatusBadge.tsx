import { useEffect, useRef, useState } from "react";
import { Radio, CheckCircle2 } from "lucide-react";
import type { ArcWorkerStatus } from "../api";

/**
 * ARC bridge status badge + toast.
 *
 * Makes the (otherwise invisible) ARC worker → backend → browser live-preview
 * link VISIBLE in the web app:
 *   • "ARC: Off"        — the backend / preview bridge is not reachable (red).
 *   • "ARC: No worker"  — backend up, but nothing will claim prompts: the auto
 *                         worker is disabled, has no Claude Code binary, or
 *                         Claude Code is not logged in (orange; reason in the
 *                         tooltip).
 *   • "ARC Live"        — the auto worker is ready and idle (green).
 *   • "ARC: Building…"  — the worker is generating a model right now (pulsing).
 *   • toast             — a model just arrived (badge pulses).
 *
 * Drives state by POLLING GET /api/preview/status every few seconds — this is
 * far more reliable than EventSource open/error events through the Vite dev
 * proxy. The poll also reports the server-side `lastPushAt`, so a new model
 * pushed from ANY tab lights this badge and pops a confirmation toast, and the
 * `worker` heartbeat, so the badge only says "Live" when something will
 * actually pick a prompt up (before, it said Live whenever the backend was
 * reachable, even with no worker at all).
 */
function timeAgo(ts: number): string {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

function elapsed(ts: number): string {
  const total = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

type Status = { ok: boolean; clients: number; lastPushAt: number | null; worker?: ArcWorkerStatus };

/**
 * `engine` is the toolbar switch, so the badge names the engine the user
 * chose. Both positions drive the SAME worker — only the credential differs —
 * so the state shown is identical; calling it "ARC" to someone on AI would
 * read as the wrong engine having run.
 */
export function McpStatusBadge({ engine = "mcp" }: { engine?: string } = {}) {
  const E = engine === "ai" ? "AI" : "ARC";
  const [connected, setConnected] = useState(false);
  const [clients, setClients] = useState(0);
  const [lastPushAt, setLastPushAt] = useState<number | null>(null);
  // undefined = not polled yet; null = backend predates the worker heartbeat.
  const [worker, setWorker] = useState<ArcWorkerStatus | null | undefined>(undefined);
  const [toast, setToast] = useState(false);
  const [, force] = useState(0);
  const prevPushRef = useRef<number | null>(null);
  const firstPollRef = useRef(true);

  // Poll the bridge status; pop a toast whenever lastPushAt advances.
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const r = await fetch("/api/preview/status");
        if (!r.ok) throw new Error();
        const s = (await r.json()) as Status;
        if (!alive) return;
        setConnected(true);
        setClients(s.clients);
        setLastPushAt(s.lastPushAt);
        setWorker(s.worker ?? null);
        // New push detected (skip the very first poll so we don't toast on load).
        if (
          s.lastPushAt != null &&
          prevPushRef.current != null &&
          s.lastPushAt > prevPushRef.current
        ) {
          setToast(true);
          setTimeout(() => alive && setToast(false), 3500);
        }
        if (!firstPollRef.current || s.lastPushAt != null) prevPushRef.current = s.lastPushAt;
        firstPollRef.current = false;
      } catch {
        if (alive) setConnected(false);
      }
    };
    void poll();
    // 8s, not 2.5s — this is a low-priority "is the MCP bridge up" indicator,
    // not something that needs near-real-time freshness. Polling every 2.5s
    // over a multi-hour dev session generates enough TCP TIME_WAIT sockets
    // (via the Vite proxy, one per request) to eventually exhaust the
    // ephemeral port range and make unrelated new connections hang.
    const id = setInterval(poll, 8000);
    // Refresh the "x ago" / elapsed labels between polls.
    const tick = setInterval(() => force((n) => n + 1), 5000);
    return () => { alive = false; clearInterval(id); clearInterval(tick); };
  }, []);

  let label = `${E}: Off`;
  let dot = "engine-dot off";
  if (connected) {
    if (worker?.busy) { label = `${E}: Building…`; dot = "engine-dot mcp-active"; }
    // The login check takes up to 90 s at backend startup, and during it the
    // worker is not yet "enabled". Reporting that as "No worker" reads as
    // broken and sends people off to fix a worker that is simply starting.
    else if (worker && !worker.enabled && worker.auth === "unknown") { label = `${E}: Starting…`; dot = "engine-dot pending"; }
    else if (worker && !worker.enabled) { label = `${E}: No worker`; dot = "engine-dot pending"; }
    else if (toast) { label = `${E} Live`; dot = "engine-dot mcp-active"; }
    else { label = `${E} Live`; dot = "engine-dot ok"; }
  }

  const tabs = `${clients} tab${clients === 1 ? "" : "s"} subscribed`;
  let title: string;
  if (!connected) {
    title = "ARC engine not reachable — start the backend (npm run dev in /backend)";
  } else if (worker?.busy && worker.current) {
    const more = worker.pending > 0 ? ` · ${worker.pending} more queued` : "";
    const step = worker.current.activity?.step ? ` · ${worker.current.activity.step}` : "";
    title = `ARC worker building #${worker.current.id} “${worker.current.prompt}” · ${elapsed(worker.current.startedAt)}${step}${more} · ${tabs}`;
  } else if (worker && !worker.enabled) {
    title = worker.auth === "unknown"
      ? `ARC worker is starting: ${worker.reason ?? "checking the Claude Code login"} · it will claim queued prompts by itself · ${tabs}`
      : `No ARC worker will claim prompts: ${worker.reason ?? "unavailable"} · ${tabs}`;
  } else {
    title =
      `ARC ${worker ? "worker ready" : "engine connected"} · ${tabs}` +
      (lastPushAt ? ` · last model ${timeAgo(lastPushAt)}` : " · waiting for a model") +
      (worker?.lastError ? ` · last failure: ${worker.lastError}` : "");
  }

  return (
    <div className="engine-wrap">
      <div
        className={`tb-btn engine-badge mcp-badge ${connected ? "engine-on" : ""} ${toast ? "mcp-pulse" : ""}`}
        title={title}
      >
        <Radio size={13} />
        <span className="engine-label">{label}</span>
        <span className={dot} />
      </div>

      {toast && (
        <div className="mcp-toast">
          <CheckCircle2 size={15} className="mcp-toast-ico" />
          <div className="mcp-toast-body">
            <strong>Model received</strong>
            <span>{lastPushAt ? timeAgo(lastPushAt) : "just now"} · ARC Live</span>
          </div>
        </div>
      )}
    </div>
  );
}
