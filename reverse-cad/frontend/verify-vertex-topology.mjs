/**
 * Phase 4 runtime verification — Vertex Topology Core.
 *
 * Faithful JavaScript port of the full extraction pipeline:
 *   toMesh() face loop → edgeHashToFaceOrds + edgeSeamHashSet
 *   extractEdges()     → dedup + vertexHashToEdgeOrds
 *   extractVertices()  → dedup + edgeOrdinals
 *
 * All OCCT calls mirror production ops.ts exactly.
 * Run from frontend/: node verify-vertex-topology.mjs
 */

import initOpenCascade from "./node_modules/opencascade.js/dist/node.js";

const oc       = await initOpenCascade();
const HASH_MAX = 0x3fffffff;

// ── Build a 10×10×10 box ──────────────────────────────────────────────────────
const boxMaker = new oc.BRepPrimAPI_MakeBox_2(10, 10, 10);
const shape    = boxMaker.Shape();
boxMaker.delete();


// ════════════════════════════════════════════════════════════════════════════
// PHASE 1 — Face loop (builds edgeHashToFaceOrds + edgeSeamHashSet)
// ════════════════════════════════════════════════════════════════════════════

const edgeHashToFaceOrds = new Map();
const edgeSeamHashSet    = new Set();
let   faceOrdinal        = 0;

