import { describe, it, expect } from "vitest";
import type { DecompositionResult } from "../decomposition/types";
import { validateDsl } from "../../dsl-validator";
import {
  extractBearingParams,
  generateBearingDsl,
  DEFAULT_BEARING_PARAMS,
  type BearingParams,
} from "./bearing-generator";

// ─────────────────────────────────────────────────────────────────────────────
// Fixtures
// ─────────────────────────────────────────────────────────────────────────────

function makeManifest(opts: {
  outerRadius?: number;
  outerHeight?: number;
  innerRadius?: number;
  ballRadius?: number;
  ballQuantity?: number;
  omitOuter?: boolean;
  omitInner?: boolean;
  omitBall?: boolean;
}): DecompositionResult {
  const components: DecompositionResult["components"] = [];

  if (!opts.omitOuter) {
    components.push({
      id: "outer",
      canonicalType: "bearing_outer_race",
      quantity: 1,
      required: true,
      sizeHint: {
        radius: opts.outerRadius ?? 30,
        height: opts.outerHeight ?? 8,
      },
      generatorTrigger: false,
    });
  }

  if (!opts.omitInner) {
    components.push({
      id: "inner",
      canonicalType: "bearing_inner_race",
      quantity: 1,
      required: true,
      sizeHint: {
        radius: opts.innerRadius ?? 12,
      },
      generatorTrigger: false,
    });
  }

  if (!opts.omitBall) {
    components.push({
      id: "balls",
      canonicalType: "bearing_ball",
      quantity: opts.ballQuantity ?? 12,
      required: true,
      sizeHint: {
        radius: opts.ballRadius ?? 4,
      },
      generatorTrigger: true,
    });
  }

  return {
    objectType: "bearing",
    generatorRequired: true,
    assemblyHints: [],
    components,
  };
}

const FULL_MANIFEST = makeManifest({});

// ─────────────────────────────────────────────────────────────────────────────
// Group 1: extractBearingParams — field extraction
// ─────────────────────────────────────────────────────────────────────────────

