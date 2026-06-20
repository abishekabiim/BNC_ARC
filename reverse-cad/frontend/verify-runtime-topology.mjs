/**
 * Runtime verification of extractEdges() with the F1 dedup fix.
 *
 * This script is a faithful JavaScript port of the exact code paths in ops.ts:
 *   toMesh() face loop  → builds edgeHashToFaceOrds + edgeSeamHashSet
 *   extractEdges()      → exact dedup logic, polyline sampling, segment buffer
 *
 * It does NOT simulate or approximate — it runs the same OCCT calls in the
 * same order as the production implementation.
 *
 * Run from frontend/: node verify-runtime-topology.mjs
 */

import initOpenCascade from "./node_modules/opencascade.js/dist/node.js";

const oc       = await initOpenCascade();
const HASH_MAX = 0x3fffffff;

// ── Build a 10×10×10 box ─────────────────────────────────────────────────────
const boxMaker = new oc.BRepPrimAPI_MakeBox_2(10, 10, 10);
const shape    = boxMaker.Shape();
boxMaker.delete();


// ════════════════════════════════════════════════════════════════════════════
// PHASE 1 — Face loop (mirrors toMesh() in ops.ts)
// Builds edgeHashToFaceOrds and edgeSeamHashSet exactly as production code does.
// ════════════════════════════════════════════════════════════════════════════

const edgeHashToFaceOrds = new Map();  // hash → [faceOrdinal, ...]
const edgeSeamHashSet    = new Set();
let   faceOrdinal        = 0;

