import { useState } from "react";
import type { ComponentType } from "react";
import type { StepRecord } from "../cad/regen/types";
import type { FeatureKind } from "../cad/feature-parser";
import {
  Box, Circle, Cylinder, Pencil, ArrowUp, RotateCcw,
  Spline, Triangle, SquaresUnite, SquaresSubtract,
  Move, RotateCw, Grid3x3, Repeat, FlipHorizontal, CircleHelp,
  ChevronDown, ChevronRight, LoaderCircle, CircleX, EyeOff,
} from "lucide-react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type IconComp = ComponentType<any>;

const KIND_ICONS: Record<FeatureKind, IconComp> = {
  box:             Box,
  cylinder:        Cylinder,
  sphere:          Circle,
  sketch:          Pencil,
  extrude:         ArrowUp,
  revolve:         RotateCcw,
  fillet:          Spline,
  chamfer:         Triangle,
  union:           SquaresUnite,
  subtract:        SquaresSubtract,
  translate:       Move,
  rotateX:         RotateCw,
  rotateY:         RotateCw,
  rotateZ:         RotateCw,
  linearPattern:   Grid3x3,
  circularPattern: Repeat,
  mirror:          FlipHorizontal,
  other:           CircleHelp,
};

function StatusIcon({ status }: { status: StepRecord["status"] }) {
  if (status === "building")   return <LoaderCircle size={10} className="spin" />;
  if (status === "failed")     return <CircleX size={10} />;
  if (status === "suppressed") return <EyeOff size={10} />;
  return null;
}

interface Props {
  steps: StepRecord[];
  onSelectLine?: (line: number) => void;
}

function truncArgs(args: string, max = 28): string {
  if (!args || args.length <= max) return args;
  return args.slice(0, max - 1) + "…";
}

export function FeatureTree({ steps, onSelectLine }: Props) {
  const [open, setOpen] = useState(true);

  if (steps.length === 0) return null;

  const failCount = steps.filter((s) => s.status === "failed").length;
  const suppCount = steps.filter((s) => s.status === "suppressed").length;

  return (
    <div className="ftree-wrap">
      <button className="ftree-header" onClick={() => setOpen((v) => !v)}>
        <span className="ftree-chevron">
          {open ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
        </span>
        <span className="ftree-title">Feature Tree</span>
        <span className="ftree-count">{steps.length}</span>
        {failCount > 0 && <span className="ftree-err-badge">{failCount} failed</span>}
        {suppCount > 0 && <span className="ftree-sup-badge">{suppCount} suppressed</span>}
      </button>

      {open && (
        <div className="ftree-list">
          {steps.map((step) => {
            const isFailed = step.status === "failed";
            const isSuppressed = step.status === "suppressed";
            const KindIcon = KIND_ICONS[step.kind] ?? CircleHelp;
            return (
              <button
                key={step.id}
                className={`ftree-item${isFailed ? " ftree-item-failed" : ""}${isSuppressed ? " ftree-item-suppressed" : ""}`}
                title={
                  step.error
                    ? `Line ${step.lineStart + 1}: ${step.error}`
                    : `Line ${step.lineStart + 1}: ${step.op}(${step.displayArgs})`
                }
                onClick={() => onSelectLine?.(step.lineStart)}
              >
                <span className="ftree-status"><StatusIcon status={step.status} /></span>
                <span className="ftree-icon"><KindIcon size={11} /></span>
                <span className="ftree-name">
                  {step.varName ? (
                    <>
                      <span className="ftree-varname">{step.varName}</span>
                      <span className="ftree-sep">=</span>
                    </>
                  ) : null}
                  <span className="ftree-op">{step.op}</span>
                </span>
                {step.displayArgs && (
                  <span className="ftree-args">{truncArgs(step.displayArgs)}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
