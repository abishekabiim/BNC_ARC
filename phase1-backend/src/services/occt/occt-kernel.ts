import type { AABB, FaceRecord, SurfaceParams, SurfaceType, Vec3 } from "../../domain/types/geometry.js";
import type { HealingReport, SourceUnit } from "../../domain/types/analysis.js";
import { StepParseError, AnalysisLimitError } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";
import { getOcct, type OC } from "./occt-loader.js";
import { OcctScope } from "./occt-memory.js";
import type { CadKernel, FaceAccessor, ImportOptions, ParsedShape } from "./kernel.types.js";

/**
 * opencascade.js API note:
 * Generated bindings disambiguate C++ overloads with numeric suffixes
 * (e.g. `Bnd_Box_1`, `BRepAdaptor_Surface_2`, `TopExp_Explorer_2`). The exact
 * suffixes track the opencascade.js build/version. If a constructor is missing
 * at runtime, check the generated typings for the correct suffix — the shape of
 * this code does not change, only the numeric suffix might.
 */

export class OcctKernel implements CadKernel {
  async importStep(buffer: Buffer, opts: ImportOptions = {}): Promise<ParsedShape> {
    const heal = opts.heal ?? true;
    const oc = await getOcct();

    // Write the upload into the WASM in-memory FS under a unique path.
    const vpath = `/import-${Date.now()}-${Math.round(performance.now())}.step`;
    oc.FS.writeFile(vpath, new Uint8Array(buffer));

    const importScope = new OcctScope();
    try {
      const reader = importScope.track(new oc.STEPControl_Reader_1());
      const status = reader.ReadFile(vpath);

      // IFSelect_RetDone === success
      if (status !== oc.IFSelect_ReturnStatus.IFSelect_RetDone) {
        throw new StepParseError("STEP read failed", { status });
      }

      const progress = importScope.track(new oc.Message_ProgressRange_1());
      reader.TransferRoots(progress);

      if (reader.NbShapes() < 1) {
        throw new StepParseError("STEP file contained no transferable shapes");
      }

      // OneShape() returns the assembled compound of all roots.
      const rawShape = reader.OneShape();

      const declaredUnit = detectDeclaredUnit(oc);
      const unitScaleToMm = unitToMm(declaredUnit);

      const { shape, healing } = heal ? healShape(oc, rawShape) : passthrough(rawShape);

      const faceCount = countSubshapes(oc, shape, oc.TopAbs_ShapeEnum.TopAbs_FACE);
      if (opts.maxFaceCount && faceCount > opts.maxFaceCount) {
        throw new AnalysisLimitError(
          `Face count ${faceCount} exceeds limit ${opts.maxFaceCount}`,
          { faceCount, limit: opts.maxFaceCount },
        );
      }

      return new OcctParsedShape(oc, shape, { declaredUnit, unitScaleToMm, healing });
    } finally {
      // Free the reader/progress; the surviving `shape` is owned by ParsedShape.
      importScope.dispose();
      try {
        oc.FS.unlink(vpath);
      } catch {
        /* ignore */
      }
    }
  }
}

/* ----------------------------- ParsedShape impl ---------------------------- */

class OcctParsedShape implements ParsedShape {
  readonly declaredUnit: SourceUnit;
  readonly unitScaleToMm: number;
  readonly healing: HealingReport;
  private disposed = false;

  constructor(
    private readonly oc: OC,
    /** Top-level TopoDS_Shape; owned by this instance. */
    private readonly shape: any,
    meta: { declaredUnit: SourceUnit; unitScaleToMm: number; healing: HealingReport },
  ) {
    this.declaredUnit = meta.declaredUnit;
    this.unitScaleToMm = meta.unitScaleToMm;
    this.healing = meta.healing;
  }

  counts() {
    return {
      solids: countSubshapes(this.oc, this.shape, this.oc.TopAbs_ShapeEnum.TopAbs_SOLID),
      shells: countSubshapes(this.oc, this.shape, this.oc.TopAbs_ShapeEnum.TopAbs_SHELL),
      faces: countSubshapes(this.oc, this.shape, this.oc.TopAbs_ShapeEnum.TopAbs_FACE),
    };
  }

  boundingBox(): AABB {
    const oc = this.oc;
    const scope = new OcctScope();
    try {
      const box = scope.track(new oc.Bnd_Box_1());
      // useTriangulation=false → exact bbox from geometry.
      oc.BRepBndLib.Add(this.shape, box, false);
      const min = scope.track(box.CornerMin());
      const max = scope.track(box.CornerMax());
      return aabb(toVec3(min), toVec3(max));
    } finally {
      scope.dispose();
    }
  }

