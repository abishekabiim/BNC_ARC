import { describe, it, expect } from "vitest";
import type { DecompositionResult } from "../decomposition/types";
import { validateDsl } from "../../dsl-validator";
import {
  extractGearParams,
  generateGearDsl,
  DEFAULT_GEAR_PARAMS,
  type GearParams,
} from "./gear-generator";

// ─────────────────────────────────────────────────────────────────────────────
// Fixtures
// ─────────────────────────────────────────────────────────────────────────────

function makeManifest(opts: {
  gearDiscRadius?: number;
  gearDiscHeight?: number;
  gearToothQuantity?: number;
  gearHubRadius?: number;
  boreRadius?: number;
  omitDisc?: boolean;
  omitTooth?: boolean;
  omitHub?: boolean;
  omitBore?: boolean;
}): DecompositionResult {
  const components: DecompositionResult["components"] = [];

  if (!opts.omitDisc) {
    components.push({
      id: "rim",
      canonicalType: "gear_disc",
      quantity: 1,
      required: true,
      sizeHint: {
        radius: opts.gearDiscRadius ?? 60,
        height: opts.gearDiscHeight ?? 20,
      },
      generatorTrigger: true,
    });
  }

  if (!opts.omitTooth) {
    components.push({
      id: "teeth",
      canonicalType: "gear_tooth",
      quantity: opts.gearToothQuantity ?? 8,
      required: true,
      sizeHint: { width: 14, depth: 12, height: 20 },
      generatorTrigger: true,
    });
  }

  if (!opts.omitHub) {
    components.push({
      id: "hub",
      canonicalType: "gear_hub",
      quantity: 1,
      required: true,
      sizeHint: { radius: opts.gearHubRadius ?? 15 },
      generatorTrigger: false,
    });
  }

  if (!opts.omitBore) {
    components.push({
      id: "bore_hole",
      canonicalType: "bore",
      quantity: 1,
      required: true,
      sizeHint: { radius: opts.boreRadius ?? 8 },
      generatorTrigger: false,
    });
  }

  return {
    objectType: "gear",
    generatorRequired: true,
    assemblyHints: [],
    components,
  };
}

const FULL_MANIFEST = makeManifest({});

// ─────────────────────────────────────────────────────────────────────────────
// Group 1: extractGearParams — field extraction
// ─────────────────────────────────────────────────────────────────────────────

