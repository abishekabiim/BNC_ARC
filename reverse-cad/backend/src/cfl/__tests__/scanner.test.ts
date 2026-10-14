import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { scanComponentFiles } from '../scanner';

// ─── Fixture helpers ──────────────────────────────────────────────────────────

let tmpDir: string;

function write(rel: string, content: string): void {
  const full = path.join(tmpDir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfl-scanner-test-'));
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('scanComponentFiles — directory not found', () => {
  it('returns an error when components/ dir is missing', () => {
    const noExist = path.join(tmpDir, 'nonexistent');
    const { files, errors } = scanComponentFiles(noExist);
    expect(files).toHaveLength(0);
    expect(errors).toHaveLength(1);
    expect(errors[0].severity).toBe('error');
    expect(errors[0].module).toBe('scanner');
    expect(errors[0].message).toContain('not found');
  });
});

describe('scanComponentFiles — empty directory', () => {
  it('returns empty files array with no errors when components/ is empty', () => {
    const emptyDir = path.join(tmpDir, 'empty-seed');
    fs.mkdirSync(path.join(emptyDir, 'components'), { recursive: true });
    const { files, errors } = scanComponentFiles(emptyDir);
    expect(files).toHaveLength(0);
    expect(errors).toHaveLength(0);
  });
});

describe('scanComponentFiles — normal discovery', () => {
  it('discovers JSON files recursively across subdirectories', () => {
    const seedDir = path.join(tmpDir, 'normal-seed');
    write('normal-seed/components/mechanical/part-a.json', '{}');
    write('normal-seed/components/electrical/part-b.json', '{}');
    write('normal-seed/components/thermal/part-c.json', '{}');
    write('normal-seed/components/thermal/sub/part-d.json', '{}');

    const { files, errors } = scanComponentFiles(seedDir);
    expect(files).toHaveLength(4);
    expect(errors).toHaveLength(0);
  });

  it('ignores non-JSON files', () => {
    const seedDir = path.join(tmpDir, 'mixed-seed');
    write('mixed-seed/components/mechanical/part.json', '{}');
    write('mixed-seed/components/mechanical/readme.txt', 'ignore me');
    write('mixed-seed/components/mechanical/.gitkeep', '');

    const { files, errors } = scanComponentFiles(seedDir);
    expect(files).toHaveLength(1);
    expect(errors).toHaveLength(0);
  });

  it('returns files in deterministic lexicographic order', () => {
    const seedDir = path.join(tmpDir, 'order-seed');
    write('order-seed/components/b/z.json', '{}');
    write('order-seed/components/a/a.json', '{}');
    write('order-seed/components/a/b.json', '{}');

    const { files } = scanComponentFiles(seedDir);
    const names = files.map(f => path.basename(f));
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});

describe('scanComponentFiles — duplicate detection', () => {
  it('reports an error when two files have the same basename', () => {
    const seedDir = path.join(tmpDir, 'dupe-seed');
    write('dupe-seed/components/mechanical/part-x.json', '{}');
    write('dupe-seed/components/electrical/part-x.json', '{}');

    const { files, errors } = scanComponentFiles(seedDir);
    expect(files).toHaveLength(2);
    expect(errors).toHaveLength(1);
    expect(errors[0].severity).toBe('error');
    expect(errors[0].message).toContain('Duplicate filename');
    expect(errors[0].message).toContain('part-x.json');
  });

  it('does not flag files with different basenames in different dirs', () => {
    const seedDir = path.join(tmpDir, 'nodupe-seed');
    write('nodupe-seed/components/mechanical/part-x.json', '{}');
    write('nodupe-seed/components/electrical/part-y.json', '{}');

    const { errors } = scanComponentFiles(seedDir);
    expect(errors).toHaveLength(0);
  });
});
