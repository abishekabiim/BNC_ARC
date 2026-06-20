import type { EdgeRecord, CurveType } from "../../cad/topology/types";
import { fmtMm, fmtDeg, fmtBBoxRows } from "../../cad/topology/format";
import { PropertyRow, SectionHead } from "./PropertyRow";

const CURVE_LABEL: Record<CurveType, string> = {
  line:      "Line",
  circle:    "Circle / Arc",
  ellipse:   "Ellipse",
  hyperbola: "Hyperbola",
  parabola:  "Parabola",
  bspline:   "B-Spline",
  bezier:    "Bézier",
  other:     "Other",
};

const CONVEXITY_LABEL: Record<string, string> = {
  convex:  "Convex",
  concave: "Concave",
  smooth:  "Smooth (G1)",
  seam:    "Seam",
};

interface Props {
  edge: EdgeRecord;
}

export function EdgeInspector({ edge }: Props) {
  const isCircular = edge.curveType === "circle";
  const bboxRows   = fmtBBoxRows(edge.bbox);

  return (
    <div className="insp-content">
      {/* ── Identity ───────────────────────────────────────── */}
      <SectionHead title="EDGE" />

      <div className="insp-row">
        <span className="insp-label">Edge ID</span>
        <span className="insp-value insp-mono">#{edge.ordinal}</span>
      </div>

      <PropertyRow label="Curve Type" value={CURVE_LABEL[edge.curveType]} />
      <PropertyRow label="Length"     value={fmtMm(edge.length)} />

      {/* ── Circle / Arc params ────────────────────────────── */}
      {isCircular && edge.radius != null && (
        <>
          <SectionHead title="CIRCLE / ARC" />
          <PropertyRow label="Radius"   value={fmtMm(edge.radius)} />
          <PropertyRow label="Diameter" value={fmtMm(edge.radius * 2)} />
        </>
      )}

      {/* ── Topology ───────────────────────────────────────── */}
      <SectionHead title="TOPOLOGY" />

      <PropertyRow
        label="Adjacent Faces"
        value={
          edge.faceOrdinals.length === 0
            ? "—"
            : edge.faceOrdinals.map((n) => `#${n}`).join(", ")
        }
      />
      <PropertyRow label="Convexity" value={CONVEXITY_LABEL[edge.convexity] ?? edge.convexity} />

      {edge.convexity !== "seam" && edge.faceOrdinals.length === 2 && (
        <PropertyRow label="Dihedral Angle" value={fmtDeg(edge.dihedralAngle)} />
      )}

      <div className="insp-row">
        <span className="insp-label">Closed</span>
        <span className="insp-value">{edge.isClosed ? "Yes" : "No"}</span>
      </div>
      <div className="insp-row">
        <span className="insp-label">Seam</span>
        <span className="insp-value">{edge.isSeam ? "Yes" : "No"}</span>
      </div>
      <div className="insp-row">
        <span className="insp-label">Degenerate</span>
        <span className="insp-value">{edge.isDegenerate ? "Yes" : "No"}</span>
      </div>

      {/* ── Bounding box ───────────────────────────────────── */}
      <SectionHead title="GEOMETRY" />

      <div className="insp-row insp-bbox-row">
        <span className="insp-label">Bounding Box</span>
        <span className="insp-value insp-mono insp-bbox-val">
          {bboxRows.map((r, i) => <span key={i}>{r}</span>)}
        </span>
      </div>
    </div>
  );
}
