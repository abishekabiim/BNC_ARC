import type { AABB, FaceRecord } from "../../domain/types/geometry.js";
import type { HealingReport, SourceUnit } from "../../domain/types/analysis.js";

/**
 * Kernel abstraction. Phase 1 ships an opencascade.js (WASM) implementation,
 * but services depend ONLY on this interface. A native OCCT N-API addon can be
 * dropped in later by implementing CadKernel — no service code changes.
 *
 * Lifetime contract: callers obtain a ParsedShape, use it, then MUST call
 * `dispose()` on it to release the underlying OCCT handles. The kernel also
 * exposes an internal arena so intermediate handles never leak.
 */
export interface CadKernel {
  /** Read + heal a STEP buffer into a single top-level shape. */
  importStep(buffer: Buffer, opts?: ImportOptions): Promise<ParsedShape>;
}

export interface ImportOptions {
  /** Run ShapeFix healing after read (default true). */
  heal?: boolean;
  /** Reject shapes whose face count exceeds this (defense-in-depth). */
  maxFaceCount?: number;
}

/**
 * A handle to an imported, healed OCCT solid plus enough metadata to drive
 * detection/classification without re-reading the file. Opaque to services.
 */
export interface ParsedShape {
  readonly declaredUnit: SourceUnit;
  readonly unitScaleToMm: number;
  readonly healing: HealingReport;

  /** Topology counts computed once at import. */
  counts(): { solids: number; shells: number; faces: number };

  /** Overall bounding box (mm). */
  boundingBox(): AABB;

  /** Total solid volume (mm³); 0 when no closed solids. */
  volume(): number;

  /**
   * Iterate faces, invoking `visit` with a per-face accessor. The accessor is
   * only valid inside the callback (handles are arena-scoped and freed after).
   */
  forEachFace(visit: (face: FaceAccessor, index: number) => void): void;

  /** Release every OCCT handle held by this shape. Idempotent. */
  dispose(): void;
}

/**
 * Read-only view of a single OCCT face, exposing exactly the queries the
 * classification service needs. Implemented over BRepAdaptor_Surface etc.
 */
export interface FaceAccessor {
  classify(): FaceRecord;
}