{
  const faceEx = new oc.TopExp_Explorer_2(
    shape,
    oc.TopAbs_ShapeEnum.TopAbs_FACE,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  for (; faceEx.More(); faceEx.Next()) {
    const face = oc.TopoDS.Face_1(faceEx.Current());

    // Exact port of the adjacency block in toMesh()
    const seenThisFace = new Set();
    const edgeEx = new oc.TopExp_Explorer_2(
      face,
      oc.TopAbs_ShapeEnum.TopAbs_EDGE,
      oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
    );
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
// PHASE 2 — extractEdges() (exact port including F1 dedup fix)
// seenEdgeHashes mirrors the new Set declared in the production method.
// ════════════════════════════════════════════════════════════════════════════

const edges          = [];   // EdgeRecord equivalents
const segBuf         = [];   // segment → edge ordinal
let   edgeOrdinal    = 0;
const seenEdgeHashes = new Set();   // ← F1 fix: deduplicate by HashCode

const cEnum = oc.GeomAbs_CurveType ?? {};

const explorer = new oc.TopExp_Explorer_2(
  shape,
  oc.TopAbs_ShapeEnum.TopAbs_EDGE,
  oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
);
for (; explorer.More(); explorer.Next()) {
  const edge = oc.TopoDS.Edge_1(explorer.Current());

  // ── Dedup (exact port of F1 fix) ─────────────────────────────────────────
  let edgeHash = -1;
  try { edgeHash = edge.HashCode(HASH_MAX); } catch { /* stays -1 */ }
  if (edgeHash !== -1 && seenEdgeHashes.has(edgeHash)) {
    edge.delete();
    continue;  // skip this visit — already have an EdgeRecord for this physical edge
  }
  if (edgeHash !== -1) seenEdgeHashes.add(edgeHash);

  // ── Adjacency & seam (exact port) ────────────────────────────────────────
  let faceOrdinals = [];
  let isSeam       = false;
  if (edgeHash !== -1) {
    faceOrdinals = edgeHashToFaceOrds.get(edgeHash) ?? [];
    isSeam       = edgeSeamHashSet.has(edgeHash);
  }

  // ── Polyline sampling (exact port — only the part that feeds segBuf) ─────
  // Lines: N=1 (2 points, 1 segment). Curves: N=32 (33 points, 32 segments).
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
    } finally {
      adaptor.delete();
    }
  } catch { /* polyline stays empty */ }

  // ── Segment buffer (exact port) ──────────────────────────────────────────
  for (let s = 0; s < polyline.length - 1; s++) {
    segBuf.push(edgeOrdinal);
  }

  edges.push({
    ordinal:      edgeOrdinal,
    hash:         edgeHash,        // stored for audit only — not in production EdgeRecord
    faceOrdinals,
    isSeam,
    polylineLen:  polyline.length,
    segmentCount: polyline.length - 1,
  });

  edgeOrdinal++;
  edge.delete();
}
explorer.delete();
shape.delete();

const segmentBuffer   = new Uint32Array(segBuf);
const edgeRecordCount = edges.length;


// ════════════════════════════════════════════════════════════════════════════
// RUNTIME VERIFICATION
// ════════════════════════════════════════════════════════════════════════════

console.log("\n# RUNTIME VERIFICATION\n");
console.log(`faceCount:            ${faceCount}    (expected 6)`);
console.log(`edgeRecords.length:   ${edgeRecordCount}   (expected 12)`);
console.log(`segmentBuffer.length: ${segmentBuffer.length}  (total line segments across all edges)`);


// ── Hash Analysis ────────────────────────────────────────────────────────────

console.log("\n# HASH ANALYSIS\n");
console.log("ordinal  hash");
const hashSet = new Set();
let duplicateHashCount = 0;
for (const e of edges) {
  const isDupe = hashSet.has(e.hash);
  if (isDupe) duplicateHashCount++;
  else hashSet.add(e.hash);
  const flag = isDupe ? "  ← DUPLICATE" : "";
  console.log(`  ${String(e.ordinal).padStart(2)}     ${e.hash}${flag}`);
}
console.log(`\nuniqueHashCount:      ${hashSet.size}   (expected 12)`);
console.log(`duplicateHashCount:   ${duplicateHashCount}    (expected 0)`);


// ── Face Adjacency Check ─────────────────────────────────────────────────────

console.log("\n# FACE ADJACENCY CHECK\n");
console.log("ordinal  adjacentFaces.length  faceOrdinals");
let adjacencyLossCount = 0;
for (const e of edges) {
  const fl = e.faceOrdinals.length;
  const flag = fl < 2 ? "  ← ADJACENCY LOSS" : "";
  if (fl < 2) adjacencyLossCount++;
  console.log(`  ${String(e.ordinal).padStart(2)}     ${fl}                     [${e.faceOrdinals.join(", ")}]${flag}`);
}
console.log(`\nadjacencyLossCount:   ${adjacencyLossCount}    (expected 0 — every box edge borders 2 faces)`);


// ── Edge Picking Check ───────────────────────────────────────────────────────

console.log("\n# EDGE PICKING CHECK\n");
let maxRefOrdinal = -1;
let invalidRefCount = 0;
for (let s = 0; s < segmentBuffer.length; s++) {
  const ref = segmentBuffer[s];
  if (ref > maxRefOrdinal) maxRefOrdinal = ref;
  if (ref >= edgeRecordCount) invalidRefCount++;
}
console.log(`segmentBuffer.length:   ${segmentBuffer.length}`);
console.log(`maxReferencedOrdinal:   ${maxRefOrdinal}   (expected ${edgeRecordCount - 1})`);
console.log(`edgeRecords.length:     ${edgeRecordCount}`);
console.log(`invalidRefCount:        ${invalidRefCount}    (expected 0 — all refs must be < edgeRecords.length)`);
console.log(`requirement satisfied:  ${maxRefOrdinal < edgeRecordCount && invalidRefCount === 0}`);


// ── Seam Check ───────────────────────────────────────────────────────────────

console.log("\n# SEAM CHECK\n");
const seamEdges = edges.filter(e => e.isSeam);
console.log(`edgeSeamHashSet.size:  ${edgeSeamHashSet.size}`);
console.log(`seamEdges in output:   ${seamEdges.length}`);
if (seamEdges.length === 0) {
  console.log("(Expected for a box — seam edges only occur on parametric surfaces)");
} else {
  for (const e of seamEdges) {
    console.log(`  ordinal ${e.ordinal}, faceOrdinals=[${e.faceOrdinals.join(",")}]`);
  }
}


// ── Required Decision ────────────────────────────────────────────────────────

console.log("\n# REQUIRED DECISION\n");
const pass =
  edgeRecordCount === 12 &&
  duplicateHashCount === 0 &&
  hashSet.size === 12 &&
  adjacencyLossCount === 0 &&
  maxRefOrdinal < edgeRecordCount &&
  invalidRefCount === 0;

if (pass) {
  console.log("PASS: Runtime topology contains one EdgeRecord per physical edge.");
  console.log(`   edgeRecords.length=12, uniqueHashCount=12, duplicateHashCount=0`);
  console.log(`   adjacency intact, segmentBuffer valid`);
} else {
  console.log("FAIL: Duplicate EdgeRecords still exist.");
  if (edgeRecordCount !== 12)     console.log(`  → edgeRecords.length=${edgeRecordCount} (expected 12)`);
  if (duplicateHashCount > 0)     console.log(`  → duplicateHashCount=${duplicateHashCount} (expected 0)`);
  if (adjacencyLossCount > 0)     console.log(`  → adjacencyLossCount=${adjacencyLossCount} (expected 0)`);
  if (invalidRefCount > 0)        console.log(`  → invalidRefCount=${invalidRefCount} (expected 0)`);
}
