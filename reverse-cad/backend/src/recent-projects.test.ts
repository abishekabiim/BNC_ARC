/**
 * Recent Projects (recent-projects.ts): the files the user downloaded, from the folders they keep
 * them in and from what the app recorded - each file once, under its object's name.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { describe, expect, it } from "vitest";
import {
  addFolder, formatOf, idOfBytes, isObjectName, isProjectId, listRecentProjects, objectName, recentFile,
  recentScript, recordDownload, removeFolder, removeProject, renameProject, restoreHidden, saveThumb, thumbFile,
} from "./recent-projects";

const tmp = (what: string) => fs.mkdtempSync(path.join(os.tmpdir(), `arc-recent-${what}-`));
const step = (n: number) => Buffer.from("ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n" + `#1 = CARTESIAN_POINT('', (${n}., 0., 0.));\n`.repeat(8) + "ENDSEC;\nEND-ISO-10303-21;\n", "latin1");
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
/** A file in a folder, last written at a given time (what a browser download looks like after it was moved). */
function put(folder: string, name: string, data: Buffer, when: string): string {
  const file = path.join(folder, name);
  fs.writeFileSync(file, data);
  const t = new Date(when);
  fs.utimesSync(file, t, t);
  return file;
}

describe("the object's name, as far as a file name tells it", () => {
  it("is the file's stem without the time the app stamps on a download", () => {
    expect(objectName("water-control-valve-assembly-tested-20261006.step")).toEqual({ name: "Water control valve assembly tested", named: true, parametric: false });
    expect(objectName("model-mania-2006-knob-phase-1-20261013-1012.step")).toEqual({ name: "Model mania 2006 knob phase 1", named: true, parametric: false });
    expect(objectName("Pump_Housing (2).STP")).toEqual({ name: "Pump Housing", named: true, parametric: false });
  });

  it("says a parametric export is one, and leaves the word out of the name", () => {
    expect(objectName("gear-housing-parametric-20261013-0915.FCStd")).toEqual({ name: "Gear housing", named: true, parametric: true });
  });

  it("is not the request that was typed, nor the app's stand-in for no name at all", () => {
    for (const file of [
      "create-a-3d-model-of-this-image-20260924-1445.step", "bnc-arc-model-20260930-1524.step", "anvil-draw-3d-model-20261015-1130.step",
      "make-a-model-from-this-drawing-20261001-0900.stl", "model.step", "step (3).step", "-20261001-0900.step",
    ]) {
      expect(objectName(file)).toMatchObject({ name: "Unnamed object", named: false });
    }
    expect(isObjectName("create a 3D model of this image")).toBe(false);
    expect(isObjectName("Model Mania 2006 knob phase 1")).toBe(true);
  });

  it("knows a model file by its extension", () => {
    expect([".step", ".STP", ".stl", ".FCStd", ".igs", ".iges", ".brep"].map((e) => formatOf(`a${e}`))).toEqual(["STEP", "STEP", "STL", "FCStd", "IGES", "IGES", "BREP"]);
    expect(formatOf("SKILL.md")).toBeNull();
    expect(formatOf("drawing.pdf")).toBeNull();
  });
});

