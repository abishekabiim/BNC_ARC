import type {
  OperationId,
  ComponentId,
  CoreOperationTypeName,
  OperationCategory,
  OperationLifecycleState,
  EngineeringIdentity,
  OperationIntent,
  AssemblyRefType,
  EngineeringUnit,
  ParameterSource,
} from "../eog/types";

export const GP_SCHEMA_VERSION = "1.0.0" as const;
export const GP_PLANNER_VERSION = "1.0.0" as const;

// ─── ResolvedValue ────────────────────────────────────────────────────────────

export interface ResolvedValue {
  readonly value: number | string;
  readonly unit: EngineeringUnit | null;
  readonly source: ParameterSource;
  readonly sourceKey: string;
}

// ─── AttachmentHint ───────────────────────────────────────────────────────────

export type AttachmentAxis = "AXIAL" | "RADIAL" | "PLANAR" | "NONE";
export type AttachmentRelative =
  | "PREREQUISITE_PRIMARY_AXIS"
  | "PREREQUISITE_CENTROID"
  | "WORLD_ORIGIN";

export interface AttachmentHint {
  readonly attachToFeature: string;
  readonly axis: AttachmentAxis;
  readonly relativeTo: AttachmentRelative;
}

// ─── ValidationHint ───────────────────────────────────────────────────────────

export const VALIDATION_HINT_TYPES = [
  "DIMENSION_TOLERANCE",
  "FIT_CLASS",
  "STANDARD_COMPLIANCE",
  "MANUFACTURING_CHECK",
] as const;
export type ValidationHintType = (typeof VALIDATION_HINT_TYPES)[number];

export interface ValidationHint {
  readonly hintType: ValidationHintType;
  readonly description: string;
  readonly standard?: string;
  readonly parameter?: string;
  readonly expected?: ResolvedValue;
}

// ─── BuildStep ────────────────────────────────────────────────────────────────

export interface BuildStep {
  readonly stepId: string;
  readonly operationId: OperationId;
  readonly operationType: CoreOperationTypeName;
  readonly category: OperationCategory;
  readonly componentId: ComponentId;
  readonly resolvedParameters: Readonly<Record<string, ResolvedValue>>;
  readonly dependencies: ReadonlyArray<string>;
  readonly engineeringIdentity: EngineeringIdentity | null;
  readonly intent: OperationIntent | null;
  readonly lifecycleState: OperationLifecycleState;
  readonly attachmentHint: AttachmentHint | null;
  readonly validationHints: ReadonlyArray<ValidationHint>;
  readonly patternOrigin: string | null;
}

// ─── ExecutionStage ───────────────────────────────────────────────────────────

export interface ExecutionStage {
  readonly stageIndex: number;
  readonly parallelizable: boolean;
  readonly steps: ReadonlyArray<BuildStep>;
}

// ─── ComponentBuildPlan ───────────────────────────────────────────────────────

export interface ComponentBuildPlan {
  readonly componentId: ComponentId;
  readonly stages: ReadonlyArray<ExecutionStage>;
  readonly operationCount: number;
}

// ─── AssemblyBuildStep ────────────────────────────────────────────────────────

export interface AssemblyBuildStep {
  readonly stepId: string;
  readonly hintId: string;
  readonly constraintType: AssemblyRefType;
  readonly primaryComponentId: ComponentId;
  readonly secondaryComponentId: ComponentId;
  readonly resolvedConstraints: Readonly<Record<string, ResolvedValue>>;
  readonly componentDependencies: ReadonlyArray<ComponentId>;
}

// ─── ResolutionWarning ────────────────────────────────────────────────────────

export interface ResolutionWarning {
  readonly operationId: OperationId;
  readonly paramKey: string;
  readonly message: string;
}

// ─── BuildPlanMetadata ────────────────────────────────────────────────────────

export interface BuildPlanMetadata {
  readonly plannerVersion: string;
  readonly resolutionContextVersion: string;
  readonly operationCount: number;
  readonly componentCount: number;
  readonly stageCount: number;
  readonly assemblyStepCount: number;
  readonly resolutionWarnings: ReadonlyArray<ResolutionWarning>;
}

// ─── BuildPlan ────────────────────────────────────────────────────────────────

export interface BuildPlan {
  readonly planId: string;
  readonly schemaVersion: string;
  readonly eogSchemaVersion: string;
  readonly pipelineVersion: string;
  readonly generatedAt: string;
  readonly productCategory: string;
  readonly components: ReadonlyArray<ComponentBuildPlan>;
  readonly assemblySequence: ReadonlyArray<AssemblyBuildStep>;
  readonly componentBuildOrder: ReadonlyArray<ReadonlyArray<ComponentId>>;
  readonly metadata: BuildPlanMetadata;
}

// ─── ResolutionContext ────────────────────────────────────────────────────────

export type LibraryEntry = Readonly<Record<string, number | string>>;
export type LibraryLookup = Readonly<Record<string, LibraryEntry>>;

export interface ResolutionContext {
  readonly designIntentValues: Readonly<Record<string, number | string>>;
  readonly fastenerLibrary: LibraryLookup;
  readonly bearingLibrary: LibraryLookup;
  readonly materialLibrary: LibraryLookup;
  readonly toleranceLibrary: LibraryLookup;
  readonly manufacturingLibrary: LibraryLookup;
  readonly geometricVocabularyLibrary: LibraryLookup;
  readonly contextVersion: string;
}

// ─── Planner Errors and Result ────────────────────────────────────────────────

export const PLANNER_ERROR_CODES = [
  "EOG_VALIDATION_FAILED",
  "UNRESOLVABLE_PARAMETER_REF",
  "EXPRESSION_EVALUATION_ERROR",
  "PARAMETER_TYPE_MISMATCH",
  "EMPTY_COMPONENT",
  "COMPONENT_ASSEMBLY_ORDER_CYCLE",
  "INVALID_RESOLUTION_CONTEXT",
] as const;
export type PlannerErrorCode = (typeof PLANNER_ERROR_CODES)[number];

export interface PlannerError {
  readonly code: PlannerErrorCode;
  readonly message: string;
  readonly operationId?: OperationId;
  readonly paramKey?: string;
  readonly detail?: string;
}

export interface PlannerResult {
  readonly success: true;
  readonly plan: BuildPlan;
}

export interface PlannerFailure {
  readonly success: false;
  readonly errors: ReadonlyArray<PlannerError>;
}

export type PlannerOutcome = PlannerResult | PlannerFailure;
