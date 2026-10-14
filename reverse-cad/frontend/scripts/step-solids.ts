/**
 * Enumerate every top-level solid in one STEP assembly with its bbox, and
 * optionally report the same bbox mapped through a candidate coordinate
 * transform so it can be checked against an already-correct reference part.
 *
 *   npx tsx scripts/step-solids.ts <file.stp> [minVolumeMm3]
 *
 * The mountain-cycle reference folder's notes claim the mapping from
 * cycle_complt_asm.stp into the parts/ frame is:
 *     my_X = src_X - 750 ;  my_Y = -src_Z ;  my_Z = src_Y + 51
 * This prints both frames so that claim can be verified against the wheels
 * (whose positions in parts/ are known good) instead of trusted.
 */
import fs from "node:fs";
// @ts-expect-error - node entry point ships no bundled types path
import initOpenCascade from "opencascade.js/dist/node.js";

const file = process.argv[2];
const minVol = Number(process.argv[3] ?? 0);
if (!file) {
  console.error("usage: tsx step-solids.ts <file.stp> [minVolumeMm3]");
  process.exit(2);
}

const f = (n: number) => (n >= 0 ? " " : "") + n.toFixed(0).padStart(6);

async function main() {
  console.log("loading OpenCascade wasm (headless)...");
  const oc: any = await initOpenCascade();

  const vpath = "asm.step";
  oc.FS.writeFile(vpath, new Uint8Array(fs.readFileSync(file!)));
  const reader = new oc.STEPControl_Reader_1();
  reader.ReadFile(vpath);
  oc.FS.unlink(vpath);
  reader.TransferRoots(new oc.Message_ProgressRange_1());
  const shape = reader.OneShape();

  const rows: { i: number; v: number; line: string }[] = [];
  const exp = new oc.TopExp_Explorer_2(
    shape,
    oc.TopAbs_ShapeEnum.TopAbs_SOLID,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  let i = 0;
  for (; exp.More(); exp.Next(), i++) {
    const solid = oc.TopoDS.Solid_1(exp.Current());
    const bb = new oc.Bnd_Box_1();
    oc.BRepBndLib.Add(solid, bb, false);
    const lo = bb.CornerMin();
    const hi = bb.CornerMax();
    const sx = hi.X() - lo.X(), sy = hi.Y() - lo.Y(), sz = hi.Z() - lo.Z();
    const vol = sx * sy * sz;
    if (vol < minVol) continue;

    // candidate transform: X-750, Y=-Z, Z=Y+51
    const mLoX = lo.X() - 750, mHiX = hi.X() - 750;
    const mLoY = -hi.Z(), mHiY = -lo.Z();
    const mLoZ = lo.Y() + 51, mHiZ = hi.Y() + 51;

    rows.push({
      i,
      v: vol,
      line:
        `[${String(i).padStart(3)}] bbox ${sx.toFixed(0).padStart(5)}x${sy.toFixed(0).padStart(5)}x${sz.toFixed(0).padStart(5)}` +
        `  ->parts X[${f(mLoX)}..${f(mHiX)}] Y[${f(mLoY)}..${f(mHiY)}] Z[${f(mLoZ)}..${f(mHiZ)}]`,
    });
  }

  console.log(`${i} solids total, ${rows.length} above volume cutoff ${minVol}\n`);
  rows.sort((a, b) => b.v - a.v);
  for (const r of rows.slice(0, 60)) console.log(r.line);
}

main().catch((e) => {
  console.error(`HARNESS ERROR: ${(e as Error).stack ?? e}`);
  process.exit(1);
});
