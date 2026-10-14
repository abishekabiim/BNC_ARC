/**
 * DSL expression utilities.
 *
 * Canonical home for identifier extraction and arithmetic expression evaluation.
 * The `extractIdentifiers` function was previously in `src/cfl/template-loader.ts`;
 * it now lives here (OI-005 resolution) so the CFL layer does not own DSL logic.
 */

// ─── Identifier extraction ────────────────────────────────────────────────────

const IDENT_RE = /[a-zA-Z_][a-zA-Z0-9_]*/g;

/**
 * Return every identifier that appears in `expression`, including duplicates.
 * Does NOT filter out keywords or function names — callers decide what to do
 * with non-parameter identifiers.
 */
export function extractIdentifiers(expression: string): string[] {
  const idents: string[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(IDENT_RE.source, 'g');
  while ((m = re.exec(expression)) !== null) idents.push(m[0]);
  return idents;
}

// ─── Arithmetic expression evaluator ─────────────────────────────────────────
// Used by the template engine to evaluate {{expression}} placeholders.
// Supports: numbers, variable references, +  -  *  /  %  ** (exponentiation),
//           unary minus, parentheses, and a small set of Math functions.

const MATH_FUNCS: Record<string, (...args: number[]) => number> = {
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  abs: Math.abs,
  sqrt: Math.sqrt,
  min: (...a) => Math.min(...a),
  max: (...a) => Math.max(...a),
  pow: Math.pow,
  log: Math.log,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
};

export type ParamValues = Readonly<Record<string, number | string | boolean>>;

export interface EvalResult {
  readonly ok: true;
  readonly value: number | string | boolean;
}
export interface EvalError {
  readonly ok: false;
  readonly error: string;
}
export type EvalOutcome = EvalResult | EvalError;

// ── Token types ───────────────────────────────────────────────────────────────

type ExprTok =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'id'; v: string }
  | { t: 'op'; v: string }
  | { t: 'lp' }
  | { t: 'rp' }
  | { t: 'comma' }
  | { t: 'eof' };

function tokenizeExpr(src: string): ExprTok[] | string {
  const toks: ExprTok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) { i++; continue; }

    // Strings (single or double quoted)
    if (ch === '"' || ch === "'") {
      const q = ch; let s = ''; i++;
      while (i < src.length && src[i] !== q) {
        if (src[i] === '\\') { i++; s += src[i] ?? ''; } else s += src[i];
        i++;
      }
      if (i >= src.length) return `Unterminated string starting with ${q}`;
      i++; // closing quote
      toks.push({ t: 'str', v: s });
      continue;
    }

    // Two-char operators: **, >=, <=, ==, !=
    if (i + 1 < src.length) {
      const two = src[i]! + src[i + 1]!;
      if (['**', '>=', '<=', '==', '!='].includes(two)) {
        toks.push({ t: 'op', v: two }); i += 2; continue;
      }
    }

    // Single-char operators
    if ('+-*/%<>'.includes(ch)) { toks.push({ t: 'op', v: ch }); i++; continue; }
    if (ch === '(') { toks.push({ t: 'lp' }); i++; continue; }
    if (ch === ')') { toks.push({ t: 'rp' }); i++; continue; }
    if (ch === ',') { toks.push({ t: 'comma' }); i++; continue; }

    // Numbers
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < src.length && /[0-9]/.test(src[i + 1]!))) {
      let num = ''; const start = i;
      while (i < src.length && /[0-9._]/.test(src[i]!)) num += src[i++];
      if (i < src.length && (src[i] === 'e' || src[i] === 'E')) {
        num += src[i++];
        if (i < src.length && (src[i] === '+' || src[i] === '-')) num += src[i++];
        while (i < src.length && /[0-9]/.test(src[i]!)) num += src[i++];
      }
      const parsed = parseFloat(num.replace(/_/g, ''));
      if (isNaN(parsed)) return `Invalid numeric literal at position ${start}: ${num}`;
      toks.push({ t: 'num', v: parsed }); continue;
    }

    // Identifiers
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < src.length && /[a-zA-Z0-9_]/.test(src[i]!)) id += src[i++];
      toks.push({ t: 'id', v: id }); continue;
    }

    return `Unexpected character '${ch}' at position ${i}`;
  }
  toks.push({ t: 'eof' });
  return toks;
}

// ── Recursive-descent evaluator ───────────────────────────────────────────────

class ExprEval {
  private pos = 0;
  constructor(private readonly toks: ExprTok[], private readonly params: ParamValues) {}