  volume(): number {
    const oc = this.oc;
    const scope = new OcctScope();
    try {
      const props = scope.track(new oc.GProp_GProps_1());
      // onlyClosed=true so open shells don't contribute a bogus volume.
      oc.BRepGProp.VolumeProperties_1(this.shape, props, true, false, false);
      return Math.abs(props.Mass());
    } finally {
      scope.dispose();
    }
  }

  forEachFace(visit: (face: FaceAccessor, index: number) => void): void {
    const oc = this.oc;
    const explorer = new oc.TopExp_Explorer_2(
      this.shape,
      oc.TopAbs_ShapeEnum.TopAbs_FACE,
      oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
    );
    let index = 0;
    try {
      for (; explorer.More(); explorer.Next()) {
        const faceShape = oc.TopoDS.Face_1(explorer.Current());
        const accessor = new OcctFaceAccessor(oc, faceShape, index);
        try {
          visit(accessor, index);
        } finally {
          accessor.dispose();
        }
        index++;
      }
    } finally {
      explorer.delete();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.shape.delete();
    } catch {
      /* ignore */
    }
  }
}

/* ----------------------------- FaceAccessor impl --------------------------- */

class OcctFaceAccessor implements FaceAccessor {
  private readonly scope = new OcctScope();

  constructor(
    private readonly oc: OC,
    private readonly face: any,
    private readonly id: number,
  ) {}

  classify(): FaceRecord {
    const oc = this.oc;
    const adaptor = this.scope.track(new oc.BRepAdaptor_Surface_2(this.face, true));
    const gType = adaptor.GetType();
    const surfaceType = mapSurfaceType(oc, gType);

    return {
      id: this.id,
      surfaceType,
      orientation:
        this.face.Orientation() === oc.TopAbs_Orientation.TopAbs_REVERSED ? "reversed" : "forward",
      area: this.faceArea(),
      bbox: this.faceBBox(),
      edgeCount: this.countEdges(),
      wireCount: this.countWires(),
      params: this.surfaceParams(adaptor, surfaceType),
      closed: { u: adaptor.IsUClosed(), v: adaptor.IsVClosed() },
    };
  }

  private faceArea(): number {
    const oc = this.oc;
    const props = this.scope.track(new oc.GProp_GProps_1());
    oc.BRepGProp.SurfaceProperties_1(this.face, props, false, false);
    return props.Mass();
  }

  private faceBBox(): AABB {
    const oc = this.oc;
    const box = this.scope.track(new oc.Bnd_Box_1());
    oc.BRepBndLib.Add(this.face, box, false);
    const min = this.scope.track(box.CornerMin());
    const max = this.scope.track(box.CornerMax());
    return aabb(toVec3(min), toVec3(max));
  }

  private countEdges(): number {
    return countSubshapes(this.oc, this.face, this.oc.TopAbs_ShapeEnum.TopAbs_EDGE);
  }

  private countWires(): number {
    return countSubshapes(this.oc, this.face, this.oc.TopAbs_ShapeEnum.TopAbs_WIRE);
  }

  private surfaceParams(adaptor: any, type: SurfaceType): SurfaceParams {
    const oc = this.oc;
    switch (type) {
      case "plane": {
        const pln = this.scope.track(adaptor.Plane());
        const ax = pln.Position();
        return { kind: "plane", origin: toVec3(ax.Location()), normal: toVec3(ax.Direction()) };
      }
      case "cylinder": {
        const cyl = this.scope.track(adaptor.Cylinder());
        const ax = cyl.Position();
        return {
          kind: "cylinder",
          origin: toVec3(ax.Location()),
          axis: toVec3(ax.Direction()),
          radius: cyl.Radius(),
        };
      }
      case "cone": {
        const cone = this.scope.track(adaptor.Cone());
        const ax = cone.Position();
        return {
          kind: "cone",
          apex: toVec3(cone.Apex()),
          axis: toVec3(ax.Direction()),
          refRadius: cone.RefRadius(),
          semiAngleRad: cone.SemiAngle(),
        };
      }
      case "sphere": {
        const sph = this.scope.track(adaptor.Sphere());
        return { kind: "sphere", center: toVec3(sph.Location()), radius: sph.Radius() };
      }
      case "torus": {
        const tor = this.scope.track(adaptor.Torus());
        const ax = tor.Position();
        return {
          kind: "torus",
          center: toVec3(ax.Location()),
          axis: toVec3(ax.Direction()),
          majorRadius: tor.MajorRadius(),
          minorRadius: tor.MinorRadius(),
        };
      }
      default:
        return { kind: "other", surfaceType: type };
    }
  }

