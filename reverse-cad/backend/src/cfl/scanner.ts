import fs from 'fs';
import path from 'path';
import type { ValidationError } from './errors';

export interface ScanResult {
  files: string[];   // absolute paths, deterministically sorted
  errors: ValidationError[];
}

function walkDir(dir: string, out: string[], errors: ValidationError[]): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    errors.push({
      filePath: dir,
      module: 'scanner',
      severity: 'error',
      message: `Cannot read directory: ${(err as Error).message}`,
    });
    return;
  }
  // Lexicographic sort for deterministic ordering across OSes
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(full, out, errors);
    } else if (entry.isFile() && entry.name.endsWith('.json')) {
      out.push(full);
    }
  }
}

export function scanComponentFiles(seedDir: string): ScanResult {
  const errors: ValidationError[] = [];
  const componentsDir = path.join(seedDir, 'components');

  if (!fs.existsSync(componentsDir)) {
    return {
      files: [],
      errors: [{
        filePath: componentsDir,
        module: 'scanner',
        severity: 'error',
        message: `Components directory not found: ${componentsDir}`,
      }],
    };
  }

  const files: string[] = [];
  walkDir(componentsDir, files, errors);

  // Duplicate filename detection (same basename in different category subdirs
  // indicates a slug collision before JSON is parsed).
  const basenameToPath = new Map<string, string>();
  for (const filePath of files) {
    const base = path.basename(filePath);
    const existing = basenameToPath.get(base);
    if (existing !== undefined) {
      errors.push({
        filePath,
        module: 'scanner',
        severity: 'error',
        message: `Duplicate filename '${base}' — also found at ${existing}`,
      });
    } else {
      basenameToPath.set(base, filePath);
    }
  }

  return { files, errors };
}
