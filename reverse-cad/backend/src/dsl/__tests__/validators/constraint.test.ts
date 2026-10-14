import { describe, it, expect } from 'vitest';
import {
  validateConstraintExpression,
  validateConstraintExpressions,
  evaluateConstraint,
  findViolatedConstraints,
} from '../../validators/constraint';

const params = new Set(['width', 'height', 'depth', 'bore_diameter_mm']);

describe('validateConstraintExpression', () => {
  it('accepts a valid >= comparison', () => {
    expect(validateConstraintExpression('width >= 10', params)).toHaveLength(0);
  });

  it('accepts a valid <= comparison', () => {
    expect(validateConstraintExpression('height <= 500', params)).toHaveLength(0);
  });

  it('accepts a valid > comparison', () => {
    expect(validateConstraintExpression('bore_diameter_mm > 5', params)).toHaveLength(0);
  });

  it('accepts a valid < comparison', () => {
    expect(validateConstraintExpression('depth < width', params)).toHaveLength(0);
  });

  it('accepts a valid == comparison', () => {
    expect(validateConstraintExpression('width == height', params)).toHaveLength(0);
  });

  it('accepts a valid != comparison', () => {
    expect(validateConstraintExpression('width != 0', params)).toHaveLength(0);
  });

  it('rejects an expression with no comparison operator', () => {
    const errs = validateConstraintExpression('width + 10', params);
    expect(errs.length).toBeGreaterThan(0);
  });

  it('rejects empty expression', () => {
    const errs = validateConstraintExpression('', params);
    expect(errs.length).toBeGreaterThan(0);
  });

  it('rejects expression with unknown identifier', () => {
    const errs = validateConstraintExpression('unknown_param >= 10', params);
    expect(errs.length).toBeGreaterThan(0);
    expect(errs[0]!.error).toContain('unknown_param');
  });

  it('accepts floor(width) >= 10 with math function', () => {
    expect(validateConstraintExpression('floor(width) >= 10', params)).toHaveLength(0);
  });

  it('includes field attribute in error when provided', () => {
    const errs = validateConstraintExpression('', params, 'constraints[0].expression');
    expect(errs[0]!.field).toBe('constraints[0].expression');
  });
});

describe('validateConstraintExpressions', () => {
  it('returns ok:true with no errors for valid expressions', () => {
    const result = validateConstraintExpressions(
      [{ expression: 'width >= 10' }, { expression: 'height <= 500' }],
      new Set(['width', 'height']),
    );
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('returns ok:false with errors for invalid expressions', () => {
    const result = validateConstraintExpressions(
      [{ expression: 'width >= 10' }, { expression: 'no_comparison_here' }],
      new Set(['width']),
    );
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });
});

describe('evaluateConstraint', () => {
  const vals = { width: 100, height: 50, depth: 30 };

  it('evaluates true for satisfied constraint', () => {
    expect(evaluateConstraint('width >= 10', vals)).toBe(true);
  });

  it('evaluates false for violated constraint', () => {
    expect(evaluateConstraint('width <= 10', vals)).toBe(false);
  });

  it('evaluates two-param constraint', () => {
    expect(evaluateConstraint('depth < width', vals)).toBe(true);
  });

  it('throws for invalid constraint expression', () => {
    expect(() => evaluateConstraint('bad expression @', vals)).toThrow();
  });
});

describe('findViolatedConstraints', () => {
  const vals = { width: 100, height: 50, depth: 30 };

  it('returns empty array when no constraints are violated', () => {
    const violated = findViolatedConstraints(['width >= 10', 'depth >= 5'], vals);
    expect(violated).toHaveLength(0);
  });

  it('returns violated constraint expressions', () => {
    const violated = findViolatedConstraints(['width >= 10', 'width <= 50'], vals);
    expect(violated).toContain('width <= 50');
    expect(violated).not.toContain('width >= 10');
  });

  it('returns all violated constraints', () => {
    const violated = findViolatedConstraints(['width <= 10', 'height >= 1000'], vals);
    expect(violated).toHaveLength(2);
  });
});
