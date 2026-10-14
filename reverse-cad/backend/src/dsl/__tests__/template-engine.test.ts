import { describe, it, expect } from 'vitest';
import { renderTemplate, extractPlaceholders, validatePlaceholders } from '../template-engine';

describe('extractPlaceholders', () => {
  it('returns empty array for template with no placeholders', () => {
    expect(extractPlaceholders('box(100, 50, 30)')).toEqual([]);
  });

  it('extracts a single placeholder body', () => {
    expect(extractPlaceholders('box({{width}}, 50, 30)')).toEqual(['width']);
  });

  it('extracts multiple placeholder bodies', () => {
    const result = extractPlaceholders('cylinder({{bore_diameter_mm / 2}}, {{height_mm}})');
    expect(result).toEqual(['bore_diameter_mm / 2', 'height_mm']);
  });

  it('trims whitespace from placeholder bodies', () => {
    expect(extractPlaceholders('box( {{ width }} )')).toEqual(['width']);
  });

  it('handles adjacent placeholders', () => {
    const result = extractPlaceholders('{{a}}{{b}}');
    expect(result).toEqual(['a', 'b']);
  });
});

describe('renderTemplate', () => {
  const p = { bore_diameter_mm: 47, retention_groove_depth_mm: 2, height_mm: 30 };

  it('returns the template unchanged when no placeholders', () => {
    const r = renderTemplate('box(100, 50, 30)', {});
    expect(r.ok).toBe(true);
    expect(r.output).toBe('box(100, 50, 30)');
  });

  it('substitutes a simple variable placeholder', () => {
    const r = renderTemplate('height({{height_mm}})', p);
    expect(r.ok).toBe(true);
    expect(r.output).toBe('height(30)');
  });

  it('evaluates arithmetic expressions in placeholders', () => {
    const r = renderTemplate('radius({{bore_diameter_mm / 2}})', p);
    expect(r.ok).toBe(true);
    expect(r.output).toBe('radius(23.5)');
  });

  it('evaluates complex expression', () => {
    const r = renderTemplate('{{bore_diameter_mm / 2 + retention_groove_depth_mm * 0.5}}', p);
    expect(r.ok).toBe(true);
    expect(r.output).toBe('24.5');
  });

  it('evaluates floor() function call', () => {
    const r = renderTemplate('{{floor(bore_diameter_mm / 2)}}', p);
    expect(r.ok).toBe(true);
    expect(r.output).toBe('23');
  });

  it('strips trailing zeros from output numbers', () => {
    const r = renderTemplate('{{bore_diameter_mm / 1}}', p);
    expect(r.ok).toBe(true);
    expect(r.output).not.toContain('.000000');
    expect(r.output).toBe('47');
  });

  it('handles multiple placeholders in one template', () => {
    const r = renderTemplate(
      'cylinder({{bore_diameter_mm / 2}}, {{height_mm}})',
      p,
    );
    expect(r.ok).toBe(true);
    expect(r.output).toBe('cylinder(23.5, 30)');
  });

  it('returns error when variable is not found', () => {
    const r = renderTemplate('{{unknown_param}}', p);
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.errors[0]!.placeholder).toContain('unknown_param');
  });

  it('leaves placeholder unsubstituted on error', () => {
    const r = renderTemplate('x = {{missing}}', p);
    expect(r.output).toContain('{{missing}}');
  });

  it('passes through string param values', () => {
    const r = renderTemplate('type({{material}})', { material: 'steel' });
    expect(r.ok).toBe(true);
    expect(r.output).toBe('type(steel)');
  });

  it('handles bearing seat DSL template expression', () => {
    const params = {
      bore_diameter_mm: 30,
      outer_diameter_mm: 62,
      width_mm: 16,
    };
    const template = `
// Bearing seat template @1.0.0
inner_r = {{bore_diameter_mm / 2}}
outer_r = {{outer_diameter_mm / 2}}
w = {{width_mm}}
`.trim();
    const r = renderTemplate(template, params);
    expect(r.ok).toBe(true);
    expect(r.output).toContain('inner_r = 15');
    expect(r.output).toContain('outer_r = 31');
    expect(r.output).toContain('w = 16');
  });
});

describe('validatePlaceholders', () => {
  it('returns no errors when all placeholders are covered', () => {
    const errs = validatePlaceholders('{{width}} {{height}}', new Set(['width', 'height']));
    expect(errs).toHaveLength(0);
  });

  it('returns an error for an uncovered placeholder', () => {
    const errs = validatePlaceholders('{{width}} {{missing}}', new Set(['width']));
    expect(errs.length).toBeGreaterThan(0);
    expect(errs[0]!.placeholder).toContain('missing');
  });
});
