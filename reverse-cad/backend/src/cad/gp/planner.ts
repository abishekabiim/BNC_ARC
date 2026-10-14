import type { OperationGraph, OperationId, ComponentId, EngineeringOperation } from "../eog/types";
import { validateGraph } from "../eog/validate";
import { resolveOperationParams } from "./resolver";
import { getAttachmentHint } from "./attachment";
import type {
  ResolutionContext,
  ResolvedValue,
  BuildStep,
  ExecutionStage,
  ComponentBuildPlan,
  AssemblyBuildStep,
  BuildPlan,
  BuildPlanMetadata,
  PlannerError,
  PlannerOutcome,
  ValidationHint,
  ResolutionWarning,
} from "./types";
import { GP_SCHEMA_VERSION, GP_PLANNER_VERSION } from "./types";

// ─── deepFreeze ───────────────────────────────────────────────────────────────

export function deepFreeze<T>(obj: T): T {
  if (obj === null || typeof obj !== "object") return obj;
  Object.freeze(obj);
  for (const key of Object.getOwnPropertyNames(obj)) {
    const val = (obj as Record<string, unknown>)[key];
    if (val !== null && typeof val === "object" && !Object.isFrozen(val)) {
      deepFreeze(val);
    }
  }
  return obj;
}

// ─── djb2 hash ────────────────────────────────────────────────────────────────

function djb2(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
    hash = hash >>> 0; // coerce to uint32
  }
  return hash;
}

function makePlanId(graph: OperationGraph): string {
  const { schemaVersion, pipelineVersion, generatedAt, productCategory } = graph.metadata;
  const raw = `${schemaVersion}|${pipelineVersion}|${generatedAt}|${productCategory}|${Object.keys(graph.nodes).sort().join(",")}`;
  return `bp_${djb2(raw).toString(16).padStart(8, "0")}`;
}

// ─── stepId ───────────────────────────────────────────────────────────────────

function makeStepId(componentId: ComponentId, operationId: OperationId): string {
  return `${componentId}::${operationId}`;
}

// ─── kahnSort — shared generic topological sort ───────────────────────────────
// Returns array of levels (level N = all nodes whose longest dependency path = N).
// Within each level, nodes are ordered lexicographically for deterministic output
// regardless of the insertion order of the input ids or the graph structures.
// getDeps(id) returns the ids that `id` directly depends on (must come before it).
// Nodes returned by getDeps that are not in the id set are silently ignored.

function kahnSort(
  ids: ReadonlyArray<string>,
  getDeps: (id: string) => ReadonlyArray<string>
): string[][] {
  const sorted = [...ids].sort();
  const idSet = new Set<string>(sorted);
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>(); // dep → list of ids that depend on dep

  for (const id of sorted) {
    inDegree.set(id, 0);
    dependents.set(id, []);
  }

  // Build the dependency graph (process in sorted order for deterministic insertion)
  for (const id of sorted) {
    for (const dep of getDeps(id)) {
      if (!idSet.has(dep)) continue;
      inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
      dependents.get(dep)!.push(id);
    }
  }

  const levels: string[][] = [];
  // Initial frontier is sorted (subset of `sorted` that already has inDegree 0)
  let frontier = sorted.filter(id => (inDegree.get(id) ?? 0) === 0);

  while (frontier.length > 0) {
    levels.push(frontier);
    const next: string[] = [];
    for (const id of frontier) {
      for (const dep of dependents.get(id) ?? []) {
        const deg = (inDegree.get(dep) ?? 0) - 1;
        inDegree.set(dep, deg);
        if (deg === 0) next.push(dep);
      }
    }
    // Sort next frontier to maintain lexicographic determinism across levels
    frontier = next.sort();
  }

  // Nodes still with inDegree > 0 are part of a cycle (cycle detection is EOG's
  // responsibility; we tolerate here and append them sorted at the end)
  const remaining = sorted.filter(id => (inDegree.get(id) ?? 0) > 0);
  if (remaining.length > 0) levels.push(remaining);

  return levels;
}

