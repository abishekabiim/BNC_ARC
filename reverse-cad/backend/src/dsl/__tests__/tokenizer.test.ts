import { describe, it, expect } from 'vitest';
import { tokenize } from '../tokenizer';
import type { TokenKind } from '../tokenizer';

function kinds(src: string): TokenKind[] {
  const r = tokenize(src);
  return r.tokens.map(t => t.kind);
}

function values(src: string): string[] {
  const r = tokenize(src);
  return r.tokens.map(t => t.value);
}

describe('tokenize', () => {
  it('returns EOF for empty string', () => {
    const r = tokenize('');
    expect(r.ok).toBe(true);
    expect(r.tokens).toHaveLength(1);
    expect(r.tokens[0]!.kind).toBe('EOF');
  });

  it('tokenizes a simple assignment', () => {
    const k = kinds('W = 120');
    expect(k).toEqual(['IDENT', 'EQUALS', 'NUMBER', 'EOF']);
  });

  it('tokenizes a function call', () => {
    const k = kinds('box(W, 50, 30)');
    expect(k).toEqual(['IDENT', 'LPAREN', 'IDENT', 'COMMA', 'NUMBER', 'COMMA', 'NUMBER', 'RPAREN', 'EOF']);
  });

  it('tokenizes a string literal', () => {
    const r = tokenize('"Width"');
    expect(r.ok).toBe(true);
    expect(r.tokens[0]!.kind).toBe('STRING');
    expect(r.tokens[0]!.value).toBe('"Width"');
  });

  it('tokenizes a float number', () => {
    const r = tokenize('3.14');
    expect(r.tokens[0]!.kind).toBe('NUMBER');
    expect(r.tokens[0]!.value).toBe('3.14');
  });

  it('tokenizes a DOT', () => {
    const k = kinds('sk.line');
    expect(k).toContain('DOT');
  });

  it('tokenizes LBRACE and RBRACE', () => {
    const k = kinds('{ angle: 90 }');
    expect(k[0]).toBe('LBRACE');
    expect(k).toContain('RBRACE');
    expect(k).toContain('COLON');
  });

  it('tokenizes LBRACKET and RBRACKET', () => {
    const k = kinds('[[0,0],[1,1]]');
    expect(k[0]).toBe('LBRACKET');
    expect(k).toContain('RBRACKET');
  });

  it('records NEWLINE tokens', () => {
    const k = kinds('a = 1\nb = 2');
    expect(k).toContain('NEWLINE');
  });

  it('records COMMENT tokens', () => {
    const k = kinds('// this is a comment\nbox(1,1,1)');
    expect(k[0]).toBe('COMMENT');
  });

  it('records correct line numbers', () => {
    const r = tokenize('a\nb');
    expect(r.ok).toBe(true);
    const b = r.tokens.find(t => t.value === 'b');
    expect(b?.line).toBe(2);
  });

  it('records correct column numbers', () => {
    const r = tokenize('  abc');
    expect(r.ok).toBe(true);
    expect(r.tokens[0]!.col).toBe(3);
  });

  it('tokenizes Param.number DSL line', () => {
    const k = kinds('W = Param.number("Width", 120, 60, 200)');
    expect(k).toContain('IDENT');
    expect(k).toContain('EQUALS');
    expect(k).toContain('DOT');
    expect(k).toContain('STRING');
    expect(k).toContain('NUMBER');
  });

  it('tokenizes scientific notation', () => {
    const r = tokenize('1.5e-3');
    expect(r.tokens[0]!.kind).toBe('NUMBER');
    expect(r.tokens[0]!.value).toBe('1.5e-3');
  });

  it('recovers from unknown character and records error', () => {
    const r = tokenize('a@b');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.length).toBeGreaterThan(0);
      expect(r.errors[0]!.error).toContain('@');
    }
    // Should still produce tokens for a and b
    const idents = r.tokens.filter(t => t.kind === 'IDENT');
    expect(idents.length).toBeGreaterThanOrEqual(2);
  });

  it('produces correct values for identifiers', () => {
    const v = values('hello world');
    expect(v).toContain('hello');
    expect(v).toContain('world');
  });
});
