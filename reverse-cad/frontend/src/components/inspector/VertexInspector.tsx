import type { VertexRecord } from "../../cad/topology/types";
import { fmtMm } from "../../cad/topology/format";
import { PropertyRow, SectionHead } from "./PropertyRow";

interface Props {
  vertex: VertexRecord;
}

export function VertexInspector({ vertex }: Props) {
  return (
    <div className="insp-content">
      <SectionHead title="VERTEX" />

      <div className="insp-row">
        <span className="insp-label">Vertex ID</span>
        <span className="insp-value insp-mono">#{vertex.ordinal}</span>
      </div>

      <SectionHead title="POSITION" />

      <PropertyRow label="X" value={fmtMm(vertex.position.x, 3)} />
      <PropertyRow label="Y" value={fmtMm(vertex.position.y, 3)} />
      <PropertyRow label="Z" value={fmtMm(vertex.position.z, 3)} />

      <SectionHead title="TOPOLOGY" />

      <PropertyRow
        label="Connected Edges"
        value={
          vertex.edgeOrdinals.length === 0
            ? "—"
            : vertex.edgeOrdinals.map((n) => `#${n}`).join(", ")
        }
      />
    </div>
  );
}
