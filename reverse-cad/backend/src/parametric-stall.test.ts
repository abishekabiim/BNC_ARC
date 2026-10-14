/**
 * A run of the CAD kernel that stops answering (parametric-export.ts, afterStall).
 *
 * The user's screenshot, 2026-10-13: "STEP → parametric failed: The CAD kernel keeps stalling on this
 * file. Its geometry may be damaged — check it in a CAD program first." The file was sound. The
 * kernel had been BUILDING 36 sketches - minutes of work, during which it gave no sign of life - and
 * was ended as stalled, started again without the solid, ended again. What is done about a run that
 * stops answering now depends on what it was doing, and what is said about it is what is known.
 */
import { describe, expect, it } from "vitest";
import { afterStall, STALL_MS, type Stalled } from "./parametric-export";

const stalled = (over: Partial<Stalled> = {}): Stalled => ({ kind: "stalled", solid: 0, phase: "reading", of: 1, ...over });

describe("a kernel run that stopped answering", () => {
  it("while a solid's features are read: started again without that solid - it is then read by its slices", () => {
    expect(afterStall(stalled(), [])).toEqual({ retryWithout: 0 });
    expect(afterStall(stalled({ solid: 2, of: 5 }), [0])).toEqual({ retryWithout: 2 });
    // (a kernel that does not say what it is doing is one that only ever reported while reading)
    expect(afterStall(stalled({ phase: null }), [])).toEqual({ retryWithout: 0 });
  });

  it("on the same solid a second time: it ends there, and says it was tried both ways", () => {
    const next = afterStall(stalled(), [0]);
    expect("error" in next && next.error).toBe(
      "The CAD kernel stopped answering while reading the part's features, and again when it was read a simpler way: " +
      "one of its operations did not come back within 4 minutes. The part is not converted; the model on screen is unchanged.",
    );
  });

  it("while it builds, checks or writes: not started again - it would stop at the same place - and the phase is named", () => {
    for (const [phase, said] of [
      ["building", "building the features it had read"],
      ["checking", "checking the result against the part"],
      ["writing", "writing the file"],
    ] as const) {
      const next = afterStall(stalled({ phase }), []);
      expect("error" in next && next.error).toMatch(new RegExp(`^The CAD kernel stopped answering while ${said}: one of its operations did not come back`));
    }
    const next = afterStall(stalled({ phase: "building", solid: 1, of: 3 }), []);
    expect("error" in next && next.error).toContain("while building the features it had read (solid 2 of 3):");
  });

  it("never blames the file: a kernel that does not answer says nothing about the geometry", () => {
    for (const end of [stalled(), stalled({ phase: "building" }), stalled({ phase: "checking" })]) {
      const next = afterStall(end, [0, 1, 2, 3]);
      expect("error" in next && next.error).not.toMatch(/damaged|keeps stalling|check it in a CAD program/i);
    }
  });

  it("after four solids were left out, a fifth ends the conversion", () => {
    const next = afterStall(stalled({ solid: 4, of: 9 }), [0, 1, 2, 3]);
    expect("error" in next && next.error).toMatch(/\(solid 5 of 9\): one of its operations did not come back within 4 minutes\. It had already stopped on 4 other solids of this file\./);
    expect(STALL_MS).toBe(4 * 60 * 1000);
  });
});
