/**
 * Headless runtime verification — run from reverse-cad/frontend directory:
 *   npx tsx runtime-test.ts
 *
 * Loads the real opencascade.js WASM, exercises OcctOps (box, cylinder,
 * union, subtract, translate, rotate), measures triangle counts, exports
 * and validates STEP files.  No browser required.
 */
import { createRequire } from "module";
import { fileURLToPath } from "url";
import * as path from "path";
import * as fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

// ── Load opencascade.js WASM via CJS require (not ESM import) ────────────────
// opencascade.full.js is a CJS/UMD file that uses require() and __dirname
// internally.  Loading it with ESM import() breaks those references.
// createRequire gives us a proper CJS require context.
const require = createRequire(import.meta.url);

const wasmDir = path.join(__dirname, "node_modules/opencascade.js/dist");
const fullJs  = path.join(wasmDir, "opencascade.full.js");

if (!fs.existsSync(fullJs)) {
  console.error("opencascade.full.js not found at", fullJs);
  process.exit(1);
}

console.log("Loading OpenCascade WASM …");
const t0 = Date.now();

// eslint-disable-next-line @typescript-eslint/no-require-imports
const ocMod = require(fullJs) as { default: (opts?: object) => Promise<unknown> };
const oc = await ocMod.default({ locateFile: (f: string) => path.join(wasmDir, f) });

console.log(`OpenCascade WASM loaded in ${Date.now() - t0}ms\n`);

// ── Import OcctOps ───────────────────────────────────────────────────────────
const { OcctOps } = await import("./src/cad/kernel/occt/ops");

// ── Helpers ──────────────────────────────────────────────────────────────────
function sep(title: string) {
  console.log(`\n${"─".repeat(58)}`);
  console.log(`  ${title}`);
  console.log("─".repeat(58));
}

interface ModelResult {
  name: string;
  triangles: number;
  stepBytes: number;
  stepValid: boolean;
  buildMs: number;
  meshMs: number;
  stepMs: number;
  ocOps: number;
  error?: string;
}

const results: ModelResult[] = [];

function measure(
  name: string,
  ocOps: number,
  build: (ops: InstanceType<typeof OcctOps>) => ReturnType<InstanceType<typeof OcctOps>["box"]>,
): void {
  sep(name);

  // ── Build ──────────────────────────────────────────────────────────────────
  const ops = new OcctOps(oc as never);
  const t1 = Date.now();
  let shape: ReturnType<typeof ops.box>;

  try {
    shape = build(ops);
  } catch (e) {
    const msg = (e as Error).message;
    console.log("BUILD FAILED:", msg);
    results.push({ name, triangles: 0, stepBytes: 0, stepValid: false, buildMs: 0, meshMs: 0, stepMs: 0, ocOps, error: msg });
    ops.dispose();
    return;
  }
  const buildMs = Date.now() - t1;

  // ── STEP export (before mesh — mesh adds triangulation metadata, STEP reads B-Rep) ──
  const t2 = Date.now();
  let stepBytes = 0;
  let stepValid = false;
  let stepError = "";

  try {
    const bytes = ops.toStep(shape);
    stepBytes = bytes.length;
    const header = Buffer.from(bytes.slice(0, 80)).toString("ascii");
    stepValid = header.includes("ISO-10303-21");

    // Save STEP file
    const stepPath = path.join(__dirname, `../../${name.replace(/\s/g, "-")}.step`);
    fs.writeFileSync(stepPath, bytes);
    console.log(`STEP saved → ${path.basename(stepPath)}`);
  } catch (e) {
    stepError = (e as Error).message;
  }
  const stepMs = Date.now() - t2;

  // ── Mesh (OCCT BRepMesh → Three.js BufferGeometry) ────────────────────────
  const t3 = Date.now();
  let triangles = 0;
  let meshError = "";

  try {
    const result = ops.toMesh(shape);
    triangles = result.triangleCount;
  } catch (e) {
    meshError = (e as Error).message;
  }
  const meshMs = Date.now() - t3;

  ops.dispose();

  // ── Print ──────────────────────────────────────────────────────────────────
  console.log(`OCCT ops        : ${ocOps}`);
  console.log(`Build time      : ${buildMs}ms`);
  console.log(`Triangles       : ${triangles.toLocaleString()}`);
  console.log(`Mesh time       : ${meshMs}ms`);

  if (stepError) {
    console.log(`STEP export     : FAILED — ${stepError}`);
  } else {
    console.log(`STEP size       : ${stepBytes} bytes (${(stepBytes / 1024).toFixed(1)} KB)`);
    console.log(`STEP time       : ${stepMs}ms`);
    console.log(`STEP validity   : ${stepValid ? "✓ ISO-10303-21" : "✗ invalid header"}`);
  }

  if (meshError) console.log(`Mesh error      : ${meshError}`);

  results.push({ name, triangles, stepBytes, stepValid, buildMs, meshMs, stepMs, ocOps, error: stepError || meshError || undefined });
}