// ─── buildValidationHints ─────────────────────────────────────────────────────
// Derives ValidationHints from the existing OperationIntent fields.
// Only uses information already present — no engineering logic is invented.

function buildValidationHints(op: EngineeringOperation): ValidationHint[] {
  if (!op.intent) return [];
  const hints: ValidationHint[] = [];

  for (const standard of op.intent.standards) {
    hints.push({
      hintType: "STANDARD_COMPLIANCE",
      description: `Comply with ${standard}`,
      standard,
    });
  }

  if (op.intent.fitClass !== null) {
    hints.push({
      hintType: "FIT_CLASS",
      description: `Fit class ${op.intent.fitClass}`,
      parameter: "fitClass",
    });
  }

  return hints;
}

// ─── buildComponentPlan ───────────────────────────────────────────────────────

function buildComponentPlan(
  componentId: ComponentId,
  opIds: ReadonlyArray<OperationId>,
  graph: OperationGraph,
  resolvedAll: Map<OperationId, Record<string, ResolvedValue>>
): ComponentBuildPlan {
  // Kahn's topological sort scoped to this component's operations.
  const idSet = new Set(opIds);
  const levels = kahnSort(
    [...opIds],
    id => [
      ...(graph.nodes[id]?.requires ?? []),
      ...(graph.nodes[id]?.composedOf ?? []),
    ].filter(dep => idSet.has(dep))
  );

  const stages: ExecutionStage[] = levels.map((levelOps, stageIndex) => {
    const steps: BuildStep[] = levelOps.map(opId => {
      const op = graph.nodes[opId]!;
      const resolvedParameters = resolvedAll.get(opId) ?? {};

      // Convert dependency IDs to step IDs
      const dependencies = [
        ...op.requires,
        ...op.composedOf,
      ]
        .filter(dep => graph.nodes[dep] !== undefined)
        .map(dep => makeStepId(graph.nodes[dep]!.componentId, dep));

      // Compute attachment hint from first prerequisite
      const firstReq = op.requires[0];
      let attachmentHint = null;
      if (firstReq && graph.nodes[firstReq]) {
        attachmentHint = getAttachmentHint(op.operationType, graph.nodes[firstReq]!.operationType);
      }

      const step: BuildStep = {
        stepId: makeStepId(componentId, opId),
        operationId: opId,
        operationType: op.operationType,
        category: op.category,
        componentId,
        resolvedParameters,
        dependencies,
        engineeringIdentity: op.engineeringIdentity,
        intent: op.intent,
        lifecycleState: op.lifecycleState,
        attachmentHint,
        validationHints: buildValidationHints(op),
        patternOrigin: op.patternOrigin,
      };
      return step;
    });

    return {
      stageIndex,
      parallelizable: steps.length > 1,
      steps,
    };
  });

  return {
    componentId,
    stages,
    operationCount: opIds.length,
  };
}

// ─── buildAssemblySteps ───────────────────────────────────────────────────────

function buildAssemblySteps(
  graph: OperationGraph,
  resolvedAll: Map<OperationId, Record<string, ResolvedValue>>
): AssemblyBuildStep[] {
  // Collect all assemblyRefs across all operations, dedup by hintId
  const seen = new Set<string>();
  const steps: AssemblyBuildStep[] = [];

  for (const op of Object.values(graph.nodes)) {
    for (const ref of op.assemblyRefs) {
      if (seen.has(ref.hintId)) continue;
      seen.add(ref.hintId);

      // Resolve constraints from the operation's resolved params (proxy)
      const resolvedConstraints: Record<string, ResolvedValue> = {};
      const opResolved = resolvedAll.get(op.operationId) ?? {};
      for (const [k, v] of Object.entries(opResolved)) {
        resolvedConstraints[k] = v;
      }

      steps.push({
        stepId: `asm::${ref.hintId}`,
        hintId: ref.hintId,
        constraintType: ref.type,
        primaryComponentId: ref.primaryComponent,
        secondaryComponentId: ref.secondaryComponent,
        resolvedConstraints,
        componentDependencies: [ref.primaryComponent, ref.secondaryComponent],
      });
    }
  }

  return steps;
}

