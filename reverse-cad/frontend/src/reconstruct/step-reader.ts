/**
 * STEP file import via OCCT STEPControl_Reader.
 *
 * Returns a single TopoDS_Shape combining all roots in the file.
 * The caller is responsible for deleting the shape.
 */
import type { OpenCascadeInstance, TopoDS_Shape } from "opencascade.js";

type OcAny = OpenCascadeInstance & Record<string, unknown>;

const toInt = (v: unknown): number =>
  typeof v === "number" ? v : ((v as { value: number }).value ?? -1);

export function readStepBytes(oc: OpenCascadeInstance, bytes: Uint8Array): TopoDS_Shape {
  const ocAny = oc as OcAny;
  const ocFs = ocAny.FS as {
    writeFile(p: string, d: Uint8Array): void;
    unlink(p: string): void;
  };

  const vpath = "/reconstruct-input.step";
  ocFs.writeFile(vpath, bytes);

  const reader = new oc.STEPControl_Reader_1();

  try {
    const readStatus = reader.ReadFile(vpath);
    ocFs.unlink(vpath);

    // IFSelect_RetDone = 1
    if (toInt(readStatus) !== 1) {
      throw new Error(`STEPControl_Reader.ReadFile failed (status ${toInt(readStatus)})`);
    }

    const progress = new oc.Message_ProgressRange_1();
    reader.TransferRoots(progress);
    progress.delete();

    return reader.OneShape();
  } finally {
    reader.delete();
  }
}
