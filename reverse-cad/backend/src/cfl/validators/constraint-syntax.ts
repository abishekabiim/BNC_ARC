import type { ValidationError } from '../errors';
import type { SeedComponent } from '../types';

// ─── Tokeniser ─────────────────────────────────────────────────────────────────

type TokKind = 'ident' | 'number' | 'cmp' | 'arith' | 'lparen' | 'rparen' | 'comma';

interface Token {
  kind: TokKind;
  value: string;
  pos: number;
}

const COMPARISON_OPS = new Set(['>=', '<=', '!=', '==', '>', '<']);
const ARITHMETIC_OPS = new Set(['+', '-', '*', '/', '%']);
const ALLOWED_FUNCTIONS = new Set(['floor', 'ceil', 'round', 'abs', 'min', 'max', 'sqrt']);

export function tokenize(expr: string): Token[] | { error: string } {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) { i++; continue; }

    // Two-char comparison ops
    if (i + 1 < expr.length) {
      const two = ch + expr[i + 1];
      if (COMPARISON_OPS.has(two)) {
        tokens.push({ kind: 'cmp', value: two, pos: i });
        i += 2;
        continue;
      }
    }
    // Single-char comparison ops
    if (COMPARISON_OPS.has(ch)) {
      tokens.push({ kind: 'cmp', value: ch, pos: i });
      i++;
      continue;
    }

    if (ARITHMETIC_OPS.has(ch)) {
      tokens.push({ kind: 'arith', value: ch, pos: i });
      i++;
      continue;
    }

    if (ch === '(') { tokens.push({ kind: 'lparen', value: '(', pos: i }); i++; continue; }
    if (ch === ')') { tokens.push({ kind: 'rparen', value: ')', pos: i }); i++; continue; }
    if (ch === ',') { tokens.push({ kind: 'comma',  value: ',', pos: i }); i++; continue; }

    if (/[0-9]/.test(ch)) {
      let num = '';
      const start = i;
      while (i < expr.length && /[0-9.]/.test(expr[i])) num += expr[i++];
      tokens.push({ kind: 'number', value: num, pos: start });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      const start = i;
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) ident += expr[i++];
      tokens.push({ kind: 'ident', value: ident, pos: start });
      continue;
    }

    return { error: `Unexpected character '${ch}' at position ${i}` };
  }

  return tokens;
}

// ─── Expression syntax validator ──────────────────────────────────────────────

export function validateExpression(
  expr: string,
  paramNames: Set<string>,
  filePath: string,
  fieldPrefix: string,
  slug: string,
): ValidationError[] {
  const e: ValidationError[] = [];

  if (!expr.trim()) {
    e.push({ filePath, componentSlug: slug, module: 'constraint-syntax', severity: 'error',
             field: fieldPrefix, message: 'Expression is empty' });
    return e;
  }

  const result = tokenize(expr);
  if ('error' in result) {
    e.push({ filePath, componentSlug: slug, module: 'constraint-syntax', severity: 'error',
             field: fieldPrefix, message: `Tokenize error: ${result.error}` });
    return e;
  }

  const tokens = result;

  // Balanced parentheses
  let depth = 0;
  for (const t of tokens) {
    if (t.kind === 'lparen') depth++;
    if (t.kind === 'rparen') depth--;
    if (depth < 0) {
      e.push({ filePath, componentSlug: slug, module: 'constraint-syntax', severity: 'error',
               field: fieldPrefix, message: `Unbalanced parentheses: unexpected ')' at position ${t.pos}` });
      break;
    }
  }
  if (depth > 0)
    e.push({ filePath, componentSlug: slug, module: 'constraint-syntax', severity: 'error',
             field: fieldPrefix, message: `Unbalanced parentheses: ${depth} unclosed '('` });

  // Identifier checks: distinguish function calls from variable references
  let cmpCount = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind === 'cmp') { cmpCount++; continue; }

    if (t.kind === 'ident') {
      const nextIsLParen = i + 1 < tokens.length && tokens[i + 1].kind === 'lparen';
      if (nextIsLParen) {
        if (!ALLOWED_FUNCTIONS.has(t.value))
          e.push({ filePath, componentSlug: slug, module: 'constraint-syntax', severity: 'error',
                   field: fieldPrefix,
                   message: `Unknown function '${t.value}'. Allowed: ${[...ALLOWED_FUNCTIONS].join(', ')}` });
      } else {
        if (!paramNames.has(t.value))
          e.push({ filePath, componentSlug: slug, module: 'constraint-syntax', severity: 'error',
                   field: fieldPrefix,
                   message: `Unknown variable '${t.value}' — not a declared parameter name` });
      }
    }
  }

  if (cmpCount === 0)
    e.push({ filePath, componentSlug: slug, module: 'constraint-syntax', severity: 'error',
             field: fieldPrefix,
             message: `Expression contains no comparison operator (>= <= > < == !=): '${expr}'` });

  return e;
}

// ─── Component-level constraint syntax validator ───────────────────────────────

export function validateConstraintSyntax(c: SeedComponent, filePath: string): ValidationError[] {
  const e: ValidationError[] = [];
  const paramNames = new Set(c.params.map(p => p.param_name));
  const seenExpressions = new Set<string>();

  for (let i = 0; i < c.constraints.length; i++) {
    const constraint = c.constraints[i];
    const field = `constraints[${i}].expression`;

    // Duplicate expression
    const normalized = constraint.expression.replace(/\s+/g, ' ').trim();
    if (seenExpressions.has(normalized))
      e.push({ filePath, componentSlug: c.slug, module: 'constraint-syntax', severity: 'warning',
               field, message: `Duplicate constraint expression: '${constraint.expression}'` });
    seenExpressions.add(normalized);

    const exprErrors = validateExpression(
      constraint.expression, paramNames, filePath, field, c.slug
    );
    e.push(...exprErrors);
  }

  return e;
}
