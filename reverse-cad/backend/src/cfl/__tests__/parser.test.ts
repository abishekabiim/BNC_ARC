import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { parseJsonFile, DuplicateKeyChecker } from '../parser';

let tmpDir: string;

function write(name: string, content: string): string {
  const full = path.join(tmpDir, name);
  fs.writeFileSync(full, content, 'utf8');
  return full;
}

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-parser-test-'));
});
afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ─── DuplicateKeyChecker ──────────────────────────────────────────────────────

describe('DuplicateKeyChecker', () => {
  it('returns no duplicates for a normal object', () => {
    const dupes = new DuplicateKeyChecker('{"a":1,"b":2}').run();
    expect(dupes).toHaveLength(0);
  });

  it('detects a duplicate key at the top level', () => {
    const dupes = new DuplicateKeyChecker('{"a":1,"a":2}').run();
    expect(dupes).toContain('a');
  });

  it('detects duplicate keys in nested objects', () => {
    const dupes = new DuplicateKeyChecker('{"outer":{"x":1,"x":2}}').run();
    expect(dupes).toContain('x');
  });

  it('does not flag the same key in sibling objects', () => {
    const dupes = new DuplicateKeyChecker('[{"a":1},{"a":2}]').run();
    expect(dupes).toHaveLength(0);
  });

  it('handles strings with escaped quotes without false positives', () => {
    const dupes = new DuplicateKeyChecker('{"a":"he said \\"hi\\"","b":1}').run();
    expect(dupes).toHaveLength(0);
  });

  it('returns empty array for an empty object', () => {
    expect(new DuplicateKeyChecker('{}').run()).toHaveLength(0);
  });

  it('returns empty array for an empty array', () => {
    expect(new DuplicateKeyChecker('[]').run()).toHaveLength(0);
  });
});

// ─── parseJsonFile ────────────────────────────────────────────────────────────

describe('parseJsonFile — file not found', () => {
  it('returns an error when file does not exist', () => {
    const { data, errors } = parseJsonFile('/definitely/does/not/exist.json');
    expect(data).toBeNull();
    expect(errors).toHaveLength(1);
    expect(errors[0].severity).toBe('error');
    expect(errors[0].module).toBe('parser');
    expect(errors[0].message).toContain('Cannot read file');
  });
});

describe('parseJsonFile — invalid JSON', () => {
  it('reports a parse error for malformed JSON', () => {
    const fp = write('bad.json', '{ "key": INVALID }');
    const { data, errors } = parseJsonFile(fp);
    expect(data).toBeNull();
    expect(errors.some(e => e.message.includes('Invalid JSON'))).toBe(true);
  });

  it('reports a parse error for truncated JSON', () => {
    const fp = write('truncated.json', '{ "key":');
    const { data, errors } = parseJsonFile(fp);
    expect(data).toBeNull();
    expect(errors.some(e => e.message.includes('Invalid JSON'))).toBe(true);
  });
});

describe('parseJsonFile — duplicate keys', () => {
  it('reports errors for duplicate top-level keys', () => {
    const fp = write('dupe-keys.json', '{"name":"foo","name":"bar"}');
    const { errors } = parseJsonFile(fp);
    expect(errors.some(e => e.message.includes('Duplicate JSON key') && e.message.includes('"name"'))).toBe(true);
  });
});

describe('parseJsonFile — valid JSON', () => {
  it('returns parsed data with no errors for valid JSON', () => {
    const fp = write('valid.json', '{"name":"test","value":42}');
    const { data, errors } = parseJsonFile(fp);
    expect(errors).toHaveLength(0);
    expect(data).toEqual({ name: 'test', value: 42 });
  });

  it('handles arrays, nested objects, nulls, and booleans', () => {
    const obj = { arr: [1, 2, 3], nested: { a: true, b: null } };
    const fp = write('complex.json', JSON.stringify(obj));
    const { data, errors } = parseJsonFile(fp);
    expect(errors).toHaveLength(0);
    expect(data).toEqual(obj);
  });
});
