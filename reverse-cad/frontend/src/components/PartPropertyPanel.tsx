import { useRef } from "react";
import { X, Pencil } from "lucide-react";
import type { PartParam } from "../cad/dslPartParams";

interface Props {
  partName: string;
  params: PartParam[];
  onEdit: (param: PartParam, newValue: number) => void;
  onClose: () => void;
  onEditInChat: () => void;
}

export function PartPropertyPanel({ partName, params, onEdit, onClose, onEditInChat }: Props) {
  // Track current input values locally so we can commit on blur/Enter.
  const localValues = useRef<Record<string, string>>({});

  const commit = (p: PartParam) => {
    const raw = localValues.current[p.id];
    if (raw === undefined) return;
    const n = parseFloat(raw);
    if (!isNaN(n) && n !== p.value) onEdit(p, n);
  };

  return (
    <div className="ppp-panel">
      {/* Header */}
      <div className="ppp-header">
        <span className="ppp-title">{partName}</span>
        <div className="ppp-header-actions">
          <button className="ppp-chat-btn" onClick={onEditInChat} title="Describe a change in chat">
            <Pencil size={11} /> Edit in chat
          </button>
          <button className="ppp-close" onClick={onClose} title="Close"><X size={13} /></button>
        </div>
      </div>

      {/* Parameter rows */}
      <div className="ppp-body">
        {params.length === 0 ? (
          <p className="ppp-empty">No direct numeric parameters found.<br />Use "Edit in chat" to modify this part.</p>
        ) : (
          params.map((p) => (
            <div key={p.id + p.value} className="ppp-row">
              <span className="ppp-label">{p.label}</span>
              <div className="ppp-input-wrap">
                <input
                  className="ppp-input"
                  type="number"
                  defaultValue={p.value}
                  step={p.unit === "°" ? 1 : 0.5}
                  onChange={(e) => { localValues.current[p.id] = e.target.value; }}
                  onBlur={() => commit(p)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    if (e.key === "Escape") {
                      localValues.current[p.id] = String(p.value);
                      (e.target as HTMLInputElement).value = String(p.value);
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                />
                <span className="ppp-unit">{p.unit}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
