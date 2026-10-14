import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { McpRequest } from "./mcp-queue";
import { saveDrawingModel, nameFromPrompt, slugifyObjectName, formatIndexRow, storedSheets, INDEX_HEADER } from "./reference-save";
import { listReferenceFolders, parseIndexAliases } from "./reference-folders";

let tmp: string;
let uploads: string;
const now = () => new Date("2026-09-04T10:30:00Z");

function req(over: Partial<McpRequest> = {}): McpRequest {
  return { id: "9", prompt: "create a exact 3D model of this image", effort: "high", status: "done", createdAt: 1, attempts: 1, ...over };
}

/** A fake upload: two pages, the first with a PDF text layer beside it. */
function uploadPages(): string[] {
  const p1 = path.join(uploads, "req-1-p1.jpg");
  const p2 = path.join(uploads, "req-1-p2.png");
  fs.writeFileSync(p1, Buffer.from("jpeg-bytes"));
  fs.writeFileSync(p1.replace(/\.jpg$/, ".txt"), "# drawing.pdf p.1\n120 Ø10 THRU\nR5\n");
  fs.writeFileSync(p2, Buffer.from("png-bytes"));
  return [p1, p2];
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "arc-save-"));
  uploads = path.join(tmp, "uploads");
  fs.mkdirSync(uploads);
});
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

describe("nameFromPrompt / slugifyObjectName", () => {
  it("finds the part in a prompt and ignores the words that only ask for a model", () => {
    expect(nameFromPrompt("create a exact 3D model of this image")).toBeNull();
    expect(nameFromPrompt("build the flange plate from this pdf")).toBe("flange plate");
    expect(nameFromPrompt("Pillar Bracket, drawing attached")).toBe("pillar bracket");
    expect(slugifyObjectName("Pillar Bracket (rev B)")).toBe("pillar-bracket-rev-b");
    expect(slugifyObjectName("***")).toBe("object");
  });
});

describe("formatIndexRow", () => {
  it("fills the columns the existing table has, keeping the name in column 2 for the alias parser", () => {
    expect(formatIndexRow(INDEX_HEADER, "pillar-bracket", "Pillar Bracket", "note"))
      .toBe("| `pillar-bracket` | Pillar Bracket | 1 | Pillar Bracket | note |\n");
    const threeCol = "# idx\n\n| Folder | Aliases | Notes |\n|---|---|---|\n";
    expect(formatIndexRow(threeCol, "gear", "Gear", "note")).toBe("| `gear` | Gear | note |\n");
    // No recognisable header → the standard five columns.
    expect(formatIndexRow("", "gear", "Gear", "n").split("|")).toHaveLength(7);
  });
});

describe("the sheets a stored part was built from", () => {
  it("are named once each, however often the same drawing was uploaded", () => {
    const refs = path.join(tmp, "references");
    const dir = path.join(refs, "pillar-bracket", "image");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "pillar-bracket-1.jpg"), "sheet A");
    fs.writeFileSync(path.join(dir, "pillar-bracket-2.png"), "sheet B");
    fs.writeFileSync(path.join(dir, "pillar-bracket-3.jpg"), "sheet A");   // the same drawing, sent again for a rebuild
    fs.writeFileSync(path.join(dir, "pillar-bracket-1.txt"), "120 Ø10 THRU");
    expect(storedSheets(refs, "Pillar Bracket")).toEqual({ slug: "pillar-bracket", files: ["pillar-bracket-2.png", "pillar-bracket-3.jpg"] });
    expect(storedSheets(refs, "Pillar Bracket", 1).files).toEqual(["pillar-bracket-3.jpg"]);
  });

  it("are none for a part the library does not hold, or one with no name", () => {
    expect(storedSheets(path.join(tmp, "references"), "Gear").files).toEqual([]);
    expect(storedSheets(path.join(tmp, "references"), undefined)).toEqual({ slug: "", files: [] });
  });
});

