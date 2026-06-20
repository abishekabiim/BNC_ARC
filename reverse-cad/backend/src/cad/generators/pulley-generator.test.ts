import { describe, it, expect } from "vitest";
import type { DecompositionResult } from "../decomposition/types";
import { validateDsl } from "../../dsl-validator";
import {
  extractPulleyParams,
  generatePulleyDsl,
  DEFAULT_PULLEY_PARAMS,
  type PulleyParams,
} from "./pulley-generator";

// ─────────────────────────────────────────────────────────────────────────────
// Fixtures
// ─────────────────────────────────────────────────────────────────────────────

function makeManifest(opts: {
  discRadius?: number;
  discHeight?: number;
  boreRadius?: number;
  vGrooveQuantity?: number;  // if defined, adds v_groove_element with this quantity
  flangeRadius?: number;     // if > 0, adds pulley_flange
  flangeHeight?: number;
  hasBeltGroove?: boolean;   // if true, adds belt_groove (flat belt marker)
  omitDisc?: boolean;
  omitBore?: boolean;
}): DecompositionResult {
  const components: DecompositionResult["components"] = [];

  if (!opts.omitDisc) {
    components.push({
      id: "disc",
      canonicalType: "pulley_disc",
      quantity: 1,
      required: true,
      sizeHint: {
        radius: opts.discRadius ?? 60,
        height: opts.discHeight ?? 30,
      },
      generatorTrigger: false,
    });
  }

  if (!opts.omitBore) {
    components.push({
      id: "bore_hole",
      canonicalType: "bore",
      quantity: 1,
      required: true,
      sizeHint: { radius: opts.boreRadius ?? 10 },
      generatorTrigger: false,
    });
  }

  if (opts.vGrooveQuantity !== undefined) {
    components.push({
      id: "groove",
      canonicalType: "v_groove_element",
      quantity: opts.vGrooveQuantity,
      required: true,
      sizeHint: { height: 15, radius: 62 },
      generatorTrigger: false,
    });
  }

  if (opts.hasBeltGroove) {
    components.push({
      id: "belt_groove",
      canonicalType: "belt_groove",
      quantity: 1,
      required: true,
      sizeHint: {
        height: opts.discHeight ?? 30,
        radius: (opts.discRadius ?? 60) + 2,
      },
      generatorTrigger: false,
    });
  }

  if (opts.flangeRadius && opts.flangeRadius > 0) {
    components.push({
      id: "flange_left",
      canonicalType: "pulley_flange",
      quantity: 1,
      required: true,
      sizeHint: {
        radius: opts.flangeRadius,
        height: opts.flangeHeight ?? 4,
      },
      generatorTrigger: false,
    });
  }

  return {
    objectType: "pulley",
    generatorRequired: true,
    assemblyHints: [],
    components,
  };
}

// Pre-built manifests
const FLAT_MANIFEST        = makeManifest({ hasBeltGroove: true });
const FLAT_FLANGE_MANIFEST = makeManifest({ hasBeltGroove: true, flangeRadius: 70, flangeHeight: 4 });
const VBELT_MANIFEST       = makeManifest({ vGrooveQuantity: 1 });

// Pre-built param sets
const VBELT_PARAMS: PulleyParams = {
  ...DEFAULT_PULLEY_PARAMS,
  pulleySubtype: "v_belt_pulley",
  grooveCount: 1,
};

const FLAT_FLANGE_PARAMS: PulleyParams = {
  ...DEFAULT_PULLEY_PARAMS,
  pulleySubtype: "flat_pulley",
  flangeRadius: 70,
  flangeThick: 4,
};

// ─────────────────────────────────────────────────────────────────────────────
// Group 1: extractPulleyParams — field extraction
// ─────────────────────────────────────────────────────────────────────────────

