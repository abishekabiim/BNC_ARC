import { describe, it, expect } from "vitest";
import { DECOMP_SPEC } from "./spec";
import { CANONICAL_TYPES } from "./types";
import { CANONICAL_EXAMPLES } from "./examples";

// ─────────────────────────────────────────────────────────────────────────────
// Basic sanity
// ─────────────────────────────────────────────────────────────────────────────

describe("DECOMP_SPEC — basic sanity", () => {
  it("is a non-empty string", () => {
    expect(typeof DECOMP_SPEC).toBe("string");
    expect(DECOMP_SPEC.length).toBeGreaterThan(0);
  });

  it("exceeds 1000 characters", () => {
    expect(DECOMP_SPEC.length).toBeGreaterThan(1000);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Canonical type vocabulary
// ─────────────────────────────────────────────────────────────────────────────

describe("DECOMP_SPEC — canonical type vocabulary", () => {
  it("contains every one of the 44 canonical type strings", () => {
    for (const type of CANONICAL_TYPES) {
      expect(DECOMP_SPEC).toContain(type);
    }
  });

  it("documents the vocabulary count as 44", () => {
    expect(DECOMP_SPEC).toContain("44");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Output schema keywords
// ─────────────────────────────────────────────────────────────────────────────

describe("DECOMP_SPEC — output schema keywords", () => {
  it("contains all required output field names", () => {
    for (const field of [
      "objectType",
      "components",
      "assemblyHints",
      "generatorRequired",
      "canonicalType",
      "generatorTrigger",
      "sizeHint",
    ]) {
      expect(DECOMP_SPEC).toContain(field);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Few-shot examples embedded
// ─────────────────────────────────────────────────────────────────────────────

describe("DECOMP_SPEC — few-shot examples embedded", () => {
  it("contains all 6 canonical objectType family names", () => {
    for (const family of ["gear", "bearing", "bicycle", "robot_arm", "laptop", "pulley"]) {
      expect(DECOMP_SPEC).toContain(family);
    }
  });

  it("contains the first component id from every canonical example", () => {
    for (const example of CANONICAL_EXAMPLES) {
      expect(DECOMP_SPEC).toContain(`"${example.components[0].id}"`);
    }
  });

  it("embeds all 9 canonical examples", () => {
    expect(DECOMP_SPEC).toContain(`${CANONICAL_EXAMPLES.length} examples`);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Instruction landmarks
// ─────────────────────────────────────────────────────────────────────────────

describe("DECOMP_SPEC — instruction landmarks", () => {
  it("contains the JSON output requirement", () => {
    expect(DECOMP_SPEC).toContain("JSON");
  });

  it("contains the bore height rule", () => {
    expect(DECOMP_SPEC).toContain("bore");
  });

  it("contains all 8 assembly hint type strings", () => {
    for (const hint of [
      "ground_contact",
      "axis_alignment",
      "stacked",
      "connects",
      "symmetric",
      "radial_pattern",
      "clearance",
      "spacing",
    ]) {
      expect(DECOMP_SPEC).toContain(hint);
    }
  });
});
