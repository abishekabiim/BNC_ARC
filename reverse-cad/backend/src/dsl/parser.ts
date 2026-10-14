/**
 * BNC ARC DSL parser.
 *
 * Converts the token stream from `src/dsl/tokenizer.ts` into the AST defined
 * in `src/dsl/ast.ts`.
 *
 * Grammar (simplified):
 *   program   → stmt* EOF
 *   stmt      → assign | expr_stmt
 *   assign    → IDENT EQUALS expr NEWLINE?
 *   expr_stmt → expr NEWLINE?
 *   expr      → call | member | atom
 *   call      → expr LPAREN args RPAREN
 *   member    → expr DOT IDENT
 *   atom      → NUMBER | STRING | IDENT | array | object
 *   array     → LBRACKET (expr (COMMA expr)*)? RBRACKET
 *   object    → LBRACE (key COLON expr (COMMA key COLON expr)*)? RBRACE
 *   key       → IDENT | STRING
 *   args      → (expr (COMMA expr)*)?
 */

import type { Token } from './tokenizer';
import type {
  Program, Stmt, Expr,
  AssignStmt, ExprStmt,
  NumberLit, StringLit, Identifier, CallExpr, MemberExpr, ArrayLit, ObjectLit,
  SourceLocation,
} from './ast';

export interface ParseError {
  readonly message: string;
  readonly line: number;
  readonly col: number;
}

export interface ParseResult {
  readonly ok: boolean;
  readonly program: Program;
  readonly errors: readonly ParseError[];
}

// ─── Parser class ─────────────────────────────────────────────────────────────

class Parser {
  private pos = 0;
  readonly errors: ParseError[] = [];

  constructor(private readonly tokens: readonly Token[]) {}

  private peek(offset = 0): Token {
    const idx = this.pos + offset;
    return this.tokens[idx] ?? this.tokens[this.tokens.length - 1]!;
  }

  private consume(): Token {
    const t = this.peek();
    if (t.kind !== 'EOF') this.pos++;
    return t;
  }

  private skip(...kinds: Token['kind'][]): void {
    while (kinds.includes(this.peek().kind)) this.consume();
  }

  private expect(kind: Token['kind']): Token | null {
    const t = this.peek();
    if (t.kind !== kind) {
      this.errors.push({ message: `Expected ${kind}, got ${t.kind} ('${t.value}')`, line: t.line, col: t.col });
      return null;
    }
    return this.consume();
  }

  private loc(tok: Token): SourceLocation {
    return { offset: tok.offset, line: tok.line, col: tok.col };
  }

  // ── Program ────────────────────────────────────────────────────────────────

  parseProgram(): Program {
    const stmts: Stmt[] = [];
    this.skip('NEWLINE', 'COMMENT', 'SEMICOLON');
    while (this.peek().kind !== 'EOF') {
      const stmt = this.parseStmt();
      if (stmt) stmts.push(stmt);
      this.skip('NEWLINE', 'COMMENT', 'SEMICOLON');
    }
    return { stmts };
  }

  // ── Statement ──────────────────────────────────────────────────────────────

  private parseStmt(): Stmt | null {
    const cur = this.peek();
    // Look ahead: IDENT EQUALS → assignment
    if (cur.kind === 'IDENT' && this.peek(1).kind === 'EQUALS') {
      return this.parseAssign();
    }
    return this.parseExprStmt();
  }

  private parseAssign(): AssignStmt | null {
    const nameTok = this.consume(); // IDENT
    const loc = this.loc(nameTok);
    this.consume(); // EQUALS
    const value = this.parseExpr();
    if (!value) return null;
    return { kind: 'assign', name: nameTok.value, value, loc };
  }

  private parseExprStmt(): ExprStmt | null {
    const cur = this.peek();
    const expr = this.parseExpr();
    if (!expr) {
      // Skip to next newline to avoid infinite loops
      while (this.peek().kind !== 'NEWLINE' && this.peek().kind !== 'EOF') this.consume();
      return null;
    }
    return { kind: 'expr', expr, loc: this.loc(cur) };
  }

  // ── Expression ────────────────────────────────────────────────────────────

