import { useEffect, useState } from "react";
import { Undo2 } from "lucide-react";

/**
 * Reverts the last model change pushed through /api/preview (an ARC edit
 * prompt, a temporary resize, etc.) back to whatever was showing before it.
 * Purely a view rollback — every /api/preview push is temporary by design
 * (see backend previewHistory), so undo never touches any reference asset
 * file on disk, only which state is currently broadcast to the viewer.
 *
 * Polls the same GET /api/preview/status endpoint McpStatusBadge already
 * polls (now returning `canUndo`) so the button disables itself once the
 * history stack is back down to a single (unremovable) entry.
 */
export function UndoButton() {
  const [canUndo, setCanUndo] = useState(false);
  const [undoing, setUndoing] = useState(false);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const r = await fetch("/api/preview/status");
        if (!r.ok) throw new Error();
        const s = (await r.json()) as { canUndo?: boolean };
        if (alive) setCanUndo(!!s.canUndo);
      } catch {
        if (alive) setCanUndo(false);
      }
    };
    void poll();
    const id = setInterval(poll, 8000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  const onUndo = async () => {
    setUndoing(true);
    try {
      const r = await fetch("/api/preview/undo", { method: "POST" });
      const data = (await r.json()) as { ok: boolean; canUndo?: boolean };
      setCanUndo(!!data.canUndo);
    } catch {
      /* transient network hiccup — next poll will resync the button state */
    } finally {
      setUndoing(false);
    }
  };

  return (
    <button
      className="tb-btn"
      disabled={!canUndo || undoing}
      title={canUndo ? "Undo the last model change" : "Nothing to undo yet"}
      onClick={() => void onUndo()}
    >
      <Undo2 size={13} /> Undo
    </button>
  );
}