{
  const faceEx = new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  for (; faceEx.More(); faceEx.Next()) {
    const face         = oc.TopoDS.Face_1(faceEx.Current());
    const seenThisFace = new Set();
    const edgeEx = new oc.TopExp_Explorer_2(face, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    for (; edgeEx.More(); edgeEx.Next()) {
      const es   = edgeEx.Current();
      const hash = es.HashCode(HASH_MAX);
      if (seenThisFace.has(hash)) edgeSeamHashSet.add(hash);
      seenThisFace.add(hash);
      if (!edgeHashToFaceOrds.has(hash)) edgeHashToFaceOrds.set(hash, []);
      const ords = edgeHashToFaceOrds.get(hash);
      if (!ords.includes(faceOrdinal)) ords.push(faceOrdinal);
      es.delete();
    }
    edgeEx.delete();
    faceOrdinal++;
    face.delete();
  }
  faceEx.delete();
}

const faceCount = faceOrdinal;


// ════════════════════════════════════════════════════════════════════════════
// PHASE 2 — extractEdges() with dedup + vertexHashToEdgeOrds building
// ════════════════════════════════════════════════════════════════════════════

const edges                = [];
const segBuf               = [];
const vertexHashToEdgeOrds = new Map();   // ← NEW in Phase 4
let   edgeOrdinal          = 0;
const seenEdgeHashes       = new Set();
const cEnum                = oc.GeomAbs_CurveType ?? {};

{
  const explorer = new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  for (; explorer.More(); explorer.Next()) {
    const edge = oc.TopoDS.Edge_1(explorer.Current());

    // Dedup (exact port)
    let edgeHash = -1;
    try { edgeHash = edge.HashCode(HASH_MAX); } catch {}
    if (edgeHash !== -1 && seenEdgeHashes.has(edgeHash)) { edge.delete(); continue; }
    if (edgeHash !== -1) seenEdgeHashes.add(edgeHash);

    const faceOrdinals = edgeHash !== -1 ? (edgeHashToFaceOrds.get(edgeHash) ?? []) : [];
    const isSeam       = edgeHash !== -1 && edgeSeamHashSet.has(edgeHash);

    // ── Vertex-edge adjacency (exact port of Phase 4 addition) ───────────────
    try {
      const vertexEx   = new oc.TopExp_Explorer_2(edge, oc.TopAbs_ShapeEnum.TopAbs_VERTEX, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
      const seenInEdge = new Set();
      for (; vertexEx.More(); vertexEx.Next()) {
        const vx = vertexEx.Current();
        const vh = vx.HashCode(HASH_MAX);
        if (!seenInEdge.has(vh)) {
          seenInEdge.add(vh);
          if (!vertexHashToEdgeOrds.has(vh)) vertexHashToEdgeOrds.set(vh, []);
          vertexHashToEdgeOrds.get(vh).push(edgeOrdinal);
        }
        vx.delete();
      }
      vertexEx.delete();
    } catch {}

    // Polyline for segment buffer
    const polyline = [];
    try {
      const adaptor = new oc.BRepAdaptor_Curve_2(edge);
      try {
        const ct     = adaptor.GetType();
        const isLine = ct === cEnum.GeomAbs_Line;
        const t0 = adaptor.FirstParameter();
        const t1 = adaptor.LastParameter();
        const N  = isLine ? 1 : 32;
        for (let i = 0; i <= N; i++) {
          const t   = t0 + (t1 - t0) * (i / N);
          const pnt = adaptor.Value(t);
          polyline.push({ x: pnt.X(), y: pnt.Y(), z: pnt.Z() });
          pnt.delete();
        }
      } finally { adaptor.delete(); }
    } catch {}

    for (let s = 0; s < polyline.length - 1; s++) segBuf.push(edgeOrdinal);

    edges.push({ ordinal: edgeOrdinal, hash: edgeHash, faceOrdinals, isSeam, polylineLen: polyline.length });
    edgeOrdinal++;
    edge.delete();
  }
  explorer.delete();
}

const segmentBuffer   = new Uint32Array(segBuf);
const edgeRecordCount = edges.length;


// ════════════════════════════════════════════════════════════════════════════
// PHASE 3 — extractVertices() with dedup + edgeOrdinals (exact port)
// ════════════════════════════════════════════════════════════════════════════

const vertices         = [];
let   vertexOrd        = 0;
const seenVertexHashes = new Set();
let   rawVertexVisits  = 0;

{
  const vertexEnum = oc.TopAbs_ShapeEnum.TopAbs_VERTEX;
  const shapeEnum  = oc.TopAbs_ShapeEnum.TopAbs_SHAPE;
  const explorer   = new oc.TopExp_Explorer_2(shape, vertexEnum, shapeEnum);

  for (; explorer.More(); explorer.Next()) {
    const vertex = oc.TopoDS.Vertex_1(explorer.Current());
    rawVertexVisits++;

    let vertexHash = -1;
    try { vertexHash = vertex.HashCode(HASH_MAX); } catch {}

    if (vertexHash !== -1 && seenVertexHashes.has(vertexHash)) {
      vertex.delete();
      continue;
    }
    if (vertexHash !== -1) seenVertexHashes.add(vertexHash);

    let position = { x: 0, y: 0, z: 0 };
    try {
      const pnt = oc.BRep_Tool.Pnt(vertex);
      position = { x: pnt.X(), y: pnt.Y(), z: pnt.Z() };
      pnt.delete();
    } catch {}

    const edgeOrdinals = vertexHash !== -1 ? (vertexHashToEdgeOrds.get(vertexHash) ?? []) : [];

    vertices.push({ ordinal: vertexOrd, hash: vertexHash, position, edgeOrdinals });
    vertexOrd++;
    vertex.delete();
  }
  explorer.delete();
}

shape.delete();

const vertexRecordCount  = vertices.length;
const uniqueVertexHashes = seenVertexHashes.size;
const skippedVertexVisits = rawVertexVisits - vertexRecordCount;  // visits suppressed by dedup
// duplicateHashCount = output records sharing a hash with another output record
const dupVertexCount      = vertexRecordCount - uniqueVertexHashes;  // should be 0


// ════════════════════════════════════════════════════════════════════════════
// VERIFICATION 1 — Vertex deduplication
// ════════════════════════════════════════════════════════════════════════════

console.log("\n# VERIFY 1 — Vertex deduplication\n");
console.log(`faceCount:               ${faceCount}    (expected 6)`);
console.log(`rawVertexVisits:         ${rawVertexVisits}   (pre-dedup explorer iterations)`);
console.log(`skippedVertexVisits:     ${skippedVertexVisits}   (suppressed by seenVertexHashes)`);
console.log(`vertexRecords.length:    ${vertexRecordCount}    (expected 8)`);
console.log(`uniqueHashCount:         ${uniqueVertexHashes}    (expected 8)`);
console.log(`duplicateHashCount:      ${dupVertexCount}    (expected 0 — output records sharing a hash)`);

const v1Pass = vertexRecordCount === 8 && uniqueVertexHashes === 8 && dupVertexCount === 0;
console.log(`\nResult: ${v1Pass ? "PASS" : "FAIL"}`);


// ════════════════════════════════════════════════════════════════════════════
// VERIFICATION 2 — Vertex ↔ Edge adjacency
// ════════════════════════════════════════════════════════════════════════════

console.log("\n# VERIFY 2 — Vertex ↔ Edge adjacency\n");
console.log("ordinal  connectedEdges  edgeOrdinals");
let v2Violations = 0;
for (const v of vertices) {
  const ec   = v.edgeOrdinals.length;
  const flag = ec !== 3 ? "  ← VIOLATION (expected 3)" : "";
  if (ec !== 3) v2Violations++;
  console.log(`  ${String(v.ordinal).padStart(2)}     ${ec}               [${v.edgeOrdinals.join(", ")}]${flag}`);
}
console.log(`\nviolationCount: ${v2Violations}  (expected 0)`);
const v2Pass = v2Violations === 0;
console.log(`Result: ${v2Pass ? "PASS" : "FAIL"}`);


// ════════════════════════════════════════════════════════════════════════════
// VERIFICATION 7 — Edge regression
// ════════════════════════════════════════════════════════════════════════════

console.log("\n# VERIFY 7 — Edge regression\n");
const edgeHashSet     = new Set(edges.map(e => e.hash));
const dupEdgeCount    = edges.length - edgeHashSet.size;
let   maxSegRef       = -1;
let   invalidSegCount = 0;
for (let s = 0; s < segmentBuffer.length; s++) {
  const ref = segmentBuffer[s];
  if (ref > maxSegRef) maxSegRef = ref;
  if (ref >= edgeRecordCount) invalidSegCount++;
}

console.log(`edgeRecords.length:     ${edgeRecordCount}   (expected 12)`);
console.log(`duplicateEdgeCount:     ${dupEdgeCount}    (expected 0)`);
console.log(`segmentBuffer.length:   ${segmentBuffer.length}  (total segments)`);
console.log(`maxReferencedOrdinal:   ${maxSegRef}   (expected ${edgeRecordCount - 1})`);
console.log(`invalidSegRefCount:     ${invalidSegCount}    (expected 0)`);

const v7Pass = edgeRecordCount === 12 && dupEdgeCount === 0 && invalidSegCount === 0 && maxSegRef < edgeRecordCount;
console.log(`Result: ${v7Pass ? "PASS" : "FAIL"}`);


// ════════════════════════════════════════════════════════════════════════════
// Summary
// ════════════════════════════════════════════════════════════════════════════

console.log("\n# REQUIRED DECISION\n");
const allPass = v1Pass && v2Pass && v7Pass;
if (allPass) {
  console.log("PASS: Runtime topology correct.");
  console.log(`  vertexRecords.length=8, uniqueHashCount=8, duplicateHashCount=0`);
  console.log(`  All 8 vertices connect to exactly 3 edges`);
  console.log(`  edgeRecords.length=12, segmentBuffer valid (no regression)`);
} else {
  if (!v1Pass) console.log(`FAIL: Vertex deduplication — vertexRecords=${vertexRecordCount}, unique=${uniqueVertexHashes}, dupes=${dupVertexCount}`);
  if (!v2Pass) console.log(`FAIL: Vertex adjacency — ${v2Violations} vertices do not connect to exactly 3 edges`);
  if (!v7Pass) console.log(`FAIL: Edge regression — edges=${edgeRecordCount}, dupEdges=${dupEdgeCount}, invalidSegRefs=${invalidSegCount}`);
}