describe("the run's dimension report", () => {
  const report = { changed: false, summary: "All callouts agree.", callouts: [{ callout: "120", what: "length", parameter: null, model: 120, drawing: 120, status: "ok" }] };

  it("is kept beside the model, and SKILL.md says to send it with the push", () => {
    const [p1] = uploadPages();
    const refs = path.join(tmp, "references");
    saveDrawingModel({ req: req({ imagePath: p1 }), model: { dsl: "x" }, target: { name: "Pillar Bracket" }, report, referencesRoot: refs, now });
    const dir = path.join(refs, "pillar-bracket");
    expect(JSON.parse(fs.readFileSync(path.join(dir, "report.json"), "utf8"))).toEqual(report);
    expect(fs.readFileSync(path.join(dir, "SKILL.md"), "utf8")).toMatch(/When `report\.json` is here .* send its content as `report`/);
  });

  it("of an earlier model does not stay beside a rebuild that wrote none", () => {
    const [p1] = uploadPages();
    const refs = path.join(tmp, "references");
    const base = { model: { dsl: "x" }, target: { name: "Pillar Bracket" }, referencesRoot: refs, now };
    saveDrawingModel({ ...base, req: req({ imagePath: p1 }), report });
    saveDrawingModel({ ...base, req: req({ id: "10", imagePath: p1 }) });
    expect(fs.readFileSync(path.join(refs, "pillar-bracket", "report.json"), "utf8")).toBe("");   // (read as "no report")
    saveDrawingModel({ ...base, req: req({ id: "11", imagePath: p1 }), target: { name: "Gear" } });
    expect(fs.existsSync(path.join(refs, "gear", "report.json"))).toBe(false);
  });
});

