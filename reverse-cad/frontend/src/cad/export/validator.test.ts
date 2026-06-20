import { describe, it, expect } from "vitest";
import { validateExport, type ExportFormat } from "./validator";

// ─────────────────────────────────────────────────────────────────────────────
// Fixture helpers
// ─────────────────────────────────────────────────────────────────────────────

const enc = new TextEncoder();

function bytes(text: string): Uint8Array {
  return enc.encode(text);
}

/** Pad `text` to exactly `len` bytes with spaces. */
function pad(text: string, len: number): Uint8Array {
  const out = new Uint8Array(len).fill(32); // fill with spaces
  const src = enc.encode(text);
  out.set(src.subarray(0, Math.min(src.length, len)));
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Group 1: STEP
// ─────────────────────────────────────────────────────────────────────────────

describe("validateExport — STEP", () => {
  it("accepts bytes with ISO-10303-21; header and sufficient size", () => {
    const b = bytes("ISO-10303-21;\nHEADER;\n" + "x".repeat(600));
    expect(validateExport(b, "step").ok).toBe(true);
  });

  it("rejects bytes with wrong header", () => {
    const b = bytes("NOT-A-STEP-FILE\n" + "x".repeat(600));
    const r = validateExport(b, "step");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/invalid.*header/i);
  });

  it("rejects bytes below minimum size (500 B)", () => {
    const b = bytes("ISO-10303-21;\nHEADER;\n" + "x".repeat(10));
    const r = validateExport(b, "step");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/too small|empty/i);
  });

  it("size check fires before header check — small wrong-header bytes produce size error", () => {
    const b = bytes("GARBAGE\n");
    const r = validateExport(b, "step");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/too small|empty/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 2: STL
// ─────────────────────────────────────────────────────────────────────────────

describe("validateExport — STL", () => {
  const VALID_STL =
    "solid model\n" +
    " facet normal 0 0 1\n" +
    "  outer loop\n" +
    "   vertex 0 0 0\n   vertex 1 0 0\n   vertex 0 1 0\n" +
    "  endloop\n" +
    " endfacet\n" +
    "endsolid model\n";

  it("accepts valid ASCII STL with sufficient size", () => {
    expect(validateExport(bytes(VALID_STL), "stl").ok).toBe(true);
  });

  it('accepts "solid" header with no trailing space (name-less variant)', () => {
    const b = bytes("solid\n facet normal 0 0 1\n" + "x".repeat(100));
    expect(validateExport(b, "stl").ok).toBe(true);
  });

  it("rejects bytes with wrong header", () => {
    const b = bytes("BINARYMAGIC\n" + "x".repeat(600));
    const r = validateExport(b, "stl");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/invalid.*header/i);
  });

  it("rejects empty-geometry STL (below 50 B) with descriptive message", () => {
    const b = bytes("solid\nendsolid\n"); // ~15 bytes — valid header, no triangles
    const r = validateExport(b, "stl");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/empty geometry/i);
  });

  it("rejects STL at exactly 49 bytes", () => {
    const b = bytes("solid\n" + "x".repeat(43)); // 6 + 43 = 49
    expect(validateExport(b, "stl").ok).toBe(false);
  });

  it("accepts STL at exactly 50 bytes with valid header", () => {
    const b = bytes("solid\n" + "x".repeat(44)); // 6 + 44 = 50
    expect(validateExport(b, "stl").ok).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 3: BREP
// ─────────────────────────────────────────────────────────────────────────────

describe("validateExport — BREP", () => {
  it('accepts BREP with "CASCADE Topology" header (current OCCT format)', () => {
    const b = bytes("CASCADE Topology V1\n" + "x".repeat(200));
    expect(validateExport(b, "brep").ok).toBe(true);
  });

  it('accepts BREP with "DBRep_DrawableShape" header (legacy OCCT format)', () => {
    const b = bytes("DBRep_DrawableShape\n" + "x".repeat(200));
    expect(validateExport(b, "brep").ok).toBe(true);
  });

  it("rejects BREP with wrong header", () => {
    const b = bytes("INVALID_HEADER\n" + "x".repeat(200));
    const r = validateExport(b, "brep");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/invalid.*header/i);
  });

  it("rejects BREP below minimum size (100 B)", () => {
    const b = bytes("CASCADE Topology V1\n" + "x".repeat(10));
    const r = validateExport(b, "brep");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/too small|empty/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 4: IGES
// ─────────────────────────────────────────────────────────────────────────────

describe("validateExport — IGES", () => {
  /** Build a minimal plausible IGES start line: 72 data cols + 'S' + 7-char seq. */
  function igesLine1(sectionCode: string): string {
    return " ".repeat(72) + sectionCode + "      1";
  }

  it("accepts IGES bytes with 'S' at column 73 (index 72) and sufficient size", () => {
    const b = bytes(igesLine1("S") + "\n" + "x".repeat(400));
    expect(validateExport(b, "iges").ok).toBe(true);
  });

  it("accepts IGES where S line has real-world content before column 73", () => {
    const content = ";; Generated by OCCT IGES writer".padEnd(72, " ");
    const b = bytes(content + "S      1\n" + "x".repeat(400));
    expect(validateExport(b, "iges").ok).toBe(true);
  });

  it("rejects IGES with wrong section code at index 72", () => {
    const b = bytes(igesLine1("X") + "\n" + "x".repeat(400));
    const r = validateExport(b, "iges");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/invalid.*header/i);
  });

  it("rejects IGES below minimum size (200 B)", () => {
    const b = bytes(igesLine1("S") + "\n" + "x".repeat(10));
    const r = validateExport(b, "iges");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/too small|empty/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 5: Edge cases
// ─────────────────────────────────────────────────────────────────────────────

describe("validateExport — edge cases", () => {
  const ALL_FORMATS: ExportFormat[] = ["step", "stl", "brep", "iges"];

  it("rejects empty Uint8Array for every format", () => {
    for (const fmt of ALL_FORMATS) {
      const r = validateExport(new Uint8Array(0), fmt);
      expect(r.ok, `${fmt} should reject empty bytes`).toBe(false);
      expect(r.error, `${fmt} should provide an error message`).toBeTruthy();
    }
  });

  it("returns ok=true with no error or warning for valid inputs", () => {
    const valid: [Uint8Array, ExportFormat][] = [
      [bytes("ISO-10303-21;\n" + "x".repeat(600)),               "step"],
      [bytes("solid\n" + "x".repeat(100)),                        "stl"],
      [bytes("CASCADE Topology V1\n" + "x".repeat(200)),          "brep"],
      [pad(" ".repeat(72) + "S      1\n" + "x".repeat(400), 500), "iges"],
    ];
    for (const [b, fmt] of valid) {
      const r = validateExport(b, fmt);
      expect(r.ok,      `${fmt} valid bytes should pass`).toBe(true);
      expect(r.error,   `${fmt} valid bytes should have no error`).toBeUndefined();
      expect(r.warning, `${fmt} valid bytes should have no warning`).toBeUndefined();
    }
  });
});
