import { describe, it, expect, beforeAll } from "vitest";
import { analysisService } from "../src/services/analysis/analysis.service.js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * End-to-end pipeline test. Drop a known STEP file at test/fixtures/cube.step
 * (e.g. a 10mm cube exported from any CAD tool) and assert the classification.
 *
 * Skipped automatically if the fixture is absent so CI doesn't fail on a fresh
 * checkout before fixtures are added.
 */
const FIXTURE = resolve(__dirname, "fixtures/cube.step");
let buffer: Buffer | null = null;

beforeAll(() => {
  try {
    buffer = readFileSync(FIXTURE);
  } catch {
    buffer = null;
  }
});

describe("analysis pipeline (STEP → faces)", () => {
  it("classifies a cube as 6 planar faces", async () => {
    if (!buffer) {
      // eslint-disable-next-line no-console
      console.warn(`fixture missing: ${FIXTURE} — skipping`);
      return;
    }

    const result = await analysisService.analyze({ filename: "cube.step", buffer });

    expect(result.schemaVersion).toBe(1);
    expect(result.metrics.faceCount).toBe(6);
    expect(result.metrics.faceTypeHistogram.plane).toBe(6);
    expect(result.metrics.volume).toBeGreaterThan(0);
    expect(result.faces.every((f) => f.surfaceType === "plane")).toBe(true);
  });
});