describe("the folders downloads are kept in", () => {
  it("are listed as they are: every model file, newest first, nothing else", async () => {
    const dir = tmp("store"); const folder = tmp("folder");
    put(folder, "create-a-3d-model-of-this-image-20260924-1445.step", step(1), "2026-09-24T14:45:41");
    put(folder, "water-control-valve-assembly-tested-20261006.step", step(2), "2026-10-06T11:21:21");
    put(folder, "notes.txt", Buffer.from("not a model"), "2026-10-07T10:00:00");
    fs.mkdirSync(path.join(folder, "sub.step"));
    expect(await addFolder(folder, dir)).toBeNull();
    const list = await listRecentProjects(dir);
    expect(list.folders).toEqual([{ path: folder, ok: true, count: 2 }]);
    expect(list.projects.map((p) => [p.name, p.named, p.format, p.origin, p.folder, p.bytes])).toEqual([
      ["Water control valve assembly tested", true, "STEP", "folder", folder, step(2).length],
      ["Unnamed object", false, "STEP", "folder", folder, step(1).length],
    ]);
    expect(list.projects[0]!.at).toBe(new Date("2026-10-06T11:21:21").getTime());
    expect(list.projects.every((p) => isProjectId(p.id) && p.thumbAt === null && !p.script)).toBe(true);
  });

  it("are never written to: a name, a picture and a removal are kept beside the list", async () => {
    const dir = tmp("store"); const folder = tmp("folder");
    const file = put(folder, "create-a-3d-model-of-this-image-20260924-1445.step", step(1), "2026-09-24T14:45:41");
    await addFolder(folder, dir);
    const [p] = (await listRecentProjects(dir)).projects;
    expect(renameProject(p!.id, "  Flange   coupling ", dir)).toBe(true);
    expect(saveThumb(p!.id, png(), dir)).toBe(true);
    let [now] = (await listRecentProjects(dir)).projects;
    expect([now!.name, now!.named, typeof now!.thumbAt]).toEqual(["Flange coupling", true, "number"]);
    expect(thumbFile(p!.id, dir)).toBe(path.join(dir, "thumbs", `${p!.id}.png`));
    expect(recentFile(p!.id, dir)).toEqual({ file, fileName: path.basename(file) });

    // The name follows the file when it is renamed in its folder (it is known by its content).
    const moved = path.join(folder, "flange.step");
    fs.renameSync(file, moved);
    [now] = (await listRecentProjects(dir)).projects;
    expect([now!.id, now!.name, now!.fileName]).toEqual([p!.id, "Flange coupling", "flange.step"]);

    expect(removeProject(p!.id, dir)).toBe(true);
    const after = await listRecentProjects(dir);
    expect([after.projects.length, after.hidden]).toEqual([0, 1]);
    expect(fs.existsSync(moved)).toBe(true);
    expect(fs.readdirSync(folder)).toEqual(["flange.step"]);
    expect(restoreHidden(dir)).toBe(1);
    expect((await listRecentProjects(dir)).projects.map((q) => q.name)).toEqual(["Flange coupling"]);
  });

  it("say so when one cannot be read, and the rest of the list still comes", async () => {
    const dir = tmp("store"); const folder = tmp("folder"); const gone = tmp("gone");
    put(folder, "bracket-20261001-0900.step", step(3), "2026-10-01T09:00:00");
    await addFolder(folder, dir); await addFolder(gone, dir);
    fs.rmdirSync(gone);
    const list = await listRecentProjects(dir);
    expect(list.folders).toEqual([{ path: folder, ok: true, count: 1 }, { path: gone, ok: false, count: 0, error: "This folder was not found." }]);
    expect(list.projects.map((p) => p.name)).toEqual(["Bracket"]);
  });

  it("are given by their full path, once", async () => {
    const dir = tmp("store"); const folder = tmp("folder");
    expect(await addFolder("exports", dir)).toMatch(/full path/);
    expect(await addFolder("", dir)).toMatch(/full path/);
    expect(await addFolder(path.join(folder, "nowhere"), dir)).toBe("This folder was not found.");
    expect(await addFolder(put(folder, "a.step", step(1), "2026-10-01T09:00:00"), dir)).toBe("That is a file, not a folder.");
    expect(await addFolder(`"${folder}"`, dir)).toBeNull();
    expect(await addFolder(folder + path.sep, dir)).toBeNull();
    expect((await listRecentProjects(dir)).folders.map((f) => f.path)).toEqual([folder]);
    expect(removeFolder(folder, dir)).toBe(true);
    expect(removeFolder(folder, dir)).toBe(false);
    expect(await listRecentProjects(dir)).toEqual({ projects: [], folders: [], hidden: 0 });
    expect(fs.existsSync(path.join(folder, "a.step"))).toBe(true);
  });
});

