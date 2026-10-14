import {
  CORE_OPERATION_TYPES,
  OPERATION_CATEGORIES,
  OPERATION_LIFECYCLE_STATES,
  ENGINEERING_IDENTITIES,
  GROUP_TYPES,
  EDGE_TYPES,
  VALIDATION_CLASSES,
} from "./types";
import type {
  OperationGraph,
  OperationId,
  GroupId,
  CoreOperationTypeName,
  OperationCategory,
} from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// ValidationError and ValidationResult
// ─────────────────────────────────────────────────────────────────────────────

export type ValidationErrorCode =
  | "DUPLICATE_OPERATION_ID"
  | "DUPLICATE_EDGE"
  | "MISSING_NODE_REFERENCE"
  | "INVALID_EDGE_TYPE"
  | "INVALID_ROOT_NODE"
  | "COMPONENT_INDEX_INCONSISTENCY"
  | "MODIFIES_NOT_IN_REQUIRES"
  | "SELF_REFERENCE"
  | "METADATA_COUNT_MISMATCH"
  | "INVALID_VALIDATION_CLASS"
  | "INVALID_OPERATION_TYPE"
  | "INVALID_OPERATION_CATEGORY"
  | "INVALID_LIFECYCLE_STATE"
  | "INVALID_ENGINEERING_IDENTITY"
  | "DUPLICATE_GROUP_ID"
  | "INVALID_GROUP_TYPE"
  | "INVALID_GROUP_MEMBER"
  | "INVALID_PARENT_GROUP"
  | "GROUP_INDEX_INCONSISTENCY"
  | "CYCLE_DETECTED"
  | "GROUP_HIERARCHY_CYCLE"
  | "OPERATION_TYPE_CATEGORY_MISMATCH"
  | "INVALID_PARAMETER_REF";

export interface ValidationError {
  readonly code: ValidationErrorCode;
  readonly message: string;
  readonly operationId?: OperationId;
  readonly groupId?: GroupId;
  readonly detail?: string;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly errors: ReadonlyArray<ValidationError>;
}

// ─────────────────────────────────────────────────────────────────────────────
// operationType → category exhaustive mapping (compile-time checked)
// ─────────────────────────────────────────────────────────────────────────────

const OPERATION_TYPE_CATEGORY_MAP: Record<CoreOperationTypeName, OperationCategory> = {
  // form
  solid_of_revolution: "form",
  solid_of_extrusion: "form",
  tubular_section: "form",
  solid_of_sweep: "form",
  solid_of_loft: "form",
  compound_solid: "form",
  // void
  shell: "void",
  pocket: "void",
  bore: "void",
  counter_bore: "void",
  counter_sink: "void",
  slot: "void",
  channel: "void",
  cut_through: "void",
  // structural
  rib: "structural",
  gusset: "structural",
  web_fill: "structural",
  thickness_transition: "structural",
  fillet_array: "structural",
  chamfer_edge: "structural",
  // fastening
  boss: "fastening",
  screw_hole: "fastening",
  tap_hole: "fastening",
  bolt_circle: "fastening",
  snap_fit: "fastening",
  press_hole: "fastening",
  heatsert_boss: "fastening",
  pin_hole: "fastening",
  // kinematic
  bearing_seat: "kinematic",
  keyway_slot: "kinematic",
  slide_bore: "kinematic",
  spline_interface: "kinematic",
  oil_seal_groove: "kinematic",
  thrust_face: "kinematic",
  // thermal
  cooling_fin: "thermal",
  heat_sink: "thermal",
  vent_slot: "thermal",
  oring_groove: "thermal",
  gasket_face: "thermal",
  cooling_jacket: "thermal",
  thermal_pad: "thermal",
  // interface
  mounting_flange: "interface",
  connector_cutout: "interface",
  pcb_mount: "interface",
  cable_entry: "interface",
  spigot: "interface",
  access_door: "interface",
  // seal
  seal_lip: "seal",
  labyrinth_seal: "seal",
  weld_prep: "seal",
  // tolerance
  precision_bore: "tolerance",
  datum_face: "tolerance",
  locating_pin: "tolerance",
  locating_hole: "tolerance",
  fit_surface: "tolerance",
  // appearance
  grip_texture: "appearance",
  label_recess: "appearance",
  logo_recess: "appearance",
  surface_finish: "appearance",
  edge_break: "appearance",
  // ergonomic
  grip_profile: "ergonomic",
  trigger_cutout: "ergonomic",
  hand_recess: "ergonomic",
  // pattern
  linear_array: "pattern",
  radial_array: "pattern",
  mirror_set: "pattern",
  grid_array: "pattern",
};

