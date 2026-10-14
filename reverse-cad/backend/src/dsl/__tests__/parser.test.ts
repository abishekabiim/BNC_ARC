import { describe, it, expect } from 'vitest';
import { tokenize } from '../tokenizer';
import { parse } from '../parser';
import type { AssignStmt, ExprStmt, CallExpr, MemberExpr } from '../ast';

function parseSource(src: string) {
  const { tokens } = tokenize(src);
  return parse(tokens);
}

describe('parse', () => {
  it('parses an empty program', () => {
    const r = parseSource('');
    expect(r.ok).toBe(true);
    expect(r.program.stmts).toHaveLength(0);
  });

  it('parses a number assignment', () => {
    const r = parseSource('W = 120');
    expect(r.ok).toBe(true);
    const stmt = r.program.stmts[0] as AssignStmt;
    expect(stmt.kind).toBe('assign');
    expect(stmt.name).toBe('W');
    expect(stmt.value.kind).toBe('number');
  });

  it('parses a function call expression statement', () => {
    const r = parseSource('box(100, 50, 30)');
    expect(r.ok).toBe(true);
    const stmt = r.program.stmts[0] as ExprStmt;
    expect(stmt.kind).toBe('expr');
    const call = stmt.expr as CallExpr;
    expect(call.kind).toBe('call');
    expect((call.callee as { name: string }).name).toBe('box');
    expect(call.args).toHaveLength(3);
  });

  it('parses a method chain (member expr call)', () => {
    const r = parseSource('sk.line(0, 0, 10, 0)');
    expect(r.ok).toBe(true);
    const stmt = r.program.stmts[0] as ExprStmt;
    const call = stmt.expr as CallExpr;
    expect(call.kind).toBe('call');
    const member = call.callee as MemberExpr;
    expect(member.kind).toBe('member');
    expect(member.property).toBe('line');
  });

  it('parses Param.number assignment', () => {
    const r = parseSource('W = Param.number("Width", 120, 60, 200)');
    expect(r.ok).toBe(true);
    const stmt = r.program.stmts[0] as AssignStmt;
    expect(stmt.kind).toBe('assign');
    expect(stmt.name).toBe('W');
    const call = stmt.value as CallExpr;
    expect(call.kind).toBe('call');
    const member = call.callee as MemberExpr;
    expect(member.kind).toBe('member');
    expect(member.property).toBe('number');
  });

  it('parses multiple statements', () => {
    const r = parseSource('W = 100\nH = 50');
    expect(r.ok).toBe(true);
    expect(r.program.stmts).toHaveLength(2);
  });

  it('parses array literal', () => {
    const r = parseSource('a = [1, 2, 3]');
    expect(r.ok).toBe(true);
    const stmt = r.program.stmts[0] as AssignStmt;
    expect(stmt.value.kind).toBe('array');
  });

  it('parses object literal', () => {
    const r = parseSource('opts = { angle: 90, depth: 5 }');
    expect(r.ok).toBe(true);
    const stmt = r.program.stmts[0] as AssignStmt;
    expect(stmt.value.kind).toBe('object');
  });

  it('skips comment lines without error', () => {
    const r = parseSource('// this is a comment\nW = 10');
    expect(r.ok).toBe(true);
    expect(r.program.stmts).toHaveLength(1);
  });

  it('parses nested calls', () => {
    const r = parseSource('result = translate(box(10, 10, 10), 5, 0, 0)');
    expect(r.ok).toBe(true);
    const stmt = r.program.stmts[0] as AssignStmt;
    const outer = stmt.value as CallExpr;
    expect(outer.kind).toBe('call');
    expect((outer.args[0] as CallExpr).kind).toBe('call');
  });

  it('attaches source locations to nodes', () => {
    const r = parseSource('W = 120');
    const stmt = r.program.stmts[0] as AssignStmt;
    expect(stmt.loc).toBeDefined();
    expect(stmt.loc.line).toBe(1);
  });
});
