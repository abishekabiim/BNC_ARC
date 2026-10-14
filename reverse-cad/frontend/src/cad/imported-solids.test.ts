/**
 * Pieces of an imported STEP that a model script keeps exactly as they are — who holds their
 * geometry, and how it reaches the kernel that builds the script (imported-solids.ts).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ensureImportedSolids, importedKeys, importedSolidBytes, importedSolidsToSend, isImportedKey, provideImportedSolid,
} from "./imported-solids";
import { notParametric, type ParametricReport } from "./export/parametricPayload";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("a kept piece's key", () => {
  it("is hex, 8 to 40 digits - nothing that could name a file elsewhere", () => {
    expect(isImportedKey("3fa9c2d1e0b7a455")).toBe(true);
    expect(isImportedKey("3fa9c2d1")).toBe(true);
    for (const bad of ["", "3fa9", "3FA9C2D1E0B7A455", "../../etc/passwd", "3fa9c2d1e0b7a455.step", "g".repeat(16), 12345678, null]) {
      expect(isImportedKey(bad)).toBe(false);
    }
  });

  it("is found wherever a model names it: a node, bodies, any nesting - each once", () => {
    const piece = (key: string) => ({ type: "imported", key, w: 1, d: 1, h: 1 });
    const tree = [
      { type: "subtract", a: { type: "scale", factor: 1, child: piece("aaaaaaaa11111111") }, b: { type: "box", w: 1, d: 1, h: 1 } },
      [{ name: "lid", node: { type: "union", a: piece("bbbbbbbb22222222"), b: piece("aaaaaaaa11111111") } }],
      null,
    ];
    expect(importedKeys(tree)).toEqual(["aaaaaaaa11111111", "bbbbbbbb22222222"]);
    expect(importedKeys({ type: "box", w: 1, d: 1, h: 1 })).toEqual([]);
    expect(importedKeys({ type: "imported", key: "not a key" })).toEqual([]);
  });
});

describe("holding the geometry", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arc-solids-"));
  const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
  afterEach(() => { delete env.ARC_SOLID_STORE; });

  it("what was provided is at hand; an empty piece is not a piece", () => {
    provideImportedSolid("cccccccc33333333", bytes("ISO-10303-21; a piece"));
    expect(new TextDecoder().decode(importedSolidBytes("cccccccc33333333"))).toBe("ISO-10303-21; a piece");
    provideImportedSolid("dddddddd44444444", new Uint8Array(0));
    expect(importedSolidBytes("dddddddd44444444")).toBeUndefined();
    expect(importedSolidBytes("no such key")).toBeUndefined();
  });

  it("under Node, a piece is read from the backend's folder (the build tools have no browser to fetch it)", () => {
    fs.writeFileSync(path.join(dir, "eeeeeeee55555555.step"), "ISO-10303-21; from disk");
    expect(importedSolidBytes("eeeeeeee55555555")).toBeUndefined();          // not in this folder's default place
    env.ARC_SOLID_STORE = dir;
    expect(new TextDecoder().decode(importedSolidBytes("eeeeeeee55555555"))).toBe("ISO-10303-21; from disk");
  });

  it("fetches what is missing, once, and names the piece that cannot be had", async () => {
    const asked: string[] = [];
    const fetchOne = async (key: string) => {
      asked.push(key);
      if (key === "9999999999999999") throw new Error("the backend answered 404");
      return bytes("fetched " + key);
    };
    await ensureImportedSolids(["ffffffff66666666", "cccccccc33333333"], fetchOne);
    expect(asked).toEqual(["ffffffff66666666"]);                              // (the other was at hand)
    await ensureImportedSolids(["ffffffff66666666"], fetchOne);
    expect(asked).toEqual(["ffffffff66666666"]);
    await expect(ensureImportedSolids(["9999999999999999"], fetchOne))
      .rejects.toThrow("The geometry of imported piece 9999999999999999 could not be loaded (the backend answered 404). Import the STEP file again.");
  });

  it("is handed to the build worker once per worker", () => {
    provideImportedSolid("1111aaaa2222bbbb", bytes("piece one"));
    const node = { type: "union", a: { type: "imported", key: "1111aaaa2222bbbb" }, b: { type: "imported", key: "0000000000000000" } };
    const sent = new Set<string>();
    const first = importedSolidsToSend(node, sent);
    expect(first.map((s) => s.key)).toEqual(["1111aaaa2222bbbb"]);             // (the one nobody holds is not sent: the build says so)
    expect(importedSolidsToSend(node, sent)).toEqual([]);
    expect(importedSolidsToSend(node, new Set()).map((s) => s.key)).toEqual(["1111aaaa2222bbbb"]);   // a new worker: again
  });
});

/**
 * "If user convert to parametric it only should download in parametric only" (the user, 2026-10-12):
 * a file that holds fixed geometry is not handed over as a parametric model.
 */
describe("a parametric download is parametric, or it is not a download", () => {
  const stats = (over: Partial<NonNullable<ParametricReport["stats"]>>) => ({
    sketches: 12, fully_constrained: 12, all_fully_constrained: true, constraints: 80, dimensions: 30, extrusions: 6,
    revolutions: 0, lofts: 0, booleans: 3, raw_leaves: 0, merged_coaxial: 0, under_constrained: [], ...over,
  });

  it("every piece driven by a sketch: handed over", () => {
    expect(notParametric({ ok: true, stats: stats({}) })).toBeNull();
    expect(notParametric({ ok: true })).toBeNull();                           // (a backend that says nothing is taken at its word)
  });

  it("a piece kept as fixed geometry: not handed over, and it says how much is", () => {
    const why = notParametric({ ok: true, parametric_volume_pct: 91.25, stats: stats({ raw_leaves: 2 }) });
    expect(why).toBe("Not downloaded: 2 pieces of this part could only be kept as fixed geometry (91.3% of the volume is sketch-driven), " +
      "so the file would not be fully parametric.");
  });

  it("nothing sketch-driven at all: not handed over", () => {
    expect(notParametric({ ok: true, stats: stats({ sketches: 0, raw_leaves: 1 }) }))
      .toMatch(/^Not downloaded: nothing in this part could be written as a sketch-driven feature/);
  });
});