describe("extractBearingParams — field extraction", () => {
  it("extracts outerRadius from bearing_outer_race.sizeHint.radius", () => {
    const params = extractBearingParams(makeManifest({ outerRadius: 40 }));
    expect(params.outerRadius).toBe(40);
  });

  it("extracts innerRadius from bearing_inner_race.sizeHint.radius", () => {
    const params = extractBearingParams(makeManifest({ innerRadius: 15 }));
    expect(params.innerRadius).toBe(15);
  });

  it("extracts height from bearing_outer_race.sizeHint.height", () => {
    const params = extractBearingParams(makeManifest({ outerHeight: 12 }));
    expect(params.height).toBe(12);
  });

  it("extracts ballRadius from bearing_ball.sizeHint.radius", () => {
    const params = extractBearingParams(makeManifest({ ballRadius: 3 }));
    expect(params.ballRadius).toBe(3);
  });

  it("extracts ballCount from bearing_ball.quantity", () => {
    const params = extractBearingParams(makeManifest({ ballQuantity: 16 }));
    expect(params.ballCount).toBe(16);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 2: extractBearingParams — defaults and clamping
// ─────────────────────────────────────────────────────────────────────────────

describe("extractBearingParams — defaults and clamping", () => {
  it("falls back to outerRadius=30 when bearing_outer_race is absent", () => {
    const params = extractBearingParams(makeManifest({ omitOuter: true }));
    expect(params.outerRadius).toBe(DEFAULT_BEARING_PARAMS.outerRadius);
  });

  it("falls back to innerRadius=12 when bearing_inner_race is absent", () => {
    const params = extractBearingParams(makeManifest({ omitInner: true }));
    expect(params.innerRadius).toBe(DEFAULT_BEARING_PARAMS.innerRadius);
  });

  it("falls back to ballCount=12 when bearing_ball is absent", () => {
    const params = extractBearingParams(makeManifest({ omitBall: true }));
    expect(params.ballCount).toBe(DEFAULT_BEARING_PARAMS.ballCount);
  });

  it("clamps ballRadius to (outerRadius - innerRadius) / 2 - 1 when ball would not fit radially", () => {
    // outerRadius=20, innerRadius=12 → maxBallRadius = (20-12)/2 - 1 = 3
    const params = extractBearingParams(
      makeManifest({ outerRadius: 20, innerRadius: 12, ballRadius: 15 }),
    );
    expect(params.ballRadius).toBe((20 - params.innerRadius) / 2 - 1);
  });

  it("clamps ballCount to minimum 6 when manifest quantity is below threshold", () => {
    const params = extractBearingParams(makeManifest({ ballQuantity: 2 }));
    expect(params.ballCount).toBe(6);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 3: generateBearingDsl — DSL validity
// ─────────────────────────────────────────────────────────────────────────────

describe("generateBearingDsl — DSL validity", () => {
  it("DEFAULT_BEARING_PARAMS produces DSL that passes validateDsl()", () => {
    const dsl = generateBearingDsl(DEFAULT_BEARING_PARAMS);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });

  it("generated DSL contains circularPattern", () => {
    const dsl = generateBearingDsl(DEFAULT_BEARING_PARAMS);
    expect(dsl).toContain("circularPattern");
  });

  it("generated DSL contains union", () => {
    const dsl = generateBearingDsl(DEFAULT_BEARING_PARAMS);
    expect(dsl).toContain("union");
  });

  it("generated DSL contains sphere", () => {
    const dsl = generateBearingDsl(DEFAULT_BEARING_PARAMS);
    expect(dsl).toContain("sphere");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 4: generateBearingDsl — deep groove geometry
// ─────────────────────────────────────────────────────────────────────────────

describe("generateBearingDsl — deep groove geometry", () => {
  const dgParams: BearingParams = { ...DEFAULT_BEARING_PARAMS, bearingSubtype: "deep_groove" };

  it("deep groove DSL contains two 2-arg cylinder calls (ring bodies)", () => {
    const dsl = generateBearingDsl(dgParams);
    // Each race is subtract(cylinder(H, r1), cylinder(H, r2)) — 4 cylinder calls total
    const matches = dsl.match(/cylinder\(H,/g);
    expect(matches).not.toBeNull();
    expect(matches!.length).toBe(4);
  });

  it("trackOuter < outerRadius — outer race groove is inset from OD", () => {
    const dsl = generateBearingDsl(dgParams);
    // outerRace = subtract(cylinder(H, OR), cylinder(H, {trackOuter}))
    const match = dsl.match(
      /outerRace = subtract\(cylinder\(H, OR\), cylinder\(H, ([\d.]+)\)\)/,
    );
    expect(match).not.toBeNull();
    const trackOuter = parseFloat(match![1]);
    expect(trackOuter).toBeLessThan(dgParams.outerRadius);
  });

  it("trackInner > innerRadius — inner race groove is outset from bore", () => {
    const dsl = generateBearingDsl(dgParams);
    // innerRace = subtract(cylinder(H, {trackInner}), cylinder(H, IR))
    const match = dsl.match(
      /innerRace = subtract\(cylinder\(H, ([\d.]+)\), cylinder\(H, IR\)\)/,
    );
    expect(match).not.toBeNull();
    const trackInner = parseFloat(match![1]);
    expect(trackInner).toBeGreaterThan(dgParams.innerRadius);
  });

  it("ball translate Z-coordinate equals height / 2 (axially centred)", () => {
    const dsl = generateBearingDsl(dgParams);
    // ball = translate(ballRaw, {pitchRadius}, 0, {height/2})
    const match = dsl.match(/ball = translate\(ballRaw, [\d.]+, 0, ([\d.]+)\)/);
    expect(match).not.toBeNull();
    const ballZ = parseFloat(match![1]);
    expect(ballZ).toBeCloseTo(dgParams.height / 2, 1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 5: generateBearingDsl — thrust geometry
// ─────────────────────────────────────────────────────────────────────────────

describe("generateBearingDsl — thrust geometry", () => {
  const thrustParams: BearingParams = { ...DEFAULT_BEARING_PARAMS, bearingSubtype: "thrust" };

  it("thrust params produce DSL that passes validateDsl()", () => {
    const dsl = generateBearingDsl(thrustParams);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });

  it("thrust DSL contains translate(lowerRace, ...) — upper race is lifted", () => {
    const dsl = generateBearingDsl(thrustParams);
    expect(dsl).toMatch(/translate\(lowerRace, 0, 0, [\d.]+\)/);
  });

  it("upper race Z-offset equals height + 2 * ballRadius", () => {
    const dsl = generateBearingDsl(thrustParams);
    const match = dsl.match(/translate\(lowerRace, 0, 0, ([\d.]+)\)/);
    expect(match).not.toBeNull();
    const zOffset = parseFloat(match![1]);
    const expected = thrustParams.height + 2 * thrustParams.ballRadius;
    expect(zOffset).toBeCloseTo(expected, 1);
  });

  it("ball Z-centre equals height + ballRadius", () => {
    const dsl = generateBearingDsl(thrustParams);
    const match = dsl.match(/ball = translate\(ballRaw, [\d.]+, 0, ([\d.]+)\)/);
    expect(match).not.toBeNull();
    const ballZ = parseFloat(match![1]);
    const expected = thrustParams.height + thrustParams.ballRadius;
    expect(ballZ).toBeCloseTo(expected, 1);
  });

  it("circularPattern count matches ballCount", () => {
    const params: BearingParams = { ...thrustParams, ballCount: 10 };
    const dsl = generateBearingDsl(params);
    expect(dsl).toContain(`circularPattern(ball, 10)`);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 6: subtype detection via extractBearingParams
// ─────────────────────────────────────────────────────────────────────────────

describe("extractBearingParams — subtype detection", () => {
  it('"thrust bearing" prompt → bearingSubtype "thrust"', () => {
    const params = extractBearingParams(FULL_MANIFEST, "thrust bearing");
    expect(params.bearingSubtype).toBe("thrust");
  });

  it('"axial ball bearing" prompt → bearingSubtype "thrust"', () => {
    const params = extractBearingParams(FULL_MANIFEST, "axial ball bearing");
    expect(params.bearingSubtype).toBe("thrust");
  });

  it('"deep groove ball bearing" prompt → bearingSubtype "deep_groove"', () => {
    const params = extractBearingParams(FULL_MANIFEST, "deep groove ball bearing");
    expect(params.bearingSubtype).toBe("deep_groove");
  });

  it('"ball bearing" prompt (no qualifier) → bearingSubtype "deep_groove"', () => {
    const params = extractBearingParams(FULL_MANIFEST, "ball bearing");
    expect(params.bearingSubtype).toBe("deep_groove");
  });

  it('"bearing" prompt → bearingSubtype "deep_groove" by default', () => {
    const params = extractBearingParams(FULL_MANIFEST, "bearing");
    expect(params.bearingSubtype).toBe("deep_groove");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 7: dispatch correctness
// ─────────────────────────────────────────────────────────────────────────────

describe("generateBearingDsl — dispatch correctness", () => {
  it('bearingSubtype "thrust" routes to thrust generator (lowerRace translate in DSL)', () => {
    const dsl = generateBearingDsl({ ...DEFAULT_BEARING_PARAMS, bearingSubtype: "thrust" });
    expect(dsl).toMatch(/translate\(lowerRace, 0, 0, [\d.]+\)/);
  });

  it('bearingSubtype "deep_groove" routes to deep groove generator (no lowerRace translate)', () => {
    const dsl = generateBearingDsl({ ...DEFAULT_BEARING_PARAMS, bearingSubtype: "deep_groove" });
    expect(dsl).not.toMatch(/translate\(lowerRace, 0, 0, [\d.]+\)/);
  });

  it("bearingSubtype undefined routes to deep_groove — same output as explicit deep_groove", () => {
    const withExplicit = generateBearingDsl({ ...DEFAULT_BEARING_PARAMS, bearingSubtype: "deep_groove" });
    const withUndefined = generateBearingDsl({ ...DEFAULT_BEARING_PARAMS, bearingSubtype: undefined });
    expect(withExplicit).toBe(withUndefined);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group 8: backward compatibility
// ─────────────────────────────────────────────────────────────────────────────

describe("bearing-generator — backward compatibility", () => {
  it("extractBearingParams(manifest) without prompt defaults to bearingSubtype deep_groove", () => {
    const params = extractBearingParams(FULL_MANIFEST);
    expect(params.bearingSubtype).toBe("deep_groove");
  });

  it("generateBearingDsl output is unchanged for deep_groove vs undefined subtype", () => {
    const withSubtype  = generateBearingDsl({ ...DEFAULT_BEARING_PARAMS, bearingSubtype: "deep_groove" });
    const withUndefined = generateBearingDsl({ ...DEFAULT_BEARING_PARAMS, bearingSubtype: undefined });
    expect(withSubtype).toBe(withUndefined);
  });

  it("round-trip: extractBearingParams → generateBearingDsl → validateDsl passes", () => {
    const params = extractBearingParams(FULL_MANIFEST);
    const dsl = generateBearingDsl(params);
    const result = validateDsl(dsl);
    expect(result.ok, `Expected ok=true but got: ${result.error}`).toBe(true);
  });
});