// ── COFFEE MUG ───────────────────────────────────────────────────────────────
// Per spec: outer ⌀95mm h=95mm, wall=7mm, handle ring ⌀60mm
measure("coffee-mug", 10, (ops) => {
  const outer  = ops.cylinder(95, 47.5, 47.5);     // 1 outer body
  const inner  = ops.cylinder(88, 41, 41);           // 2 inner cavity
  const innerT = ops.translate(inner, 0, 0, 7);      // 3 offset cavity up (7mm base thickness)
  const body   = ops.subtract(outer, innerT);        // 4 hollow body
  const ringO  = ops.cylinder(14, 28, 28);           // 5 handle ring outer
  const ringI  = ops.cylinder(20, 18, 18);           // 6 handle ring inner bore
  const ring   = ops.subtract(ringO, ringI);         // 7 annular handle cross-section
  const ringR  = ops.rotate(ring, "x", 90);          // 8 orient handle upright
  const handle = ops.translate(ringR, 55, 0, 52);    // 9 position handle on side
  return ops.union(body, handle);                    // 10 join
});

// ── GEAR ─────────────────────────────────────────────────────────────────────
// Per spec: rim OD ⌀120mm ID ⌀80mm, hub ⌀30mm, 8 rectangular teeth
measure("gear", 25, (ops) => {
  const rim    = ops.cylinder(20, 60, 60);            // 1 rim outer
  const inner  = ops.cylinder(20, 42, 42);            // 2 rim inner — used to cut web
  const hub    = ops.cylinder(20, 15, 15);            // 3 central hub
  const bore   = ops.cylinder(22, 8, 8);              // 4 bore (taller to cut through)
  let core     = ops.subtract(rim, inner);            // 5 rim annulus
  core         = ops.union(core, hub);                // 6 add hub
  core         = ops.subtract(core, bore);            // 7 cut bore

  const tooth  = ops.box(14, 12, 20);                // 8 single tooth
  const toothT = ops.translate(tooth, 55, 0, 0);     // 9 position at rim edge

  // 8 teeth at 45° increments
  const t0 = toothT;                                  // 10
  const t1 = ops.rotate(toothT, "z", 45);             // 11
  const t2 = ops.rotate(toothT, "z", 90);             // 12
  const t3 = ops.rotate(toothT, "z", 135);            // 13
  const t4 = ops.rotate(toothT, "z", 180);            // 14
  const t5 = ops.rotate(toothT, "z", 225);            // 15
  const t6 = ops.rotate(toothT, "z", 270);            // 16
  const t7 = ops.rotate(toothT, "z", 315);            // 17

  const r1 = ops.union(core, t0);                     // 18
  const r2 = ops.union(r1, t1);                       // 19
  const r3 = ops.union(r2, t2);                       // 20
  const r4 = ops.union(r3, t3);                       // 21
  const r5 = ops.union(r4, t4);                       // 22
  const r6 = ops.union(r5, t5);                       // 23
  const r7 = ops.union(r6, t6);                       // 24
  return ops.union(r7, t7);                           // 25
});

// ── LAPTOP ───────────────────────────────────────────────────────────────────
// Per spec: base 330×230×22mm, lid 330×230×8mm, hinge gap 5mm
measure("laptop", 10, (ops) => {
  const base    = ops.box(330, 230, 22);              // 1 base slab
  const pad     = ops.box(290, 180, 4);               // 2 keyboard area depression
  const padT    = ops.translate(pad, 0, 0, 22);       // 3 pad sits on top of base
  const lid     = ops.box(330, 230, 8);               // 4 lid
  const lidT    = ops.translate(lid, 0, -5, 30);      // 5 hinge offset 5mm
  const screen  = ops.box(290, 185, 3);               // 6 screen panel
  const screenT = ops.translate(screen, 0, -5, 35);   // 7 screen inset in lid
  const b2      = ops.union(base, padT);              // 8
  const b3      = ops.union(b2, lidT);                // 9
  return ops.union(b3, screenT);                      // 10
});

