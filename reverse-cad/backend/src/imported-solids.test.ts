/**
 * The pieces of imported STEP files that model scripts keep as they are — kept on disk by key
 * (imported-solids.ts). A script that names a piece is only as good as this folder.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { importedSolidFile, isSolidKey, missingSolids, saveImportedSolids, solidKeysIn } from "./imported-solids";

const STEP = "ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n" + "#1 = CARTESIAN_POINT('', (0., 0., 0.));\n".repeat(12) + "ENDSEC;\nEND-ISO-10303-21;\n";
const b64 = (text: string) => Buffer.from(text, "latin1").toString("base64");
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), "arc-solid-store-"));

const SCRIPT = `// bracket: read from the STEP file. Its dimensions are the parameters below.
d1 = Param.number("Hole diameter 6", 6, 1.2, 18, 0.1)
solid1 = box(40, 30, 10, "imported:0a1b2c3d4e5f6071")
solid2 = box(12, 12, 30, "imported:ffeeddccbbaa9988")
body1 = union(solid1, solid2)
again = box(40, 30, 10, "imported:0a1b2c3d4e5f6071")
body1
`;

describe("a kept piece's key", () => {
  it("is hex, 8 to 40 digits: nothing that could reach outside the folder", () => {
    expect(isSolidKey("0a1b2c3d4e5f6071")).toBe(true);
    for (const bad of ["", "abc", "0A1B2C3D4E5F6071", "../package", "..%2f..%2fpackage", "0a1b2c3d4e5f6071.step", "0a1b2c3d/4e5f6071", 7, null, undefined]) {
      expect(isSolidKey(bad)).toBe(false);
    }
  });

  it("is read out of a script: every piece it names, once", () => {
    expect(solidKeysIn(SCRIPT)).toEqual(["0a1b2c3d4e5f6071", "ffeeddccbbaa9988"]);
    expect(solidKeysIn('b = box(10, 10, 10)\nb\n')).toEqual([]);
    expect(solidKeysIn('b = box(10, 10, 10, "imported:../../secret")\nb\n')).toEqual([]);
  });
});

describe("the folder of kept pieces", () => {
  it("takes what a conversion handed over, by key, as the STEP it is", () => {
    const dir = folder();
    const kept = saveImportedSolids({ "0a1b2c3d4e5f6071": b64(STEP) }, dir);
    expect(kept).toEqual(["0a1b2c3d4e5f6071"]);
    const file = importedSolidFile("0a1b2c3d4e5f6071", dir);
    expect(file).toBe(path.join(dir, "0a1b2c3d4e5f6071.step"));
    expect(fs.readFileSync(file!, "latin1")).toBe(STEP);
    expect(fs.readdirSync(dir)).toEqual(["0a1b2c3d4e5f6071.step"]);            // (no half-written file is left beside it)
  });

  it("creates itself, and leaves a piece that is already there as it is: same key, same geometry", () => {
    const dir = path.join(folder(), "not", "there", "yet");
    saveImportedSolids({ "0a1b2c3d4e5f6071": b64(STEP) }, dir);
    const first = fs.statSync(path.join(dir, "0a1b2c3d4e5f6071.step")).mtimeMs;
    saveImportedSolids({ "0a1b2c3d4e5f6071": b64(STEP.replace("0., 0., 0.", "9., 9., 9.")) }, dir);
    expect(fs.readFileSync(path.join(dir, "0a1b2c3d4e5f6071.step"), "latin1")).toBe(STEP);
    expect(fs.statSync(path.join(dir, "0a1b2c3d4e5f6071.step")).mtimeMs).toBe(first);
  });

  it("writes nothing under a name that is not a key, and nothing that is not a piece", () => {
    const dir = folder();
    const kept = saveImportedSolids({ "../escape": b64(STEP), "0a1b2c3d4e5f6071": "dG9vIHNob3J0", "ffeeddccbbaa9988": 42 }, dir);
    expect(kept).toEqual([]);
    expect(fs.readdirSync(dir)).toEqual([]);
    expect(fs.existsSync(path.join(dir, "..", "escape.step"))).toBe(false);
    expect(saveImportedSolids(undefined, dir)).toEqual([]);
    expect(saveImportedSolids("not a map", dir)).toEqual([]);
  });

  it("says which pieces of a script it does not have: such a script is not offered", () => {
    const dir = folder();
    expect(missingSolids(SCRIPT, dir)).toEqual(["0a1b2c3d4e5f6071", "ffeeddccbbaa9988"]);
    saveImportedSolids({ "0a1b2c3d4e5f6071": b64(STEP) }, dir);
    expect(missingSolids(SCRIPT, dir)).toEqual(["ffeeddccbbaa9988"]);
    saveImportedSolids({ "ffeeddccbbaa9988": b64(STEP) }, dir);
    expect(missingSolids(SCRIPT, dir)).toEqual([]);
    expect(importedSolidFile("../package", dir)).toBeNull();
    expect(importedSolidFile("deadbeefdeadbeef", dir)).toBeNull();
  });
});
