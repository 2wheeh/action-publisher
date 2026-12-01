import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/index.ts', 'src/cli.ts'],
    format: ['esm'],
    platform: 'node',
    target: 'node24',
    outDir: 'dist',
    clean: true,
    dts: true,
    sourcemap: false,
    fixedExtension: false,
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
    ignorePatterns: ['dist/**'],
  },
  fmt: {
    singleQuote: true,
    semi: true,
    ignorePatterns: ['dist/**', 'pnpm-lock.yaml', 'CHANGELOG.md'],
  },
});
