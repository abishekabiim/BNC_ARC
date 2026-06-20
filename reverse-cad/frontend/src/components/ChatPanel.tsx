import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles, ImagePlus, X, ArrowUp, LoaderCircle } from "lucide-react";
import { ProgressSteps } from "./ProgressSteps";
import logo from "../logo.png";
import type { ClarifyQuestion } from "../types";

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  /** Object URL of an attached reference image (user messages only). */
  image?: string;
  /** Assistant lifecycle: pending = in flight; clarify = awaiting answers. */
  status?: "pending" | "done" | "error" | "clarify";
  kind?: "generate" | "modify";
  /** Present when status === "clarify": questions to render as option chips. */
  questions?: ClarifyQuestion[];
}

interface ImageAttachment {
  base64: string;
  mime: string;
  objectUrl: string;
  name: string;
}

interface Props {
  messages: ChatMessage[];
  onSend: (text: string, imageBase64?: string, imageMime?: string, imagePreviewUrl?: string) => void;
  /** Dismiss the clarification card without generating anything. */
  onSkipClarify: () => void;
  busy: boolean;
  kernelReady: boolean;
  genStatus: string | null;
  genFailed: boolean;
  samples: string[];
  /** When set, pre-fill the input (e.g. "Modify the X part: ") and focus. */
  pendingEditPart?: string | null;
  onPendingEditPartConsumed?: () => void;
}

