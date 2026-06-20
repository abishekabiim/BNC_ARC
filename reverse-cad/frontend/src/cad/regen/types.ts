import type { CadNode, NamedBody } from "../dsl";
import type { ParamDef } from "../params";
import type { FeatureKind } from "../feature-parser";

export type StepStatus = "pending" | "building" | "done" | "failed" | "suppressed";

export interface StepRecord {
  id: string;
  varName: string | null;
  /** Executable JS body for this step (runs inside a new Function). */
  code: string;
  lineStart: number;
  lineEnd: number;
  /** Variable names from scope that this step reads (static analysis). */
  readVars: string[];
  /** Param labels read during the last execution of this step (dynamic). */
  paramDeps: string[];
  status: StepStatus;
  error: string | null;
  result: unknown;
  // Display fields for Feature Tree
  op: string;
  kind: FeatureKind;
  displayArgs: string;
}

export interface RegenResult {
  steps:           StepRecord[];
  finalNode:       CadNode | null;
  paramDefs:       ParamDef[];
  error:           string | null;
  usedFallbackNode: boolean;
  fallbackStepId:  string | null;
  /** Populated when the script returned assembly() or body(). */
  multiBodies:     NamedBody[] | null;
}
