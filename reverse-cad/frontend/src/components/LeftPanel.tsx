import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";
import { Sparkles, RefreshCw, FlaskConical } from "lucide-react";
import { Converter } from "./Converter";
import { InjectionDFMPanel, type PendingStep } from "./InjectionDFMPanel";
import { ChatPanel, type ChatMessage, type SentImage } from "./ChatPanel";

interface Props {
  messages: ChatMessage[];
  onSend: (text: string, images?: SentImage[], imagePreviewUrls?: string[]) => void;
  busy: boolean;
  kernelReady: boolean;
  genStatus: string | null;
  genFailed: boolean;
  samples: string[];
  /** When set, ChatPanel pre-fills its input (e.g. "Modify the X part: "). */
  pendingEditPart?: string | null;
  onPendingEditPartConsumed?: () => void;
  kernel: { name: string } | null;
  /** Render a STEP uploaded in the DFM panel into the 3D viewport (reconstruct). */
  onImportStep?: (file: File) => void;
  /** Show a converted mesh (from its source STL) directly in the workbench viewer. */
  onViewMesh?: (file: File) => void;
  /** Chat box engine selector: "ai" = normal path, "mcp" = Claude Code bridge. */
  engine: "ai" | "mcp";
  onEngineChange: (e: "ai" | "mcp") => void;
  effort: "medium" | "high" | "xhigh";
  onEffortChange: (e: "medium" | "high" | "xhigh") => void;
  /** What the ARC engine is building right now, for a tab with no request of its own. */
  engineActivity?: string | null;
  /** The user's answer to a question the engine asked in the chat. */
  onAnswer?: (requestId: string, answer: string) => void;
}

export function LeftPanel({
  messages, onSend, busy, kernelReady, genStatus, genFailed, samples,
  pendingEditPart, onPendingEditPartConsumed, kernel, onImportStep, onViewMesh,
  engine, onEngineChange, effort, onEffortChange, engineActivity, onAnswer,
}: Props) {
  const [mode, setMode] = useState<"chat" | "convert" | "dfm">("chat");
  const [pendingStep, setPendingStep] = useState<PendingStep | null>(null);

  const handleSendToDFM = useCallback((bytes: Uint8Array, name: string) => {
    setPendingStep({ bytes, name });
    setMode("dfm");
  }, []);

  // ── Drag-to-resize (left edge) ────────────────────────────────────────────
  // This panel sits on the right side of the screen, so dragging its LEFT
  // edge left (negative delta) should WIDEN it — opposite sign from a
  // left-side panel's right-edge handle.
  const PANEL_MIN = 300;
  const PANEL_MAX = 640;
  const [panelWidth, setPanelWidth] = useState(390);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const onResizePointerDown = useCallback((e: React.PointerEvent) => {
    dragRef.current = { startX: e.clientX, startWidth: panelWidth };
    setDragging(true);
    e.preventDefault();
  }, [panelWidth]);

  useEffect(() => {
    if (!dragging) return;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const delta = e.clientX - dragRef.current.startX;
      const next = Math.min(PANEL_MAX, Math.max(PANEL_MIN, dragRef.current.startWidth - delta));
      setPanelWidth(next);
    };
    const onUp = () => { dragRef.current = null; setDragging(false); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging]);

  return (
    <div className={`left-panel-resize-wrap${dragging ? " left-panel-resizing" : ""}`} style={{ width: panelWidth }}>
      <div className="left-panel-resize-handle" onPointerDown={onResizePointerDown} title="Drag to resize" />
      <aside className="left-panel left-panel-right">
      {/* Mode toggle */}
      <div className="left-mode-bar">
        <button
          className={`left-mode-btn${mode === "chat" ? " left-mode-active" : ""}`}
          onClick={() => setMode("chat")}
        >
          <Sparkles size={12} /> AI Chat
        </button>
        <button
          className={`left-mode-btn${mode === "convert" ? " left-mode-active" : ""}`}
          onClick={() => setMode("convert")}
        >
          <RefreshCw size={12} /> Converter
        </button>
        <button
          className={`left-mode-btn${mode === "dfm" ? " left-mode-active" : ""}`}
          onClick={() => setMode("dfm")}
        >
          <FlaskConical size={12} /> DFM
        </button>
      </div>

      {mode === "chat" ? (
        <ChatPanel
          messages={messages}
          onSend={onSend}
          busy={busy}
          kernelReady={kernelReady}
          genStatus={genStatus}
          genFailed={genFailed}
          samples={samples}
          pendingEditPart={pendingEditPart}
          onPendingEditPartConsumed={onPendingEditPartConsumed}
          engine={engine}
          onEngineChange={onEngineChange}
          effort={effort}
          onEffortChange={onEffortChange}
          engineActivity={engineActivity}
          onAnswer={onAnswer}
        />
      ) : mode === "dfm" ? (
        <div className="left-scroll">
          <InjectionDFMPanel pendingStep={pendingStep} onImportStep={onImportStep} />
        </div>
      ) : (
        <div className="left-scroll">
          <div className="panel-section">
            <Converter
              kernel={kernel}
              kernelReady={kernelReady}
              onSendToDFM={handleSendToDFM}
              onViewMesh={onViewMesh}
            />
          </div>
        </div>
      )}
      </aside>
    </div>
  );
}
