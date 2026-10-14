/**
 * BNC ARC DSL tokenizer.
 *
 * Converts a DSL source string into a flat token stream.
 * Handles the full BNC ARC DSL syntax: assignments, function calls,
 * method chains, Param.number(), sketch/extrude/revolve patterns,
 * array literals, object literals with string or identifier keys.
 */

// ─── Token types ─────────────────────────────────────────────────────────────

export type TokenKind =
  | 'IDENT'       // identifier or keyword
  | 'NUMBER'      // numeric literal (integer or float)
  | 'STRING'      // double-quoted string literal
  | 'EQUALS'      // =
  | 'DOT'         // .
  | 'LPAREN'      // (
  | 'RPAREN'      // )
  | 'LBRACKET'    // [
  | 'RBRACKET'    // ]
  | 'LBRACE'      // {
  | 'RBRACE'      // }
  | 'COMMA'       // ,
  | 'COLON'       // :
  | 'SEMICOLON'   // ;
  | 'COMMENT'     // // ... (full line comment text, including //)
  | 'NEWLINE'     // \n (significant: statement separator)
  | 'EOF';

export interface Token {
  readonly kind: TokenKind;
  readonly value: string;
  /** 0-based character offset in the source string. */
  readonly offset: number;
  /** 1-based line number. */
  readonly line: number;
  /** 1-based column number. */
  readonly col: number;
}

export interface TokenizeError {
  readonly error: string;
  readonly offset: number;
  readonly line: number;
  readonly col: number;
}

export type TokenizeResult =
  | { ok: true; tokens: readonly Token[] }
  | { ok: false; errors: readonly TokenizeError[]; tokens: readonly Token[] };

// ─── Tokenizer ───────────────────────────────────────────────────────────────

/**
 * Tokenize a BNC ARC DSL source string.
 *
 * On recoverable lexical errors the tokenizer records the error, skips the
 * offending character, and continues so that as many errors as possible are
 * reported in one pass. `result.ok` is false if any errors were recorded.
 */
export function tokenize(source: string): TokenizeResult {
  const tokens: Token[] = [];
  const errors: TokenizeError[] = [];
  let i = 0;
  let line = 1;
  let lineStart = 0;

  function col(): number { return i - lineStart + 1; }
  function mkTok(kind: TokenKind, value: string, offset: number, ln: number, c: number): Token {
    return { kind, value, offset, line: ln, col: c };
  }

  while (i < source.length) {
    const ch = source[i]!;
    const startOffset = i;
    const startLine = line;
    const startCol = col();

    // Newline
    if (ch === '\n') {
      tokens.push(mkTok('NEWLINE', '\n', startOffset, startLine, startCol));
      i++; line++; lineStart = i;
      continue;
    }

    // Carriage return (skip bare \r, handle \r\n together)
    if (ch === '\r') {
      i++;
      if (i < source.length && source[i] === '\n') {
        tokens.push(mkTok('NEWLINE', '\n', startOffset, startLine, startCol));
        i++; line++; lineStart = i;
      }
      continue;
    }

    // Other whitespace (space, tab)
    if (ch === ' ' || ch === '\t') { i++; continue; }

    // Comment: //
    if (ch === '/' && i + 1 < source.length && source[i + 1] === '/') {
      let comment = '';
      while (i < source.length && source[i] !== '\n') comment += source[i++];
      tokens.push(mkTok('COMMENT', comment, startOffset, startLine, startCol));
      continue;
    }

    // String literal (double-quoted)
    if (ch === '"') {
      let str = '"'; i++;
      while (i < source.length && source[i] !== '"' && source[i] !== '\n') {
        if (source[i] === '\\') { str += source[i++]; }
        str += source[i++];
      }
      if (i >= source.length || source[i] === '\n') {
        errors.push({ error: 'Unterminated string literal', offset: startOffset, line: startLine, col: startCol });
        continue;
      }
      str += '"'; i++; // closing "
      tokens.push(mkTok('STRING', str, startOffset, startLine, startCol));
      continue;
    }

    // Number literal — including a leading '-' for negatives. Safe to treat
    // '-' as exclusively a negative-number prefix: this DSL has no arithmetic
    // expression operators at all (TokenKind has no PLUS/MINUS/etc.), all math
    // is precomputed into literal numbers before the DSL text is generated —
    // so '-' can never mean subtraction here, only "negative number follows".
    const isNegNumStart = ch === '-' && i + 1 < source.length
      && (/[0-9]/.test(source[i + 1]!) || (source[i + 1] === '.' && i + 2 < source.length && /[0-9]/.test(source[i + 2]!)));
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < source.length && /[0-9]/.test(source[i + 1]!)) || isNegNumStart) {
      let num = '';
      if (ch === '-') num += source[i++];
      // Integer part
      while (i < source.length && /[0-9]/.test(source[i]!)) num += source[i++];
      // Decimal part
      if (i < source.length && source[i] === '.') {
        num += source[i++];
        while (i < source.length && /[0-9]/.test(source[i]!)) num += source[i++];
      }
      // Exponent
      if (i < source.length && (source[i] === 'e' || source[i] === 'E')) {
        num += source[i++];
        if (i < source.length && (source[i] === '+' || source[i] === '-')) num += source[i++];
        while (i < source.length && /[0-9]/.test(source[i]!)) num += source[i++];
      }
      tokens.push(mkTok('NUMBER', num, startOffset, startLine, startCol));
      continue;
    }

    // Identifier
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < source.length && /[a-zA-Z0-9_]/.test(source[i]!)) id += source[i++];
      tokens.push(mkTok('IDENT', id, startOffset, startLine, startCol));
      continue;
    }

    // Single-character tokens
    switch (ch) {
      case '=': tokens.push(mkTok('EQUALS', '=', startOffset, startLine, startCol)); i++; continue;
      case '.': tokens.push(mkTok('DOT', '.', startOffset, startLine, startCol)); i++; continue;
      case '(': tokens.push(mkTok('LPAREN', '(', startOffset, startLine, startCol)); i++; continue;
      case ')': tokens.push(mkTok('RPAREN', ')', startOffset, startLine, startCol)); i++; continue;
      case '[': tokens.push(mkTok('LBRACKET', '[', startOffset, startLine, startCol)); i++; continue;
      case ']': tokens.push(mkTok('RBRACKET', ']', startOffset, startLine, startCol)); i++; continue;
      case '{': tokens.push(mkTok('LBRACE', '{', startOffset, startLine, startCol)); i++; continue;
      case '}': tokens.push(mkTok('RBRACE', '}', startOffset, startLine, startCol)); i++; continue;
      case ',': tokens.push(mkTok('COMMA', ',', startOffset, startLine, startCol)); i++; continue;
      case ':': tokens.push(mkTok('COLON', ':', startOffset, startLine, startCol)); i++; continue;
      case ';': tokens.push(mkTok('SEMICOLON', ';', startOffset, startLine, startCol)); i++; continue;
    }

    // Unknown character
    errors.push({ error: `Unexpected character '${ch}'`, offset: startOffset, line: startLine, col: startCol });
    i++;
  }

  tokens.push(mkTok('EOF', '', i, line, col()));

  return errors.length === 0
    ? { ok: true, tokens }
    : { ok: false, errors, tokens };
}