describe("saveDrawingModel", () => {
  it("writes the folder the library check can show: cad/<slug>.dsl, image/, target.json, SKILL.md, INDEX row", () => {
    const [p1, p2] = uploadPages();
    const registered: Array<[string, string]> = [];
    const refs = path.join(tmp, "references");
    const saved = saveDrawingModel({
      req: req({ imagePath: p1, imagePaths: [p1!, p2!] }),
      model: { dsl: "const a = box(120, 40, 60);\nasm = a;" },
      target: { name: "Pillar Bracket", w: 120, d: 40, h: 60, massG: 185, material: "Aluminium 6061", source: "title block" },
      referencesRoot: refs, now, register: (s, n) => registered.push([s, n]),
    })!;

    expect(saved.slug).toBe("pillar-bracket");
    expect(saved.name).toBe("Pillar Bracket");
    const dir = path.join(refs, "pillar-bracket");
    expect(fs.readFileSync(path.join(dir, "cad", "pillar-bracket.dsl"), "utf8")).toBe("const a = box(120, 40, 60);\nasm = a;");
    expect(fs.readdirSync(path.join(dir, "image")).sort()).toEqual(["pillar-bracket-1.jpg", "pillar-bracket-1.txt", "pillar-bracket-2.png"]);
    expect(fs.readFileSync(path.join(dir, "image", "pillar-bracket-1.txt"), "utf8")).toMatch(/120 Ø10 THRU/);
    expect(JSON.parse(fs.readFileSync(path.join(dir, "target.json"), "utf8"))).toMatchObject({ name: "Pillar Bracket", w: 120, h: 60, massG: 185 });

    const skill = fs.readFileSync(path.join(dir, "SKILL.md"), "utf8");
    expect(skill).toMatch(/^# Pillar Bracket/);
    expect(skill).toMatch(/Push `cad\/pillar-bracket\.dsl`/);
    expect(skill).toMatch(/120 × 40 × 60 mm/);
    expect(skill).toMatch(/mass 185 g · Aluminium 6061/);
    expect(skill).toMatch(/- 2026-09-04 10:30 — request #9/);

    // The library check parses the row and sees a folder it can show.
    const index = fs.readFileSync(path.join(refs, "INDEX.md"), "utf8");
    expect(parseIndexAliases(index).get("pillar-bracket")).toEqual(["pillar bracket"]);
    const folder = listReferenceFolders(refs).find((f) => f.name === "pillar-bracket")!;
    expect(folder.skillPath).toBeTruthy();
    expect(folder.dslPaths.map((p) => path.basename(p))).toEqual(["pillar-bracket.dsl"]);
    expect(registered).toEqual([["pillar-bracket", "Pillar Bracket"]]);
  });

  it("re-saving the same part overwrites the geometry, appends a revision and keeps one INDEX row", () => {
    const [p1] = uploadPages();
    const refs = path.join(tmp, "references");
    const base = { req: req({ imagePath: p1, imagePaths: [p1!] }), target: { name: "Pillar Bracket" }, referencesRoot: refs, now };
    saveDrawingModel({ ...base, model: { dsl: "v1" } });
    saveDrawingModel({ ...base, req: req({ id: "10", imagePath: p1, imagePaths: [p1!] }), model: { dsl: "v2" } });

    const dir = path.join(refs, "pillar-bracket");
    expect(fs.readFileSync(path.join(dir, "cad", "pillar-bracket.dsl"), "utf8")).toBe("v2");
    expect(fs.readFileSync(path.join(dir, "SKILL.md"), "utf8").match(/^- 2026-09-04 .* request #(\d+)/gm)?.length).toBe(2);
    expect(fs.readdirSync(path.join(dir, "image")).filter((f) => f.endsWith(".jpg")).sort()).toEqual(["pillar-bracket-1.jpg", "pillar-bracket-2.jpg"]);
    const rows = fs.readFileSync(path.join(refs, "INDEX.md"), "utf8").split("\n").filter((l) => l.includes("`pillar-bracket`"));
    expect(rows).toHaveLength(1);
  });

  it("appends to an INDEX.md another writer started, in that writer's column layout", () => {
    const [p1] = uploadPages();
    const refs = path.join(tmp, "references");
    fs.mkdirSync(refs);
    fs.writeFileSync(path.join(refs, "INDEX.md"), "# lib\n\n| Folder | Object | Parts | Aliases | Last revision |\n|---|---|---|---|---|\n| `four-lug-flange` | 4-lug flange | 1 | lug flange | 2026-09-04 r1 |\n");
    saveDrawingModel({ req: req({ imagePath: p1 }), model: { dsl: "x" }, target: { name: "Pillar Bracket" }, referencesRoot: refs, now });
    const index = fs.readFileSync(path.join(refs, "INDEX.md"), "utf8");
    expect(index).toMatch(/^\| `pillar-bracket` \| Pillar Bracket \| 1 \| Pillar Bracket \| 2D → 3D from uploaded drawing · 2026-09-04 10:30 · request #9 \|$/m);
    expect(parseIndexAliases(index).get("four-lug-flange")).toEqual(["4 lug flange"]); // the earlier row is untouched
    expect(parseIndexAliases(index).get("pillar-bracket")).toEqual(["pillar bracket"]);
  });

  it("names the folder from the prompt when the run sent no name, and falls back to drawing-<id>", () => {
    const [p1] = uploadPages();
    const refs = path.join(tmp, "references");
    const a = saveDrawingModel({ req: req({ prompt: "build the flange plate from this pdf", imagePath: p1 }), model: { dsl: "x" }, target: null, referencesRoot: refs, now })!;
    expect(a.slug).toBe("flange-plate");
    expect(fs.existsSync(path.join(refs, "flange-plate", "target.json"))).toBe(false);
    const b = saveDrawingModel({ req: req({ id: "42", imagePath: p1 }), model: { dsl: "x" }, target: { w: 10 }, referencesRoot: refs, now })!;
    expect(b.slug).toBe("drawing-42");
  });

  it("stores STEP pushes as cad/<slug>.step and skips requests with no image or no geometry", () => {
    const [p1] = uploadPages();
    const refs = path.join(tmp, "references");
    const step = saveDrawingModel({ req: req({ imagePath: p1 }), model: { stepData: Buffer.from("ISO-10303-21;").toString("base64") }, target: { name: "Gear" }, referencesRoot: refs, now })!;
    expect(step.modelFile).toBe("gear.step");
    expect(fs.readFileSync(path.join(refs, "gear", "cad", "gear.step"), "utf8")).toBe("ISO-10303-21;");
    expect(saveDrawingModel({ req: req(), model: { dsl: "x" }, target: null, referencesRoot: refs })).toBeNull(); // text prompt
    expect(saveDrawingModel({ req: req({ imagePath: p1 }), model: {}, target: null, referencesRoot: refs })).toBeNull(); // nothing pushed
  });

  it("keeps saving when one attached image cannot be copied", () => {
    const [p1] = uploadPages();
    const refs = path.join(tmp, "references");
    const logs: string[] = [];
    const saved = saveDrawingModel({
      req: req({ imagePath: p1, imagePaths: [p1!, path.join(uploads, "missing.png")] }),
      model: { dsl: "x" }, target: { name: "Clip" }, referencesRoot: refs, now, log: (m) => logs.push(m),
    })!;
    expect(saved.images).toEqual(["clip-1.jpg"]);
    expect(logs.some((l) => /could not copy .*missing\.png/.test(l))).toBe(true);
  });
});