describe("a download the app made", () => {
  it("is kept with its object's name, its picture and its script", async () => {
    const dir = tmp("store");
    const id = recordDownload({
      fileName: "create-a-3d-model-of-this-image-20261013-1012.step", data: step(5), name: "Model Mania 2006 knob phase 1",
      script: "knob = box(92, 60, 32)\nknob\n", thumb: png(), at: 1_791_800_000_000,
    }, dir);
    expect(id).toBe(idOfBytes(step(5)));
    const list = await listRecentProjects(dir);
    expect(list.projects).toEqual([{
      id, name: "Model Mania 2006 knob phase 1", named: true, parametric: false,
      fileName: "create-a-3d-model-of-this-image-20261013-1012.step", format: "STEP", bytes: step(5).length,
      at: 1_791_800_000_000, folder: null, origin: "download", thumbAt: expect.any(Number), script: true, copies: 1,
    }]);
    expect(recentScript(id!, dir)).toBe("knob = box(92, 60, 32)\nknob\n");
    expect(fs.readFileSync(recentFile(id!, dir)!.file).equals(step(5))).toBe(true);
  });

  it("is not named after the request that was typed", async () => {
    const dir = tmp("store");
    recordDownload({ fileName: "create-a-3d-model-of-this-image-20261013-1012.step", data: step(5), name: "create a 3D model of this image" }, dir);
    expect((await listRecentProjects(dir)).projects.map((p) => [p.name, p.named])).toEqual([["Unnamed object", false]]);
  });

  it("is one entry with the same file found later in a watched folder", async () => {
    const dir = tmp("store"); const folder = tmp("folder");
    const id = recordDownload({ fileName: "gear-housing-20261013-1012.step", data: step(6), name: "Gear housing", thumb: png(), at: 1_791_800_000_000 }, dir);
    put(folder, "gear housing final.step", step(6), "2026-10-13T10:12:00");
    put(folder, "other-part-20261012-0900.step", step(7), "2026-10-12T09:00:00");
    await addFolder(folder, dir);
    const list = await listRecentProjects(dir);
    expect(list.projects.map((p) => [p.id === id, p.name, p.fileName, p.origin, p.folder, p.thumbAt !== null])).toEqual([
      [true, "Gear housing", "gear housing final.step", "download", folder, true],
      [false, "Other part", "other-part-20261012-0900.step", "folder", folder, false],
    ]);
  });

  it("goes when it is removed - the app's own copy, not a file of the user's", async () => {
    const dir = tmp("store");
    const id = recordDownload({ fileName: "bracket-20261013-1012.stl", data: step(8), script: "b = box(1, 1, 1)\nb\n", thumb: png() }, dir)!;
    const kept = recentFile(id, dir)!.file;
    expect(removeProject(id, dir)).toBe(true);
    expect([fs.existsSync(kept), recentFile(id, dir), recentScript(id, dir), thumbFile(id, dir)]).toEqual([false, null, null, null]);
    expect((await listRecentProjects(dir)).projects).toEqual([]);
    // Downloaded again, it is back.
    recordDownload({ fileName: "bracket-20261013-1100.stl", data: step(8) }, dir);
    expect((await listRecentProjects(dir)).projects.map((p) => [p.name, p.format])).toEqual([["Bracket", "STL"]]);
  });

  it("is refused when it is not a model, and ids that are not ids reach nothing", () => {
    const dir = tmp("store");
    expect(recordDownload({ fileName: "SKILL.md", data: Buffer.from("# standards") }, dir)).toBeNull();
    expect(recordDownload({ fileName: "empty.step", data: Buffer.alloc(0) }, dir)).toBeNull();
    for (const bad of ["", "..", "../index", "0123456789ABCDEF", "0123456789abcdef0", "0123456789abcde"]) {
      expect(isProjectId(bad)).toBe(false);
      expect([recentFile(bad, dir), recentScript(bad, dir), thumbFile(bad, dir), saveThumb(bad, png(), dir), renameProject(bad, "x", dir), removeProject(bad, dir)])
        .toEqual([null, null, null, false, false, false]);
    }
    // A well-formed id that names nothing is not given a picture or a name either.
    expect([saveThumb("0123456789abcdef", png(), dir), renameProject("0123456789abcdef", "x", dir)]).toEqual([false, false]);
    expect(saveThumb(recordDownload({ fileName: "a.step", data: step(9) }, dir)!, Buffer.from("not a picture"), dir)).toBe(false);
  });
});

