import { describe, it, expect } from 'vitest';
import { extractIdentifiers, evaluateExpression } from '../expressions';

describe('extractIdentifiers', () => {
  it('returns empty array for empty string', () => {
    expect(extractIdentifiers('')).toEqual([]);
  });

  it('extracts a single identifier', () => {
    expect(extractIdentifiers('width')).toEqual(['width']);
  });

  it('extracts multiple identifiers from arithmetic expression', () => {
    expect(extractIdentifiers('bore_diameter_mm / 2')).toEqual(['bore_diameter_mm']);
  });

  it('extracts all identifiers including function names', () => {
    expect(extractIdentifiers('floor(width / 2)')).toEqual(['floor', 'width']);
  });

  it('extracts from complex expression', () => {
    const ids = extractIdentifiers('bore_diameter_mm / 2 + retention_groove_depth_mm * 0.5');
    expect(ids).toContain('bore_diameter_mm');
    expect(ids).toContain('retention_groove_depth_mm');
  });

  it('returns identifiers including duplicates', () => {
    const ids = extractIdentifiers('width * width');
    expect(ids).toEqual(['width', 'width']);
  });
});

describe('evaluateExpression', () => {
  const params = { width: 100, depth: 50, bore: 47, h: 23 };

  it('evaluates a simple number', () => {
    const r = evaluateExpression('42', {});
    expect(r).toEqual({ ok: true, value: 42 });
  });

  it('evaluates a variable reference', () => {
    const r = evaluateExpression('width', params);
    expect(r).toEqual({ ok: true, value: 100 });
  });

  it('evaluates division', () => {
    const r = evaluateExpression('bore / 2', params);
    expect(r).toEqual({ ok: true, value: 23.5 });
  });

  it('evaluates complex arithmetic', () => {
    const r = evaluateExpression('bore / 2 + h', params);
    expect(r).toMatchObject({ ok: true, value: 46.5 });
  });

  it('evaluates multiplication', () => {
    const r = evaluateExpression('width * depth', params);
    expect(r).toEqual({ ok: true, value: 5000 });
  });

  it('evaluates subtraction', () => {
    const r = evaluateExpression('width - depth', params);
    expect(r).toEqual({ ok: true, value: 50 });
  });

  it('evaluates modulo', () => {
    const r = evaluateExpression('width % 30', params);
    expect(r).toEqual({ ok: true, value: 10 });
  });

  it('evaluates exponentiation', () => {
    const r = evaluateExpression('2 ** 8', {});
    expect(r).toEqual({ ok: true, value: 256 });
  });

  it('evaluates floor()', () => {
    const r = evaluateExpression('floor(bore / 2)', params);
    expect(r).toEqual({ ok: true, value: 23 });
  });

  it('evaluates ceil()', () => {
    const r = evaluateExpression('ceil(bore / 2)', params);
    expect(r).toEqual({ ok: true, value: 24 });
  });

  it('evaluates round()', () => {
    const r = evaluateExpression('round(bore / 2)', params);
    expect(r).toEqual({ ok: true, value: 24 });
  });

  it('evaluates abs()', () => {
    const r = evaluateExpression('abs(-5)', {});
    expect(r).toEqual({ ok: true, value: 5 });
  });

  it('evaluates sqrt()', () => {
    const r = evaluateExpression('sqrt(9)', {});
    expect(r).toEqual({ ok: true, value: 3 });
  });

  it('evaluates min()', () => {
    const r = evaluateExpression('min(width, depth)', params);
    expect(r).toEqual({ ok: true, value: 50 });
  });

  it('evaluates max()', () => {
    const r = evaluateExpression('max(width, depth)', params);
    expect(r).toEqual({ ok: true, value: 100 });
  });

  it('evaluates unary minus', () => {
    const r = evaluateExpression('-width', params);
    expect(r).toEqual({ ok: true, value: -100 });
  });

  it('evaluates parenthesized expressions', () => {
    const r = evaluateExpression('(width + depth) * 2', params);
    expect(r).toEqual({ ok: true, value: 300 });
  });

  it('evaluates comparison >= returning boolean', () => {
    const r = evaluateExpression('width >= depth', params);
    expect(r).toEqual({ ok: true, value: true });
  });

  it('evaluates comparison < returning boolean', () => {
    const r = evaluateExpression('depth < bore', params);
    expect(r).toEqual({ ok: true, value: false });
  });

  it('returns error for unknown variable', () => {
    const r = evaluateExpression('unknown_var', params);
    expect(r.ok).toBe(false);
    expect((r as { ok: false; error: string }).error).toContain('unknown_var');
  });

  it('returns error for unknown function', () => {
    const r = evaluateExpression('eval(1)', params);
    expect(r.ok).toBe(false);
  });

  it('returns error for division by zero', () => {
    const r = evaluateExpression('10 / 0', {});
    expect(r.ok).toBe(false);
    expect((r as { ok: false; error: string }).error).toContain('zero');
  });

  it('returns error for empty expression', () => {
    const r = evaluateExpression('', {});
    expect(r.ok).toBe(false);
  });

  it('returns error for invalid character', () => {
    const r = evaluateExpression('width @ 2', params);
    expect(r.ok).toBe(false);
  });

  it('evaluates bearing seat template expression', () => {
    const p = { bore_diameter_mm: 47, retention_groove_depth_mm: 2 };
    const r = evaluateExpression('bore_diameter_mm / 2 + retention_groove_depth_mm * 0.5', p);
    expect(r).toMatchObject({ ok: true, value: 24.5 });
  });
});
