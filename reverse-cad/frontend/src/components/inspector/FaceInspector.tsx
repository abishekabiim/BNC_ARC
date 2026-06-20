import type { FaceRecord, BodyRecord, SurfaceType } from "../../cad/topology/types";
import {
  fmtMm, fmtMm2, fmtMm3, fmtVec3, fmtDeg, fmtBBoxRows,
} from "../../cad/topology/format";
import { PropertyRow, SectionHead } from "./PropertyRow";

const BADGE_CLASS: Record<SurfaceType, string> = {
  plane:    "insp-badge-plane",
  cylinder: "insp-badge-cylinder",
  cone:     "insp-badge-cone",
  sphere:   "insp-badge-sphere",
  torus:    "insp-badge-torus",
  bspline:  "insp-badge-bspline",
  other:    "insp-badge-other",
};

const SURFACE_LABEL: Record<SurfaceType, string> = {
  plane:    "Plane",
  cylinder: "Cylinder",
  cone:     "Cone",
  sphere:   "Sphere",
  torus:    "Torus",
  bspline:  "B-Spline",
  other:    "Other",
};

interface Props {
  face: FaceRecord;
  body: BodyRecord | null;
}

export function FaceInspector({ face, body }: Props) {
  const bboxRows = fmtBBoxRows(face.bbox);

  return (
    <div className="insp-content">
      {/* ── Identity ───────────────────────────────────────────── */}
      <SectionHead title="FACE" />

      <div className="insp-row">
        <span className="insp-label">Face ID</span>
        <span className="insp-value insp-mono">#{face.ordinal}</span>
      </div>

      <div className="insp-row">
        <span className="insp-label">Surface Type</span>
        <span className={`insp-badge ${BADGE_CLASS[face.surfaceType]}`}>
          {SURFACE_LABEL[face.surfaceType]}
        </span>
      </div>

      {/* ── Geometry ───────────────────────────────────────────── */}
      <SectionHead title="GEOMETRY" />

      <PropertyRow label="Area"   value={fmtMm2(face.area)} />
      <PropertyRow label="Center" value={fmtVec3(face.centroid)} mono />

      <div className="insp-row insp-bbox-row">
        <span className="insp-label">Bounding Box</span>
        <span className="insp-value insp-mono insp-bbox-val">
          {bboxRows.map((r, i) => <span key={i}>{r}</span>)}
        </span>
      </div>

      {/* ── Type-specific params ───────────────────────────────── */}
      {face.surfaceType === "plane" && face.surfaceParams?.type === "plane" && (
        <>
          <SectionHead title="PLANE" />
          <PropertyRow label="Normal" value={fmtVec3(face.surfaceParams.normal)} mono />
          {/* UV parameter span, not feature dimensions. */}
          <PropertyRow
            label="U Span"
            value={fmtMm(Math.abs(face.uvBounds.uMax - face.uvBounds.uMin))}
          />
          <PropertyRow
            label="V Span"
            value={fmtMm(Math.abs(face.uvBounds.vMax - face.uvBounds.vMin))}
          />
        </>
      )}

      {face.surfaceType === "cylinder" && face.surfaceParams?.type === "cylinder" && (
        <>
          <SectionHead title="CYLINDER" />
          <PropertyRow label="Radius"   value={fmtMm(face.surfaceParams.radius)} />
          <PropertyRow label="Diameter" value={fmtMm(face.surfaceParams.radius * 2)} />
          <PropertyRow
            label="Height"
            value={fmtMm(Math.abs(face.uvBounds.vMax - face.uvBounds.vMin))}
          />
          <PropertyRow
            label="Axis Direction"
            value={fmtVec3(face.surfaceParams.axis)}
            mono
          />
        </>
      )}

      {face.surfaceType === "cone" && face.surfaceParams?.type === "cone" && (
        <>
          <SectionHead title="CONE" />
          <PropertyRow label="Base Radius" value={fmtMm(face.surfaceParams.baseRadius)} />
          <PropertyRow label="Top Radius"  value={fmtMm(face.surfaceParams.topRadius)} />
          <PropertyRow label="Half Angle"  value={fmtDeg(Math.abs(face.surfaceParams.semiAngle))} />
          <PropertyRow
            label="Axis Direction"
            value={fmtVec3(face.surfaceParams.axis)}
            mono
          />
        </>
      )}

      {face.surfaceType === "sphere" && face.surfaceParams?.type === "sphere" && (
        <>
          <SectionHead title="SPHERE" />
          <PropertyRow label="Radius"   value={fmtMm(face.surfaceParams.radius)} />
          <PropertyRow label="Diameter" value={fmtMm(face.surfaceParams.radius * 2)} />
          <PropertyRow label="Center"   value={fmtVec3(face.surfaceParams.center)} mono />
        </>
      )}

      {face.surfaceType === "torus" && (
        <>
          <SectionHead title="TORUS" />
          <PropertyRow label="Params" value="—" dim />
        </>
      )}

      {/* ── Body summary ───────────────────────────────────────── */}
      {body && (
        <>
          <SectionHead title="BODY" />
          <PropertyRow label="Body ID"      value={`#${body.index}`} />
          <PropertyRow label="Volume"       value={fmtMm3(body.volume)} />
          <PropertyRow label="Surface Area" value={fmtMm2(body.surfaceArea)} />
          <PropertyRow label="Faces"        value={String(body.faceCount)} />
          <PropertyRow label="Edges"        value={String(body.edgeCount)} />
          <PropertyRow label="Vertices"     value={String(body.vertexCount)} />
        </>
      )}
    </div>
  );
}
