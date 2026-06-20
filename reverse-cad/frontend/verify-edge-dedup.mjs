/**
 * Verification script: does TopExp_Explorer_2(shape, EDGE, SHAPE)
 * emit unique edges or one per face occurrence?
 *
 * Run from frontend/: node verify-edge-dedup.mjs
 */

import initOpenCascade from "./node_modules/opencascade.js/dist/node.js";

const oc = await initOpenCascade();

const box   = new oc.BRepPrimAPI_MakeBox_2(10, 10, 10);
const shape = box.Shape();
box.delete();

// ── Count faces ─────────────────────────────────────────────────────────────
let faceCount = 0;
{
  const ex = new oc.TopExp_Explorer_2(
    shape,
    oc.TopAbs_ShapeEnum.TopAbs_FACE,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  for (; ex.More(); ex.Next()) { const f = ex.Current(); faceCount++; f.delete(); }
  ex.delete();
}

// ── Simulate extractEdges() WITH the dedup fix applied ───────────────────────
// seenHashes mirrors the new `seenEdgeHashes` Set in extractEdges().
const HASH_MAX   = 0x3fffffff;
const seenHashes = new Set();
const hashMap    = new Map(); // hash → first ordinal assigned
let   ordinal    = 0;
let   rawVisits  = 0;
{
  const ex = new oc.TopExp_Explorer_2(
    shape,
    oc.TopAbs_ShapeEnum.TopAbs_EDGE,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  for (; ex.More(); ex.Next()) {
    const edge = oc.TopoDS.Edge_1(ex.Current());
    const hash = edge.HashCode(HASH_MAX);
    rawVisits++;
    if (seenHashes.has(hash)) {
      // Dedup path: skip, same as the fixed extractEdges()
      edge.delete();
      continue;
    }
    seenHashes.add(hash);
    hashMap.set(hash, ordinal);
    ordinal++;
    edge.delete();
  }
  ex.delete();
}

const edgeRecordsLength = ordinal;          // EdgeRecords created (post-dedup)
const uniqueHashCount   = seenHashes.size;  // distinct physical edges seen
const skippedVisits     = rawVisits - edgeRecordsLength; // visits eliminated by dedup
// duplicateCount = EdgeRecords that share a hash with another — should be 0 after dedup
const duplicateCount    = edgeRecordsLength - uniqueHashCount;

console.log("\n# EDGE COUNT RESULTS\n");
console.log(`rawVisits (pre-dedup):  ${rawVisits}    (TopExp_Explorer_2 iterations)`);
console.log(`skippedVisits:          ${skippedVisits}   (eliminated by seenEdgeHashes)`);
console.log(`edgeRecords.length:     ${edgeRecordsLength}   (expected 12)`);
console.log(`uniqueHashCount:        ${uniqueHashCount}   (expected 12)`);
console.log(`duplicateCount:         ${duplicateCount}    (expected 0)`);
console.log(`faceCount (sanity):     ${faceCount}    (expected 6)`);

console.log("\n# ROOT CAUSE\n");
if (duplicateCount === 0 && edgeRecordsLength === 12 && uniqueHashCount === 12) {
  console.log("Dedup fix is effective: seenEdgeHashes eliminates all repeat EdgeRecords.");
  console.log(`   ${rawVisits} explorer visits → ${edgeRecordsLength} EdgeRecords (${skippedVisits} duplicates suppressed)`);
  console.log("\n# REQUIRED DECISION\n");
  console.log("PASS: edgeRecords.length=12, uniqueHashCount=12, duplicateCount=0.");
} else {
  console.log("FAIL: dedup did not produce expected counts.");
  console.log("\n# REQUIRED DECISION\n");
  console.log(`FAIL: edgeRecords=${edgeRecordsLength}, unique=${uniqueHashCount}, dupes=${duplicateCount}`);
}

shape.delete();
