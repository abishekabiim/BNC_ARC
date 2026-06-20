import { useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import { Search, Brain, Code2, Wrench, Check } from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type IconComp = ComponentType<any>;

interface StepDef {
  key: string;
  label: string;
  sublabel: string;
  icon: IconComp;
}

const BASE_STEPS: StepDef[] = [
  { key: "research", label: "Research", sublabel: "Researching reference…", icon: Search },
  { key: "plan",     label: "Plan",     sublabel: "Thinking…",              icon: Brain },
  { key: "generate", label: "Generate", sublabel: "Generating…",            icon: Code2 },
];

const REPAIR_STEP: StepDef = {
  key: "repair", label: "Repair", sublabel: "Fixing error…", icon: Wrench,
};

/** Map an incoming generation status string to a step index. */
function statusToIndex(status: string): number {
  if (status.startsWith("Researching")) return 0;
  if (status.startsWith("Thinking"))    return 1;
  if (status.startsWith("Generating"))  return 2;
  if (status.startsWith("Fixing"))      return 3;
  return -1;
}

interface Props {
  /** Latest status string from generateCode()'s onStatus callback. */
  status: string | null;
  /** True while a generation request is in flight. */
  busy: boolean;
  /** True if the run ended with an error (hides the "all done" flash). */
  failed?: boolean;
}

export function ProgressSteps({ status, busy, failed }: Props) {
  const [visible, setVisible]       = useState(false);
  const [activeIdx, setActiveIdx]   = useState(-1);
  const [repairText, setRepairText] = useState<string | null>(null);
  const [allDone, setAllDone]       = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset + show on a new run; linger briefly when it finishes.
  useEffect(() => {
    if (busy) {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setVisible(true);
      setActiveIdx(-1);
      setRepairText(null);
      setAllDone(false);
      return;
    }
    // Run just ended.
    if (failed) {
      setVisible(false);
      return;
    }
    setAllDone(true);
    hideTimer.current = setTimeout(() => setVisible(false), 2400);
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [busy, failed]);

  // Track the latest status message.
  useEffect(() => {
    if (!status) return;
    const idx = statusToIndex(status);
    if (idx < 0) return;
    setActiveIdx((prev) => Math.max(prev, idx));
    if (idx === 3) setRepairText(status);
  }, [status]);

  if (!visible || (activeIdx < 0 && !allDone)) return null;

  const steps = repairText !== null ? [...BASE_STEPS, REPAIR_STEP] : BASE_STEPS;

  return (
    <div className="progress-steps" role="status" aria-label="Generation progress">
      {steps.map((step, i) => {
        const state = allDone
          ? "done"
          : i < activeIdx ? "done" : i === activeIdx ? "active" : "pending";
        const Icon = step.icon;
        const sub = step.key === "repair" && repairText ? repairText : step.sublabel;
        return (
          <div key={step.key} className={`pstep pstep-${state}`}>
            <span className="pstep-rail">
              {state === "done" ? (
                <span className="pstep-check"><Check size={11} strokeWidth={3} /></span>
              ) : state === "active" ? (
                <span className="pstep-pulse" />
              ) : (
                <span className="pstep-idle" />
              )}
            </span>
            <span className="pstep-icon"><Icon size={13} /></span>
            <span className="pstep-body">
              <span className="pstep-label">{step.label}</span>
              {state === "active" && <span className="pstep-sub">{sub}</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
