import { describe, expect, it } from "vitest";
import type { RecentProject } from "../api";
import {
  canOpen, filterProjects, formatBytes, formatDay, formatTime, formatsIn, groupByMonth, nameFromFile, shortFolder, withoutPicture,
} from "./recentProjects";

const at = (text: string) => new Date(text).getTime();
const project = (over: Partial<RecentProject>): RecentProject => ({
  id: "0123456789abcdef", name: "Bracket", named: true, parametric: false, fileName: "bracket-20261001-0900.step", format: "STEP",
  bytes: 302058, at: at("2026-10-01T09:00:00"), folder: null, origin: "download", thumbAt: null, script: false, copies: 1, ...over,
});
const LIST: RecentProject[] = [
  project({ id: "a", name: "Water control valve assembly", fileName: "water-control-valve-assembly-tested-20261006.step", at: at("2026-10-06T11:21:21"), bytes: 2994570, folder: "Y:\\Sanjai J\\2D to 3D\\new objects\\object 1\\whole object", origin: "folder" }),
  project({ id: "b", name: "Model Mania 2006 knob phase 1", fileName: "model-mania-2006-knob-phase-1-parametric-20261002-1012.FCStd", format: "FCStd", parametric: true, at: at("2026-10-02T10:12:00"), script: true, thumbAt: 5 }),
  project({ id: "c", name: "Unnamed object", named: false, fileName: "create-a-3d-model-of-this-image-20260924-1445.step", at: at("2026-09-24T14:45:41"), folder: "Y:\\Sanjai J\\2D to 3D\\Output Step file", origin: "folder" }),
  project({ id: "d", name: "Fan shroud", fileName: "fan-shroud-20260922-1203.stl", format: "STL", at: at("2026-09-22T12:03:03") }),
];

describe("how a recent project is read out", () => {
  it("gives sizes in KB and MB, dates as a title block writes them", () => {
    expect([302058, 2994570, 15 * 1024 * 1024, 900, 0].map(formatBytes)).toEqual(["295 KB", "2.9 MB", "15 MB", "1 KB", "0 KB"]);
    expect([formatDay(at("2026-10-06T11:21:21")), formatTime(at("2026-10-06T11:21:21"))]).toEqual(["06 Oct 2026", "11:21"]);
    expect(formatTime(at("2026-10-06T09:05:00"))).toBe("09:05");
  });

  it("shortens a folder to its last two names, and leaves a short one whole", () => {
    expect(shortFolder("Y:\\Sanjai J\\2D to 3D\\new objects\\object 1\\whole object")).toBe("…\\object 1\\whole object");
    expect(shortFolder("D:\\CAD\\exports")).toBe("D:\\CAD\\exports");
    expect(shortFolder("/home/user/cad/exports/2026")).toBe("…\\exports\\2026");
  });
});

describe("the list on the page", () => {
  it("is cut where the month changes, newest first", () => {
    expect(groupByMonth(LIST).map((g) => [g.label, g.items.map((p) => p.id)])).toEqual([
      ["October 2026", ["a", "b"]],
      ["September 2026", ["c", "d"]],
    ]);
    expect(groupByMonth([])).toEqual([]);
  });

  it("offers the formats that occur, in a fixed order", () => {
    expect(formatsIn(LIST)).toEqual(["STEP", "FCStd", "STL"]);
    expect(formatsIn([project({ format: "BREP" }), project({ format: "IGES" })])).toEqual(["IGES", "BREP"]);
  });

  it("is searched by name, file and folder — every word typed must occur", () => {
    expect(filterProjects(LIST, "valve", null).map((p) => p.id)).toEqual(["a"]);
    expect(filterProjects(LIST, "  KNOB  mania ", null).map((p) => p.id)).toEqual(["b"]);
    expect(filterProjects(LIST, "output step", null).map((p) => p.id)).toEqual(["c"]);
    expect(filterProjects(LIST, "valve knob", null)).toEqual([]);
    expect(filterProjects(LIST, "", "STEP").map((p) => p.id)).toEqual(["a", "c"]);
    expect(filterProjects(LIST, "fan", "STEP")).toEqual([]);
    expect(filterProjects(LIST, "", null)).toHaveLength(4);
  });

  it("opens what the workbench can show, and renders pictures of what the kernel can read", () => {
    expect(LIST.map((p) => canOpen(p))).toEqual([true, true, true, true]);
    expect(canOpen(project({ format: "FCStd" }))).toBe(false);
    expect(canOpen(project({ format: "IGES" }))).toBe(false);
    expect(withoutPicture([...LIST, project({ id: "e", format: "FCStd" })]).map((p) => p.id)).toEqual(["a", "c", "d"]);
  });
});

describe("an imported file's name", () => {
  it("is the object's name when the file is called after it", () => {
    expect(nameFromFile("water-control-valve-assembly-tested-20261006.step")).toBe("Water control valve assembly tested");
    expect(nameFromFile("C:\\Users\\me\\Downloads\\Pump_Housing (2).STP")).toBe("Pump Housing");
    expect(nameFromFile("gear-housing-parametric-20261013-0915.FCStd")).toBe("Gear housing");
  });

  it("is nothing when the file is called after the request that made it", () => {
    for (const f of ["create-a-3d-model-of-this-image-20260924-1445.step", "bnc-arc-model-20260930-1524.step", "anvil-draw-3d-model-20261015-1130.step", "model.step", "step (3).step", "-20261001-0900.step"]) {
      expect(nameFromFile(f)).toBe("");
    }
  });
});