  dispose(): void {
    this.scope.dispose();
  }
}

/* --------------------------------- helpers --------------------------------- */

function mapSurfaceType(oc: OC, g: any): SurfaceType {
  const T = oc.GeomAbs_SurfaceType;
  switch (g) {
    case T.GeomAbs_Plane:
      return "plane";
    case T.GeomAbs_Cylinder:
      return "cylinder";
    case T.GeomAbs_Cone:
      return "cone";
    case T.GeomAbs_Sphere:
      return "sphere";
    case T.GeomAbs_Torus:
      return "torus";
    case T.GeomAbs_BezierSurface:
      return "bezier";
    case T.GeomAbs_BSplineSurface:
      return "bspline";
    case T.GeomAbs_SurfaceOfRevolution:
      return "revolution";
    case T.GeomAbs_SurfaceOfExtrusion:
      return "extrusion";
    case T.GeomAbs_OffsetSurface:
      return "offset";
    default:
      return "other";
  }
}

function countSubshapes(oc: OC, shape: any, kind: any): number {
  const explorer = new oc.TopExp_Explorer_2(shape, kind, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  let n = 0;
  try {
    for (; explorer.More(); explorer.Next()) n++;
  } finally {
    explorer.delete();
  }
  return n;
}

function healShape(oc: OC, raw: any): { shape: any; healing: HealingReport } {
  const notes: string[] = [];
  const validBefore = isValid(oc, raw);
  if (!validBefore) notes.push("Shape reported invalid by BRepCheck on import.");

  const fixer = new oc.ShapeFix_Shape_2(raw);
  try {
    const progress = new oc.Message_ProgressRange_1();
    try {
      fixer.Perform(progress);
    } finally {
      progress.delete();
    }
    const fixed = fixer.Shape();
    notes.push("Ran ShapeFix_Shape (sew/orient/wire-order).");
    return {
      shape: fixed,
      healing: { validOnImport: validBefore, healed: true, notes },
    };
  } finally {
    fixer.delete();
  }
}

function passthrough(raw: any): { shape: any; healing: HealingReport } {
  return { shape: raw, healing: { validOnImport: true, healed: false, notes: ["Healing skipped."] } };
}

function isValid(oc: OC, shape: any): boolean {
  const analyzer = new oc.BRepCheck_Analyzer(shape, true, false);
  try {
    return analyzer.IsValid_2();
  } catch {
    return false;
  } finally {
    analyzer.delete();
  }
}

/**
 * Best-effort declared-unit detection. STEP unit context lives in the file's
 * representation contexts; opencascade.js exposes the configured read unit via
 * Interface_Static. Phase 1 reads OCCT's effective length unit and defaults to
 * mm. (A dedicated unit-context parse over the STEP model is a later refinement.)
 */
function detectDeclaredUnit(oc: OC): SourceUnit {
  try {
    const raw = oc.Interface_Static.CVal("xstep.cascade.unit");
    return normaliseUnit(typeof raw === "string" ? raw : "MM");
  } catch {
    return "mm";
  }
}

function normaliseUnit(v: string): SourceUnit {
  switch (v.trim().toUpperCase()) {
    case "MM":
      return "mm";
    case "CM":
      return "cm";
    case "M":
      return "m";
    case "INCH":
    case "IN":
      return "inch";
    case "FT":
    case "FOOT":
      return "foot";
    default:
      return "unknown";
  }
}

function unitToMm(u: SourceUnit): number {
  switch (u) {
    case "mm":
      return 1;
    case "cm":
      return 10;
    case "m":
      return 1000;
    case "inch":
      return 25.4;
    case "foot":
      return 304.8;
    default:
      return 1;
  }
}

function toVec3(p: any): Vec3 {
  return [p.X(), p.Y(), p.Z()];
}

function aabb(min: Vec3, max: Vec3): AABB {
  return {
    min,
    max,
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
  };
}

/** Singleton kernel for the process. */
export const occtKernel: CadKernel = new OcctKernel();

logger.debug("OcctKernel module loaded");
