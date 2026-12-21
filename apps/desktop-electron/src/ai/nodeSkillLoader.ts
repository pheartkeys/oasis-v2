import fs from 'node:fs';
import path from 'node:path';
import type { SkillFileLoader } from '@oasis/shared';

/**
 * Creates a Node.js `SkillFileLoader` anchored strictly inside `skillsRoot`,
 * blocking path traversal and caching file reads in memory.
 */
export function createNodeSkillFileLoader(skillsRoot: string): SkillFileLoader {
  const resolvedRoot = path.resolve(skillsRoot);
  const rootPrefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`;
  const cache = new Map<string, string | null>();

  return (relativePath: string): string | null => {
    if (!relativePath || relativePath.includes('\0') || path.isAbsolute(relativePath)) {
      return null;
    }

    const normalizedKey = relativePath.replace(/\\/g, '/').trim();
    if (cache.has(normalizedKey)) {
      return cache.get(normalizedKey) ?? null;
    }

    const candidate = path.resolve(resolvedRoot, normalizedKey);
    if (candidate !== resolvedRoot && !candidate.startsWith(rootPrefix)) {
      cache.set(normalizedKey, null);
      return null;
    }

    try {
      const stat = fs.statSync(candidate);
      if (!stat.isFile()) {
        cache.set(normalizedKey, null);
        return null;
      }
      const content = fs.readFileSync(candidate, 'utf8');
      cache.set(normalizedKey, content);
      return content;
    } catch {
      cache.set(normalizedKey, null);
      return null;
    }
  };
}
