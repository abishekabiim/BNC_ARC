/**
 * The modelling standard a parametric model is written to: a team's skill file.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STANDARDS_DIR, activeStandards, activeStandardsText, checkRules, loadStandards, parseStandards, resetStandards, standardsForJob } from "./standards";

const shipped = (name: string) => fs.readFileSync(path.join(STANDARDS_DIR, name), "utf8");

describe("the files shipped with the app", () => {
  it("the default: a skill file whose every rule is understood", () => {
    const s = parseStandards(shipped("SKILL.md"), "SKILL.md");
    expect(s.name).toBe("bnc-parametric-standard");
    expect(s.version).toBe("1");
    expect(s.description).toMatch(/^How BNC ARC writes a parametric model/);
    expect(s.hasRules).toBe(true);
    expect(s.problems).toEqual([]);
    // it describes what the converter does anyway: nothing renamed, no table, arcs for facets
    expect(s.rules.names).toBeUndefined();
    expect(s.rules.parameter_table).toBe(false);
    expect(s.rules.sketches).toEqual({ arcs_for_facets: true });
    expect(s.rules.parameters?.labels?.hole_diameter).toBe("Hole diameter {value}");
  });

  it("the example company standard: names, labels, a parameter table, strict requirements", () => {
    const s = parseStandards(shipped("EXAMPLE-company-standard.md"), "EXAMPLE-company-standard.md");
    expect(s.problems).toEqual([]);
    expect(s.rules.names?.pad).toBe("Boss-Extrude{n}");
    expect(s.rules.names?.sketch).toBe("SK_{feature}");
    expect(s.rules.parameter_table).toEqual({ name: "Parameters", include: ["lengths", "counts", "blends", "diameters"] });
    expect(s.rules.require).toEqual({ fully_constrained_sketches: true, no_fixed_geometry: true, max_volume_deviation_pct: 0.1 });
    expect(s.rules.document?.company).toBe("BNC Motors");
  });
});

describe("a file somebody wrote", () => {
  it("says what it did not understand, and passes on only what it did", () => {
    const problems: string[] = [];
    const rules = checkRules({
      names: { pad: "Boss{n}", sketch: "SK_{feature}_{oops}", widget: "W{n}" },
      parameters: { labels: { diameter: "DIA {value}", height: "H {size}" }, max: 0 },
      parameter_table: { name: "1st table", include: ["lengths", "angles"] },
      require: { fully_constrained_sketches: "yes", max_volume_deviation_pct: 0.2 },
      colours: { body: "red" },
    }, problems);
    expect(rules).toEqual({
      names: { pad: "Boss{n}" },
      parameters: { labels: { diameter: "DIA {value}" } },
      parameter_table: { include: ["lengths"] },
      require: { max_volume_deviation_pct: 0.2 },
    });
    expect(problems.join("\n")).toMatch(/unknown rule "colours"/);
    expect(problems.join("\n")).toMatch(/unknown rule "names\.widget"/);
    expect(problems.join("\n")).toMatch(/"names\.sketch" uses \{oops\}/);
    expect(problems.join("\n")).toMatch(/"parameters\.labels\.height" uses \{size\}/);
    expect(problems.join("\n")).toMatch(/"parameters\.max" must be a number from 1 to 200/);
    expect(problems.join("\n")).toMatch(/"parameter_table\.name" must start with a letter/);
    expect(problems.join("\n")).toMatch(/"angles" — only lengths, counts, blends, diameters exist/);
    expect(problems.join("\n")).toMatch(/"require\.fully_constrained_sketches" must be true or false/);
  });

  it("prose with no rules block is still a standard - for the ARC engine - and says the converter keeps its defaults", () => {
    const s = parseStandards("---\nname: house-rules\ndescription: >\n  Bosses first,\n  cuts after.\n---\n\n# How we model\n\nBosses before cuts.\n", "house.md");
    expect(s.name).toBe("house-rules");
    expect(s.description).toBe("Bosses first, cuts after.");
    expect(s.hasRules).toBe(false);
    expect(s.rules).toEqual({});
    expect(s.problems[0]).toMatch(/no rules block/);
  });

  it("the rules alone, as JSON, are a standard too", () => {
    const s = parseStandards('{ "name": "drawing-office", "version": 3, "names": { "pocket": "Cut{n}" } }', "office.json");
    expect([s.name, s.version, s.hasRules]).toEqual(["drawing-office", "3", true]);
    expect(s.rules).toEqual({ names: { pocket: "Cut{n}" } });
    expect(s.problems).toEqual([]);
  });

  it("a rules block that is not JSON applies nothing, and says why", () => {
    const s = parseStandards("# Std\n\n```json standards\n{ names: { pad: 'Boss' } }\n```\n", "broken.md");
    expect(s.rules).toEqual({});
    expect(s.problems[0]).toMatch(/not valid JSON/);
  });
});

describe("the standard in force", () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "arc-std-test-"));
    process.env.ARC_STANDARDS_DIR = dir;
  });
  afterEach(() => {
    delete process.env.ARC_STANDARDS_DIR;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("is the default until a file is loaded, the loaded file after, and the default again on reset", () => {
    expect(activeStandards().source).toBe("default");
    const loaded = loadStandards("EXAMPLE-company-standard.md", shipped("EXAMPLE-company-standard.md"));
    expect([loaded.source, loaded.name, loaded.fileName]).toEqual(["loaded", "example-company-standard", "EXAMPLE-company-standard.md"]);
    expect(loaded.path).toBe(path.join(dir, "SKILL.md"));                // where the ARC engine is told to read it
    expect(activeStandardsText()).toContain("Boss-Extrude{n}");
    expect(standardsForJob().rules.names?.pocket).toBe("Cut-Extrude{n}");
    expect(resetStandards().source).toBe("default");
    expect(fs.existsSync(path.join(dir, "SKILL.md"))).toBe(false);
  });

  it("keeps rules loaded as JSON as a skill file the ARC engine can read", () => {
    loadStandards("office.json", '{ "names": { "pad": "Boss{n}" } }');
    const text = activeStandardsText();
    expect(text).toMatch(/^---\nname: office\n/);
    expect(text).toContain("```json standards");
    expect(activeStandards().rules).toEqual({ names: { pad: "Boss{n}" } });
  });

  it("refuses what cannot be a standard", () => {
    expect(() => loadStandards("empty.md", "   ")).toThrow(/empty/);
    expect(() => loadStandards("binary.md", "PK\u0000\u0003")).toThrow(/not a text file/);
    expect(() => loadStandards("huge.md", "x".repeat(200_001))).toThrow(/larger than 200 KB/);
  });
});
