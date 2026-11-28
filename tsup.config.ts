import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node18',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  bundle: true,
  minify: false,
  sourcemap: false,
  splitting: false,
  external: ['@napi-rs/canvas'],
  banner: {
    js: '#!/usr/bin/env node',
  },
});