describe("extractPulleyParams — field extraction", () => {
  it("extracts outerRadius from pulley_disc.sizeHint.radius", () => {
    const params = extractPulleyParams(makeManifest({ discRadius: 80 }));
    expect(params.outerRadius).toBe(80);
  });

  it("extracts width from pulley_disc.sizeHint.height", () => {
    const params = extractPulleyParams(makeManifest({ discHeight: 40 }));
    expect(params.width).toBe(40);
  });

  it("extracts boreRadius from bore.sizeHint.radius", () => {
    const params = extractPulleyParams(makeManifest({ boreRadius: 15 }));
    expect(params.boreRadius).toBe(15);
  });

  it("extracts grooveCount from v_groove_element.quantity", () => {
    const params = extractPulleyParams(makeManifest({ vGrooveQuantity: 3 }));
    expect(params.grooveCount).toBe(3);
  });

  it("extracts flangeRadius and flangeThick from pulley_flange sizeHint", () => {
    const params = extractPulleyParams(FLAT_FLANGE_MANIFEST);
    expect(params.flangeRadius).toBe(70);
    expect(params.flangeThick).toBe(4);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 2: extractPulleyParams — defaults and clamping
// ─────────────────────────────────────────────────────────────────────────────

describe("extractPulleyParams — defaults and clamping", () => {
  it("falls back to outerRadius=60 when pulley_disc is absent", () => {
    const params = extractPulleyParams(makeManifest({ omitDisc: true }));
    expect(params.outerRadius).toBe(DEFAULT_PULLEY_PARAMS.outerRadius);
  });

  it("falls back to grooveCount=1 for v_belt_pulley when v_groove_element absent", () => {
    // No groove component → manifest detection skips → prompt triggers v_belt subtype
    const params = extractPulleyParams(makeManifest({}), "v-belt pulley");
    expect(params.pulleySubtype).toBe("v_belt_pulley");
    expect(params.grooveCount).toBe(1);
  });

  it("falls back to flangeRadius=0 when pulley_flange is absent", () => {
    const params = extractPulleyParams(makeManifest({}));
    expect(params.flangeRadius).toBe(0);
    expect(params.flangeThick).toBe(0);
  });

  it("clamps boreRadius to outerRadius - 4 when bore would exceed disc wall", () => {
    const params = extractPulleyParams(makeManifest({ discRadius: 30, boreRadius: 40 }));
    expect(params.boreRadius).toBe(params.outerRadius - 4);
  });

  it("sets flangeRadius=0 and flangeThick=0 when pulley_flange.radius <= outerRadius", () => {
    // flangeRadius=50 <= outerRadius=60 → invalid flange, zeroed out
    const params = extractPulleyParams(makeManifest({ flangeRadius: 50, flangeHeight: 4 }));
    expect(params.flangeRadius).toBe(0);
    expect(params.flangeThick).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 3: generatePulleyDsl — flat, no flanges — DSL validity
// ─────────────────────────────────────────────────────────────────────────────

describe("generatePulleyDsl — flat pulley, no flanges: DSL validity", () => {
  it("DEFAULT_PULLEY_PARAMS produces DSL that passes validateDsl()", () => {
    const dsl = generatePulleyDsl(DEFAULT_PULLEY_PARAMS);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });

  it("flat DSL contains cylinder", () => {
    const dsl = generatePulleyDsl(DEFAULT_PULLEY_PARAMS);
    expect(dsl).toContain("cylinder");
  });

  it("flat DSL contains subtract", () => {
    const dsl = generatePulleyDsl(DEFAULT_PULLEY_PARAMS);
    expect(dsl).toContain("subtract");
  });

  it("flat DSL does not contain revolve (primitives only)", () => {
    const dsl = generatePulleyDsl(DEFAULT_PULLEY_PARAMS);
    expect(dsl).not.toContain("revolve");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 4: generatePulleyDsl — flat, no flanges — geometry
// ─────────────────────────────────────────────────────────────────────────────

describe("generatePulleyDsl — flat pulley, no flanges: geometry", () => {
  it("flat DSL does not contain circularPattern", () => {
    const dsl = generatePulleyDsl(DEFAULT_PULLEY_PARAMS);
    expect(dsl).not.toContain("circularPattern");
  });

  it("flat DSL contains Param.number for Outer Radius", () => {
    const dsl = generatePulleyDsl(DEFAULT_PULLEY_PARAMS);
    expect(dsl).toMatch(/Param\.number\("Outer Radius", [\d.]+\)/);
  });

  it("round-trip: extractPulleyParams(flatManifest) → generatePulleyDsl → validateDsl passes", () => {
    const params = extractPulleyParams(FLAT_MANIFEST);
    const dsl = generatePulleyDsl(params);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 5: generatePulleyDsl — flat with flanges — DSL validity and geometry
// ─────────────────────────────────────────────────────────────────────────────

describe("generatePulleyDsl — flat pulley with flanges", () => {
  it("flat params with flangeRadius > outerRadius produce DSL passing validateDsl()", () => {
    const dsl = generatePulleyDsl(FLAT_FLANGE_PARAMS);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });

  it("DSL contains translate(flange, 0, 0, ...) — right flange is lifted", () => {
    const dsl = generatePulleyDsl(FLAT_FLANGE_PARAMS);
    expect(dsl).toMatch(/translate\(flange, 0, 0, [\d.]+\)/);
  });

  it("right flange Z-offset equals width - flangeThick", () => {
    const dsl = generatePulleyDsl(FLAT_FLANGE_PARAMS);
    const match = dsl.match(/rightFlange = translate\(flange, 0, 0, ([\d.]+)\)/);
    expect(match).not.toBeNull();
    const zOffset = parseFloat(match![1]);
    expect(zOffset).toBeCloseTo(FLAT_FLANGE_PARAMS.width - FLAT_FLANGE_PARAMS.flangeThick, 1);
  });

  it('DSL contains union(union(body, flange), rightFlange) as final expression', () => {
    const dsl = generatePulleyDsl(FLAT_FLANGE_PARAMS);
    expect(dsl).toContain("union(union(body, flange), rightFlange)");
  });

  it('DSL contains Param.number("Flange Radius", ...)', () => {
    const dsl = generatePulleyDsl(FLAT_FLANGE_PARAMS);
    expect(dsl).toMatch(/Param\.number\("Flange Radius", [\d.]+\)/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 6: generatePulleyDsl — V-belt DSL validity and groove geometry
// ─────────────────────────────────────────────────────────────────────────────

describe("generatePulleyDsl — V-belt DSL validity and geometry", () => {
  it("V-belt params (grooveCount=1) produce DSL passing validateDsl()", () => {
    const dsl = generatePulleyDsl(VBELT_PARAMS);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });

  it('V-belt DSL contains sketch("xz")', () => {
    const dsl = generatePulleyDsl(VBELT_PARAMS);
    expect(dsl).toContain('sketch("xz")');
  });

  it("V-belt DSL contains revolve", () => {
    const dsl = generatePulleyDsl(VBELT_PARAMS);
    expect(dsl).toContain("revolve");
  });

  it("groove bottom radius gBottom < outerRadius (groove is inset from outer surface)", () => {
    const dsl = generatePulleyDsl(VBELT_PARAMS);
    // Groove left-wall line: sk.line(outerRadius, gLeft, gBottom, gCenter)
    // gBottom is the 3rd argument — it is the only value < outerRadius in this arg position
    const allLineArgs = [
      ...dsl.matchAll(/sk\.line\(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)/g),
    ];
    const gBottomValues = allLineArgs
      .map((m) => parseFloat(m[3]))
      .filter((v) => v < VBELT_PARAMS.outerRadius);
    expect(gBottomValues.length).toBeGreaterThan(0);
    expect(gBottomValues[0]).toBeLessThan(VBELT_PARAMS.outerRadius);
  });

  it("subtract(pulley, shaft) is the last line", () => {
    const dsl = generatePulleyDsl(VBELT_PARAMS);
    const lines = dsl.split("\n").filter((l) => l.trim() !== "");
    expect(lines[lines.length - 1]).toBe("subtract(pulley, shaft)");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 7: generatePulleyDsl — V-belt multi-groove
// ─────────────────────────────────────────────────────────────────────────────

describe("generatePulleyDsl — V-belt multi-groove", () => {
  it("grooveCount=2 produces DSL passing validateDsl()", () => {
    const dsl = generatePulleyDsl({ ...VBELT_PARAMS, grooveCount: 2 });
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });

  it("grooveCount=2 DSL has more sk.line() calls than grooveCount=1 DSL", () => {
    const dsl1 = generatePulleyDsl({ ...VBELT_PARAMS, grooveCount: 1 });
    const dsl2 = generatePulleyDsl({ ...VBELT_PARAMS, grooveCount: 2 });
    const count1 = (dsl1.match(/sk\.line\(/g) ?? []).length;
    const count2 = (dsl2.match(/sk\.line\(/g) ?? []).length;
    expect(count2).toBeGreaterThan(count1);
  });

  it("grooveCount=2 has exactly 3*2+4 = 10 sk.line() calls", () => {
    const dsl = generatePulleyDsl({ ...VBELT_PARAMS, grooveCount: 2 });
    const count = (dsl.match(/sk\.line\(/g) ?? []).length;
    expect(count).toBe(10);
  });

  it("grooveCount=3 produces DSL passing validateDsl()", () => {
    const dsl = generatePulleyDsl({ ...VBELT_PARAMS, grooveCount: 3 });
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 8: subtype detection — manifest + prompt
// ─────────────────────────────────────────────────────────────────────────────

describe("extractPulleyParams — subtype detection", () => {
  it("manifest with v_groove_element → v_belt_pulley regardless of prompt", () => {
    const params = extractPulleyParams(
      makeManifest({ vGrooveQuantity: 1 }),
      "flat belt pulley",
    );
    expect(params.pulleySubtype).toBe("v_belt_pulley");
  });

  it("manifest with belt_groove → flat_pulley regardless of prompt", () => {
    const params = extractPulleyParams(makeManifest({ hasBeltGroove: true }), "v-belt");
    expect(params.pulleySubtype).toBe("flat_pulley");
  });

  it("no groove components + prompt 'v-belt pulley' → v_belt_pulley", () => {
    const params = extractPulleyParams(makeManifest({}), "v-belt pulley");
    expect(params.pulleySubtype).toBe("v_belt_pulley");
  });

  it("no groove components + prompt 'sheave' → v_belt_pulley", () => {
    const params = extractPulleyParams(makeManifest({}), "sheave");
    expect(params.pulleySubtype).toBe("v_belt_pulley");
  });

  it("no groove components + prompt 'flat belt pulley' → flat_pulley (default)", () => {
    const params = extractPulleyParams(makeManifest({}), "flat belt pulley");
    expect(params.pulleySubtype).toBe("flat_pulley");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 9: dispatch correctness
// ─────────────────────────────────────────────────────────────────────────────

describe("generatePulleyDsl — dispatch correctness", () => {
  it('pulleySubtype "v_belt_pulley" routes to v-belt generator (DSL contains revolve)', () => {
    const dsl = generatePulleyDsl({
      ...DEFAULT_PULLEY_PARAMS,
      pulleySubtype: "v_belt_pulley",
      grooveCount: 1,
    });
    expect(dsl).toContain("revolve");
  });

  it('pulleySubtype "flat_pulley" routes to flat generator (DSL does not contain revolve)', () => {
    const dsl = generatePulleyDsl({ ...DEFAULT_PULLEY_PARAMS, pulleySubtype: "flat_pulley" });
    expect(dsl).not.toContain("revolve");
  });

  it("pulleySubtype undefined routes to flat_pulley — same output as explicit flat_pulley", () => {
    const withExplicit = generatePulleyDsl({
      ...DEFAULT_PULLEY_PARAMS,
      pulleySubtype: "flat_pulley",
    });
    const withUndefined = generatePulleyDsl({
      ...DEFAULT_PULLEY_PARAMS,
      pulleySubtype: undefined,
    });
    expect(withExplicit).toBe(withUndefined);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 10: backward compatibility
// ─────────────────────────────────────────────────────────────────────────────

describe("pulley-generator — backward compatibility", () => {
  it("extractPulleyParams(manifest) without prompt defaults to flat_pulley when no groove components present", () => {
    const params = extractPulleyParams(makeManifest({}));
    expect(params.pulleySubtype).toBe("flat_pulley");
  });

  it("generatePulleyDsl output unchanged for flat_pulley vs undefined subtype", () => {
    const withFlat = generatePulleyDsl({
      ...DEFAULT_PULLEY_PARAMS,
      pulleySubtype: "flat_pulley",
    });
    const withUndef = generatePulleyDsl({
      ...DEFAULT_PULLEY_PARAMS,
      pulleySubtype: undefined,
    });
    expect(withFlat).toBe(withUndef);
  });

  it("round-trip: extractPulleyParams(vbeltManifest, '') → generatePulleyDsl → validateDsl passes", () => {
    const params = extractPulleyParams(VBELT_MANIFEST, "");
    const dsl = generatePulleyDsl(params);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });
});
