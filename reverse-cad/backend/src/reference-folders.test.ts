import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  briefLibrary,
  formatLibraryBriefing,
  listReferenceFolders,
  matchReferenceFolder,
  normalizeName,
  type ReferenceFolder,
} from "./reference-folders";

/** A folder that can actually be shown: a skill plus a stored DSL. */
function folder(name: string, over: Partial<ReferenceFolder> = {}): ReferenceFolder {
  return {
    name,
    dir: `/refs/${name}`,
    skillPath: `/refs/${name}/SKILL.md`,
    dslPaths: [`/refs/${name}/cad/${name.replace(/\s+/g, "-")}.dsl`],
    hasStepParts: false,
    aliases: [],
    ...over,
  };
}

const LIB = [
  folder("bmw x5"),
  folder("bmw 3 series"),
  folder("mountain cycle real"),
  folder("bike"),
  folder("bnc hub motor wheel", { aliases: ["in-wheel motor", "bnc wheel"] }),
  folder("animal cell", { aliases: ["cell", "eukaryotic cell"] }),
  folder("smartphone", { aliases: ["phone", "cell phone", "mobile"] }),
  folder("royal enfield"),
  folder("motorcycle engine", { aliases: ["bike engine", "single cylinder engine"] }),
  folder("pizza makeline", { aliases: ["pizza machine", "pizza line", "makeline"] }),
  folder("shape library"),
  folder("car", { skillPath: null, dslPaths: [] }),
  folder("porsche 911 turbo", { dslPaths: [] }),
];

describe("normalizeName", () => {
  it("drops the ask and keeps the object", () => {
    expect(normalizeName("Create a 3D model of a BMW X5!")).toEqual(["bmw", "x5"]);
    // The typo that actually reached the queue — filler matching is not spelling-sensitive.
    expect(normalizeName("craete a sugarcane machine")).toEqual(["sugarcane", "machine"]);
  });
});

describe("matchReferenceFolder", () => {
  it("matches an exact folder name", () => {
    expect(matchReferenceFolder("create a pizza makeline", LIB).hit?.name).toBe("pizza makeline");
  });

  it("matches a leading subset and an archival suffix", () => {
    expect(matchReferenceFolder("mountain cycle", LIB).hit?.name).toBe("mountain cycle real");
    expect(matchReferenceFolder("make a porsche 911", LIB).hit).toBeNull(); // no geometry to show
  });

  it("honours the user's canonical mappings over the generic rule", () => {
    // "bmw" is a leading subset of BOTH bmw folders; the user fixed it to x5.
    expect(matchReferenceFolder("create a bmw", LIB).hit?.name).toBe("bmw x5");
    expect(matchReferenceFolder("build me a car", LIB).hit?.name).toBe("bmw x5");
    // A full name still beats the canonical shorthand.
    expect(matchReferenceFolder("bmw 3 series", LIB).hit?.name).toBe("bmw 3 series");
  });

  it("finds a folder name embedded in a longer prompt", () => {
    expect(matchReferenceFolder("a red royal enfield with panniers", LIB).hit?.name).toBe("royal enfield");
  });

  it("treats a single shared word as NO match, and lists it as a near miss", () => {
    // INDEX.md: "a wheel" is not `bnc hub motor wheel` — that folder is one
    // specific in-wheel motor, not any wheel.
    const m = matchReferenceFolder("create a wheel", LIB);
    expect(m.hit).toBeNull();
    expect(m.near).toContain("bnc hub motor wheel");
  });

  it("matches a COMPLETE alias, but only below every folder-name rule", () => {
    // The example the worker prompt gives for the 80 % rule.
    expect(matchReferenceFolder("pizza machine", LIB).hit?.name).toBe("pizza makeline");
    // INDEX.md: a motorcycle is not an engine — "bike engine" is the engine,
    // and must never reach `royal enfield`.
    expect(matchReferenceFolder("bike engine", LIB).hit?.name).toBe("motorcycle engine");
    // A one-word alias must BE the prompt; matched inside a longer one,
    // "cell phone" would resolve to `animal cell`.
    expect(matchReferenceFolder("cell phone", LIB).hit?.name).toBe("smartphone");
    expect(matchReferenceFolder("a cell", LIB).hit?.name).toBe("animal cell");
  });

  it("flags an edit of the live model instead of hunting for an object", () => {
    // The user rule: "change wheel to big size" edits the model on screen.
    const edit = matchReferenceFolder("change wheel to big size", LIB);
    expect(edit.isEdit).toBe(true);
    expect(matchReferenceFolder("make it taller", LIB).isEdit).toBe(true);
    expect(matchReferenceFolder("add a mirror to the bike", LIB).isEdit).toBe(true);
    // Creation verbs are not edits, even when they share the sentence shape.
    expect(matchReferenceFolder("create a bmw", LIB).isEdit).toBe(false);
    expect(matchReferenceFolder("build me a pizza makeline", LIB).isEdit).toBe(false);
  });

  it("never returns a folder with nothing to show, or the shape recipe library", () => {
    // `car` has no SKILL.md and no DSL — the canonical mapping must skip it and
    // land on bmw x5; `shape library` is recipes, never an object.
    expect(matchReferenceFolder("car", LIB).hit?.name).toBe("bmw x5");
    expect(matchReferenceFolder("shape library", LIB).hit).toBeNull();
  });

  it("reports a fresh build for an object nobody has modelled", () => {
    const m = matchReferenceFolder("create a sugarcane machine", LIB);
    expect(m.hit).toBeNull();
    expect(m.reason).toMatch(/no folder name matches/);
  });
});