// ── TABLE ────────────────────────────────────────────────────────────────────
// Per spec: top 1800×900×35mm, legs ⌀60mm h=715mm at corners
measure("table", 12, (ops) => {
  const top  = ops.box(1800, 900, 35);               // 1
  const topT = ops.translate(top, 0, 0, 715);        // 2
  const leg  = ops.cylinder(715, 30, 30);             // 3 single leg (r=30 → ⌀60)
  const lFL  = ops.translate(leg,  850,  400, 0);    // 4
  const lFR  = ops.translate(leg,  850, -400, 0);    // 5
  const lBL  = ops.translate(leg, -850,  400, 0);    // 6
  const lBR  = ops.translate(leg, -850, -400, 0);    // 7
  const t2   = ops.union(topT, lFL);                 // 8
  const t3   = ops.union(t2, lFR);                   // 9
  const t4   = ops.union(t3, lBL);                   // 10
  const t5   = ops.union(t4, lBR);                   // 11
  return t5;                                         // 12 (no extra union needed)
});

// ── CAR ──────────────────────────────────────────────────────────────────────
// Per spec: chassis 4500×1900×400mm, cabin 2400×1800×700mm, wheel ⌀660mm
measure("car", 16, (ops) => {
  const chassis  = ops.box(4500, 1900, 400);           // 1
  const chassisT = ops.translate(chassis, 0, 0, 200);  // 2 raise to z=200 (centre at 400)
  const cabin    = ops.box(2400, 1800, 700);           // 3
  const cabinT   = ops.translate(cabin, 0, 0, 800);    // 4
  const whl      = ops.cylinder(215, 330, 330);        // 5 wheel disc h=215, r=330
  const whlR     = ops.rotate(whl, "x", 90);           // 6 stand wheel upright
  const wFL      = ops.translate(whlR,  1500,  1100, 330);  // 7
  const wFR      = ops.translate(whlR,  1500, -1100, 330);  // 8
  const wRL      = ops.translate(whlR, -1500,  1100, 330);  // 9
  const wRR      = ops.translate(whlR, -1500, -1100, 330);  // 10
  const c1       = ops.union(chassisT, cabinT);         // 11
  const c2       = ops.union(c1, wFL);                  // 12
  const c3       = ops.union(c2, wFR);                  // 13
  const c4       = ops.union(c3, wRL);                  // 14
  const c5       = ops.union(c4, wRR);                  // 15
  return c5;                                            // 16
});

// ── SUMMARY ──────────────────────────────────────────────────────────────────
console.log(`\n${"═".repeat(58)}`);
console.log("  RUNTIME VERIFICATION SUMMARY");
console.log("═".repeat(58));
console.log(`${"Model".padEnd(14)} ${"Ops".padStart(4)}  ${"Tris".padStart(8)}  ${"STEP".padStart(8)}  ${"Valid".padStart(5)}`);
console.log("─".repeat(58));
for (const r of results) {
  const tris  = r.error ? "ERROR" : r.triangles.toLocaleString();
  const step  = r.error ? "ERROR" : `${(r.stepBytes / 1024).toFixed(0)} KB`;
  const valid = r.stepValid ? "✓" : (r.error ? "✗" : "✗");
  console.log(`${r.name.padEnd(14)} ${String(r.ocOps).padStart(4)}  ${tris.padStart(8)}  ${step.padStart(8)}  ${valid.padStart(5)}`);
}
console.log("═".repeat(58));
console.log("\nGeometry engine : OpenCascade Technology WASM");
console.log("Primitives      : BRepPrimAPI_MakeBox / BRepPrimAPI_MakeCylinder");
console.log("Booleans        : BRepAlgoAPI_Fuse / BRepAlgoAPI_Cut");
console.log("Transforms      : BRepBuilderAPI_Transform");
console.log("Tessellation    : BRepMesh_IncrementalMesh → Three.js BufferGeometry");
console.log("STEP export     : STEPControl_Writer_1 → ISO 10303-21");
console.log("Three.js role   : BufferGeometry display only  (no CSG)");
console.log("");
