export type OperationId = string;
export type ComponentId = string;
export type PatternName = string;
export type GroupId = string;

// ─────────────────────────────────────────────────────────────────────────────
// Core operation vocabulary
// ─────────────────────────────────────────────────────────────────────────────

export const OPERATION_CATEGORIES = [
  "form",
  "void",
  "structural",
  "fastening",
  "kinematic",
  "thermal",
  "interface",
  "seal",
  "tolerance",
  "appearance",
  "ergonomic",
  "pattern",
] as const;
export type OperationCategory = (typeof OPERATION_CATEGORIES)[number];

export const CORE_OPERATION_TYPES = [
  // form (6)
  "solid_of_revolution",
  "solid_of_extrusion",
  "tubular_section",
  "solid_of_sweep",
  "solid_of_loft",
  "compound_solid",
  // void (8)
  "shell",
  "pocket",
  "bore",
  "counter_bore",
  "counter_sink",
  "slot",
  "channel",
  "cut_through",
  // structural (6)
  "rib",
  "gusset",
  "web_fill",
  "thickness_transition",
  "fillet_array",
  "chamfer_edge",
  // fastening (8)
  "boss",
  "screw_hole",
  "tap_hole",
  "bolt_circle",
  "snap_fit",
  "press_hole",
  "heatsert_boss",
  "pin_hole",
  // kinematic (6)
  "bearing_seat",
  "keyway_slot",
  "slide_bore",
  "spline_interface",
  "oil_seal_groove",
  "thrust_face",
  // thermal (7)
  "cooling_fin",
  "heat_sink",
  "vent_slot",
  "oring_groove",
  "gasket_face",
  "cooling_jacket",
  "thermal_pad",
  // interface (6)
  "mounting_flange",
  "connector_cutout",
  "pcb_mount",
  "cable_entry",
  "spigot",
  "access_door",
  // seal (3)
  "seal_lip",
  "labyrinth_seal",
  "weld_prep",
  // tolerance (5)
  "precision_bore",
  "datum_face",
  "locating_pin",
  "locating_hole",
  "fit_surface",
  // appearance (5)
  "grip_texture",
  "label_recess",
  "logo_recess",
  "surface_finish",
  "edge_break",
  // ergonomic (3)
  "grip_profile",
  "trigger_cutout",
  "hand_recess",
  // pattern (4)
  "linear_array",
  "radial_array",
  "mirror_set",
  "grid_array",
] as const;
export type CoreOperationTypeName = (typeof CORE_OPERATION_TYPES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// Lifecycle state vocabulary
// ─────────────────────────────────────────────────────────────────────────────

export const OPERATION_LIFECYCLE_STATES = [
  "PLANNED",
  "EXPANDED",
  "READY",
  "VALIDATED",
  "FAILED",
  "REPAIRED",
] as const;
export type OperationLifecycleState = (typeof OPERATION_LIFECYCLE_STATES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// Engineering identity vocabulary
// ─────────────────────────────────────────────────────────────────────────────

export const ENGINEERING_IDENTITIES = [
  // drive train (5)
  "motor_bore",
  "shaft_bore",
  "output_bore",
  "pinion_bore",
  "worm_bore",
  // fastening (6)
  "mounting_boss",
  "snap_fit_hook",
  "snap_fit_ledge",
  "press_fit_hub",
  "alignment_pin_feature",
  "alignment_socket_feature",
  // sealing (4)
  "oil_seal_feature",
  "gasket_seat",
  "oring_seat",
  "labyrinth_feature",
  // structural (4)
  "primary_shell",
  "reinforcement_rib",
  "gusset_web",
  "outer_form",
  // bearing (2)
  "radial_bearing_seat",
  "thrust_bearing_seat",
  // thermal (3)
  "heat_dissipation_fin",
  "cooling_channel_feature",
  "thermal_interface",
  // interface (4)
  "connector_port",
  "cable_port_feature",
  "sensor_mount_feature",
  "pcb_mount_feature",
  // pattern (3)
  "bolt_circle_set",
  "radial_rib_set",
  "snap_clip_set",
] as const;
export type EngineeringIdentity = (typeof ENGINEERING_IDENTITIES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// Group type vocabulary
// ─────────────────────────────────────────────────────────────────────────────

export const GROUP_TYPES = [
  "COMPONENT",
  "SUBASSEMBLY",
  "MODULE",
  "ASSEMBLY",
  "EXECUTION_GROUP",
] as const;
export type GroupType = (typeof GROUP_TYPES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// Engineering intent vocabularies
// ─────────────────────────────────────────────────────────────────────────────

export const SYMMETRY_TYPES = [
  "NONE",
  "AXIAL",
  "BILATERAL",
  "RADIAL",
  "SPHERICAL",
] as const;
export type SymmetryType = (typeof SYMMETRY_TYPES)[number];

export const LOAD_CASES = [
  "static",
  "axial",
  "radial",
  "torsional",
  "bending",
  "impact",
  "fatigue",
  "thermal",
  "pressure",
] as const;
export type LoadCase = (typeof LOAD_CASES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// Product category vocabulary
// ─────────────────────────────────────────────────────────────────────────────

export const PRODUCT_CATEGORIES = [
  "plastic_consumer_housing",
  "metal_enclosure",
  "electric_motor",
  "gearbox",
  "robot_arm_link",
  "robot_arm_joint",
  "robot_end_effector",
  "furniture_component",
  "industrial_machine_frame",
  "vehicle_bracket",
  "pcb_enclosure",
  "pump_housing",
  "valve_body",
  "heat_exchanger",
  "structural_bracket",
] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// Edge and validation vocabularies
// ─────────────────────────────────────────────────────────────────────────────

export const EDGE_TYPES = [
  "MODIFIES",
  "REQUIRES",
  "COMPOSES",
  "SYMMETRY_TWIN",
] as const;
export type EdgeType = (typeof EDGE_TYPES)[number];

export const VALIDATION_CLASSES = [
  "LOCAL",
  "GLOBAL",
  "MANUFACTURING",
  "ASSEMBLY",
] as const;
export type ValidationClass = (typeof VALIDATION_CLASSES)[number];

export const ASSEMBLY_REF_TYPES = [
  "BOLTED_TO",
  "PRESS_FIT",
  "SHRINK_FIT",
  "CONCENTRIC",
  "AXIS_ALIGNMENT",
  "STACKED",
  "WELDED_TO",
  "PIVOTS_ON",
] as const;
export type AssemblyRefType = (typeof ASSEMBLY_REF_TYPES)[number];

export const PARAMETER_SOURCES = [
  "DesignIntent",
  "FastenerLibrary",
  "BearingLibrary",
  "MaterialLibrary",
  "ToleranceLibrary",
  "ManufacturingLibrary",
  "GeometricVocabularyLibrary",
  "ComponentSpec",
  "Computed",
  "Literal",
] as const;
export type ParameterSource = (typeof PARAMETER_SOURCES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// Engineering units vocabulary
// ─────────────────────────────────────────────────────────────────────────────

export const ENGINEERING_UNITS = [
  // length
  "mm", "m", "cm", "inch",
  // angle
  "deg", "rad",
  // force
  "N", "kN",
  // torque
  "Nm", "Nmm",
  // mass
  "kg", "g",
  // pressure / stress
  "MPa", "GPa", "kPa", "Pa",
  // temperature
  "C", "K",
  // speed
  "rpm", "rad_s", "m_s",
  // dimensionless
  "ratio", "count", "none",
] as const;
export type EngineeringUnit = (typeof ENGINEERING_UNITS)[number];

// ─────────────────────────────────────────────────────────────────────────────
// ParameterRef — discriminated union keyed on source
// Library refs carry their own unit context; Literal and Computed refs require
// an explicit unit annotation (null = dimensionless / unspecified).
// ─────────────────────────────────────────────────────────────────────────────

export interface DesignIntentRef {
  readonly source: "DesignIntent";
  readonly field: string;
}

export interface FastenerLibraryRef {
  readonly source: "FastenerLibrary";
  readonly key: string;
  readonly standard?: string;
}

export interface BearingLibraryRef {
  readonly source: "BearingLibrary";
  readonly series: string;
}

export interface MaterialLibraryRef {
  readonly source: "MaterialLibrary";
  readonly key: string;
}

export interface ToleranceLibraryRef {
  readonly source: "ToleranceLibrary";
  readonly key: string;
  readonly standard?: string;
}

export interface ManufacturingLibraryRef {
  readonly source: "ManufacturingLibrary";
  readonly key: string;
}

export interface GeometricVocabularyLibraryRef {
  readonly source: "GeometricVocabularyLibrary";
  readonly key: string;
}

export interface ComponentSpecRef {
  readonly source: "ComponentSpec";
  readonly field: string;
}

export interface ComputedRef {
  readonly source: "Computed";
  readonly expression: string;
  readonly unit: EngineeringUnit | null;
  readonly expressionLanguage?: string;
}

export interface LiteralRef {
  readonly source: "Literal";
  readonly literal: number | string;
  readonly unit: EngineeringUnit | null;
}

export type ParameterRef =
  | DesignIntentRef
  | FastenerLibraryRef
  | BearingLibraryRef
  | MaterialLibraryRef
  | ToleranceLibraryRef
  | ManufacturingLibraryRef
  | GeometricVocabularyLibraryRef
  | ComponentSpecRef
  | ComputedRef
  | LiteralRef;

// ─────────────────────────────────────────────────────────────────────────────
// AssemblyRef — cross-component dependency annotation
// ─────────────────────────────────────────────────────────────────────────────

export interface AssemblyRef {
  readonly hintId: string;
  readonly type: AssemblyRefType;
  readonly primaryComponent: ComponentId;
  readonly secondaryComponent: ComponentId;
}

// ─────────────────────────────────────────────────────────────────────────────
// OperationIntent — engineering payload (kernel-independent)
// ─────────────────────────────────────────────────────────────────────────────

export interface OperationIntent {
  readonly standards: ReadonlyArray<string>;
  readonly loadCases: ReadonlyArray<LoadCase>;
  readonly symmetry: SymmetryType;
  readonly fitClass: string | null;
  readonly quantity: number | null;
  readonly notes: ReadonlyArray<string>;
}

// ─────────────────────────────────────────────────────────────────────────────
// OperationGroup — hierarchical grouping of operations
// ─────────────────────────────────────────────────────────────────────────────

export interface OperationGroup {
  readonly groupId: GroupId;
  readonly groupType: GroupType;
  readonly label: string;
  readonly memberOperationIds: ReadonlyArray<OperationId>;
  readonly parentGroupId: GroupId | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// EngineeringOperation — atomic immutable value object
// No geometry, no kernel, no CadQuery, no Python, no builder knowledge.
// ─────────────────────────────────────────────────────────────────────────────

export interface EngineeringOperation {
  readonly operationId: OperationId;
  readonly operationType: CoreOperationTypeName;
  readonly category: OperationCategory;
  readonly componentId: ComponentId;
  readonly patternOrigin: PatternName | null;
  readonly engineeringPurpose: string;
  readonly engineeringIdentity: EngineeringIdentity | null;
  readonly lifecycleState: OperationLifecycleState;
  readonly requires: ReadonlyArray<OperationId>;
  readonly modifies: OperationId | null;
  readonly composedOf: ReadonlyArray<OperationId>;
  readonly parameterRefs: Readonly<Record<string, ParameterRef>>;
  readonly intent: OperationIntent | null;
  readonly assemblyRefs: ReadonlyArray<AssemblyRef>;
  readonly manufacturingNote: string | null;
  readonly validationClass: ReadonlyArray<ValidationClass>;
}

// ─────────────────────────────────────────────────────────────────────────────
// OperationEdge — typed dependency between two operations
// ─────────────────────────────────────────────────────────────────────────────

export interface OperationEdge {
  readonly from: OperationId;
  readonly to: OperationId;
  readonly type: EdgeType;
}

// ─────────────────────────────────────────────────────────────────────────────
// EOGMetadata — provenance and graph statistics
// schemaVersion: bumped when the EOG contract changes.
// pipelineVersion: version of the planner/pipeline that produced this graph.
// productCategory is free-form; use PRODUCT_CATEGORIES for well-known values.
// ─────────────────────────────────────────────────────────────────────────────

export interface EOGMetadata {
  readonly schemaVersion: string;
  readonly pipelineVersion: string;
  readonly generatedAt: string;
  readonly productCategory: string;
  readonly componentCount: number;
  readonly featureCount: number;
  readonly operationCount: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// OperationGraph — the complete, immutable Engineering Operation Graph
// ─────────────────────────────────────────────────────────────────────────────

export interface OperationGraph {
  readonly nodes: Readonly<Record<OperationId, EngineeringOperation>>;
  readonly edges: ReadonlyArray<OperationEdge>;
  readonly roots: ReadonlyArray<OperationId>;
  readonly componentIndex: Readonly<Record<ComponentId, ReadonlyArray<OperationId>>>;
  readonly groups: ReadonlyArray<OperationGroup>;
  readonly groupIndex: Readonly<Record<GroupId, OperationGroup>>;
  readonly metadata: EOGMetadata;
}
