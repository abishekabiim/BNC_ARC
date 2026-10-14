/**
 * Extract every significant solid from ONE source STEP assembly into individual
 * STEP part files, baking a coordinate transform in as it goes.
 *
 *   npx tsx scripts/step-extract.ts <source.stp> <outDir> [minVolMm3]
 *
 * Why: reference parts assembled from files extracted at different times never
 * share one coordinate frame, which renders as a pile of disconnected pieces.
 * A single source assembly IS internally consistent, so extracting all parts
 * from one source with one global transform keeps every part correctly placed
 * relative to every other.
 *
 * Transform applied (verified for cycle_complt_asm.stp -> this project's frame,
 * per the mountain-cycle folder notes):
 *     rotateX(+90deg) about the origin, then translate(-750, 0, 51)
 *   i.e.  out_X = src_X - 750 ;  out_Y = -src_Z ;  out_Z = src_Y + 51
 */
import fs from "node:fs";
import path from "node:path";
// @ts-expect-error - node entry point ships no bundled types path
import initOpenCascade from "opencascade.js/dist/node.js";

const src = process.argv[2];
const outDir = process.argv[3];
const minVol = Number(process.argv[4] ?? 200000);
if (!src || !outDir) {
  console.error("usage: tsx step-extract.ts <source.stp> <outDir> [minVolMm3]");
  process.exit(2);
}

/** Heuristic name from the TRANSFORMED bbox. Position is authoritative here;
 *  the name only drives the viewer's colour keyword, so a wrong guess is
 *  cosmetic, never positional. */
function classify(
  lo: { x: number; y: number; z: number },
  hi: { x: number; y: number; z: number },
  idx: number,
): string {
  const sx = hi.x - lo.x, sy = hi.y - lo.y, sz = hi.z - lo.z;
  const cx = (lo.x + hi.x) / 2, cz = (lo.z + hi.z) / 2;
  const roundish = sx > 300 && sz > 300 && Math.abs(sx - sz) < 0.25 * Math.max(sx, sz);
  const side = cx < 0 ? "rear" : "front";
  if (roundish) {
    if (sy < 60) return `${side}-rim-${idx}`;
    return `${side}-tire-${idx}`;
  }
  if (sy > 300) return `handlebar-${idx}`;
  if (cz > 560 && sx > 250) return `frame-${idx}`;
  if (cz > 560 && sx <= 250) return `saddle-${idx}`;
  if (cz < 220 && Math.abs(cx) < 220) return `crank-${idx}`;
  if (cx > 250 && cz > 300) return `fork-${idx}`;
  if (sx < 140 && sy < 140 && sz < 140) return `hub-${idx}`;
  return `part-${idx}`;
}

async function main() {
  console.log("loading OpenCascade wasm (headless)...");
  const oc: any = await initOpenCascade();
  fs.mkdirSync(outDir, { recursive: true });

  const vpath = "src.step";
  oc.FS.writeFile(vpath, new Uint8Array(fs.readFileSync(src!)));
  const reader = new oc.STEPControl_Reader_1();
  reader.ReadFile(vpath);
  oc.FS.unlink(vpath);
  reader.TransferRoots(new oc.Message_ProgressRange_1());
  const whole = reader.OneShape();
  console.log("source read.");

  // rotateX(+90) about origin, then translate(-750, 0, 51)
  const rot = new oc.gp_Trsf_1();
  rot.SetRotation_1(
    new oc.gp_Ax1_2(new oc.gp_Pnt_3(0, 0, 0), new oc.gp_Dir_4(1, 0, 0)),
    Math.PI / 2,
  );
  const mov = new oc.gp_Trsf_1();
  mov.SetTranslation_1(new oc.gp_Vec_4(-750, 0, 51));

  const written: string[] = [];
  const exp = new oc.TopExp_Explorer_2(
    whole,
    oc.TopAbs_ShapeEnum.TopAbs_SOLID,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  let idx = 0, kept = 0;
  for (; exp.More(); exp.Next(), idx++) {
    const solid = oc.TopoDS.Solid_1(exp.Current());
    const bb0 = new oc.Bnd_Box_1();
    oc.BRepBndLib.Add(solid, bb0, false);
    const a = bb0.CornerMin(), b = bb0.CornerMax();
    const vol = (b.X() - a.X()) * (b.Y() - a.Y()) * (b.Z() - a.Z());
    if (vol < minVol) continue;

    const s1 = new oc.BRepBuilderAPI_Transform_2(solid, rot, true).Shape();
    const s2 = new oc.BRepBuilderAPI_Transform_2(s1, mov, true).Shape();

    const bb = new oc.Bnd_Box_1();
    oc.BRepBndLib.Add(s2, bb, false);
    const lo0 = bb.CornerMin(), hi0 = bb.CornerMax();
    const lo = { x: lo0.X(), y: lo0.Y(), z: lo0.Z() };
    const hi = { x: hi0.X(), y: hi0.Y(), z: hi0.Z() };

    const name = classify(lo, hi, idx) + ".step";
    const w = new oc.STEPControl_Writer_1();
    w.Transfer(s2, oc.STEPControl_StepModelType.STEPControl_AsIs, true, new oc.Message_ProgressRange_1());
    const vout = "out.step";
    w.Write(vout);
    fs.writeFileSync(path.join(outDir, name), Buffer.from(oc.FS.readFile(vout)));
    oc.FS.unlink(vout);

    written.push(name);
    kept++;
    console.log(
      `  ${name.padEnd(24)} X[${lo.x.toFixed(0).padStart(6)}..${hi.x.toFixed(0).padStart(6)}] ` +
        `Y[${lo.y.toFixed(0).padStart(6)}..${hi.y.toFixed(0).padStart(6)}] ` +
        `Z[${lo.z.toFixed(0).padStart(6)}..${hi.z.toFixed(0).padStart(6)}]`,
    );
  }

  fs.writeFileSync(path.join(outDir, "_all-parts-list.json"), JSON.stringify(written, null, 2));
  console.log(`\n${kept}/${idx} solids extracted (volume cutoff ${minVol}) -> ${outDir}`);
}

main().catch((e) => {
  console.error(`HARNESS ERROR: ${(e as Error).stack ?? e}`);
  process.exit(1);
});
