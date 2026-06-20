import type { BodyRecord } from "../../cad/topology/types";
import { fmtMm2, fmtMm3, fmtBBoxRows } from "../../cad/topology/format";
import { PropertyRow, SectionHead } from "./PropertyRow";

interface Props {
  body: BodyRecord;
}

export function BodyInspector({ body }: Props) {
  const bboxRows = fmtBBoxRows(body.bbox);

  return (
    <div className="insp-content">
      <SectionHead title="BODY" />

      <div className="insp-row">
        <span className="insp-label">Body ID</span>
        <span className="insp-value insp-mono">#{body.index}</span>
      </div>

      <SectionHead title="MASS PROPERTIES" />

      <PropertyRow label="Volume"       value={fmtMm3(body.volume)} />
      <PropertyRow label="Surface Area" value={fmtMm2(body.surfaceArea)} />

      <SectionHead title="BOUNDING BOX" />

      <div className="insp-row insp-bbox-row">
        <span className="insp-label" />
        <span className="insp-value insp-mono insp-bbox-val">
          {bboxRows.map((r, i) => <span key={i}>{r}</span>)}
        </span>
      </div>

      <SectionHead title="TOPOLOGY" />

      <PropertyRow label="Faces"    value={String(body.faceCount)} />
      <PropertyRow label="Edges"    value={String(body.edgeCount)} />
      <PropertyRow label="Vertices" value={String(body.vertexCount)} />
    </div>
  );
}
