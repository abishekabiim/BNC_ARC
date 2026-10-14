/**
 * Report the real world-space bounding box of every STEP file in a directory.
 *
 *   npx tsx scripts/step-bbox.ts <dir>
 *
 * Reference parts extracted or generated at different times often do not share
 * one assembly coordinate frame, which renders as a pile of disconnected pieces.
 * Sizes alone can't diagnose that — you need each part's POSITION. `boundingBoxOf`
 * in the backend ops returns w/d/h only, hence this: it prints min/max/centre per
 * file so misplaced parts can be measured instead of guessed at.
 */
import fs from "node:fs";
import path from "node:path";
// @ts-expect-error - node entry point ships no bundled types path
import initOpenCascade from "opencascade.js/dist/node.js";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: tsx step-bbox.ts <dir-with-step-files>");
  process.exit(2);
}

const f = (n: number) => (n >= 0 ? " " : "") + n.toFixed(0).padStart(6);

async function main() {
  console.log("loading OpenCascade wasm (headless)...");
  const oc: any = await initOpenCascade();

  const files = fs.readdirSync(dir).filter((n) => /\.(step|stp)$/i.test(n)).sort();
  console.log(`${files.length} STEP files in ${dir}\n`);
  console.log(
    "name".padEnd(28) + "solids  " +
      "X[   min ..    max]  Y[   min ..    max]  Z[   min ..    max]   centre",
  );

  for (const name of files) {
    const full = path.join(dir, name);
    try {
      const vpath = "probe.step";
      oc.FS.writeFile(vpath, new Uint8Array(fs.readFileSync(full)));
      const reader = new oc.STEPControl_Reader_1();
      reader.ReadFile(vpath);
      oc.FS.unlink(vpath);
      reader.TransferRoots(new oc.Message_ProgressRange_1());
      const shape = reader.OneShape();

      // count top-level solids
      let solids = 0;
      const exp = new oc.TopExp_Explorer_2(
        shape,
        oc.TopAbs_ShapeEnum.TopAbs_SOLID,
        oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
      );
      for (; exp.More(); exp.Next()) solids++;

      const bb = new oc.Bnd_Box_1();
      oc.BRepBndLib.Add(shape, bb, false);
      const lo = bb.CornerMin();
      const hi = bb.CornerMax();
      const cx = (lo.X() + hi.X()) / 2, cy = (lo.Y() + hi.Y()) / 2, cz = (lo.Z() + hi.Z()) / 2;
      console.log(
        name.padEnd(28) +
          String(solids).padStart(5) + "   " +
          `X[${f(lo.X())} ..${f(hi.X())}]  ` +
          `Y[${f(lo.Y())} ..${f(hi.Y())}]  ` +
          `Z[${f(lo.Z())} ..${f(hi.Z())}]   ` +
          `(${f(cx)},${f(cy)},${f(cz)})`,
      );
    } catch (e) {
      console.log(name.padEnd(28) + "  FAILED :: " + (e as Error).message);
    }
  }
}

main().catch((e) => {
  console.error(`HARNESS ERROR: ${(e as Error).stack ?? e}`);
  process.exit(1);
});
