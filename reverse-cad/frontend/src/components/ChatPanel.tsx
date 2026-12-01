import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles, ImagePlus, X, ArrowUp, LoaderCircle, Cpu, Radio } from "lucide-react";
import { ProgressSteps } from "./ProgressSteps";
import logo from "../logo.png";
import {
  REFERENCE_IMAGE_MIME as ALLOWED_MIME, PDF_MIME, SVG_MIME, REFERENCE_ACCEPT,
  MAX_REFERENCE_IMAGES as MAX_ATTACHMENTS, MAX_PDF_PAGES,
  imageFileToReference, pdfToReferences, svgToReference, isPdfFile, isSvgFile,
} from "../lib/referenceImages";

/**
 * A question the ARC engine put to the user while its run waits — the draft angle of a plastic
 * or cast part whose drawing does not state it. It lives in the bubble of the request that
 * asked; while it waits, the composer below answers it.
 */
export interface ChatQuestion {
  requestId: string;
  text: string;
  /** Answers offered as buttons. */
  suggestions: string[];
  unit?: string | null;
  /** What the user answered, once they have. */
  answer?: string | null;
  /** Nobody answered in time: the engine went on with an assumed value. */
  gaveUp?: boolean;
}

/** "deg" is written as the degree sign; any other unit after a space. */
const unitLabel = (unit: string | null | undefined): string =>
  !unit ? "" : /^(deg|degrees?|°)$/i.test(unit) ? "°" : ` ${unit}`;

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  /** The engine's question on this request, if it asked one. */
  question?: ChatQuestion;
  /** Object URLs of attached reference image(s) (user messages only). */
  images?: string[];
  /** Assistant lifecycle: pending = in flight. */
  status?: "pending" | "done" | "error";
  kind?: "generate" | "modify";
}

export interface SentImage {
  base64: string;
  mimeType: string;
  label: string;
  /** The page's own text (every dimension string, exactly) when it came from a vector PDF or an SVG. */
  text?: string;
}

interface ImageAttachment {
  id: string;
  base64: string;
  mime: string;
  objectUrl: string;
  name: string;
  /** Original filename when derived from a PDF page, for grouping. */
  sourceFile?: string;
  /** Text layer of the page or SVG (see SentImage.text). */
  text?: string;
}

interface Props {
  messages: ChatMessage[];
  onSend: (text: string, images?: SentImage[], imagePreviewUrls?: string[]) => void;
  busy: boolean;
  kernelReady: boolean;
  genStatus: string | null;
  genFailed: boolean;
  samples: string[];
  /** When set, pre-fill the input (e.g. "Modify the X part: ") and focus. */
  pendingEditPart?: string | null;
  onPendingEditPartConsumed?: () => void;
  /** Engine selector: "ai" = normal generate, "mcp" = Claude Code (free, VS Code). */
  engine: "ai" | "mcp";
  onEngineChange: (e: "ai" | "mcp") => void;
  effort: "medium" | "high" | "xhigh";
  onEffortChange: (e: "medium" | "high" | "xhigh") => void;
  /**
   * What the ARC engine is building right now. The badge in the toolbar knows
   * this from the worker heartbeat, but the chat only ever knew about THIS
   * tab's own request — so after a reload the chat sat silent while the badge
   * said "Building…". Shown only when this tab has no pending bubble of its
   * own, which already carries the same news.
   */
  engineActivity?: string | null;
  /** The user's answer to the engine's question (typed below, or one of its buttons). */
  onAnswer?: (requestId: string, answer: string) => void;
}

const MAX_TEXTAREA_HEIGHT = 140;

/** Ready-made requests that need a picture: a chip writes one in the box and opens the file picker. */
const IMAGE_REQUESTS = [
  "Create a 3D model of this image",
  "Create a 3D model of this 2D drawing",
  "Create an exact model of this drawing with every dimension",
  "Create a sheet metal part from this drawing",
  "Create a plastic part from this drawing",
];

