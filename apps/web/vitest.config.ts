import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': path.resolve(root, 'src') } },
  // Pure logic runs in node; component tests opt into jsdom with a file comment.
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'] },
});
