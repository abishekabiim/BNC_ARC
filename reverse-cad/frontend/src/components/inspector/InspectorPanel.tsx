import type { ReactNode } from "react";
import { useTopoContext } from "../../store/TopoContext";
import { useSelectionContext } from "../../store/SelectionContext";
import { isStale } from "../../cad/topology/picker";
import { FaceInspector }   from "./FaceInspector";
import { EdgeInspector }   from "./EdgeInspector";
import { VertexInspector } from "./VertexInspector";

export function InspectorPanel() {
  const { topologyMap }            = useTopoContext();
  const { selected, setSelected }  = useSelectionContext();

  if (!selected || !topologyMap || isStale(selected, topologyMap)) return null;

  let content: ReactNode = null;

  if (selected.kind === "face") {
    const face = topologyMap.faces[selected.ordinal];
    const body = topologyMap.bodies[face?.bodyIndex ?? 0] ?? null;
    if (!face) return null;
    content = <FaceInspector face={face} body={body} />;
  } else if (selected.kind === "edge") {
    const edge = topologyMap.edges[selected.ordinal];
    if (!edge) return null;
    content = <EdgeInspector edge={edge} />;
  } else if (selected.kind === "vertex") {
    const vertex = topologyMap.vertices[selected.ordinal];
    if (!vertex) return null;
    content = <VertexInspector vertex={vertex} />;
  }

  if (!content) return null;

  return (
    <div className="insp-panel">
      <div className="insp-header">
        <span className="insp-header-title">Inspector</span>
        <button
          className="insp-close"
          title="Close inspector (Esc)"
          onClick={() => setSelected(null)}
        >
          ×
        </button>
      </div>
      <div className="insp-scroll">
        {content}
      </div>
    </div>
  );
}