  private peek(): ExprTok { return this.toks[this.pos] ?? { t: 'eof' }; }
  private consume(): ExprTok { return this.toks[this.pos++] ?? { t: 'eof' }; }

  evaluate(): number | string | boolean {
    const v = this.parseExpr();
    if (this.peek().t !== 'eof') throw new Error(`Unexpected token after expression`);
    return v;
  }

  // expr → comparison
  private parseExpr(): number | string | boolean { return this.parseCmp(); }

  private parseCmp(): number | string | boolean {
    let left: number | string | boolean = this.parseAdd();
    while (true) {
      const p = this.peek();
      if (p.t !== 'op' || !['>=','<=','==','!=','>','<'].includes(p.v)) break;
      this.consume();
      const right = this.parseAdd();
      const l = left as number; const r = right as number;
      switch ((p as { t: 'op'; v: string }).v) {
        case '>=': left = l >= r; break;
        case '<=': left = l <= r; break;
        case '==': left = l === r; break;
        case '!=': left = l !== r; break;
        case '>':  left = l > r; break;
        case '<':  left = l < r; break;
      }
    }
    return left;
  }

  private parseAdd(): number {
    let left = this.parseMul();
    while (true) {
      const p = this.peek();
      if (p.t !== 'op' || (p.v !== '+' && p.v !== '-')) break;
      this.consume();
      const right = this.parseMul();
      left = (p as { t: 'op'; v: string }).v === '+' ? left + right : left - right;
    }
    return left;
  }

  private parseMul(): number {
    let left = this.parsePow();
    while (true) {
      const p = this.peek();
      if (p.t !== 'op' || !['*','/',  '%'].includes(p.v)) break;
      this.consume();
      const right = this.parsePow();
      switch ((p as { t: 'op'; v: string }).v) {
        case '*': left *= right; break;
        case '/':
          if (right === 0) throw new Error('Division by zero');
          left /= right; break;
        case '%': left %= right; break;
      }
    }
    return left;
  }

  private parsePow(): number {
    const base = this.parseUnary();
    const p = this.peek();
    if (p.t === 'op' && p.v === '**') {
      this.consume();
      return Math.pow(base, this.parsePow()); // right-associative
    }
    return base;
  }

  private parseUnary(): number {
    const p = this.peek();
    if (p.t === 'op' && p.v === '-') { this.consume(); return -this.parseAtom(); }
    if (p.t === 'op' && p.v === '+') { this.consume(); return this.parseAtom(); }
    return this.parseAtom();
  }

  private parseAtom(): number {
    const tok = this.peek();

    if (tok.t === 'num') { this.consume(); return tok.v; }

    if (tok.t === 'lp') {
      this.consume();
      const v = this.parseAdd();
      const rp = this.consume();
      if (rp.t !== 'rp') throw new Error('Expected closing )');
      return v;
    }

    if (tok.t === 'id') {
      this.consume();
      const name = tok.v;
      // Function call
      if (this.peek().t === 'lp') {
        this.consume();
        const fn = MATH_FUNCS[name];
        if (!fn) throw new Error(`Unknown function '${name}'`);
        const args: number[] = [];
        while (this.peek().t !== 'rp' && this.peek().t !== 'eof') {
          if (args.length > 0) {
            if (this.peek().t !== 'comma') throw new Error('Expected , between arguments');
            this.consume();
          }
          args.push(this.parseAdd());
        }
        if (this.consume().t !== 'rp') throw new Error('Expected ) after function args');
        return fn(...args);
      }
      // Variable reference
      const val = this.params[name];
      if (val === undefined) throw new Error(`Unknown variable '${name}'`);
      if (typeof val !== 'number') throw new Error(`Variable '${name}' is not a number (got ${typeof val})`);
      return val;
    }

    throw new Error(`Unexpected token: ${JSON.stringify(tok)}`);
  }
}

/**
 * Evaluate an arithmetic expression string against a set of parameter values.
 * Returns `{ ok: true, value }` on success or `{ ok: false, error }` on failure.
 *
 * Supports numbers, variable references (from `params`), +−×÷%** operators,
 * unary minus, comparison operators, parentheses, and Math functions
 * (floor, ceil, round, abs, sqrt, min, max, pow, log, sin, cos, tan).
 */
export function evaluateExpression(expression: string, params: ParamValues): EvalOutcome {
  const expr = expression.trim();
  if (!expr) return { ok: false, error: 'Empty expression' };

  const toks = tokenizeExpr(expr);
  if (typeof toks === 'string') return { ok: false, error: toks };

  try {
    const evaluator = new ExprEval(toks, params);
    const value = evaluator.evaluate();
    return { ok: true, value };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