describe("formatLibraryBriefing", () => {
  it("names the stored file and orders the push first on a hit", () => {
    const text = formatLibraryBriefing(matchReferenceFolder("pizza makeline", LIB), "/");
    expect(text).toMatch(/folder hit — `pizza makeline`/);
    expect(text).toMatch(/pizza-makeline\.dsl/);
    expect(text).toMatch(/FIRST ACTION: push/);
  });

  it("orders online research on a miss and warns off the near misses", () => {
    const text = formatLibraryBriefing(matchReferenceFolder("create a wheel", LIB), "/");
    expect(text).toMatch(/no folder hit/);
    expect(text).toMatch(/research the real object online/);
    expect(text).toMatch(/`bnc hub motor wheel`/);
  });

  it("orders an in-place edit — never a fresh build — for an edit prompt", () => {
    const text = formatLibraryBriefing(matchReferenceFolder("change wheel to big size", LIB), "/");
    expect(text).toMatch(/this is an EDIT, not a new object/);
    expect(text).toMatch(/Do NOT start a fresh build/);
    expect(text).not.toMatch(/research the real object online/);
  });
});

describe("listReferenceFolders / briefLibrary", () => {
  it("reads folders off disk and classifies what can be shown", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "arc-refs-"));
    fs.mkdirSync(path.join(root, "widget", "cad"), { recursive: true });
    fs.writeFileSync(path.join(root, "widget", "SKILL.md"), "# widget");
    fs.writeFileSync(path.join(root, "widget", "cad", "widget.dsl"), "box(1,1,1)");
    fs.mkdirSync(path.join(root, "photos only"), { recursive: true });

    const found = listReferenceFolders(root);
    expect(found.map((f) => f.name).sort()).toEqual(["photos only", "widget"]);
    expect(found.find((f) => f.name === "widget")!.dslPaths).toHaveLength(1);
    expect(found.find((f) => f.name === "photos only")!.skillPath).toBeNull();

    expect(briefLibrary({ prompt: "make a widget", hasImage: false, referencesDir: root, repoRoot: root }))
      .toMatch(/folder hit — `widget`/);
    // A photo is the spec — the folder library must stay out of it entirely.
    expect(briefLibrary({ prompt: "make a widget", hasImage: true, referencesDir: root, repoRoot: root })).toBeNull();
    // A missing library is not an error; the run just looks things up itself.
    expect(briefLibrary({ prompt: "x", hasImage: false, referencesDir: path.join(root, "nope"), repoRoot: root })).toBeNull();

    fs.rmSync(root, { recursive: true, force: true });
  });
});