// ─── computeComponentBuildOrder ───────────────────────────────────────────────
// Uses the shared kahnSort to order components from assembly dependencies.
// Primary depends on secondary: primary must be built after secondary.

function computeComponentBuildOrder(graph: OperationGraph): ComponentId[][] {
  const componentIds = Object.keys(graph.componentIndex);
  const componentSet = new Set(componentIds);

  // For each component, collect the components it depends on (its "secondary" refs)
  const compDeps = new Map<ComponentId, ComponentId[]>();
  for (const id of componentIds) compDeps.set(id, []);

  for (const op of Object.values(graph.nodes)) {
    for (const ref of op.assemblyRefs) {
      const { primaryComponent: primary, secondaryComponent: secondary } = ref;
      if (primary === secondary) continue;
      if (!componentSet.has(primary) || !componentSet.has(secondary)) continue;
      compDeps.get(primary)!.push(secondary);
    }
  }

  return kahnSort(componentIds, id => compDeps.get(id) ?? []);
}

// ─── createBuildPlan ─────────────────────────────────────────────────────────

export function createBuildPlan(
  graph: OperationGraph,
  context: ResolutionContext
): PlannerOutcome {
  // Stage 1: EOG structural validation
  const eogResult = validateGraph(graph);
  if (!eogResult.valid) {
    const errors: PlannerError[] = eogResult.errors.map(e => ({
      code: "EOG_VALIDATION_FAILED" as const,
      message: e.message,
      operationId: e.operationId,
      detail: e.code,
    }));
    return { success: false, errors };
  }

  // Stage 2: Resolve all parameters; collect any resolution warnings
  const resolvedAll = new Map<OperationId, Record<string, ResolvedValue>>();
  const allErrors: PlannerError[] = [];
  const allWarnings: ResolutionWarning[] = [];

  for (const [opId, op] of Object.entries(graph.nodes)) {
    const { resolved, errors, warnings } = resolveOperationParams(op, context);
    allWarnings.push(...warnings);
    if (errors.length > 0) {
      allErrors.push(...errors);
    } else {
      resolvedAll.set(opId, resolved);
    }
  }

  if (allErrors.length > 0) {
    return { success: false, errors: allErrors };
  }

  // Stage 3: Partition by component and build plans
  const componentPlans: ComponentBuildPlan[] = [];

  for (const [componentId, opIds] of Object.entries(graph.componentIndex)) {
    if (opIds.length === 0) {
      allErrors.push({
        code: "EMPTY_COMPONENT",
        message: `Component "${componentId}" has no operations`,
        detail: componentId,
      });
      continue;
    }
    componentPlans.push(buildComponentPlan(componentId, opIds, graph, resolvedAll));
  }

  if (allErrors.length > 0) {
    return { success: false, errors: allErrors };
  }

  const assemblySequence = buildAssemblySteps(graph, resolvedAll);
  const componentBuildOrder = computeComponentBuildOrder(graph);

  // Stage 4: Assemble BuildPlan
  const totalStages = componentPlans.reduce((sum, c) => sum + c.stages.length, 0);
  const metadata: BuildPlanMetadata = {
    plannerVersion: GP_PLANNER_VERSION,
    resolutionContextVersion: context.contextVersion,
    operationCount: Object.keys(graph.nodes).length,
    componentCount: componentPlans.length,
    stageCount: totalStages,
    assemblyStepCount: assemblySequence.length,
    resolutionWarnings: allWarnings,
  };

  const plan: BuildPlan = {
    planId: makePlanId(graph),
    schemaVersion: GP_SCHEMA_VERSION,
    eogSchemaVersion: graph.metadata.schemaVersion,
    pipelineVersion: GP_PLANNER_VERSION,
    generatedAt: graph.metadata.generatedAt,
    productCategory: graph.metadata.productCategory,
    components: componentPlans,
    assemblySequence,
    componentBuildOrder,
    metadata,
  };

  return { success: true, plan: deepFreeze(plan) };
}
