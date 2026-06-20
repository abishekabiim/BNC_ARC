/**
 * Verification script: does TopExp_Explorer_2(shape, EDGE, SHAPE)
 * emit unique edges or one per face occurrence?
 *
 * A box has 12 physical edges, each shared by exactly 2 faces.
 * If the explorer deduplicates  → 12 iterations.
 * If the explorer does NOT      → 24 iterations (12 edges × 2 faces each).
 *
 * Run: node verify-edge-dedup.mjs
 */

import initOpenCascade from "./node_modules/opencascade.js/dist/node.js";

const oc = await initOpenCascade();

// ── Build a 10×10×10 box (centred at origin, base at z=0) ──────────────────
const box    = new oc.BRepPrimAPI_MakeBox_2(10, 10, 10);
const shape  = box.Shape();
box.delete();

// ── Count faces using TopExp_Explorer_2(shape, FACE, SHAPE) ────────────────
let faceCount = 0;
{
  const ex = new oc.TopExp_Explorer_2(
    shape,
    oc.TopAbs_ShapeEnum.TopAbs_FACE,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  for (; ex.More(); ex.Next()) {
    const f = ex.Current();
    faceCount++;
    f.delete();
  }
  ex.delete();
}

// ── Count edges using TopExp_Explorer_2(shape, EDGE, SHAPE) ────────────────
// This is the EXACT call used in extractEdges().
const hashMap   = new Map(); // hash → [visitIndex, ...]
const visitLog  = [];        // one entry per explorer iteration
let visitIndex  = 0;
{
  const HASH_MAX = 0x3fffffff;
  const ex = new oc.TopExp_Explorer_2(
    shape,
    oc.TopAbs_ShapeEnum.TopAbs_EDGE,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  for (; ex.More(); ex.Next()) {
    const edge = oc.TopoDS.Edge_1(ex.Current());
    const hash = edge.HashCode(HASH_MAX);
    visitLog.push({ visitIndex, hash });
    if (!hashMap.has(hash)) hashMap.set(hash, []);
    hashMap.get(hash).push(visitIndex);
    visitIndex++;
    edge.delete();
  }
  ex.delete();
}

// ── Analyse results ─────────────────────────────────────────────────────────
const totalVisits  = visitLog.length;
const uniqueHashes = hashMap.size;
const duplicates   = [...hashMap.entries()].filter(([, v]) => v.length > 1);

console.log("\n=== EDGE COUNT RESULTS ===");
console.log(`Face count (sanity check):  ${faceCount}   (expected 6)`);
console.log(`Total edge visits:          ${totalVisits}  (expected 12 if unique, 24 if duplicated)`);
console.log(`Unique hash codes:          ${uniqueHashes}  (expected 12 for a box)`);
console.log(`Hashes with >1 visit:       ${duplicates.length}`);

if (duplicates.length > 0) {
  console.log("\n=== DUPLICATE ANALYSIS ===");
  for (const [hash, visits] of duplicates) {
    console.log(`\nHash ${hash}`);
    for (const vi of visits) {
      console.log(`  → would be EdgeRecord ordinal ${vi}`);
    }
  }
  console.log("\n=== ROOT CAUSE ===");
  console.log("B. Shared edges are emitted MULTIPLE TIMES by TopExp_Explorer_2.");
  console.log("   One physical edge → multiple EdgeRecords with different ordinals.");
  console.log("\n=== REQUIRED DECISION ===");
  console.log("FAIL: Duplicate EdgeRecords exist.");
  console.log(`Each of the ${duplicates.length} shared edges produces ${duplicates[0][1].length} EdgeRecords.`);
} else {
  console.log("\n=== ROOT CAUSE ===");
  console.log("A. TopExp_Explorer_2 already returns unique edges.");
  console.log("   Each physical edge is visited exactly once.");
  console.log("\n=== REQUIRED DECISION ===");
  console.log("PASS: One EdgeRecord per physical edge.");
}

shape.delete();