describe("extractGearParams — field extraction", () => {
  it("extracts toothCount from gear_tooth.quantity", () => {
    const params = extractGearParams(makeManifest({ gearToothQuantity: 12 }));
    expect(params.toothCount).toBe(12);
  });

  it("extracts outerRadius from gear_disc.sizeHint.radius", () => {
    const params = extractGearParams(makeManifest({ gearDiscRadius: 80 }));
    expect(params.outerRadius).toBe(80);
  });

  it("extracts faceWidth from gear_disc.sizeHint.height", () => {
    const params = extractGearParams(makeManifest({ gearDiscHeight: 30 }));
    expect(params.faceWidth).toBe(30);
  });

  it("extracts hubRadius from gear_hub.sizeHint.radius", () => {
    const params = extractGearParams(makeManifest({ gearHubRadius: 18 }));
    expect(params.hubRadius).toBe(18);
  });

  it("extracts boreRadius from bore.sizeHint.radius", () => {
    const params = extractGearParams(makeManifest({ boreRadius: 7 }));
    expect(params.boreRadius).toBe(7);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 2: extractGearParams — defaults and clamping
// ─────────────────────────────────────────────────────────────────────────────

describe("extractGearParams — defaults and clamping", () => {
  it("falls back to toothCount=20 when gear_tooth component is absent", () => {
    const params = extractGearParams(makeManifest({ omitTooth: true }));
    expect(params.toothCount).toBe(20);
  });

  it("falls back to outerRadius=60 when gear_disc is absent", () => {
    const params = extractGearParams(makeManifest({ omitDisc: true }));
    expect(params.outerRadius).toBe(DEFAULT_GEAR_PARAMS.outerRadius);
  });

  it("falls back to faceWidth=20 when gear_disc.sizeHint.height is undefined", () => {
    const manifest: DecompositionResult = {
      objectType: "gear",
      generatorRequired: true,
      assemblyHints: [],
      components: [
        {
          id: "rim",
          canonicalType: "gear_disc",
          quantity: 1,
          required: true,
          sizeHint: { radius: 60 },
          generatorTrigger: true,
        },
      ],
    };
    const params = extractGearParams(manifest);
    expect(params.faceWidth).toBe(DEFAULT_GEAR_PARAMS.faceWidth);
  });

  it("clamps boreRadius to hubRadius-2 when bore would breach hub wall", () => {
    const params = extractGearParams(
      makeManifest({ gearHubRadius: 10, boreRadius: 15 }),
    );
    expect(params.boreRadius).toBe(params.hubRadius - 2);
  });

  it("clamps toothCount to minimum 8 when manifest quantity is below threshold", () => {
    const params = extractGearParams(makeManifest({ gearToothQuantity: 3 }));
    expect(params.toothCount).toBe(8);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 3: generateGearDsl — DSL validity
// ─────────────────────────────────────────────────────────────────────────────

describe("generateGearDsl — DSL validity", () => {
  it("DEFAULT_GEAR_PARAMS produces DSL that passes validateDsl()", () => {
    const dsl = generateGearDsl(DEFAULT_GEAR_PARAMS);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });

  it('generated DSL contains sketch("xy")', () => {
    const dsl = generateGearDsl(DEFAULT_GEAR_PARAMS);
    expect(dsl).toContain('sketch("xy")');
  });

  it("generated DSL contains circularPattern", () => {
    const dsl = generateGearDsl(DEFAULT_GEAR_PARAMS);
    expect(dsl).toContain("circularPattern");
  });

  it("generated DSL contains union", () => {
    const dsl = generateGearDsl(DEFAULT_GEAR_PARAMS);
    expect(dsl).toContain("union");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 4: generateGearDsl — geometric correctness
// ─────────────────────────────────────────────────────────────────────────────

describe("generateGearDsl — geometric correctness", () => {
  it("embeds correct toothCount in circularPattern call", () => {
    const params: GearParams = { ...DEFAULT_GEAR_PARAMS, toothCount: 16 };
    const dsl = generateGearDsl(params);
    expect(dsl).toContain("circularPattern(tooth, 16)");
  });

  it("tooth narrows toward tip: tipHalfWidth < rootHalfWidth in generated line coords", () => {
    const dsl = generateGearDsl(DEFAULT_GEAR_PARAMS);
    // First toothSk.line: (rootRadius, -rootHalfWidth, outerRadius, -tipHalfWidth)
    const match = dsl.match(
      /toothSk\.line\([\d.]+, -([\d.]+), [\d.]+, -([\d.]+)\)/,
    );
    expect(match).not.toBeNull();
    const rootHalfWidth = parseFloat(match![1]);
    const tipHalfWidth = parseFloat(match![2]);
    expect(tipHalfWidth).toBeLessThan(rootHalfWidth);
  });

  it("disc cylinder radius (rootRadius) is less than outerRadius", () => {
    const dsl = generateGearDsl(DEFAULT_GEAR_PARAMS);
    // disc = cylinder(FW, {rootRadius})
    const match = dsl.match(/disc = cylinder\(FW, ([\d.]+)\)/);
    expect(match).not.toBeNull();
    const rootRadius = parseFloat(match![1]);
    expect(rootRadius).toBeLessThan(DEFAULT_GEAR_PARAMS.outerRadius);
  });

  it("boreRadius < hubRadius invariant holds after extraction", () => {
    const params = extractGearParams(FULL_MANIFEST);
    expect(params.boreRadius).toBeLessThan(params.hubRadius);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 5: edge cases and integration
// ─────────────────────────────────────────────────────────────────────────────

describe("generateGearDsl — edge cases and integration", () => {
  it("N=8 (minimum): produces valid DSL with circularPattern(tooth, 8)", () => {
    const params: GearParams = { ...DEFAULT_GEAR_PARAMS, toothCount: 8 };
    const dsl = generateGearDsl(params);
    expect(validateDsl(dsl).ok).toBe(true);
    expect(dsl).toContain("circularPattern(tooth, 8)");
  });

  it("N=48 (fine pitch): produces valid DSL with circularPattern(tooth, 48)", () => {
    const params: GearParams = { ...DEFAULT_GEAR_PARAMS, toothCount: 48 };
    const dsl = generateGearDsl(params);
    expect(validateDsl(dsl).ok).toBe(true);
    expect(dsl).toContain("circularPattern(tooth, 48)");
  });

  it("large gear (outerRadius=150): produces valid DSL", () => {
    const params: GearParams = {
      ...DEFAULT_GEAR_PARAMS,
      outerRadius: 150,
      hubRadius: 30,
      boreRadius: 12,
    };
    const dsl = generateGearDsl(params);
    expect(validateDsl(dsl).ok).toBe(true);
  });

  it("round-trip: extractGearParams → generateGearDsl → validateDsl passes", () => {
    const params = extractGearParams(FULL_MANIFEST);
    const dsl = generateGearDsl(params);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 6: subtype detection via extractGearParams
// ─────────────────────────────────────────────────────────────────────────────

describe("extractGearParams — subtype detection", () => {
  it('"bevel gear" prompt → gearSubtype "bevel"', () => {
    const params = extractGearParams(FULL_MANIFEST, "bevel gear");
    expect(params.gearSubtype).toBe("bevel");
  });

  it('"spiral bevel gear" prompt → gearSubtype "bevel"', () => {
    const params = extractGearParams(FULL_MANIFEST, "spiral bevel gear");
    expect(params.gearSubtype).toBe("bevel");
  });

  it('"helical gear" prompt → gearSubtype "helical"', () => {
    const params = extractGearParams(FULL_MANIFEST, "helical gear");
    expect(params.gearSubtype).toBe("helical");
  });

  it('"herringbone gear" prompt → gearSubtype "helical"', () => {
    const params = extractGearParams(FULL_MANIFEST, "herringbone gear");
    expect(params.gearSubtype).toBe("helical");
  });

  it('"spur gear" prompt → gearSubtype "spur"', () => {
    const params = extractGearParams(FULL_MANIFEST, "spur gear");
    expect(params.gearSubtype).toBe("spur");
  });

  it('"gear" prompt (no qualifier) → gearSubtype "spur" by default', () => {
    const params = extractGearParams(FULL_MANIFEST, "gear");
    expect(params.gearSubtype).toBe("spur");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 7: generateBevelGearDsl
// ─────────────────────────────────────────────────────────────────────────────

describe("generateBevelGearDsl — DSL validity and geometry", () => {
  const bevelParams: GearParams = { ...DEFAULT_GEAR_PARAMS, gearSubtype: "bevel" };

  it("bevel params produce DSL that passes validateDsl()", () => {
    const dsl = generateGearDsl(bevelParams);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });

  it("bevel DSL contains 3-argument cylinder (frustum body)", () => {
    const dsl = generateGearDsl(bevelParams);
    // cone = cylinder(FW, outerRadius, innerRadius) — 3 numeric args
    expect(dsl).toMatch(/cylinder\(FW, [\d.]+, [\d.]+\)/);
  });

  it("bevel DSL contains circularPattern", () => {
    const dsl = generateGearDsl(bevelParams);
    expect(dsl).toContain("circularPattern");
  });

  it("bevel DSL contains union", () => {
    const dsl = generateGearDsl(bevelParams);
    expect(dsl).toContain("union");
  });

  it("bevel tooth extrude depth is less than faceWidth", () => {
    const dsl = generateGearDsl(bevelParams);
    // tooth = extrude(toothSk, {toothHeight}) where toothHeight = faceWidth * 0.6
    const match = dsl.match(/tooth = extrude\(toothSk, ([\d.]+)\)/);
    expect(match).not.toBeNull();
    const toothHeight = parseFloat(match![1]);
    expect(toothHeight).toBeLessThan(bevelParams.faceWidth);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 8: generateHelicalGearDsl
// ─────────────────────────────────────────────────────────────────────────────

describe("generateHelicalGearDsl — DSL validity and geometry", () => {
  const helicalParams: GearParams = { ...DEFAULT_GEAR_PARAMS, gearSubtype: "helical" };

  it("helical params produce DSL that passes validateDsl()", () => {
    const dsl = generateGearDsl(helicalParams);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });

  it("helical DSL contains circularPattern", () => {
    const dsl = generateGearDsl(helicalParams);
    expect(dsl).toContain("circularPattern");
  });

  it("helical Param.number face width is 1.2× the input faceWidth", () => {
    const dsl = generateGearDsl(helicalParams);
    const match = dsl.match(/Param\.number\("Face Width", ([\d.]+)\)/);
    expect(match).not.toBeNull();
    const embeddedFW = parseFloat(match![1]);
    expect(embeddedFW).toBeCloseTo(DEFAULT_GEAR_PARAMS.faceWidth * 1.2, 1);
  });

  it("helical round-trip: extractGearParams + generateGearDsl → validateDsl passes", () => {
    const params = extractGearParams(FULL_MANIFEST, "helical gear");
    const dsl = generateGearDsl(params);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 9: dispatch correctness
// ─────────────────────────────────────────────────────────────────────────────

describe("generateGearDsl — dispatch correctness", () => {
  it('gearSubtype "bevel" routes to bevel generator (frustum body in DSL)', () => {
    const dsl = generateGearDsl({ ...DEFAULT_GEAR_PARAMS, gearSubtype: "bevel" });
    // Bevel uses 3-arg cylinder; spur uses 2-arg. Pattern matches only 3-arg form.
    expect(dsl).toMatch(/cylinder\(FW, [\d.]+, [\d.]+\)/);
  });

  it('gearSubtype "helical" routes to helical generator (wider face width than spur)', () => {
    const base: GearParams = { ...DEFAULT_GEAR_PARAMS, faceWidth: 20 };
    const spurDsl = generateGearDsl({ ...base, gearSubtype: "spur" });
    const helicalDsl = generateGearDsl({ ...base, gearSubtype: "helical" });
    const spurFW = parseFloat(spurDsl.match(/Param\.number\("Face Width", ([\d.]+)\)/)![1]);
    const helicalFW = parseFloat(helicalDsl.match(/Param\.number\("Face Width", ([\d.]+)\)/)![1]);
    expect(helicalFW).toBeGreaterThan(spurFW);
  });

  it("gearSubtype undefined routes to spur — same output as explicit spur", () => {
    const withExplicit = generateGearDsl({ ...DEFAULT_GEAR_PARAMS, gearSubtype: "spur" });
    const withUndefined = generateGearDsl({ ...DEFAULT_GEAR_PARAMS, gearSubtype: undefined });
    expect(withExplicit).toBe(withUndefined);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 10: backward compatibility
// ─────────────────────────────────────────────────────────────────────────────

describe("gear-generator — backward compatibility", () => {
  it("extractGearParams(manifest) without prompt defaults to gearSubtype spur", () => {
    const params = extractGearParams(FULL_MANIFEST);
    expect(params.gearSubtype).toBe("spur");
  });

  it("generateGearDsl output is unchanged for spur compared to pre-subtype params", () => {
    // Verifies that adding gearSubtype:"spur" to DEFAULT_GEAR_PARAMS did not
    // alter the spur DSL output.
    const withSubtype = generateGearDsl({ ...DEFAULT_GEAR_PARAMS, gearSubtype: "spur" });
    const withoutSubtype = generateGearDsl({ ...DEFAULT_GEAR_PARAMS, gearSubtype: undefined });
    expect(withSubtype).toBe(withoutSubtype);
  });

  it('"rack and pinion" prompt → gearSubtype "spur" (not helical or bevel)', () => {
    const params = extractGearParams(FULL_MANIFEST, "rack and pinion");
    expect(params.gearSubtype).toBe("spur");
  });
});