describe("the same object downloaded again", () => {
  // Every STEP export is another file (its header carries the time), so the same part downloaded twice,
  // or once from the app and once found in a folder, is two entries - shown as ONE card.
  it("is one card: the newest download, with how many there are", async () => {
    const dir = tmp("store"); const folder = tmp("folder");
    const older = recordDownload({ fileName: "steel-omega-clamp-bracket-r30-20261021-1616.step", data: step(10), name: "steel omega clamp bracket R30", at: 1_792_000_000_000 }, dir)!;
    const newest = recordDownload({ fileName: "steel-omega-clamp-bracket-r30-20261021-1728.step", data: step(11), name: "Steel Omega Clamp Bracket R30", at: 1_792_000_900_000 }, dir)!;
    put(folder, "steel-omega-clamp-bracket-r30-20261010-0900.step", step(12), "2026-10-10T09:00:00");
    recordDownload({ fileName: "knob-20261021-1500.step", data: step(13), name: "Knob", at: 1_792_000_500_000 }, dir);
    // Two files nobody named are two objects, not one.
    put(folder, "create-a-3d-model-of-this-image-20260924-1445.step", step(14), "2026-09-24T14:45:00");
    put(folder, "create-a-3d-model-of-this-image-20260924-1255.step", step(15), "2026-09-24T12:55:00");
    await addFolder(folder, dir);
    const list = await listRecentProjects(dir);
    expect(list.projects.map((p) => [p.name, p.copies])).toEqual([
      ["Steel Omega Clamp Bracket R30", 3],
      ["Knob", 1],
      ["Unnamed object", 1],
      ["Unnamed object", 1],
    ]);
    expect(list.projects[0]!.id).toBe(newest);
    expect(list.projects.some((p) => p.id === older)).toBe(false);
  });

  it("is taken off the list as a whole - the next older one does not take its place", async () => {
    const dir = tmp("store"); const folder = tmp("folder");
    const kept = recordDownload({ fileName: "cradle-20261021-1200.step", data: step(20), name: "Cradle", at: 1_792_000_000_000 }, dir)!;
    const newest = recordDownload({ fileName: "cradle-20261022-0900.step", data: step(21), name: "Cradle", at: 1_792_100_000_000 }, dir)!;
    const file = put(folder, "cradle-20260924-1255.step", step(22), "2026-09-24T12:55:00");
    recordDownload({ fileName: "knob-20261021-1500.step", data: step(23), name: "Knob", at: 1_792_000_500_000 }, dir);
    await addFolder(folder, dir);
    const copy = recentFile(kept, dir)!.file;
    // (the page lists before anything is removed: that is when the folder's files become known)
    expect((await listRecentProjects(dir)).projects.map((p) => [p.name, p.copies])).toEqual([["Cradle", 3], ["Knob", 1]]);
    expect(removeProject(newest, dir)).toBe(true);
    const after = await listRecentProjects(dir);
    expect(after.projects.map((p) => p.name)).toEqual(["Knob"]);
    expect(after.hidden).toBe(1);                              // (the folder's file: hidden, not touched)
    expect([fs.existsSync(copy), fs.existsSync(file)]).toEqual([false, true]);
  });

  it("is renamed as a whole, so that it stays one card", async () => {
    const dir = tmp("store");
    recordDownload({ fileName: "bracket-20261021-1200.step", data: step(30), name: "Bracket", at: 1_792_000_000_000 }, dir);
    const newest = recordDownload({ fileName: "bracket-20261022-0900.step", data: step(31), name: "Bracket", at: 1_792_100_000_000 }, dir)!;
    expect(renameProject(newest, "Twin upright U-back bracket", dir)).toBe(true);
    expect((await listRecentProjects(dir)).projects.map((p) => [p.name, p.copies])).toEqual([["Twin upright U-back bracket", 2]]);
  });
});
