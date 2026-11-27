import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Guards for the advisories ignored in pnpm-workspace.yaml (auditConfig).
// Each test keeps the reason for an exception true; if one fails, fix the
// code or remove the exception by upgrading.

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

describe('audit exception guards', () => {
  it('GHSA-36xv-jgw5-4q75: the server has no Server-Sent Events endpoints', () => {
    const offenders = sourceFiles(join(__dirname, '..')).filter((file) =>
      /@Sse\s*\(|MessageEvent|text\/event-stream/.test(readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
