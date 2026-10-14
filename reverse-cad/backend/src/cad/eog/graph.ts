import type {
  OperationId,
  ComponentId,
  GroupId,
  GroupType,
  EngineeringOperation,
  OperationEdge,
  OperationGraph,
  OperationGroup,
  EOGMetadata,
} from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// createGraph — factory for immutable OperationGraph
// groups is optional; defaults to [].
// ─────────────────────────────────────────────────────────────────────────────

export function createGraph(
  operations: ReadonlyArray<EngineeringOperation>,
  edges: ReadonlyArray<OperationEdge>,
  roots: ReadonlyArray<OperationId>,
  metadata: EOGMetadata,
  groups?: ReadonlyArray<OperationGroup>
): OperationGraph {
  const nodes: Record<OperationId, EngineeringOperation> = {};
  const rawIndex: Record<ComponentId, OperationId[]> = {};

  for (const op of operations) {
    nodes[op.operationId] = op;
    if (!rawIndex[op.componentId]) {
      rawIndex[op.componentId] = [];
    }
    rawIndex[op.componentId].push(op.operationId);
  }

  const componentIndex: Record<ComponentId, ReadonlyArray<OperationId>> = {};
  for (const [cid, ids] of Object.entries(rawIndex)) {
    componentIndex[cid] = Object.freeze([...ids]);
  }

  const resolvedGroups = groups ?? [];
  const groupIndex: Record<GroupId, OperationGroup> = {};
  for (const group of resolvedGroups) {
    groupIndex[group.groupId] = group;
  }

  return Object.freeze({
    nodes: Object.freeze(nodes),
    edges: Object.freeze([...edges]),
    roots: Object.freeze([...roots]),
    componentIndex: Object.freeze(componentIndex),
    groups: Object.freeze([...resolvedGroups]),
    groupIndex: Object.freeze(groupIndex),
    metadata: Object.freeze({ ...metadata }),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Serialization
// ─────────────────────────────────────────────────────────────────────────────

export function serializeGraph(graph: OperationGraph): string {
  return JSON.stringify(graph);
}

export function deserializeGraph(json: string): OperationGraph | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  return isOperationGraph(parsed) ? (parsed as OperationGraph) : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Node and edge lookups
// ─────────────────────────────────────────────────────────────────────────────

export function getOperation(
  graph: OperationGraph,
  id: OperationId
): EngineeringOperation | undefined {
  return graph.nodes[id];
}

export function getOperationsByComponent(
  graph: OperationGraph,
  componentId: ComponentId
): ReadonlyArray<EngineeringOperation> {
  const ids = graph.componentIndex[componentId] ?? [];
  return ids
    .map((id) => graph.nodes[id])
    .filter((op): op is EngineeringOperation => op !== undefined);
}

export function getEdgesFrom(
  graph: OperationGraph,
  from: OperationId
): ReadonlyArray<OperationEdge> {
  return graph.edges.filter((e) => e.from === from);
}

export function getEdgesTo(
  graph: OperationGraph,
  to: OperationId
): ReadonlyArray<OperationEdge> {
  return graph.edges.filter((e) => e.to === to);
}

// ─────────────────────────────────────────────────────────────────────────────
// Group lookups
// ─────────────────────────────────────────────────────────────────────────────

export function getGroup(
  graph: OperationGraph,
  groupId: GroupId
): OperationGroup | undefined {
  return graph.groupIndex[groupId];
}

export function getGroupsByType(
  graph: OperationGraph,
  type: GroupType
): ReadonlyArray<OperationGroup> {
  return graph.groups.filter((g) => g.groupType === type);
}

// ─────────────────────────────────────────────────────────────────────────────
// Internal shape guards for deserializeGraph
// ─────────────────────────────────────────────────────────────────────────────

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isParameterRef(v: unknown): boolean {
  if (!isRecord(v)) return false;
  switch (v["source"]) {
    case "DesignIntent":
    case "ComponentSpec":
      return typeof v["field"] === "string";
    case "FastenerLibrary":
    case "MaterialLibrary":
    case "ManufacturingLibrary":
    case "GeometricVocabularyLibrary":
    case "ToleranceLibrary":
      return typeof v["key"] === "string";
    case "BearingLibrary":
      return typeof v["series"] === "string";
    case "Computed":
      return (
        typeof v["expression"] === "string" &&
        (v["unit"] === null || typeof v["unit"] === "string")
      );
    case "Literal":
      return (
        (typeof v["literal"] === "string" || typeof v["literal"] === "number") &&
        (v["unit"] === null || typeof v["unit"] === "string")
      );
    default:
      return false;
  }
}

function isEngineeringOperation(v: unknown): boolean {
  if (!isRecord(v)) return false;
  if (typeof v["operationId"] !== "string") return false;
  if (typeof v["operationType"] !== "string") return false;
  if (typeof v["category"] !== "string") return false;
  if (typeof v["componentId"] !== "string") return false;
  if (v["patternOrigin"] !== null && typeof v["patternOrigin"] !== "string") return false;
  if (typeof v["engineeringPurpose"] !== "string") return false;
  if (v["engineeringIdentity"] !== null && typeof v["engineeringIdentity"] !== "string")
    return false;
  if (typeof v["lifecycleState"] !== "string") return false;
  if (!Array.isArray(v["requires"])) return false;
  if (v["modifies"] !== null && typeof v["modifies"] !== "string") return false;
  if (!Array.isArray(v["composedOf"])) return false;
  if (!isRecord(v["parameterRefs"])) return false;
  for (const ref of Object.values(v["parameterRefs"] as Record<string, unknown>)) {
    if (!isParameterRef(ref)) return false;
  }
  if (v["intent"] !== null && !isRecord(v["intent"])) return false;
  if (!Array.isArray(v["assemblyRefs"])) return false;
  if (v["manufacturingNote"] !== null && typeof v["manufacturingNote"] !== "string") return false;
  if (!Array.isArray(v["validationClass"])) return false;
  return true;
}

function isOperationEdge(v: unknown): boolean {
  if (!isRecord(v)) return false;
  if (typeof v["from"] !== "string") return false;
  if (typeof v["to"] !== "string") return false;
  if (typeof v["type"] !== "string") return false;
  return true;
}

function isOperationGroup(v: unknown): boolean {
  if (!isRecord(v)) return false;
  if (typeof v["groupId"] !== "string") return false;
  if (typeof v["groupType"] !== "string") return false;
  if (typeof v["label"] !== "string") return false;
  if (!Array.isArray(v["memberOperationIds"])) return false;
  if (v["parentGroupId"] !== null && typeof v["parentGroupId"] !== "string") return false;
  return true;
}

function isOperationGraph(v: unknown): boolean {
  if (!isRecord(v)) return false;
  if (!isRecord(v["nodes"])) return false;
  if (!Array.isArray(v["edges"])) return false;
  if (!Array.isArray(v["roots"])) return false;
  if (!isRecord(v["componentIndex"])) return false;
  if (!Array.isArray(v["groups"])) return false;
  if (!isRecord(v["groupIndex"])) return false;
  if (!isRecord(v["metadata"])) return false;

  const meta = v["metadata"] as Record<string, unknown>;
  if (typeof meta["schemaVersion"] !== "string") return false;
  if (typeof meta["pipelineVersion"] !== "string") return false;
  if (typeof meta["generatedAt"] !== "string") return false;
  if (typeof meta["productCategory"] !== "string") return false;
  if (typeof meta["componentCount"] !== "number") return false;
  if (typeof meta["featureCount"] !== "number") return false;
  if (typeof meta["operationCount"] !== "number") return false;

  for (const node of Object.values(v["nodes"] as Record<string, unknown>)) {
    if (!isEngineeringOperation(node)) return false;
  }
  for (const edge of v["edges"] as unknown[]) {
    if (!isOperationEdge(edge)) return false;
  }
  for (const root of v["roots"] as unknown[]) {
    if (typeof root !== "string") return false;
  }
  for (const group of v["groups"] as unknown[]) {
    if (!isOperationGroup(group)) return false;
  }
  return true;
}