  private parseExpr(): Expr | null {
    let expr = this.parseAtom();
    if (!expr) return null;

    // Left-recursive: call and member
    while (true) {
      if (this.peek().kind === 'DOT') {
        this.consume(); // DOT
        const prop = this.peek();
        if (prop.kind !== 'IDENT') {
          this.errors.push({ message: 'Expected property name after .', line: prop.line, col: prop.col });
          return expr;
        }
        this.consume();
        const loc = this.loc(prop);
        expr = { kind: 'member', object: expr, property: prop.value, loc } satisfies MemberExpr;
        continue;
      }
      if (this.peek().kind === 'LPAREN') {
        this.consume(); // LPAREN
        const args = this.parseArgList();
        const rparen = this.consume();
        if (rparen.kind !== 'RPAREN') {
          this.errors.push({ message: 'Expected ) after argument list', line: rparen.line, col: rparen.col });
        }
        expr = { kind: 'call', callee: expr, args, loc: expr.loc } satisfies CallExpr;
        continue;
      }
      break;
    }
    return expr;
  }

  private parseArgList(): Expr[] {
    const args: Expr[] = [];
    this.skip('NEWLINE');
    while (this.peek().kind !== 'RPAREN' && this.peek().kind !== 'EOF') {
      const arg = this.parseExpr();
      if (arg) args.push(arg);
      this.skip('NEWLINE');
      if (this.peek().kind === 'COMMA') {
        this.consume();
        this.skip('NEWLINE');
      } else {
        break;
      }
    }
    return args;
  }

  private parseAtom(): Expr | null {
    const tok = this.peek();

    if (tok.kind === 'NUMBER') {
      this.consume();
      return { kind: 'number', value: parseFloat(tok.value), loc: this.loc(tok) } satisfies NumberLit;
    }

    if (tok.kind === 'STRING') {
      this.consume();
      // Strip surrounding quotes
      const raw = tok.value;
      const v = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
      return { kind: 'string', value: v, loc: this.loc(tok) } satisfies StringLit;
    }

    if (tok.kind === 'IDENT') {
      this.consume();
      return { kind: 'ident', name: tok.value, loc: this.loc(tok) } satisfies Identifier;
    }

    if (tok.kind === 'LPAREN') {
      this.consume(); // (
      const inner = this.parseExpr();
      this.expect('RPAREN');
      return inner;
    }

    if (tok.kind === 'LBRACKET') {
      return this.parseArrayLit();
    }

    if (tok.kind === 'LBRACE') {
      return this.parseObjectLit();
    }

    this.errors.push({ message: `Unexpected token '${tok.value}' (${tok.kind})`, line: tok.line, col: tok.col });
    this.consume(); // skip to avoid infinite loop
    return null;
  }

  private parseArrayLit(): ArrayLit {
    const start = this.consume(); // [
    const elements: Expr[] = [];
    this.skip('NEWLINE');
    while (this.peek().kind !== 'RBRACKET' && this.peek().kind !== 'EOF') {
      const el = this.parseExpr();
      if (el) elements.push(el);
      this.skip('NEWLINE');
      if (this.peek().kind === 'COMMA') {
        this.consume();
        this.skip('NEWLINE');
      } else {
        break;
      }
    }
    this.skip('NEWLINE');
    this.expect('RBRACKET');
    return { kind: 'array', elements, loc: this.loc(start) };
  }

  private parseObjectLit(): ObjectLit {
    const start = this.consume(); // {
    const entries: Array<{ key: string; value: Expr }> = [];
    this.skip('NEWLINE');
    while (this.peek().kind !== 'RBRACE' && this.peek().kind !== 'EOF') {
      // Key: IDENT or STRING
      const keyTok = this.peek();
      let key: string;
      if (keyTok.kind === 'IDENT') {
        this.consume();
        key = keyTok.value;
      } else if (keyTok.kind === 'STRING') {
        this.consume();
        const raw = keyTok.value;
        key = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
      } else {
        this.errors.push({ message: `Expected object key, got ${keyTok.kind}`, line: keyTok.line, col: keyTok.col });
        this.consume();
        break;
      }
      this.expect('COLON');
      const value = this.parseExpr();
      if (value) entries.push({ key, value });
      this.skip('NEWLINE');
      if (this.peek().kind === 'COMMA') {
        this.consume();
        this.skip('NEWLINE');
      } else {
        break;
      }
    }
    this.skip('NEWLINE');
    this.expect('RBRACE');
    return { kind: 'object', entries, loc: this.loc(start) };
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Parse a BNC ARC DSL token stream into an AST program.
 *
 * @param tokens  Token stream from `tokenize()`. Must include the EOF token.
 * @returns `ParseResult` with `ok`, `program`, and `errors`.
 */
export function parse(tokens: readonly Token[]): ParseResult {
  const parser = new Parser(tokens);
  const program = parser.parseProgram();
  return {
    ok: parser.errors.length === 0,
    program,
    errors: parser.errors,
  };
}