// ─────────────────────────────────────────────────────────────────────────────
// Helper: ParameterRef structural validity
// ─────────────────────────────────────────────────────────────────────────────

function isValidParameterRef(ref: unknown): boolean {
  if (ref === null || typeof ref !== "object" || Array.isArray(ref)) return false;
  const r = ref as Record<string, unknown>;
  switch (r["source"]) {
    case "DesignIntent":
    case "ComponentSpec":
      return typeof r["field"] === "string";
    case "FastenerLibrary":
    case "MaterialLibrary":
    case "ManufacturingLibrary":
    case "GeometricVocabularyLibrary":
    case "ToleranceLibrary":
      return typeof r["key"] === "string";
    case "BearingLibrary":
      return typeof r["series"] === "string";
    case "Computed":
      return (
        typeof r["expression"] === "string" &&
        (r["unit"] === null || typeof r["unit"] === "string")
      );
    case "Literal":
      return (
        (typeof r["literal"] === "string" || typeof r["literal"] === "number") &&
        (r["unit"] === null || typeof r["unit"] === "string")
      );
    default:
      return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Helper: dependency cycle detection (DFS three-colour)
// Follows requires[] and composedOf[] as dependency edges.
// Returns the first back-edge found as {from, to}, or null if acyclic.
// ─────────────────────────────────────────────────────────────────────────────

function findFirstDependencyCycle(
  graph: OperationGraph
): { from: OperationId; to: OperationId } | null {
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color: Record<string, number> = {};

  for (const id of Object.keys(graph.nodes)) {
    color[id] = WHITE;
  }

  let found: { from: OperationId; to: OperationId } | null = null;

  function dfs(id: OperationId): boolean {
    if (found) return true;
    color[id] = GRAY;

    const op = graph.nodes[id];
    const deps = new Set<OperationId>([...op.requires, ...op.composedOf]);

    for (const depId of deps) {
      if (found) return true;
      if (!graph.nodes[depId]) continue; // missing ref — caught by MISSING_NODE_REFERENCE
      if (color[depId] === GRAY) {
        found = { from: id, to: depId };
        return true;
      }
      if (color[depId] === WHITE) {
        if (dfs(depId)) return true;
      }
    }

    color[id] = BLACK;
    return false;
  }

  for (const id of Object.keys(graph.nodes)) {
    if (!found && color[id] === WHITE) {
      dfs(id);
    }
  }

  return found;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helper: group hierarchy cycle detection
// Follows parentGroupId chains. Returns the first cycle edge, or null.
// ─────────────────────────────────────────────────────────────────────────────

function findFirstGroupHierarchyCycle(
  graph: OperationGraph
): { from: GroupId; to: GroupId } | null {
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color: Record<string, number> = {};

  for (const group of graph.groups) {
    color[group.groupId] = WHITE;
  }

  let found: { from: GroupId; to: GroupId } | null = null;

  function dfs(id: GroupId): boolean {
    if (found) return true;
    color[id] = GRAY;

    const group = graph.groupIndex[id];
    if (!group || !group.parentGroupId) {
      color[id] = BLACK;
      return false;
    }

    const parentId = group.parentGroupId;
    if (!graph.groupIndex[parentId]) {
      color[id] = BLACK;
      return false; // invalid parent — caught by INVALID_PARENT_GROUP
    }

    if (color[parentId] === GRAY) {
      found = { from: id, to: parentId };
      return true;
    }
    if (color[parentId] === WHITE) {
      if (dfs(parentId)) return true;
    }

    color[id] = BLACK;
    return false;
  }

  for (const group of graph.groups) {
    if (!found && color[group.groupId] === WHITE) {
      dfs(group.groupId);
    }
  }

  return found;
}

// ─────────────────────────────────────────────────────────────────────────────
// validateGraph
// ─────────────────────────────────────────────────────────────────────────────

export function validateGraph(graph: OperationGraph): ValidationResult {
  const errors: ValidationError[] = [];
  const nodeIds = new Set(Object.keys(graph.nodes));

  // ── metadata consistency ──────────────────────────────────────────────────

  if (graph.metadata.operationCount !== nodeIds.size) {
    errors.push({
      code: "METADATA_COUNT_MISMATCH",
      message: `metadata.operationCount=${graph.metadata.operationCount} but graph has ${nodeIds.size} nodes`,
    });
  }

  // ── per-node checks ───────────────────────────────────────────────────────

  const seenIds = new Set<string>();
  for (const [key, op] of Object.entries(graph.nodes)) {
    if (key !== op.operationId) {
      errors.push({
        code: "DUPLICATE_OPERATION_ID",
        message: `Node key "${key}" does not match operationId "${op.operationId}"`,
        operationId: op.operationId,
      });
    }

    if (seenIds.has(op.operationId)) {
      errors.push({
        code: "DUPLICATE_OPERATION_ID",
        message: `Duplicate operationId "${op.operationId}"`,
        operationId: op.operationId,
      });
    }
    seenIds.add(op.operationId);

    if (!(CORE_OPERATION_TYPES as readonly string[]).includes(op.operationType)) {
      errors.push({
        code: "INVALID_OPERATION_TYPE",
        message: `Operation "${op.operationId}" has unknown operationType "${op.operationType}"`,
        operationId: op.operationId,
        detail: op.operationType,
      });
    }

    if (!(OPERATION_CATEGORIES as readonly string[]).includes(op.category)) {
      errors.push({
        code: "INVALID_OPERATION_CATEGORY",
        message: `Operation "${op.operationId}" has unknown category "${op.category}"`,
        operationId: op.operationId,
        detail: op.category,
      });
    }

    // operationType ↔ category consistency (only when both are recognised values)
    const expectedCategory =
      OPERATION_TYPE_CATEGORY_MAP[op.operationType as CoreOperationTypeName];
    if (expectedCategory !== undefined && op.category !== expectedCategory) {
      errors.push({
        code: "OPERATION_TYPE_CATEGORY_MISMATCH",
        message: `Operation "${op.operationId}" operationType "${op.operationType}" expects category "${expectedCategory}" but got "${op.category}"`,
        operationId: op.operationId,
        detail: op.operationType,
      });
    }

    if (!(OPERATION_LIFECYCLE_STATES as readonly string[]).includes(op.lifecycleState)) {
      errors.push({
        code: "INVALID_LIFECYCLE_STATE",
        message: `Operation "${op.operationId}" has unknown lifecycleState "${op.lifecycleState}"`,
        operationId: op.operationId,
        detail: op.lifecycleState,
      });
    }

    if (
      op.engineeringIdentity !== null &&
      !(ENGINEERING_IDENTITIES as readonly string[]).includes(op.engineeringIdentity)
    ) {
      errors.push({
        code: "INVALID_ENGINEERING_IDENTITY",
        message: `Operation "${op.operationId}" has unknown engineeringIdentity "${op.engineeringIdentity}"`,
        operationId: op.operationId,
        detail: op.engineeringIdentity,
      });
    }

    for (const [refKey, ref] of Object.entries(op.parameterRefs)) {
      if (!isValidParameterRef(ref)) {
        errors.push({
          code: "INVALID_PARAMETER_REF",
          message: `Operation "${op.operationId}" has invalid parameterRef at key "${refKey}"`,
          operationId: op.operationId,
          detail: refKey,
        });
      }
    }

    if (op.requires.includes(op.operationId)) {
      errors.push({
        code: "SELF_REFERENCE",
        message: `Operation "${op.operationId}" lists itself in requires`,
        operationId: op.operationId,
      });
    }

    if (op.modifies === op.operationId) {
      errors.push({
        code: "SELF_REFERENCE",
        message: `Operation "${op.operationId}" modifies itself`,
        operationId: op.operationId,
      });
    }

    for (const reqId of op.requires) {
      if (!nodeIds.has(reqId)) {
        errors.push({
          code: "MISSING_NODE_REFERENCE",
          message: `Operation "${op.operationId}" requires "${reqId}" which does not exist`,
          operationId: op.operationId,
          detail: reqId,
        });
      }
    }

    if (op.modifies !== null && !nodeIds.has(op.modifies)) {
      errors.push({
        code: "MISSING_NODE_REFERENCE",
        message: `Operation "${op.operationId}" modifies "${op.modifies}" which does not exist`,
        operationId: op.operationId,
        detail: op.modifies,
      });
    }

    for (const childId of op.composedOf) {
      if (!nodeIds.has(childId)) {
        errors.push({
          code: "MISSING_NODE_REFERENCE",
          message: `Operation "${op.operationId}" composedOf "${childId}" which does not exist`,
          operationId: op.operationId,
          detail: childId,
        });
      }
    }

    if (op.modifies !== null && !op.requires.includes(op.modifies)) {
      errors.push({
        code: "MODIFIES_NOT_IN_REQUIRES",
        message: `Operation "${op.operationId}" modifies "${op.modifies}" but it is not in requires[]`,
        operationId: op.operationId,
        detail: op.modifies,
      });
    }

    for (const vc of op.validationClass) {
      if (!(VALIDATION_CLASSES as readonly string[]).includes(vc)) {
        errors.push({
          code: "INVALID_VALIDATION_CLASS",
          message: `Operation "${op.operationId}" has unknown validationClass "${vc}"`,
          operationId: op.operationId,
          detail: vc,
        });
      }
    }
  }

  // ── dependency cycle detection ────────────────────────────────────────────

  const depCycle = findFirstDependencyCycle(graph);
  if (depCycle) {
    errors.push({
      code: "CYCLE_DETECTED",
      message: `Dependency cycle detected: "${depCycle.from}" → "${depCycle.to}"`,
      operationId: depCycle.from,
      detail: depCycle.to,
    });
  }

  // ── edge checks ───────────────────────────────────────────────────────────

  const seenEdges = new Set<string>();
  for (let i = 0; i < graph.edges.length; i++) {
    const edge = graph.edges[i];

    if (!(EDGE_TYPES as readonly string[]).includes(edge.type)) {
      errors.push({
        code: "INVALID_EDGE_TYPE",
        message: `Edge[${i}] has unknown type "${edge.type}"`,
      });
    }

    if (!nodeIds.has(edge.from)) {
      errors.push({
        code: "MISSING_NODE_REFERENCE",
        message: `Edge[${i}] from "${edge.from}" which does not exist`,
        detail: edge.from,
      });
    }

    if (!nodeIds.has(edge.to)) {
      errors.push({
        code: "MISSING_NODE_REFERENCE",
        message: `Edge[${i}] to "${edge.to}" which does not exist`,
        detail: edge.to,
      });
    }

    const edgeKey = `${edge.from}→${edge.to}:${edge.type}`;
    if (seenEdges.has(edgeKey)) {
      errors.push({
        code: "DUPLICATE_EDGE",
        message: `Duplicate edge ${edgeKey}`,
      });
    }
    seenEdges.add(edgeKey);
  }

  // ── root checks ───────────────────────────────────────────────────────────

  for (const rootId of graph.roots) {
    if (!nodeIds.has(rootId)) {
      errors.push({
        code: "INVALID_ROOT_NODE",
        message: `Root "${rootId}" does not exist in nodes`,
        detail: rootId,
      });
    }
  }

  // ── component index consistency ───────────────────────────────────────────

  const allIndexedIds = new Set<string>();
  for (const [componentId, opIds] of Object.entries(graph.componentIndex)) {
    for (const opId of opIds) {
      allIndexedIds.add(opId);
      if (!nodeIds.has(opId)) {
        errors.push({
          code: "COMPONENT_INDEX_INCONSISTENCY",
          message: `componentIndex["${componentId}"] references "${opId}" which does not exist in nodes`,
          detail: opId,
        });
      } else if (graph.nodes[opId].componentId !== componentId) {
        errors.push({
          code: "COMPONENT_INDEX_INCONSISTENCY",
          message: `componentIndex["${componentId}"] contains "${opId}" but operation.componentId="${graph.nodes[opId].componentId}"`,
          operationId: opId,
        });
      }
    }
  }

  for (const nodeId of nodeIds) {
    if (!allIndexedIds.has(nodeId)) {
      errors.push({
        code: "COMPONENT_INDEX_INCONSISTENCY",
        message: `Operation "${nodeId}" is not indexed in componentIndex`,
        operationId: nodeId,
      });
    }
  }

  // ── group checks ──────────────────────────────────────────────────────────

  const seenGroupIds = new Set<string>();
  const allGroupIds = new Set(graph.groups.map((g) => g.groupId));

  for (const group of graph.groups) {
    if (seenGroupIds.has(group.groupId)) {
      errors.push({
        code: "DUPLICATE_GROUP_ID",
        message: `Duplicate groupId "${group.groupId}"`,
        groupId: group.groupId,
      });
    }
    seenGroupIds.add(group.groupId);

    if (!(GROUP_TYPES as readonly string[]).includes(group.groupType)) {
      errors.push({
        code: "INVALID_GROUP_TYPE",
        message: `Group "${group.groupId}" has unknown groupType "${group.groupType}"`,
        groupId: group.groupId,
        detail: group.groupType,
      });
    }

    for (const opId of group.memberOperationIds) {
      if (!nodeIds.has(opId)) {
        errors.push({
          code: "INVALID_GROUP_MEMBER",
          message: `Group "${group.groupId}" references member "${opId}" which does not exist in nodes`,
          groupId: group.groupId,
          detail: opId,
        });
      }
    }

    if (group.parentGroupId !== null && !allGroupIds.has(group.parentGroupId)) {
      errors.push({
        code: "INVALID_PARENT_GROUP",
        message: `Group "${group.groupId}" references parentGroupId "${group.parentGroupId}" which does not exist`,
        groupId: group.groupId,
        detail: group.parentGroupId,
      });
    }
  }

  // ── group index consistency ───────────────────────────────────────────────

  for (const [gid, group] of Object.entries(graph.groupIndex)) {
    if (!allGroupIds.has(gid)) {
      errors.push({
        code: "GROUP_INDEX_INCONSISTENCY",
        message: `groupIndex key "${gid}" is not present in groups array`,
        groupId: gid,
      });
    } else if (group.groupId !== gid) {
      errors.push({
        code: "GROUP_INDEX_INCONSISTENCY",
        message: `groupIndex["${gid}"] contains group with groupId="${group.groupId}"`,
        groupId: gid,
      });
    }
  }

  for (const group of graph.groups) {
    if (!graph.groupIndex[group.groupId]) {
      errors.push({
        code: "GROUP_INDEX_INCONSISTENCY",
        message: `Group "${group.groupId}" is not indexed in groupIndex`,
        groupId: group.groupId,
      });
    }
  }

  // ── group hierarchy cycle detection ──────────────────────────────────────

  const groupCycle = findFirstGroupHierarchyCycle(graph);
  if (groupCycle) {
    errors.push({
      code: "GROUP_HIERARCHY_CYCLE",
      message: `Group hierarchy cycle detected: "${groupCycle.from}" → "${groupCycle.to}"`,
      groupId: groupCycle.from,
      detail: groupCycle.to,
    });
  }

  return {
    valid: errors.length === 0,
    errors: Object.freeze(errors),
  };
}