export function ChatPanel({
  messages, onSend, busy, kernelReady, genStatus, genFailed,
  samples, pendingEditPart, onPendingEditPartConsumed,
  engine, onEngineChange, effort, onEffortChange, engineActivity, onAnswer,
}: Props) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ImageAttachment[]>([]);
  const attachmentsRef = useRef<ImageAttachment[]>([]);
  const [attachNotice, setAttachNotice] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);

  useEffect(() => { attachmentsRef.current = attachments; }, [attachments]);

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

  /** Append one item if under the cap; returns false (and leaves state untouched) once full. */
  const appendAttachment = useCallback((item: Omit<ImageAttachment, "id">): boolean => {
    if (attachmentsRef.current.length >= MAX_ATTACHMENTS) return false;
    const next = [...attachmentsRef.current, { ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` }];
    attachmentsRef.current = next;
    setAttachments(next);
    return true;
  }, []);

  const attachFile = useCallback(async (file: File) => {
    if (!ALLOWED_MIME.includes(file.type)) return;
    const ref = await imageFileToReference(file);
    if (!appendAttachment(ref)) {
      URL.revokeObjectURL(ref.objectUrl);
      setAttachNotice(`Max ${MAX_ATTACHMENTS} images per message.`);
    }
  }, [appendAttachment]);

  const attachPdf = useCallback(async (file: File) => {
    if (attachmentsRef.current.length >= MAX_ATTACHMENTS) {
      setAttachNotice(`Max ${MAX_ATTACHMENTS} images per message.`);
      return;
    }
    try {
      // Each page shows up as it is rendered; the cap is checked page by page because
      // other files may be attaching at the same time.
      const { pages, totalPages } = await pdfToReferences(file, MAX_PDF_PAGES, (page) => appendAttachment(page));
      if (pages.length < totalPages) {
        setAttachNotice(`Showing first ${pages.length} of ${totalPages} pages of "${file.name}".`);
      }
    } catch (err) {
      console.error("PDF processing failed:", err);
      setAttachNotice(`Could not read "${file.name}" as a PDF.`);
    }
  }, [appendAttachment]);

  const attachSvg = useCallback(async (file: File) => {
    try {
      const ref = await svgToReference(file);
      if (!appendAttachment(ref)) {
        URL.revokeObjectURL(ref.objectUrl);
        setAttachNotice(`Max ${MAX_ATTACHMENTS} images per message.`);
      }
    } catch (err) {
      console.error("SVG processing failed:", err);
      setAttachNotice(`Could not read "${file.name}" as an SVG.`);
    }
  }, [appendAttachment]);

  const handleIncomingFile = useCallback((file: File) => {
    if (isPdfFile(file)) {
      void attachPdf(file);
    } else if (isSvgFile(file)) {
      void attachSvg(file);
    } else if (ALLOWED_MIME.includes(file.type)) {
      void attachFile(file);
    }
  }, [attachFile, attachPdf, attachSvg]);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target) URL.revokeObjectURL(target.objectUrl);
      const next = prev.filter((a) => a.id !== id);
      attachmentsRef.current = next;
      return next;
    });
  }, []);

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    let handled = false;
    for (const item of Array.from(e.clipboardData.items)) {
      if (item.kind !== "file") continue;
      if (!ALLOWED_MIME.includes(item.type) && item.type !== PDF_MIME && item.type !== SVG_MIME) continue;
      const file = item.getAsFile();
      if (!file) continue;
      handleIncomingFile(file);
      handled = true;
    }
    if (handled) e.preventDefault();
  }, [handleIncomingFile]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDropping(false);
    for (const file of Array.from(e.dataTransfer.files)) handleIncomingFile(file);
  }, [handleIncomingFile]);

  // The question that waits for an answer, if one does: what is typed below then answers it.
  const asking = messages.find((m) => m.status === "pending" && m.question && !m.question.answer && !m.question.gaveUp)?.question ?? null;
  const askingText = asking?.text ?? null;
  useEffect(() => {
    if (askingText) setTimeout(() => taRef.current?.focus(), 50);
  }, [askingText]);

  const canSend = asking
    ? input.trim().length > 0
    : !busy && kernelReady && (input.trim().length > 0 || attachments.length > 0);

  const send = useCallback(() => {
    if (!canSend) return;
    if (asking) {
      onAnswer?.(asking.requestId, input.trim());
      setInput("");
      requestAnimationFrame(autoGrow);
      return;
    }
    // Hand the preview URLs to the parent so they can live inside the user bubble.
    // We deliberately do NOT revoke them here — the message keeps showing the thumbs.
    const images: SentImage[] = attachments.map((a) => ({ base64: a.base64, mimeType: a.mime, label: a.name, text: a.text }));
    const previewUrls = attachments.map((a) => a.objectUrl);
    onSend(input.trim(), images.length > 0 ? images : undefined, previewUrls.length > 0 ? previewUrls : undefined);
    setInput("");
    setAttachments([]);
    attachmentsRef.current = [];
    setAttachNotice(null);
    requestAnimationFrame(autoGrow);
  }, [canSend, asking, onAnswer, input, attachments, onSend, autoGrow]);

  const empty = messages.length === 0;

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
              <img src={logo} alt="ANVIL DRAW 3D AI" className="chat-welcome-logo" />
              <span className="chat-welcome-brand-name">ANVIL DRAW 3D AI</span>
            </div>
            <p className="chat-welcome-title">What would you like to <span className="hl">model</span>?</p>
            <p className="chat-welcome-sub">
              Describe the part you need — I'll research it, build the 3D model,
              and reply here. Refine with follow-ups like "make it taller"
              or "add a hole through the center".
            </p>
            {/* Requests that start from a picture: the request is written in the box and the picture asked for. */}
            <div className="chat-quick-label">Start from a drawing or photo</div>
            <div className="chat-quick" data-role="chat-quick">
              {IMAGE_REQUESTS.map((r) => (
                <button
                  key={r}
                  className="chat-quick-btn"
                  disabled={busy || !kernelReady}
                  onClick={() => {
                    setInput(r);
                    requestAnimationFrame(autoGrow);
                    setTimeout(() => taRef.current?.focus(), 50);
                    if (attachmentsRef.current.length === 0) fileRef.current?.click();
                  }}
                  title="Writes this request in the box and opens the picture to attach"
                >
                  <ImagePlus size={13} />
                  <span>{r}</span>
                </button>
              ))}
            </div>
            <div className="chat-quick-label">Or try a part</div>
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
                {m.role === "user" && m.images && m.images.length > 0 && (
                  <div className="chat-img-row">
                    {m.images.map((src, i) => (
                      <img key={i} src={src} className="chat-img" alt="reference" />
                    ))}
                  </div>
                )}
                {m.role === "assistant" && m.question && (
                  <div className="chat-question" data-role="chat-question">
                    <div className="chat-question-tag">ARC asks</div>
                    <div className="chat-text">{m.question.text}</div>
                    {m.question.answer ? (
                      <div className="chat-question-answer">Your answer: <b>{m.question.answer}{/^[\d.,\s-]+$/.test(m.question.answer) ? unitLabel(m.question.unit) : ""}</b></div>
                    ) : m.question.gaveUp ? (
                      <div className="chat-question-answer">No answer was given — ARC went on with a usual value.</div>
                    ) : m.status === "pending" ? (
                      <>
                        {m.question.suggestions.length > 0 && (
                          <div className="chat-question-chips">
                            {m.question.suggestions.map((s) => (
                              <button key={s} className="chip" onClick={() => onAnswer?.(m.question!.requestId, s)}>
                                {s}{unitLabel(m.question!.unit)}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="chat-question-hint">
                          {m.question.suggestions.length > 0 ? "Choose one, or type your answer below and press Enter." : "Type your answer below and press Enter."}
                        </div>
                      </>
                    ) : null}
                  </div>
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
        {engineActivity && !messages.some((m) => m.status === "pending") && (
          <div className="chat-msg chat-msg-assistant">
            <div className="chat-bubble">
              <div className="chat-thinking">
                <span className="chat-thinking-line">
                  <span className="chat-dots"><i /><i /><i /></span>
                  <span className="chat-thinking-label">{engineActivity}</span>
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="chat-composer">
        <input
          ref={fileRef}
          type="file"
          multiple
          accept={REFERENCE_ACCEPT}
          style={{ display: "none" }}
          onChange={(e) => {
            for (const f of Array.from(e.target.files ?? [])) handleIncomingFile(f);
            e.target.value = "";
          }}
        />

        {attachments.length > 0 && (
          <div className="chat-attachments-strip">
            {attachments.map((a) => (
              <div key={a.id} className="chat-img-preview">
                <img src={a.objectUrl} className="img-thumb" alt={a.name} />
                <span className="img-name" title={a.name}>{a.name}</span>
                <button className="img-clear" onClick={() => removeAttachment(a.id)} title="Remove"><X size={12} /></button>
              </div>
            ))}
          </div>
        )}
        {attachNotice && (
          <div className="chat-attach-notice">
            {attachNotice}
            <button className="attach-notice-clear" onClick={() => setAttachNotice(null)} title="Dismiss"><X size={11} /></button>
          </div>
        )}

        {/* Engine selector: AI (API path) vs MCP (Claude Code, free) + effort */}
        <div className="chat-engine-bar">
          <div className="chat-engine-seg">
            <button
              className={`chat-engine-opt${engine === "ai" ? " active" : ""}`}
              onClick={() => onEngineChange("ai")}
              disabled={busy}
              title="Generate with the configured AI engine (Local / Cloud API key)"
            >
              <Sparkles size={12} /> AI
            </button>
            <button
              className={`chat-engine-opt${engine === "mcp" ? " active" : ""}`}
              onClick={() => onEngineChange("mcp")}
              disabled={busy}
              title="Generate with ARC Live — free, no API key. Needs the ARC engine running."
            >
              <Radio size={12} /> ARC
            </button>
          </div>
          {engine === "mcp" && (
            <label className="chat-effort">
              <Cpu size={12} />
              <select
                value={effort}
                onChange={(e) => onEffortChange(e.target.value as "medium" | "high" | "xhigh")}
                disabled={busy}
                title="How much effort the engine uses: medium (fast) → xhigh (best)"
              >
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="xhigh">XHigh</option>
              </select>
            </label>
          )}
          {engine === "mcp" && (
            <span className="chat-engine-hint">free · no API key</span>
          )}
        </div>

        <div className="chat-input-row">
          <button
            className="chat-attach-btn"
            onClick={() => fileRef.current?.click()}
            title="Attach reference image(s), a PDF or an SVG"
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
              asking ? "Type your answer and press Enter…"
                : !kernelReady ? "Loading kernel…"
                : attachments.length > 0 ? "Optional: object name / details…"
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
            title={asking ? "Send your answer (Enter)" : "Send (Enter)"}
          >
            {busy && !asking ? <LoaderCircle size={16} className="spin" /> : <ArrowUp size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
}
