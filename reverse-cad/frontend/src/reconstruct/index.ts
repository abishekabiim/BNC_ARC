/**
 * Phase 2 public API: STEP → Parametric Reconstruction.
 *
 * Usage (browser, after OCCT kernel is loaded):
 *   import { reconstruct } from "./reconstruct";
 *   const result = reconstruct(stepBytes, ocInstance);
 *   console.log(result.dsl);
 *
 * Pipeline:
 *   Uint8Array (STEP)
 *   → readStepBytes()       OCCT STEPControl_Reader → TopoDS_Shape
 *   → computeBoundingBox()  Bnd_Box → BoundBox
 *   → analyzeFaces()        TopExp_Explorer + BRepAdaptor_Surface → ClassifiedFace[]
 *   → detectFeatures()      ClassifiedFace[] + BoundBox → Feature[]
 *   → generateDsl()         Feature[] → string
 */
import type { OpenCascadeInstance } from "opencascade.js";
import type { ReconstructResult } from "./types";
import { readStepBytes }        from "./step-reader";
import { computeBoundingBox, analyzeFaces } from "./face-analyzer";
import { detectFeatures }       from "./feature-detector";
import { generateDsl }          from "./dsl-generator";

export type { ReconstructResult };

export function reconstruct(
  bytes: Uint8Array,
  oc: OpenCascadeInstance,
): ReconstructResult {
  // Import STEP
  const shape = readStepBytes(oc, bytes);

  // Geometric analysis
  const bbox  = computeBoundingBox(oc, shape);
  const faces = analyzeFaces(oc, shape);

  shape.delete();

  // Feature grouping
  const planeFaceCount  = faces.filter(f => f.surfaceClass === "plane").length;
  const cylFaceCount    = faces.filter(f => f.surfaceClass === "cylinder").length;
  const otherFaceCount  = faces.length - planeFaceCount - cylFaceCount;

  const { features, warnings } = detectFeatures(faces, bbox);

  // DSL generation
  const dsl = generateDsl(features);

  return {
    features,
    dsl,
    faceCount:     faces.length,
    planeFaceCount,
    cylFaceCount,
    otherFaceCount,
    boundingBox:   bbox,
    warnings,
  };
}
