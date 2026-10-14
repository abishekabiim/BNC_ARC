import fs from 'fs';
import type { ValidationError } from './errors';

export interface ParseResult {
  data: unknown;
  errors: ValidationError[];
}

// ─── Duplicate key checker ─────────────────────────────────────────────────────
// A minimal recursive-descent scanner that walks the JSON token stream and
// reports when the same key appears twice in the same object literal.
// Uses only the raw text — does not depend on JSON.parse behaviour.

class DuplicateKeyChecker {
  private pos = 0;
  private readonly src: string;
  private readonly dupes: string[] = [];

  constructor(src: string) {
    this.src = src;
  }

  run(): string[] {
    this.ws();
    if (this.pos < this.src.length) this.value();
    return this.dupes;
  }

  private value(): void {
    this.ws();
    const ch = this.src[this.pos];
    if (ch === '{') this.object();
    else if (ch === '[') this.array();
    else if (ch === '"') this.string();
    else this.primitive();
  }

  private object(): void {
    this.pos++; // consume '{'
    this.ws();
    if (this.src[this.pos] === '}') { this.pos++; return; }

    const seen = new Set<string>();
    while (this.pos < this.src.length) {
      this.ws();
      const key = this.string();
      if (seen.has(key)) this.dupes.push(key);
      seen.add(key);
      this.ws();
      if (this.src[this.pos] === ':') this.pos++;
      this.ws();
      this.value();
      this.ws();
      if (this.src[this.pos] === '}') { this.pos++; return; }
      if (this.src[this.pos] === ',') this.pos++;
    }
  }

  private array(): void {
    this.pos++; // consume '['
    this.ws();
    if (this.src[this.pos] === ']') { this.pos++; return; }

    while (this.pos < this.src.length) {
      this.ws();
      this.value();
      this.ws();
      if (this.src[this.pos] === ']') { this.pos++; return; }
      if (this.src[this.pos] === ',') this.pos++;
    }
  }

  private string(): string {
    this.pos++; // consume opening '"'
    let result = '';
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos++];
      if (ch === '\\') { this.pos++; }  // skip escaped char
      else if (ch === '"') return result;
      else result += ch;
    }
    return result;
  }

  private primitive(): void {
    while (this.pos < this.src.length) {
      const ch = this.src[this.pos];
      if (ch === ',' || ch === '}' || ch === ']' || /\s/.test(ch)) break;
      this.pos++;
    }
  }

  private ws(): void {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) this.pos++;
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function parseJsonFile(filePath: string): ParseResult {
  const errors: ValidationError[] = [];

  let text: string;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (e) {
    return {
      data: null,
      errors: [{
        filePath,
        module: 'parser',
        severity: 'error',
        message: `Cannot read file: ${(e as Error).message}`,
      }],
    };
  }

  // Duplicate key scan (before JSON.parse, which silently takes last value)
  const dupes = new DuplicateKeyChecker(text).run();
  for (const key of dupes) {
    errors.push({
      filePath,
      module: 'parser',
      severity: 'error',
      message: `Duplicate JSON key: "${key}"`,
    });
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    errors.push({
      filePath,
      module: 'parser',
      severity: 'error',
      message: `Invalid JSON: ${(e as Error).message}`,
    });
    return { data: null, errors };
  }

  return { data, errors };
}

// Exported for testing
export { DuplicateKeyChecker };
