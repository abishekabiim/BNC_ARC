import { useCallback, useState } from "react";
import { Sparkles, RefreshCw, FlaskConical } from "lucide-react";
import { Converter } from "./Converter";
import { InjectionDFMPanel, type PendingStep } from "./InjectionDFMPanel";
import { ChatPanel, type ChatMessage } from "./ChatPanel";

interface Props {
  messages: ChatMessage[];
  onSend: (text: string, imageBase64?: string, imageMime?: string, imagePreviewUrl?: string) => void;
  onSkipClarify: () => void;
  busy: boolean;
  kernelReady: boolean;
  genStatus: string | null;
  genFailed: boolean;
  samples: string[];
  /** When set, ChatPanel pre-fills its input (e.g. "Modify the X part: "). */
  pendingEditPart?: string | null;
  onPendingEditPartConsumed?: () => void;
  kernel: { name: string } | null;
}

export function LeftPanel({
  messages, onSend, onSkipClarify, busy, kernelReady, genStatus, genFailed, samples,
  pendingEditPart, onPendingEditPartConsumed, kernel,
}: Props) {
  const [mode, setMode] = useState<"chat" | "convert" | "dfm">("chat");
  const [pendingStep, setPendingStep] = useState<PendingStep | null>(null);

  const handleSendToDFM = useCallback((bytes: Uint8Array, name: string) => {
    setPendingStep({ bytes, name });
    setMode("dfm");
  }, []);

  return (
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
          onSkipClarify={onSkipClarify}
          busy={busy}
          kernelReady={kernelReady}
          genStatus={genStatus}
          genFailed={genFailed}
          samples={samples}
          pendingEditPart={pendingEditPart}
          onPendingEditPartConsumed={onPendingEditPartConsumed}
        />
      ) : mode === "dfm" ? (
        <div className="left-scroll">
          <InjectionDFMPanel pendingStep={pendingStep} />
        </div>
      ) : (
        <div className="left-scroll">
          <div className="panel-section">
            <Converter
              kernel={kernel}
              kernelReady={kernelReady}
              onSendToDFM={handleSendToDFM}
            />
          </div>
        </div>
      )}
    </aside>
  );
}
