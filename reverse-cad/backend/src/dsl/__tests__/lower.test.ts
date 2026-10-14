import { describe, it, expect } from 'vitest';
import { tokenize } from '../tokenizer';
import { parse } from '../parser';
import { lower } from '../lower';

function compile(src: string) {
  const { tokens } = tokenize(src);
  const { program: ast } = parse(tokens);
  return lower(ast);
}

describe('lower', () => {
  it('lowers an empty program', () => {
    const r = compile('');
    expect(r.ok).toBe(true);
    expect(r.program.bindings).toHaveLength(0);
    expect(r.program.finalValue).toBeNull();
  });

  it('lowers a simple number binding', () => {
    const r = compile('W = 120');
    expect(r.ok).toBe(true);
    const b = r.program.bindings[0];
    expect(b).toBeDefined();
    expect(b!.name).toBe('W');
    expect(b!.value.type).toBe('number');
  });

  it('lowers a box() call to an op node', () => {
    const r = compile('b = box(100, 50, 30)');
    expect(r.ok).toBe(true);
    const b = r.program.bindings[0];
    expect(b!.value.type).toBe('op');
    expect((b!.value as { op: string }).op).toBe('box');
  });

  it('lowers Param.number and hoists into params', () => {
    const r = compile('W = Param.number("Width", 120, 60, 200)');
    expect(r.ok).toBe(true);
    expect(r.program.params).toHaveLength(1);
    expect(r.program.params[0]!.name).toBe('W');
  });

  it('lowers union() call', () => {
    const r = compile('result = union(a, b)');
    expect(r.ok).toBe(true);
    const bind = r.program.bindings[0];
    expect((bind!.value as { op: string }).op).toBe('union');
  });

  it('lowers translate() call', () => {
    const r = compile('out = translate(box(1,1,1), 5, 0, 0)');
    expect(r.ok).toBe(true);
    const bind = r.program.bindings[0];
    expect((bind!.value as { op: string }).op).toBe('translate');
  });

  it('lowers extrude() call', () => {
    const r = compile('e = extrude(sk, 10)');
    expect(r.ok).toBe(true);
    const bind = r.program.bindings[0];
    expect((bind!.value as { op: string }).op).toBe('extrude');
  });

  it('lowers revolve() call', () => {
    const r = compile('r = revolve(sk, 360)');
    expect(r.ok).toBe(true);
    const bind = r.program.bindings[0];
    expect((bind!.value as { op: string }).op).toBe('revolve');
  });

  it('lowers fillet() call', () => {
    const r = compile('f = fillet(solid, 2)');
    expect(r.ok).toBe(true);
    const bind = r.program.bindings[0];
    expect((bind!.value as { op: string }).op).toBe('fillet');
  });

  it('sets the finalValue for the last expression statement', () => {
    const r = compile('W = 10\nbox(W, W, W)');
    expect(r.ok).toBe(true);
    expect(r.program.finalValue).toBeDefined();
    expect(r.program.finalValue!.type).toBe('op');
  });

  it('marks unknown functions with op unknown', () => {
    const r = compile('x = unknownFunc(1, 2)');
    expect(r.ok).toBe(true);
    const bind = r.program.bindings[0];
    expect((bind!.value as { op: string }).op).toBe('unknown');
  });

  it('emits error for Param.number used as expression statement (not assigned)', () => {
    const r = compile('Param.number("Width", 100, 10, 500)');
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.errors[0]!.message).toContain('assigned');
  });

  it('handles multi-Param.number correctly', () => {
    const r = compile('W = Param.number("W", 100, 10, 500)\nH = Param.number("H", 50, 5, 250)');
    expect(r.ok).toBe(true);
    expect(r.program.params).toHaveLength(2);
    const names = r.program.params.map(p => p.name);
    expect(names).toContain('W');
    expect(names).toContain('H');
  });

  it('collects sketch_method expression statements into sketchCalls', () => {
    const r = compile('sk = sketch("xy")\nsk.line(0, 0, 10, 0)\nsk.line(10, 0, 10, 10)\nextrude(sk, 5)');
    expect(r.ok).toBe(true);
    expect(r.program.sketchCalls).toHaveLength(2);
    expect(r.program.sketchCalls[0]!.srcName).toBe('line');
    expect(r.program.sketchCalls[1]!.srcName).toBe('line');
    expect(r.program.sketchCalls[0]!.args[0]).toMatchObject({ type: 'ref', name: 'sk' });
    expect(r.program.sketchCalls[0]!.args[1]).toMatchObject({ type: 'number', value: 0 });
  });
});
