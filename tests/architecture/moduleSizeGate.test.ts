import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAX_LINES = 400;
const SCAN_ROOTS = ['packages', 'apps', 'tests'];
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'dist-electron', 'release', 'out', '.git']);
const EXEMPT_FILES = new Set(['catalogSeed.ts']);

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        walkSourceFiles(full, out);
      }
      continue;
    }
    if ((entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('Architecture Guardrails: Module Size & Canonical Paths', () => {
  const allFiles = SCAN_ROOTS.flatMap((rel) => walkSourceFiles(path.join(ROOT_DIR, rel)));

  it('keeps every handwritten .ts and .tsx file (outside catalogSeed.ts) <= 400 lines', () => {
    const violations: Array<{ file: string; lines: number }> = [];

    for (const filePath of allFiles) {
      const base = path.basename(filePath);
      if (EXEMPT_FILES.has(base)) continue;
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/).length;
      if (lines > MAX_LINES) {
        violations.push({ file: path.relative(ROOT_DIR, filePath), lines });
      }
    }

    expect(
      violations,
      `Files exceeding ${MAX_LINES}-line hard budget:\n${violations
        .map((v) => `  - ${v.file}: ${v.lines} lines`)
        .join('\n')}`,
    ).toEqual([]);
  });

  it('maintains a single canonical lod.ts module with zero shadow duplicates', () => {
    const lodFiles = allFiles
      .filter((f) => path.basename(f) === 'lod.ts')
      .map((f) => path.relative(ROOT_DIR, f));

    expect(lodFiles).toEqual(['packages/shared/src/spatial/lod.ts']);
  });

  it('uses domain-named tests only (never phase-numbered test filenames)', () => {
    const phaseNamed = allFiles
      .map((f) => path.basename(f))
      .filter((name) => /^phase\d+[a-z]?\.test\.tsx?$/i.test(name));

    expect(phaseNamed).toEqual([]);
  });
});
