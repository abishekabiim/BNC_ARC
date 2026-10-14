import { describe, it, expect } from "vitest";
import {
  createGraph,
  serializeGraph,
  deserializeGraph,
  getOperation,
  getOperationsByComponent,
  getEdgesFrom,
  getEdgesTo,
  getGroup,
  getGroupsByType,
} from "./graph";
import type {
  EngineeringOperation,
  OperationEdge,
  EOGMetadata,
  OperationGroup,
} from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Test fixtures
// ─────────────────────────────────────────────────────────────────────────────

function makeOp(
  overrides: Partial<EngineeringOperation> = {}
): EngineeringOperation {
  return {
    operationId: "op_1",
    operationType: "solid_of_revolution",
    category: "form",
    componentId: "comp_a",
    patternOrigin: null,
    engineeringPurpose: "Test operation",
    engineeringIdentity: null,
    lifecycleState: "PLANNED",
    requires: [],
    modifies: null,
    composedOf: [],
    parameterRefs: {},
    intent: null,
    assemblyRefs: [],
    manufacturingNote: null,
    validationClass: [],
    ...overrides,
  };
}

function makeMeta(overrides: Partial<EOGMetadata> = {}): EOGMetadata {
  return {
    schemaVersion: "2.0.0",
    pipelineVersion: "0.3.0",
    generatedAt: "2026-07-01T00:00:00.000Z",
    productCategory: "plastic_consumer_housing",
    componentCount: 1,
    featureCount: 0,
    operationCount: 1,
    ...overrides,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// createGraph
// ─────────────────────────────────────────────────────────────────────────────

describe("createGraph", () => {
  it("creates an empty graph", () => {
    const meta = makeMeta({ componentCount: 0, operationCount: 0 });
    const graph = createGraph([], [], [], meta);
    expect(Object.keys(graph.nodes)).toHaveLength(0);
    expect(graph.edges).toHaveLength(0);
    expect(graph.roots).toHaveLength(0);
    expect(graph.groups).toHaveLength(0);
    expect(Object.keys(graph.groupIndex)).toHaveLength(0);
  });

  it("creates a graph with a single node", () => {
    const op = makeOp();
    const meta = makeMeta();
    const graph = createGraph([op], [], ["op_1"], meta);
    expect(Object.keys(graph.nodes)).toHaveLength(1);
    expect(graph.nodes["op_1"]).toBeDefined();
    expect(graph.nodes["op_1"].operationType).toBe("solid_of_revolution");
    expect(graph.roots).toContain("op_1");
  });

  it("builds componentIndex correctly", () => {
    const op1 = makeOp({ operationId: "op_1", componentId: "comp_a" });
    const op2 = makeOp({ operationId: "op_2", componentId: "comp_a" });
    const op3 = makeOp({ operationId: "op_3", componentId: "comp_b" });
    const graph = createGraph([op1, op2, op3], [], ["op_1", "op_3"], makeMeta());
    expect(graph.componentIndex["comp_a"]).toHaveLength(2);
    expect(graph.componentIndex["comp_a"]).toContain("op_1");
    expect(graph.componentIndex["comp_a"]).toContain("op_2");
    expect(graph.componentIndex["comp_b"]).toHaveLength(1);
    expect(graph.componentIndex["comp_b"]).toContain("op_3");
  });

  it("includes edges in graph", () => {
    const op1 = makeOp({ operationId: "op_1" });
    const op2 = makeOp({ operationId: "op_2" });
    const edge: OperationEdge = { from: "op_2", to: "op_1", type: "REQUIRES" };
    const graph = createGraph([op1, op2], [edge], ["op_1"], makeMeta());
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0].type).toBe("REQUIRES");
  });

  it("defaults to empty groups when groups argument is omitted", () => {
    const graph = createGraph([], [], [], makeMeta());
    expect(graph.groups).toHaveLength(0);
    expect(Object.keys(graph.groupIndex)).toHaveLength(0);
  });

  it("accepts and indexes groups", () => {
    const op1 = makeOp({ operationId: "op_1" });
    const group: OperationGroup = {
      groupId: "grp_1",
      groupType: "COMPONENT",
      label: "Component A",
      memberOperationIds: ["op_1"],
      parentGroupId: null,
    };
    const graph = createGraph([op1], [], ["op_1"], makeMeta(), [group]);
    expect(graph.groups).toHaveLength(1);
    expect(graph.groupIndex["grp_1"]).toBeDefined();
    expect(graph.groupIndex["grp_1"].label).toBe("Component A");
  });

  it("freezes the graph object", () => {
    const graph = createGraph([], [], [], makeMeta());
    expect(Object.isFrozen(graph)).toBe(true);
    expect(Object.isFrozen(graph.nodes)).toBe(true);
    expect(Object.isFrozen(graph.edges)).toBe(true);
    expect(Object.isFrozen(graph.metadata)).toBe(true);
  });

  it("preserves metadata schemaVersion and pipelineVersion", () => {
    const meta = makeMeta({ schemaVersion: "3.1.0", pipelineVersion: "1.4.2" });
    const graph = createGraph([], [], [], meta);
    expect(graph.metadata.schemaVersion).toBe("3.1.0");
    expect(graph.metadata.pipelineVersion).toBe("1.4.2");
  });

  it("preserves assemblyRefs array on nodes", () => {
    const op = makeOp({
      operationId: "bolt_circle_1",
      assemblyRefs: [
        { hintId: "h1", type: "BOLTED_TO", primaryComponent: "a", secondaryComponent: "b" },
      ],
    });
    const graph = createGraph([op], [], ["bolt_circle_1"], makeMeta());
    expect(graph.nodes["bolt_circle_1"].assemblyRefs).toHaveLength(1);
    expect(graph.nodes["bolt_circle_1"].assemblyRefs[0].type).toBe("BOLTED_TO");
  });

  it("supports multiple assemblyRefs on a single node", () => {
    const op = makeOp({
      operationId: "three_way",
      assemblyRefs: [
        { hintId: "h1", type: "BOLTED_TO", primaryComponent: "a", secondaryComponent: "b" },
        { hintId: "h2", type: "BOLTED_TO", primaryComponent: "a", secondaryComponent: "c" },
      ],
    });
    const graph = createGraph([op], [], ["three_way"], makeMeta());
    expect(graph.nodes["three_way"].assemblyRefs).toHaveLength(2);
    expect(graph.nodes["three_way"].assemblyRefs[1].secondaryComponent).toBe("c");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// serializeGraph / deserializeGraph round-trip
// ─────────────────────────────────────────────────────────────────────────────

describe("serializeGraph and deserializeGraph", () => {
  it("round-trips an empty graph", () => {
    const graph = createGraph([], [], [], makeMeta({ componentCount: 0, operationCount: 0 }));
    const json = serializeGraph(graph);
    const result = deserializeGraph(json);
    expect(result).not.toBeNull();
    expect(Object.keys(result!.nodes)).toHaveLength(0);
    expect(result!.edges).toHaveLength(0);
  });

  it("round-trips a graph with nodes, edges, and groups", () => {
    const op1 = makeOp({ operationId: "op_1", componentId: "comp_a" });
    const op2 = makeOp({
      operationId: "op_2",
      componentId: "comp_a",
      operationType: "shell",
      category: "void",
      requires: ["op_1"],
      modifies: "op_1",
    });
    const edge: OperationEdge = { from: "op_2", to: "op_1", type: "MODIFIES" };
    const group: OperationGroup = {
      groupId: "grp_1",
      groupType: "COMPONENT",
      label: "Comp A",
      memberOperationIds: ["op_1", "op_2"],
      parentGroupId: null,
    };
    const graph = createGraph([op1, op2], [edge], ["op_1"], makeMeta(), [group]);
    const json = serializeGraph(graph);
    const result = deserializeGraph(json);
    expect(result).not.toBeNull();
    expect(result!.nodes["op_2"].operationType).toBe("shell");
    expect(result!.edges[0].type).toBe("MODIFIES");
    expect(result!.groups[0].groupId).toBe("grp_1");
  });

  it("preserves schemaVersion and pipelineVersion through round-trip", () => {
    const graph = createGraph([], [], [], makeMeta({ schemaVersion: "2.0.0", pipelineVersion: "0.3.0" }));
    const result = deserializeGraph(serializeGraph(graph));
    expect(result!.metadata.schemaVersion).toBe("2.0.0");
    expect(result!.metadata.pipelineVersion).toBe("0.3.0");
  });

  it("preserves assemblyRefs through round-trip", () => {
    const op = makeOp({
      operationId: "bolt_circle_1",
      assemblyRefs: [
        { hintId: "h1", type: "BOLTED_TO", primaryComponent: "a", secondaryComponent: "b" },
      ],
    });
    const graph = createGraph([op], [], ["bolt_circle_1"], makeMeta());
    const result = deserializeGraph(serializeGraph(graph));
    expect(result).not.toBeNull();
    expect(result!.nodes["bolt_circle_1"].assemblyRefs).toHaveLength(1);
    expect(result!.nodes["bolt_circle_1"].assemblyRefs[0].type).toBe("BOLTED_TO");
  });

  it("returns null for invalid JSON", () => {
    expect(deserializeGraph("{not json")).toBeNull();
  });

  it("returns null for null JSON", () => {
    expect(deserializeGraph("null")).toBeNull();
  });

  it("returns null for JSON with missing nodes field", () => {
    const json = JSON.stringify({
      edges: [],
      roots: [],
      componentIndex: {},
      groups: [],
      groupIndex: {},
      metadata: {
        schemaVersion: "2.0.0",
        pipelineVersion: "0.3.0",
        generatedAt: "2026-07-01T00:00:00.000Z",
        productCategory: "generic",
        componentCount: 0,
        featureCount: 0,
        operationCount: 0,
      },
    });
    expect(deserializeGraph(json)).toBeNull();
  });

  it("returns null for JSON with legacy version/plannerVersion metadata field names", () => {
    const json = JSON.stringify({
      nodes: {},
      edges: [],
      roots: [],
      componentIndex: {},
      groups: [],
      groupIndex: {},
      metadata: {
        version: "1.0.0",
        plannerVersion: "0.2.0",
        generatedAt: "2026-07-01T00:00:00.000Z",
        productCategory: "generic",
        componentCount: 0,
        featureCount: 0,
        operationCount: 0,
      },
    });
    expect(deserializeGraph(json)).toBeNull();
  });

  it("returns null for JSON with invalid operation (missing operationId)", () => {
    const json = JSON.stringify({
      nodes: {
        op_1: {
          operationType: "solid_of_revolution",
          category: "form",
          componentId: "comp_a",
          patternOrigin: null,
          engineeringPurpose: "Test",
          engineeringIdentity: null,
          lifecycleState: "PLANNED",
          requires: [],
          modifies: null,
          composedOf: [],
          parameterRefs: {},
          intent: null,
          assemblyRefs: [],
          manufacturingNote: null,
          validationClass: [],
        },
      },
      edges: [],
      roots: [],
      componentIndex: {},
      groups: [],
      groupIndex: {},
      metadata: {
        schemaVersion: "2.0.0",
        pipelineVersion: "0.3.0",
        generatedAt: "2026-07-01T00:00:00.000Z",
        productCategory: "generic",
        componentCount: 0,
        featureCount: 0,
        operationCount: 0,
      },
    });
    expect(deserializeGraph(json)).toBeNull();
  });

  it("returns null for JSON with operation having assemblyRef (singular, legacy) instead of assemblyRefs", () => {
    const json = JSON.stringify({
      nodes: {
        op_1: {
          operationId: "op_1",
          operationType: "solid_of_revolution",
          category: "form",
          componentId: "comp_a",
          patternOrigin: null,
          engineeringPurpose: "Test",
          engineeringIdentity: null,
          lifecycleState: "PLANNED",
          requires: [],
          modifies: null,
          composedOf: [],
          parameterRefs: {},
          intent: null,
          assemblyRef: null, // legacy field — should fail
          manufacturingNote: null,
          validationClass: [],
        },
      },
      edges: [],
      roots: [],
      componentIndex: {},
      groups: [],
      groupIndex: {},
      metadata: {
        schemaVersion: "2.0.0",
        pipelineVersion: "0.3.0",
        generatedAt: "2026-07-01T00:00:00.000Z",
        productCategory: "generic",
        componentCount: 0,
        featureCount: 0,
        operationCount: 0,
      },
    });
    expect(deserializeGraph(json)).toBeNull();
  });

  it("returns null for JSON with invalid parameterRef (missing literal field)", () => {
    const json = JSON.stringify({
      nodes: {
        op_1: {
          operationId: "op_1",
          operationType: "solid_of_revolution",
          category: "form",
          componentId: "comp_a",
          patternOrigin: null,
          engineeringPurpose: "Test",
          engineeringIdentity: null,
          lifecycleState: "PLANNED",
          requires: [],
          modifies: null,
          composedOf: [],
          parameterRefs: {
            bad: { source: "Literal", unit: "mm" }, // missing literal
          },
          intent: null,
          assemblyRefs: [],
          manufacturingNote: null,
          validationClass: [],
        },
      },
      edges: [],
      roots: [],
      componentIndex: {},
      groups: [],
      groupIndex: {},
      metadata: {
        schemaVersion: "2.0.0",
        pipelineVersion: "0.3.0",
        generatedAt: "2026-07-01T00:00:00.000Z",
        productCategory: "generic",
        componentCount: 0,
        featureCount: 0,
        operationCount: 0,
      },
    });
    expect(deserializeGraph(json)).toBeNull();
  });

  it("returns null for JSON with invalid parameterRef (unknown source)", () => {
    const json = JSON.stringify({
      nodes: {
        op_1: {
          operationId: "op_1",
          operationType: "solid_of_revolution",
          category: "form",
          componentId: "comp_a",
          patternOrigin: null,
          engineeringPurpose: "Test",
          engineeringIdentity: null,
          lifecycleState: "PLANNED",
          requires: [],
          modifies: null,
          composedOf: [],
          parameterRefs: {
            bad: { source: "UnknownSource", key: "something" },
          },
          intent: null,
          assemblyRefs: [],
          manufacturingNote: null,
          validationClass: [],
        },
      },
      edges: [],
      roots: [],
      componentIndex: {},
      groups: [],
      groupIndex: {},
      metadata: {
        schemaVersion: "2.0.0",
        pipelineVersion: "0.3.0",
        generatedAt: "2026-07-01T00:00:00.000Z",
        productCategory: "generic",
        componentCount: 0,
        featureCount: 0,
        operationCount: 0,
      },
    });
    expect(deserializeGraph(json)).toBeNull();
  });

  it("accepts Computed parameterRef with null unit in JSON", () => {
    const json = JSON.stringify({
      nodes: {
        op_1: {
          operationId: "op_1",
          operationType: "solid_of_revolution",
          category: "form",
          componentId: "comp_a",
          patternOrigin: null,
          engineeringPurpose: "Test",
          engineeringIdentity: null,
          lifecycleState: "PLANNED",
          requires: [],
          modifies: null,
          composedOf: [],
          parameterRefs: {
            diam: { source: "Computed", expression: "bore * 0.5", unit: null },
          },
          intent: null,
          assemblyRefs: [],
          manufacturingNote: null,
          validationClass: [],
        },
      },
      edges: [],
      roots: ["op_1"],
      componentIndex: {},
      groups: [],
      groupIndex: {},
      metadata: {
        schemaVersion: "2.0.0",
        pipelineVersion: "0.3.0",
        generatedAt: "2026-07-01T00:00:00.000Z",
        productCategory: "generic",
        componentCount: 1,
        featureCount: 0,
        operationCount: 1,
      },
    });
    const result = deserializeGraph(json);
    expect(result).not.toBeNull();
    const ref = result!.nodes["op_1"].parameterRefs["diam"];
    if (ref.source === "Computed") {
      expect(ref.expression).toBe("bore * 0.5");
      expect(ref.unit).toBeNull();
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// getOperation
// ─────────────────────────────────────────────────────────────────────────────

describe("getOperation", () => {
  it("returns the operation for a known id", () => {
    const op = makeOp({ operationId: "op_x" });
    const graph = createGraph([op], [], ["op_x"], makeMeta());
    const found = getOperation(graph, "op_x");
    expect(found).toBeDefined();
    expect(found!.operationId).toBe("op_x");
  });

  it("returns undefined for an unknown id", () => {
    const graph = createGraph([], [], [], makeMeta({ componentCount: 0, operationCount: 0 }));
    expect(getOperation(graph, "no_such_op")).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// getOperationsByComponent
// ─────────────────────────────────────────────────────────────────────────────

describe("getOperationsByComponent", () => {
  it("returns all operations for a known componentId", () => {
    const op1 = makeOp({ operationId: "op_1", componentId: "motor" });
    const op2 = makeOp({ operationId: "op_2", componentId: "motor", operationType: "bore", category: "void" });
    const op3 = makeOp({ operationId: "op_3", componentId: "gearbox" });
    const graph = createGraph([op1, op2, op3], [], ["op_1", "op_3"], makeMeta());
    const motor = getOperationsByComponent(graph, "motor");
    expect(motor).toHaveLength(2);
    const ids = motor.map((o) => o.operationId);
    expect(ids).toContain("op_1");
    expect(ids).toContain("op_2");
  });

  it("returns empty array for an unknown componentId", () => {
    const graph = createGraph([], [], [], makeMeta({ componentCount: 0, operationCount: 0 }));
    expect(getOperationsByComponent(graph, "no_such")).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// getEdgesFrom / getEdgesTo
// ─────────────────────────────────────────────────────────────────────────────

describe("getEdgesFrom", () => {
  it("returns edges originating from a node", () => {
    const e1: OperationEdge = { from: "op_2", to: "op_1", type: "MODIFIES" };
    const e2: OperationEdge = { from: "op_2", to: "op_1", type: "REQUIRES" };
    const e3: OperationEdge = { from: "op_3", to: "op_1", type: "REQUIRES" };
    const op1 = makeOp({ operationId: "op_1" });
    const op2 = makeOp({ operationId: "op_2" });
    const op3 = makeOp({ operationId: "op_3" });
    const graph = createGraph([op1, op2, op3], [e1, e2, e3], ["op_1"], makeMeta());
    const from2 = getEdgesFrom(graph, "op_2");
    expect(from2).toHaveLength(2);
    const types = from2.map((e) => e.type);
    expect(types).toContain("MODIFIES");
    expect(types).toContain("REQUIRES");
  });

  it("returns empty array when no edges originate from node", () => {
    const op = makeOp({ operationId: "op_1" });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    expect(getEdgesFrom(graph, "op_1")).toHaveLength(0);
  });
});

describe("getEdgesTo", () => {
  it("returns edges pointing to a node", () => {
    const e1: OperationEdge = { from: "op_2", to: "op_1", type: "MODIFIES" };
    const e2: OperationEdge = { from: "op_3", to: "op_1", type: "REQUIRES" };
    const op1 = makeOp({ operationId: "op_1" });
    const op2 = makeOp({ operationId: "op_2" });
    const op3 = makeOp({ operationId: "op_3" });
    const graph = createGraph([op1, op2, op3], [e1, e2], ["op_1"], makeMeta());
    const to1 = getEdgesTo(graph, "op_1");
    expect(to1).toHaveLength(2);
    const froms = to1.map((e) => e.from);
    expect(froms).toContain("op_2");
    expect(froms).toContain("op_3");
  });

  it("returns empty array when no edges point to node", () => {
    const op = makeOp({ operationId: "op_1" });
    const graph = createGraph([op], [], ["op_1"], makeMeta());
    expect(getEdgesTo(graph, "op_1")).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// getGroup / getGroupsByType
// ─────────────────────────────────────────────────────────────────────────────

describe("getGroup", () => {
  it("returns a group by id", () => {
    const group: OperationGroup = {
      groupId: "grp_motor",
      groupType: "COMPONENT",
      label: "Motor",
      memberOperationIds: [],
      parentGroupId: null,
    };
    const graph = createGraph([], [], [], makeMeta({ componentCount: 0, operationCount: 0 }), [group]);
    const found = getGroup(graph, "grp_motor");
    expect(found).toBeDefined();
    expect(found!.label).toBe("Motor");
  });

  it("returns undefined for unknown group id", () => {
    const graph = createGraph([], [], [], makeMeta({ componentCount: 0, operationCount: 0 }));
    expect(getGroup(graph, "grp_no_such")).toBeUndefined();
  });
});

describe("getGroupsByType", () => {
  it("returns all groups of a given type", () => {
    const grp1: OperationGroup = {
      groupId: "grp_1",
      groupType: "COMPONENT",
      label: "A",
      memberOperationIds: [],
      parentGroupId: null,
    };
    const grp2: OperationGroup = {
      groupId: "grp_2",
      groupType: "COMPONENT",
      label: "B",
      memberOperationIds: [],
      parentGroupId: null,
    };
    const grp3: OperationGroup = {
      groupId: "grp_3",
      groupType: "ASSEMBLY",
      label: "Top",
      memberOperationIds: [],
      parentGroupId: null,
    };
    const graph = createGraph(
      [],
      [],
      [],
      makeMeta({ componentCount: 0, operationCount: 0 }),
      [grp1, grp2, grp3]
    );
    const components = getGroupsByType(graph, "COMPONENT");
    expect(components).toHaveLength(2);
    const assemblies = getGroupsByType(graph, "ASSEMBLY");
    expect(assemblies).toHaveLength(1);
    expect(assemblies[0].groupId).toBe("grp_3");
  });

  it("returns empty array when no groups of that type exist", () => {
    const graph = createGraph([], [], [], makeMeta({ componentCount: 0, operationCount: 0 }));
    expect(getGroupsByType(graph, "MODULE")).toHaveLength(0);
  });
});
