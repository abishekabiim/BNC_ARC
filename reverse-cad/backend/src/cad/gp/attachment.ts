import type { CoreOperationTypeName } from "../eog/types";
import type { AttachmentHint } from "./types";

// Key format: "{operationType}:{prerequisiteOperationType}"
// Both sides must be valid CoreOperationTypeName values — compile-time enforced.
type AttachmentRuleKey = `${CoreOperationTypeName}:${CoreOperationTypeName}`;

const ATTACHMENT_RULES: Partial<Record<AttachmentRuleKey, AttachmentHint>> = {
  // oil_seal_groove lands on bearing seats or bores
  "oil_seal_groove:bearing_seat": {
    attachToFeature: "inner_bore",
    axis: "AXIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },
  "oil_seal_groove:bore": {
    attachToFeature: "inner_bore",
    axis: "AXIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },

  // bearing_seat lands on revolved solids or bosses
  "bearing_seat:solid_of_revolution": {
    attachToFeature: "inner_cylindrical",
    axis: "AXIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },
  "bearing_seat:boss": {
    attachToFeature: "boss_cylinder",
    axis: "AXIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },

  // shell wraps the outer body of a solid
  "shell:solid_of_revolution": {
    attachToFeature: "outer_body",
    axis: "NONE",
    relativeTo: "PREREQUISITE_CENTROID",
  },
  "shell:solid_of_extrusion": {
    attachToFeature: "outer_body",
    axis: "NONE",
    relativeTo: "PREREQUISITE_CENTROID",
  },

  // boss lands on a face of a solid
  "boss:solid_of_revolution": {
    attachToFeature: "face",
    axis: "AXIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },
  "boss:solid_of_extrusion": {
    attachToFeature: "face",
    axis: "AXIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },

  // tap_hole on a boss face
  "tap_hole:boss": {
    attachToFeature: "face",
    axis: "AXIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },

  // counterbore / countersink on an extruded face
  "counter_bore:solid_of_extrusion": {
    attachToFeature: "face",
    axis: "AXIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },
  "counter_sink:solid_of_extrusion": {
    attachToFeature: "face",
    axis: "AXIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },

  // keyway_slot on a revolving shaft
  "keyway_slot:solid_of_revolution": {
    attachToFeature: "shaft_surface",
    axis: "AXIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },

  // slot on extruded face
  "slot:solid_of_extrusion": {
    attachToFeature: "face",
    axis: "RADIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },

  // chamfer_edge / fillet_array on edges of any solid
  "chamfer_edge:boss": {
    attachToFeature: "edge",
    axis: "NONE",
    relativeTo: "PREREQUISITE_CENTROID",
  },
  "fillet_array:boss": {
    attachToFeature: "edge",
    axis: "NONE",
    relativeTo: "PREREQUISITE_CENTROID",
  },
  "chamfer_edge:solid_of_revolution": {
    attachToFeature: "edge",
    axis: "NONE",
    relativeTo: "PREREQUISITE_CENTROID",
  },
  "fillet_array:solid_of_revolution": {
    attachToFeature: "edge",
    axis: "NONE",
    relativeTo: "PREREQUISITE_CENTROID",
  },

  // pocket on extruded face
  "pocket:solid_of_extrusion": {
    attachToFeature: "flat_face",
    axis: "AXIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },

  // oring_groove around a revolved cylinder
  "oring_groove:solid_of_revolution": {
    attachToFeature: "cylindrical_surface",
    axis: "RADIAL",
    relativeTo: "PREREQUISITE_PRIMARY_AXIS",
  },
};

export function getAttachmentHint(
  operationType: string,
  prerequisiteOperationType: string
): AttachmentHint | null {
  const key = `${operationType}:${prerequisiteOperationType}` as AttachmentRuleKey;
  return ATTACHMENT_RULES[key] ?? null;
}