const MAX_TEXTAREA_HEIGHT = 140;
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export function ChatPanel({
  messages, onSend, onSkipClarify, busy, kernelReady, genStatus, genFailed,
  samples, pendingEditPart, onPendingEditPartConsumed,
}: Props) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState("");
  const [img, setImg] = useState<ImageAttachment | null>(null);
  const [dropping, setDropping] = useState(false);
  // Selected clarification options, keyed by message id then question text.
  const [picks, setPicks] = useState<Record<number, Record<string, string>>>({});

  const pick = useCallback((msgId: number, question: string, option: string) => {
    setPicks((prev) => {
      const cur = prev[msgId] ?? {};
      return { ...prev, [msgId]: { ...cur, [question]: cur[question] === option ? "" : option } };
    });
  }, []);

  const createFromPicks = useCallback((m: ChatMessage) => {
    const sel = picks[m.id] ?? {};
    const answer = (m.questions ?? []).map((q) => sel[q.question]).filter(Boolean).join(", ");
    onSend(answer);
  }, [picks, onSend]);

  // Pre-fill from a "edit this part" request coming from the 3D viewport.
  useEffect(() => {
    if (!pendingEditPart) return;
    setInput(pendingEditPart);
    onPendingEditPartConsumed?.();
    setTimeout(() => taRef.current?.focus(), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingEditPart]);

  // Keep the thread pinned to the latest message / live status.
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, genStatus, busy]);

  const autoGrow = useCallback(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
  }, []);

  const attachFile = useCallback((file: File) => {
    if (!ALLOWED_MIME.includes(file.type)) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(",")[1] ?? "";
      setImg((prev) => {
        if (prev) URL.revokeObjectURL(prev.objectUrl);
        return { base64, mime: file.type, objectUrl: URL.createObjectURL(file), name: file.name };
      });
    };
    reader.readAsDataURL(file);
  }, []);

  const clearImg = useCallback(() => {
    setImg((prev) => { if (prev) URL.revokeObjectURL(prev.objectUrl); return null; });
  }, []);

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    for (const item of Array.from(e.clipboardData.items)) {
      if (item.kind === "file" && ALLOWED_MIME.includes(item.type)) {
        const file = item.getAsFile();
        if (file) { attachFile(file); e.preventDefault(); }
        return;
      }
    }
  }, [attachFile]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDropping(false);
    const file = e.dataTransfer.files[0];
    if (file) attachFile(file);
  }, [attachFile]);

  const canSend = !busy && kernelReady && (input.trim().length > 0 || img !== null);

  const send = useCallback(() => {
    if (!canSend) return;
    // Hand the preview URL to the parent so it can live inside the user bubble.
    // We deliberately do NOT revoke it here — the message keeps showing the thumb.
    onSend(input.trim(), img?.base64, img?.mime, img?.objectUrl);
    setInput("");
    setImg(null);
    requestAnimationFrame(autoGrow);
  }, [canSend, input, img, onSend, autoGrow]);

  const empty = messages.length === 0;
  const awaitingClarify = messages[messages.length - 1]?.status === "clarify";

  return (
    <div
      className={`chat-panel${dropping ? " chat-drop-active" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDropping(true); }}
      onDragLeave={() => setDropping(false)}
      onDrop={handleDrop}
    >
      <div className="chat-thread" ref={threadRef}>
        {empty ? (
          <div className="chat-welcome">
            <div className="chat-welcome-brand">
              <img src={logo} alt="BNC ARC Ai" className="chat-welcome-logo" />
              <span className="chat-welcome-brand-name">BNC ARC Ai</span>
            </div>
            <p className="chat-welcome-title">What would you like to model?</p>
            <p className="chat-welcome-sub">
              Describe the part you need — I'll research it, build the 3D model,
              and reply here. Refine with follow-ups like "make it taller"
              or "add a hole through the center".
            </p>
            <div className="chat-samples">
              {samples.map((s) => (
                <button
                  key={s}
                  className="chip"
                  disabled={busy || !kernelReady}
                  onClick={() => onSend(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`chat-msg chat-msg-${m.role}`}>
              <div className="chat-bubble">
                {m.role === "user" && m.image && (
                  <img src={m.image} className="chat-img" alt="reference" />
                )}
                {m.role === "assistant" && m.status === "pending" ? (
                  <div className="chat-thinking">
                    {genStatus && /^(Researching|Thinking|Generating|Fixing)/.test(genStatus) ? (
                      <ProgressSteps status={genStatus} busy={busy} failed={genFailed} />
                    ) : (
                      <span className="chat-thinking-line">
                        <span className="chat-dots"><i /><i /><i /></span>
                        {genStatus && <span className="chat-thinking-label">{genStatus}</span>}
                      </span>
                    )}
                  </div>
                ) : m.role === "assistant" && m.status === "clarify" && m.questions ? (
                  <div className="chat-clarify">
                    {m.text && <div className="chat-text">{m.text}</div>}
                    {m.questions.map((q, qi) => (
                      <div key={qi} className="clarify-q">
                        <div className="clarify-q-label">{q.question}</div>
                        {q.options && q.options.length > 0 && (
                          <div className="clarify-opts">
                            {q.options.map((opt) => (
                              <button
                                key={opt}
                                className={`chip${picks[m.id]?.[q.question] === opt ? " chip-active" : ""}`}
                                disabled={busy}
                                onClick={() => pick(m.id, q.question, opt)}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                    <div className="clarify-actions">
                      <button className="clarify-create" disabled={busy} onClick={() => createFromPicks(m)}>
                        <Sparkles size={13} /> Create model
                      </button>
                      <button className="clarify-skip" disabled={busy} onClick={onSkipClarify}>
                        Skip
                      </button>
                    </div>
                  </div>
                ) : (
                  m.text && (
                    <div className={`chat-text${m.status === "error" ? " chat-text-error" : ""}`}>
                      {m.text}
                    </div>
                  )
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Composer */}
      <div className="chat-composer">
        <input
          ref={fileRef}
          type="file"
          accept={ALLOWED_MIME.join(",")}
          style={{ display: "none" }}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) attachFile(f); e.target.value = ""; }}
        />

        {img && (
          <div className="chat-img-preview">
            <img src={img.objectUrl} className="img-thumb" alt="reference" />
            <span className="img-name">{img.name}</span>
            <button className="img-clear" onClick={clearImg} title="Remove image"><X size={12} /></button>
          </div>
        )}

        <div className="chat-input-row">
          <button
            className="chat-attach-btn"
            onClick={() => fileRef.current?.click()}
            title="Attach reference image"
            disabled={busy}
          >
            <ImagePlus size={16} />
          </button>
          <textarea
            ref={taRef}
            className="chat-input"
            value={input}
            rows={1}
            spellCheck={false}
            placeholder={
              !kernelReady ? "Loading kernel…"
                : awaitingClarify ? "Pick options above, or type details…"
                : img ? "Optional: object name / details…"
                : "Type a message…"
            }
            onChange={(e) => { setInput(e.target.value); autoGrow(); }}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
            }}
          />
          <button
            className="chat-send-btn"
            disabled={!canSend}
            onClick={send}
            title="Send (Enter)"
          >
            {busy ? <LoaderCircle size={16} className="spin" /> : <ArrowUp size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
}
