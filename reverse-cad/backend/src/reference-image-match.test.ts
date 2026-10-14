import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  briefImageLibrary,
  formatImageMatchBriefing,
  imageDimensions,
  listStoredImages,
  matchIncomingImages,
} from "./reference-image-match";

/** A PNG header is enough for the size read — nothing here decodes pixels. */
function png(width: number, height: number, tail = "a"): Buffer {
  const b = Buffer.alloc(24 + tail.length);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(0x0d0a1a0a, 4);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12);
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  b.write(tail, 24);
  return b;
}

/** SOI, a JFIF APP0 to be skipped over, then the SOF0 that carries the size. */
function jpeg(width: number, height: number, tail = "a"): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const sof = Buffer.alloc(11);
  sof.writeUInt16BE(0xffc0, 0);
  sof.writeUInt16BE(8, 2);
  sof.writeUInt8(8, 4);
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.from(tail)]);
}

describe("imageDimensions", () => {
  it("reads a PNG's IHDR", () => {
    expect(imageDimensions(png(810, 715))).toEqual({ width: 810, height: 715 });
  });

  it("reads a JPEG's SOF past the APP0 segment", () => {
    expect(imageDimensions(jpeg(714, 597))).toEqual({ width: 714, height: 597 });
  });

  it("returns null for something that is not an image", () => {
    expect(imageDimensions(Buffer.from("not an image at all, just text"))).toBeNull();
  });
});

describe("matching an upload against the library", () => {
  let root: string;
  let refs: string;
  const incoming: Record<string, string> = {};

  /** `<refs>/<slug>/{image/*, cad/<slug>.dsl}` — the real library layout. */
  function part(slug: string, images: Array<[string, Buffer]>, withDsl = true): void {
    fs.mkdirSync(path.join(refs, slug, "image"), { recursive: true });
    for (const [name, buf] of images) fs.writeFileSync(path.join(refs, slug, "image", name), buf);
    if (withDsl) {
      fs.mkdirSync(path.join(refs, slug, "cad"), { recursive: true });
      fs.writeFileSync(path.join(refs, slug, "cad", `${slug}.dsl`), "box(1, 1, 1)");
    }
  }

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "arc-imgmatch-"));
    refs = path.join(root, "references");
    const eyeLink = jpeg(714, 597, "the eye link drawing");
    part("vee-notch-eye-link", [["vee-notch-eye-link-1.jpg", eyeLink]]);
    part("slotted-bracket", [["slotted-bracket-1.jpg", jpeg(714, 597, "a DIFFERENT part, same export size")]]);
    part("gear-housing", [["gear-housing-1.png", png(1000, 800, "unrelated")]]);

    fs.mkdirSync(path.join(root, "uploads"), { recursive: true });
    const put = (name: string, buf: Buffer) => {
      const f = path.join(root, "uploads", name);
      fs.writeFileSync(f, buf);
      incoming[name] = f;
    };
    put("same.jpg", eyeLink);                                    // byte-identical re-send
    put("reencoded.jpg", jpeg(714, 597, "same drawing, re-saved")); // same size, new bytes
    put("novel.png", png(300, 200, "never seen"));               // nothing like it in the library
  });

  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it("indexes every stored drawing", () => {
    expect(listStoredImages(refs).map((s) => s.folder).sort())
      .toEqual(["gear-housing", "slotted-bracket", "vee-notch-eye-link"]);
  });

  it("calls a byte-identical re-send an exact match, and names its model", () => {
    const m = matchIncomingImages([incoming["same.jpg"]!], listStoredImages(refs));
    expect(m[0]!.folder).toBe("vee-notch-eye-link");
    expect(m[0]!.confidence).toBe("exact");
    expect(m[0]!.dslPath).toContain("vee-notch-eye-link.dsl");
  });

  it("ranks the exact match above same-size candidates", () => {
    const m = matchIncomingImages([incoming["same.jpg"]!], listStoredImages(refs));
    expect(m.map((x) => x.confidence)).toEqual(["exact", "likely"]);
    expect(m[1]!.folder).toBe("slotted-bracket");
  });

  it("calls a same-size, different-bytes upload likely, never exact", () => {
    const m = matchIncomingImages([incoming["reencoded.jpg"]!], listStoredImages(refs));
    expect(m.every((x) => x.confidence === "likely")).toBe(true);
    expect(m.map((x) => x.folder).sort()).toEqual(["slotted-bracket", "vee-notch-eye-link"]);
  });

  it("matches nothing for a drawing the library has never seen", () => {
    expect(matchIncomingImages([incoming["novel.png"]!], listStoredImages(refs))).toEqual([]);
    expect(briefImageLibrary({ imagePaths: [incoming["novel.png"]!], referencesDir: refs, repoRoot: root })).toBeNull();
  });

  it("tells the worker to start from the stored model on an exact hit", () => {
    const text = briefImageLibrary({ imagePaths: [incoming["same.jpg"]!], referencesDir: refs, repoRoot: root })!;
    expect(text).toContain("STORED DRAWING MATCH");
    expect(text).toContain("vee-notch-eye-link");
    expect(text).toContain("Do NOT model this from scratch");
    expect(text).not.toContain("POSSIBLE STORED MATCH");
  });

  it("asks the worker to compare the images itself on a likely hit", () => {
    const text = briefImageLibrary({ imagePaths: [incoming["reencoded.jpg"]!], referencesDir: refs, repoRoot: root })!;
    expect(text).toContain("POSSIBLE STORED MATCH");
    expect(text).toContain("compare them yourself");
    // It may cite the exact-match RULE in its guidance; what it must not do is
    // claim the drawing is already built.
    expect(text).not.toContain("ALREADY BUILT");
  });

  it("flags ambiguity instead of picking when one drawing sits in two folders", () => {
    // This is request #56's failure preserved as a test: the same drawing filed
    // under two folders means one of them holds a model of a different part.
    part("stale-duplicate", [["stale-duplicate-1.jpg", jpeg(714, 597, "the eye link drawing")]]);
    const text = briefImageLibrary({ imagePaths: [incoming["same.jpg"]!], referencesDir: refs, repoRoot: root })!;
    expect(text).toContain("AMBIGUOUS");
    expect(text).toContain("build fresh under a name that cannot collide");
  });

  it("prefers the folder holding fewer drawings when both match exactly", () => {
    // A folder that has collected several drawings is the likelier place for a
    // stray one, so it loses the tie to a folder devoted to this drawing alone.
    part("mixed-bag", [
      ["mixed-bag-1.jpg", jpeg(714, 597, "the eye link drawing")],
      ["mixed-bag-2.jpg", png(640, 480, "something else entirely")],
    ]);
    const m = matchIncomingImages([incoming["same.jpg"]!], listStoredImages(refs));
    const exact = m.filter((x) => x.confidence === "exact").map((x) => x.folder);
    expect(exact).toContain("mixed-bag");
    expect(exact[0]).not.toBe("mixed-bag");
  });

  it("returns null rather than throwing when there is nothing to compare", () => {
    expect(briefImageLibrary({ imagePaths: [], referencesDir: refs, repoRoot: root })).toBeNull();
    expect(formatImageMatchBriefing([], root)).toBeNull();
    expect(briefImageLibrary({ imagePaths: ["C:/does/not/exist.jpg"], referencesDir: refs, repoRoot: root })).toBeNull();
  });
});
